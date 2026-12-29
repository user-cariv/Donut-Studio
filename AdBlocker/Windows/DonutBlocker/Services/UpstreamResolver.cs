using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Threading;
using System.Threading.Tasks;

namespace DonutBlocker.Services;

/// <summary>
/// Forwards allowed DNS queries over encrypted DNS-over-HTTPS (DoH, RFC 8484) to Cloudflare (1.1.1.1)
/// or Quad9 (9.9.9.9) by IP so there is no circular DNS lookup, with automatic fallback to UDP port 53
/// if DoH is blocked or slow on the current network.
/// </summary>
public sealed class UpstreamResolver
{
    private static readonly string[] DohEndpoints =
    {
        "https://1.1.1.1/dns-query",
        "https://9.9.9.9/dns-query",
        "https://8.8.8.8/dns-query"
    };

    private static readonly HttpClient DohClient = new(new SocketsHttpHandler
    {
        PooledConnectionLifetime = TimeSpan.FromMinutes(5),
        ConnectTimeout = TimeSpan.FromMilliseconds(1500),
        UseProxy = false
    })
    {
        Timeout = TimeSpan.FromMilliseconds(1800)
    };

    private volatile IPAddress[] _servers = Array.Empty<IPAddress>();
    private volatile bool _useDoh = true;
    private long _dohBackoffUntilTicks;

    public void SetServers(IEnumerable<IPAddress> servers) => _servers = servers.ToArray();
    public void SetDoH(bool enabled) => _useDoh = enabled;

    public async Task<byte[]?> ForwardAsync(byte[] request)
    {
        if (!DnsPacket.TryParseQuestion(request, out var question)) return null;

        // 1. Encrypted DNS-over-HTTPS first (prevents ISP snooping/hijacking)
        if (_useDoh && DateTime.UtcNow.Ticks >= Interlocked.Read(ref _dohBackoffUntilTicks))
        {
            var dohReply = await TryDohAsync(request, question);
            if (dohReply != null) return dohReply;
            // Temporarily bypass DoH for 25s if the current Wi-Fi blocks encrypted DNS
            Interlocked.Exchange(ref _dohBackoffUntilTicks, DateTime.UtcNow.AddSeconds(25).Ticks);
        }

        // 2. Plain UDP port-53 fallback so internet access never stalls
        foreach (var server in _servers)
        {
            try
            {
                using var udp = new UdpClient(server.AddressFamily);
                udp.Connect(new IPEndPoint(server, 53));
                using var cts = new CancellationTokenSource(2500);
                await udp.SendAsync(request.AsMemory(), cts.Token);
                var result = await udp.ReceiveAsync(cts.Token);
                if (IsMatchingReply(request, result.Buffer, question)) return result.Buffer;
            }
            catch
            {
                // try the next server
            }
        }
        return null;
    }

    private static async Task<byte[]?> TryDohAsync(byte[] request, DnsQuestion question)
    {
        foreach (var endpoint in DohEndpoints)
        {
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Post, endpoint);
                req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/dns-message"));
                var content = new ByteArrayContent(request);
                content.Headers.ContentType = new MediaTypeHeaderValue("application/dns-message");
                req.Content = content;

                using var res = await DohClient.SendAsync(req);
                if (!res.IsSuccessStatusCode) continue;
                var reply = await res.Content.ReadAsByteArrayAsync();
                if (IsMatchingReply(request, reply, question)) return reply;
            }
            catch
            {
                // try next DoH endpoint
            }
        }
        return null;
    }

    // Accept only a reply that has our transaction ID, is a response, and repeats our question.
    private static bool IsMatchingReply(byte[] request, byte[] reply, DnsQuestion question)
    {
        if (reply.Length < question.EndOffset) return false;
        if (reply[0] != request[0] || reply[1] != request[1]) return false;
        if ((reply[2] & 0x80) == 0) return false;
        int len = question.EndOffset - 12;
        return reply.AsSpan(12, len).SequenceEqual(request.AsSpan(12, len));
    }
}

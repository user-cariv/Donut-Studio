using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Authentication;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace DonutBlocker.Services;

/// <summary>
/// Opt-in local HTTP/HTTPS filtering proxy (127.0.0.1).
/// - Drops blocked ad/tracker/malware/phishing hosts immediately via BlockEngine.
/// - Blindly tunnels banks, payments, logins, OS updates, and cert-pinned desktop apps without decrypting.
/// - Inspects decrypted HTTP paths on standard hosts to drop embedded ad/tracker/telemetry/video-ad paths (204).
/// </summary>
public sealed class LocalHttpsProxy : IDisposable
{
    public const int PreferredPort = 8877;

    private static readonly Regex AdPathRx = new(
        @"(?:/pagead/|/adserver|/adsystem|/popunder|/prebid|/doubleclick|/googlesyndication|/analytics/collect|/g/collect|/beacon|/pixel\.gif|/telemetry|/tracking/|/vast(?:\.xml|\b)|/vmap(?:\.xml|\b)|/ima3\.js|/ads\.js|/adview|/clicktrack|/openrtb)",
        RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static readonly string[] BypassSuffixes =
    {
        "localhost", "local", "microsoft.com", "windows.com", "windowsupdate.com",
        "live.com", "microsoftonline.com", "office.com", "apple.com", "icloud.com",
        "mzstatic.com", "accounts.google.com", "youtube.com", "googlevideo.com",
        "paypal.com", "stripe.com", "razorpay.com", "cashfree.com", "paytm.com",
        "phonepe.com", "upi.org", "discord.com", "discordapp.com", "steampowered.com",
        "steamcommunity.com", "epicgames.com", "riotgames.com", "battle.net", "ea.com",
        "github.com", "githubusercontent.com", "supabase.co", "chase.com", "bankofamerica.com",
        "wellsfargo.com", "citibank.com", "hsbc.com", "hdfcbank.com", "icicibank.com",
        "sbi.co.in", "onlinesbi.sbi", "axisbank.com", "kotak.com"
    };

    private static readonly HashSet<string> StripRequestHeaders = new(StringComparer.OrdinalIgnoreCase)
    {
        "X-Client-Data", "X-FB-Trace-Id", "X-Request-Tracking-Id", "Proxy-Connection"
    };

    private readonly BlockEngine _engine;
    private TcpListener? _listener;
    private CancellationTokenSource? _cts;

    public int Port { get; private set; }
    public event Action<string, bool>? RequestHandled;

    public LocalHttpsProxy(BlockEngine engine)
    {
        _engine = engine;
    }

    public bool Start(out string? error)
    {
        error = null;
        try
        {
            _cts = new CancellationTokenSource();
            try
            {
                _listener = new TcpListener(IPAddress.Loopback, PreferredPort);
                _listener.Start(128);
                Port = PreferredPort;
            }
            catch
            {
                _listener = new TcpListener(IPAddress.Loopback, 0);
                _listener.Start(128);
                Port = ((IPEndPoint)_listener.LocalEndpoint).Port;
            }

            _ = Task.Run(() => AcceptLoopAsync(_cts.Token));
            return true;
        }
        catch (Exception ex)
        {
            error = "Could not start local HTTPS proxy: " + ex.Message;
            return false;
        }
    }

    private async Task AcceptLoopAsync(CancellationToken ct)
    {
        while (!ct.IsCancellationRequested && _listener != null)
        {
            try
            {
                var client = await _listener.AcceptTcpClientAsync(ct).ConfigureAwait(false);
                _ = Task.Run(() => HandleClientAsync(client, ct));
            }
            catch (OperationCanceledException) { break; }
            catch (ObjectDisposedException) { break; }
            catch { }
        }
    }

    private static bool ShouldBypassMitm(string host)
    {
        var h = host.Trim().ToLowerInvariant();
        if (IPAddress.TryParse(h, out _)) return true;
        if (h.Contains("bank") || h.Contains("login") || h.Contains("auth") || h.Contains("signin"))
            return true;
        foreach (var suffix in BypassSuffixes)
        {
            if (h == suffix || h.EndsWith("." + suffix, StringComparison.Ordinal))
                return true;
        }
        return false;
    }

    private async Task HandleClientAsync(TcpClient client, CancellationToken ct)
    {
        using (client)
        {
            client.ReceiveTimeout = 15000;
            client.SendTimeout = 15000;
            try
            {
                var stream = client.GetStream();
                var header = await ReadHeadersAsync(stream, ct).ConfigureAwait(false);
                if (header == null) return;

                var lines = header.Value.Text.Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
                if (lines.Length == 0) return;

                var parts = lines[0].Split(' ');
                if (parts.Length < 3) return;
                var method = parts[0];
                var target = parts[1];

                if (method.Equals("CONNECT", StringComparison.OrdinalIgnoreCase))
                {
                    await HandleConnectAsync(stream, target, ct).ConfigureAwait(false);
                }
                else
                {
                    await HandlePlainHttpAsync(stream, lines, header.Value.Extra, ct).ConfigureAwait(false);
                }
            }
            catch { }
        }
    }

    private async Task HandleConnectAsync(NetworkStream clientStream, string target, CancellationToken ct)
    {
        var colon = target.LastIndexOf(':');
        var host = (colon > 0 ? target[..colon] : target).Trim('[', ']').ToLowerInvariant();
        var port = (colon > 0 && int.TryParse(target[(colon + 1)..], out var p)) ? p : 443;

        if (_engine.IsBlocked(host))
        {
            RequestHandled?.Invoke(host, true);
            var denied = Encoding.ASCII.GetBytes("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
            await clientStream.WriteAsync(denied, ct).ConfigureAwait(false);
            return;
        }

        RequestHandled?.Invoke(host, false);

        using var upstream = new TcpClient();
        upstream.ReceiveTimeout = 15000;
        upstream.SendTimeout = 15000;
        using var connCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        connCts.CancelAfter(TimeSpan.FromSeconds(8));
        await upstream.ConnectAsync(host, port, connCts.Token).ConfigureAwait(false);

        var ok = Encoding.ASCII.GetBytes("HTTP/1.1 200 Connection Established\r\n\r\n");
        await clientStream.WriteAsync(ok, ct).ConfigureAwait(false);

        // Blind TCP tunnel for non-443, bypassed, banking, login, or cert-pinned apps.
        if (port != 443 || ShouldBypassMitm(host) || !RootCaManager.IsInstalledInUserStore())
        {
            await RelayBidirectionalAsync(clientStream, upstream.GetStream(), ct).ConfigureAwait(false);
            return;
        }

        // Terminate client TLS with per-host cert signed by Donut Blocker Local Root CA
        using var clientSsl = new SslStream(clientStream, leaveInnerStreamOpen: true);
        using var upstreamSsl = new SslStream(upstream.GetStream(), leaveInnerStreamOpen: true);
        try
        {
            var leaf = RootCaManager.GetOrCreateLeaf(host);
            await clientSsl.AuthenticateAsServerAsync(new SslServerAuthenticationOptions
            {
                ServerCertificate = leaf,
                EnabledSslProtocols = SslProtocols.Tls12 | SslProtocols.Tls13,
                CertificateRevocationCheckMode = X509RevocationMode.NoCheck
            }, ct).ConfigureAwait(false);

            await upstreamSsl.AuthenticateAsClientAsync(new SslClientAuthenticationOptions
            {
                TargetHost = host,
                EnabledSslProtocols = SslProtocols.Tls12 | SslProtocols.Tls13
            }, ct).ConfigureAwait(false);
        }
        catch
        {
            // TLS handshake failed (e.g., cert-pinned client or unsupported cipher): drop gracefully.
            return;
        }

        await FilterHttpStreamAsync(clientSsl, upstreamSsl, host, ct).ConfigureAwait(false);
    }

    private async Task HandlePlainHttpAsync(NetworkStream clientStream, string[] headerLines, byte[] extraBody, CancellationToken ct)
    {
        var reqParts = headerLines[0].Split(' ');
        if (reqParts.Length < 3 || !Uri.TryCreate(reqParts[1], UriKind.Absolute, out var uri)) return;

        var host = uri.Host.ToLowerInvariant();
        if (_engine.IsBlocked(host) || AdPathRx.IsMatch(uri.PathAndQuery))
        {
            RequestHandled?.Invoke(host, true);
            var blockResp = Encoding.ASCII.GetBytes("HTTP/1.1 204 No Content\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
            await clientStream.WriteAsync(blockResp, ct).ConfigureAwait(false);
            return;
        }
        RequestHandled?.Invoke(host, false);

        using var upstream = new TcpClient();
        upstream.ReceiveTimeout = 15000;
        upstream.SendTimeout = 15000;
        await upstream.ConnectAsync(host, uri.Port, ct).ConfigureAwait(false);
        var upStream = upstream.GetStream();

        var sb = new StringBuilder();
        sb.Append(reqParts[0]).Append(' ').Append(uri.PathAndQuery).Append(' ').Append(reqParts[2]).Append("\r\n");
        for (int i = 1; i < headerLines.Length; i++)
        {
            var colon = headerLines[i].IndexOf(':');
            if (colon <= 0) continue;
            var name = headerLines[i][..colon].Trim();
            if (StripRequestHeaders.Contains(name)) continue;
            if (name.Equals("Connection", StringComparison.OrdinalIgnoreCase)) continue;
            sb.Append(headerLines[i]).Append("\r\n");
        }
        sb.Append("Connection: close\r\n\r\n");

        await upStream.WriteAsync(Encoding.ASCII.GetBytes(sb.ToString()), ct).ConfigureAwait(false);
        if (extraBody.Length > 0) await upStream.WriteAsync(extraBody, ct).ConfigureAwait(false);
        await RelayBidirectionalAsync(clientStream, upStream, ct).ConfigureAwait(false);
    }

    private async Task FilterHttpStreamAsync(SslStream clientSsl, SslStream upstreamSsl, string host, CancellationToken ct)
    {
        var reqHeader = await ReadHeadersAsync(clientSsl, ct).ConfigureAwait(false);
        if (reqHeader == null) return;

        var lines = reqHeader.Value.Text.Split("\r\n", StringSplitOptions.RemoveEmptyEntries);
        if (lines.Length == 0) return;

        var reqParts = lines[0].Split(' ');
        if (reqParts.Length >= 3)
        {
            var path = reqParts[1];
            if (AdPathRx.IsMatch(path))
            {
                RequestHandled?.Invoke(host, true);
                var resp = Encoding.ASCII.GetBytes("HTTP/1.1 204 No Content\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                await clientSsl.WriteAsync(resp, ct).ConfigureAwait(false);
                return;
            }
        }

        var sb = new StringBuilder();
        sb.Append(lines[0]).Append("\r\n");
        for (int i = 1; i < lines.Length; i++)
        {
            var colon = lines[i].IndexOf(':');
            if (colon <= 0) continue;
            var name = lines[i][..colon].Trim();
            if (StripRequestHeaders.Contains(name) || name.Equals("Connection", StringComparison.OrdinalIgnoreCase))
                continue;
            sb.Append(lines[i]).Append("\r\n");
        }
        sb.Append("Connection: close\r\n\r\n");

        await upstreamSsl.WriteAsync(Encoding.ASCII.GetBytes(sb.ToString()), ct).ConfigureAwait(false);
        if (reqHeader.Value.Extra.Length > 0)
            await upstreamSsl.WriteAsync(reqHeader.Value.Extra, ct).ConfigureAwait(false);

        await RelayBidirectionalAsync(clientSsl, upstreamSsl, ct).ConfigureAwait(false);
    }

    private static async Task<(string Text, byte[] Extra)?> ReadHeadersAsync(Stream stream, CancellationToken ct)
    {
        var buf = new byte[16384];
        int total = 0;
        while (total < buf.Length)
        {
            int n = await stream.ReadAsync(buf.AsMemory(total, buf.Length - total), ct).ConfigureAwait(false);
            if (n <= 0) return null;
            total += n;
            var end = FindHeaderEnd(buf, total);
            if (end >= 0)
            {
                var text = Encoding.ASCII.GetString(buf, 0, end);
                int extraStart = end + 4;
                int extraLen = total - extraStart;
                var extra = new byte[extraLen];
                if (extraLen > 0) Buffer.BlockCopy(buf, extraStart, extra, 0, extraLen);
                return (text, extra);
            }
        }
        return null;
    }

    private static int FindHeaderEnd(byte[] buf, int len)
    {
        for (int i = 0; i <= len - 4; i++)
        {
            if (buf[i] == '\r' && buf[i + 1] == '\n' && buf[i + 2] == '\r' && buf[i + 3] == '\n')
                return i;
        }
        return -1;
    }

    private static async Task RelayBidirectionalAsync(Stream a, Stream b, CancellationToken ct)
    {
        var t1 = a.CopyToAsync(b, 16384, ct);
        var t2 = b.CopyToAsync(a, 16384, ct);
        await Task.WhenAny(t1, t2).ConfigureAwait(false);
    }

    public void Dispose()
    {
        try { _cts?.Cancel(); } catch { }
        try { _listener?.Stop(); } catch { }
        _cts?.Dispose();
    }
}

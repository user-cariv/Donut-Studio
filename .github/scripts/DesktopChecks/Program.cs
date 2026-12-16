using System.Net.Sockets;
using DonutBoost.Models;
using System.Net.NetworkInformation;
using System.Reflection;
using DonutBlocker.Services;
using WinIsland;
using Google.Apis.Calendar.v3;
using Google.Apis.Services;
using Google.Apis.Http;
using System.Net;
using System.Text;

if (Environment.GetEnvironmentVariable("RUNNER_ENVIRONMENT") == "github-hosted"
    && Environment.GetEnvironmentVariable("RUNNER_OS") == "Windows")
{
    var adapter = NetworkInterface.GetAllNetworkInterfaces().First(n => n.Supports(NetworkInterfaceComponent.IPv4));
    int index = adapter.GetIPProperties().GetIPv4Properties().Index;
    var state = new AppSettings { DnsActive = true };
    state.Backups.Add(new AdapterBackup { AdapterId = Guid.NewGuid().ToString(), Index = index });
    DnsConfigurator.RestoreAll(state);
    var saved = AppSettings.Load(true);
    if (saved.Backups.Count != 1 || saved.DnsActive) throw new Exception("Offline backup lost");

    var engine = new BlockEngine();
    engine.Set(["ads.example.test"], [], []);
    for (int attempt = 0; attempt < 2; attempt++)
    {
        using var server = new DnsServer(engine, new UpstreamResolver());
        if (!server.Start(out var error)) throw new Exception(error);
        using var udp = new UdpClient(AddressFamily.InterNetwork);
        udp.Connect(IPAddress.Loopback, 53);
        foreach (byte type in new byte[] { 1, 28 })
        {
            var bytes = Convert.FromHexString("12340100000100000000000003616473076578616D706C6504746573740000010001");
            bytes[^3] = type;
            await udp.SendAsync(bytes, bytes.Length);
            var reply = (await udp.ReceiveAsync().WaitAsync(TimeSpan.FromSeconds(5))).Buffer;
            int length = type == 1 ? 4 : 16;
            if (reply.Length != bytes.Length + 12 + length || reply[7] != 1 ||
                reply[^length..].Any(x => x != 0)) throw new Exception("Wrong DNS response");
        }
    }
    Console.WriteLine("Disconnected adapter persistence and IPv4/IPv6 DNS answers after restart passed");
}
if (DownloadSession.FormatETAFromSeconds(double.MaxValue) != "--:--" ||
    DownloadSession.FormatETAFromSeconds(0.1) != "00m 01s" ||
    DownloadSession.FormatETAFromSeconds(3600) != "1h 00m 00s")
    throw new Exception("ETA formatting failed");
Console.WriteLine("Boost ETA boundary checks passed");
var google = new GoogleCalendarService();
using var client = new CalendarService(new BaseClientService.Initializer { HttpClientFactory = new FakeFactory(), ApplicationName = "test" });
typeof(GoogleCalendarService).GetField("_svc", BindingFlags.NonPublic | BindingFlags.Instance)!.SetValue(google, client);
if ((await google.GetNextAsync())?.Title != "Meeting") throw new Exception(google.Error ?? "wrong meeting");
Console.WriteLine("Calendar all-day, declined, pagination and timed event passed");
class FakeFactory : Google.Apis.Http.HttpClientFactory
{
    protected override HttpMessageHandler CreateHandler(CreateHttpClientArgs args) => new Handler();
}
class Handler : HttpMessageHandler
{
    int count;
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken token)
    {
        if (++count > 2) throw new Exception("excess requests");
        string data = req.RequestUri!.Query.Contains("pageToken=next") ?
        """{"items":[{"id":"old","start":{"dateTime":"2001-01-01T13:00:00Z"},"end":{"dateTime":"2001-01-01T14:00:00Z"}},{"id":"m","summary":"Meeting","start":{"dateTime":"2027-01-05T13:00:00Z"},"end":{"dateTime":"2027-01-05T14:00:00Z"}}]}""" :
        """{"nextPageToken":"next","items":[{"start":{"date":"2027-01-04"}},{"start":{"dateTime":"2027-01-05T11:00:00Z"},"attendees":[{"self":true,"responseStatus":"declined"}]}]}""";
        data = data.Replace("2027-01-05", DateTime.UtcNow.AddDays(1).ToString("yyyy-MM-dd"));
        return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(data, Encoding.UTF8, "application/json") });
    }
}
namespace DonutBlocker.Services { static class AppPaths { public static string Settings => "test-settings.json"; public static void Ensure() { } } }

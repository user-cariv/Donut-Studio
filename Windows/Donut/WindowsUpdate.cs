using System.IO;
using System.Net.Http;
using System.Net.Http.Json;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace Donut;

internal sealed record WindowsUpdate(Version Version, Uri DownloadUrl, string Digest)
{
    private const string Repository = "user-cariv/Donut-Studio";
    private static readonly string[] AssetNames = ["Install-Donut-Convert.exe", "Install-Donut-Convert-win-x64.exe"];
    private const int PageSize = 100;
    private static readonly HttpClient Client = new();

    internal static Task<WindowsUpdate?> FindAsync() =>
        FindAsync(Client, typeof(WindowsUpdate).Assembly.GetName().Version!);

    internal static async Task<WindowsUpdate?> FindAsync(HttpClient client, Version installedVersion)
    {
        if (RuntimeInformation.ProcessArchitecture != Architecture.X64)
            throw new PlatformNotSupportedException("The update channel provides the Windows x64 installer.");

        try
        {
            using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(8));
            var url = "https://user-cariv.github.io/Donut-Studio/convert-windows.json?t=" +
                DateTimeOffset.UtcNow.ToUnixTimeSeconds();
            var feed = await client.GetFromJsonAsync<WindowsFeed>(url, timeout.Token);
            if (feed?.Version is not string number ||
                !Regex.IsMatch(number, @"\A[0-9]+\.[0-9]+\.[0-9]+\z") ||
                !Version.TryParse(number + ".0", out var version) ||
                !Regex.IsMatch(feed.Sha256 ?? "", @"\A[0-9a-fA-F]{64}\z"))
                throw new InvalidDataException("Invalid Donut Convert update manifest.");

            if (version >= installedVersion)
            {
                if (version == installedVersion) return null;
                var installer = new Uri($"https://github.com/{Repository}/releases/download/windows-v{number}/{AssetNames[0]}");
                return new WindowsUpdate(version, installer, "sha256:" + feed.Sha256);
            }
            // A release may reach GitHub before the website has finished deploying.
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException
            or System.Text.Json.JsonException or InvalidDataException or IOException)
        {
            // The release API is independent of the website.
        }

        using var fallbackTimeout = new CancellationTokenSource(TimeSpan.FromSeconds(20));
        WindowsUpdate? latest = null;
        for (int page = 1; ; page++)
        {
            using var request = new HttpRequestMessage(HttpMethod.Get,
                $"https://api.github.com/repos/{Repository}/releases?per_page={PageSize}&page={page}");
            request.Headers.UserAgent.ParseAdd("Donut-Convert");
            request.Headers.Accept.ParseAdd("application/vnd.github+json");
            using var response = await client.SendAsync(request, fallbackTimeout.Token);
            response.EnsureSuccessStatusCode();
            var releases = await response.Content.ReadFromJsonAsync<Release[]>(fallbackTimeout.Token)
                ?? throw new InvalidDataException("GitHub returned an empty release list.");

            foreach (var release in releases)
            {
                if (release.Draft || release.Prerelease ||
                    !Regex.IsMatch(release.Tag, @"\Awindows-v[0-9]+\.[0-9]+\.[0-9]+\z") ||
                    !Version.TryParse(release.Tag["windows-v".Length..] + ".0", out var version) ||
                    version <= (latest?.Version ?? installedVersion))
                    continue;

                foreach (string assetName in AssetNames)
                {
                    string expectedUrl = $"https://github.com/{Repository}/releases/download/{release.Tag}/{assetName}";
                    var asset = release.Assets.FirstOrDefault(asset =>
                        asset.Name == assetName && asset.DownloadUrl == expectedUrl && asset.State == "uploaded");
                    if (asset is null || !Regex.IsMatch(asset.Digest ?? "", @"\Asha256:[0-9a-fA-F]{64}\z"))
                        continue;

                    latest = new WindowsUpdate(version, new Uri(expectedUrl), asset.Digest!);
                    break;
                }
            }

            if (releases.Length < PageSize)
                return latest;
        }
    }

    private sealed record WindowsFeed(string? Version, string? Sha256);

    internal async Task<string> DownloadAsync()
    {
        if (!Regex.IsMatch(Digest, @"\Asha256:[0-9a-fA-F]{64}\z"))
            throw new InvalidDataException("GitHub did not provide a valid installer checksum.");

        string directory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "Donut Convert", "Updates");
        Directory.CreateDirectory(directory);
        string path = Path.Combine(directory, $"Donut-Convert-Setup-{Guid.NewGuid():N}.exe");
        using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(15));
        try
        {
            using var response = await Client.GetAsync(DownloadUrl, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
            response.EnsureSuccessStatusCode();
            await using var file = new FileStream(path, FileMode.CreateNew, FileAccess.ReadWrite,
                FileShare.None, 81920, FileOptions.Asynchronous);
            await response.Content.CopyToAsync(file, timeout.Token);
            file.Position = 0;
            byte[] hash = await SHA256.HashDataAsync(file, timeout.Token);
            if (!Convert.ToHexString(hash).Equals(Digest["sha256:".Length..], StringComparison.OrdinalIgnoreCase))
                throw new InvalidDataException("The downloaded installer did not match its published checksum.");
            return path;
        }
        catch
        {
            DeleteInstaller(path);
            throw;
        }
    }

    internal static void DeleteInstaller(string path)
    {
        try
        {
            File.Delete(path);
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }

    private sealed record Release(
        [property: JsonPropertyName("tag_name")] string Tag,
        bool Draft,
        bool Prerelease,
        Asset[] Assets);

    private sealed record Asset(
        string Name,
        string State,
        [property: JsonPropertyName("browser_download_url")] string DownloadUrl,
        string? Digest);
}

using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Security.Cryptography;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading;
using System.Threading.Tasks;

namespace DonutLauncher.Services;

public sealed class UpdateManifest
{
    [JsonPropertyName("latestVersion")]
    public string LatestVersion { get; set; } = "";

    [JsonPropertyName("releaseDate")]
    public string ReleaseDate { get; set; } = "";

    [JsonPropertyName("releaseNotes")]
    public string ReleaseNotes { get; set; } = "";

    [JsonPropertyName("downloadUrl")]
    public string DownloadUrl { get; set; } = "";

    [JsonPropertyName("fallbackUrl")]
    public string FallbackUrl { get; set; } = "";

    [JsonPropertyName("installerSha256")]
    public string InstallerSha256 { get; set; } = "";
}

/// <summary>
/// Checks Donut Studio release feeds for newer Donut Launcher builds,
/// verifies SHA-256 digests, and installs updates in-app.
/// </summary>
public static class UpdateManager
{
    public const string ReleaseBaseUrl = "https://user-cariv.github.io/Donut-Studio";
    public const string ManifestUrl = ReleaseBaseUrl + "/launcher-version.json";
    private const long MaxInstallerBytes = 256L * 1024 * 1024;

    private static readonly HttpClient Http = new(new SocketsHttpHandler { AllowAutoRedirect = false })
    {
        Timeout = TimeSpan.FromSeconds(30)
    };

    static UpdateManager()
    {
        Http.DefaultRequestHeaders.UserAgent.ParseAdd("DonutLauncher-AutoUpdater/1.0");
    }

    public static string CurrentVersion
    {
        get
        {
            var v = Assembly.GetExecutingAssembly().GetName().Version;
            return v is null ? "1.0.0" : $"{v.Major}.{v.Minor}.{Math.Max(0, v.Build)}";
        }
    }

    public static string NormalizeVersion(string v)
    {
        v = (v ?? "").Trim().TrimStart('v', 'V');
        var core = v.Split('-', 2)[0];
        var parts = core.Split('.');
        if (parts.Length == 1 && !string.IsNullOrWhiteSpace(parts[0])) return $"{parts[0]}.0.0";
        if (parts.Length == 2) return $"{parts[0]}.{parts[1]}.0";
        return core;
    }

    public static bool IsVersionNewer(string latestStr, string currentStr)
    {
        if (Version.TryParse(NormalizeVersion(latestStr), out var latest)
            && Version.TryParse(NormalizeVersion(currentStr), out var current))
        {
            return latest > current;
        }
        return false;
    }

    public static bool IsValidSha256(string? value) =>
        !string.IsNullOrWhiteSpace(value) && value.Length == 64 && value.All(Uri.IsHexDigit);

    public static bool IsTrustedDownloadUrl(string? value)
    {
        if (string.IsNullOrWhiteSpace(value) || !Uri.TryCreate(value, UriKind.Absolute, out var uri))
            return false;
        if (!string.Equals(uri.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase))
            return false;
        if (!uri.IsDefaultPort || uri.UserInfo.Length != 0 || uri.Query.Length != 0 || uri.Fragment.Length != 0
            || !string.Equals(uri.Host, "user-cariv.github.io", StringComparison.OrdinalIgnoreCase))
            return false;
        return System.Text.RegularExpressions.Regex.IsMatch(uri.AbsolutePath,
            @"^/Donut-Studio/(?:updates/launcher/[0-9]+\.[0-9]+\.[0-9]+/)?(?:Install%20Donut%20Launcher\.exe|DonutLauncher-update\.zip)$");
    }

    public static UpdateManifest? ParseManifest(string json)
    {
        try
        {
            var manifest = JsonSerializer.Deserialize<UpdateManifest>(json);
            if (manifest is null
                || !Version.TryParse(NormalizeVersion(manifest.LatestVersion), out _)
                || !IsValidSha256(manifest.InstallerSha256)
                || !IsTrustedDownloadUrl(manifest.DownloadUrl))
            {
                return null;
            }
            return manifest;
        }
        catch
        {
            return null;
        }
    }

    public static async Task<(bool HasUpdate, UpdateManifest? Manifest)> CheckForUpdatesAsync(
        CancellationToken cancellationToken = default)
    {
        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(TimeSpan.FromSeconds(8));
            using var response = await Http.GetAsync(
                $"{ManifestUrl}?t={DateTimeOffset.UtcNow.ToUnixTimeMilliseconds()}", timeout.Token);
            if (!response.IsSuccessStatusCode) return (false, null);
            var json = await response.Content.ReadAsStringAsync(timeout.Token);
            var manifest = ParseManifest(json);
            if (manifest is null) return (false, null);
            return (IsVersionNewer(manifest.LatestVersion, CurrentVersion), manifest);
        }
        catch
        {
            return (false, null);
        }
    }

    public static async Task<bool> DownloadAndInstallUpdateAsync(
        UpdateManifest manifest,
        Action<int, long, long> onProgress,
        Action<string> onStatus,
        CancellationToken cancellationToken = default)
    {
        var candidates = new[] { manifest.DownloadUrl, manifest.FallbackUrl }
            .Where(IsTrustedDownloadUrl)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();
        if (!IsVersionNewer(manifest.LatestVersion, CurrentVersion) || candidates.Length == 0 || !IsValidSha256(manifest.InstallerSha256))
            return false;

        bool isZip = false;
        var tempDir = Path.Combine(Path.GetTempPath(), "DonutLauncher_Update", Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(tempDir);
        string packagePath = Path.Combine(tempDir, "Install Donut Launcher.exe");

        bool launchedUpdater = false;
        try
        {
            string? downloadedUrl = null;
            foreach (var url in candidates)
            {
                var candidateZip = url.EndsWith(".zip", StringComparison.OrdinalIgnoreCase);
                var candidatePath = Path.Combine(tempDir, candidateZip ? "DonutLauncher-update.zip" : "Install Donut Launcher.exe");
                try
                {
                    await DownloadVerifiedFileAsync(url, candidatePath, manifest.InstallerSha256, onProgress, onStatus, cancellationToken);
                    downloadedUrl = url;
                    isZip = candidateZip;
                    packagePath = candidatePath;
                    break;
                }
                catch when (!cancellationToken.IsCancellationRequested && url != candidates.Last())
                {
                }
            }
            if (downloadedUrl is null) return false;

            if (isZip)
            {
                onStatus("Extracting update…");
                var extractDir = Path.Combine(tempDir, "staged");
                using (var archive = ZipFile.OpenRead(packagePath))
                {
                    if (archive.Entries.Count > 5000 || archive.Entries.Sum(entry => entry.Length) > 4 * MaxInstallerBytes
                        || archive.GetEntry("DonutLauncher.exe") is null)
                        throw new InvalidDataException("Invalid launcher archive.");
                    archive.ExtractToDirectory(extractDir);
                }
                var currentExe = Environment.ProcessPath ?? Process.GetCurrentProcess().MainModule?.FileName;
                if (string.IsNullOrWhiteSpace(currentExe)) return false;
                var appDir = Path.GetDirectoryName(currentExe)!;
                var scriptPath = Path.Combine(tempDir, "apply-update.ps1");
                var pid = Process.GetCurrentProcess().Id.ToString();
                const string psScript = """
                $ErrorActionPreference = 'Stop'
                try {
                    $targetPid = [int]$env:DONUT_UPD_PID
                    while (Get-Process -Id $targetPid -ErrorAction SilentlyContinue) { Start-Sleep -Milliseconds 300 }
                    Get-ChildItem -LiteralPath $env:DONUT_UPD_EXTRACT -Force | Copy-Item -Destination $env:DONUT_UPD_APPDIR -Recurse -Force
                    Start-Process -FilePath $env:DONUT_UPD_EXE -ArgumentList '--after-update'
                } catch {
                    Add-Type -AssemblyName PresentationFramework
                    [System.Windows.MessageBox]::Show('The update did not finish. Open Donut Launcher and try again.', 'Donut Launcher') | Out-Null
                } finally {
                    Remove-Item -LiteralPath $env:DONUT_UPD_TEMP -Recurse -Force -ErrorAction SilentlyContinue
                }
                """;
                File.WriteAllText(scriptPath, psScript);
                var psiZip = new ProcessStartInfo
                {
                    FileName = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
                    Arguments = $"-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"{scriptPath}\"",
                    UseShellExecute = false,
                    CreateNoWindow = true
                };
                psiZip.Environment["DONUT_UPD_PID"] = pid;
                psiZip.Environment["DONUT_UPD_EXTRACT"] = extractDir;
                psiZip.Environment["DONUT_UPD_APPDIR"] = appDir;
                psiZip.Environment["DONUT_UPD_EXE"] = currentExe;
                psiZip.Environment["DONUT_UPD_TEMP"] = tempDir;
                if (Process.Start(psiZip) is null) return false;
                launchedUpdater = true;
                System.Windows.Application.Current?.Dispatcher.Invoke(() => System.Windows.Application.Current.Shutdown());
                return true;
            }

            onStatus("Installing update...");
            var currentExePath = Environment.ProcessPath ?? Process.GetCurrentProcess().MainModule?.FileName ?? "";
            var installerRunner = Path.Combine(tempDir, "run-installer.ps1");
            const string runnerScript = """
            $ErrorActionPreference = 'Stop'
            try {
                Wait-Process -Id ([int]$env:DONUT_UPD_PID) -ErrorAction SilentlyContinue
                $p = Start-Process -FilePath $env:DONUT_UPD_PKG -ArgumentList '/VERYSILENT /SUPPRESSMSGBOXES /CLOSEAPPLICATIONS /NORESTART' -Wait -PassThru
                if (!$p -or $p.ExitCode -ne 0) { throw 'Installer failed' }
                if ( -not [string]::IsNullOrWhiteSpace($env:DONUT_UPD_EXE) -and (Test-Path -LiteralPath $env:DONUT_UPD_EXE)) {
                    Start-Process -FilePath $env:DONUT_UPD_EXE -ArgumentList '--after-update'
                }
            } catch {
                Add-Type -AssemblyName PresentationFramework
                [System.Windows.MessageBox]::Show('The update did not finish. Open Donut Launcher and try again.', 'Donut Launcher') | Out-Null
            } finally {
                Remove-Item -LiteralPath $env:DONUT_UPD_TEMP -Recurse -Force -ErrorAction SilentlyContinue
            }
            """;
            File.WriteAllText(installerRunner, runnerScript);
            var psiExe = new ProcessStartInfo
            {
                FileName = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
                Arguments = $"-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"{installerRunner}\"",
                UseShellExecute = false,
                CreateNoWindow = true
            };
            psiExe.Environment["DONUT_UPD_PID"] = Environment.ProcessId.ToString();
            psiExe.Environment["DONUT_UPD_PKG"] = packagePath;
            psiExe.Environment["DONUT_UPD_EXE"] = currentExePath;
            psiExe.Environment["DONUT_UPD_TEMP"] = tempDir;
            var runnerProc = Process.Start(psiExe);
            if (runnerProc is null) return false;
            launchedUpdater = true;
            System.Windows.Application.Current?.Dispatcher.Invoke(() => System.Windows.Application.Current.Shutdown());
            return true;
        }
        finally
        {
            if (!launchedUpdater)
            {
                try { Directory.Delete(tempDir, true); } catch { }
            }
        }
    }

    private static async Task DownloadVerifiedFileAsync(
        string url,
        string destinationPath,
        string expectedSha256,
        Action<int, long, long> onProgress,
        Action<string> onStatus,
        CancellationToken token)
    {
        onStatus("Downloading update…");
        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(token);
        timeout.CancelAfter(TimeSpan.FromMinutes(10));
        token = timeout.Token;
        using var response = await Http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, token);
        response.EnsureSuccessStatusCode();
        var total = response.Content.Headers.ContentLength ?? 0;
        if (total > MaxInstallerBytes)
            throw new InvalidDataException("Update package exceeded maximum size.");

        await using var stream = await response.Content.ReadAsStreamAsync(token);
        using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
        long read = 0;
        int lastPct = -1;
        var buffer = new byte[64 * 1024];
        await using (var fs = new FileStream(destinationPath, FileMode.Create, FileAccess.Write, FileShare.None, buffer.Length, true))
        {
            while (true)
            {
                int n = await stream.ReadAsync(buffer.AsMemory(), token);
                if (n == 0) break;
                read += n;
                if (read > MaxInstallerBytes)
                    throw new InvalidDataException("Update package exceeded maximum size.");
                await fs.WriteAsync(buffer.AsMemory(0, n), token);
                hash.AppendData(buffer, 0, n);
                if (total > 0)
                {
                    int pct = Math.Min(99, (int)(100.0 * read / total));
                    if (pct != lastPct)
                    {
                        lastPct = pct;
                        onProgress(pct, read, total);
                    }
                }
            }
        }

        onStatus("Verifying SHA-256 checksum…");
        var actual = Convert.ToHexString(hash.GetHashAndReset());
        if (!string.Equals(actual, expectedSha256, StringComparison.OrdinalIgnoreCase))
            throw new InvalidDataException("Update SHA-256 verification failed.");
    }
}

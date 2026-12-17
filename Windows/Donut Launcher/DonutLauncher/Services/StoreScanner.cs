using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace DonutLauncher.Services;

public static class StoreScanner
{
    public static List<GameEntry> ScanAll(IEnumerable<GameEntry>? existing = null)
    {
        var previous = (existing ?? Array.Empty<GameEntry>()).ToDictionary(g => g.Id, g => g, StringComparer.OrdinalIgnoreCase);
        var found = new Dictionary<string, GameEntry>(StringComparer.OrdinalIgnoreCase);

        foreach (var item in ScanSteam()) found[item.Id] = item;
        foreach (var item in ScanEpic()) found[item.Id] = item;
        foreach (var item in ScanGog()) found[item.Id] = item;
        foreach (var item in ScanXbox()) found[item.Id] = item;

        // Preserve custom games and user metadata (favorites, collections, custom artwork, launch args, playtime).
        foreach (var old in previous.Values)
        {
            if (old.Store == GameStore.Custom)
            {
                found[old.Id] = old;
                continue;
            }
            if (found.TryGetValue(old.Id, out var fresh))
            {
                fresh.Favorite = old.Favorite;
                fresh.HighPriority = old.HighPriority;
                fresh.PreferDirectLaunch = old.PreferDirectLaunch;
                fresh.LaunchArguments = old.LaunchArguments;
                fresh.CustomArtworkPath = old.CustomArtworkPath;
                fresh.LastPlayedUtc = old.LastPlayedUtc;
                fresh.PlaySeconds = old.PlaySeconds;
                fresh.Collections = new List<string>(old.Collections);
                if (!string.IsNullOrWhiteSpace(old.ExecutablePath) && File.Exists(old.ExecutablePath))
                    fresh.ExecutablePath = old.ExecutablePath;
            }
        }

        return found.Values.OrderBy(g => g.Title, StringComparer.OrdinalIgnoreCase).ToList();
    }

    private static string? GetSteamInstallPath() =>
        Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam", "SteamPath", null) as string
        ?? Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath", null) as string;

    public static List<DetectedStoreClient> DetectInstalledSources(IEnumerable<GameEntry> games)
    {
        var byStore = games.GroupBy(g => g.Store).ToDictionary(grp => grp.Key, grp => grp.Count());
        int CountOf(GameStore s) => byStore.TryGetValue(s, out var c) ? c : 0;

        var steamPath = GetSteamInstallPath();
        var steamUser = ReadSteamPersonaName(steamPath);
        var epicManifests = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
            "Epic", "EpicGamesLauncher", "Data", "Manifests");
        var gogClient = Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\GOG.com\GalaxyClient\paths", "client", null) as string;
        var xboxExists = CountOf(GameStore.Xbox) > 0
            || DriveInfo.GetDrives().Any(d => d.IsReady && d.DriveType == DriveType.Fixed && File.Exists(Path.Combine(d.RootDirectory.FullName, ".GamingRoot")));

        return new List<DetectedStoreClient>
        {
            new("steam", "Steam", !string.IsNullOrWhiteSpace(steamPath) && Directory.Exists(steamPath), steamUser, CountOf(GameStore.Steam)),
            new("epic", "Epic Games", Directory.Exists(epicManifests) || CountOf(GameStore.Epic) > 0, "", CountOf(GameStore.Epic)),
            new("gog", "GOG", (!string.IsNullOrWhiteSpace(gogClient) && Directory.Exists(gogClient)) || CountOf(GameStore.GOG) > 0, "", CountOf(GameStore.GOG)),
            new("xbox", "Xbox", xboxExists, "", CountOf(GameStore.Xbox)),
        };
    }

    private static string ReadSteamPersonaName(string? steamPath)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(steamPath)) return string.Empty;
            var loginVdf = Path.Combine(steamPath, "config", "loginusers.vdf");
            if (!File.Exists(loginVdf)) return string.Empty;
            var text = File.ReadAllText(loginVdf);
            var mostRecent = Regex.Match(text, @"""PersonaName""\s+""([^""]+)""", RegexOptions.IgnoreCase);
            return mostRecent.Success ? mostRecent.Groups[1].Value.Trim() : string.Empty;
        }
        catch { return string.Empty; }
    }

    public static List<GameEntry> ScanSteam()
    {
        var list = new List<GameEntry>();
        try
        {
            var steamPath = GetSteamInstallPath();
            if (string.IsNullOrWhiteSpace(steamPath) || !Directory.Exists(steamPath)) return list;

            var libs = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { Path.GetFullPath(steamPath) };
            var vdfPath = Path.Combine(steamPath, "steamapps", "libraryfolders.vdf");
            if (File.Exists(vdfPath))
            {
                foreach (var p in ParseLibraryFoldersVdf(File.ReadAllText(vdfPath)))
                {
                    if (Directory.Exists(p)) libs.Add(Path.GetFullPath(p));
                }
            }

            foreach (var lib in libs)
            {
                var appsDir = Path.Combine(lib, "steamapps");
                if (!Directory.Exists(appsDir)) continue;
                foreach (var acf in Directory.EnumerateFiles(appsDir, "appmanifest_*.acf"))
                {
                    var parsed = ParseAppManifest(File.ReadAllText(acf), appsDir);
                    if (parsed is not null) list.Add(parsed);
                }
            }
        }
        catch { }
        return list;
    }

    public static IEnumerable<string> ParseLibraryFoldersVdf(string text)
    {
        var matches = Regex.Matches(text, "\"path\"\\s+\"([^\"]+)\"", RegexOptions.IgnoreCase);
        foreach (Match m in matches)
        {
            var raw = m.Groups[1].Value.Replace(@"\\", @"\");
            if (!string.IsNullOrWhiteSpace(raw)) yield return raw;
        }
    }

    private static string SanitizeIdToken(string raw)
    {
        var clean = Regex.Replace((raw ?? "").ToLowerInvariant(), @"[^a-z0-9_-]+", "-").Trim('-');
        return string.IsNullOrEmpty(clean) ? "item" : clean;
    }

    public static GameEntry? ParseAppManifest(string text, string steamAppsDirectory)
    {
        string? Field(string key)
        {
            var m = Regex.Match(text, $"\"{Regex.Escape(key)}\"\\s+\"([^\"]*)\"", RegexOptions.IgnoreCase);
            return m.Success ? m.Groups[1].Value : null;
        }
        var appId = Field("appid");
        var name = Field("name");
        var installDir = Field("installdir");
        if (string.IsNullOrWhiteSpace(appId) || string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(installDir))
            return null;
        if (name.Contains("Steamworks Common Redistributables", StringComparison.OrdinalIgnoreCase))
            return null;

        var commonRoot = Path.GetFullPath(Path.Combine(steamAppsDirectory, "common"));
        var fullInstall = Path.GetFullPath(Path.Combine(commonRoot, installDir));
        if (!fullInstall.StartsWith(commonRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)
            && !string.Equals(fullInstall, commonRoot, StringComparison.OrdinalIgnoreCase))
            return null;

        long.TryParse(Field("SizeOnDisk"), out var sizeBytes);
        return new GameEntry
        {
            Id = $"steam:{SanitizeIdToken(appId)}",
            Store = GameStore.Steam,
            StoreId = appId,
            Title = name,
            InstallPath = fullInstall,
            ExecutablePath = FindLikelyExecutable(fullInstall, name),
            SizeBytes = sizeBytes,
        };
    }

    public static List<GameEntry> ScanEpic()
    {
        var list = new List<GameEntry>();
        try
        {
            var manifestsDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
                "Epic", "EpicGamesLauncher", "Data", "Manifests");
            if (!Directory.Exists(manifestsDir)) return list;

            foreach (var file in Directory.EnumerateFiles(manifestsDir, "*.item"))
            {
                var parsed = ParseEpicManifest(File.ReadAllText(file));
                if (parsed is not null) list.Add(parsed);
            }
        }
        catch { }
        return list;
    }

    public static GameEntry? ParseEpicManifest(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (!root.TryGetProperty("AppName", out var appProp) || !root.TryGetProperty("DisplayName", out var nameProp))
                return null;
            var appName = appProp.GetString();
            var title = nameProp.GetString();
            var location = root.TryGetProperty("InstallLocation", out var locProp) ? locProp.GetString() ?? "" : "";
            var launchExe = root.TryGetProperty("LaunchExecutable", out var exeProp) ? exeProp.GetString() ?? "" : "";
            long size = root.TryGetProperty("InstallSize", out var sizeProp) && sizeProp.TryGetInt64(out var s) ? s : 0;
            if (string.IsNullOrWhiteSpace(appName) || string.IsNullOrWhiteSpace(title)) return null;

            string fullExe = "";
            if (!string.IsNullOrWhiteSpace(location) && !string.IsNullOrWhiteSpace(launchExe))
            {
                var locRoot = Path.GetFullPath(location).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
                var candidate = Path.GetFullPath(Path.Combine(locRoot, launchExe.Replace('/', '\\')));
                if (candidate.StartsWith(locRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                    fullExe = candidate;
            }
            if (string.IsNullOrWhiteSpace(fullExe))
                fullExe = FindLikelyExecutable(location, title);

            return new GameEntry
            {
                Id = $"epic:{SanitizeIdToken(appName)}",
                Store = GameStore.Epic,
                StoreId = appName,
                Title = title,
                InstallPath = location,
                ExecutablePath = fullExe,
                SizeBytes = size,
            };
        }
        catch { return null; }
    }

    public static List<GameEntry> ScanGog()
    {
        var list = new List<GameEntry>();
        foreach (var rootPath in new[] { @"SOFTWARE\WOW6432Node\GOG.com\Games", @"SOFTWARE\GOG.com\Games" })
        {
            try
            {
                using var gamesKey = Registry.LocalMachine.OpenSubKey(rootPath);
                if (gamesKey is null) continue;
                foreach (var subName in gamesKey.GetSubKeyNames())
                {
                    using var sub = gamesKey.OpenSubKey(subName);
                    if (sub is null) continue;
                    var id = (sub.GetValue("gameID") as string) ?? subName;
                    var name = sub.GetValue("gameName") as string;
                    var path = sub.GetValue("path") as string ?? "";
                    var exe = sub.GetValue("exe") as string ?? "";
                    if (string.IsNullOrWhiteSpace(name)) continue;

                    var entry = new GameEntry
                    {
                        Id = $"gog:{SanitizeIdToken(id)}",
                        Store = GameStore.GOG,
                        StoreId = id,
                        Title = name,
                        InstallPath = path,
                        ExecutablePath = !string.IsNullOrWhiteSpace(exe) ? exe : FindLikelyExecutable(path, name),
                    };
                    if (!list.Any(g => g.Id.Equals(entry.Id, StringComparison.OrdinalIgnoreCase)))
                        list.Add(entry);
                }
            }
            catch { }
        }
        return list;
    }

    public static List<GameEntry> ScanXbox()
    {
        var list = new List<GameEntry>();
        try
        {
            foreach (var drive in DriveInfo.GetDrives().Where(d => d.IsReady && d.DriveType == DriveType.Fixed))
            {
                var rootFile = Path.Combine(drive.RootDirectory.FullName, ".GamingRoot");
                if (!File.Exists(rootFile)) continue;
                var xboxGames = Path.Combine(drive.RootDirectory.FullName, "XboxGames");
                if (!Directory.Exists(xboxGames)) continue;
                foreach (var dir in Directory.EnumerateDirectories(xboxGames))
                {
                    var name = Path.GetFileName(dir);
                    if (string.IsNullOrWhiteSpace(name)) continue;
                    var contentDir = Path.Combine(dir, "Content");
                    var helperExe = Path.Combine(contentDir, "gamelaunchhelper.exe");
                    var exe = File.Exists(helperExe)
                        ? helperExe
                        : FindLikelyExecutable(contentDir, name);
                    if (string.IsNullOrWhiteSpace(exe)) exe = FindLikelyExecutable(dir, name);
                    list.Add(new GameEntry
                    {
                        Id = $"xbox:{SanitizeIdToken(name)}",
                        Store = GameStore.Xbox,
                        StoreId = name,
                        Title = name,
                        InstallPath = dir,
                        ExecutablePath = exe,
                    });
                }
            }
        }
        catch { }
        return list;
    }

    public static string FindLikelyExecutable(string folder, string title)
    {
        if (string.IsNullOrWhiteSpace(folder) || !Directory.Exists(folder)) return string.Empty;
        string[] ignored = { "unins", "setup", "install", "redist", "vcredist", "dxsetup", "crash", "report", "easyanticheat", "battleye" };
        var wanted = new string(title.ToLowerInvariant().Where(char.IsLetterOrDigit).ToArray());
        try
        {
            var candidates = Directory.EnumerateFiles(folder, "*.exe", SearchOption.AllDirectories)
                .Take(200)
                .Select(path =>
                {
                    var name = new string(Path.GetFileNameWithoutExtension(path).ToLowerInvariant().Where(char.IsLetterOrDigit).ToArray());
                    if (name != wanted && ignored.Any(k => name.Contains(k, StringComparison.OrdinalIgnoreCase)))
                        return (path, score: int.MinValue);
                    int score = 0;
                    if (!string.IsNullOrEmpty(wanted) && (name.Contains(wanted) || wanted.Contains(name))) score += 100;
                    if (name.Contains("shipping")) score += 30;
                    var depth = path.Substring(folder.Length).Count(c => c == '\\' || c == '/');
                    score -= depth * 10;
                    return (path, score);
                })
                .Where(x => x.score > int.MinValue)
                .OrderByDescending(x => x.score)
                .ThenBy(x => x.path, StringComparer.OrdinalIgnoreCase);

            return candidates.FirstOrDefault().path ?? string.Empty;
        }
        catch { return string.Empty; }
    }
}

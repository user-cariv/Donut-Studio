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
    private static readonly string[] IgnoredXboxFolders = { "gamesave", "systemdata", "temp" };

    public static List<GameEntry> ScanAll(IEnumerable<GameEntry>? existing = null) =>
        ScanAll(existing, customFolders: null, linkedSources: null);

    public static List<GameEntry> ScanAll(
        IEnumerable<GameEntry>? existing,
        IEnumerable<string>? customFolders,
        IEnumerable<LinkedStoreProfile>? linkedSources = null)
    {
        var folders = NormalizeCustomFolders(customFolders);
        var previous = (existing ?? Array.Empty<GameEntry>())
            .Where(g => !string.IsNullOrWhiteSpace(g.Id))
            .GroupBy(g => g.Id, StringComparer.OrdinalIgnoreCase)
            .ToDictionary(grp => grp.Key, grp => grp.First(), StringComparer.OrdinalIgnoreCase);

        var found = new Dictionary<string, GameEntry>(StringComparer.OrdinalIgnoreCase);

        foreach (var item in ScanSteam(folders)) found[item.Id] = item;
        foreach (var item in ScanEpic(folders)) found[item.Id] = item;
        foreach (var item in ScanGog(folders)) found[item.Id] = item;
        foreach (var item in ScanXbox(folders)) found[item.Id] = item;
        var installedPaths = found.Values
            .Where(g => !string.IsNullOrWhiteSpace(g.InstallPath))
            .Select(g => g.InstallPath.TrimEnd(Path.DirectorySeparatorChar))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var item in ScanCustomGameFolders(folders))
            if (!installedPaths.Contains(item.InstallPath.TrimEnd(Path.DirectorySeparatorChar))) found[item.Id] = item;

        var profiles = linkedSources?.Where(p => p.Active).ToList();
        var activeStores = profiles?
            .Select(s => s.Store.Trim().ToLowerInvariant())
            .Where(s => !string.IsNullOrEmpty(s))
            .ToHashSet(StringComparer.OrdinalIgnoreCase);

        var libraries = profiles?.Where(p => p.Library != null).ToList();
        var syncedStores = libraries?.Select(p => p.Store).ToHashSet(StringComparer.OrdinalIgnoreCase);
        bool KeepOwnership(GameStore store) => profiles == null ||
            (store is GameStore.Epic or GameStore.Xbox ? syncedStores! : activeStores!).Contains(StoreKeyOf(store));

        // Preserve custom games, account-owned library titles, and user metadata.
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
                fresh.PlaySeconds = Math.Max(fresh.PlaySeconds, old.PlaySeconds);
                fresh.OwnedByAccount = KeepOwnership(old.Store) && old.OwnedByAccount;
                fresh.Collections = new List<string>(old.Collections);
                if (!string.IsNullOrWhiteSpace(old.ExecutablePath) && File.Exists(old.ExecutablePath))
                    fresh.ExecutablePath = old.ExecutablePath;
                continue;
            }

            if (old.OwnedByAccount)
            {
                if (!KeepOwnership(old.Store)) continue;

                // Keep account-owned game in library as cloud / uninstalled if no longer on disk.
                var cloudCopy = new GameEntry
                {
                    Id = old.Id,
                    Store = old.Store,
                    StoreId = old.StoreId,
                    Title = old.Title,
                    InstallPath = "",
                    ExecutablePath = "",
                    LaunchArguments = old.LaunchArguments,
                    CustomArtworkPath = old.CustomArtworkPath,
                    SizeBytes = 0,
                    Favorite = old.Favorite,
                    HighPriority = old.HighPriority,
                    PreferDirectLaunch = old.PreferDirectLaunch,
                    LastPlayedUtc = old.LastPlayedUtc,
                    PlaySeconds = old.PlaySeconds,
                    OwnedByAccount = true,
                    Collections = new List<string>(old.Collections),
                };
                found[cloudCopy.Id] = cloudCopy;
            }
        }

        if (libraries != null)
            foreach (var source in libraries)
                ApplyLibrary(found, source);

        return found.Values
            .OrderByDescending(g => !string.IsNullOrWhiteSpace(g.InstallPath))
            .ThenBy(g => g.Title, StringComparer.OrdinalIgnoreCase)
            .ToList();
    }

    public static void ApplyLibrary(Dictionary<string, GameEntry> games, LinkedStoreProfile profile)
    {
        if (profile.Library == null) return;
        var store = profile.Store switch
        {
            "steam" => GameStore.Steam, "epic" => GameStore.Epic,
            "xbox" => GameStore.Xbox, "gog" => GameStore.GOG, _ => GameStore.Custom
        };
        if (store == GameStore.Custom) return;
        var remaining = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var (key, title) in profile.Library)
        {
            if (string.IsNullOrWhiteSpace(title) || title.Length > 300) continue;
            if (store is GameStore.Steam or GameStore.GOG
                ? !ulong.TryParse(key, out var id) || id == 0
                : !Regex.IsMatch(key, @"^[A-Za-z0-9_-]{1,128}$")) continue;
            remaining[key] = title;
        }

        // Local Epic app names and Xbox folder names can differ from purchase IDs.
        var byTitle = remaining.GroupBy(pair => TitleKey(pair.Value))
            .Where(group => group.Key.Length > 0 && group.Count() == 1)
            .ToDictionary(group => group.Key, group => group.First().Key);
        var candidates = games.Values.Where(g => g.Store == store)
            .OrderByDescending(Installed).ToList();
        foreach (var game in candidates)
        {
            var key = game.StoreId;
            if (!remaining.ContainsKey(key) && Installed(game) && store is GameStore.Epic or GameStore.Xbox)
                key = byTitle.GetValueOrDefault(TitleKey(game.Title), "");
            if (remaining.Remove(key, out var title))
            {
                game.OwnedByAccount = true;
                if (!Installed(game)) game.Title = title;
            }
            else
            {
                game.OwnedByAccount = false;
                if (!Installed(game)) games.Remove(game.Id);
            }
        }
        foreach (var (key, title) in remaining)
        {
            var id = $"{profile.Store}:{SanitizeIdToken(key)}";
            games.TryAdd(id, new GameEntry { Id = id, Title = title, Store = store, StoreId = key, OwnedByAccount = true });
        }
    }

    internal static bool Installed(GameEntry game) =>
        Directory.Exists(game.InstallPath) || File.Exists(game.ExecutablePath);

    internal static string TitleKey(string title) =>
        Regex.Replace(title.ToUpperInvariant(), @"[^\p{L}\p{N}]+", "");

    public static string StoreKeyOf(GameStore store) => store switch
    {
        GameStore.Steam => "steam",
        GameStore.Epic => "epic",
        GameStore.GOG => "gog",
        GameStore.Xbox => "xbox",
        _ => "custom"
    };

    private static List<string> NormalizeCustomFolders(IEnumerable<string>? customFolders)
    {
        var result = new List<string>();
        if (customFolders is null) return result;
        foreach (var raw in customFolders)
        {
            if (string.IsNullOrWhiteSpace(raw)) continue;
            try
            {
                var full = Path.GetFullPath(raw.Trim());
                if (Directory.Exists(full) && !result.Contains(full, StringComparer.OrdinalIgnoreCase))
                    result.Add(full);
            }
            catch { }
        }
        return result;
    }

    private static IEnumerable<string> GetCandidateDriveRoots()
    {
        foreach (var d in DriveInfo.GetDrives())
        {
            bool ready = false;
            try
            {
                ready = d.IsReady && (d.DriveType == DriveType.Fixed || d.DriveType == DriveType.Removable || d.DriveType == DriveType.Network);
            }
            catch { }
            if (ready) yield return d.RootDirectory.FullName;
        }
    }

    private static string? GetSteamInstallPath() =>
        Registry.GetValue(@"HKEY_CURRENT_USER\Software\Valve\Steam", "SteamPath", null) as string
        ?? Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\Valve\Steam", "InstallPath", null) as string;

    public static List<DetectedStoreClient> DetectInstalledSources(IEnumerable<GameEntry> games)
    {
        var byStore = games.Where(Installed).GroupBy(g => g.Store).ToDictionary(grp => grp.Key, grp => grp.Count());
        int CountOf(GameStore s) => byStore.TryGetValue(s, out var c) ? c : 0;

        var steamPath = GetSteamInstallPath();
        var steamUser = ReadSteamPersonaName(steamPath);
        var epicManifests = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
            "Epic", "EpicGamesLauncher", "Data", "Manifests");
        var epicInstalledDat = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
            "Epic", "UnrealEngineLauncher", "LauncherInstalled.dat");
        var gogClient = Registry.GetValue(@"HKEY_LOCAL_MACHINE\SOFTWARE\WOW6432Node\GOG.com\GalaxyClient\paths", "client", null) as string;
        var xboxExists = CountOf(GameStore.Xbox) > 0
            || GetCandidateDriveRoots().Any(root =>
            {
                var xg = Path.Combine(root, "XboxGames");
                return Directory.Exists(xg) && Directory.EnumerateDirectories(xg).Any(IsValidXboxGameDirectory);
            });

        return new List<DetectedStoreClient>
        {
            new("steam", "Steam", !string.IsNullOrWhiteSpace(steamPath) && Directory.Exists(steamPath), steamUser, CountOf(GameStore.Steam)),
            new("epic", "Epic Games", Directory.Exists(epicManifests) || File.Exists(epicInstalledDat) || CountOf(GameStore.Epic) > 0, "", CountOf(GameStore.Epic)),
            new("gog", "GOG", (!string.IsNullOrWhiteSpace(gogClient) && Directory.Exists(gogClient)) || CountOf(GameStore.GOG) > 0, "", CountOf(GameStore.GOG)),
            new("xbox", "Xbox", xboxExists, "", CountOf(GameStore.Xbox)),
        };
    }

    public static string ReadSteamPersonaName(string? steamPath = null)
    {
        try
        {
            steamPath ??= GetSteamInstallPath();
            if (string.IsNullOrWhiteSpace(steamPath)) return string.Empty;
            var loginVdf = Path.Combine(steamPath, "config", "loginusers.vdf");
            if (!File.Exists(loginVdf)) return string.Empty;
            var text = File.ReadAllText(loginVdf);
            var mostRecent = Regex.Match(text, @"""PersonaName""\s+""([^""]+)""", RegexOptions.IgnoreCase);
            return mostRecent.Success ? mostRecent.Groups[1].Value.Trim() : string.Empty;
        }
        catch { return string.Empty; }
    }

    public static List<GameEntry> ScanSteam(IEnumerable<string>? customFolders = null)
    {
        var byId = new Dictionary<string, GameEntry>(StringComparer.OrdinalIgnoreCase);
        try
        {
            var libs = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            var steamPath = GetSteamInstallPath();
            if (!string.IsNullOrWhiteSpace(steamPath) && Directory.Exists(steamPath))
            {
                libs.Add(Path.GetFullPath(steamPath));
                var vdfPath = Path.Combine(steamPath, "steamapps", "libraryfolders.vdf");
                if (File.Exists(vdfPath))
                {
                    foreach (var p in ParseLibraryFoldersVdf(File.ReadAllText(vdfPath)))
                    {
                        if (Directory.Exists(p)) libs.Add(Path.GetFullPath(p));
                    }
                }
            }

            foreach (var root in GetCandidateDriveRoots())
            {
                var sl = Path.Combine(root, "SteamLibrary");
                if (Directory.Exists(sl)) libs.Add(Path.GetFullPath(sl));
            }

            foreach (var lib in libs)
            {
                try
                {
                    var appsDir = Path.Combine(lib, "steamapps");
                    if (!Directory.Exists(appsDir)) continue;
                    foreach (var acf in Directory.EnumerateFiles(appsDir, "appmanifest_*.acf"))
                    {
                        try
                        {
                            var parsed = ParseAppManifest(File.ReadAllText(acf), appsDir);
                            if (parsed is not null) byId[parsed.Id] = parsed;
                        }
                        catch { }
                    }
                }
                catch { }
            }

            // Also inspect <Drive>:\Games\Steam and any custom folders (per-game ACF or installed executables).
            var extraSteamRoots = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var root in GetCandidateDriveRoots())
            {
                var gs = Path.Combine(root, "Games", "Steam");
                if (Directory.Exists(gs)) extraSteamRoots.Add(gs);
            }
            if (customFolders is not null)
            {
                foreach (var cf in customFolders)
                {
                    if (Path.GetFileName(cf).Equals("steamapps", StringComparison.OrdinalIgnoreCase))
                    {
                        foreach (var acf in Directory.EnumerateFiles(cf, "appmanifest_*.acf"))
                        {
                            var parsed = ParseAppManifest(File.ReadAllText(acf), cf);
                            if (parsed != null) byId[parsed.Id] = parsed;
                        }
                    }
                    var directSteam = Path.Combine(cf, "Steam");
                    if (Directory.Exists(directSteam)) extraSteamRoots.Add(directSteam);
                    var steamApps = Path.Combine(cf, "steamapps");
                    if (Directory.Exists(steamApps))
                    {
                        foreach (var acf in Directory.EnumerateFiles(steamApps, "appmanifest_*.acf"))
                        {
                            var parsed = ParseAppManifest(File.ReadAllText(acf), steamApps);
                            if (parsed is not null) byId[parsed.Id] = parsed;
                        }
                    }
                }
            }

            foreach (var steamDir in extraSteamRoots)
            {
                try
                {
                    foreach (var acf in Directory.EnumerateFiles(steamDir, "appmanifest_*.acf"))
                    {
                        try
                        {
                            var parsed = ParseAppManifest(File.ReadAllText(acf), steamDir);
                            if (parsed is not null) byId[parsed.Id] = parsed;
                        }
                        catch { }
                    }

                    foreach (var subDir in Directory.EnumerateDirectories(steamDir))
                    {
                        try
                        {
                            var subAcfs = Directory.EnumerateFiles(subDir, "appmanifest_*.acf", SearchOption.TopDirectoryOnly).ToList();
                            if (subAcfs.Count > 0)
                            {
                                foreach (var acf in subAcfs)
                                {
                                    try
                                    {
                                        var parsed = ParseAppManifest(File.ReadAllText(acf), subDir);
                                        if (parsed is not null) byId[parsed.Id] = parsed;
                                    }
                                    catch { }
                                }
                                continue;
                            }

                            var title = Path.GetFileName(subDir);
                            if (string.IsNullOrWhiteSpace(title)) continue;
                            var exe = FindLikelyExecutable(subDir, title);
                            if (string.IsNullOrWhiteSpace(exe)) continue;
                            var id = $"steam:{SanitizeIdToken(title)}";
                            if (!byId.ContainsKey(id))
                            {
                                byId[id] = new GameEntry
                                {
                                    Id = id,
                                    Store = GameStore.Steam,
                                    StoreId = title,
                                    Title = title,
                                    InstallPath = subDir,
                                    ExecutablePath = exe,
                                };
                            }
                        }
                        catch { }
                    }
                }
                catch { }
            }
        }
        catch { }
        return byId.Values.Where(g => Directory.Exists(g.InstallPath)).ToList();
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
        if (int.TryParse(Field("StateFlags"), out var flags) && (flags & 4) == 0)
            return null;
        if (name.Contains("Steamworks Common Redistributables", StringComparison.OrdinalIgnoreCase))
            return null;

        var manifestRoot = Path.GetFullPath(steamAppsDirectory);
        var commonRoot = Path.GetFullPath(Path.Combine(manifestRoot, "common"));
        var fullInstall = Path.GetFullPath(Path.Combine(commonRoot, installDir));
        if (!fullInstall.StartsWith(commonRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)
            && !string.Equals(fullInstall, commonRoot, StringComparison.OrdinalIgnoreCase))
            return null;

        // Support manifests co-located inside a per-game folder (e.g. Z:\Games\Steam\<Game>\appmanifest_<id>.acf).
        var dirName = Path.GetFileName(manifestRoot.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar));
        if (!Directory.Exists(fullInstall) && !dirName.Equals("steamapps", StringComparison.OrdinalIgnoreCase))
        {
            var nested = Path.GetFullPath(Path.Combine(manifestRoot, installDir));
            if (nested.StartsWith(manifestRoot + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) && Directory.Exists(nested))
                fullInstall = nested;
            else if (Directory.Exists(manifestRoot))
                fullInstall = manifestRoot;
        }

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

    public static List<GameEntry> ScanEpic(IEnumerable<string>? customFolders = null)
    {
        var byId = new Dictionary<string, GameEntry>(StringComparer.OrdinalIgnoreCase);
        try
        {
            var manifestsDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
                "Epic", "EpicGamesLauncher", "Data", "Manifests");
            if (Directory.Exists(manifestsDir))
            {
                foreach (var file in Directory.EnumerateFiles(manifestsDir, "*.item"))
                {
                    var parsed = ParseEpicManifest(File.ReadAllText(file));
                    if (parsed is not null) byId[parsed.Id] = parsed;
                }
            }

            var installedDat = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData),
                "Epic", "UnrealEngineLauncher", "LauncherInstalled.dat");
            if (File.Exists(installedDat))
            {
                using var doc = JsonDocument.Parse(File.ReadAllText(installedDat));
                if (doc.RootElement.TryGetProperty("InstallationList", out var arr) && arr.ValueKind == JsonValueKind.Array)
                {
                    foreach (var el in arr.EnumerateArray())
                    {
                        var loc = el.TryGetProperty("InstallLocation", out var lp) ? lp.GetString() ?? "" : "";
                        var appName = el.TryGetProperty("AppName", out var ap) ? ap.GetString() ?? "" : "";
                        if (string.IsNullOrWhiteSpace(loc) || string.IsNullOrWhiteSpace(appName) || !Directory.Exists(loc)) continue;
                        var title = Path.GetFileName(loc.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar));
                        var id = $"epic:{SanitizeIdToken(appName)}";
                        if (!byId.ContainsKey(id))
                        {
                            byId[id] = new GameEntry
                            {
                                Id = id,
                                Store = GameStore.Epic,
                                StoreId = appName,
                                Title = string.IsNullOrWhiteSpace(title) ? appName : title,
                                InstallPath = loc,
                                ExecutablePath = FindLikelyExecutable(loc, title),
                            };
                        }
                    }
                }
            }

            foreach (var epicDir in GetSubStoreDirectories("Epic Games", customFolders))
            {
                foreach (var gameDir in Directory.EnumerateDirectories(epicDir))
                {
                    var title = Path.GetFileName(gameDir);
                    if (string.IsNullOrWhiteSpace(title)) continue;
                    var exe = FindLikelyExecutable(gameDir, title);
                    if (string.IsNullOrWhiteSpace(exe)) continue;
                    if (title.Equals("Launcher",StringComparison.OrdinalIgnoreCase) || title.StartsWith("UE_", StringComparison.OrdinalIgnoreCase)) continue;
                    var id = $"epic:{SanitizeIdToken(title)}";
                    if (!byId.ContainsKey(id))
                    {
                        byId[id] = new GameEntry
                        {
                            Id = id,
                            Store = GameStore.Epic,
                            PreferDirectLaunch = true,
                            StoreId = title,
                            Title = title,
                            InstallPath = gameDir,
                            ExecutablePath = exe,
                        };
                    }
                }
            }
        }
        catch { }
        return byId.Values.Where(g => Directory.Exists(g.InstallPath))
            .GroupBy(g => g.InstallPath.TrimEnd(Path.DirectorySeparatorChar), StringComparer.OrdinalIgnoreCase)
            .Select(group => group.First()).ToList();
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

    public static List<GameEntry> ScanGog(IEnumerable<string>? customFolders = null)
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

        try
        {
            foreach (var gogDir in GetSubStoreDirectories("GOG", customFolders)
                .Concat(GetSubStoreDirectories("GOG Games", customFolders)).Distinct(StringComparer.OrdinalIgnoreCase))
            {
                foreach (var gameDir in Directory.EnumerateDirectories(gogDir))
                {
                    var title = Path.GetFileName(gameDir);
                    if (string.IsNullOrWhiteSpace(title)) continue;
                    var exe = FindLikelyExecutable(gameDir, title);
                    if (string.IsNullOrWhiteSpace(exe)) continue;
                    var info = Directory.EnumerateFiles(gameDir, "goggame-*.info").Select(Path.GetFileName)
                        .Select(name => Regex.Match(name ?? "", @"^goggame-(\d+)\.info$", RegexOptions.IgnoreCase))
                        .FirstOrDefault(match => match.Success);
                    var product = info?.Groups[1].Value ?? title;
                    var entry = new GameEntry
                    {
                        Id = $"gog:{SanitizeIdToken(product)}",
                        Store = GameStore.GOG,
                        StoreId = product,
                        Title = title,
                        InstallPath = gameDir,
                        ExecutablePath = exe,
                    };
                    if (!list.Any(g => g.Id.Equals(entry.Id, StringComparison.OrdinalIgnoreCase)))
                        list.Add(entry);
                }
            }
        }
        catch { }

        return list;
    }

    public static bool IsValidXboxGameDirectory(string dir)
    {
        if (string.IsNullOrWhiteSpace(dir) || !Directory.Exists(dir)) return false;
        var name = Path.GetFileName(dir.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar));
        if (string.IsNullOrWhiteSpace(name) || IgnoredXboxFolders.Contains(name, StringComparer.OrdinalIgnoreCase))
            return false;

        var contentDir = Path.Combine(dir, "Content");
        if (Directory.Exists(contentDir))
            return File.Exists(Path.Combine(contentDir, "MicrosoftGame.Config"))
                || File.Exists(Path.Combine(contentDir, "gamelaunchhelper.exe"))
                || !string.IsNullOrWhiteSpace(FindLikelyExecutable(contentDir, name));

        return File.Exists(Path.Combine(dir, "MicrosoftGame.Config"))
            || !string.IsNullOrWhiteSpace(FindLikelyExecutable(dir, name));
    }

    public static List<GameEntry> ScanXbox(IEnumerable<string>? customFolders = null)
    {
        var byId = new Dictionary<string, GameEntry>(StringComparer.OrdinalIgnoreCase);
        try
        {
            var xboxRoots = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var root in GetCandidateDriveRoots())
            {
                var xg = Path.Combine(root, "XboxGames");
                if (Directory.Exists(xg)) xboxRoots.Add(xg);
                var gx = Path.Combine(root, "Games", "Xbox");
                if (Directory.Exists(gx)) xboxRoots.Add(gx);
            }
            if (customFolders is not null)
            {
                foreach (var cf in customFolders)
                {
                    if (new[] {"Xbox", "XboxGames"}.Contains(Path.GetFileName(cf), StringComparer.OrdinalIgnoreCase))
                        xboxRoots.Add(cf);
                    var x1 = Path.Combine(cf, "Xbox");
                    if (Directory.Exists(x1)) xboxRoots.Add(x1);
                    var x2 = Path.Combine(cf, "XboxGames");
                    if (Directory.Exists(x2)) xboxRoots.Add(x2);
                }
            }

            foreach (var xboxGames in xboxRoots)
            {
                try
                {
                    foreach (var dir in Directory.EnumerateDirectories(xboxGames))
                    {
                        try
                        {
                            if (!IsValidXboxGameDirectory(dir)) continue;
                            var name = Path.GetFileName(dir);
                            var contentDir = Path.Combine(dir, "Content");
                            var helperExe = Path.Combine(contentDir, "gamelaunchhelper.exe");
                            var exe = File.Exists(helperExe)
                                ? helperExe
                                : FindLikelyExecutable(contentDir, name);
                            if (string.IsNullOrWhiteSpace(exe)) exe = FindLikelyExecutable(dir, name);
                            var id = $"xbox:{SanitizeIdToken(name)}";
                            byId[id] = new GameEntry
                            {
                                Id = id,
                                Store = GameStore.Xbox,
                                StoreId = name,
                                Title = name,
                                InstallPath = dir,
                                ExecutablePath = exe,
                            };
                        }
                        catch { }
                    }
                }
                catch { }
            }
        }
        catch { }
        return byId.Values.ToList();
    }

    private static List<GameEntry> ScanCustomGameFolders(IEnumerable<string> customFolders)
    {
        var list = new List<GameEntry>();
        try
        {
            var roots = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var driveRoot in GetCandidateDriveRoots())
            {
                var rockstar = Path.Combine(driveRoot, "Games", "Rockstar Games");
                if (Directory.Exists(rockstar)) roots.Add(rockstar);
            }
            foreach (var cf in customFolders)
            {
                if (Directory.Exists(cf)) roots.Add(cf);
                var rockstar = Path.Combine(cf, "Rockstar Games");
                if (Directory.Exists(rockstar)) roots.Add(rockstar);
            }

            string[] reservedStoreNames = { "Steam", "Epic Games", "GOG", "Xbox", "XboxGames", "steamapps" };
            foreach (var dir in roots)
            {
                try
                {
                    foreach (var sub in Directory.EnumerateDirectories(dir))
                    {
                        try
                        {
                            var name = Path.GetFileName(sub);
                            if (string.IsNullOrWhiteSpace(name) || IgnoredXboxFolders.Contains(name, StringComparer.OrdinalIgnoreCase) || reservedStoreNames.Contains(name, StringComparer.OrdinalIgnoreCase))
                                continue;
                            if (Directory.EnumerateFiles(sub, "appmanifest_*.acf", SearchOption.TopDirectoryOnly).Any())
                                continue;
                            var exe = FindLikelyExecutable(sub, name);
                            if (string.IsNullOrWhiteSpace(exe)) continue;
                            list.Add(new GameEntry
                            {
                                Id = $"custom:{SanitizeIdToken(name)}",
                                Store = GameStore.Custom,
                                StoreId = name,
                                Title = name,
                                InstallPath = sub,
                                ExecutablePath = exe,
                            });
                        }
                        catch { }
                    }
                }
                catch { }
            }
        }
        catch { }
        return list;
    }

    private static IEnumerable<string> GetSubStoreDirectories(string storeFolderName, IEnumerable<string>? customFolders)
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var root in GetCandidateDriveRoots())
        {
            foreach (var parent in new[] {root, Path.Combine(root,"Games"), Path.Combine(root,"Program Files"), Path.Combine(root,"Program Files (x86)")})
            {
                var d = Path.Combine(parent, storeFolderName);
                if (Directory.Exists(d) && seen.Add(d)) yield return d;
            }
        }
        if (customFolders is not null)
        {
            foreach (var cf in customFolders)
            {
                if (Path.GetFileName(cf).Equals(storeFolderName, StringComparison.OrdinalIgnoreCase) && seen.Add(cf))
                    yield return cf;
                var d = Path.Combine(cf, storeFolderName);
                if (Directory.Exists(d) && seen.Add(d)) yield return d;
            }
        }
    }

    public static string FindLikelyExecutable(string folder, string title)
    {
        if (string.IsNullOrWhiteSpace(folder) || !Directory.Exists(folder)) return string.Empty;
        string[] ignored = { "unins", "setup", "install", "redist", "vcredist", "dxsetup", "crash", "report", "easyanticheat", "battleye", "breakpad" };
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

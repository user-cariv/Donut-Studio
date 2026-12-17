using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Win32;

namespace DonutLauncher.Services;

public static class GameAssistant
{
    public static readonly string DataDirectory = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "DonutStudio", "Launcher");

    public static string StateFile => Path.Combine(DataDirectory, "state.json");
    public static string ArtworkDirectory => Path.Combine(DataDirectory, "artwork");

    public static LauncherState LoadState()
    {
        try
        {
            if (File.Exists(StateFile))
            {
                var loaded = JsonSerializer.Deserialize<LauncherState>(File.ReadAllText(StateFile)) ?? new LauncherState();
                foreach (var g in loaded.Games)
                {
                    if (!string.IsNullOrWhiteSpace(g.Id))
                    {
                        var clean = Regex.Replace(g.Id.ToLowerInvariant(), @"[^a-z0-9:_-]+", "-").Trim('-');
                        if (!string.IsNullOrEmpty(clean)) g.Id = clean;
                    }
                }
                return loaded;
            }
        }
        catch { }
        return new LauncherState();
    }

    public static void SaveState(LauncherState state)
    {
        Directory.CreateDirectory(DataDirectory);
        var tmp = StateFile + ".tmp";
        File.WriteAllText(tmp, JsonSerializer.Serialize(state, new JsonSerializerOptions { WriteIndented = true }));
        File.Move(tmp, StateFile, true);
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
    private struct MEMORYSTATUSEX
    {
        public uint dwLength;
        public uint dwMemoryLoad;
        public ulong ullTotalPhys;
        public ulong ullAvailPhys;
        public ulong ullTotalPageFile;
        public ulong ullAvailPageFile;
        public ulong ullTotalVirtual;
        public ulong ullAvailVirtual;
        public ulong ullAvailExtendedVirtual;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Auto, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX lpBuffer);

    public static (string TargetPath, string Arguments, string WorkingDirectory) ResolveShortcut(string shortcutPath)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(shortcutPath) || !shortcutPath.EndsWith(".lnk", StringComparison.OrdinalIgnoreCase))
                return (shortcutPath, "", Path.GetDirectoryName(shortcutPath) ?? "");
            var shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType is null) return (shortcutPath, "", Path.GetDirectoryName(shortcutPath) ?? "");
            dynamic shell = Activator.CreateInstance(shellType)!;
            dynamic lnk = shell.CreateShortcut(shortcutPath);
            string target = (string)(lnk.TargetPath ?? "");
            string args = (string)(lnk.Arguments ?? "");
            string workDir = (string)(lnk.WorkingDirectory ?? "");
            if (!string.IsNullOrWhiteSpace(target) && File.Exists(target))
            {
                if (string.IsNullOrWhiteSpace(workDir) || !Directory.Exists(workDir))
                    workDir = Path.GetDirectoryName(target) ?? "";
                return (target, args, workDir);
            }
        }
        catch { }
        return (shortcutPath, "", Path.GetDirectoryName(shortcutPath) ?? "");
    }

    public static HardwareProfile DetectHardware()
    {
        int memGb = 0;
        try
        {
            var mem = new MEMORYSTATUSEX { dwLength = (uint)Marshal.SizeOf<MEMORYSTATUSEX>() };
            if (GlobalMemoryStatusEx(ref mem) && mem.ullTotalPhys > 0)
                memGb = (int)Math.Max(4, Math.Round(mem.ullTotalPhys / (1024.0 * 1024.0 * 1024.0)));
        }
        catch { }
        if (memGb <= 0)
            memGb = (int)Math.Max(4, Math.Round(GC.GetGCMemoryInfo().TotalAvailableMemoryBytes / (1024.0 * 1024.0 * 1024.0)));

        string gpu = "Windows GPU";
        try
        {
            using var classKey = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Control\Class\{4d36e968-e325-11ce-bfc1-08002be10318}");
            if (classKey is not null)
            {
                string bestGpu = "";
                int bestScore = -1;
                foreach (var sub in classKey.GetSubKeyNames().Where(n => n.Length == 4 && n.All(char.IsDigit)))
                {
                    using var devKey = classKey.OpenSubKey(sub);
                    if (devKey?.GetValue("DriverDesc") is not string desc || string.IsNullOrWhiteSpace(desc))
                        continue;
                    int score = 1;
                    if (desc.Contains("Basic Display", StringComparison.OrdinalIgnoreCase) || desc.Contains("Remote", StringComparison.OrdinalIgnoreCase))
                        score = 0;
                    else if (desc.Contains("NVIDIA", StringComparison.OrdinalIgnoreCase) || desc.Contains("GeForce", StringComparison.OrdinalIgnoreCase) || desc.Contains("Radeon RX", StringComparison.OrdinalIgnoreCase) || desc.Contains("Arc ", StringComparison.OrdinalIgnoreCase))
                        score = 3;
                    else if (desc.Contains("Radeon", StringComparison.OrdinalIgnoreCase) || desc.Contains("Intel", StringComparison.OrdinalIgnoreCase))
                        score = 2;
                    if (score > bestScore)
                    {
                        bestScore = score;
                        bestGpu = desc;
                    }
                }
                if (!string.IsNullOrWhiteSpace(bestGpu)) gpu = bestGpu;
            }
        }
        catch { }
        bool onBattery = System.Windows.Forms.SystemInformation.PowerStatus.PowerLineStatus == System.Windows.Forms.PowerLineStatus.Offline;
        return new HardwareProfile(gpu, memGb, onBattery);
    }

    public static OptimizationResult Optimize(GameEntry game, HardwareProfile hw)
    {
        var args = new List<string>();
        if (!string.IsNullOrWhiteSpace(game.LaunchArguments))
            args.AddRange(game.LaunchArguments.Split(' ', StringSplitOptions.RemoveEmptyEntries));

        if (!hw.IsLaptopOrBattery && !args.Contains("-USEALLAVAILABLECORES", StringComparer.OrdinalIgnoreCase)
            && game.InstallPath.Contains("Unreal", StringComparison.OrdinalIgnoreCase))
        {
            args.Add("-USEALLAVAILABLECORES");
        }
        bool highPerfGpu = !hw.IsLaptopOrBattery;
        bool highPrio = hw.MemoryGB >= 16 && !hw.IsLaptopOrBattery;
        string summary = hw.IsLaptopOrBattery
            ? $"Battery-friendly mode for {hw.GpuName} ({hw.MemoryGB} GB RAM)."
            : $"High Performance GPU + CPU scheduling tuned for {hw.GpuName} ({hw.MemoryGB} GB RAM).";
        return new OptimizationResult(string.Join(" ", args), highPrio, highPerfGpu, summary);
    }

    public static void SetHighPerformanceGpuPreference(string executablePath)
    {
        if (string.IsNullOrWhiteSpace(executablePath)) return;
        try
        {
            using var key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\DirectX\UserGpuPreferences");
            key?.SetValue(executablePath, "GpuPreference=2;", RegistryValueKind.String);
        }
        catch { }
    }

    public static CompatibilityTier ClassifyCompatibility(GameEntry game)
    {
        if (game.Store == GameStore.Xbox && string.IsNullOrWhiteSpace(game.InstallPath))
            return CompatibilityTier.CloudOnly;
        if (!string.IsNullOrWhiteSpace(game.InstallPath) && Directory.Exists(game.InstallPath))
        {
            if (Directory.EnumerateDirectories(game.InstallPath, "*EasyAntiCheat*", SearchOption.TopDirectoryOnly).Any()
                || Directory.EnumerateDirectories(game.InstallPath, "*BattlEye*", SearchOption.TopDirectoryOnly).Any())
            {
                return CompatibilityTier.VerifiedMultiplayer;
            }
        }
        if (!string.IsNullOrWhiteSpace(game.ExecutablePath) && !File.Exists(game.ExecutablePath))
            return CompatibilityTier.Partial;
        return CompatibilityTier.Playable;
    }

    public static List<RepairIssue> Diagnose(GameEntry game)
    {
        var issues = new List<RepairIssue>();
        if (!string.IsNullOrWhiteSpace(game.ExecutablePath) && !File.Exists(game.ExecutablePath))
        {
            issues.Add(new RepairIssue(
                "Game executable not found",
                $"Missing file: {game.ExecutablePath}. Re-verify via the store or pick the .exe manually.",
                "verify", "Open Store Verification"));
        }
        else if (string.IsNullOrWhiteSpace(game.ExecutablePath) && game.Store != GameStore.Xbox && game.Store != GameStore.Steam)
        {
            issues.Add(new RepairIssue(
                "No launch executable selected",
                "Choose the game's main .exe so Donut Launcher can launch and optimize it directly.",
                "pick_exe", "Choose Executable…"));
        }

        var vcRuntime = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "vcruntime140.dll");
        if (!File.Exists(vcRuntime))
        {
            issues.Add(new RepairIssue(
                "Visual C++ Runtime missing",
                "Many PC games require Microsoft Visual C++ 2015–2022 Redistributable (x64).",
                "vc_redist", "Download Microsoft VC++ Redistributable"));
        }

        if (!string.IsNullOrWhiteSpace(game.InstallPath))
        {
            var root = Path.GetPathRoot(game.InstallPath);
            if (!string.IsNullOrWhiteSpace(root))
            {
                try
                {
                    var drive = new DriveInfo(root);
                    if (drive.IsReady && drive.AvailableFreeSpace < 1_000_000_000)
                    {
                        issues.Add(new RepairIssue(
                            "Low free disk space",
                            $"Less than 1 GB free on {drive.Name}. Shader caches and saves may fail to write.",
                            "clear_cache", "Clear DirectX Shader Cache"));
                    }
                }
                catch { }
            }
        }
        return issues;
    }

    public static void Launch(GameEntry game)
    {
        if (game.HighPriority && !string.IsNullOrWhiteSpace(game.ExecutablePath))
            SetHighPerformanceGpuPreference(game.ExecutablePath);

        if (!game.PreferDirectLaunch && game.Store == GameStore.Steam && long.TryParse(game.StoreId, out var steamAppId))
        {
            var isInstalled = (!string.IsNullOrWhiteSpace(game.InstallPath) && Directory.Exists(game.InstallPath))
                || (!string.IsNullOrWhiteSpace(game.ExecutablePath) && File.Exists(game.ExecutablePath));
            var steamUri = isInstalled ? $"steam://rungameid/{steamAppId}" : $"steam://install/{steamAppId}";
            Process.Start(new ProcessStartInfo(steamUri) { UseShellExecute = true });
            return;
        }
        if (!game.PreferDirectLaunch && game.Store == GameStore.Epic && !string.IsNullOrWhiteSpace(game.StoreId)
            && Regex.IsMatch(game.StoreId, @"^[a-zA-Z0-9._:-]+$"))
        {
            var isInstalled = (!string.IsNullOrWhiteSpace(game.InstallPath) && Directory.Exists(game.InstallPath))
                || (!string.IsNullOrWhiteSpace(game.ExecutablePath) && File.Exists(game.ExecutablePath));
            var action = isInstalled ? "launch&silent=true" : "install";
            var uri = $"com.epicgames.launcher://apps/{Uri.EscapeDataString(game.StoreId)}?action={action}";
            Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true });
            return;
        }
        if (game.Store == GameStore.GOG && string.IsNullOrWhiteSpace(game.ExecutablePath))
        {
            var gogUri = long.TryParse(game.StoreId, out var gogId)
                ? $"goggalaxy://openGameView/{gogId}"
                : "https://www.gog.com/en/account";
            Process.Start(new ProcessStartInfo(gogUri) { UseShellExecute = true });
            return;
        }
        if (game.Store == GameStore.Xbox && string.IsNullOrWhiteSpace(game.ExecutablePath))
        {
            var q = Uri.EscapeDataString(game.Title);
            Process.Start(new ProcessStartInfo($"https://www.xbox.com/en-US/play/search?q={q}") { UseShellExecute = true });
            return;
        }
        if (string.IsNullOrWhiteSpace(game.ExecutablePath) || !Path.IsPathRooted(game.ExecutablePath) || !File.Exists(game.ExecutablePath))
            throw new FileNotFoundException("Executable was not found on disk.");

        var ext = Path.GetExtension(game.ExecutablePath);
        if (!ext.Equals(".exe", StringComparison.OrdinalIgnoreCase)
            && !ext.Equals(".lnk", StringComparison.OrdinalIgnoreCase)
            && !ext.Equals(".bat", StringComparison.OrdinalIgnoreCase)
            && !ext.Equals(".cmd", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("Blocked unsupported file type. Only .exe, .lnk, .bat, or .cmd files can be launched.");
        }

        var workingDir = Path.GetDirectoryName(game.ExecutablePath);
        if (string.IsNullOrWhiteSpace(workingDir) || !Directory.Exists(workingDir))
            workingDir = game.InstallPath;

        var psi = new ProcessStartInfo(game.ExecutablePath, game.LaunchArguments ?? "")
        {
            WorkingDirectory = string.IsNullOrWhiteSpace(workingDir) ? Environment.CurrentDirectory : workingDir,
            UseShellExecute = true
        };
        var proc = Process.Start(psi);
        if (proc is not null && game.HighPriority)
        {
            try { proc.PriorityClass = ProcessPriorityClass.High; } catch { }
        }
    }

    private static string[] GetDirectXCacheDirs()
    {
        var localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        return new[]
        {
            Path.Combine(localAppData, "D3DSCache"),
            Path.Combine(localAppData, "NVIDIA", "DXCache"),
            Path.Combine(localAppData, "AMD", "DxCache"),
        };
    }

    public static long GetDirectXShaderCacheBytes()
    {
        long total = 0;
        foreach (var dir in GetDirectXCacheDirs())
        {
            if (!Directory.Exists(dir)) continue;
            try
            {
                foreach (var file in Directory.EnumerateFiles(dir, "*", SearchOption.AllDirectories))
                {
                    try { total += new FileInfo(file).Length; } catch { }
                }
            }
            catch { }
        }
        return total;
    }

    public static List<DriveStorageInfo> InspectDrives(IEnumerable<GameEntry> games)
    {
        var list = new List<DriveStorageInfo>();
        foreach (var d in DriveInfo.GetDrives().Where(d => d.IsReady && d.DriveType == DriveType.Fixed))
        {
            var root = d.RootDirectory.FullName;
            long owned = games.Where(g => !string.IsNullOrWhiteSpace(g.InstallPath)
                    && g.InstallPath.StartsWith(root, StringComparison.OrdinalIgnoreCase))
                .Sum(g => Math.Max(0, g.SizeBytes));
            var label = string.IsNullOrWhiteSpace(d.VolumeLabel) ? root.TrimEnd('\\') : $"{d.VolumeLabel} ({root.TrimEnd('\\')})";
            list.Add(new DriveStorageInfo(label, root, d.AvailableFreeSpace, d.TotalSize, owned));
        }
        return list;
    }

    public static long ClearDirectXShaderCache()
    {
        long freed = 0;
        foreach (var dir in GetDirectXCacheDirs())
        {
            if (!Directory.Exists(dir)) continue;
            foreach (var file in Directory.EnumerateFiles(dir, "*", SearchOption.AllDirectories))
            {
                try
                {
                    var len = new FileInfo(file).Length;
                    File.Delete(file);
                    freed += len;
                }
                catch { }
            }
        }
        return freed;
    }

    [StructLayout(LayoutKind.Sequential)]
    public struct XInputState
    {
        public uint dwPacketNumber;
        public ushort wButtons;
        public byte bLeftTrigger;
        public byte bRightTrigger;
        public short sThumbLX;
        public short sThumbLY;
        public short sThumbRX;
        public short sThumbRY;
    }

    [DllImport("xinput1_4.dll", EntryPoint = "XInputGetState")]
    private static extern uint XInputGetState14(uint dwUserIndex, out XInputState pState);

    public static (bool connected, XInputState state) PollController(uint index = 0)
    {
        try
        {
            return (XInputGetState14(index, out var st) == 0, st);
        }
        catch { return (false, default); }
    }
}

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

    public static void Launch(GameEntry game) => _ = LaunchAndTrack(game);

    internal static bool HasLaunchFile(GameEntry game) =>
        Path.IsPathFullyQualified(game.ExecutablePath ?? "") && File.Exists(game.ExecutablePath);

    internal static string? StoreInstallUri(GameEntry game)
    {
        var id = game.StoreId?.Trim() ?? "";
        if (game.Store == GameStore.Steam)
            return uint.TryParse(id, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out var app) && app > 0
                ? $"steam://install/{app}" : "steam://open/games";
        if (game.Store != GameStore.Epic) return null;
        if (id.StartsWith("purchase-", StringComparison.OrdinalIgnoreCase) || id == "0" ||
            !ValidEpicId(id)) return "com.epicgames.launcher://store/library";
        return $"com.epicgames.launcher://apps/{Uri.EscapeDataString(id)}?action=install";
    }

    private static bool ValidEpicId(string? id) => id is { Length: > 0 and <= 256 }
        && Regex.IsMatch(id, @"^[a-zA-Z0-9_][a-zA-Z0-9._:-]*\z");

    internal static bool UseStoreLaunch(GameEntry game)
    {
        if (game.PreferDirectLaunch && HasLaunchFile(game)) return false;
        return game.Store switch
        {
            GameStore.Steam => uint.TryParse(game.StoreId, out var app) && app > 0,
            GameStore.Epic => ValidEpicId(game.StoreId),
            GameStore.GOG or GameStore.Xbox => string.IsNullOrWhiteSpace(game.ExecutablePath),
            _ => false
        };
    }

    public static Process? LaunchAndTrack(GameEntry game)
    {
        if (game.HighPriority && HasLaunchFile(game))
            SetHighPerformanceGpuPreference(game.ExecutablePath);

        if (UseStoreLaunch(game) && game.Store == GameStore.Steam && long.TryParse(game.StoreId, out var steamAppId))
        {
            var isInstalled = (!string.IsNullOrWhiteSpace(game.InstallPath) && Directory.Exists(game.InstallPath))
                || (!string.IsNullOrWhiteSpace(game.ExecutablePath) && File.Exists(game.ExecutablePath));
            var steamUri = isInstalled ? $"steam://rungameid/{steamAppId}" : $"steam://install/{steamAppId}";
            return Process.Start(new ProcessStartInfo(steamUri) { UseShellExecute = true });
        }
        if (UseStoreLaunch(game) && game.Store == GameStore.Epic)
        {
            var isInstalled = (!string.IsNullOrWhiteSpace(game.InstallPath) && Directory.Exists(game.InstallPath))
                || (!string.IsNullOrWhiteSpace(game.ExecutablePath) && File.Exists(game.ExecutablePath));
            if (!isInstalled && game.StoreId.StartsWith("purchase-", StringComparison.Ordinal))
                return Process.Start(new ProcessStartInfo("com.epicgames.launcher://store/library") { UseShellExecute = true });
            var action = isInstalled ? "launch&silent=true" : "install";
            var uri = $"com.epicgames.launcher://apps/{Uri.EscapeDataString(game.StoreId)}?action={action}";
            return Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true });
        }
        if (game.Store == GameStore.GOG && string.IsNullOrWhiteSpace(game.ExecutablePath))
        {
            var gogUri = long.TryParse(game.StoreId, out var gogId)
                ? $"goggalaxy://openGameView/{gogId}"
                : "https://www.gog.com/en/account";
            return Process.Start(new ProcessStartInfo(gogUri) { UseShellExecute = true });
        }
        if (game.Store == GameStore.Xbox && string.IsNullOrWhiteSpace(game.ExecutablePath))
        {
            var q = Uri.EscapeDataString(game.Title);
            var target = Regex.IsMatch(game.StoreId, "^[A-Z0-9]{12}$")
                ? $"ms-windows-store://pdp/?ProductId={game.StoreId}"
                : $"https://www.xbox.com/en-US/search/results?q={q}";
            return Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
        }
        if (string.IsNullOrWhiteSpace(game.ExecutablePath) || !Path.IsPathRooted(game.ExecutablePath) || !File.Exists(game.ExecutablePath))
            throw new FileNotFoundException("The game file is missing. Reconnect the drive or locate the game in Game Repair Center.");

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
        return proc;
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

    // Ordinal 100 returns the Guide/Xbox button bit (0x0400) omitted by XInputGetState.
    [DllImport("xinput1_4.dll", EntryPoint = "#100")]
    private static extern uint XInputGetStateEx14(uint dwUserIndex, out XInputState pState);

    public const ushort XInputButtonGuide = 0x0400;
    public const ushort XInputButtonLeftShoulder = 0x0100;
    public const ushort XInputButtonRightShoulder = 0x0200;
    public const ushort XInputButtonStart = 0x0010;
    public const ushort XInputButtonDpadUp = 0x0001;
    public const ushort XInputButtonDpadDown = 0x0002;
    public const ushort XInputButtonDpadLeft = 0x0004;
    public const ushort XInputButtonDpadRight = 0x0008;
    public const ushort XInputButtonA = 0x1000;
    public const ushort XInputButtonB = 0x2000;

    public static (bool connected, XInputState state) PollController(uint index = 0)
    {
        try
        {
            return (XInputGetStateEx14(index, out var st) == 0, st);
        }
        catch
        {
            try { return (XInputGetState14(index, out var st) == 0, st); }
            catch { return (false, default); }
        }
    }

    public static bool IsXInputOverlayTrigger(ushort wButtons)
    {
        if ((wButtons & XInputButtonGuide) != 0) return true;
        const ushort combo = XInputButtonLeftShoulder | XInputButtonRightShoulder | XInputButtonStart;
        return (wButtons & combo) == combo;
    }

    public readonly record struct DualSenseButtons(
        bool PsButton,
        bool Left,
        bool Right,
        bool Up,
        bool Down,
        bool Cross,
        bool Circle,
        bool L1,
        bool R1,
        bool Options);

    public static bool TryParseDualSenseReport(ReadOnlySpan<byte> report, out DualSenseButtons buttons, uint productId = 0)
    {
        buttons = default;
        if (report.Length < 10) return false;
        byte id = report[0];
        int baseOffset;
        int stickXOffset;
        if (id == 0x01 && (report.Length == 10 || productId is 0x05C4 or 0x09CC or 0x0BA0))
        {
            baseOffset = 5; // DualShock 4 USB and basic Bluetooth reports
            stickXOffset = 1;
        }
        else if (id == 0x01 && report.Length >= 11)
        {
            baseOffset = 8; // USB DualSense standard report
            stickXOffset = 1;
        }
        else if (id == 0x31 && report.Length >= 12)
        {
            baseOffset = 9; // Bluetooth DualSense extended report
            stickXOffset = 2;
        }
        else if (id == 0x11 && report.Length >= 11)
        {
            baseOffset = 7; // Bluetooth DualShock 4 extended report
            stickXOffset = 3;
        }
        else
        {
            return false;
        }

        byte b0 = report[baseOffset];
        byte b1 = report[baseOffset + 1];
        byte b2 = report[baseOffset + 2];
        byte lx = report[stickXOffset];

        int dpad = b0 & 0x0F;
        bool up = dpad is 0 or 1 or 7;
        bool right = dpad is 1 or 2 or 3 || lx > 200;
        bool down = dpad is 3 or 4 or 5;
        bool left = dpad is 5 or 6 or 7 || lx < 56;

        buttons = new DualSenseButtons(
            PsButton: (b2 & 0x01) != 0,
            Left: left,
            Right: right,
            Up: up,
            Down: down,
            Cross: (b0 & 0x20) != 0,
            Circle: (b0 & 0x40) != 0,
            L1: (b1 & 0x01) != 0,
            R1: (b1 & 0x02) != 0,
            Options: (b1 & 0x20) != 0);
        return true;
    }
}

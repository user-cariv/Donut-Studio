#nullable enable
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Threading;
using Microsoft.Win32;

namespace DonutLauncher.Services;

public sealed class ActiveGameSession
{
    public GameEntry Game { get; }
    public DateTime StartedUtc { get; }
    public bool FromConsole { get; }
    public int? PrimaryPid { get; }
    public int WindowPid { get; internal set; }

    public ActiveGameSession(GameEntry game, bool fromConsole, int? primaryPid)
    {
        Game = game;
        StartedUtc = DateTime.UtcNow;
        FromConsole = fromConsole;
        PrimaryPid = primaryPid;
    }
}

/// <summary>
/// Tracks an active game launched from Donut Launcher so PS5/Xbox Quick Menu
/// can cleanly close the game and restore Console Mode.
/// </summary>
public sealed class GameSessionTracker : IDisposable
{
    private const uint ProcessQueryLimitedInformation = 0x1000;

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(uint dwDesiredAccess, bool bInheritHandle, int dwProcessId);

    [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
    private static extern bool QueryFullProcessImageName(IntPtr hProcess, int dwFlags, StringBuilder lpExeName, ref int lpdwSize);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern bool CloseHandle(IntPtr hObject);

    private readonly DispatcherTimer _pollTimer;
    private readonly Dispatcher _dispatcher = Dispatcher.CurrentDispatcher;
    private ActiveGameSession? _current;
    private bool _sawRunningProcess;
    private bool _checkingRunning;
    private DateTime? _missingSince;
    public event Action<ActiveGameSession>? ConsoleWindowReady;
    public event Action<GameEntry>? LaunchTimedOut;
    private int _presentedPid;

    [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] private static extern bool ShowWindowAsync(IntPtr hwnd, int command);
    [DllImport("user32.dll")] private static extern bool SetForegroundWindow(IntPtr hwnd);

    internal bool PresentWindow(ActiveGameSession session)
    {
        if (session != _current) return false;
        using var game = WindowProcess();
        if (game == null) return false;
        var hwnd = game.MainWindowHandle;
        if (IsIconic(hwnd)) ShowWindowAsync(hwnd, 9);
        return SetForegroundWindow(hwnd);
    }

    public ActiveGameSession? Current => _current;
    public event Action<GameEntry, double, bool>? SessionEnded;

    public GameSessionTracker()
    {
        _pollTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(1500) };
        _pollTimer.Tick += (_, _) => CheckRunningState();
    }

    public void StartSession(GameEntry game, bool fromConsole, Process? launchedProcess)
    {
        ClearSession();
        int? pid = null;
        if (launchedProcess is not null)
        {
            try
            {
                if (!launchedProcess.HasExited && IsProcessMatch(GetProcessImagePath(launchedProcess.Id), launchedProcess.ProcessName, game.InstallPath, game.ExecutablePath))
                    pid = launchedProcess.Id;
            }
            catch { }
        }

        _current = new ActiveGameSession(game, fromConsole, pid);
        _sawRunningProcess = pid.HasValue;
        _pollTimer.Start();
    }

    public void ClearSession()
    {
        _pollTimer.Stop();
        _current = null;
        _sawRunningProcess = false;
        _presentedPid = 0;
        _missingSince = null;
        _checkingRunning = false;
    }

    private async void CheckRunningState()
    {
        var session = _current;
        if (session is null)
        {
            _pollTimer.Stop();
            return;
        }
        if (_checkingRunning) return;
        _checkingRunning = true;
        try
        {
            var running = await Task.Run(() =>
            {
                var procs = FindMatchingProcesses(session);
                var count = procs.Count;
                session.WindowPid = SelectWindow(procs, session)?.Id ?? 0;
                foreach (var p in procs) { try { p.Dispose(); } catch { } }
                return count > 0 || IsSteamAppRunning(session.Game);
            });
            if (_current != session) return;

            var elapsed = (DateTime.UtcNow - session.StartedUtc).TotalSeconds;
            if (running)
            {
                _missingSince = null;
                _sawRunningProcess = true;
                if (session.FromConsole && session.WindowPid > 4 && session.WindowPid != _presentedPid)
                {
                    _presentedPid = session.WindowPid;
                    ConsoleWindowReady?.Invoke(session);
                }
                return;
            }

            // Wait past brief launcher/anti-cheat handoff before treating absence as exit.
            _missingSince ??= DateTime.UtcNow;
            if (_sawRunningProcess && (DateTime.UtcNow - _missingSince.Value).TotalSeconds >= 3)
            {
                CompleteSession(closedByUser: false);
            }
            else if (!_sawRunningProcess && elapsed > 180.0)
            {
                // Store didn't launch an identifiable process within 3 min; stop polling quietly.
                ClearSession();
                LaunchTimedOut?.Invoke(session.Game);
            }
        }
        finally
        {
            _checkingRunning = false;
        }
    }

    private void CompleteSession(bool closedByUser)
    {
        if (_current is null) return;
        var session = _current;
        var seconds = Math.Max(0, (DateTime.UtcNow - session.StartedUtc).TotalSeconds);
        ClearSession();
        SessionEnded?.Invoke(session.Game, seconds, closedByUser);
    }

    private static bool Verified(Process process, ActiveGameSession session)
    {
        string? path = GetProcessImagePath(process.Id);
        return process.Id != Environment.ProcessId && !string.IsNullOrEmpty(path)
            && IsProcessMatch(path, null, session.Game.InstallPath, session.Game.ExecutablePath);
    }

    internal Process? WindowProcess()
    {
        var session = _current;
        if (session == null || session.WindowPid <= 4) return null;
        Process? process = null;
        try
        {
            process = Process.GetProcessById(session.WindowPid);
            if (Verified(process,session) && process.MainWindowHandle != IntPtr.Zero) return process;
        }
        catch { }
        process?.Dispose();
        return null;
    }

    private static Process? FindGameWindow(ActiveGameSession session)
    {
        var matches = FindMatchingProcesses(session);
        var selected = SelectWindow(matches, session);
        foreach (var candidate in matches) if (candidate != selected) candidate.Dispose();
        return selected;
    }

    private static Process? SelectWindow(List<Process> matches, ActiveGameSession session)
    {
        Process? selected = null;
        int best = 0;
        bool ambiguous = false;
        foreach (var candidate in matches)
        {
            try
            {
                if (!Verified(candidate, session) || candidate.MainWindowHandle == IntPtr.Zero) continue;
                int rank = candidate.Id == session.PrimaryPid ? 3 :
                    string.Equals(GetProcessImagePath(candidate.Id), session.Game.ExecutablePath, StringComparison.OrdinalIgnoreCase) ? 2 : 1;
                if (rank < best) continue;
                ambiguous = rank == best;
                best = rank;
                selected = candidate;
            }
            catch { }
        }
        return ambiguous ? null : selected;
    }

    public async Task<(bool Closed, string Message)> CloseActiveGameAsync(Action? onRequested = null)
    {
        if (_current is not { } session) return (false, "No active game session.");
        using var process = await Task.Run(() => FindGameWindow(session));
        if (_current != session) return (false, "Game session changed.");
        if (process == null) return (false, "No verified game window found.");
        try
        {
            if (!Verified(process,session)) return (false, "Game window changed. Try again.");
            session.WindowPid = process.Id;
            if (!process.CloseMainWindow()) return (false, "Close the game from its own menu.");
            onRequested?.Invoke();
            using var timeout = new System.Threading.CancellationTokenSource(5000);
            try { await process.WaitForExitAsync(timeout.Token); }
            catch (OperationCanceledException)
            {
                return (false, "Still running. Check the game for a save prompt.");
            }
            if (_current == session) CompleteSession(closedByUser: true);
            return (true, "Game closed.");
        }
        catch { return (false, "The game could not be closed."); }
    }

    private static bool IsSteamAppRunning(GameEntry game)
    {
        if (game.Store != GameStore.Steam || !long.TryParse(game.StoreId, out var appId))
            return false;
        try
        {
            var val = Registry.GetValue($@"HKEY_CURRENT_USER\Software\Valve\Steam\Apps\{appId}", "Running", 0);
            return val is int i && i == 1;
        }
        catch { return false; }
    }

    private static List<Process> FindMatchingProcesses(ActiveGameSession session)
    {
        var list = new List<Process>();
        var selfPid = Environment.ProcessId;
        var seenPids = new HashSet<int>();

        foreach (var p in Process.GetProcesses())
        {
            try
            {
                if (p.Id == selfPid || p.Id <= 4)
                {
                    p.Dispose();
                    continue;
                }

                bool match = session.PrimaryPid == p.Id;
                if (!match)
                {
                    var img = GetProcessImagePath(p.Id);
                    match = IsProcessMatch(img, p.ProcessName, session.Game.InstallPath, session.Game.ExecutablePath);
                }

                if (match && seenPids.Add(p.Id))
                    list.Add(p);
                else
                    p.Dispose();
            }
            catch
            {
                try { p.Dispose(); } catch { }
            }
        }
        return list;
    }

    public static bool IsProcessMatch(string? processPath, string? processName, string? installPath, string? executablePath)
    {
        if (!string.IsNullOrWhiteSpace(processPath))
        {
            var fullProc = SafeFullPath(processPath);
            if (!string.IsNullOrWhiteSpace(fullProc))
            {
                var procNameOnly = Path.GetFileNameWithoutExtension(fullProc);
                if (IsIgnoredHelperProcess(procNameOnly)) return false;

                if (!string.IsNullOrWhiteSpace(executablePath))
                {
                    var fullExe = SafeFullPath(executablePath);
                    if (!string.IsNullOrWhiteSpace(fullExe) && string.Equals(fullProc, fullExe, StringComparison.OrdinalIgnoreCase))
                        return true;
                }

                if (!string.IsNullOrWhiteSpace(installPath))
                {
                    var root = SafeFullPath(installPath);
                    if (!string.IsNullOrWhiteSpace(root))
                    {
                        var prefix = root.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar) + Path.DirectorySeparatorChar;
                        if (fullProc.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
                            return true;
                    }
                }
            }
        }

        if (!string.IsNullOrWhiteSpace(processName) && !string.IsNullOrWhiteSpace(executablePath))
        {
            if (IsIgnoredHelperProcess(processName)) return false;
            var targetName = Path.GetFileNameWithoutExtension(executablePath);
            if (!string.IsNullOrWhiteSpace(targetName) && string.Equals(processName, targetName, StringComparison.OrdinalIgnoreCase))
                return true;
        }

        return false;
    }

    private static bool IsIgnoredHelperProcess(string? name)
    {
        if (string.IsNullOrWhiteSpace(name)) return true;
        string[] helpers = { "donutlauncher", "steam", "steamwebhelper", "epicgameslauncher", "goggalaxy", "crashreportclient", "breakpad_server", "unins000" };
        foreach (var h in helpers)
            if (name.Contains(h, StringComparison.OrdinalIgnoreCase))
                return true;
        return false;
    }

    private static string SafeFullPath(string path)
    {
        try { return Path.GetFullPath(path); }
        catch { return string.Empty; }
    }

    private static string? GetProcessImagePath(int pid)
    {
        IntPtr handle = OpenProcess(ProcessQueryLimitedInformation, false, pid);
        if (handle == IntPtr.Zero) return null;
        try
        {
            var sb = new StringBuilder(512);
            int size = sb.Capacity;
            return QueryFullProcessImageName(handle, 0, sb, ref size) ? sb.ToString(0, size) : null;
        }
        finally
        {
            CloseHandle(handle);
        }
    }

    public void Dispose() => ClearSession();
}

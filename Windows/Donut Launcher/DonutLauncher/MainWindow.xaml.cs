#nullable enable
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Threading;
using Donut.Analytics;
using DonutLauncher.Services;
using Microsoft.Web.WebView2.Core;
using WpfMessageBox = System.Windows.MessageBox;
using WpfOpenFileDialog = Microsoft.Win32.OpenFileDialog;

namespace DonutLauncher;

public partial class MainWindow : Window
{
    internal static Uri ChatWebUri(string? raw)
    {
        if (raw is null || raw.Length > 4096 || !Uri.TryCreate(raw, UriKind.Absolute, out var uri)
            || (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp)
            || string.IsNullOrEmpty(uri.Host) || !string.IsNullOrEmpty(uri.UserInfo))
            throw new InvalidDataException();
        return uri;
    }

    internal static Uri ChatGifUri(string? raw)
    {
        var uri = ChatWebUri(raw);
        if (!uri.IsDefaultPort || uri.Scheme != Uri.UriSchemeHttps) throw new InvalidDataException();
        if (uri.Host is "giphy.com" or "www.giphy.com")
        {
            var match = Regex.Match(uri.AbsolutePath, @"^/(?:gifs|stickers)/(?:[\w-]+-)?([A-Za-z0-9]{5,64})/?$");
            if (match.Success) return new Uri("https://media.giphy.com/media/" + match.Groups[1].Value + "/giphy.gif");
        }
        if (!Regex.IsMatch(uri.Host, @"^media[0-9]*\.(?:giphy|tenor)\.com$") ||
            !uri.AbsolutePath.EndsWith(".gif", StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException();
        return uri;
    }

    private static readonly System.Net.Http.HttpClient GifClient = new(
        new System.Net.Http.HttpClientHandler { AllowAutoRedirect = false, UseCookies = false })
    {
        MaxResponseContentBufferSize = 3145728, Timeout = TimeSpan.FromSeconds(16)
    };

    internal static string ChatImageExtension(ReadOnlySpan<byte> data)
    {
        if (data.Length < 12 || data.Length > 3145728) throw new InvalidDataException();
        if (data.StartsWith(new byte[] {137,80,78,71,13,10,26,10})) return ".png";
        if (data.StartsWith(new byte[] {255,216,255})) return ".jpg";
        if (data.StartsWith("GIF87a"u8) || data.StartsWith("GIF89a"u8)) return ".gif";
        if (data.StartsWith("RIFF"u8) && data.Slice(8,4).SequenceEqual("WEBP"u8)) return ".webp";
        throw new InvalidDataException();
    }

    private const int DwmwaUseImmersiveDarkMode = 20;

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    private readonly DonutAccountSession _account;
    private readonly WindowsUsage _usage;
    private readonly HardwareProfile _hardware;
    private readonly DispatcherTimer _updateTimer;
    private readonly ControllerMonitor _controllerMonitor = new();
    private readonly GameSessionTracker _sessionTracker = new();
    private QuickOverlayWindow? _quickOverlay;
    private bool _lastLaunchedFromConsole;
    private FileSystemWatcher? _accountWatcher;
    private UpdateManifest? _pendingUpdate;
    private bool _updatingApp;
    private LauncherState _state;
    private bool _webReady;
    private System.Threading.CancellationTokenSource? _detailsRequest;
    private System.Threading.CancellationTokenSource? _offerRequest;
    private System.Threading.CancellationTokenSource? _catalogRequest;
    private System.Threading.CancellationTokenSource? _quickSearchRequest;
    private System.Threading.CancellationTokenSource? _storeAvailRequest;
    private readonly DispatcherTimer _friendsPollTimer;
    private bool _friendsPollActive;
    private string _activeChatFriendId = "";
    private string _activePresenceGame = "";
    private WindowStyle _savedWindowStyle = WindowStyle.SingleBorderWindow;
    private WindowState _savedWindowState = WindowState.Normal;
    private ResizeMode _savedResizeMode = ResizeMode.CanResize;

    private static readonly JsonSerializerOptions BridgeJson = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull
    };

    private static readonly string[] FallbackGradients =
    {
        "linear-gradient(135deg,#0f766e,#1d4ed8,#0f172a)",
        "linear-gradient(135deg,#7c3aed,#2563eb,#0f172a)",
        "linear-gradient(135deg,#be123c,#c2410c,#111827)",
        "linear-gradient(135deg,#047857,#0369a1,#0f172a)",
        "linear-gradient(135deg,#334155,#991b1b,#0f172a)"
    };

    private System.Windows.Forms.NotifyIcon? _tray;
    private void CreateTrayIcon()
    {
        var menu = new System.Windows.Forms.ContextMenuStrip();
        void Restore()
        {
            Show();
            if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
            Activate();
        }
        menu.Items.Add("Open Donut Launcher", null, (_, _) => Restore());
        menu.Items.Add("Hide to tray", null, (_, _) => Hide());
        menu.Items.Add("Exit Donut Launcher", null, (_, _) => Close());
        _tray = new System.Windows.Forms.NotifyIcon
        {
            Text = "Donut Launcher",
            Icon = System.Drawing.Icon.ExtractAssociatedIcon(Environment.ProcessPath!) ?? System.Drawing.SystemIcons.Application,
            ContextMenuStrip = menu,
            Visible = true
        };
        _tray.DoubleClick += (_, _) => Restore();
        Closed += (_, _) =>
        {
            _tray.Visible = false;
            _tray.Dispose();
            menu.Dispose();
        };
    }

    public MainWindow()
    {
        InitializeComponent();
        Loaded += (_, _) => { if (_tray is null) CreateTrayIcon(); };
        SourceInitialized += (_, _) =>
        {
            // Size the outer frame in WPF units, excluding the taskbar on this monitor.
            var hwnd = new WindowInteropHelper(this).Handle;
            var work = System.Windows.Forms.Screen.FromHandle(hwnd).WorkingArea;
            var dpi = System.Windows.Media.VisualTreeHelper.GetDpi(this);
            Width = Math.Min(Width, work.Width / dpi.DpiScaleX - 24);
            Height = Math.Min(Height, work.Height / dpi.DpiScaleY - 24);
            // CenterScreen calculated the original position before the frame was resized.
            Left = (work.Left + (work.Width - Width * dpi.DpiScaleX) / 2) / dpi.DpiScaleX;
            Top = (work.Top + (work.Height - Height * dpi.DpiScaleY) / 2) / dpi.DpiScaleY;
            ApplyDarkTitleBar();
            _controllerMonitor.Attach(this);
            SetupOverlay(hwnd);
        };

        _hardware = GameAssistant.DetectHardware();
        _state = GameAssistant.LoadState();
        _state.Games.RemoveAll(g => g.Store == GameStore.Custom && !StoreScanner.ExplicitGame(g));

        _account = new DonutAccountSession(this, "launcher", UpdateManager.CurrentVersion);
            _account.AccountChanged += () => Dispatcher.Invoke(() =>
        {
            if (!_account.IsSignedIn) { _steamFriends.Clear(); _quickOverlay?.Close(); }
            SendStateToWeb();
            if (_account.IsSignedIn)
            {
                _ = SyncFromCloudAccountAsync();
                _ = DonutFriendsService.UpsertPresenceAsync(_account, _activePresenceGame, true);
                _ = PushDonutFriendsBundleAsync();
            }
        });
        _usage = new WindowsUsage(this, "launcher", GameAssistant.DataDirectory);
        SetupAccountWatcher();

        _updateTimer = new DispatcherTimer { Interval = TimeSpan.FromHours(6) };
        _updateTimer.Tick += (_, _) => _ = CheckForUpdatesAsync(userInitiated: false);
        _updateTimer.Start();

        var presence = new DispatcherTimer { Interval = TimeSpan.FromSeconds(5) };
        var ticks = 0;
        presence.Tick += (_,_) => {
            if(!_account.IsSignedIn)return;
            PostMessage(new { type="partyPulse" });
            if(++ticks >= 12){
                ticks=0;
                _ = DonutFriendsService.UpsertPresenceAsync(_account,_activePresenceGame,true);
            }
        };
        presence.Start();
        Closed += (_,_)=>presence.Stop();
        _friendsPollTimer = new DispatcherTimer { Interval = TimeSpan.FromSeconds(5) };
        _friendsPollTimer.Tick += async (_, _) =>
        {
            if (!_friendsPollActive || !_account.IsSignedIn) return;
            await PushDonutFriendsBundleAsync();
            if (!string.IsNullOrEmpty(_activeChatFriendId))
                await PushDonutChatMessagesAsync(_activeChatFriendId);
        };

        _controllerMonitor.OverlayTriggered += () => Dispatcher.BeginInvoke(() =>
        {
            if (_state.Overlay.Controller && (_sessionTracker.Current != null || IsActive || _quickOverlay != null || _account.IsSignedIn))
                ToggleQuickOverlay();
        });
        _controllerMonitor.OverlayNavigate += cmd => Dispatcher.BeginInvoke(() => _quickOverlay?.HandleNav(cmd));
        _sessionTracker.ConsoleWindowReady += session =>
        {
            if (_quickOverlay != null || !IsActive || !_lastLaunchedFromConsole) return;
            using var window = _sessionTracker.WindowProcess();
            if (window == null) return;
            _sessionTracker.PresentWindow(session);
            WindowState = WindowState.Minimized;
        };
        _sessionTracker.LaunchTimedOut += game =>
        {
            EndMonitoring();
            _lastLaunchedFromConsole = false;
            _activePresenceGame = "";
            if (_account.IsSignedIn) _ = DonutFriendsService.UpsertPresenceAsync(_account, "", true);
            PostMessage(new { type = "toast", text = $"Could not detect {game.Title}. Check its store or executable." });
        };
        _sessionTracker.SessionEnded += (game, seconds, closedByUser) => Dispatcher.BeginInvoke(() =>
        {
            EndMonitoring();
            _activePresenceGame = "";
            if (_account.IsSignedIn) _ = DonutFriendsService.UpsertPresenceAsync(_account, "", true);
            game.PlaySeconds += seconds;
            GameAssistant.SaveState(_state);
            SendStateToWeb();
            if (_quickOverlay is not null)
            {
                try { _quickOverlay.Close(); } catch { }
                _quickOverlay = null;
            }
            if (_lastLaunchedFromConsole)
            {
                _lastLaunchedFromConsole = false;
                RestoreConsoleModeToFront(closedByUser
                    ? $"Closed {game.Title} · Returned to Console Mode"
                    : $"{game.Title} closed · Returned to Console Mode");
            }
        });

        Loaded += async (_, _) =>
        {
            await InitializeWebViewAsync();
            await RefreshStoresAsync();
            if (_account.IsSignedIn)
            {
                _ = SyncFromCloudAccountAsync();
                _ = DonutFriendsService.UpsertPresenceAsync(_account, _activePresenceGame, true);
                _ = PushDonutFriendsBundleAsync();
            }
            _ = CheckForUpdatesAsync(userInitiated: false);
        };
        Closed += (_, _) =>
        {
            _friendsPollTimer.Stop();
            if (_account.IsSignedIn) _ = DonutFriendsService.UpsertPresenceAsync(_account, "", false);
            _accountWatcher?.Dispose();
            ShutdownOverlay();
            _controllerMonitor.Dispose();
            _sessionTracker.Dispose();
        };
    }

    private void SetupAccountWatcher()
    {
        try
        {
            var dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DonutStudio");
            Directory.CreateDirectory(dir);
            _accountWatcher = new FileSystemWatcher(dir, Path.GetFileName(_account.SessionFilePath))
            {
                NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.FileName | NotifyFilters.CreationTime,
                EnableRaisingEvents = true
            };
            void Handle() => Dispatcher.BeginInvoke(new Action(async () =>
            {
                await Task.Delay(120);
                _account.ReloadFromDiskIfChanged();
            }));
            _accountWatcher.Changed += (_, _) => Handle();
            _accountWatcher.Created += (_, _) => Handle();
            _accountWatcher.Deleted += (_, _) => Handle();
            _accountWatcher.Renamed += (_, _) => Handle();
        }
        catch { }
    }

    private void ApplyDarkTitleBar()
    {
        try
        {
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd == IntPtr.Zero) return;
            int dark = 1;
            // Windows 11 DWMWA_CAPTION_COLOR uses COLORREF (BGR).
            const int captionColorAttribute = 35;
            int caption = 0x281B14;
            if (!SystemParameters.HighContrast)
                _ = DwmSetWindowAttribute(hwnd, captionColorAttribute, ref caption, sizeof(int));
            _ = DwmSetWindowAttribute(hwnd, DwmwaUseImmersiveDarkMode, ref dark, sizeof(int));
        }
        catch { }
    }

    private async Task InitializeWebViewAsync()
    {
        var userData = Path.Combine(GameAssistant.DataDirectory, "WebView2");
        Directory.CreateDirectory(userData);
        Directory.CreateDirectory(GameAssistant.ArtworkDirectory);

        var env = await CoreWebView2Environment.CreateAsync(null, userData);
        await LauncherWebView.EnsureCoreWebView2Async(env);

        var webRoot = Path.Combine(AppContext.BaseDirectory, "Assets", "WebUI");
        var core = LauncherWebView.CoreWebView2;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreDevToolsEnabled = false;
        core.Settings.AreHostObjectsAllowed = false;
        core.Settings.AreBrowserAcceleratorKeysEnabled = false;

        // Keep the document origin unmapped. WebView2 serves mapped files before WebResourceRequested.
        core.SetVirtualHostNameToFolderMapping("donut.assets", webRoot, CoreWebView2HostResourceAccessKind.DenyCors);
        core.SetVirtualHostNameToFolderMapping("donut.art", GameAssistant.ArtworkDirectory, CoreWebView2HostResourceAccessKind.Allow);

        var home = $"https://donut.app/index.html?v={UpdateManager.CurrentVersion}";
        core.NavigationStarting += (_, args) =>
        {
            if (args.Uri == home)
                return;
            args.Cancel = true;
            OpenSafeHttpsUrl(args.Uri);
        };

        core.PermissionRequested += (_, permission) =>
        {
            if (permission.PermissionKind == CoreWebView2PermissionKind.Autoplay &&
                permission.Uri.StartsWith("https://donut.app/", StringComparison.OrdinalIgnoreCase))
            {
                permission.SavesInProfile = false;
                permission.State = CoreWebView2PermissionState.Allow;
                return;
            }
            var camera = permission.PermissionKind == CoreWebView2PermissionKind.Camera;
            if(!camera && permission.PermissionKind!=CoreWebView2PermissionKind.Microphone)return;
            permission.SavesInProfile=false;
            permission.State=CoreWebView2PermissionState.Deny;
            if(!permission.Uri.StartsWith("https://donut.app/",StringComparison.OrdinalIgnoreCase))return;
            var deferral=permission.GetDeferral();
            Dispatcher.BeginInvoke(new Action(()=>{
                try {
                    if(IsLoaded && WpfMessageBox.Show(this,camera ? "Allow Donut Friends to use your camera? During a video call, other participants can see you." : "Allow Donut Friends to use your microphone for the requested call, voice message or microphone test?","Donut Friends",MessageBoxButton.YesNo,MessageBoxImage.Question)==MessageBoxResult.Yes)
                        permission.State=CoreWebView2PermissionState.Allow;
                }finally{deferral.Complete();}
            }));
        };
        core.WebMessageReceived += OnWebMessageReceived;
        core.NewWindowRequested += (_, args) =>
        {
            args.Handled = true;
            OpenSafeHttpsUrl(args.Uri);
        };

        core.AddWebResourceRequestedFilter("https://donut.app/index.html*", CoreWebView2WebResourceContext.Document);
        core.AddWebResourceRequestedFilter("https://donut.app/friends.html", CoreWebView2WebResourceContext.All);
        core.WebResourceRequested += (_, args) =>
        {
            if(args.Request.Uri=="https://donut.app/friends.html")
            {
                var page=typeof(MainWindow).Assembly.GetManifestResourceStream("DonutLauncher.Friends");
                args.Response=env.CreateWebResourceResponse(page,200,"OK","Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store");
                return;
            }
            if (args.Request.Uri != home) return;
            var html = typeof(MainWindow).Assembly.GetManifestResourceStream("DonutLauncher.Home")
                ?? throw new InvalidOperationException("Missing embedded launcher UI.");
            args.Response = env.CreateWebResourceResponse(html, 200, "OK",
                "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store");
        };
        core.Navigate(home);
    }

    private static void OpenSafeHttpsUrl(string? raw)
    {
        if (Uri.TryCreate(raw, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps)
        {
            try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); } catch { }
        }
    }

    private void PostMessage(object payload, Action? onSendError = null)
    {
        if (!_webReady || Dispatcher.HasShutdownStarted || Dispatcher.HasShutdownFinished) return;
        var json = JsonSerializer.Serialize(payload, BridgeJson);
        try
        {
            Dispatcher.BeginInvoke(() =>
            {
                try { LauncherWebView.CoreWebView2?.PostWebMessageAsJson(json); }
                catch { onSendError?.Invoke(); }
            });
        }
        catch { }
    }

    private object BuildHydratePayload(string? navigateTo = null)
    {
        // A leftover Steam installation does not grant a license on the active account.
        var steamLibrary = _state.LinkedSources?.FirstOrDefault(p => p.Store == "steam" && p.Active)?.Library;
        var games = _state.Games.Where(g => g.Store != GameStore.Steam || steamLibrary == null ||
            !uint.TryParse(g.StoreId, out _) || steamLibrary.ContainsKey(g.StoreId)).Select((g, idx) =>
        {
            var isSteam = g.Store == GameStore.Steam && long.TryParse(g.StoreId, out _);
            var customArtUrl = !string.IsNullOrWhiteSpace(g.CustomArtworkPath) && File.Exists(g.CustomArtworkPath)
                ? $"https://donut.art/{Uri.EscapeDataString(Path.GetFileName(g.CustomArtworkPath))}?t={File.GetLastWriteTimeUtc(g.CustomArtworkPath).Ticks}"
                : "";
            var poster = isSteam
                ? $"https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{g.StoreId}/library_600x900_2x.jpg"
                : "";
            var hero = isSteam
                ? $"https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{g.StoreId}/library_hero.jpg"
                : "";
            var isInstalled = !string.IsNullOrWhiteSpace(g.InstallPath) && Directory.Exists(g.InstallPath)
                || (!string.IsNullOrWhiteSpace(g.ExecutablePath) && File.Exists(g.ExecutablePath));
            var compat = GameAssistant.ClassifyCompatibility(g) switch
            {
                CompatibilityTier.VerifiedMultiplayer => "Verified Multiplayer",
                CompatibilityTier.Playable => "Playable",
                CompatibilityTier.Partial => "Partial",
                CompatibilityTier.CloudOnly => "Cloud Fallback",
                _ => "Unsupported"
            };
            var opt = GameAssistant.Optimize(g, _hardware);
            var storeKey = g.Store switch
            {
                GameStore.Steam => "steam",
                GameStore.Epic => "epic",
                GameStore.GOG => "gog",
                GameStore.Xbox => "xbox",
                _ => "custom"
            };
            return new
            {
                id = g.Id,
                appId = string.IsNullOrWhiteSpace(g.StoreId) ? "0" : g.StoreId,
                title = g.Title,
                store = storeKey,
                storeLabel = g.StoreLabel,
                hero,
                poster,
                customArt = customArtUrl,
                color = FallbackGradients[Math.Abs(g.Title.GetHashCode()) % FallbackGradients.Length],
                installed = isInstalled,
                favorite = g.Favorite,
                compat,
                engineMac = "Windows Native",
                engineWin = "DirectX Native",
                fps = _hardware.IsLaptopOrBattery ? 60 : 120,
                sizeGb = g.SizeBytes > 0 ? Math.Round(g.SizeBytes / (1024.0 * 1024.0 * 1024.0), 1) : 0.0,
                driveIdx = 0,
                args = g.LaunchArguments ?? "",
                controller = (_state.ControllerNotes is not null && _state.ControllerNotes.TryGetValue(g.Id, out var ctrl) && !string.IsNullOrWhiteSpace(ctrl)) ? ctrl : "Standard XInput",
                collections = g.Collections,
                antiCheat = compat == "Verified Multiplayer" ? "EasyAntiCheat / BattlEye" : "None",
                highPriority = g.HighPriority,
                preferDirectLaunch = g.PreferDirectLaunch,
                installPath = g.InstallPath ?? "",
                executablePath = g.ExecutablePath ?? "",
                playSeconds = g.PlaySeconds,
                ownedByAccount = isSteam ? steamLibrary?.ContainsKey(g.StoreId) == true : g.OwnedByAccount,
                localOnly = g.Store == GameStore.Steam && (steamLibrary == null || (isSteam && !steamLibrary.ContainsKey(g.StoreId))),
                optimizerSummary = opt.Summary
            };
        }).ToList();

        var shaderCacheGb = Math.Round(GameAssistant.GetDirectXShaderCacheBytes() / (1024.0 * 1024.0 * 1024.0), 2);
        var drives = GameAssistant.InspectDrives(_state.Games).Select((d, i) => new
        {
            id = i,
            name = d.Name,
            root = d.Root,
            freeGb = Math.Round(d.FreeBytes / (1024.0 * 1024.0 * 1024.0), 1),
            totalGb = Math.Round(d.TotalBytes / (1024.0 * 1024.0 * 1024.0), 0),
            gamesGb = Math.Round(d.GamesBytes / (1024.0 * 1024.0 * 1024.0), 1),
            cacheGb = i == 0 ? shaderCacheGb : 0.0
        }).ToList();

        var linkedSources = (_state.LinkedSources ?? new List<LinkedStoreProfile>())
            .Select(s => new { id = s.Id, store = s.Store, name = s.Name, tag = s.Tag, active = s.Active })
            .ToList();
        var detectedSources = StoreScanner.DetectInstalledSources(_state.Games)
            .Select(d => new { store = d.Store, label = d.Label, installed = d.ClientInstalled, detectedUser = d.DetectedUser, gameCount = d.GameCount })
            .ToList();
        var customFolders = (_state.CustomFolders ?? new List<string>()).ToList();
        var localSteamDetected = steamLibrary == null
            ? _state.Games.Count(g => g.Store == GameStore.Steam
                && ((!string.IsNullOrWhiteSpace(g.InstallPath) && Directory.Exists(g.InstallPath))
                    || (!string.IsNullOrWhiteSpace(g.ExecutablePath) && File.Exists(g.ExecutablePath))))
            : 0;

        return new
        {
            type = "hydrate",
            navigateTo,
            version = UpdateManager.CurrentVersion,
            overlay = _state.Overlay,
            games,
            drives,
            steamVerified = steamLibrary != null,
            localSteamDetected,
            linkedSources,
            steamFriends = (_state.LinkedSources ?? new()).Where(x => x.Active && x.Store == "steam")
                .SelectMany(x => _steamFriends.GetValueOrDefault(x.Id) ?? new List<string>()).ToList(),
            detectedSources,
            customFolders,
            region = StoreOffers.Country(_state.StoreRegion),
            hardware = new
            {
                gpuName = _hardware.GpuName,
                memoryGB = _hardware.MemoryGB,
                onBattery = _hardware.IsLaptopOrBattery
            },
            account = _account.IsSignedIn
                ? new { signedIn = true, userId = _account.UserId, name = _account.DisplayName, email = _account.Email }
                : new { signedIn = false, userId = "", name = "", email = "" },
            update = _pendingUpdate is not null
                ? new
                {
                    available = true,
                    latestVersion = _pendingUpdate.LatestVersion,
                    currentVersion = UpdateManager.CurrentVersion,
                    releaseNotes = _pendingUpdate.ReleaseNotes ?? ""
                }
                : new
                {
                    available = false,
                    latestVersion = UpdateManager.CurrentVersion,
                    currentVersion = UpdateManager.CurrentVersion,
                    releaseNotes = ""
                }
        };
    }

    private void SendStateToWeb(string? navigateTo = null)
    {
        PostMessage(BuildHydratePayload(navigateTo));
    }

    private bool LocateGameExecutable(GameEntry game)
    {
        var picker = new WpfOpenFileDialog
        {
            Filter = "Windows games (*.exe)|*.exe",
            Title = $"Locate the game executable for {game.Title}",
            CheckFileExists = true,
            InitialDirectory = Directory.Exists(game.InstallPath) ? game.InstallPath : ""
        };
        if (picker.ShowDialog(this) != true) return false;
        var path = picker.FileName;
        if (!File.Exists(path) || !string.Equals(Path.GetExtension(path), ".exe", StringComparison.OrdinalIgnoreCase)
            || !StoreScanner.IsGameExe(path))
        {
            PostMessage(new { type = "toast", text = "Choose the game's main .exe file." });
            return false;
        }
        game.ExecutablePath = path;
        game.InstallPath = Path.GetDirectoryName(path) ?? "";
        GameAssistant.SaveState(_state);
        SendStateToWeb();
        PostMessage(new { type = "toast", text = $"Updated executable for {game.Title}" });
        return true;
    }

    private void OpenStoreInstaller(GameStore store, string uri)
    {
        var name = store == GameStore.Steam ? "Steam" : "Epic Games Launcher";
        try
        {
            var protocol = store == GameStore.Steam ? "steam" : "com.epicgames.launcher";
            using var registration = Microsoft.Win32.Registry.ClassesRoot.OpenSubKey(protocol);
            if (registration?.GetValue("URL Protocol") is null)
                throw new System.ComponentModel.Win32Exception(1155);
            using var client = Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true });
            PostMessage(new { type = "toast", text = uri.EndsWith("/library", StringComparison.Ordinal) || uri.EndsWith("/games", StringComparison.Ordinal)
                ? $"Select the game in your {name} library to install it." : $"Continue installation in {name}." });
        }
        catch (System.ComponentModel.Win32Exception ex) when (ex.NativeErrorCode is 2 or 3 or 1155 or 31)
        {
            PostMessage(new { type = "toast", text = $"Install or repair {name}, then try again." });
            OpenSafeHttpsUrl(store == GameStore.Steam
                ? "https://store.steampowered.com/about/" : "https://store.epicgames.com/en-US/download");
        }
    }

    private GameEntry? FindGame(string? id)
    {
        if (string.IsNullOrWhiteSpace(id)) return null;
        return _state.Games.FirstOrDefault(g => string.Equals(g.Id, id, StringComparison.OrdinalIgnoreCase));
    }

    private async void OnWebMessageReceived(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        try
        {
            if (!e.Source.StartsWith("https://donut.app/", StringComparison.OrdinalIgnoreCase))
                return;
            var rawJson = e.WebMessageAsJson;
            if (string.IsNullOrWhiteSpace(rawJson) || rawJson.Length > 4500000)
                return;
            // Leave the WebView2 callback before opening any modal WPF window.
            await System.Windows.Threading.Dispatcher.Yield(DispatcherPriority.Normal);
            if (!IsLoaded) return;
            using var doc = JsonDocument.Parse(rawJson);
            var root = doc.RootElement;
            if (!root.TryGetProperty("type", out var typeProp)) return;
            var type = typeProp.GetString() ?? "";

            if (rawJson.Length > 65536 && type != "partyRPC") return;
            string Str(string name) => root.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.String ? (p.GetString() ?? "") : "";
            bool Bool(string name) => root.TryGetProperty(name, out var p) && (p.ValueKind == JsonValueKind.True || (p.ValueKind == JsonValueKind.False ? false : false));

            switch (type)
            {
                case "ready":
                    _webReady = true;
                    SendStateToWeb();
                    break;

                case "overlaySettings":
                    ApplyOverlayChoice(Str("key"), Str("value"));
                    break;
                case "overlayPreview":
                    ToggleQuickOverlay();
                    break;
                case "overlayReports":
                    OpenReports();
                    break;
                case "scanStores":
                    await RefreshStoresAsync();
                    PostMessage(new { type = "toast", text = $"Scanned stores · {_state.Games.Count} titles in library" });
                    break;

                case "librarySteamArt":
                {
                    var requested = Str("ids").Split(',').Take(30).ToHashSet(StringComparer.Ordinal);
                    var ids = _state.Games.Where(g => g.Store == GameStore.Steam && requested.Contains(g.StoreId))
                        .Select(g => uint.TryParse(g.StoreId, out var id) ? id : 0u).Where(id => id > 0).Distinct().ToArray();
                    var assets = await SteamAssetBrowser.FetchAsync(ids, System.Threading.CancellationToken.None);
                    PostMessage(new { type = "librarySteamArt", epoch = Str("epoch"), ids, assets = assets.Values });
                    break;
                }
                case "addedGameMedia":
                {
                    var game = FindGame(Str("id"));
                    if (game is null) break;
                    AddedGameMedia.Assets? assets = null;
                    try { assets = await AddedGameMedia.FindAsync(game.Title, game.Store == GameStore.Epic, game.Store == GameStore.Xbox ? game.StoreId : null, game.Store == GameStore.GOG ? game.StoreId : null); }
                    catch (Exception ex) { System.Diagnostics.Debug.WriteLine(ex.Message); }
                    PostMessage(new { type = "addedGameMedia", epoch = Str("epoch"), id = game.Id, title = game.Title, assets });
                    break;
                }
                case "compareStores":
                {
                    var request = Str("request");
                    _offerRequest?.Cancel();
                    using var current = new System.Threading.CancellationTokenSource();
                    _offerRequest = current;
                    try
                    {
                        var result = await StoreOffers.LoadAsync(Str("store"), Str("appId"), Str("title"), Str("country"), current.Token);
                        if (!current.IsCancellationRequested) PostMessage(new { type = "storeOffers", request, result });
                    }
                    catch (Exception)
                    {
                        if (!current.IsCancellationRequested) PostMessage(new { type = "storeOffers", request, failed = true });
                    }
                    finally { if (_offerRequest == current) _offerRequest = null; }
                    break;
                }
                case "steamDetails":
                {
                    if (!uint.TryParse(Str("appId"), out var id) || id == 0) break;
                    var request = Str("request");
                    _detailsRequest?.Cancel();
                    using var current = new System.Threading.CancellationTokenSource();
                    _detailsRequest = current;
                    try
                    {
                        var details = await SteamDetails.LoadAsync(id, Str("country"), current.Token);
                        if (!current.IsCancellationRequested) PostMessage(new { type = "steamDetails", request, details });
                    }
                    catch (Exception)
                    {
                        if (!current.IsCancellationRequested) PostMessage(new { type = "steamDetails", request, failed = true });
                    }
                    finally { if (_detailsRequest == current) _detailsRequest = null; }
                    break;
                }
                case "browseShop":
                {
                    var request = Str("request");
                    var store = Str("store");
                    var country = Str("country");
                    using var current = new System.Threading.CancellationTokenSource();
                    // Console Mode loads both featured shelves alongside the desktop catalog.
                    if (!request.StartsWith("console:", StringComparison.Ordinal))
                    {
                        _catalogRequest?.Cancel();
                        _catalogRequest = current;
                    }
                    try
                    {
                        var filter = Str("filter");
                        if (string.IsNullOrEmpty(filter)) filter = "all";
                        var catalog = await ShopCatalog.LoadAsync(store, Str("query"),
                            int.TryParse(Str("page"), out var page) ? page : 1, country, filter, current.Token);
                        if (!current.IsCancellationRequested)
                        {
                            PostMessage(new { type = "shopPage", request, catalog });
                            var pairs = catalog.Items.Select(x => (store, x.Name)).ToList();
                            _ = ResolveShopStoresInBackgroundAsync(pairs, country);
                        }
                    }
                    catch (Exception)
                    {
                        if (!current.IsCancellationRequested) PostMessage(new { type = "shopPage", request, failed = true });
                    }
                    finally { if (_catalogRequest == current) _catalogRequest = null; }
                    break;
                }
                case "resolveShopStores":
                {
                    var country = Str("country");
                    if (string.IsNullOrWhiteSpace(country)) country = StoreOffers.Country(_state.StoreRegion);
                    if (root.TryGetProperty("items", out var arr) && arr.ValueKind == JsonValueKind.Array)
                    {
                        var pairs = new List<(string PrimaryStore, string Title)>();
                        foreach (var el in arr.EnumerateArray())
                        {
                            var st = el.TryGetProperty("store", out var sEl) ? (sEl.GetString() ?? "steam") : "steam";
                            var nm = el.TryGetProperty("name", out var nEl) ? (nEl.GetString() ?? "") : "";
                            if (!string.IsNullOrWhiteSpace(nm)) pairs.Add((st, nm));
                        }
                        if (pairs.Count > 0) _ = ResolveShopStoresInBackgroundAsync(pairs, country);
                    }
                    break;
                }
                case "quickSearch":
                {
                    var request = Str("request");
                    var q = Str("query").Trim();
                    var cc = Str("country");
                    _quickSearchRequest?.Cancel();
                    if (q.Length < 2) break;
                    using var current = new System.Threading.CancellationTokenSource();
                    _quickSearchRequest = current;
                    try
                    {
                        static async Task<List<ShopCatalog.Listing>> FetchStore(string st, string term, string country, System.Threading.CancellationToken ct)
                        {
                            try { return (await ShopCatalog.LoadAsync(st, term, 1, country, "all", ct)).Items; }
                            catch { return new List<ShopCatalog.Listing>(); }
                        }
                        var steamTask = FetchStore("steam", q, cc, current.Token);
                        var gogTask = FetchStore("gog", q, cc, current.Token);
                        await Task.WhenAll(steamTask, gogTask);
                        if (!current.IsCancellationRequested)
                        {
                            var sTop = steamTask.Result.Take(6).ToList();
                            var gTop = gogTask.Result.Take(4).ToList();
                            PostMessage(new
                            {
                                type = "quickSearchResult",
                                request,
                                steamItems = sTop,
                                gogItems = gTop
                            });
                            var pairs = sTop.Select(x => ("steam", x.Name)).Concat(gTop.Select(x => ("gog", x.Name))).ToList();
                            _ = ResolveShopStoresInBackgroundAsync(pairs, cc);
                        }
                    }
                    catch { }
                    finally { if (_quickSearchRequest == current) _quickSearchRequest = null; }
                    break;
                }
                case "partyRPC":
                {
                    var req = root.GetProperty("request");
                    int id = req.GetProperty("id").GetInt32();
                    int generation = root.GetProperty("generation").GetInt32();
                    string owner = Str("owner");
                    void Reply(object? value, string? error = null) =>
                        PostMessage(new { type="partyReply", generation, id, value, error },
                            error is null ? () => PostMessage(new { type="partyReply", generation, id, value=(object?)null, error="Could not deliver attachment." }) : null);
                    if (!_account.IsSignedIn || owner != _account.UserId) { Reply(null, "Sign in to Donut."); break; }
                    try
                    {
                        var action = req.GetProperty("action").GetString();
                        var data = req.GetProperty("data");
                        if (action == "openWeb")
                        {
                            var link = ChatWebUri(data.GetProperty("url").GetString());
                            Process.Start(new ProcessStartInfo(link.AbsoluteUri) { UseShellExecute = true });
                            Reply(new {}); break;
                        }
                        if (action == "importGif")
                        {
                            var uri = ChatGifUri(data.GetProperty("url").GetString());
                            var bytes = await GifClient.GetByteArrayAsync(uri);
                            if (ChatImageExtension(bytes) != ".gif") throw new InvalidDataException();
                            Reply(new { data = Convert.ToBase64String(bytes) }); break;
                        }
                        if (action == "saveImage")
                        {
                            var image = data.GetProperty("data").GetBytesFromBase64();
                            var ext = ChatImageExtension(image);
                            var dialog = new Microsoft.Win32.SaveFileDialog {
                                Title = "Download image", FileName = "Donut image" + ext,
                                Filter = $"Image (*{ext})|*{ext}", DefaultExt = ext, OverwritePrompt = true
                            };
                            if (dialog.ShowDialog(this) != true) { Reply(new { saved = false }); break; }
                            if (!Path.GetExtension(dialog.FileName).Equals(ext, StringComparison.OrdinalIgnoreCase))
                                throw new InvalidDataException();
                            await File.WriteAllBytesAsync(dialog.FileName, image);
                            Reply(new { saved = true }); break;
                        }
                        if (action == "savePDF")
                        {
                            var bytes = data.GetProperty("data").GetBytesFromBase64();
                            if (bytes.Length > 3145728 || !bytes.AsSpan().StartsWith("%PDF-"u8))
                                throw new InvalidDataException();
                            var save = new Microsoft.Win32.SaveFileDialog { FileName="Donut attachment.pdf", Filter="PDF documents|*.pdf", DefaultExt=".pdf" };
                            if (save.ShowDialog(this)==true && Path.GetExtension(save.FileName).Equals(".pdf",StringComparison.OrdinalIgnoreCase))
                                await File.WriteAllBytesAsync(save.FileName, bytes);
                            Reply(new {}); break;
                        }
                        var res=await _account.CallSupabaseAsync(System.Net.Http.HttpMethod.Post,
                            "/rest/v1/rpc/donut_social",new {p_action=action,p_data=data},
                            extendedTimeout: action is "file" or "send");
                        if(owner!=_account.UserId)break;
                        if(!res.Ok)Reply(null,DonutFriendsService.ExtractError(res.Body,"Friends unavailable."));
                        else Reply(JsonSerializer.Deserialize<JsonElement>(res.Body));
                    }
                    catch { Reply(null,"Could not complete the Friends request."); }
                    break;
                }
                case "donutFriendsPolling":
                {
                    _friendsPollActive = Bool("active");
                    _activeChatFriendId = Str("friendId");
                    if (_friendsPollActive)
                    {
                        if (!_friendsPollTimer.IsEnabled) _friendsPollTimer.Start();
                        await PushDonutFriendsBundleAsync();
                        if (!string.IsNullOrEmpty(_activeChatFriendId))
                            await PushDonutChatMessagesAsync(_activeChatFriendId);
                    }
                    else
                    {
                        _friendsPollTimer.Stop();
                    }
                    break;
                }
                case "donutFriendsLoad":
                {
                    await DonutFriendsService.UpsertPresenceAsync(_account, _activePresenceGame, true);
                    await PushDonutFriendsBundleAsync();
                    break;
                }
                case "donutFriendsSearch":
                {
                    var ownerId = _account.UserId;
                    var request = Str("request");
                    var res = await DonutFriendsService.SearchUsersAsync(_account, Str("query"));
                    PostMessage(new { type = "donutFriendsSearchResult", ownerId, request, ok = res.Ok, schemaReady = res.SchemaReady, error = res.Error, results = res.Results });
                    break;
                }
                case "donutFriendsAdd":
                {
                    var target = Str("target");
                    var (ok, message) = await DonutFriendsService.SendFriendRequestAsync(_account, target);
                    PostMessage(new { type = "toast", text = message });
                    if (ok) await PushDonutFriendsBundleAsync();
                    break;
                }
                case "donutFriendsRespond":
                {
                    var (ok, message) = await DonutFriendsService.RespondRequestAsync(_account, Str("friendshipId"), Bool("accept"));
                    PostMessage(new { type = "toast", text = message });
                    if (ok) await PushDonutFriendsBundleAsync();
                    break;
                }
                case "donutFriendsMessages":
                {
                    _activeChatFriendId = Str("friendId");
                    await PushDonutChatMessagesAsync(_activeChatFriendId);
                    await PushDonutFriendsBundleAsync();
                    break;
                }
                case "donutFriendsSend":
                {
                    var fid = Str("friendId");
                    var (ok, error) = await DonutFriendsService.SendMessageAsync(_account, fid, Str("body"));
                    if (ok) await PushDonutChatMessagesAsync(fid);
                    else if (!string.IsNullOrEmpty(error)) PostMessage(new { type = "toast", text = error });
                    break;
                }
                case "storeClient":
                {
                    var uri = Str("store") switch
                    {
                        "steam" => "steam://open/friends",
                        "epic" => "com.epicgames.launcher://store/library",
                        "xbox" => "xbox://",
                        "gog" => "goggalaxy://",
                        _ => null
                    };
                    if (uri != null) Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true });
                    break;
                }
                case "install":
                {
                    var game = FindGame(Str("id"));
                    if (game is not null && GameAssistant.StoreInstallUri(game) is { } installUri)
                        OpenStoreInstaller(game.Store, installUri);
                    else if (Str("store") == "steam" && uint.TryParse(Str("appId"), out var appId) && appId > 0)
                        OpenStoreInstaller(GameStore.Steam, $"steam://install/{appId}");
                    break;
                }
                case "launch":
                {
                    var game = FindGame(Str("id"));
                    if (game is null) break;
                    try
                    {
                        if (!StoreScanner.Installed(game) && GameAssistant.StoreInstallUri(game) is { } installUri)
                        {
                            OpenStoreInstaller(game.Store, installUri);
                            break;
                        }
                        var fromConsole = Bool("fromConsole");
                        if (fromConsole && _sessionTracker.Current is { } existing && existing.Game.Id == game.Id)
                        {
                            using var running = _sessionTracker.WindowProcess();
                            if (running != null)
                            {
                                _lastLaunchedFromConsole = true;
                                _sessionTracker.PresentWindow(existing);
                                WindowState = WindowState.Minimized;
                                break;
                            }
                            if ((DateTime.UtcNow - existing.StartedUtc).TotalSeconds < 8)
                            {
                                PostMessage(new { type = "toast", text = $"Waiting for {game.Title} to open…" });
                                break;
                            }
                        }
                        if (!GameAssistant.HasLaunchFile(game) && !GameAssistant.UseStoreLaunch(game))
                        {
                            if (WpfMessageBox.Show(this, $"Donut can't find {game.Title}. Reconnect its drive or reinstall the game if needed.\n\nLocate the game’s .exe and launch it now?",
                                "Game file missing", MessageBoxButton.YesNo, MessageBoxImage.Question) != MessageBoxResult.Yes
                                || !LocateGameExecutable(game)) break;
                        }
                        var installed = Directory.Exists(game.InstallPath) || File.Exists(game.ExecutablePath);
                        using var launchedProc = GameAssistant.LaunchAndTrack(game);
                        if (!installed)
                        {
                            PostMessage(new { type = "toast", text = $"Continue in {game.StoreLabel}" });
                            break;
                        }
                        game.LastPlayedUtc = DateTime.UtcNow;
                        GameAssistant.SaveState(_state);
                        _lastLaunchedFromConsole = fromConsole;
                        _activePresenceGame = game.Title;
                        if (_account.IsSignedIn) _ = DonutFriendsService.UpsertPresenceAsync(_account, game.Title, true);
                        _sessionTracker.StartSession(game, fromConsole, launchedProc);
                        MonitorSession();
                        PostMessage(new
                        {
                            type = "toast",
                            text = fromConsole
                                ? $"Launched {game.Title} · Press PS / Xbox button or L1+R1+Options for Quick Menu"
                                : $"Launched {game.Title}"
                        });
                    }
                    catch (Exception ex)
                    {
                        PostMessage(new { type = "toast", text = ex.Message });
                    }
                    break;
                }

                case "toggleFavorite":
                {
                    var game = FindGame(Str("id"));
                    if (game is null) break;
                    game.Favorite = !game.Favorite;
                    GameAssistant.SaveState(_state);
                    SendStateToWeb();
                    break;
                }

                case "setGameOption":
                {
                    var game = FindGame(Str("id"));
                    if (game is null) break;
                    var key = Str("key");
                    var val = Bool("value");
                    if (key == "highPriority") game.HighPriority = val;
                    else if (key == "preferDirectLaunch") game.PreferDirectLaunch = val;
                    GameAssistant.SaveState(_state);
                    SendStateToWeb();
                    break;
                }

                case "saveArgs":
                {
                    var game = FindGame(Str("id"));
                    if (game is null) break;
                    game.LaunchArguments = Str("args");
                    GameAssistant.SaveState(_state);
                    PostMessage(new { type = "toast", text = $"Saved launch options for {game.Title}" });
                    break;
                }

                case "saveController":
                {
                    var game = FindGame(Str("id"));
                    if (game is null) break;
                    _state.ControllerNotes ??= new Dictionary<string, string>();
                    _state.ControllerNotes[game.Id] = Str("controller");
                    GameAssistant.SaveState(_state);
                    break;
                }

                case "toggleCollection":
                {
                    var game = FindGame(Str("id"));
                    if (game is null) break;
                    var col = Str("collection").Trim();
                    if (string.IsNullOrEmpty(col)) break;
                    if (game.Collections.Contains(col, StringComparer.OrdinalIgnoreCase))
                        game.Collections.RemoveAll(c => string.Equals(c, col, StringComparison.OrdinalIgnoreCase));
                    else
                        game.Collections.Add(col);
                    GameAssistant.SaveState(_state);
                    SendStateToWeb();
                    break;
                }

                case "optimize":
                {
                    var game = FindGame(Str("id"));
                    if (game is null) break;
                    var rec = GameAssistant.Optimize(game, _hardware);
                    game.LaunchArguments = rec.RecommendedArgs;
                    game.HighPriority = rec.EnableHighPriority;
                    if (rec.ForceHighPerfGpu && !string.IsNullOrWhiteSpace(game.ExecutablePath))
                        GameAssistant.SetHighPerformanceGpuPreference(game.ExecutablePath);
                    GameAssistant.SaveState(_state);
                    SendStateToWeb();
                    PostMessage(new { type = "toast", text = $"Optimized {game.Title}: {rec.Summary}" });
                    break;
                }

                case "repair":
                {
                    var game = FindGame(Str("id"));
                    if (game is null) break;
                    var issues = GameAssistant.Diagnose(game);
                    var msg = issues.Count == 0
                        ? $"{game.Title}: All files, DirectX runtime & free disk space look healthy."
                        : string.Join(" • ", issues.Select(i => $"{i.Title}: {i.Detail}"));
                    PostMessage(new
                    {
                        type = "repairResult",
                        id = game.Id,
                        healthy = issues.Count == 0,
                        issues = issues.Select(i => new { title = i.Title, detail = i.Detail, fixId = i.FixId ?? "", fixLabel = i.FixLabel ?? "" }).ToList()
                    });
                    PostMessage(new { type = "toast", text = msg });
                    break;
                }

                case "openFolder":
                {
                    var game = FindGame(Str("id"));
                    if (game is null || string.IsNullOrWhiteSpace(game.InstallPath) || !Path.IsPathRooted(game.InstallPath) || !Directory.Exists(game.InstallPath))
                    {
                        PostMessage(new { type = "toast", text = "Install folder not found on disk." });
                        break;
                    }
                    var explorerPsi = new ProcessStartInfo("explorer.exe") { UseShellExecute = false };
                    explorerPsi.ArgumentList.Add(Path.GetFullPath(game.InstallPath));
                    Process.Start(explorerPsi);
                    break;
                }

                case "repairFix":
                {
                    var game = FindGame(Str("id"));
                    var fixId = Str("fixId");
                    if (fixId == "vc_redist")
                    {
                        OpenSafeHttpsUrl("https://aka.ms/vs/17/release/vc_redist.x64.exe");
                    }
                    else if (fixId == "clear_cache")
                    {
                        var freed = GameAssistant.ClearDirectXShaderCache();
                        PostMessage(new { type = "toast", text = $"Cleared {GameEntry.FormatSize(freed)} of DirectX shader caches" });
                        SendStateToWeb();
                    }
                    else if (fixId == "verify" && game is not null && game.Store == GameStore.Steam && long.TryParse(game.StoreId, out var appId))
                    {
                        Process.Start(new ProcessStartInfo($"steam://validate/{appId}") { UseShellExecute = true });
                    }
                    else if (fixId == "pick_exe" && game is not null)
                    {
                        LocateGameExecutable(game);
                    }
                    break;
                }

                case "addCustomExe":
                {
                    var dlg = new WpfOpenFileDialog
                    {
                        Filter = "Windows Games & Shortcuts (*.exe;*.lnk;*.bat;*.cmd)|*.exe;*.lnk;*.bat;*.cmd|All Files (*.*)|*.*",
                        Title = "Add Game"
                    };
                    if (dlg.ShowDialog(this) != true) break;
                    if (!StoreScanner.IsGameExe(dlg.FileName)) break;
                    var title = Path.GetFileNameWithoutExtension(dlg.FileName);
                    var (targetPath, shortcutArgs, workDir) = GameAssistant.ResolveShortcut(dlg.FileName);
                    var col = Str("collection");
                    var entry = new GameEntry
                    {
                        Id = "custom:" + Guid.NewGuid().ToString("N")[..8],
                        Store = GameStore.Custom,
                        StoreId = title,
                        Title = title,
                        InstallPath = !string.IsNullOrWhiteSpace(workDir) ? workDir : (Path.GetDirectoryName(targetPath) ?? ""),
                        ExecutablePath = targetPath,
                        LaunchArguments = shortcutArgs,
                        Collections = string.IsNullOrWhiteSpace(col) ? new List<string>() : new List<string> { col }
                    };
                    _state.Games.Insert(0, entry);
                    GameAssistant.SaveState(_state);
                    SendStateToWeb();
                    PostMessage(new { type = "toast", text = $"Added {title} to My Games" });
                    break;
                }

                case "removeCustomGame":
                {
                    var game = FindGame(Str("id"));
                    if (game is null || game.Store != GameStore.Custom) break;
                    _state.Games.Remove(game);
                    _state.ControllerNotes?.Remove(game.Id);
                    GameAssistant.SaveState(_state);
                    SendStateToWeb();
                    PostMessage(new { type = "toast", text = $"Removed {game.Title} from My Games" });
                    break;
                }

                case "addCustomManual":
                {
                    var title = Str("title").Trim();
                    if (string.IsNullOrWhiteSpace(title)) break;
                    var col = Str("collection").Trim();
                    var exe = Str("exePath").Trim();
                    if (!StoreScanner.IsGameExe(exe))
                    {
                        PostMessage(new { type = "toast", text = "Choose an existing game .exe file." });
                        break;
                    }
                    var entry = new GameEntry
                    {
                        Id = "custom:" + Guid.NewGuid().ToString("N")[..8],
                        Store = GameStore.Custom,
                        StoreId = title,
                        Title = title,
                        InstallPath = !string.IsNullOrWhiteSpace(exe) ? (Path.GetDirectoryName(exe) ?? "") : "",
                        ExecutablePath = exe,
                        Collections = string.IsNullOrWhiteSpace(col) ? new List<string> { "Custom" } : new List<string> { col }
                    };
                    _state.Games.Insert(0, entry);
                    GameAssistant.SaveState(_state);
                    SendStateToWeb();
                    PostMessage(new { type = "toast", text = $"Added {title} to My Games" });
                    break;
                }

                case "pickArtwork":
                {
                    var game = FindGame(Str("id"));
                    if (game is null) break;
                    var dlg = new WpfOpenFileDialog
                    {
                        Filter = "Images (*.png;*.jpg;*.jpeg;*.webp)|*.png;*.jpg;*.jpeg;*.webp",
                        Title = $"Choose Cover Artwork for {game.Title}"
                    };
                    if (dlg.ShowDialog(this) != true) break;
                    Directory.CreateDirectory(GameAssistant.ArtworkDirectory);
                    var safeFileId = Regex.Replace(game.Id, @"[^a-zA-Z0-9_-]+", "_").Trim('_');
                    if (string.IsNullOrEmpty(safeFileId)) safeFileId = "game";
                    var dst = Path.Combine(GameAssistant.ArtworkDirectory, $"{safeFileId}{Path.GetExtension(dlg.FileName)}");
                    File.Copy(dlg.FileName, dst, true);
                    game.CustomArtworkPath = dst;
                    GameAssistant.SaveState(_state);
                    SendStateToWeb();
                    PostMessage(new { type = "toast", text = $"Saved custom cover for {game.Title}" });
                    break;
                }

                case "clearCache":
                {
                    var freed = GameAssistant.ClearDirectXShaderCache();
                    PostMessage(new { type = "toast", text = $"Cleared {GameEntry.FormatSize(freed)} of DirectX shader caches" });
                    SendStateToWeb();
                    break;
                }

                case "donutRating":
                {
                    int? stars = null;
                    if (root.TryGetProperty("stars", out var value))
                    {
                        if (value.ValueKind != JsonValueKind.Number || !value.TryGetInt32(out var score) || score < 1 || score > 5) break;
                        stars = score;
                    }
                    try
                    {
                        var (votes, average, mine) = await DonutAccountDialog.ReadRatingAsync(stars);
                        PostMessage(new { type = "donutRating", votes, average, mine });
                    }
                    catch { PostMessage(new { type = "donutRating", error = true }); }
                    break;
                }
                case "openAccount":
                    SendStateToWeb("accounts");
                    break;

                case "authSignIn":
                {
                    var res = await _account.SignInAsync(Str("email"), Str("password"));
                    PostMessage(new { type = "authResult", ok = res.Success, pending = res.NeedsConfirmation, message = res.Message });
                    if (res.Success && _account.IsSignedIn)
                        SendStateToWeb("home");
                    break;
                }

                case "authSignUp":
                {
                    var res = await _account.SignUpAsync(Str("fullName"), Str("email"), Str("password"));
                    PostMessage(new { type = "authResult", ok = res.Success, pending = res.NeedsConfirmation, message = res.Message });
                    if (res.Success && _account.IsSignedIn)
                        SendStateToWeb("home");
                    break;
                }

                case "authResetPassword":
                {
                    var res = await _account.SendPasswordResetAsync(Str("email"));
                    PostMessage(new { type = "authResult", ok = res.Success, pending = false, message = res.Message });
                    break;
                }

                case "authSignOut":
                    if(_account.IsSignedIn) await DonutFriendsService.UpsertPresenceAsync(_account,"",false);
                    await _account.SignOutAsync();
                    SendStateToWeb();
                    PostMessage(new { type = "toast", text = "Signed out of Donut Studio" });
                    break;

                case "signInStoreSource":
                {
                    var store = Str("store").Trim().ToLowerInvariant();
                    var owner = _account.UserId;
                    if (!_account.IsSignedIn || string.IsNullOrEmpty(owner) || store is not ("steam" or "epic" or "xbox" or "gog")) break;
                    var requested = Str("id");
                    var target = _state.LinkedSources?.FirstOrDefault(p => p.Store == store && p.Id == requested);
                    if (!string.IsNullOrEmpty(requested) && target == null) break;
                    var partition = Guid.TryParseExact(target?.BrowserPartition, "N", out var existingPartition)
                        ? existingPartition.ToString("N") : Guid.NewGuid().ToString("N");
                    var label = store switch
                    {
                        "steam" => "Steam",
                        "epic" => "Epic Games",
                        "gog" => "GOG",
                        "xbox" => "Xbox",
                        _ => store
                    };
                    var authDlg = new StoreAuthWindow(store, label, SessionFolder(owner, store, partition), target) { Owner = this };
                    if (authDlg.ShowDialog() != true || authDlg.Result is not { } sync)
                    {
                        PostMessage(new { type = "toast", text = $"{label} sign-in cancelled." });
                        break;
                    }

                    if (!_account.IsSignedIn || owner != _account.UserId) break;
                    if (target != null && (!MatchesSource(target, sync) || _state.LinkedSources?.Contains(target) != true))
                    {
                        PostMessage(new { type = "toast", text = "Different store account. Use + Link to add it separately." });
                        break;
                    }
                    MergeSyncedStoreGames(sync, target, partition);
                    await RefreshStoresAsync();
                    _ = SyncToCloudAccountAsync();
                    var storeEnum = store switch
                    {
                        "steam" => GameStore.Steam,
                        "epic" => GameStore.Epic,
                        "gog" => GameStore.GOG,
                        "xbox" => GameStore.Xbox,
                        _ => GameStore.Steam
                    };
                    var visible = _state.Games.Where(g => g.Store == storeEnum && g.OwnedByAccount).ToList();
                    var installedStore = visible.Count(StoreScanner.Installed);
                    PostMessage(new
                    {
                        type = "toast",
                        text = !sync.Complete && store is not ("epic" or "xbox")
                            ? $"{label}: {visible.Count} games. Sync incomplete, retry to load the rest."
                            : $"{label}: {visible.Count} games ({installedStore} installed)"
                    });
                    break;
                }

                case "addLibraryFolder":
                {
                    using var folderDlg = new System.Windows.Forms.FolderBrowserDialog
                    {
                        Description = "Select a game library folder (e.g. Z:\\Games or D:\\SteamLibrary)",
                        UseDescriptionForTitle = true,
                        ShowNewFolderButton = false
                    };
                    if (folderDlg.ShowDialog() != System.Windows.Forms.DialogResult.OK || string.IsNullOrWhiteSpace(folderDlg.SelectedPath))
                        break;
                    var full = Path.GetFullPath(folderDlg.SelectedPath.Trim());
                    _state.CustomFolders ??= new List<string>();
                    if (!_state.CustomFolders.Contains(full, StringComparer.OrdinalIgnoreCase))
                        _state.CustomFolders.Add(full);
                    await RefreshStoresAsync();
                    PostMessage(new { type = "toast", text = $"Scanned {full} · {_state.Games.Count} titles in library" });
                    break;
                }

                case "removeLibraryFolder":
                {
                    var folder = Str("folder").Trim();
                    _state.CustomFolders?.RemoveAll(f => string.Equals(f, folder, StringComparison.OrdinalIgnoreCase));
                    await RefreshStoresAsync();
                    PostMessage(new { type = "toast", text = "Removed custom game folder" });
                    break;
                }

                case "linkStoreSource":
                {
                    var store = Str("store").Trim().ToLowerInvariant();
                    var name = Str("name").Trim();
                    var openClient = Bool("openClient");
                    if (string.IsNullOrEmpty(store)) break;

                    if (openClient)
                    {
                        var storeUri = store switch
                        {
                            "steam" => "steam://open/main",
                            "epic" => "com.epicgames.launcher://",
                            "gog" => "goggalaxy://",
                            "xbox" => "xbox://",
                            _ => ""
                        };
                        if (!string.IsNullOrEmpty(storeUri))
                        {
                            try { Process.Start(new ProcessStartInfo(storeUri) { UseShellExecute = true }); } catch { }
                        }
                    }

                    await RefreshStoresAsync(sendToWeb: false);
                    var detected = StoreScanner.DetectInstalledSources(_state.Games).FirstOrDefault(d => d.Store == store);
                    var displayName = !string.IsNullOrWhiteSpace(name)
                        ? name
                        : (!string.IsNullOrWhiteSpace(detected?.DetectedUser) ? detected!.DetectedUser : $"{(detected?.Label ?? store)} Account");
                    var count = detected?.GameCount ?? 0;

                    _state.LinkedSources ??= new List<LinkedStoreProfile>();
                    foreach (var p in _state.LinkedSources.Where(x => x.Store == store)) p.Active = false;

                    var existing = _state.LinkedSources.FirstOrDefault(x =>
                        x.Store == store && x.Name.Equals(displayName, StringComparison.OrdinalIgnoreCase));
                    if (existing is not null)
                    {
                        existing.Active = true;
                        existing.Tag = count > 0 ? $"{count} games in library" : "Linked locally";
                    }
                    else
                    {
                        _state.LinkedSources.Add(new LinkedStoreProfile
                        {
                            Id = $"{store}_{Guid.NewGuid():N}"[..12],
                            Store = store,
                            Name = displayName,
                            Tag = count > 0 ? $"{count} games in library" : "Linked locally",
                            Active = true
                        });
                    }

                    await RefreshStoresAsync();
                    _ = SyncToCloudAccountAsync();
                    PostMessage(new { type = "toast", text = count > 0 ? $"Linked {displayName} · {count} games found" : $"Linked {displayName} — sign in to sync owned cloud games" });
                    break;
                }

                case "switchStoreSource":
                {
                    var store = Str("store").Trim().ToLowerInvariant();
                    var profileId = Str("id").Trim();
                    _state.LinkedSources ??= new List<LinkedStoreProfile>();
                    foreach (var p in _state.LinkedSources.Where(x => x.Store == store))
                        p.Active = string.Equals(p.Id, profileId, StringComparison.OrdinalIgnoreCase);
                    await RefreshStoresAsync();
                    _ = SyncToCloudAccountAsync();
                    break;
                }

                case "unlinkStoreSource":
                {
                    var store = Str("store").Trim().ToLowerInvariant();
                    var profileId = Str("id").Trim();
                    _state.LinkedSources ??= new List<LinkedStoreProfile>();
                    _steamFriends.Remove(profileId);
                    _state.LinkedSources.RemoveAll(x => string.Equals(x.Id, profileId, StringComparison.OrdinalIgnoreCase));
                    var next = _state.LinkedSources.FirstOrDefault(x => x.Store == store);
                    if (next is not null && !_state.LinkedSources.Any(x => x.Store == store && x.Active)) next.Active = true;
                    await RefreshStoresAsync();
                    _ = SyncToCloudAccountAsync();
                    PostMessage(new { type = "toast", text = "Disconnected store source" });
                    break;
                }

                case "saveRegion":
                {
                    var r = Str("region").Trim().ToLowerInvariant();
                    if (r.Length == 2 && r.All(char.IsLetter))
                    {
                        _state.StoreRegion = r;
                        GameAssistant.SaveState(_state);
                        _ = SyncToCloudAccountAsync();
                    }
                    break;
                }

                case "usagePrefs":
                    _usage.Configure(this);
                    break;

                case "consoleUpdateCheck":
                    if (!_updatingApp) await CheckForUpdatesAsync(userInitiated: false);
                    break;
                case "checkUpdates":
                    await CheckForUpdatesAsync(userInitiated: true);
                    break;

                case "installUpdate":
                    await InstallPendingUpdateAsync();
                    break;

                case "friendsFullscreen":
                    if (Bool("active") && WindowStyle != WindowStyle.None && WindowState == WindowState.Normal)
                    {
                        _friendsMaximizedWindow = true;
                        WindowState = WindowState.Maximized;
                    }
                    else if (!Bool("active") && _friendsMaximizedWindow)
                    {
                        _friendsMaximizedWindow = false;
                        if (WindowStyle != WindowStyle.None && WindowState == WindowState.Maximized)
                            WindowState = WindowState.Normal;
                    }
                    break;

                case "consoleFullscreen":
                    if (!Bool("active")) _lastLaunchedFromConsole = false;
                    SetConsoleFullscreen(Bool("active"));
                    break;

                case "openUrl":
                    OpenSafeHttpsUrl(Str("url"));
                    break;
            }
        }
        catch (Exception ex)
        {
            PostMessage(new { type = "toast", text = ex.Message });
        }
    }

    private int _scanGeneration;

    private async Task RefreshStoresAsync(bool sendToWeb = true)
    {
        var generation = ++_scanGeneration;
        var snapshotGames = _state.Games.ToList();
        var snapshotFolders = (_state.CustomFolders ?? new List<string>()).ToList();
        var snapshotSources = (_state.LinkedSources ?? new List<LinkedStoreProfile>()).ToList();

        var scanned = await Task.Run(() => StoreScanner.ScanAll(snapshotGames, snapshotFolders, snapshotSources));
        if (generation != _scanGeneration) return;
        _state.Games = scanned;
        RefreshLinkedProfileTags();
        GameAssistant.SaveState(_state);
        if (sendToWeb) SendStateToWeb();
    }

    private readonly Dictionary<string, List<string>> _steamFriends = new();

    internal static string SessionFolder(string owner, string store, string partition) =>
        Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(
            System.Text.Encoding.UTF8.GetBytes($"{owner}:{store}:{partition}")));

    internal static bool MatchesSource(LinkedStoreProfile profile, StoreAuthSyncResult sync)
    {
        if (profile.Store != sync.Store) return false;
        if (!string.IsNullOrEmpty(profile.AccountId))
            return profile.AccountId == sync.AccountId;
        if (profile.Store is not ("epic" or "xbox") || profile.Library == null || profile.Library.Count == 0)
            return true;
        if (profile.Name.Equals(sync.AccountName, StringComparison.OrdinalIgnoreCase)) return true;
        return string.IsNullOrEmpty(profile.BrowserPartition) &&
            sync.ImportedGames.Any(g => profile.Library.ContainsKey(g.StoreId) ||
                profile.Library.Values.Contains(g.Title, StringComparer.OrdinalIgnoreCase));
    }

    private void MergeSyncedStoreGames(StoreAuthSyncResult sync, LinkedStoreProfile? target, string partition)
    {
        var byId = _state.Games.ToDictionary(g => g.Id, g => g, StringComparer.OrdinalIgnoreCase);
        foreach (var imp in sync.ImportedGames)
        {
            if (byId.TryGetValue(imp.Id, out var existing))
            {
                existing.OwnedByAccount = true;
                existing.PlaySeconds = Math.Max(existing.PlaySeconds, imp.PlaySeconds);
                if (string.IsNullOrWhiteSpace(existing.Title)) existing.Title = imp.Title;
            }
            else
            {
                _state.Games.Add(imp);
                byId[imp.Id] = imp;
            }
        }

        _state.LinkedSources ??= new List<LinkedStoreProfile>();
        foreach (var p in _state.LinkedSources.Where(x => x.Store == sync.Store)) p.Active = false;

        var profile = target ?? _state.LinkedSources.FirstOrDefault(x =>
            x.Store == sync.Store
            && ((!string.IsNullOrEmpty(sync.AccountId) && x.AccountId == sync.AccountId)
                || (string.IsNullOrEmpty(x.BrowserPartition) && string.IsNullOrEmpty(x.AccountId) &&
                    x.Name.Equals(sync.AccountName, StringComparison.OrdinalIgnoreCase) && x.Library == null)));
        if (profile is null)
        {
            profile = new LinkedStoreProfile
            {
                Id = $"{sync.Store}_{Guid.NewGuid():N}",
                Store = sync.Store
            };
            _state.LinkedSources.Add(profile);
        }
        profile.BrowserPartition = partition;
        profile.Name = sync.AccountName;
        profile.AccountId = sync.AccountId;
        profile.Active = true;
        if (sync.Store == "steam") _steamFriends[profile.Id] = sync.Friends;
        UpdateLibrary(profile, sync);
        RefreshLinkedProfileTags();
    }

    internal static void UpdateLibrary(LinkedStoreProfile profile, StoreAuthSyncResult sync)
    {
        if (!sync.Complete && sync.ImportedGames.Count == 0) return;
        var titles = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        if (!sync.Complete && profile.Library != null)
        {
            var owned = sync.OwnedIds?.ToHashSet(StringComparer.OrdinalIgnoreCase);
            foreach (var (key, title) in profile.Library)
                if (owned == null || owned.Contains(key)) titles[key] = title;
        }
        var byTitle = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var (key, title) in titles) byTitle[title] = key;
        foreach (var game in sync.ImportedGames)
        {
            if (sync.Store is "epic" or "xbox" && byTitle.TryGetValue(game.Title, out var previous)
                && previous != game.StoreId)
            {
                if (game.StoreId.StartsWith("purchase-", StringComparison.Ordinal)) continue;
                titles.Remove(previous);
            }
            titles[game.StoreId] = game.Title;
            byTitle[game.Title] = game.StoreId;
        }
        profile.Library = titles;
    }

    private void RefreshLinkedProfileTags()
    {
        if (_state.LinkedSources is null) return;
        foreach (var p in _state.LinkedSources)
        {
            if (p.Library != null)
            {
                p.Tag = $"{p.Library.Count} games synced";
                continue;
            }
            var count = _state.Games.Count(g => StoreScanner.StoreKeyOf(g.Store) == p.Store && StoreScanner.Installed(g));
            p.Tag = count > 0 ? $"{count} installed locally" : "Sync to load owned games";
        }
    }

    private async Task SyncFromCloudAccountAsync()
    {
        try
        {
            var meta = await _account.FetchUserMetadataAsync();
            if (meta is not { } m || m.ValueKind != JsonValueKind.Object) return;
            bool changed = false;

            if (m.TryGetProperty("launcher_sources", out var sourcesEl) && sourcesEl.ValueKind == JsonValueKind.Array)
            {
                _state.LinkedSources ??= new List<LinkedStoreProfile>();
                foreach (var item in sourcesEl.EnumerateArray())
                {
                    if (item.ValueKind != JsonValueKind.Object) continue;
                    var store = item.TryGetProperty("store", out var st) ? (st.GetString() ?? "").Trim().ToLowerInvariant() : "";
                    var name = item.TryGetProperty("name", out var nm) ? (nm.GetString() ?? "").Trim() : "";
                    if (string.IsNullOrEmpty(store) || string.IsNullOrEmpty(name)) continue;
                    if (!_state.LinkedSources.Any(x => x.Store == store && x.Name.Equals(name, StringComparison.OrdinalIgnoreCase)))
                    {
                        _state.LinkedSources.Add(new LinkedStoreProfile
                        {
                            Id = item.TryGetProperty("id", out var idEl) && !string.IsNullOrWhiteSpace(idEl.GetString())
                                ? idEl.GetString()! : $"{store}_{Guid.NewGuid():N}"[..12],
                            Store = store,
                            Name = name,
                            Tag = item.TryGetProperty("tag", out var tg) ? (tg.GetString() ?? "Synced") : "Synced",
                            Active = !_state.LinkedSources.Any(p => p.Store == store && p.Active) &&
                                (!item.TryGetProperty("active", out var act) || act.ValueKind != JsonValueKind.False)
                        });
                        changed = true;
                    }
                }
            }

            if (m.TryGetProperty("launcher_region", out var regEl) && regEl.ValueKind == JsonValueKind.String)
            {
                var reg = (regEl.GetString() ?? "").Trim().ToLowerInvariant();
                if (reg.Length == 2 && reg.All(char.IsLetter) && !string.Equals(_state.StoreRegion, reg, StringComparison.OrdinalIgnoreCase))
                {
                    _state.StoreRegion = reg;
                    changed = true;
                }
            }

            if (changed)
            {
                GameAssistant.SaveState(_state);
                SendStateToWeb();
            }
        }
        catch { }
    }

    private async Task SyncToCloudAccountAsync()
    {
        if (!_account.IsSignedIn) return;
        try
        {
            var payload = new Dictionary<string, object?>
            {
                ["launcher_sources"] = (_state.LinkedSources ?? new List<LinkedStoreProfile>())
                    .Select(s => new { id = s.Id, store = s.Store, name = s.Name, tag = s.Tag, active = s.Active })
                    .ToList(),
                ["launcher_region"] = _state.StoreRegion ?? ""
            };
            await _account.UpdateUserMetadataAsync(payload);
        }
        catch { }
    }

    private void RestoreConsoleModeToFront(string? toastText = null)
    {
        if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
        Show();
        SetConsoleFullscreen(true);
        Topmost = true;
        Activate();
        Topmost = false;
        Focus();
        LauncherWebView.Focus();
        PostMessage(new { type = "ensureConsoleMode", toast = toastText });
    }

    private bool _friendsMaximizedWindow;

    private void SetConsoleFullscreen(bool active)
    {
        if (active)
        {
            if (WindowStyle != WindowStyle.None)
            {
                _savedWindowStyle = WindowStyle;
                _savedWindowState = WindowState;
                _savedResizeMode = ResizeMode;
            }
            if (WindowState == WindowState.Maximized && WindowStyle != WindowStyle.None)
                WindowState = WindowState.Normal;
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            WindowState = WindowState.Maximized;
        }
        else
        {
            WindowStyle = _savedWindowStyle;
            ResizeMode = _savedResizeMode;
            WindowState = _savedWindowState == WindowState.Minimized ? WindowState.Normal : _savedWindowState;
        }
    }

    private async Task CheckForUpdatesAsync(bool userInitiated)
    {
        var previousVersion = _pendingUpdate?.LatestVersion;
        var (hasUpdate, manifest) = await UpdateManager.CheckForUpdatesAsync();
        if (manifest is null)
        {
            if (userInitiated) PostMessage(new { type = "updateCheckFailed" });
            return;
        }
        if (hasUpdate)
        {
            _pendingUpdate = manifest;
            if (userInitiated || !string.Equals(previousVersion, manifest.LatestVersion, StringComparison.OrdinalIgnoreCase))
                SendStateToWeb();
            if (userInitiated)
                PostMessage(new { type = "toast", text = $"Update v{manifest.LatestVersion} is available." });
        }
        else
        {
            bool hadPending = _pendingUpdate is not null;
            _pendingUpdate = null;
            if (userInitiated || hadPending)
                SendStateToWeb();
            if (userInitiated)
                PostMessage(new { type = "toast", text = $"Donut Launcher v{UpdateManager.CurrentVersion} is up to date." });
        }
    }

    private async Task InstallPendingUpdateAsync()
    {
        if (_updatingApp) return;
        var pending = _pendingUpdate;
        if (pending is null)
        {
            PostMessage(new { type = "updateProgress", pct = 0, stage = "Check for updates again.", error = true });
            return;
        }
        _updatingApp = true;
        try
        {
            PostMessage(new { type = "updateProgress", pct = 10, stage = $"Downloading Donut Launcher v{pending.LatestVersion}…" });
            var ok = await UpdateManager.DownloadAndInstallUpdateAsync(
                pending,
                (pct, _, _) => PostMessage(new { type = "updateProgress", pct, stage = $"Downloading Donut Launcher v{pending.LatestVersion}… {pct}%" }),
                status => PostMessage(new { type = "updateProgress", pct = 95, stage = status }));
            if (!ok)
            {
                PostMessage(new { type = "updateProgress", pct = 0, stage = "Could not verify the update package. Try again shortly.", error = true });
            }
            else
            {
                PostMessage(new { type = "updateProgress", pct = 100, stage = "Installing update..." });
            }
        }
        catch (Exception ex)
        {
            PostMessage(new { type = "updateProgress", pct = 0, stage = ex.Message, error = true });
        }
        finally
        {
            _updatingApp = false;
        }
    }

    private async Task ResolveShopStoresInBackgroundAsync(List<(string PrimaryStore, string Title)> pairs, string country)
    {
        if (pairs.Count == 0) return;
        _storeAvailRequest?.Cancel();
        using var cts = new System.Threading.CancellationTokenSource();
        _storeAvailRequest = cts;
        try
        {
            var resolved = await StoreAvailability.ResolveBatchAsync(pairs, country, cts.Token);
            if (!cts.IsCancellationRequested && resolved.Count > 0)
            {
                PostMessage(new { type = "shopStoresResolved", storesByTitle = resolved });
            }
        }
        catch { }
        finally
        {
            if (_storeAvailRequest == cts) _storeAvailRequest = null;
        }
    }

    private async Task PushDonutFriendsBundleAsync()
    {
        var ownerId = _account.UserId;
        var bundle = await DonutFriendsService.LoadBundleAsync(_account);
        PostMessage(new
        {
            type = "donutFriendsState", ownerId,
            ok = bundle.Ok,
            schemaReady = bundle.SchemaReady,
            error = bundle.Error,
            friends = bundle.Friends,
            incoming = bundle.Incoming,
            outgoing = bundle.Outgoing
        });
    }

    private async Task PushDonutChatMessagesAsync(string friendUserId)
    {
        if (string.IsNullOrEmpty(friendUserId)) return;
        var ownerId = _account.UserId;
        var (ok, error, messages) = await DonutFriendsService.LoadMessagesAsync(_account, friendUserId);
        PostMessage(new { type = "donutChatMessages", ownerId, friendId = friendUserId, ok, error, messages });
    }
}

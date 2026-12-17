#nullable enable
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Interop;
using DonutLauncher.Services;
using Microsoft.Web.WebView2.Core;

namespace DonutLauncher;

public sealed class StoreAuthSyncResult
{
    public string Store { get; init; } = "";
    public string AccountName { get; init; } = "";
    public string AccountId { get; init; } = "";
    public List<GameEntry> ImportedGames { get; init; } = new();
}

public partial class StoreAuthWindow : Window
{
    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

    private readonly string _store;
    private readonly string _label;
    private bool _extracting;
    private bool _completed;

    public StoreAuthSyncResult? Result { get; private set; }

    public StoreAuthWindow(string store, string label)
    {
        _store = store.Trim().ToLowerInvariant();
        _label = label;
        InitializeComponent();

        Title = $"Sign in to {_label}";
        HeaderTitle.Text = $"Connect {_label} Account";
        StatusText.Text = _store switch
        {
            "steam" => "Sign in on Steam (password, Steam Guard, or QR code). Your Steam library imports right after login.",
            "gog" => "Sign in on GOG to import all owned GOG games.",
            "epic" => "Sign in on Epic Games to connect your Epic account.",
            "xbox" => "Sign in on Xbox to connect your Xbox Gamertag & games.",
            _ => "Sign in below — your library syncs automatically once signed in."
        };

        SourceInitialized += (_, _) =>
        {
            try
            {
                var hwnd = new WindowInteropHelper(this).Handle;
                int dark = 1;
                _ = DwmSetWindowAttribute(hwnd, 20, ref dark, sizeof(int));
            }
            catch { }
        };

        Loaded += async (_, _) => await InitAsync();
    }

    private string InitialUrl => _store switch
    {
        "steam" => "https://steamcommunity.com/login/home/?goto=my%2Fgames%3Ftab%3Dall",
        "gog" => "https://auth.gog.com/auth?client_id=46899977096215655&redirect_uri=https%3A%2F%2Fembed.gog.com%2Fon_login_success%3Forigin%3Dclient&response_type=code&layout=client2",
        "epic" => "https://www.epicgames.com/id/login?lang=en-US&redirectUrl=https%3A%2F%2Fwww.epicgames.com%2Faccount%2Fpersonal",
        "xbox" => "https://www.xbox.com/en-US/play",
        _ => "https://steamcommunity.com/login/home/?goto=my%2Fgames%3Ftab%3Dall"
    };

    private async Task InitAsync()
    {
        try
        {
            var dataDir = Path.Combine(GameAssistant.DataDirectory, "StoreWebView2");
            Directory.CreateDirectory(dataDir);
            var env = await CoreWebView2Environment.CreateAsync(null, dataDir);
            await AuthWebView.EnsureCoreWebView2Async(env);

            var core = AuthWebView.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = true;

            core.NavigationStarting += (_, args) =>
            {
                if (!args.Uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
                    && !args.Uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                    && !args.Uri.StartsWith("about:", StringComparison.OrdinalIgnoreCase))
                {
                    args.Cancel = true;
                }
            };

            core.NavigationCompleted += async (_, args) =>
            {
                if (!args.IsSuccess || _completed || _extracting) return;
                await TryAutoExtractAsync(core.Source ?? "");
            };

            core.Navigate(InitialUrl);
        }
        catch (Exception ex)
        {
            StatusText.Text = $"Could not initialize sign-in browser: {ex.Message}";
        }
    }

    private async Task TryAutoExtractAsync(string currentUrl)
    {
        if (string.IsNullOrWhiteSpace(currentUrl) || _extracting || _completed) return;

        bool readyToExtract = _store switch
        {
            "steam" => currentUrl.Contains("steamcommunity.com/", StringComparison.OrdinalIgnoreCase)
                       && !currentUrl.Contains("/login", StringComparison.OrdinalIgnoreCase)
                       && (currentUrl.Contains("/games", StringComparison.OrdinalIgnoreCase)
                           || currentUrl.Contains("/id/", StringComparison.OrdinalIgnoreCase)
                           || currentUrl.Contains("/profiles/", StringComparison.OrdinalIgnoreCase)),
            "gog" => currentUrl.Contains("embed.gog.com/", StringComparison.OrdinalIgnoreCase)
                     && !currentUrl.Contains("auth.gog.com/", StringComparison.OrdinalIgnoreCase),
            "epic" => currentUrl.Contains("epicgames.com/account", StringComparison.OrdinalIgnoreCase),
            "xbox" => currentUrl.Contains("xbox.com/", StringComparison.OrdinalIgnoreCase)
                      && !currentUrl.Contains("login.live.com", StringComparison.OrdinalIgnoreCase),
            _ => false
        };

        if (!readyToExtract) return;

        if (_store == "steam" && !currentUrl.Contains("/games", StringComparison.OrdinalIgnoreCase))
        {
            AuthWebView.CoreWebView2?.Navigate("https://steamcommunity.com/my/games/?tab=all");
            return;
        }

        await ExtractLibraryAsync(manual: false);
    }

    private async void OnSyncNowClick(object sender, RoutedEventArgs e)
    {
        await ExtractLibraryAsync(manual: true);
    }

    private void OnCancelClick(object sender, RoutedEventArgs e)
    {
        DialogResult = false;
        Close();
    }

    private async Task ExtractLibraryAsync(bool manual)
    {
        if (_extracting || _completed || AuthWebView.CoreWebView2 is null) return;
        _extracting = true;
        SyncNowButton.IsEnabled = false;
        StatusText.Text = $"Reading your {_label} account and owned games…";

        try
        {
            // Let client-side React/DOM settle briefly.
            await Task.Delay(700);
            var json = _store switch
            {
                "steam" => await ExtractSteamAsync(AuthWebView.CoreWebView2),
                "gog" => await ExtractGogAsync(AuthWebView.CoreWebView2),
                "epic" => await ExtractEpicAsync(AuthWebView.CoreWebView2),
                "xbox" => await ExtractXboxAsync(AuthWebView.CoreWebView2),
                _ => null
            };

            if (string.IsNullOrWhiteSpace(json))
            {
                if (manual) StatusText.Text = $"Sign in to {_label} first, then click Import Owned Games.";
                return;
            }

            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            bool signedIn = root.TryGetProperty("signedIn", out var si) && si.ValueKind == JsonValueKind.True;
            if (!signedIn)
            {
                if (manual) StatusText.Text = $"Not signed in yet — finish signing in below, then click Import Owned Games.";
                return;
            }

            var accountName = root.TryGetProperty("name", out var nm) ? (nm.GetString() ?? "").Trim() : "";
            var accountId = root.TryGetProperty("accountId", out var idEl) ? (idEl.GetString() ?? "").Trim() : "";
            var games = new List<GameEntry>();

            if (root.TryGetProperty("games", out var gamesEl) && gamesEl.ValueKind == JsonValueKind.Array)
            {
                var storeEnum = _store switch
                {
                    "steam" => GameStore.Steam,
                    "gog" => GameStore.GOG,
                    "epic" => GameStore.Epic,
                    "xbox" => GameStore.Xbox,
                    _ => GameStore.Steam
                };

                foreach (var item in gamesEl.EnumerateArray())
                {
                    var gid = item.TryGetProperty("id", out var gp) ? gp.ToString().Trim() : "";
                    var title = item.TryGetProperty("title", out var tp) ? (tp.GetString() ?? "").Trim() : "";
                    if (string.IsNullOrEmpty(gid) || string.IsNullOrEmpty(title)) continue;
                    if (title.Contains("Steamworks Common Redistributables", StringComparison.OrdinalIgnoreCase)) continue;
                    double mins = item.TryGetProperty("playMinutes", out var pm) && pm.TryGetDouble(out var m) ? m : 0;
                    var cleanId = Regex.Replace(gid.ToLowerInvariant(), @"[^a-z0-9_-]+", "-").Trim('-');
                    if (string.IsNullOrEmpty(cleanId)) cleanId = "item";

                    games.Add(new GameEntry
                    {
                        Id = $"{_store}:{cleanId}",
                        Store = storeEnum,
                        StoreId = gid,
                        Title = title,
                        PlaySeconds = mins * 60.0,
                        OwnedByAccount = true
                    });
                }
            }

            if (string.IsNullOrEmpty(accountName)) accountName = $"{_label} Account";
            Result = new StoreAuthSyncResult
            {
                Store = _store,
                AccountName = accountName,
                AccountId = accountId,
                ImportedGames = games
            };
            _completed = true;
            DialogResult = true;
            Close();
        }
        catch (Exception ex)
        {
            if (manual) StatusText.Text = $"Could not read {_label} library yet: {ex.Message}";
        }
        finally
        {
            _extracting = false;
            if (!_completed) SyncNowButton.IsEnabled = true;
        }
    }

    private static async Task<string?> ExtractSteamAsync(CoreWebView2 webView)
    {
        const string script = """
            (async () => {
              const res = { signedIn: false, name: '', accountId: '', games: [] };
              const cfgEl = document.getElementById('gameslist_config');
              const personaEl = document.querySelector('#account_pulldown, .persona_name, .profile_small_header_name a');
              const rawName = (personaEl && personaEl.textContent || (typeof g_strPersonaName === 'string' ? g_strPersonaName : '') || '').trim();
              if (rawName) res.name = rawName;
              if (typeof g_steamID === 'string' && g_steamID) res.accountId = g_steamID;

              const addList = (arr) => {
                if (!Array.isArray(arr)) return;
                for (const g of arr) {
                  const id = g.appid ?? g.appID ?? g.id;
                  const title = g.name || '';
                  if (!id || !title) continue;
                  res.games.push({ id: String(id), title: String(title), playMinutes: Number(g.playtime_forever || 0) });
                }
              };

              if (cfgEl) {
                const raw = cfgEl.getAttribute('data-profile-gameslist');
                if (raw) {
                  try {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed.rgGames)) addList(parsed.rgGames);
                    if (!res.name && parsed.strProfileName) res.name = String(parsed.strProfileName);
                  } catch {}
                }
              }

              if (!res.games.length && Array.isArray(window.rgGames)) {
                addList(window.rgGames);
              }

              if (!res.games.length) {
                try {
                  const m = document.body.innerHTML.match(/var\s+rgGames\s*=\s*(\[[\s\S]*?\]);/);
                  if (m) addList(JSON.parse(m[1]));
                } catch {}
              }

              const loggedLink = document.querySelector('#account_pulldown, a[href*="/my/profile"], .global_header_toggle');
              if (res.games.length || res.accountId || (loggedLink && res.name)) {
                res.signedIn = true;
              }
              return JSON.stringify(res);
            })();
            """;
        var raw = await webView.ExecuteScriptAsync(script);
        return UnwrapScriptJson(raw);
    }

    private static async Task<string?> ExtractGogAsync(CoreWebView2 webView)
    {
        const string script = """
            (async () => {
              const res = { signedIn: false, name: '', accountId: '', games: [] };
              try {
                const userResp = await fetch('https://embed.gog.com/userData.json', { credentials: 'include' });
                if (userResp.ok) {
                  const u = await userResp.json();
                  if (u && (u.isLoggedIn || u.username || u.userId)) {
                    res.signedIn = true;
                    res.name = u.username || u.email || 'GOG User';
                    res.accountId = String(u.userId || '');
                  }
                }
              } catch {}
              if (!res.signedIn) return JSON.stringify(res);
              try {
                let page = 1, totalPages = 1;
                while (page <= totalPages && page <= 20) {
                  const r = await fetch(`https://embed.gog.com/account/getFilteredProducts?mediaType=1&page=${page}`, { credentials: 'include' });
                  if (!r.ok) break;
                  const data = await r.json();
                  totalPages = Number(data.totalPages || 1);
                  if (Array.isArray(data.products)) {
                    for (const p of data.products) {
                      if (p.id && p.title) res.games.push({ id: String(p.id), title: String(p.title), playMinutes: 0 });
                    }
                  }
                  page++;
                }
              } catch {}
              return JSON.stringify(res);
            })();
            """;
        var raw = await webView.ExecuteScriptAsync(script);
        return UnwrapScriptJson(raw);
    }

    private static async Task<string?> ExtractEpicAsync(CoreWebView2 webView)
    {
        const string script = """
            (async () => {
              const res = { signedIn: false, name: '', accountId: '', games: [] };
              if (!location.href.includes('/id/login')) {
                const nameEl = document.querySelector('[data-testid="user-name"], #user-display-name, input[name="displayName"], .account-display-name');
                const val = (nameEl && (nameEl.value || nameEl.textContent) || '').trim();
                const isAcct = location.href.includes('epicgames.com/account') || !!val;
                if (isAcct) {
                  res.signedIn = true;
                  res.name = val || 'Epic Games Account';
                }
              }
              return JSON.stringify(res);
            })();
            """;
        var raw = await webView.ExecuteScriptAsync(script);
        return UnwrapScriptJson(raw);
    }

    private static async Task<string?> ExtractXboxAsync(CoreWebView2 webView)
    {
        const string script = """
            (async () => {
              const res = { signedIn: false, name: '', accountId: '', games: [] };
              if (!location.href.includes('login.live.com')) {
                const tagEl = document.querySelector('[data-testid="gamertag"], #mectrl_currentAccount_primary, .gamertag');
                const val = (tagEl && tagEl.textContent || '').trim();
                if (val && !val.toLowerCase().includes('sign in')) {
                  res.signedIn = true;
                  res.name = val;
                }
              }
              return JSON.stringify(res);
            })();
            """;
        var raw = await webView.ExecuteScriptAsync(script);
        return UnwrapScriptJson(raw);
    }

    private static string? UnwrapScriptJson(string rawResult)
    {
        if (string.IsNullOrWhiteSpace(rawResult) || rawResult == "null") return null;
        return JsonSerializer.Deserialize<string>(rawResult);
    }
}

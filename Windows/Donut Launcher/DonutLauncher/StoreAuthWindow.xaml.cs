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
    public List<string>? OwnedIds { get; init; }
    public bool Complete { get; init; }
    public List<string> Friends { get; init; } = new();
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

        if (_store is "epic" or "xbox") SyncNowButton.Content = "Connect account";
        Title = $"Sign in to {_label}";
        HeaderTitle.Text = $"Connect {_label} Account";
        StatusText.Text = _store switch
        {
            "steam" => "Sign in to sync Steam licenses and friend names. Friend names stay in this session.",
            "gog" => "Sign in on GOG to import all owned GOG games.",
            "epic" => "Connect your Epic profile. Only local game installs are scanned.",
            "xbox" => "Connect your Xbox profile. Only local game installs are scanned.",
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

        ContentRendered += async (_, _) => await InitAsync();
        Closed += (_, _) => { _completed = true; AuthWebView.Dispose(); };
    }

    private async void Retry(object sender, RoutedEventArgs e)
    {
        if (_completed || _initializing) return;
        if (_extracting) { StatusText.Text = "Sync in progress. Please wait."; return; }
        if (AuthWebView.CoreWebView2 is { } core) core.Navigate(InitialUrl);
        else await InitAsync();
    }

    private string InitialUrl => _store switch
    {
        "steam" => "https://steamcommunity.com/my/games/?tab=all&l=english",
        "gog" => "https://auth.gog.com/auth?client_id=46899977096215655&redirect_uri=https%3A%2F%2Fembed.gog.com%2Fon_login_success%3Forigin%3Dclient&response_type=code&layout=client2",
        "epic" => "https://www.epicgames.com/id/login?lang=en-US&redirectUrl=https%3A%2F%2Fwww.epicgames.com%2Faccount%2Fpersonal",
        "xbox" => "https://www.xbox.com/en-US/play",
        _ => "https://steamcommunity.com/login/home/?goto=my%2Fgames%3Ftab%3Dall"
    };

    private bool _initializing;
    private async Task InitAsync()
    {
        if (_initializing || _completed) return;
        _initializing = true;
        StatusText.Text = $"Opening {_label}...";
        SyncNowButton.IsEnabled = false;
        try
        {
            var dataDir = Path.Combine(GameAssistant.DataDirectory, "StoreWebView2");
            Directory.CreateDirectory(dataDir);
            var env = await CoreWebView2Environment.CreateAsync(null, dataDir);
            await AuthWebView.EnsureCoreWebView2Async(env);

            var core = AuthWebView.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = true;

            core.ProcessFailed += (_, _) => StatusText.Text = "The store browser stopped responding. Close and reopen this window.";
            core.NavigationStarting += (_, args) =>
            {
                if (!_extracting) StatusText.Text = $"Loading {_label}...";
                if (!args.Uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
                    && !args.Uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase)
                    && !args.Uri.StartsWith("about:", StringComparison.OrdinalIgnoreCase))
                {
                    args.Cancel = true;
                }
            };

            core.NavigationCompleted += async (_, args) =>
            {
                if (_completed || _extracting) return;
                if (!args.IsSuccess)
                {
                    if (args.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                        StatusText.Text = $"Could not load {_label} ({args.WebErrorStatus}). Select Retry.";
                    return;
                }
                SyncNowButton.IsEnabled = true;
                StatusText.Text = _store switch
                {
                    "steam" => "Sign in to sync Steam licenses and friend names.",
                    "gog" => "Sign in to sync your GOG library.",
                    _ => "Connect your profile. Game detection uses local installs only."
                };
                try { await TryAutoExtractAsync(core.Source ?? ""); }
                catch (Exception ex) { if (!_completed) StatusText.Text = $"Select Retry. {ex.Message}"; }
            };

            core.Navigate(InitialUrl);
        }
        catch (Exception ex)
        {
            if (!_completed) StatusText.Text = $"Could not initialize sign-in browser: {ex.Message}";
        }
        finally { _initializing = false; }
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

        if (_store == "steam" && (!currentUrl.Contains("/games", StringComparison.OrdinalIgnoreCase)
            || !currentUrl.Contains("tab=all", StringComparison.OrdinalIgnoreCase)))
        {
            AuthWebView.CoreWebView2?.Navigate(InitialUrl);
            return;
        }

        await ExtractLibraryAsync(manual: false);
    }

    private async void OnSyncNowClick(object sender, RoutedEventArgs e)
    {
        if (_store == "steam" && AuthWebView.CoreWebView2 is { } view &&
            (!view.Source.Contains("/games") || !view.Source.Contains("tab=all")))
        {
            view.Navigate(InitialUrl);
            return;
        }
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
            var core = AuthWebView.CoreWebView2;
            if (!Uri.TryCreate(core.Source, UriKind.Absolute, out var page) || page.Scheme != "https" ||
                !(_store switch
                {
                    "steam" => page.Host == "steamcommunity.com" && page.AbsolutePath.Contains("/games"),
                    "gog" => page.Host == "embed.gog.com",
                    "epic" => page.Host == "www.epicgames.com" && page.AbsolutePath.StartsWith("/account"),
                    "xbox" => page.Host is "www.xbox.com" or "play.xbox.com",
                    _ => false
                }))
            {
                StatusText.Text = "Finish signing in on the store's account page.";
                return;
            }
            var json = _store switch
            {
                "steam" => await ExtractSteamAsync(AuthWebView.CoreWebView2),
                "gog" => await ExtractGogAsync(AuthWebView.CoreWebView2),
                "epic" => await ExtractEpicAsync(AuthWebView.CoreWebView2),
                "xbox" => await ExtractXboxAsync(AuthWebView.CoreWebView2),
                _ => null
            };

            if (!IsVisible) return;
            if (string.IsNullOrWhiteSpace(json) || json == "null")
            {
                StatusText.Text = _store == "steam" ? "Steam did not return the game list. Select Retry." : $"Finish signing in to {_label}, then try again.";
                return;
            }

            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;
            if (root.TryGetProperty("error", out var error))
            {
                StatusText.Text = error.GetString();
                return;
            }
            bool signedIn = root.TryGetProperty("signedIn", out var si) && si.ValueKind == JsonValueKind.True;
            if (!signedIn)
            {
                StatusText.Text = $"Finish signing in to {_label}, then try again.";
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
                OwnedIds = root.TryGetProperty("ownedIds", out var ids) ? JsonSerializer.Deserialize<List<string>>(ids.GetRawText()) : null,
                Complete = root.TryGetProperty("complete", out var ok) && ok.ValueKind == JsonValueKind.True,
                Friends = root.TryGetProperty("friends", out var friends)
                    ? JsonSerializer.Deserialize<List<string>>(friends.GetRawText()) ?? new() : new(),
                ImportedGames = games
            };
            _completed = true;
            DialogResult = true;
            Close();
        }
        catch (Exception ex)
        {
            if (!_completed) StatusText.Text = $"Could not read {_label} library yet: {ex.Message}";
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
              const cleanPath=url=>new URL(url,location.href).pathname.replace(/\/+$/,'');
              const profilePath=cleanPath(location.href).replace(/\/games$/,'');
              const own=await fetch('/my/games/?tab=all&l=english',{cache:'no-store',signal:AbortSignal.timeout(12000)});
              if(!own.ok || new URL(own.url).origin!==location.origin ||
                 cleanPath(own.url)!==cleanPath(location.href) || !/^\/(profiles|id)\/[^/]+$/.test(profilePath))
                return JSON.stringify({error:'Open your own Steam All Games page and retry.'});

              // The current Community UI renders the list without the old global Steam ID.
              const rows=new Map();
              let expected=null;
              const start=window.scrollY;
              for(let attempt=0;attempt<65;attempt++){
                const count=document.body.innerText.match(/All Games\s*\(([\d,. ]+)\)/i);
                if(count)expected=Number(count[1].replace(/\D/g,''));
                for(const img of document.querySelectorAll('a[href*="/app/"] img[src*="/apps/"]')){
                  const link=img.closest('a');
                  const id=new URL(link.href).pathname.match(/\/app\/(\d+)(?:\/|$)/)?.[1];
                  if(!id || !img.src.includes('/apps/'+id+'/'))continue;
                  const label=link.nextElementSibling;
                  const title=((label?.tagName==='SPAN' && label.textContent) || img.alt || '').trim();
                  if(title)rows.set(id,{id,title});
                }
                if(expected!==null && rows.size===expected)break;
                if(attempt>12 && expected===null)break;
                if(expected>rows.size)window.scrollBy(0,Math.max(280,innerHeight*.7));
                await new Promise(resolve=>setTimeout(resolve,250));
              }
              window.scrollTo(0,start);
              if(expected!==null){
                if(rows.size!==expected)
                  return JSON.stringify({error:'Steam loaded '+rows.size+' of '+expected+' games. Wait for the full list, then retry.'});
                const profileLink=[...document.links].find(a=>a.origin===location.origin &&
                  cleanPath(a.href)===profilePath && a.innerText.trim());
                res.name=profileLink?.innerText.trim() || 'Steam';
                res.accountId=profilePath.startsWith('/profiles/') ? profilePath.split('/')[2] : profilePath;
                res.signedIn=true;
                res.complete=true;
                res.games=[...rows.values()];
                res.ownedIds=[...rows.keys()];
              }
              if(!res.complete){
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

              }
              const loggedLink = document.querySelector('#account_pulldown, a[href*="/my/profile"], .global_header_toggle');
              if (res.complete || (/^\d{17}$/.test(res.accountId) && loggedLink)) {
                try {
                  const response=await fetch('/my/friends/',{cache:'no-store',signal:AbortSignal.timeout(8000)});
                  if(response.ok){
                    const doc=new DOMParser().parseFromString(await response.text(),'text/html');
                    res.friends=[...doc.querySelectorAll('.friend_block_v2 .friend_block_content')].map(node=>
                      Array.from(node.childNodes).filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim().slice(0,100)).filter(Boolean);
                  }
                } catch {}
                res.signedIn = true;
              }
              return JSON.stringify(res);
            })();
            """;
        var community = await ReadResultAsync(webView, script);
        if (string.IsNullOrEmpty(community)) return null;
        using var doc = JsonDocument.Parse(community);
        var profile = doc.RootElement;
        if (profile.TryGetProperty("error", out _) || profile.TryGetProperty("complete", out _) ||
            !profile.GetProperty("signedIn").GetBoolean()) return community;

        // Community play history may contain refunded titles. Verify ownership on the store origin.
        var loaded = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
        void Done(object? sender, CoreWebView2NavigationCompletedEventArgs e) => loaded.TrySetResult(e.IsSuccess);
        webView.NavigationCompleted += Done;
        try
        {
            webView.Navigate("https://store.steampowered.com/account/");
            if (!await loaded.Task.WaitAsync(TimeSpan.FromSeconds(25)) ||
                new Uri(webView.Source).GetLeftPart(UriPartial.Authority) != "https://store.steampowered.com")
                throw new InvalidOperationException("Steam Store sign-in required.");
        }
        finally { webView.NavigationCompleted -= Done; }

        const string verify = """
            (async () => {
              const profile = PROFILE_JSON;
              const existing = new Map(profile.games.map(g=>[g.id,g]));
              profile.games=[];
              const account=String(BigInt(profile.accountId)-76561197960265728n);
              const user=JSON.parse(window.document?.getElementById('application_config')?.getAttribute('data-userinfo')||'{}');
              if (String(window.g_AccountID)!==account && String(window.g_steamID)!==profile.accountId &&
                  String(user.accountid)!==account && String(user.steamid)!==profile.accountId)
                return JSON.stringify(profile);
              const response=await fetch('/dynamicstore/userdata/',{cache:'no-store'});
              if(!response.ok) return JSON.stringify(profile);
              const data=await response.json();
              if(!Array.isArray(data.rgOwnedApps)||!data.rgOwnedApps.every(Number.isSafeInteger))
                return JSON.stringify(profile);
              const missing=[];
              for(const id of new Set(data.rgOwnedApps.map(String))) {
                if(existing.has(id)) profile.games.push(existing.get(id));
                else if(id!=='228980') missing.push(id);
              }
              // Look up missing free licenses without treating DLC as games.
              const deadline=Date.now()+24000;
              let incomplete=false;
              async function resolve(){
                while(missing.length && Date.now()<deadline){
                  const id=missing.shift();
                  try {
                    const r=await fetch('/api/appdetails?filters=basic&appids='+id,{signal:AbortSignal.timeout(5000)});
                    if(r.status===429){incomplete=true;break;}
                    const item=(await r.json())[id]?.data;
                    if(!item){incomplete=true;continue;}
                    if(item.type==='game'&&item.name)profile.games.push({id,title:item.name});
                  } catch {incomplete=true;}
                }
              }
              await Promise.all([resolve(),resolve()]);
              profile.complete=!incomplete&&!missing.length;
              profile.ownedIds=data.rgOwnedApps.map(String);
              return JSON.stringify(profile);
            })();
            """;
        return await ReadResultAsync(webView, verify.Replace("PROFILE_JSON", JsonSerializer.Serialize(profile)));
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
                while (page <= totalPages) {
                  const r = await fetch(`https://embed.gog.com/account/getFilteredProducts?mediaType=1&page=${page}`, { credentials: 'include' });
                  if (!r.ok) break;
                  const data = await r.json();
                  if(data.totalPages==null || !Number.isInteger(Number(data.totalPages)) || Number(data.totalPages)<0 ||
                     !Array.isArray(data.products) || data.products.some(p=>!p.id || !p.title)) break;
                  totalPages = Number(data.totalPages);
                  if (Array.isArray(data.products)) {
                    for (const p of data.products) {
                      if (p.id && p.title) res.games.push({ id: String(p.id), title: String(p.title), playMinutes: 0 });
                    }
                  }
                  page++;
                  if (page > totalPages) res.complete = true;
                }
              } catch {}
              return JSON.stringify(res);
            })();
            """;
        return await ReadResultAsync(webView, script);
    }

    private static async Task<string?> ExtractEpicAsync(CoreWebView2 webView)
    {
        const string script = """
            (async () => {
              const res = { signedIn: false, name: '', accountId: '', games: [] };
              if (!location.href.includes('/id/login')) {
                const nameEl = document.querySelector('[data-testid="user-name"], #user-display-name, input[name="displayName"], .account-display-name');
                const val = (nameEl && (nameEl.value || nameEl.textContent) || '').trim();
                if (val && !/^sign in$/i.test(val)) {
                  res.signedIn = true;
                  res.name = val;
                }
              }
              return JSON.stringify(res);
            })();
            """;
        return await ReadResultAsync(webView, script);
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
        return await ReadResultAsync(webView, script);
    }

    // WebView2 serializes the immediate result, not a JavaScript Promise.
    private static async Task<string?> ReadResultAsync(CoreWebView2 view, string script)
    {
        var key = "__donut" + Guid.NewGuid().ToString("N");
        var page = view.Source;
        await view.ExecuteScriptAsync($"window.{key}=null;Promise.resolve({script.Trim().TrimEnd(';')}).then(x=>window.{key}=x,()=>window.{key}='');void 0");
        for (var i = 0; i < 300 && view.Source == page; i++)
        {
            await Task.Delay(150);
            var value = await view.ExecuteScriptAsync($"window.{key}");
            if (value == "null") continue;
            await view.ExecuteScriptAsync($"delete window.{key}");
            return UnwrapScriptJson(value);
        }
        throw new TimeoutException("Sync timed out. Retry when the store has loaded.");
    }

    private static string? UnwrapScriptJson(string rawResult)
    {
        if (string.IsNullOrWhiteSpace(rawResult) || rawResult == "null") return null;
        return JsonSerializer.Deserialize<string>(rawResult);
    }
}

#nullable enable
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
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
    private bool _navigationPending;

    public StoreAuthSyncResult? Result { get; private set; }

    private readonly string _partition;
    private readonly LinkedStoreProfile? _target;
    public StoreAuthWindow(string store, string label, string partition, LinkedStoreProfile? target)
    {
        _store = store.Trim().ToLowerInvariant();
        _label = label;
        _partition = partition;
        _target = target;
        InitializeComponent();

        Title = $"Sign in to {_label}";
        HeaderTitle.Text = $"Connect {_label} Account";
        StatusText.Text = $"Sign in to {_label}. Sync starts automatically.";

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
        "epic" => "https://accounts.epicgames.com/account/transactions",
        "xbox" => "https://account.microsoft.com/billing/orders?lang=en-US",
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
            var dataDir = Path.Combine(GameAssistant.DataDirectory, "StoreSessions", _partition);
            Directory.CreateDirectory(dataDir);
            var env = await CoreWebView2Environment.CreateAsync(null, dataDir);
            await AuthWebView.EnsureCoreWebView2Async(env);

            var core = AuthWebView.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;

            core.ProcessFailed += (_, _) => StatusText.Text = "The store browser stopped responding. Close and reopen this window.";
            core.NavigationStarting += (_, args) =>
            {
                if (!_extracting) StatusText.Text = $"Loading {_label}...";
                if (!Uri.TryCreate(args.Uri, UriKind.Absolute, out var destination) || destination.Scheme != "https")
                {
                    args.Cancel = true;
                }
            };

            core.NavigationCompleted += async (_, args) =>
            {
                if (_completed) return;
                if (_extracting)
                {
                    _navigationPending = args.IsSuccess;
                    return;
                }
                if (!args.IsSuccess)
                {
                    if (args.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                        StatusText.Text = $"Could not load {_label} ({args.WebErrorStatus}). Select Retry.";
                    return;
                }
                SyncNowButton.IsEnabled = true;
                StatusText.Text = $"Sign in to {_label}. Your games will sync automatically.";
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

        if (!Uri.TryCreate(currentUrl, UriKind.Absolute, out var uri) || uri.Scheme != "https") return;
        bool readyToExtract = _store switch
        {
            "steam" => uri.Host == "steamcommunity.com" && (uri.AbsolutePath.Contains("/games") ||
                uri.AbsolutePath.StartsWith("/id/") || uri.AbsolutePath.StartsWith("/profiles/")),
            "gog" => uri.Host == "embed.gog.com",
            "epic" => (uri.Host is "accounts.epicgames.com" or "www.epicgames.com") && uri.AbsolutePath.StartsWith("/account"),
            "xbox" => uri.Host == "account.microsoft.com" && uri.AbsolutePath.StartsWith("/billing/orders"),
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
        _navigationPending = false;
        _extracting = true;
        XboxButton.IsEnabled = ListButton.IsEnabled = SyncNowButton.IsEnabled = false;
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
                    "epic" => (page.Host is "www.epicgames.com" or "accounts.epicgames.com") && page.AbsolutePath.StartsWith("/account"),
                    "xbox" => page.Host == "account.microsoft.com" && page.AbsolutePath.StartsWith("/billing/orders"),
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
            if (_store is "epic" or "xbox")
            {
                var purchases = new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
                foreach (var item in root.GetProperty("games").EnumerateArray())
                {
                    var title = item.GetProperty("title").GetString()?.Trim();
                    if (string.IsNullOrEmpty(title) || title.Any(char.IsControl)) continue;
                    purchases[title] = item.TryGetProperty("id", out var product) ? product.ToString() : "";
                }
                var result = PurchaseSync(_store, accountName, purchases, _target);
                if (result == null)
                {
                    StatusText.Text = "No matching purchases found. Check the signed-in account and retry.";
                    return;
                }
                Result = result;
                _completed = true;
                DialogResult = true;
                return;
            }
            if (_store == "steam" && !root.TryGetProperty("ownedIds", out _))
            {
                StatusText.Text = "Could not verify Steam ownership. Sign in to the Steam Store and retry. Your saved library is unchanged.";
                return;
            }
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

            if (_store == "gog" && games.Count == 0 &&
                (!root.TryGetProperty("complete", out var loaded) || loaded.ValueKind != JsonValueKind.True))
            {
                StatusText.Text = "GOG did not return the library. Retry to keep syncing.";
                return;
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
            if (!_completed)
            {
                XboxButton.IsEnabled = ListButton.IsEnabled = SyncNowButton.IsEnabled = true;
                if (_navigationPending && AuthWebView.CoreWebView2 is { } current)
                {
                    _navigationPending = false;
                    _ = Dispatcher.InvokeAsync(async () =>
                    {
                        if (!_completed) await TryAutoExtractAsync(current.Source);
                    });
                }
                else if (_store is "epic" or "xbox")
                {
                    ListButton.Visibility = Visibility.Visible;
                    if (_store == "epic") EpicFileButton.Visibility = Visibility.Visible;
                    else XboxButton.Visibility = Visibility.Visible;
                }
            }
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
              let lastSize=0, idle=0;
              for(let attempt=0;attempt<480;attempt++){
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
                idle = rows.size===lastSize ? idle+1 : 0;
                lastSize=rows.size;
                if((expected===null && attempt>20) || (idle>32 && window.scrollY+innerHeight>=document.documentElement.scrollHeight-2))break;
                if(expected>rows.size)window.scrollBy(0,Math.max(280,innerHeight*.8));
                await new Promise(resolve=>setTimeout(resolve,180));
              }
              window.scrollTo(0,start);
              if(expected!==null && rows.size===expected){
                const profileLink=[...document.links].find(a=>a.origin===location.origin &&
                  cleanPath(a.href)===profilePath && a.innerText.trim());
                res.name=document.querySelector('.actual_persona_name,.profile_small_header_name a')?.textContent.trim() ||
                  [profileLink?.innerText.trim()].find(t=>t && !/^view (my )?profile$/i.test(t)) || 'Steam';
                res.accountId=profilePath.startsWith('/profiles/') ? profilePath.split('/')[2] : profilePath;
                res.signedIn=true;
                res.complete=true;
                res.games=[...rows.values()];
                res.ownedIds=[...rows.keys()];
              }
              if(!res.complete){
              res.games=[...rows.values()];
              if (profilePath.startsWith('/profiles/')) res.accountId=profilePath.split('/')[2];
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
              const deadline=Date.now()+90000;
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
                    res.name = u.username || 'GOG User';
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

    private readonly Dictionary<string,string> _productIds = new(StringComparer.OrdinalIgnoreCase);

    internal static Dictionary<string,string> EpicExport(string json)
    {
        using var document = JsonDocument.Parse(json);
        var result = new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
        if (document.RootElement.ValueKind != JsonValueKind.Array) return result;
        // Legendary's list-games --json contains base games at the top level and nested DLC.
        foreach (var row in document.RootElement.EnumerateArray())
        {
            if (row.ValueKind != JsonValueKind.Object ||
                !row.TryGetProperty("app_title", out var name) || name.ValueKind != JsonValueKind.String ||
                !row.TryGetProperty("app_name", out var id) || id.ValueKind != JsonValueKind.String) continue;
            var title = name.GetString()?.Trim();
            if (string.IsNullOrWhiteSpace(title) || title.Length > 300 || title.Any(char.IsControl)) continue;
            result[title] = id.GetString() ?? "";
        }
        return result;
    }

    private async void OnEpicFile(object sender, RoutedEventArgs e)
    {
        if (_completed || _extracting) return;
        var dialog = new Microsoft.Win32.OpenFileDialog
        {
            Title = "Open a Legendary list-games --json export",
            Filter = "Epic library export (*.json)|*.json"
        };
        if (dialog.ShowDialog(this) != true) return;
        try
        {
            _extracting = true;
            if (new FileInfo(dialog.FileName).Length > 100 * 1024 * 1024)
                throw new InvalidDataException("Library file is larger than 100 MB.");
            var path = dialog.FileName;
            var games = await Task.Run(() => EpicExport(File.ReadAllText(path)));
            if (_completed) return;
            if (games.Count == 0) throw new InvalidDataException("No games found. Choose a Legendary list-games --json export.");
            ShowReview("", games, true);
            ReviewHelp.Text = $"Found {games.Count} games in the Epic library export. Enter your Epic profile name to save them.";
        }
        catch (Exception ex)
        {
            StatusText.Text = ex is InvalidDataException ? ex.Message : "Could not open the library. Choose a Legendary list-games --json export.";
        }
        finally { _extracting = false; }
    }

    private async void OnReadXbox(object sender, RoutedEventArgs e)
    {
        if (_completed || _extracting) return;
        XboxButton.IsEnabled = ListButton.IsEnabled = SyncNowButton.IsEnabled = false;
        _extracting = true;
        StatusText.Text = "Reading the Xbox Owned view...";
        try
        {
            var games = await Task.Run(XboxLibrary.ReadVisible).WaitAsync(TimeSpan.FromSeconds(15));
            if (_completed) return;
            ShowReview("", games, false);
            ReviewHelp.Text = $"Found {games.Count} Xbox games in the current view. For a long library, scroll in Xbox and repeat with the same profile name to merge additional games.";
        }
        catch (Exception ex)
        {
            if (!_completed) StatusText.Text = ex is InvalidOperationException ? ex.Message : XboxLibrary.Instructions;
        }
        finally
        {
            _extracting = false;
            if (!_completed) XboxButton.IsEnabled = ListButton.IsEnabled = SyncNowButton.IsEnabled = true;
        }
    }

    private void OnManualList(object sender, RoutedEventArgs e)
    {
        if (!_extracting) ShowReview("", new(), false);
    }

    private void ShowReview(string name, Dictionary<string,string> titles, bool finished)
    {
        _productIds.Clear();
        foreach (var pair in titles) _productIds[pair.Key] = pair.Value;
        ProfileName.Text = name.Contains('@') ? "" : name;
        ReviewTitle.Text = $"Review {_label} games";
        ReviewHelp.Text = (titles.Count == 0 ? "Paste the titles from your owned library." :
            $"{titles.Count} purchase titles found. Remove add-ons, returned items and other purchases. " +
            (!finished ? "The order history may be incomplete." : "")) +
            " Add any missing games. Use the same profile name to merge with your saved games.";
        ReviewGames.Text = string.Join(Environment.NewLine, titles.Keys.OrderBy(x => x, StringComparer.CurrentCultureIgnoreCase));
        ReplaceList.IsChecked = false;
        AuthWebView.Visibility = Visibility.Collapsed;
        Review.Visibility = Visibility.Visible;
        if (ProfileName.Text.Length == 0) ProfileName.Focus(); else ReviewGames.Focus();
    }

    private void OnBack(object sender, RoutedEventArgs e)
    {
        Review.Visibility = Visibility.Collapsed;
        AuthWebView.Visibility = Visibility.Visible;
    }

    internal static StoreAuthSyncResult? PurchaseSync(string store, string name,
        Dictionary<string,string> titles, LinkedStoreProfile? target)
    {
        var games = ReviewedGames(store, string.Join("\n", titles.Keys), titles);
        if (games.Count == 0) return null;
        name = name.Trim();
        if (name.Contains('@') || name.Length > 80 || name.Any(char.IsControl)) name = "";
        var label = store == "epic" ? "Epic Games" : "Xbox Account";
        return new StoreAuthSyncResult
        {
            Store = store, AccountName = name.Length > 0 ? name : target?.Name ?? label,
            ImportedGames = games,
            // Order history may omit keys or older purchases. Keep earlier snapshots.
            Complete = false
        };
    }

    internal static List<GameEntry> ReviewedGames(string store, string list, Dictionary<string,string> ids)
    {
        var games = new List<GameEntry>();
        foreach (var title in list.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                     .Distinct(StringComparer.OrdinalIgnoreCase))
        {
            if (title.Length > 300 || title.Any(char.IsControl)) continue;
            var key = ids.GetValueOrDefault(title, "");
            if (store == "xbox" ? !Regex.IsMatch(key, "^[A-Z0-9]{12}$") : !Regex.IsMatch(key, "^[a-zA-Z0-9_-]{1,128}$"))
            {
                var bytes = System.Text.Encoding.UTF8.GetBytes(title.Normalize().ToUpperInvariant());
                key = "purchase-" + Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(bytes))[..24].ToLowerInvariant();
            }
            games.Add(new GameEntry
            {
                Id = $"{store}:{key.ToLowerInvariant()}", StoreId = key, Title = title,
                Store = store == "epic" ? GameStore.Epic : GameStore.Xbox, OwnedByAccount = true
            });
        }
        return games;
    }

    private void OnImportList(object sender, RoutedEventArgs e)
    {
        var name = ProfileName.Text.Trim();
        var games = ReviewedGames(_store, ReviewGames.Text, _productIds);
        if (name.Length == 0 || games.Count == 0)
        {
            ReviewHelp.Text = "Enter a profile name and at least one game title.";
            return;
        }
        Result = new StoreAuthSyncResult
        {
            Store = _store, AccountName = name, ImportedGames = games,
            Complete = ReplaceList.IsChecked == true
        };
        _completed = true;
        DialogResult = true;
    }

    private static Task<string?> ExtractEpicAsync(CoreWebView2 webView)
    {
        const string script = """
            (async () => {
              if (!['https://accounts.epicgames.com','https://www.epicgames.com'].includes(location.origin)) return null;
              const field = document.querySelector('input[name="displayName"],[data-testid="user-name"],#user-display-name,.account-display-name');
              const name = (field?.value || field?.textContent || '').trim();
              const seen = new Set(), games = [], revoked = new Set();
              let next = '', finished = false;
              const end = Date.now()+95000;
              do {
                if (seen.has(next) || Date.now() > end) break;
                seen.add(next);
                const url = new URL('/account/v2/payment/ajaxGetOrderHistory',location.origin);
                url.search = new URLSearchParams({sortBy:'DATE',sortDir:'DESC',locale:'en-US',nextPageToken:next});
                let data;
                try {
                  const response = await fetch(url,{credentials:'same-origin',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(12000)});
                  if (!response.ok) break;
                  data = await response.json();
                } catch { break; }
                if (!Array.isArray(data?.orders)) break;
                for (const order of data.orders) {
                  const status = String(order.orderStatus || order.status || '').toUpperCase();
                  if (/REFUND|CHARGE.?BACK|REVOK/.test(order.orderType || status)) {
                    if (order.originalOrderId) revoked.add(order.originalOrderId);
                    continue;
                  }
                  if (/CANCEL|FAIL|DECLIN|PENDING|REFUND|REVOK/.test(status) || order.refunded || order.isRefunded) continue;
                  if (!Array.isArray(order.items)) continue;
                  for (const item of order.items) {
                    const title = String(item.description || item.title || '').trim();
                    if (!title || title.length > 300 || item.refunded || item.isRefunded ||
                        /REFUND|REVOK|CANCEL/i.test(item.status || '') ||
                        /^(DLC|ADD_ON|CURRENCY|SUBSCRIPTION|CONSUMABLE|UNREAL_ENGINE)$/i.test(item.offerType || item.type || '') ||
                        /^(ue|ue-marketplace|fn)$/i.test(item.namespace || '')) continue;
                    games.push({title,order:order.orderId});
                  }
                }
                next = data.nextPageToken || '';
                finished = !next;
              } while (next);
              const titles = [...new Set(games.filter(g=>!revoked.has(g.order)).map(g=>g.title))];
              if (!titles.length) return JSON.stringify({error:'No Epic purchases found. Check your sign-in and retry, or paste your owned games.'});
              return JSON.stringify({signedIn:true,name,finished,games:titles.map(title=>({title}))});
            })()
            """;
        return ReadResultAsync(webView, script);
    }

    private static Task<string?> ExtractXboxAsync(CoreWebView2 webView)
    {
        const string script = """
            (async () => {
              if (location.origin !== 'https://account.microsoft.com' || !location.pathname.startsWith('/billing/orders')) return null;
              const getName = () => document.querySelector('#mectrl_currentAccount_primary,[data-testid="gamertag"]')?.textContent.trim() || '';
              const games = new Map();
              const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
              const end = Date.now()+90000;
              const rejected = /refund|cancelled|canceled|returned|declined|pending|chargeback|gifted|payment failed/i;
              function collect(){
                for (const row of document.querySelectorAll('a[href], [data-product-id]')) {
                  let id = row.getAttribute('data-product-id') || '';
                  if (row.href) {
                    const url = new URL(row.href,location.href);
                    if (!/(^|\.)(xbox|microsoft)\.com$/i.test(url.hostname)) continue;
                    id ||= url.pathname.match(/\/([A-Z0-9]{12})\/?$/i)?.[1] || url.searchParams.get('productId') || '';
                  }
                  if (!/^[A-Z0-9]{12}$/i.test(id)) continue;
                  let card = row.parentElement;
                  for (let i=0;card && i<10;i++,card=card.parentElement) {
                    const text = card.innerText || '';
                    if (rejected.test(text)) break;
                    if (!/\b(completed|redeemed|purchased|fulfilled|owned|delivered)\b/i.test(text)) continue;
                    const title = (row.innerText || row.querySelector('img')?.alt || row.getAttribute('aria-label') || '').trim().split('\n')[0];
                    if(title && title.length<=300 && !/game pass|subscription|gift card|microsoft 365|order details|^view product|^buy again/i.test(title))
                      games.set(id.toUpperCase(), title);
                    break;
                  }
                }
              }
              // Wait for the order list to hydrate and expand only the date filter.
              let expanded = false, openedFilter = false;
              for (let attempt=0; attempt<30; attempt++) {
                const allDates = /^all (available dates|time|dates)$/i;
                const option = [...document.querySelectorAll('select option')].find(o=>allDates.test(o.text.trim()));
                if (option && !option.selected && !expanded) {
                  expanded=true;
                  const select=option.closest('select');
                  select.value=option.value;
                  select.dispatchEvent(new Event('change',{bubbles:true}));
                  await wait(1200);
                  continue;
                }
                if (!expanded && !option) {
                  const filter = [...document.querySelectorAll('button,[role="combobox"]')].find(el =>
                    el.getClientRects().length && /^(?:past|last)\s+\d+\s+(days|months|years)$/i.test(el.innerText.trim()));
                  if (filter && !openedFilter) {
                    openedFilter = true;
                    filter.click();
                    await wait(300);
                    continue;
                  }
                  if (openedFilter) {
                    const all = [...document.querySelectorAll('[role="option"],[role="menuitemradio"]')].find(el =>
                      el.getClientRects().length && allDates.test(el.innerText.trim()));
                    if (all) {
                      expanded = true;
                      all.click();
                      await wait(1200);
                      continue;
                    }
                    if (attempt < 5) { await wait(300); continue; }
                  }
                }
                collect();
                if (games.size && (expanded || attempt >= 2)) break;
                await wait(400);
              }
              let previous = '';
              for(let i=0;Date.now()<end;i++){
                collect();
                const more = [...document.querySelectorAll('button,[role="button"]')].find(b =>
                  !b.disabled && b.getClientRects().length && /^(show|load|view) more( orders)?$/i.test(b.innerText.trim()));
                if(!more) break;
                const signature = document.body.innerText;
                if(signature===previous) break;
                previous=signature;
                more.click();
                for (let n=0;n<20 && document.body.innerText===previous;n++) await wait(300);
                await wait(500);
              }
              if(!games.size) return JSON.stringify({error:'No completed Xbox purchases found. Choose All available dates and retry, or paste your Xbox Owned list.'});
              return JSON.stringify({signedIn:true,name:getName(),games:[...games].map(([id,title])=>({id,title}))});
            })()
            """;
        return ReadResultAsync(webView, script);
    }

    // WebView2 serializes the immediate result, not a JavaScript Promise.
    private static async Task<string?> ReadResultAsync(CoreWebView2 view, string script)
    {
        var key = "__donut" + Guid.NewGuid().ToString("N");
        var page = view.Source;
        await view.ExecuteScriptAsync($"window.{key}=null;Promise.resolve({script.Trim().TrimEnd(';')}).then(x=>window.{key}=x,()=>window.{key}='');void 0");
        for (var i = 0; i < 850 && view.Source == page; i++)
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

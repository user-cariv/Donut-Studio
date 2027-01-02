using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Threading;
using System.Threading.Tasks;

namespace DonutBlocker.Services;

/// <summary>Owns the DNS server, the block lists, the statistics and the on/off state.</summary>
public sealed class ProtectionController
{
    public AppSettings S { get; }
    public StatsStore Stats { get; } = new();
    public BlockEngine Engine { get; } = new();

    private readonly UpstreamResolver _upstream = new();
    private readonly ConcurrentQueue<string> _recent = new();
    private readonly object _gate = new();
    private DnsServer? _server;
    private LocalHttpsProxy? _httpsProxy;
    private readonly SemaphoreSlim _listRefresh = new(1, 1);
    private readonly SemaphoreSlim _engineReload = new(1, 1);
    private Timer? _housekeeping;
    private Timer? _networkDebounce;

    public bool IsOn { get; private set; }
    public bool Busy { get; private set; }
    public string? LastError { get; private set; }

    /// <summary>Raised (from any thread) whenever IsOn, Busy or LastError changed.</summary>
    public event Action? StateChanged;

    public ProtectionController(AppSettings settings)
    {
        S = settings;
    }

    // ---------- Start-up ----------

    public void Initialize()
    {
        // Protection works immediately with the built-in list; bigger lists load in the background.
        Engine.Set(new HashSet<string>(BuiltIn.Domains, StringComparer.Ordinal),
                   BlockEngine.Normalize(S.Allowed), BlockEngine.Normalize(S.Custom));
        _ = Task.Run(async () =>
        {
            await EnsureListsAsync();
        });

        _housekeeping = new Timer(_ =>
        {
            Stats.Save();
            if (DateTime.Now - S.ListsUpdated > TimeSpan.FromHours(24) && (S.UseStevenBlack || S.UseAdGuard || S.UseHaGeZiPro || S.UseThreatIntel || S.UseOisd))
                _ = UpdateListsAsync();
        }, null, TimeSpan.FromSeconds(20), TimeSpan.FromSeconds(20));

        NetworkChange.NetworkAddressChanged += (_, _) =>
        {
            // Wi-Fi reconnects can reset DNS; re-apply a moment after the network settles.
            _networkDebounce?.Dispose();
            _networkDebounce = new Timer(_ =>
            {
                lock (_gate)
                {
                    if (IsOn) ReapplyDns();
                    else if (S.Backups.Count > 0)
                    {
                        try { DnsConfigurator.RestoreAll(S); }
                        catch (Exception ex) { LastError = ex.Message; }
                    }
                }
            }, null, 3000, Timeout.Infinite);
        };
    }

    // ---------- On / off ----------

    public Task<bool> StartAsync() => RunBusy(StartNow);
    public Task StopAsync(bool userInitiated = true) => RunBusy(() => { StopNow(userInitiated); return true; });

    private async Task<bool> RunBusy(Func<bool> work)
    {
        if (Busy) return IsOn;
        Busy = true;
        StateChanged?.Invoke();
        try
        {
            return await Task.Run(work);
        }
        finally
        {
            Busy = false;
            StateChanged?.Invoke();
        }
    }

    public bool StartNow()
    {
        lock (_gate)
        {
            if (IsOn) return true;
            LastError = null;

            var server = new DnsServer(Engine, _upstream);
            if (!server.Start(out var error))
            {
                LastError = error;
                server.Dispose();
                return false;
            }
            server.QueryHandled += OnQuery;

            try
            {
                if (!DnsConfigurator.Prepare(S))
                {
                    LastError = "No active network connection found. Connect to Wi-Fi or Ethernet and try again.";
                    server.Dispose();
                    return false;
                }
                _upstream.SetDoH(S.UseDoH);
                _upstream.SetServers(BuildUpstream());
                DnsConfigurator.ApplyAll(S);
            }
            catch (Exception ex)
            {
                LastError = "Couldn't change DNS: " + ex.Message;
                server.Dispose();
                try { DnsConfigurator.RestoreAll(S); }
                catch (Exception restoreError) { LastError += " " + restoreError.Message; }
                return false;
            }

            _server = server;
            if (S.UseHttpsFiltering) StartHttpsProxyLocked();
            Engine.Enabled = true;
            IsOn = true;
            S.Protect = true;
            S.Save();
            return true;
        }
    }

    private void StartHttpsProxyLocked()
    {
        if (_httpsProxy != null) return;
        if (!RootCaManager.IsInstalledInUserStore())
        {
            if (!RootCaManager.InstallInUserStore(out var caErr))
            {
                LastError = "HTTPS filtering needs the local Root CA certificate" + (caErr != null ? ": " + caErr : ".");
                S.UseHttpsFiltering = false;
                S.Save();
                return;
            }
        }
        var proxy = new LocalHttpsProxy(Engine);
        if (!proxy.Start(out var err))
        {
            LastError = err;
            proxy.Dispose();
            return;
        }
        proxy.RequestHandled += OnQuery;
        try
        {
            ProxyConfigurator.Apply(S, proxy.Port);
            _httpsProxy = proxy;
        }
        catch (Exception ex)
        {
            LastError = "Couldn't enable local HTTPS proxy: " + ex.Message;
            proxy.Dispose();
            ProxyConfigurator.Restore(S);
        }
    }

    private void StopHttpsProxyLocked()
    {
        if (S.ProxyActive) ProxyConfigurator.Restore(S);
        _httpsProxy?.Dispose();
        _httpsProxy = null;
    }

    public Task<string> SetHttpsFilteringAsync(bool enabled)
    {
        return Task.Run(() =>
        {
            lock (_gate)
            {
                if (!enabled)
                {
                    S.UseHttpsFiltering = false;
                    S.Save();
                    StopHttpsProxyLocked();
                    return "HTTPS filtering turned off and system proxy restored.";
                }
                if (!RootCaManager.InstallInUserStore(out var err))
                {
                    S.UseHttpsFiltering = false;
                    S.Save();
                    return "Certificate not installed" + (err != null ? $": {err}" : ". Cancelled by user.");
                }
                S.UseHttpsFiltering = true;
                S.Save();
                if (IsOn) StartHttpsProxyLocked();
                return _httpsProxy != null
                    ? $"Active on 127.0.0.1:{_httpsProxy.Port} (banks, logins & pinned apps bypassed)."
                    : "Enabled — starts when protection is turned on.";
            }
        });
    }

    public Task<string> RemoveRootCaAsync()
    {
        return Task.Run(() =>
        {
            lock (_gate)
            {
                S.UseHttpsFiltering = false;
                S.Save();
                StopHttpsProxyLocked();
                RootCaManager.RemoveFromUserStore();
                return "Local Root CA removed and system proxy restored.";
            }
        });
    }

    /// <param name="userInitiated">True when the user switched it off; false when the app is just closing.</param>
    public void StopNow(bool userInitiated)
    {
        lock (_gate)
        {
            // Put proxy and DNS back first so the internet keeps working, then stop answering.
            StopHttpsProxyLocked();
            if (S.DnsActive || S.Backups.Count > 0) DnsConfigurator.RestoreAll(S);
            _server?.Dispose();
            _server = null;
            IsOn = false;
            if (userInitiated) S.Protect = false;
            S.Save();
            Stats.Save();
        }
    }

    /// <summary>"Fix my internet": always puts the original DNS back, even if protection is already off.</summary>
    public Task RestoreAsync() => RunBusy(() =>
    {
        StopNow(true);
        return true;
    });

    private void ReapplyDns()
    {
        lock (_gate)
        {
            if (!IsOn) return;
            try
            {
                if (!DnsConfigurator.Prepare(S)) return;
                _upstream.SetDoH(S.UseDoH);
                _upstream.SetServers(BuildUpstream());
                DnsConfigurator.ApplyAll(S);
            }
            catch { }
        }
    }

    public void RefreshUpstream()
    {
        lock (_gate) { _upstream.SetServers(BuildUpstream()); }
    }

    private List<IPAddress> BuildUpstream()
    {
        var list = new List<IPAddress>();

        void Add(string text)
        {
            if (text.StartsWith("fec0:", StringComparison.OrdinalIgnoreCase)) return;   // placeholder IPv6 DNS
            if (IPAddress.TryParse(text, out var ip) && !IPAddress.IsLoopback(ip) && !list.Contains(ip))
                list.Add(ip);
        }

        switch (S.Upstream)
        {
            case "Cloudflare": Add("1.1.1.1"); Add("1.0.0.1"); break;
            case "Google": Add("8.8.8.8"); Add("8.8.4.4"); break;
            case "Quad9": Add("9.9.9.9"); Add("149.112.112.112"); break;
            default:
                foreach (var b in S.Backups)
                    foreach (var a in b.Effective)
                        Add(a);
                break;
        }

        // Safety net so browsing never stops if your own DNS is unreachable.
        Add("1.1.1.1");
        Add("8.8.8.8");

        return list.OrderBy(i => i.AddressFamily == AddressFamily.InterNetwork ? 0 : 1).ToList();
    }

    // ---------- Queries and stats ----------

    private void OnQuery(string name, bool blocked)
    {
        Stats.AddQuery();
        if (!blocked) return;
        Stats.AddBlocked(name);
        _recent.Enqueue(name);
        while (_recent.Count > 40 && _recent.TryDequeue(out _)) { }
    }

    public List<string> DrainRecent()
    {
        var items = new List<string>();
        while (_recent.TryDequeue(out var s)) items.Add(s);
        return items;
    }

    // ---------- Lists ----------

    private List<string> SelectedIds()
    {
        var ids = new List<string>();
        if (S.UseStevenBlack) ids.Add("stevenblack");
        if (S.UseAdGuard) ids.Add("adguard");
        if (S.UseHaGeZiPro) ids.Add("hagezi-pro");
        if (S.UseThreatIntel) ids.Add("hagezi-tif");
        if (S.UseOisd) ids.Add("oisd-big");
        return ids;
    }

    public async Task ReloadEngineAsync()
    {
        await _engineReload.WaitAsync();
        try
        {
            var blocked = await Task.Run(() => ListManager.LoadDomains(S));
            Engine.Set(blocked, BlockEngine.Normalize(S.Allowed), BlockEngine.Normalize(S.Custom));
        }
        finally { _engineReload.Release(); }
    }

    /// <summary>Downloads any selected list that isn't on disk yet, then rebuilds the block set.</summary>
    public async Task EnsureListsAsync()
    {
        await _listRefresh.WaitAsync();
        try { await LoadSelectedAsync(); }
        finally { _listRefresh.Release(); }
    }

    private async Task LoadSelectedAsync()
    {
        var missing = SelectedIds().Where(id => !File.Exists(ListManager.FileFor(id))).ToList();
        if (missing.Count > 0)
        {
            // Apply cached protection while a new list downloads.
            await ReloadEngineAsync();
            var (ok, _) = await ListManager.UpdateAsync(missing);
            if (ok > 0)
            {
                S.ListsUpdated = DateTime.Now;
                S.Save();
            }
        }
        await ReloadEngineAsync();
    }

    public async Task<string> UpdateListsAsync()
    {
        if (!await _listRefresh.WaitAsync(0)) return "An update is already in progress.";
        try { return await RefreshSelectedAsync(); }
        finally { _listRefresh.Release(); }
    }

    private async Task<string> RefreshSelectedAsync()
    {
        var ids = SelectedIds();
        if (ids.Count == 0)
        {
            await ReloadEngineAsync();
            return "Only the built-in list is selected.";
        }
        var (ok, failed) = await ListManager.UpdateAsync(ids);
        if (ok > 0)
        {
            S.ListsUpdated = DateTime.Now;
            S.Save();
        }
        await ReloadEngineAsync();
        if (failed == 0) return "Lists updated.";
        return ok > 0 ? $"Updated {ok}, {failed} failed (check your connection)." : "Couldn't download the lists. Check your connection.";
    }
}

using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace DonutLauncher.Services;

/// <summary>
/// Resolves which storefronts (steam, epic, gog, xbox) list each game title in parallel with caching.
/// </summary>
public static class StoreAvailability
{
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(4.5) };
    private static readonly SemaphoreSlim Slots = new(6);
    private static readonly ConcurrentDictionary<string, (DateTime At, string[] Stores)> Cache = new();

    public static string TitleKey(string? title)
    {
        if (string.IsNullOrWhiteSpace(title)) return "";
        var clean = title.Replace("®", "").Replace("™", "").Replace("©", "").Trim().ToLowerInvariant();
        clean = Regex.Replace(clean, @"\s*(?:[-–:]\s*)?(?:standard|complete|game of the year|goty|definitive|enhanced)\s*edition$", "", RegexOptions.IgnoreCase);
        return Regex.Replace(clean, @"[^\p{L}\p{N}]", "");
    }

    public static async Task<Dictionary<string, string[]>> ResolveBatchAsync(IEnumerable<(string PrimaryStore, string Title)> items, string country, CancellationToken token)
    {
        var cc = Regex.IsMatch(country ?? "", "^[A-Za-z]{2}$") ? country!.ToUpperInvariant() : "US";
        var output = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
        var pending = new List<(string Key, string PrimaryStore, string Title)>();
        var now = DateTime.UtcNow;

        foreach (var (primary, title) in items)
        {
            var key = TitleKey(title);
            if (string.IsNullOrEmpty(key) || output.ContainsKey(title)) continue;
            if (Cache.TryGetValue(key, out var hit) && now - hit.At < TimeSpan.FromHours(2))
            {
                var combined = MergeStore(primary, hit.Stores);
                output[title] = combined;
                continue;
            }
            if (pending.All(x => !x.Key.Equals(key, StringComparison.Ordinal)))
                pending.Add((key, primary, title));
        }

        if (pending.Count == 0) return output;

        var tasks = pending.Take(25).Select(async entry =>
        {
            await Slots.WaitAsync(token);
            try
            {
                var found = await ProbeStoresAsync(entry.PrimaryStore, entry.Title, cc, token);
                Cache[entry.Key] = (DateTime.UtcNow, found);
                return (entry.Title, Stores: found);
            }
            catch
            {
                return (entry.Title, Stores: MergeStore(entry.PrimaryStore, Array.Empty<string>()));
            }
            finally
            {
                Slots.Release();
            }
        });

        var resolved = await Task.WhenAll(tasks);
        foreach (var (title, stores) in resolved)
        {
            output[title] = stores;
        }
        return output;
    }

    private static async Task<string[]> ProbeStoresAsync(string primaryStore, string title, string cc, CancellationToken token)
    {
        var cleanTitle = title.Replace("®", "").Replace("™", "").Trim();
        var q = Uri.EscapeDataString(cleanTitle);
        var key = TitleKey(cleanTitle);

        async Task<bool> CheckSteam()
        {
            if (primaryStore == "steam") return true;
            try
            {
                var json = await Http.GetStringAsync($"https://store.steampowered.com/api/storesearch/?term={q}&cc={cc}&l=english", token);
                using var doc = JsonDocument.Parse(json);
                if (doc.RootElement.TryGetProperty("items", out var arr) && arr.ValueKind == JsonValueKind.Array)
                    foreach (var el in arr.EnumerateArray())
                        if (el.TryGetProperty("name", out var n) && TitleKey(n.GetString()) == key) return true;
            }
            catch { }
            return false;
        }

        async Task<bool> CheckEpic()
        {
            if (primaryStore == "epic") return true;
            try
            {
                var json = await Http.GetStringAsync($"https://api.egdata.app/search/v2/search?title={q}&limit=8", token);
                using var doc = JsonDocument.Parse(json);
                if (doc.RootElement.TryGetProperty("offers", out var arr) && arr.ValueKind == JsonValueKind.Array)
                    foreach (var el in arr.EnumerateArray())
                    {
                        var oType = el.TryGetProperty("offerType", out var ot) ? ot.GetString() : "";
                        if (!string.IsNullOrEmpty(oType) && oType != "BASE_GAME" && oType != "EDITION") continue;
                        if (el.TryGetProperty("title", out var n) && TitleKey(n.GetString()) == key) return true;
                    }
            }
            catch { }
            return false;
        }

        async Task<bool> CheckGog()
        {
            if (primaryStore == "gog") return true;
            try
            {
                var json = await Http.GetStringAsync($"https://catalog.gog.com/v1/catalog?query={q}&limit=6&countryCode={cc}&locale=en-US", token);
                using var doc = JsonDocument.Parse(json);
                if (doc.RootElement.TryGetProperty("products", out var arr) && arr.ValueKind == JsonValueKind.Array)
                    foreach (var el in arr.EnumerateArray())
                        if (el.TryGetProperty("title", out var n) && TitleKey(n.GetString()) == key) return true;
            }
            catch { }
            return false;
        }

        async Task<bool> CheckXbox()
        {
            if (primaryStore == "xbox") return true;
            try
            {
                var json = await Http.GetStringAsync($"https://storeedgefd.dsx.mp.microsoft.com/v9.0/search?market={cc}&locale=en-US&query={q}&productFamilyNames=Games", token);
                using var doc = JsonDocument.Parse(json);
                if (doc.RootElement.TryGetProperty("Payload", out var p)
                    && p.TryGetProperty("SearchResults", out var arr)
                    && arr.ValueKind == JsonValueKind.Array)
                    foreach (var el in arr.EnumerateArray())
                        if (el.TryGetProperty("Title", out var n) && TitleKey(n.GetString()) == key) return true;
            }
            catch { }
            return false;
        }

        var results = await Task.WhenAll(CheckSteam(), CheckEpic(), CheckGog(), CheckXbox());
        var list = new List<string>();
        if (results[0]) list.Add("steam");
        if (results[1]) list.Add("epic");
        if (results[2]) list.Add("gog");
        if (results[3]) list.Add("xbox");
        return MergeStore(primaryStore, list);
    }

    private static string[] MergeStore(string primary, IEnumerable<string> found)
    {
        var order = new[] { "steam", "epic", "gog", "xbox" };
        var set = new HashSet<string>(found, StringComparer.OrdinalIgnoreCase);
        if (!string.IsNullOrEmpty(primary)) set.Add(primary);
        return order.Where(set.Contains).ToArray();
    }
}

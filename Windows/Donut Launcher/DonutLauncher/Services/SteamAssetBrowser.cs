using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace DonutLauncher.Services;

/// <summary>
/// Resolves hashed Steam Store asset URLs (library_600x900, library_hero, capsule_616x353, header)
/// via Steam's public IStoreBrowseService/GetItems API so new hashed apps never 404.
/// </summary>
public static class SteamAssetBrowser
{
    public sealed record SteamAssets(uint AppId, string Card, string Poster, string Hero, string Header);

    private static readonly HttpClient Client = new() { Timeout = TimeSpan.FromSeconds(8), MaxResponseContentBufferSize = 8_000_000 };
    private static readonly ConcurrentDictionary<uint, (DateTime At, SteamAssets? Assets)> Cache = new();
    private const string CdnPrefix = "https://shared.fastly.steamstatic.com/store_item_assets/";

    public static async Task<Dictionary<uint, SteamAssets>> FetchAsync(IEnumerable<uint> appIds, CancellationToken token)
    {
        var result = new Dictionary<uint, SteamAssets>();
        var missing = new List<uint>();
        var now = DateTime.UtcNow;

        foreach (var id in appIds.Distinct().Where(x => x > 0))
        {
            if (Cache.TryGetValue(id, out var entry) && now - entry.At < TimeSpan.FromMinutes(30))
            {
                if (entry.Assets is not null) result[id] = entry.Assets;
            }
            else
            {
                missing.Add(id);
            }
        }

        if (missing.Count == 0) return result;

        foreach (var chunk in missing.Chunk(30))
        {
            try
            {
                var input = JsonSerializer.Serialize(new
                {
                    ids = chunk.Select(x => new { appid = x }).ToArray(),
                    context = new { country_code = "US", language = "english" },
                    data_request = new { include_assets = true }
                });
                var url = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" + Uri.EscapeDataString(input);
                var json = await Client.GetStringAsync(url, token);
                foreach (var item in ParseItems(json))
                {
                    Cache[item.AppId] = (now, item);
                    result[item.AppId] = item;
                }
                foreach (var id in chunk)
                {
                    if (!Cache.ContainsKey(id)) Cache[id] = (now, null);
                }
            }
            catch (Exception) when (!token.IsCancellationRequested)
            {
                // Keep caller resilient; falls back to HTML thumb / appdetails.
            }
        }

        return result;
    }

    internal static bool TrustedAsset(Uri uri) =>
        uri.Scheme == Uri.UriSchemeHttps && uri.IsDefaultPort && uri.UserInfo.Length == 0 &&
        uri.IdnHost.EndsWith(".steamstatic.com", StringComparison.OrdinalIgnoreCase);

    public static List<SteamAssets> ParseItems(string json)
    {
        var list = new List<SteamAssets>();
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (!doc.RootElement.TryGetProperty("response", out var resp)
                || !resp.TryGetProperty("store_items", out var items)
                || items.ValueKind != JsonValueKind.Array)
                return list;

            foreach (var item in items.EnumerateArray())
            {
                uint id = 0;
                if (item.TryGetProperty("id", out var idEl) && idEl.TryGetUInt32(out var parsed)) id = parsed;
                else if (item.TryGetProperty("appid", out var appEl) && appEl.TryGetUInt32(out var parsedApp)) id = parsedApp;
                if (id == 0 || !item.TryGetProperty("assets", out var assets) || assets.ValueKind != JsonValueKind.Object) continue;

                var format = assets.TryGetProperty("asset_url_format", out var fmtEl) ? (fmtEl.GetString() ?? "") : "";
                string Resolve(params string[] keys)
                {
                    foreach (var key in keys)
                    {
                        if (!assets.TryGetProperty(key, out var valEl) || valEl.ValueKind != JsonValueKind.String) continue;
                        var file = valEl.GetString();
                        if (string.IsNullOrWhiteSpace(file)) continue;
                        if (Uri.TryCreate(file, UriKind.Absolute, out var absolute))
                        {
                            if (TrustedAsset(absolute)) return absolute.AbsoluteUri;
                            continue;
                        }
                        var rel = !string.IsNullOrWhiteSpace(format)
                            ? format.Replace("${FILENAME}", file.TrimStart('/'))
                            : $"steam/apps/{id}/{file.TrimStart('/')}";
                        var url = rel.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
                            ? rel : CdnPrefix + rel.TrimStart('/');
                        if (Uri.TryCreate(url, UriKind.Absolute, out var resolved) && TrustedAsset(resolved))
                            return resolved.AbsoluteUri;
                    }
                    return "";
                }

                var header = Resolve("header", "small_capsule");
                var mainCapsule = Resolve("main_capsule", "hero_capsule", "header");
                var poster = Resolve("library_capsule_2x", "library_capsule", "hero_capsule", "main_capsule", "header");
                var hero = Resolve("library_hero_2x", "library_hero", "raw_page_background", "main_capsule", "header");
                if (string.IsNullOrEmpty(mainCapsule) && string.IsNullOrEmpty(poster) && string.IsNullOrEmpty(header)) continue;

                list.Add(new SteamAssets(
                    id,
                    !string.IsNullOrEmpty(mainCapsule) ? mainCapsule : header,
                    poster,
                    hero,
                    header));
            }
        }
        catch { }
        return list;
    }
}

using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace DonutLauncher.Services;

public static class ShopCatalog
{
    public sealed record Listing(string Name, string Image, string Url, string Price = "", string Discount = "", string FallbackImage = "", string Poster = "", string Hero = "");
    public sealed record Page(List<Listing> Items, bool More);
    private static readonly HttpClient Client = new() { Timeout = TimeSpan.FromSeconds(15), MaxResponseContentBufferSize = 4000000 };
    const int Size = 25;

    public static Task<Page> LoadAsync(string store, string term, int page, string country, CancellationToken token) =>
        LoadAsync(store, term, page, country, "all", token);

    public static async Task<Page> LoadAsync(string store, string term, int page, string country, string filter, CancellationToken token)
    {
        if (!Regex.IsMatch(country, "^[a-zA-Z]{2}$")) country = "US";
        page = Math.Clamp(page, 1, 10000);
        var query = Uri.EscapeDataString(term.Length > 120 ? term[..120] : term);
        var steamFilter = filter == "free" ? "&maxprice=free" : filter == "specials" ? "&specials=1" : "";
        var gogFilter = filter == "specials" ? "&discounted=true" : "";
        var url = store switch
        {
            "steam" => $"https://store.steampowered.com/search/results/?infinite=1&category1=998&count={Size}&start={(page-1)*Size}&term={query}&cc={country}&l=english{steamFilter}",
            "gog" => $"https://catalog.gog.com/v1/catalog?limit={Size}&order=desc:trending&productType=in:game&page={page}&countryCode={country.ToUpperInvariant()}&locale=en-US&currencyCode=USD&query={query}{gogFilter}",
            _ => throw new ArgumentException("Unknown catalog")
        };
        var text = await Client.GetStringAsync(url, token);
        var parsed = Parse(store, text, page);
        if (store == "steam" && parsed.Items.Count > 0)
        {
            var ids = parsed.Items
                .Select(x => Regex.Match(x.Url, @"/app/(\d+)"))
                .Where(m => m.Success && uint.TryParse(m.Groups[1].Value, out _))
                .Select(m => uint.Parse(m.Groups[1].Value))
                .Distinct()
                .ToList();
            if (ids.Count > 0)
            {
                var assets = await SteamAssetBrowser.FetchAsync(ids, token);
                for (var i = 0; i < parsed.Items.Count; i++)
                {
                    var it = parsed.Items[i];
                    var m = Regex.Match(it.Url, @"/app/(\d+)");
                    if (!m.Success || !uint.TryParse(m.Groups[1].Value, out var appId)) continue;
                    if (!assets.TryGetValue(appId, out var ast)) continue;
                    var bestImg = !string.IsNullOrEmpty(ast.Card) ? ast.Card : (!string.IsNullOrEmpty(it.FallbackImage) ? it.FallbackImage : it.Image);
                    var bestFallback = !string.IsNullOrEmpty(it.FallbackImage) ? it.FallbackImage : ast.Header;
                    parsed.Items[i] = it with
                    {
                        Image = bestImg,
                        FallbackImage = bestFallback,
                        Poster = ast.Poster,
                        Hero = ast.Hero
                    };
                }
            }
        }
        if (store == "gog" && filter == "free")
            return new Page(parsed.Items.FindAll(x => string.Equals(x.Price, "Free", StringComparison.OrdinalIgnoreCase) || x.Price.StartsWith("0")), parsed.More);
        return parsed;
    }

    public static Page Parse(string store, string text, int page)
    {
        using var doc = JsonDocument.Parse(text);
        var root = doc.RootElement;
        var list = new List<Listing>();
        if (store == "gog")
        {
            foreach (var item in root.GetProperty("products").EnumerateArray())
            {
                var slug = item.GetProperty("slug").GetString() ?? "";
                if (!Regex.IsMatch(slug, @"^[a-zA-Z0-9_-]+$")) continue;
                var art = item.TryGetProperty("coverHorizontal", out var img) ? img.GetString() ?? "" : "";
                var vertical = item.TryGetProperty("coverVertical", out var vImg) ? vImg.GetString() ?? "" : "";
                string price = "", discount = "";
                if (item.TryGetProperty("price", out var pr) && pr.ValueKind == JsonValueKind.Object)
                {
                    if (pr.TryGetProperty("final", out var fin) && fin.ValueKind == JsonValueKind.String)
                        price = fin.GetString() ?? "";
                    else if (pr.TryGetProperty("finalMoney", out var fm) && fm.TryGetProperty("amount", out var amt))
                        price = amt.ToString() == "0" || amt.ToString() == "0.00" ? "Free" : $"{amt} {(fm.TryGetProperty("currency", out var cur) ? cur.GetString() : "USD")}";
                    if (pr.TryGetProperty("discount", out var disc) && disc.ValueKind == JsonValueKind.String)
                        discount = disc.GetString() ?? "";
                }
                var gogArt = art.StartsWith("https://images.gog-statics.com/") ? art : "";
                var gogVert = vertical.StartsWith("https://images.gog-statics.com/") ? vertical : gogArt;
                list.Add(new(item.GetProperty("title").GetString() ?? slug,
                    gogArt, $"https://www.gog.com/en/game/{slug}", price, discount, gogArt, gogVert, gogArt));
            }
            return new(list, page < root.GetProperty("pages").GetInt32());
        }
        var html = root.GetProperty("results_html").GetString() ?? "";
        foreach (var row in html.Split("</a>"))
        {
            var id = Regex.Match(row, "data-ds-appid=\"([0-9]+)\"").Groups[1].Value;
            var title = Regex.Match(row, "<span class=\"title\">([^<]+)</span>").Groups[1].Value;
            if (id.Length == 0 || title.Length == 0) continue;
            var thumb2x = Regex.Match(row, "srcset=\"[^\"]*?(https://[a-z.]+\\.steamstatic\\.com/[^\" ,]+)\\s+2x").Groups[1].Value;
            var thumb1x = Regex.Match(row, "src=\"(https://[a-z.]+\\.steamstatic\\.com/[^\" ]+)\"").Groups[1].Value;
            var thumb = !string.IsNullOrEmpty(thumb2x) ? thumb2x : thumb1x;
            var hasHash = Regex.IsMatch(thumb, @"/[0-9a-f]{40}/", RegexOptions.IgnoreCase);
            var hdCard = $"https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{id}/capsule_616x353.jpg";
            var image = hasHash ? thumb : (!string.IsNullOrEmpty(thumb) ? hdCard : "");
            var discMatch = Regex.Match(row, "<div class=\"discount_pct\">([^<]+)</div>");
            var finalMatch = Regex.Match(row, "<div class=\"discount_final_price\">([^<]+)</div>");
            if (!finalMatch.Success)
                finalMatch = Regex.Match(row, "<div class=\"col search_price[^\"]*\">\\s*([^<\\r\\n]+)");
            var discount = discMatch.Success ? WebUtility.HtmlDecode(discMatch.Groups[1].Value).Trim() : "";
            var price = finalMatch.Success ? WebUtility.HtmlDecode(finalMatch.Groups[1].Value).Trim() : "";
            list.Add(new(WebUtility.HtmlDecode(title), image, $"https://store.steampowered.com/app/{id}/", price, discount, thumb));
        }
        return new(list, page * Size < root.GetProperty("total_count").GetInt32());
    }
}


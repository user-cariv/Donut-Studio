using System;
using System.Collections.Generic;
using System.Net;
using System.Net.Http;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace DonutLauncher.Services;

public static class ShopCatalog
{
    public sealed record Listing(string Name, string Image, string Url);
    public sealed record Page(List<Listing> Items, bool More);
    private static readonly HttpClient Client = new() { Timeout = TimeSpan.FromSeconds(15), MaxResponseContentBufferSize = 4000000 };
    const int Size = 25;

    public static async Task<Page> LoadAsync(string store, string term, int page, string country, CancellationToken token)
    {
        if (!Regex.IsMatch(country, "^[a-zA-Z]{2}$")) country = "US";
        page = Math.Clamp(page, 1, 10000);
        var query = Uri.EscapeDataString(term.Length > 120 ? term[..120] : term);
        var url = store switch
        {
            "steam" => $"https://store.steampowered.com/search/results/?infinite=1&category1=998&count={Size}&start={(page-1)*Size}&term={query}&cc={country}&l=english",
            "gog" => $"https://catalog.gog.com/v1/catalog?limit={Size}&order=desc:trending&productType=in:game&page={page}&countryCode={country.ToUpperInvariant()}&locale=en-US&currencyCode=USD&query={query}",
            _ => throw new ArgumentException("Unknown catalog")
        };
        var text = await Client.GetStringAsync(url, token);
        return Parse(store, text, page);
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
                list.Add(new(item.GetProperty("title").GetString() ?? slug,
                    art.StartsWith("https://images.gog-statics.com/") ? art : "", $"https://www.gog.com/en/game/{slug}"));
            }
            return new(list, page < root.GetProperty("pages").GetInt32());
        }
        var html = root.GetProperty("results_html").GetString() ?? "";
        foreach (var row in html.Split("</a>"))
        {
            var id = Regex.Match(row, "data-ds-appid=\"([0-9]+)\"").Groups[1].Value;
            var title = Regex.Match(row, "<span class=\"title\">([^<]+)</span>").Groups[1].Value;
            if (id.Length == 0 || title.Length == 0) continue;
            var image = Regex.Match(row, "src=\"(https://[a-z.]+\\.steamstatic\\.com/[^\" ]+)\"").Groups[1].Value;
            list.Add(new(WebUtility.HtmlDecode(title), WebUtility.HtmlDecode(image), $"https://store.steampowered.com/app/{id}/"));
        }
        return new(list, page * Size < root.GetProperty("total_count").GetInt32());
    }
}


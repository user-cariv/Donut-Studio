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

public static class SteamDetails
{
    public sealed record Media(string Trailer, string Poster, string[] Shots, string Description, string Price, string Hero = "", string Header = "", string Cover = "");
    public sealed record Rating(int Percent, int Count, string Label, bool English);
    public sealed record Suggestion(uint Id, string Name, string Image, string Price);
    private static readonly HttpClient Client = new() { Timeout = TimeSpan.FromSeconds(12), MaxResponseContentBufferSize = 6000000 };

    public static async Task<object> LoadAsync(uint id, string region, CancellationToken token)
    {
        var cc = Regex.IsMatch(region, "^[A-Za-z]{2}$") ? region : "US";
        async Task<string> Read(string path)
        {
            try { return await Client.GetStringAsync("https://store.steampowered.com/" + path, token); }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException) { return ""; }
        }
        var pages = await Task.WhenAll(
            Read($"api/appdetails?appids={id}&l=english&cc={cc}"),
            Read($"app/{id}/?l=english&cc={cc}"),
            Read($"recommended/morelike/app/{id}/?l=english&cc={cc}"));
        token.ThrowIfCancellationRequested();
        var media = ParseMedia(id, pages[0]);

        var browseIds = new List<uint> { id };
        var fallbackId = TryExtractBaseGameId(id, pages[0]);
        if (fallbackId == 0)
            fallbackId = await TryFindBaseAppIdAsync(id, pages[0], cc, token);
        if (fallbackId > 0 && fallbackId != id) browseIds.Add(fallbackId);

        var browseTask = SteamAssetBrowser.FetchAsync(browseIds, token);
        string baseJson = "";
        if (fallbackId > 0 && fallbackId != id && media is not null
            && (string.IsNullOrEmpty(media.Trailer) || media.Shots.Length == 0 || string.IsNullOrEmpty(media.Hero)))
        {
            baseJson = await Read($"api/appdetails?appids={fallbackId}&l=english&cc={cc}");
        }
        var browseAssets = await browseTask;

        if (media is not null)
        {
            var baseMedia = !string.IsNullOrEmpty(baseJson) ? ParseMedia(fallbackId, baseJson) : null;
            browseAssets.TryGetValue(id, out var selfAst);
            browseAssets.TryGetValue(fallbackId, out var baseAst);

            string Best(params string?[] choices) => choices.FirstOrDefault(s => !string.IsNullOrWhiteSpace(s)) ?? "";
            string PreferLibraryPortrait(params string?[] choices) =>
                choices.FirstOrDefault(s => !string.IsNullOrWhiteSpace(s) && s.Contains("library_600x900", StringComparison.OrdinalIgnoreCase) || (!string.IsNullOrWhiteSpace(s) && s.Contains("library_capsule", StringComparison.OrdinalIgnoreCase)))
                ?? Best(choices);

            var cleanCover = PreferLibraryPortrait(
                selfAst?.Poster,
                baseAst?.Poster,
                media.Header,
                baseMedia?.Header,
                media.Poster,
                media.Shots.FirstOrDefault());

            var cleanHero = Best(
                selfAst?.Hero is { Length: > 0 } h1 && h1.Contains("library_hero", StringComparison.OrdinalIgnoreCase) ? h1 : null,
                baseAst?.Hero is { Length: > 0 } h2 && h2.Contains("library_hero", StringComparison.OrdinalIgnoreCase) ? h2 : null,
                media.Shots.FirstOrDefault(),
                baseMedia?.Shots.FirstOrDefault(),
                selfAst?.Hero,
                baseAst?.Hero,
                media.Hero,
                baseMedia?.Hero,
                media.Header);

            media = media with
            {
                Trailer = Best(media.Trailer, baseMedia?.Trailer),
                Poster = Best(media.Poster, baseMedia?.Poster, media.Header, baseMedia?.Header),
                Hero = cleanHero,
                Header = Best(selfAst?.Header, media.Header, baseAst?.Header, baseMedia?.Header),
                Cover = cleanCover,
                Shots = media.Shots.Length > 0 ? media.Shots : (baseMedia?.Shots ?? Array.Empty<string>()),
                Description = !string.IsNullOrWhiteSpace(media.Description) ? media.Description : (baseMedia?.Description ?? "")
            };
        }
        return new { media, rating = ParseRating(pages[1]), related = ParseRelated(id, pages[2]) };
    }

    private static uint TryExtractBaseGameId(uint id, string text)
    {
        try
        {
            using var doc = JsonDocument.Parse(text);
            if (doc.RootElement.TryGetProperty(id.ToString(), out var entry)
                && entry.TryGetProperty("data", out var data)
                && data.TryGetProperty("fullgame", out var fullgame)
                && fullgame.TryGetProperty("appid", out var appEl))
            {
                var raw = appEl.ValueKind == JsonValueKind.String ? appEl.GetString() : appEl.ToString();
                if (uint.TryParse(raw, out var fullId) && fullId > 0) return fullId;
            }
        }
        catch { }
        return 0;
    }

    private static async Task<uint> TryFindBaseAppIdAsync(uint id, string text, string cc, CancellationToken token)
    {
        try
        {
            using var doc = JsonDocument.Parse(text);
            if (!doc.RootElement.TryGetProperty(id.ToString(), out var entry)
                || !entry.TryGetProperty("data", out var data)) return 0;
            var rawName = Field(data, "name");
            if (string.IsNullOrWhiteSpace(rawName)) return 0;
            var cleaned = Regex.Replace(rawName, @"\s*(?::|-)?\s*(?:Free\s+Starter\s+Pack|Starter\s+Pack|Demo|Trial|Prologue|Free\s+Trial)\s*$", "", RegexOptions.IgnoreCase).Trim();
            if (string.IsNullOrWhiteSpace(cleaned) || cleaned.Equals(rawName, StringComparison.OrdinalIgnoreCase)) return 0;
            var searchJson = await Client.GetStringAsync($"https://store.steampowered.com/api/storesearch/?term={Uri.EscapeDataString(cleaned)}&cc={cc}&l=english", token);
            using var sdoc = JsonDocument.Parse(searchJson);
            if (sdoc.RootElement.TryGetProperty("items", out var items) && items.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in items.EnumerateArray())
                {
                    if (item.TryGetProperty("id", out var idEl) && idEl.TryGetUInt32(out var candId) && candId > 0 && candId != id)
                        return candId;
                }
            }
        }
        catch { }
        return 0;
    }

    private static string Field(JsonElement item, string name) =>
        item.ValueKind == JsonValueKind.Object && item.TryGetProperty(name, out var value)
        && value.ValueKind == JsonValueKind.String ? value.GetString() ?? "" : "";

    private static string Asset(string value) =>
        Uri.TryCreate(value, UriKind.Absolute, out var url) && url.Scheme == "https" &&
        url.Host.EndsWith(".steamstatic.com", StringComparison.OrdinalIgnoreCase) ? url.AbsoluteUri : "";

    public static Media? ParseMedia(uint id, string text)
    {
        try
        {
            using var doc = JsonDocument.Parse(text);
            if (!doc.RootElement.TryGetProperty(id.ToString(), out var entry) || !entry.TryGetProperty("data", out var data)
                || data.ValueKind != JsonValueKind.Object) return null;
            var shots = new List<string>();
            if (data.TryGetProperty("screenshots", out var images) && images.ValueKind == JsonValueKind.Array)
                foreach (var shot in images.EnumerateArray())
                    if (Asset(Field(shot, "path_full")) is {Length: >0} path) shots.Add(path);
            string header = Asset(Field(data, "header_image"));
            string hero = Asset(Field(data, "background_raw"));
            if (hero == "") hero = Asset(Field(data, "background"));
            if (hero == "") hero = header;
            if (hero == "" && shots.Count > 0) hero = shots[0];

            string trailer = "", poster = header;
            if (data.TryGetProperty("movies", out var movies) && movies.ValueKind == JsonValueKind.Array)
                foreach (var movie in movies.EnumerateArray())
                {
                    trailer = Asset(Field(movie, "hls_h264"));
                    if (trailer == "" && movie.TryGetProperty("mp4", out var mp4)) trailer = Asset(Field(mp4,"max"));
                    if (trailer == "") continue;
                    if (Asset(Field(movie, "thumbnail")) is {Length: >0} thumb) poster = thumb;
                    break;
                }
            if (poster == "" && shots.Count > 0) poster = shots[0];
            string price = data.TryGetProperty("is_free", out var free) && free.ValueKind == JsonValueKind.True
                ? "Free to play" : data.TryGetProperty("price_overview", out var prices) ? Field(prices,"final_formatted") : "";
            return new(trailer, poster, shots.ToArray(), WebUtility.HtmlDecode(Field(data, "short_description")), price, hero, header);
        }
        catch (JsonException) { return null; }
    }

    public static Rating? ParseRating(string page)
    {
        var match = Regex.Match(page, @"(\d{1,3})% of the ([\d,]+) user reviews (in your language|for this game) are positive");
        if (!match.Success || !int.TryParse(match.Groups[2].Value.Replace(",", ""), out var count)) return null;
        var label = Regex.Match(page, @"class=""game_review_summary [^""]+""\s+itemprop=""description"">([^<]+)");
        return new(int.Parse(match.Groups[1].Value), count, WebUtility.HtmlDecode(label.Groups[1].Value),
            match.Groups[3].Value == "in your language");
    }

    public static List<Suggestion> ParseRelated(uint id, string page)
    {
        var results = new List<Suggestion>();
        foreach (var part in page.Split("class=\"similar_grid_item ").Skip(1))
        {
            var match = Regex.Match(part, @"href=""https://store\.steampowered\.com/app/(\d+)/([^/?""#]+)");
            if (!uint.TryParse(match.Groups[1].Value, out var app) || app == id || results.Any(x => x.Id == app)) continue;
            var name = Uri.UnescapeDataString(match.Groups[2].Value).Replace('_',' ').Trim();
            var img = Regex.Match(part, "img src=\"([^\"]+)\"").Groups[1].Value;
            var price = Regex.Match(part, @"class=""(?:discount_final_price|regular_price price)"">\s*([^<]+)").Groups[1].Value;
            results.Add(new(app, name, Asset(WebUtility.HtmlDecode(img)), WebUtility.HtmlDecode(price).Trim()));
            if (results.Count == 6) break;
        }
        return results;
    }
}


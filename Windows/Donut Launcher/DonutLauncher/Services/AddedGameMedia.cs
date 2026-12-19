using System;
using System.Linq;
using System.Net.Http;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace DonutLauncher.Services;

internal static class AddedGameMedia
{
    internal record Assets(string Poster, string Hero, string SteamId, SteamDetails.Media? Gallery, string Logo = "");
    static readonly HttpClient Client = new() { Timeout = TimeSpan.FromSeconds(10), MaxResponseContentBufferSize = 8000000 };
    static readonly SemaphoreSlim Slots = new(3);
    static async Task<JsonNode?> Read(string url)
    {
        try { return JsonNode.Parse(await Client.GetStringAsync(url)); }
        catch (Exception) { return null; }
    }

    internal static string SearchTitle(string title)
    {
        var name = Regex.Replace(title.Trim(), @"\.(exe|lnk)$", "", RegexOptions.IgnoreCase);
        if (name.Length is 0 or > 120 || name.IndexOfAny(new[]{'\\','/','@'})>=0) return "";
        return Regex.IsMatch(name, @"^Roblox\s*(?:Player(?:Beta|Launcher)?|-\s*Windows)?$",RegexOptions.IgnoreCase) ? "Roblox" : name;
    }

    internal static string EpicKey(string title) =>
        Regex.Replace(title.ToLowerInvariant(), @"[^\p{L}\p{Nd}]", "");

    static string EpicImage(JsonNode? value)
    {
        var url = value?.ToString() ?? "";
        return Regex.IsMatch(url, @"^https://cdn[0-9]*\.(epicgames\.com|unrealengine\.com)/[a-zA-Z0-9_./%~+-]+$") ? url : "";
    }

    static string ProductSlug(JsonObject offer) =>
        new[] { offer["productSlug"]?.ToString(), (offer["offerMappings"] as JsonArray)?.FirstOrDefault()?["pageSlug"]?.ToString() }
            .FirstOrDefault(x => !string.IsNullOrWhiteSpace(x))?.Split('/')[0] ?? "";

    internal static Assets? EpicAssets(string name, JsonArray offers, out string slug, out string offerId)
    {
        slug = offerId = "";
        var key = EpicKey(name);
        if (key.Length == 0) return null;
        foreach (var offer in offers.OfType<JsonObject>()
            .Where(o => EpicKey(o["title"]?.ToString() ?? "") == key)
            .OrderByDescending(o => o["offerType"]?.ToString() == "BASE_GAME"))
        {
            if (offer["keyImages"] is not JsonArray images) continue;
            string[] Images(string kind) => images.OfType<JsonObject>()
                .Where(i => i["type"]?.ToString() == kind).Select(i => EpicImage(i["url"]))
                .Where(url => url.Length > 0).Distinct().Take(10).ToArray();
            var poster = Images("OfferImageTall").FirstOrDefault() ?? Images("Thumbnail").FirstOrDefault();
            var hero = Images("OfferImageWide").FirstOrDefault() ?? Images("DieselStoreFrontWide").FirstOrDefault();
            var shots = Images("featuredMedia").Concat(Images("GalleryImage")).Distinct().Take(10).ToArray();
            hero ??= shots.FirstOrDefault();
            if (poster == null && hero == null) continue;
            slug = ProductSlug(offer);
            offerId = offer["id"]?.ToString() ?? "";
            return new(poster ?? hero!, hero ?? poster!, "", new("", hero ?? "", shots, "", ""), Images("ProductLogo").FirstOrDefault() ?? "");
        }
        return null;
    }

    internal static async Task<Assets?> EpicAsync(string name)
    {
        var clean = Regex.Replace(name, @"[???]", "").Trim();
        foreach (var term in new[] { clean, Regex.Split(clean, @"\s+[-??]\s+|: ")[0] }.Distinct())
        {
            if (term.Length < 2) continue;
            var data = await Read($"https://api.egdata.app/search/v2/search?title={Uri.EscapeDataString(term)}&limit=20");
            if (data?["offers"] is not JsonArray offers || EpicAssets(name, offers, out var slug, out var offerId) is not { } art) continue;
            if (art.Logo != "") return art;
            if (slug == "" && Regex.IsMatch(offerId, "^[a-f0-9]{32}$") &&
                await Read("https://api.egdata.app/offers/" + offerId) is JsonObject detail)
                slug = ProductSlug(detail);
            if (!Regex.IsMatch(slug, @"^[\w-]{1,120}$")) return art;
            var page = await Read("https://store-content.ak.epicgames.com/api/en-US/content/products/" + slug);
            if (page is JsonObject productPage && productPage["pages"] is JsonArray pages)
                foreach (var entry in pages.OfType<JsonObject>())
                {
                    if (entry["data"] is not JsonObject content || content["hero"] is not JsonObject banner || banner["logoImage"] is not JsonObject image) continue;
                    var logo = EpicImage(image["src"]);
                    if (logo != "") return art with { Logo = logo };
                }
            return art;
        }
        return null;
    }

    internal static Assets? GogAssets(JsonObject game)
    {
        string Image(string key)
        {
            if (game[key] is not JsonObject image) return "";
            var url = image["url_format"]?.ToString().Replace("{formatter}", "").Replace("{ext}", "webp") ?? "";
            return Regex.IsMatch(url, @"^https://images\.gog\.com/[a-f0-9]{64}\.webp\?namespace=gamesdb$") ? url : "";
        }
        var poster = Image("vertical_cover");
        var hero = Image("background");
        var logo = Image("logo");
        if (poster == "" || hero == "") return null;
        return new(poster, hero, "", null, logo == Image("cover") || logo == poster ? "" : logo);
    }

    internal static async Task<Assets?> FindAsync(string title, bool epic = false, string? xboxProduct = null, string? gogProduct = null)
    {
        var name = SearchTitle(title);
        if (name=="") return null;
        await Slots.WaitAsync();
        try
        {
            if (epic && await EpicAsync(name) is { } art) return art;
            if (ulong.TryParse(gogProduct, out var gogId) && gogId > 0 &&
                await Read($"https://gamesdb.gog.com/platforms/gog/external_releases/{gogId}") is JsonObject release &&
                release["game"] is JsonObject game && GogAssets(game) is { } gog) return gog;
            var q = Uri.EscapeDataString(name);
            var product = "9PMF91N3LZ3M";
            if (xboxProduct != null && Regex.IsMatch(xboxProduct, "^[A-Z0-9]{12}$"))
            {
                var direct = await MicrosoftArt(xboxProduct, name);
                if (direct != null && direct.Poster.Length > 0) return direct;
            }
            if (name!="Roblox")
            {
                var steam = await Read($"https://store.steampowered.com/api/storesearch/?term={q}&l=english&cc=us");
                var item = steam?["items"]?.AsArray().FirstOrDefault(x=>x?["type"]?.ToString()=="app" && StoreOffers.Matches(name,x["name"]?.ToString()));
                if (uint.TryParse(item?["id"]?.ToString(),out var id) && id>0)
                {
                    var prefix=$"https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{id}/";
                    string steamPoster = prefix + "library_600x900_2x.jpg";
                    string steamHero = prefix + "library_hero.jpg";
                    SteamDetails.Media? gallery = null;
                    try
                    {
                        var browseTask = SteamAssetBrowser.FetchAsync(new[] { id }, CancellationToken.None);
                        var appJson = await Client.GetStringAsync($"https://store.steampowered.com/api/appdetails?appids={id}&l=english&cc=us");
                        var browse = await browseTask;
                        browse.TryGetValue(id, out var ast);
                        gallery = SteamDetails.ParseMedia(id, appJson);
                        if (ast is not null)
                        {
                            if (!string.IsNullOrEmpty(ast.Poster)) steamPoster = ast.Poster;
                            if (!string.IsNullOrEmpty(ast.Hero)) steamHero = ast.Hero;
                        }
                        else if (gallery is not null)
                        {
                            if (!string.IsNullOrEmpty(gallery.Header)) steamPoster = gallery.Header;
                            if (!string.IsNullOrEmpty(gallery.Hero)) steamHero = gallery.Hero;
                        }
                    }
                    catch { }
                    return new(steamPoster, steamHero, id.ToString(), gallery);
                }
                var ms = await Read($"https://storeedgefd.dsx.mp.microsoft.com/v9.0/search?market=US&locale=en-US&query={q}&productFamilyNames=Games");
                product=ms?["Payload"]?["SearchResults"]?.AsArray().FirstOrDefault(x=>StoreOffers.Matches(name,x?["Title"]?.ToString()))?["ProductId"]?.ToString() ?? "";
                if (!Regex.IsMatch(product,"^[A-Z0-9]{12}$")) return null;
            }
            return await MicrosoftArt(product, name);
        }
        finally { Slots.Release(); }
    }

    private static async Task<Assets?> MicrosoftArt(string product, string name)
    {
            var data = await Read($"https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds={product}&market=US&languages=en-us");
            var info=data?["Products"]?[0]?["LocalizedProperties"]?[0];
            if(info?["Images"] is not JsonArray images) return null;
            string[] Art(string kind) => images.Where(x=>x?["ImagePurpose"]?.ToString()==kind)
                .Select(x=>x!["Uri"]?.ToString()??"").Select(s=>s.StartsWith("//")?"https:"+s:s)
                .Where(s=>Regex.IsMatch(s,@"^https://store-images\.s-microsoft\.com/image/[\w.-]+$"))
                .Distinct().Take(10).ToArray();
            var shots=Art("Screenshot");
            var hero=Art("SuperHeroArt").FirstOrDefault()??Art("Hero").FirstOrDefault()??shots.FirstOrDefault()??"";
            var poster=Art("Poster").FirstOrDefault()??Art("BoxArt").FirstOrDefault()??hero;
            var video=info["CMSVideos"]?.AsArray().FirstOrDefault()?["HLS"]?.ToString()??"";
            if(!Regex.IsMatch(video,@"^https://cdn-dynmedia-\d+\.microsoft\.com/")) video="";
            // Direct MP4 avoids cross-origin streaming restrictions in WebView2.
            if(name=="Roblox") video="https://vulcan.dl.playstation.net/img/rnd/202606/0821/350b1d55c452ae8987c5403a3ec1673266bfda9d1118c1da.mp4";
            return new(poster,hero,"",new(video,hero,shots,info["ShortDescription"]?.ToString()??"",""),
                Art("Logo").FirstOrDefault() ?? "");
    }
}

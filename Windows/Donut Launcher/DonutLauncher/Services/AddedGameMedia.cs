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
    internal record Assets(string Poster, string Hero, string SteamId, SteamDetails.Media? Gallery);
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

    internal static async Task<Assets?> FindAsync(string title)
    {
        var name = SearchTitle(title);
        if (name=="") return null;
        await Slots.WaitAsync();
        try
        {
            var q = Uri.EscapeDataString(name);
            var product = "9PMF91N3LZ3M";
            if (name!="Roblox")
            {
                var steam = await Read($"https://store.steampowered.com/api/storesearch/?term={q}&l=english&cc=us");
                var item = steam?["items"]?.AsArray().FirstOrDefault(x=>x?["type"]?.ToString()=="app" && StoreOffers.Matches(name,x["name"]?.ToString()))
                    ?? steam?["items"]?.AsArray().FirstOrDefault(x => x?["type"]?.ToString() == "app");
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
            return new(poster,hero,"",new(video,hero,shots,info["ShortDescription"]?.ToString()??"",""));
        }
        finally { Slots.Release(); }
    }
}

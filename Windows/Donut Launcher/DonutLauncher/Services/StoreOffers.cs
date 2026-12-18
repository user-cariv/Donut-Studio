using System;
using System.Threading;
using System.Threading.Tasks;
using System.Linq;
using System.Globalization;
using System.Net.Http;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace DonutLauncher.Services;

internal static class StoreOffers
{
    static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(9) };
    internal record Offer(string Store, decimal Amount, string Currency, string Url, decimal? Local = null);
    internal record Result(Offer[] Offers, string Currency, string SteamId, string[] Failed);

    internal static string Country(string? saved)
    {
        if (string.IsNullOrWhiteSpace(saved))
        {
            try { saved = Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Control Panel\International\Geo","Name",null) as string; }
            catch (Exception) { }
        }
        return (saved is { Length: 2 } ? saved : RegionInfo.CurrentRegion.TwoLetterISORegionName).ToLowerInvariant();
    }

    // Epic reports minor units for the settlement currency. Steam always uses hundredths.
    internal static decimal EpicAmount(decimal amount, string code) => code switch
    {
        "JPY" or "KRW" or "VND" or "CLP" or "ISK" or "PYG" or "XAF" or "XOF" or "XPF" or "UGX" or "RWF" or "BIF" or "DJF" or "GNF" or "KMF" or "VUV" => amount,
        "BHD" or "JOD" or "KWD" or "OMR" or "TND" or "IQD" or "LYD" => amount / 1000m,
        _ => amount / 100m
    };

    internal static bool Matches(string title, string? candidate)
    {
        static string Key(string s) => Regex.Replace(Regex.Replace(s.ToLowerInvariant(),
            @"\s+standard edition$", ""), @"[^\p{L}\p{N}]", "");
        return candidate != null && Key(title).Length > 0 && Key(title) == Key(candidate);
    }

    static decimal Amount(JsonNode? n) => decimal.Parse(n!.ToString(),CultureInfo.InvariantCulture);
    static async Task<JsonNode> Get(string url, CancellationToken ct) =>
        JsonNode.Parse(await Http.GetStringAsync(url, ct))!;

    internal static (string Country, string Currency) ResolveCurrency(string? country)
    {
        var cc = Regex.IsMatch(country ?? "", "^[a-zA-Z]{2}$") ? country!.ToUpperInvariant() : "US";
        try { return (cc, new RegionInfo(cc).ISOCurrencySymbol); }
        catch (ArgumentException) { return ("US", "USD"); }
    }

    internal static async Task<Result> LoadAsync(string store, string id, string title, string country, CancellationToken ct)
    {
        if (!Regex.IsMatch(country,"^[a-zA-Z]{2}$") || title.Length is 0 or > 200) throw new ArgumentException();
        var (cc, currency) = ResolveCurrency(country);
        var q = Uri.EscapeDataString(title.Replace("®","").Replace("™",""));
        var steamId = "";
        var failed = new System.Collections.Concurrent.ConcurrentBag<string>();
        async Task<Offer?> Steam()
        {
            var app = id;
            if (store != "steam")
            {
                var search = await Get($"https://store.steampowered.com/api/storesearch/?term={q}&cc={cc}&l=english",ct);
                app = search["items"]!.AsArray().FirstOrDefault(x => Matches(title,x?["name"]?.ToString()))?["id"]?.ToString() ?? "";
            }
            if (!Regex.IsMatch(app,@"^[1-9][0-9]{0,9}$")) return null;
            var data = (await Get($"https://store.steampowered.com/api/appdetails?appids={app}&cc={cc}&l=english",ct))[app]?["data"];
            if (data?["type"]?.ToString() != "game" || (store!="steam" && !Matches(title,data["name"]?.ToString()))) return null;
            steamId = app;
            var url = $"https://store.steampowered.com/app/{app}/?cc={cc}";
            if (data["price_overview"] is JsonNode price)
                return new("steam",Amount(price["final"])/100,price["currency"]!.ToString(),url);
            return data["is_free"]?.GetValue<bool>() == true ? new("steam",0,currency,url) : null;
        }
        async Task<Offer?> Gog()
        {
            var data = await Get($"https://catalog.gog.com/v1/catalog?query={q}&countryCode={cc}&currencyCode={currency}&locale=en-US",ct);
            var game = data["products"]!.AsArray().FirstOrDefault(x => store=="gog" ? x?["slug"]?.ToString()==id : Matches(title,x?["title"]?.ToString()));
            var slug = game?["slug"]?.ToString();
            if (game?["price"]?["finalMoney"] is not JsonNode p || !Regex.IsMatch(slug??"","^[a-z0-9_-]+$")) return null;
            return new("gog",Amount(p["amount"]),p["currency"]!.ToString(),"https://www.gog.com/en/game/"+slug);
        }
        async Task<Offer?> Epic()
        {
            var data = await Get($"https://api.egdata.app/search/v2/search?title={q}&limit=20",ct);
            var key = data["offers"]!.AsArray().FirstOrDefault(x => x?["offerType"]?.ToString()=="BASE_GAME" && Matches(title,x["title"]?.ToString()))?["id"]?.ToString();
            if (!Regex.IsMatch(key??"","^[a-f0-9]{32}$")) return null;
            var url = "https://api.egdata.app/offers/"+key;
            var pair = await Task.WhenAll(Get(url,ct),Get(url+"/price?country="+cc,ct));
            var slug = pair[0]["productSlug"]?.ToString() ?? pair[0]["offerMappings"]?.AsArray().FirstOrDefault()?["pageSlug"]?.ToString();
            var row = pair[1];
            if (!Regex.IsMatch(slug??"","^[a-zA-Z0-9_-]+$") || row["country"]?.ToString()!=cc || row["offerId"]?.ToString()!=key || row["price"] is not JsonNode p) return null;
            var code = p["currencyCode"]!.ToString();
            return new("epic",EpicAmount(Amount(p["discountPrice"]),code),code,"https://store.epicgames.com/en-US/p/"+slug);
        }
        async Task<Offer?> Xbox()
        {
            var data = await Get($"https://storeedgefd.dsx.mp.microsoft.com/v9.0/search?market={cc}&locale=en-US&query={q}&productFamilyNames=Games",ct);
            var key = data["Payload"]?["SearchResults"]?.AsArray().FirstOrDefault(x => Matches(title,x?["Title"]?.ToString()))?["ProductId"]?.ToString();
            if (!Regex.IsMatch(key??"","^[A-Z0-9]{12}$")) return null;
            var product = (await Get($"https://displaycatalog.mp.microsoft.com/v7.0/products?bigIds={key}&market={cc}&languages=en-{cc},en-us",ct))["Products"]?[0];
            foreach (var sku in product!["DisplaySkuAvailabilities"]!.AsArray())
            foreach (var a in sku!["Availabilities"]!.AsArray())
            {
                var actions = a!["Actions"]!.AsArray();
                if (!actions.Any(x=>x?.ToString()=="Purchase") || !actions.Any(x=>x?.ToString()=="Browse")) continue;
                if (a["Conditions"]?["ClientConditions"]?["AllowedPlatforms"]?.AsArray().Any(x=>x?["PlatformName"]?.ToString()=="Windows.Desktop")!=true) continue;
                if (a["OrderManagementData"]?["Price"] is JsonNode p && p["ListPrice"]!=null)
                    return new("xbox",Amount(p["ListPrice"]),p["CurrencyCode"]!.ToString(),$"https://www.xbox.com/en-{cc}/games/store/p/{key}");
            }
            return null;
        }
        async Task<Offer?> Check(string name,Func<Task<Offer?>> get)
        {
            try { return await get(); }
            catch (Exception) when (!ct.IsCancellationRequested) { failed.Add(name); return null; }
        }
        var rows = (await Task.WhenAll(Check("steam",Steam),Check("gog",Gog),Check("epic",Epic),Check("xbox",Xbox)))
            .OfType<Offer>().Where(x=>x.Amount>=0 && Regex.IsMatch(x.Currency,"^[A-Z]{3}$")).ToArray();
        JsonNode? rates = null;
        if (rows.Any(x=>x.Amount>0 && x.Currency!=currency))
        {
            try { rates = (await Get("https://open.er-api.com/v6/latest/USD",ct))["rates"]; }
            catch (Exception) when (!ct.IsCancellationRequested) { }
        }
        decimal? Local(Offer x) => x.Currency==currency || x.Amount==0 ? x.Amount :
            rates?[x.Currency] is JsonNode from && rates[currency] is JsonNode to && Amount(from)>0 ? x.Amount*Amount(to)/Amount(from) : null;
        return new(rows.Select(x=>x with { Local=Local(x) }).OrderBy(x=>x.Local??decimal.MaxValue).ToArray(),currency,steamId,failed.ToArray());
    }
}

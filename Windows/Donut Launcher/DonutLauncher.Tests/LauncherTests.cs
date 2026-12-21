using System;
using System.IO;
using System.Linq;
using DonutLauncher.Services;
using Xunit;

namespace DonutLauncher.Tests;

public sealed class LauncherTests
{
    [Theory]
    [InlineData(GameStore.Steam, "990080", true)]
    [InlineData(GameStore.Epic, "game:catalog", true)]
    [InlineData(GameStore.Custom, "custom", false)]
    [InlineData(GameStore.Steam, "invalid", false)]
    [InlineData(GameStore.GOG, "123", false)]
    public void MissingDirectGameUsesValidStoreOrNeedsRelinking(GameStore store, string id, bool fallback)
    {
        var game = new GameEntry { Store = store, StoreId = id, PreferDirectLaunch = true,
            ExecutablePath = Path.Combine(Path.GetTempPath(), Guid.NewGuid() + ".exe") };
        Assert.False(GameAssistant.HasLaunchFile(game));
        Assert.Equal(fallback, GameAssistant.UseStoreLaunch(game));
        game.ExecutablePath = Environment.ProcessPath!;
        Assert.True(GameAssistant.HasLaunchFile(game));
        Assert.False(GameAssistant.UseStoreLaunch(game));
    }

    [Theory]
    [InlineData("https://example.org/chat?q=123")]
    [InlineData("http://example.net")]
    public void ChatOpensWebLinks(string url) => Assert.True(MainWindow.ChatWebUri(url).IsAbsoluteUri);

    [Theory]
    [InlineData("file:///C:/Tools/example.exe")]
    [InlineData("javascript:alert(1)")]
    [InlineData("https://name@example.org")]
    public void RejectOtherChatLinks(string url) => Assert.Throws<InvalidDataException>(() => MainWindow.ChatWebUri(url));

    [Fact]
    public void GifImportUsesOnlyMediaHosts()
    {
        Assert.Equal("media.giphy.com",MainWindow.ChatGifUri("https://giphy.com/gifs/example-abcdefgh").Host);
        Assert.Equal("media.tenor.com",MainWindow.ChatGifUri("https://media.tenor.com/a/test.gif").Host);
        Assert.Throws<InvalidDataException>(()=>MainWindow.ChatGifUri("https://media.tenor.com.example.org/a.gif"));
        Assert.Throws<InvalidDataException>(()=>MainWindow.ChatGifUri("http://media.giphy.com/a.gif"));
    }

    [Theory]
    [InlineData("89504E470D0A1A0A00000000",".png")]
    [InlineData("FFD8FFE000104A4649460001",".jpg")]
    [InlineData("474946383961010001008000",".gif")]
    [InlineData("524946460000000057454250",".webp")]
    public void ImageDownloadUsesActualFormat(string hex,string extension)
        => Assert.Equal(extension, MainWindow.ChatImageExtension(Convert.FromHexString(hex)));

    [Fact]
    public void ImageDownloadRejectsOtherFiles()
    {
        Assert.Throws<InvalidDataException>(() => MainWindow.ChatImageExtension(new byte[16]));
        Assert.Throws<InvalidDataException>(() => MainWindow.ChatImageExtension(new byte[3145729]));
    }

    [Fact]
    public void MyGamesRequiresAnExplicitExecutable()
    {
        var g = new GameEntry { Store = GameStore.Custom, Id = "custom:downloads", StoreId = "Downloads", ExecutablePath = Environment.ProcessPath! };
        Assert.False(StoreScanner.ExplicitGame(g));
        g.Id = "custom:deadbeef";
        Assert.True(StoreScanner.ExplicitGame(g));
        g.StoreId = "deadbeef";
        Assert.False(StoreScanner.ExplicitGame(g));
        Assert.False(StoreScanner.IsGameExe(typeof(LauncherTests).Assembly.Location));
        Assert.False(StoreScanner.IsGameExe(""));
    }

    [Theory]
    [InlineData("Bottom left","Top left")]
    [InlineData("Bottom right","Top right")]
    [InlineData("Top right","Top right")]
    [InlineData("Top left","Top left")]
    public void BenchmarkCornerStaysAtTop(string saved,string expected)
    {
        var settings=new OverlayOptions{Corner=saved};
        Assert.Equal(expected,settings.Corner);
        Assert.False(settings.Change("corner","Bottom left"));
        Assert.True(settings.Change("corner","Top right"));
        Assert.Equal("Top right",settings.Corner);
    }

    [Theory]
    [InlineData("epic")]
    [InlineData("xbox")]
    public void AutomaticPurchaseSyncPreservesEarlierGamesAndSkipsEmptyResponses(string store)
    {
        var profile = new LinkedStoreProfile { Store = store, Name = "Alex", Library = new() { ["prior"] = "Earlier" } };
        Assert.Null(StoreAuthWindow.PurchaseSync(store, "", new(), profile));
        var result = StoreAuthWindow.PurchaseSync(store, "alex@example.invalid", new() { ["New Game"] = "9ABCDEFGHIJK" }, profile)!;
        Assert.Equal("Alex", result.AccountName);
        Assert.True(MainWindow.MatchesSource(profile, result));
        MainWindow.UpdateLibrary(profile, result);
        MainWindow.UpdateLibrary(profile, result);
        Assert.Equal(2, profile.Library.Count);
        Assert.Contains("Earlier", profile.Library.Values);
        Assert.Contains("New Game", profile.Library.Values);
    }

    [Fact]
    public void StoreSessionsSeparateOwnersProfilesAndProviders()
    {
        var path = MainWindow.SessionFolder("a", "steam", "1");
        Assert.NotEqual(path, MainWindow.SessionFolder("b", "steam", "1"));
        Assert.NotEqual(path, MainWindow.SessionFolder("a", "steam", "2"));
        Assert.NotEqual(path, MainWindow.SessionFolder("a", "epic", "1"));
        Assert.False(MainWindow.MatchesSource(new() { Store="steam", AccountId="123" },
            new() { Store="steam", AccountId="456" }));
        Assert.False(MainWindow.MatchesSource(new() { Store="epic", Name="Old", BrowserPartition="saved", Library=new() { ["id"]="Game" } },
            new() { Store="epic", AccountName="Other" }));
    }

    [Fact]
    public void EpicArtworkMatchesEditionAndRejectsUntrustedImages()
    {
        var offers = System.Text.Json.Nodes.JsonNode.Parse("""
        [{"title":"Rocket League Sideswipe","keyImages":[{"type":"Thumbnail","url":"https://cdn1.epicgames.com/wrong.jpg"}]},
         {"title":"Rocket League?","productSlug":"rocket-league","keyImages":[
         {"type":"OfferImageTall","url":"https://cdn1.epicgames.com.evil.test/fake.jpg"},
         {"type":"OfferImageTall","url":"https://cdn1.epicgames.com/tall.jpg"},
         {"type":"OfferImageWide","url":"https://cdn2.unrealengine.com/wide.jpg"},
         {"type":"ProductLogo","url":"https://cdn2.unrealengine.com/logo.png"}]}]
        """)!.AsArray();
        var art = AddedGameMedia.EpicAssets("Rocket League", offers, out var slug, out _);
        Assert.Equal("rocket-league", slug);
        Assert.Equal("https://cdn1.epicgames.com/tall.jpg", art!.Poster);
        Assert.Equal("https://cdn2.unrealengine.com/wide.jpg", art.Hero);
        Assert.Equal("https://cdn2.unrealengine.com/logo.png", art.Logo);
        Assert.Null(AddedGameMedia.EpicAssets("Rocket League Deluxe", offers, out _, out _));
    }
    [Theory]
    [InlineData("xbox", GameStore.Xbox)]
    [InlineData("epic", GameStore.Epic)]
    public void ReviewedLibrarySurvivesRescanAndMergesLocalInstalls(string store, GameStore kind)
    {
        var list = StoreAuthWindow.ReviewedGames(store, "Game One\r\nGame Two\nGAME ONE\n\n", new() { ["Game Two"] = "9ABCDEFGHIJK" });
        Assert.Equal(2, list.Count);
        var profile = new LinkedStoreProfile { Store = store };
        MainWindow.UpdateLibrary(profile, new StoreAuthSyncResult { Store = store, ImportedGames = list });
        var installed = new GameEntry { Id = store + ":local", StoreId = "LocalApp", Title = "Game One?", Store = kind,
            InstallPath = Path.GetTempPath(), Favorite = true };
        var games = list.ToDictionary(g => g.Id);
        games.Add(installed.Id, installed);
        StoreScanner.ApplyLibrary(games, profile);
        Assert.Equal(2, games.Count);
        Assert.True(installed.OwnedByAccount && installed.Favorite);
        var other = Assert.Single(games.Values, g => !StoreScanner.Installed(g));
        Assert.Equal("Game Two", other.Title);
        Assert.True(other.OwnedByAccount);
        if (store == "xbox") Assert.Equal("9ABCDEFGHIJK", other.StoreId);
        var saved = System.Text.Json.JsonSerializer.Serialize(profile);
        var loaded = System.Text.Json.JsonSerializer.Deserialize<LinkedStoreProfile>(saved)!;
        games.Clear();
        StoreScanner.ApplyLibrary(games, loaded);
        Assert.Equal(2, games.Count);
        StoreScanner.ApplyLibrary(games, new LinkedStoreProfile { Store = store, Library = new() { ["new-game"] = "Game Three" } });
        Assert.Equal("Game Three", Assert.Single(games.Values).Title);
    }

    [Theory]
    [InlineData("PdpTile-steam:1677740", null)]
    [InlineData("PdpTile-epic:GameName", null)]
    [InlineData("PdpTile-9abcdefghijk", "9ABCDEFGHIJK")]
    [InlineData("NavItem_Button", null)]
    public void XboxLibraryIgnoresExternalStoresAndNonGameControls(string value, string? expected)
        => Assert.Equal(expected, XboxLibrary.ProductId(value));

    [Fact]
    public void EpicLibraryExportKeepsLaunchIdsWithoutImportingDlc()
    {
        var source = StoreAuthWindow.EpicExport("""
        [{"app_name":"RealEpicAppId","app_title":"Game Title","dlcs":[{"app_name":"bonus","app_title":"Bonus"}]}]
        """);
        var game = Assert.Single(StoreAuthWindow.ReviewedGames("epic", "Game Title", source));
        Assert.Single(source);
        Assert.Equal("RealEpicAppId", game.StoreId);
        Assert.Equal("epic:realepicappid", game.Id);
    }

    [Fact]
    public void PartialImportsKeepEarlierPurchasesAndFullImportsReplaceThem()
    {
        var profile = new LinkedStoreProfile { Store = "xbox", Library = new() { ["9ABCDEFGHIJK"] = "Original" } };
        var games = StoreAuthWindow.ReviewedGames("xbox", "Original\nAnother", new());
        MainWindow.UpdateLibrary(profile, new StoreAuthSyncResult { Store = "xbox", ImportedGames = games });
        Assert.Equal(2, profile.Library.Count);
        Assert.True(profile.Library.ContainsKey("9ABCDEFGHIJK"));
        MainWindow.UpdateLibrary(profile, new StoreAuthSyncResult { Store = "xbox" });
        Assert.Equal(2, profile.Library.Count);
        MainWindow.UpdateLibrary(profile, new StoreAuthSyncResult { Store = "xbox", ImportedGames = new() { games[1] }, Complete = true });
        Assert.Equal("Another", Assert.Single(profile.Library).Value);
    }

    [Fact]
    public void IncompleteSteamLookupKeepsPreviouslyResolvedOwnedLicensesOnly()
    {
        var profile = new LinkedStoreProfile { Store = "steam", Library = new() { ["10"] = "Old", ["11"] = "Refund" } };
        MainWindow.UpdateLibrary(profile, new StoreAuthSyncResult
        {
            Store = "steam", OwnedIds = new() { "10", "12" },
            ImportedGames = new() { new GameEntry { StoreId = "12", Title = "New" } }
        });
        Assert.Equal("Old", profile.Library["10"]);
        Assert.Equal("New", profile.Library["12"]);
        Assert.False(profile.Library.ContainsKey("11"));
    }

    [Fact]
    public void AccountSessionFilesAreIndependentPerProduct()
    {
        var products = new[] { "convert", "island", "boost", "ad-blocker", "launcher" };
        var files = products.Select(product => Donut.Analytics.DonutAccountSession.SessionFileFor(product)).ToArray();
        Assert.Equal(products.Length, files.Distinct(StringComparer.OrdinalIgnoreCase).Count());
        Assert.All(files, file => Assert.NotEqual("account.dat", Path.GetFileName(file)));
    }

    [Theory]
    [InlineData("Roblox Player", "Roblox")]
    [InlineData("RobloxPlayerBeta.exe", "Roblox")]
    [InlineData("Roblox Studio", "Roblox Studio")]
    [InlineData("Apex Legends.lnk", "Apex Legends")]
    [InlineData(@"C:\Users\private\game.exe", "")]
    public void AddedGameLookupUsesOnlyGameTitles(string title, string key)
    {
        Assert.Equal(key, AddedGameMedia.SearchTitle(title));
    }

    [Fact]
    public void RegionalOfferMatchingHonorsOverridesAndEditions()
    {
        Assert.Equal(2633m, StoreOffers.EpicAmount(2633m, "JPY"));
        Assert.Equal(961.50m, StoreOffers.EpicAmount(96150m, "INR"));
        Assert.Equal("jp", StoreOffers.Country("JP"));
        Assert.True(StoreOffers.Matches("Forza Horizon 5", "Forza Horizon 5 Standard Edition"));
        Assert.True(StoreOffers.Matches("Cyberpunk® 2077", "Cyberpunk 2077"));
        Assert.False(StoreOffers.Matches("Cyberpunk 2077", "Cyberpunk 2077 Ultimate Edition"));
        Assert.False(StoreOffers.Matches("Forza Horizon 5", "Forza Horizon 5 Premium Add-ons Bundle"));
    }

    [Fact]
    public void DetailsUseLiveMediaAndRejectMissingOrUntrustedUrls()
    {
        var media = SteamDetails.ParseMedia(123, """
            {"123":{"data":{"is_free":true,"movies":[{"hls_h264":"https://video.steamstatic.com/test.m3u8"}],
            "screenshots":[{"path_full":"https://shared.fastly.steamstatic.com/test.jpg"},{"path_full":"https://notsteamstatic.com/file"}]}}}
            """);
        Assert.NotNull(media);
        Assert.Single(media!.Shots);
        Assert.EndsWith(".m3u8", media.Trailer);
        Assert.Equal("Free to play", media.Price);
        Assert.Null(SteamDetails.ParseMedia(123, "unavailable"));
        Assert.Null(SteamDetails.ParseMedia(456, """{"123":{"success":false}}"""));
    }

    [Fact]
    public void RatingsExcludeRecentOnlySummaryAndRelatedLinksExcludeCurrentGame()
    {
        Assert.Null(SteamDetails.ParseRating("90% of the 12 user reviews in the last 30 days are positive"));
        var rating = SteamDetails.ParseRating("83% of the 34,036 user reviews in your language are positive");
        Assert.Equal(34036, rating!.Count);
        Assert.True(rating.English);
        var related = SteamDetails.ParseRelated(123, """
            <div class="similar_grid_item "><a href="https://store.steampowered.com/app/123/Self/"></a></div>
            <div class="similar_grid_item "><a href="https://store.steampowered.com/app/456/New_Game/"></a></div>
            """);
        Assert.Equal("New Game", Assert.Single(related).Name);
    }

    [Fact]
    public void PublishedAssemblyContainsCurrentInterface()
    {
        using var stream = typeof(MainWindow).Assembly.GetManifestResourceStream("DonutLauncher.Home");
        Assert.NotNull(stream);
        using var reader = new StreamReader(stream!);
        var html = reader.ReadToEnd();
        Assert.Contains("function liveShop", html);
        Assert.Contains("state.games.filter(g=>!g.localOnly)", html);
        Assert.Contains("Install via Steam", html);
    }

    [Fact]
    public void CatalogReadsGamesOutsideLocalMetadata()
    {
        var steam = ShopCatalog.Parse("steam", System.Text.Json.JsonSerializer.Serialize(new {
            total_count = 67,
            results_html = "<a data-ds-appid=\"444444\"><img src=\"https://shared.fastly.steamstatic.com/t.jpg\"><span class=\"title\">Test &amp; Play</span><div class=\"discount_pct\">-50%</div><div class=\"discount_final_price\">$9.99</div></a>"
        }), 1);
        Assert.True(steam.More);
        var sItem = Assert.Single(steam.Items);
        Assert.Equal("Test & Play", sItem.Name);
        Assert.Equal("$9.99", sItem.Price);
        Assert.Equal("-50%", sItem.Discount);
        var gog = ShopCatalog.Parse("gog", """
            {"pages":1,"products":[{"slug":"another_game","title":"Another Game","price":{"final":"$14.99","discount":"-25%"}}]}
            """, 1);
        Assert.False(gog.More);
        var gItem = Assert.Single(gog.Items);
        Assert.Equal("https://www.gog.com/en/game/another_game", gItem.Url);
        Assert.Equal("$14.99", gItem.Price);
        Assert.Equal("-25%", gItem.Discount);
    }

    [Fact]
    public void VerifiedLibrary_ReplacesHistoryAndKeepsInstalledFiles()
    {
        var games = new System.Collections.Generic.Dictionary<string, GameEntry>();
        void Add(string id, GameStore store, string path = "") {
            games[id] = new GameEntry { Id = id, Store = store, StoreId = id.Split(':')[1],
                Title = id, InstallPath = path, OwnedByAccount = true };
        }
        Add("steam:12", GameStore.Steam);
        Add("steam:11", GameStore.Steam, Path.GetTempPath());
        Add("gog:12", GameStore.GOG);
        var source = new LinkedStoreProfile { Store = "steam" };
        StoreScanner.ApplyLibrary(games, source);
        Assert.True(games.ContainsKey("steam:12"));
        source.Library = new() { ["730"] = "Counter-Strike 2" };
        StoreScanner.ApplyLibrary(games, source);
        Assert.False(games.ContainsKey("steam:12"));
        Assert.True(games["steam:730"].OwnedByAccount);
        Assert.True(games["gog:12"].OwnedByAccount);
        Assert.False(games["steam:11"].OwnedByAccount);
        Assert.Equal(Path.GetTempPath(), games["steam:11"].InstallPath);
        source.Library.Clear();
        StoreScanner.ApplyLibrary(games, source);
        Assert.False(games.ContainsKey("steam:730"));
    }

    [Fact]
    public void IncompleteSteamDownload_IsNotInstalled()
    {
        const string manifest = """
        "appid" "730"
        "name" "Counter-Strike 2"
        "installdir" "cs2"
        "StateFlags" "1026"
        """;
        Assert.Null(StoreScanner.ParseAppManifest(manifest, Path.GetTempPath()));
    }

    [Fact]
    public void ParseLibraryFoldersVdf_ExtractsAllPaths()
    {
        const string sample = """
        "libraryfolders"
        {
            "0"
            {
                "path"      "C:\\Program Files (x86)\\Steam"
            }
            "1"
            {
                "path"      "D:\\SteamLibrary"
            }
        }
        """;

        var paths = StoreScanner.ParseLibraryFoldersVdf(sample).ToList();

        Assert.Equal(2, paths.Count);
        Assert.Contains("C:\\Program Files (x86)\\Steam", paths);
        Assert.Contains("D:\\SteamLibrary", paths);
    }

    [Fact]
    public void ParseAppManifest_ParsesSteamGame()
    {
        const string acf = """
        "AppState"
        {
            "appid"         "1245620"
            "name"          "ELDEN RING"
            "installdir"    "ELDEN RING"
            "SizeOnDisk"    "53687091200"
        }
        """;

        var game = StoreScanner.ParseAppManifest(acf, "D:\\SteamLibrary\\steamapps");

        Assert.NotNull(game);
        Assert.Equal("steam:1245620", game!.Id);
        Assert.Equal(GameStore.Steam, game.Store);
        Assert.Equal("ELDEN RING", game.Title);
        Assert.Equal("1245620", game.StoreId);
        Assert.Equal(53687091200L, game.SizeBytes);
        Assert.Equal("D:\\SteamLibrary\\steamapps\\common\\ELDEN RING", game.InstallPath);
    }

    [Fact]
    public void ParseEpicManifest_ParsesInstalledGame()
    {
        const string json = """
        {
          "DisplayName": "Alan Wake 2",
          "CatalogItemId": "cat123",
          "AppName": "aw2app",
          "InstallLocation": "D:\\Epic\\AlanWake2",
          "LaunchExecutable": "AlanWake2.exe",
          "InstallSize": 85899345920
        }
        """;

        var game = StoreScanner.ParseEpicManifest(json);

        Assert.NotNull(game);
        Assert.Equal("epic:aw2app", game!.Id);
        Assert.Equal(GameStore.Epic, game.Store);
        Assert.Equal("Alan Wake 2", game.Title);
        Assert.Equal("D:\\Epic\\AlanWake2\\AlanWake2.exe", game.ExecutablePath);
        Assert.Equal(85899345920L, game.SizeBytes);
    }

    [Fact]
    public void ClassifyCompatibility_HandlesCloudMissingExeAndPlayable()
    {
        var cloud = new GameEntry
        {
            Title = "Halo Infinite",
            Store = GameStore.Xbox,
            InstallPath = ""
        };
        Assert.Equal(CompatibilityTier.CloudOnly, GameAssistant.ClassifyCompatibility(cloud));

        var partial = new GameEntry
        {
            Title = "Broken Game",
            Store = GameStore.Custom,
            ExecutablePath = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"), "game.exe")
        };
        Assert.Equal(CompatibilityTier.Partial, GameAssistant.ClassifyCompatibility(partial));

        var playable = new GameEntry
        {
            Title = "Indie Game",
            Store = GameStore.Custom,
            ExecutablePath = ""
        };
        Assert.Equal(CompatibilityTier.Playable, GameAssistant.ClassifyCompatibility(playable));
    }

    [Fact]
    public void Optimize_GeneratesPresetForDesktopAndBatteryHardware()
    {
        var game = new GameEntry
        {
            Title = "Unreal Shooter",
            InstallPath = "C:\\Games\\UnrealShooter",
            LaunchArguments = "-windowed"
        };

        var desktopHw = new HardwareProfile("NVIDIA GeForce RTX 4070", 32, false);
        var desktopRec = GameAssistant.Optimize(game, desktopHw);

        Assert.True(desktopRec.EnableHighPriority);
        Assert.True(desktopRec.ForceHighPerfGpu);
        Assert.Contains("-USEALLAVAILABLECORES", desktopRec.RecommendedArgs);
        Assert.Contains("-windowed", desktopRec.RecommendedArgs);
        Assert.Contains("High Performance GPU", desktopRec.Summary);

        var batteryHw = new HardwareProfile("AMD Radeon Graphics", 8, true);
        var batteryRec = GameAssistant.Optimize(game, batteryHw);

        Assert.False(batteryRec.EnableHighPriority);
        Assert.False(batteryRec.ForceHighPerfGpu);
        Assert.Contains("Battery-friendly", batteryRec.Summary);
    }

    [Fact]
    public void Diagnose_ReportsMissingExecutable()
    {
        var game = new GameEntry
        {
            Title = "Missing Game",
            Store = GameStore.Custom,
            ExecutablePath = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N"), "game.exe")
        };

        var issues = GameAssistant.Diagnose(game);

        Assert.Contains(issues, i => i.Title.Contains("executable not found", StringComparison.OrdinalIgnoreCase));
    }

    [Fact]
    public void UpdateManager_ParsesAndValidatesTrustedManifests()
    {
        const string validJson = """
        {
          "latestVersion": "1.2.0",
          "releaseDate": "2026-12-16",
          "releaseNotes": "Security and optimizer fixes",
          "downloadUrl": "https://user-cariv.github.io/Donut-Studio/Install%20Donut%20Launcher.exe",
          "installerSha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
        }
        """;

        var manifest = UpdateManager.ParseManifest(validJson);
        Assert.NotNull(manifest);
        Assert.True(UpdateManager.IsVersionNewer(manifest!.LatestVersion, "1.0.0"));
        Assert.False(UpdateManager.IsVersionNewer("1.0.0", "1.2.0"));
        Assert.False(UpdateManager.IsTrustedDownloadUrl("http://evil.example/a.exe"));
        Assert.True(UpdateManager.IsTrustedDownloadUrl("https://user-cariv.github.io/Donut-Studio/updates/launcher/1.0.21/Install%20Donut%20Launcher.exe"));
        Assert.False(UpdateManager.IsTrustedDownloadUrl("https://github.com/user-cariv/other/file.exe"));
        Assert.False(UpdateManager.IsTrustedDownloadUrl("https://user-cariv.github.io/Donut-Studio/other.exe"));
        Assert.False(UpdateManager.IsTrustedDownloadUrl("https://user-cariv.github.io:444/Donut-Studio/Install%20Donut%20Launcher.exe"));
        Assert.Null(UpdateManager.ParseManifest("""
        {
          "latestVersion": "1.2.0",
          "downloadUrl": "https://evil.example/Install.exe",
          "installerSha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
        }
        """));
    }

    [Fact]
    public void ParseAppManifest_BlocksPathTraversalAndSanitizesId()
    {
        const string traversal = """
        "AppState"
        {
            "appid"         "123'45<script>"
            "name"          "Safe Game"
            "installdir"    "..\\..\\Windows\\System32"
        }
        """;
        Assert.Null(StoreScanner.ParseAppManifest(traversal, "D:\\SteamLibrary\\steamapps"));

        const string unsanitizedId = """
        "AppState"
        {
            "appid"         "12345'evil"
            "name"          "Safe Game"
            "installdir"    "SafeGame"
        }
        """;
        var parsed = StoreScanner.ParseAppManifest(unsanitizedId, "D:\\SteamLibrary\\steamapps");
        Assert.NotNull(parsed);
        Assert.Equal("steam:12345-evil", parsed!.Id);

        const string epicTraversalJson = """
        {
          "DisplayName": "Evil Epic",
          "AppName": "evil'app<script>",
          "InstallLocation": "D:\\Epic\\SomeGame",
          "LaunchExecutable": "../../Windows/System32/cmd.exe",
          "InstallSize": 100
        }
        """;
        var epicParsed = StoreScanner.ParseEpicManifest(epicTraversalJson);
        Assert.NotNull(epicParsed);
        Assert.Equal("epic:evil-app-script", epicParsed!.Id);
        Assert.DoesNotContain("System32", epicParsed.ExecutablePath, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void ParseAppManifest_ResolvesCoLocatedSubfolderAndSkipsInvalidXboxGameSave()
    {
        var tempRoot = Path.Combine(Path.GetTempPath(), "donut-test-" + Guid.NewGuid().ToString("N"));
        try
        {
            var gameFolder = Path.Combine(tempRoot, "Games", "Steam", "Detroit Become Human");
            var innerDir = Path.Combine(gameFolder, "Detroit Become Human");
            Directory.CreateDirectory(innerDir);
            File.WriteAllText(Path.Combine(innerDir, "DetroitBecomeHuman.exe"), "");

            const string acf = """
            "AppState"
            {
                "appid"         "1222140"
                "name"          "Detroit: Become Human"
                "installdir"    "Detroit Become Human"
                "SizeOnDisk"    "63077578235"
            }
            """;
            var parsed = StoreScanner.ParseAppManifest(acf, gameFolder);
            Assert.NotNull(parsed);
            Assert.Equal(innerDir, parsed!.InstallPath);
            Assert.EndsWith("DetroitBecomeHuman.exe", parsed.ExecutablePath, StringComparison.OrdinalIgnoreCase);

            var xboxRoot = Path.Combine(tempRoot, "XboxGames");
            var saveDir = Path.Combine(xboxRoot, "GameSave", "pgs");
            Directory.CreateDirectory(saveDir);
            Assert.False(StoreScanner.IsValidXboxGameDirectory(Path.Combine(xboxRoot, "GameSave")));

            var realXboxDir = Path.Combine(xboxRoot, "Forza Horizon 5", "Content");
            Directory.CreateDirectory(realXboxDir);
            File.WriteAllText(Path.Combine(realXboxDir, "gamelaunchhelper.exe"), "");
            Assert.True(StoreScanner.IsValidXboxGameDirectory(Path.Combine(xboxRoot, "Forza Horizon 5")));
        }
        finally
        {
            try { Directory.Delete(tempRoot, true); } catch { }
        }
    }

    [Fact]
    public void ScanAll_PreservesAccountOwnedGamesOnlyWhileLinked()
    {
        var existing = new[]
        {
            new GameEntry
            {
                Id = "steam:1091500",
                Store = GameStore.Steam,
                StoreId = "1091500",
                Title = "Cyberpunk 2077",
                InstallPath = Path.Combine(Path.GetTempPath(), "missing-cyberpunk-dir"),
                OwnedByAccount = true,
                Favorite = true
            },
            new GameEntry
            {
                Id = "xbox:gamesave",
                Store = GameStore.Xbox,
                StoreId = "GameSave",
                Title = "GameSave",
                OwnedByAccount = false
            }
        };

        var linkedSteam = new[] { new LinkedStoreProfile { Id = "s1", Store = "steam", Name = "toji", Active = true } };
        var kept = StoreScanner.ScanAll(existing, null, linkedSteam);

        var cyber = Assert.Single(kept, g => g.Id == "steam:1091500");
        Assert.True(cyber.Favorite);
        Assert.True(cyber.OwnedByAccount);
        Assert.Equal("", cyber.InstallPath);
        Assert.DoesNotContain(kept, g => g.Id == "xbox:gamesave");

        var unlinked = StoreScanner.ScanAll(kept, null, Array.Empty<LinkedStoreProfile>());
        Assert.DoesNotContain(unlinked, g => g.Id == "steam:1091500");
    }

    [Fact]
    public void StoreOffers_ResolveCurrency_FallsBackSafely()
    {
        var (inCountry, inCurrency) = StoreOffers.ResolveCurrency("in");
        Assert.Equal("IN", inCountry);
        Assert.Equal("INR", inCurrency);

        var (fallbackCountry, fallbackCurrency) = StoreOffers.ResolveCurrency("zz");
        Assert.Equal("US", fallbackCountry);
        Assert.Equal("USD", fallbackCurrency);
    }

    [Fact]
    public void ControllerAndSessionTracker_DetectPsButtonComboAndMatchingProcess()
    {
        var usbReport = new byte[12];
        usbReport[0] = 0x01;
        usbReport[8] = 0x22;  // D-Pad right (2) + Cross (0x20)
        usbReport[9] = 0x23;  // L1 (0x01) + R1 (0x02) + Options (0x20)
        usbReport[10] = 0x01; // PS Button (0x01)
        Assert.True(GameAssistant.TryParseDualSenseReport(usbReport, out var usb));
        Assert.True(usb.PsButton);
        Assert.True(usb.Right);
        Assert.True(usb.Cross);
        Assert.True(usb.L1 && usb.R1 && usb.Options);

        Assert.True(GameAssistant.IsXInputOverlayTrigger(GameAssistant.XInputButtonGuide));
        Assert.True(GameAssistant.IsXInputOverlayTrigger(
            GameAssistant.XInputButtonLeftShoulder | GameAssistant.XInputButtonRightShoulder | GameAssistant.XInputButtonStart));
        Assert.False(GameAssistant.IsXInputOverlayTrigger(GameAssistant.XInputButtonA));

        Assert.True(GameSessionTracker.IsProcessMatch(
            @"Z:\Games\Steam\Detroit Become Human\Detroit Become Human\DetroitBecomeHuman.exe",
            "DetroitBecomeHuman",
            @"Z:\Games\Steam\Detroit Become Human\Detroit Become Human",
            @"Z:\Games\Steam\Detroit Become Human\Detroit Become Human\DetroitBecomeHuman.exe"));
        Assert.False(GameSessionTracker.IsProcessMatch(
            @"C:\Program Files (x86)\Steam\steam.exe",
            "steam",
            @"Z:\Games\Steam\Detroit Become Human",
            @"Z:\Games\Steam\Detroit Become Human\DetroitBecomeHuman.exe"));

        var btReport = new byte[14];
        btReport[0] = 0x31;
        btReport[9] = 0x46;  // D-Pad down-left (6) + Circle (0x40)
        btReport[10] = 0x20; // Options (0x20)
        btReport[11] = 0x01; // PS Button (0x01)
        Assert.True(GameAssistant.TryParseDualSenseReport(btReport, out var bt));
        Assert.True(bt.PsButton);
        Assert.True(bt.Circle);
        Assert.True(bt.Left);
        Assert.True(bt.Options);

        // DualSense Bluetooth basic 10-byte report (e.g. direct Windows BT without extended mode)
        var btBasic = new byte[10];
        btBasic[0] = 0x01;
        btBasic[1] = 128;  // neutral stick X
        btBasic[5] = 0x28; // Cross (0x20) + neutral d-pad (8)
        btBasic[6] = 0x23; // L1 + R1 + Options
        btBasic[7] = 0x01; // PS Button (0x01)
        Assert.True(GameAssistant.TryParseDualSenseReport(btBasic, out var bt10));
        Assert.True(bt10.PsButton);
        Assert.True(bt10.Cross);
        Assert.True(bt10.L1 && bt10.R1 && bt10.Options);

        // Win32 RID_DEVICE_INFO must match 32-byte native union size on x64
        Assert.Equal(32, System.Runtime.InteropServices.Marshal.SizeOf<ControllerMonitor.RID_DEVICE_INFO>());
    }

    [Fact]
    public async System.Threading.Tasks.Task CloseActiveGameAsync_WithNoSession_ReturnsFalse()
    {
        using var tracker = new GameSessionTracker();
        var (closed, message) = await tracker.CloseActiveGameAsync();
        Assert.False(closed);
        Assert.Contains("No active", message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void SteamAssetBrowser_And_ShopCatalog_ResolveHashedAssets_WithoutBlanks()
    {
        var browseJson = """
        {
          "response": {
            "store_items": [
              {
                "id": 3768760,
                "assets": {
                  "asset_url_format": "steam/apps/3768760/${FILENAME}?t=1",
                  "library_capsule": "1159a696d257cbeb3f4479be3466cfba2ae938a0/library_600x900.jpg",
                  "library_hero": "136e92ac58ef98f53885421391c0f1c08c899cdf/library_hero.jpg",
                  "main_capsule": "aad446acbf1a98a8454c0477e67b3b1e663c4f90/capsule_616x353_alt_assets_6.jpg",
                  "header": "02b4d5a10e71ab41ed0258064800f9414852e90d/header_alt_assets_6.jpg"
                }
              }
            ]
          }
        }
        """;
        var parsed = SteamAssetBrowser.ParseItems(browseJson);
        Assert.Single(parsed);
        Assert.Contains("1159a696d257cbeb3f4479be3466cfba2ae938a0/library_600x900.jpg", parsed[0].Poster);
        Assert.Contains("136e92ac58ef98f53885421391c0f1c08c899cdf/library_hero.jpg", parsed[0].Hero);
        Assert.Contains("capsule_616x353_alt_assets_6.jpg", parsed[0].Card);

        var htmlJson = """
        {
          "total_count": 1,
          "results_html": "<a href=\"https://store.steampowered.com/app/3240220/\" data-ds-appid=\"3240220\"><img src=\"https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/3240220/a318bd9affe8eee32984b18794b273c256e9b2d6/capsule_231x87.jpg\"><span class=\"title\">Grand Theft Auto V Enhanced</span><div class=\"discount_final_price\">$29.99</div></a>"
        }
        """;
        var page = ShopCatalog.Parse("steam", htmlJson, 1);
        Assert.Single(page.Items);
        Assert.Contains("a318bd9affe8eee32984b18794b273c256e9b2d6/capsule_231x87.jpg", page.Items[0].Image);
        Assert.Equal(page.Items[0].Image, page.Items[0].FallbackImage);
    }

    [Fact]
    public void StoreAvailability_And_DonutFriends_ParseCrossPlatformPayloads()
    {
        Assert.Equal("cyberpunk2077", StoreAvailability.TitleKey("Cyberpunk 2077®"));
        Assert.Equal(
            StoreAvailability.TitleKey("The Witcher 3: Wild Hunt"),
            StoreAvailability.TitleKey("The Witcher 3: Wild Hunt - Complete Edition"));

        var bundleJson = """
        {
          "schemaReady": true,
          "friends": [
            { "userId": "11111111-1111-1111-1111-111111111111", "username": "ariv", "displayName": "Ariv", "platform": "macos", "isOnline": true, "currentGame": "Cyberpunk 2077", "unreadCount": 2, "lastMessage": "Ready?" }
          ],
          "incoming": [],
          "outgoing": []
        }
        """;
        var bundle = DonutFriendsService.ParseBundle(bundleJson);
        Assert.True(bundle.Ok);
        Assert.Single(bundle.Friends);
        Assert.Equal("macos", bundle.Friends[0].Platform);
        Assert.Equal(2, bundle.Friends[0].UnreadCount);

        var msgs = DonutFriendsService.ParseMessages("[{\"id\":\"m1\",\"senderId\":\"u1\",\"recipientId\":\"u2\",\"body\":\"Hey on Mac!\",\"createdAt\":\"2026-12-18T09:00:00Z\"}]");
        Assert.Single(msgs);
        Assert.Equal("Hey on Mac!", msgs[0].Body);
        Assert.True(DonutFriendsService.IsSchemaMissing(404, ""));
    }
}

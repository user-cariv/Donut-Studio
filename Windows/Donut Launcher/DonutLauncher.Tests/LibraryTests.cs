using System;
using System.Text.Json.Nodes;
using DonutLauncher.Services;
using Xunit;

namespace DonutLauncher.Tests;

public sealed class LibraryTests
{
    [Theory]
    [InlineData(GameStore.Steam, "1234", "steam://install/1234")]
    [InlineData(GameStore.Steam, "0", "steam://open/games")]
    [InlineData(GameStore.Steam, "bad", "steam://open/games")]
    [InlineData(GameStore.Epic, "RealApp", "com.epicgames.launcher://apps/RealApp?action=install")]
    [InlineData(GameStore.Epic, "purchase-abc", "com.epicgames.launcher://store/library")]
    [InlineData(GameStore.Epic, "Title without an app ID", "com.epicgames.launcher://store/library")]
    [InlineData(GameStore.Epic, "bad?query", "com.epicgames.launcher://store/library")]
    [InlineData(GameStore.Epic, "..", "com.epicgames.launcher://store/library")]
    [InlineData(GameStore.Custom, "1234", null)]
    public void InstallUsesOnlyStoreAndTrustedIdentifier(GameStore store, string id, string? expected)
    {
        var game = new GameEntry { Store = store, StoreId = id, PreferDirectLaunch = true,
            OwnedByAccount = true, ExecutablePath = @"Z:\Unavailable\game.exe" };
        Assert.Equal(expected, GameAssistant.StoreInstallUri(game));
    }

    [Theory]
    [InlineData("https://shared.fastly.steamstatic.com/test.jpg", true)]
    [InlineData("https://cdn.steamstatic.com.example.com/test.jpg", false)]
    [InlineData("http://cdn.steamstatic.com/test.jpg", false)]
    [InlineData("https://user@cdn.steamstatic.com/test.jpg", false)]
    [InlineData("https://cdn.steamstatic.com:444/test.jpg", false)]
    public void SteamArtRequiresTrustedHttps(string url, bool expected) =>
        Assert.Equal(expected, SteamAssetBrowser.TrustedAsset(new Uri(url)));

    [Fact]
    public void EpicArtSkipsAddOnsAndRequiresMatchingProduct()
    {
        var product = JsonNode.Parse("""
        {"productName":"Rocket League","pages":[
          {"_slug":"addon","data":{"hero":{"backgroundImageUrl":"https://cdn2.unrealengine.com/addon.jpg"}}},
          {"_slug":"home","data":{"hero":{"portraitBackgroundImageUrl":"https://cdn2.unrealengine.com/tall.jpg",
             "backgroundImageUrl":"https://cdn2.unrealengine.com/wide.jpg","logoImage":{"src":"https://example.org/wrong.jpg"}}}}]}
        """)!.AsObject();
        Assert.Equal("rocket-league", AddedGameMedia.EpicSlug("Rocket League\u00ae"));
        var art = AddedGameMedia.EpicProductAssets("Rocket League", product);
        Assert.NotNull(art);
        Assert.EndsWith("/tall.jpg", art.Poster);
        Assert.EndsWith("/wide.jpg", art.Hero);
        Assert.Empty(art.Logo);
        Assert.Null(AddedGameMedia.EpicProductAssets("Rocket League Deluxe", product));
    }
}

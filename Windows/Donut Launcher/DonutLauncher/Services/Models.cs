using System;
using System.Collections.Generic;
using System.Text.Json.Serialization;

namespace DonutLauncher.Services;

public enum GameStore
{
    Steam,
    Epic,
    GOG,
    Xbox,
    Custom
}

public enum CompatibilityTier
{
    VerifiedMultiplayer,
    Playable,
    Partial,
    CloudOnly,
    Unsupported
}

public sealed class GameEntry
{
    public string Id { get; set; } = string.Empty;
    public GameStore Store { get; set; }
    public string StoreId { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string InstallPath { get; set; } = string.Empty;
    public string ExecutablePath { get; set; } = string.Empty;
    public string LaunchArguments { get; set; } = string.Empty;
    public string CustomArtworkPath { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public bool Favorite { get; set; }
    public bool HighPriority { get; set; }
    public bool PreferDirectLaunch { get; set; }
    public DateTime? LastPlayedUtc { get; set; }
    public double PlaySeconds { get; set; }
    public bool OwnedByAccount { get; set; }
    public List<string> Collections { get; set; } = new();

    [JsonIgnore]
    public string StoreLabel => Store switch
    {
        GameStore.Steam => "Steam",
        GameStore.Epic => "Epic Games",
        GameStore.GOG => "GOG",
        GameStore.Xbox => "Xbox / Game Pass",
        _ => "My Games"
    };

    [JsonIgnore]
    public string Subtitle => string.IsNullOrWhiteSpace(InstallPath)
        ? $"{StoreLabel} • {(OwnedByAccount ? "Owned in account" : "Cloud / Remote")}"
        : $"{StoreLabel} • {FormatSize(SizeBytes)}";

    public static string FormatSize(long bytes)
    {
        if (bytes <= 0) return "Installed";
        double gb = bytes / (1024.0 * 1024.0 * 1024.0);
        if (gb >= 1.0) return $"{gb:F1} GB";
        double mb = bytes / (1024.0 * 1024.0);
        return $"{Math.Max(1, Math.Round(mb))} MB";
    }
}

public sealed class LinkedStoreProfile
{
    // Local browser partition. Never sent in launcher_sources.
    public string BrowserPartition { get; set; } = "";
    // Local, per-account snapshot. Null means no verified entitlement list yet.
    public Dictionary<string, string>? Library { get; set; }
    public string Id { get; set; } = "";
    public string Store { get; set; } = "";
    public string AccountId { get; set; } = "";
    public string Name { get; set; } = "";
    public string Tag { get; set; } = "Synced";
    public bool Active { get; set; } = true;
}

public sealed record DetectedStoreClient(
    string Store,
    string Label,
    bool ClientInstalled,
    string DetectedUser,
    int GameCount);

public sealed class LauncherState
{
    public OverlayOptions Overlay { get; set; } = new();
    public List<GameEntry> Games { get; set; } = new();
    public List<LinkedStoreProfile> LinkedSources { get; set; } = new();
    public List<string> CustomFolders { get; set; } = new();
    public string StoreRegion { get; set; } = "";
    public Dictionary<string, string> ControllerNotes { get; set; } = new();
}

public sealed record HardwareProfile(string GpuName, int MemoryGB, bool IsLaptopOrBattery);

public sealed record OptimizationResult(
    string RecommendedArgs,
    bool EnableHighPriority,
    bool ForceHighPerfGpu,
    string Summary);

public sealed record RepairIssue(string Title, string Detail, string? FixId, string? FixLabel);

public sealed record DriveStorageInfo(string Name, string Root, long FreeBytes, long TotalBytes, long GamesBytes)
{
    public string FreeText => $"{FreeBytes / (1024.0 * 1024.0 * 1024.0):F1} GB free of {TotalBytes / (1024.0 * 1024.0 * 1024.0):F0} GB";
}

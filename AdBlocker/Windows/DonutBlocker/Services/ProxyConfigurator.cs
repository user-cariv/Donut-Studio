using System;
using System.Runtime.InteropServices;
using Microsoft.Win32;

namespace DonutBlocker.Services;

/// <summary>
/// Safely backs up, applies, and restores the current user's Windows HTTP/HTTPS proxy settings
/// with strict auto-bypass exclusions for local networks, logins, banks, and cert-pinned apps.
/// </summary>
public static class ProxyConfigurator
{
    private const string RegPath = @"Software\Microsoft\Windows\CurrentVersion\Internet Settings";
    private const int InternetOptionSettingsChanged = 39;
    private const int InternetOptionRefresh = 37;

    public const string DefaultBypassList =
        "<local>;localhost;127.*;10.*;172.16.*;192.168.*;*.local;" +
        "*.microsoft.com;*.windows.com;*.windowsupdate.com;*.live.com;*.office.com;" +
        "*.apple.com;*.icloud.com;*.mzstatic.com;" +
        "*.accounts.google.com;*.googleapis.com;*.gstatic.com;" +
        "*.paypal.com;*.stripe.com;*.razorpay.com;*.cashfree.com;*.paytm.com;*.phonepe.com;*.upi.org;" +
        "*.discord.com;*.discordapp.com;*.steampowered.com;*.steamcommunity.com;*.epicgames.com;" +
        "*.riotgames.com;*.battle.net;*.ea.com;*.github.com;*.githubusercontent.com;*.supabase.co";

    [DllImport("wininet.dll", SetLastError = true)]
    private static extern bool InternetSetOption(IntPtr hInternet, int dwOption, IntPtr lpBuffer, int dwBufferLength);

    public static void Apply(AppSettings s, int port)
    {
        using var key = Registry.CurrentUser.OpenSubKey(RegPath, writable: true)
            ?? throw new InvalidOperationException("Could not open Windows Internet Settings registry key.");

        if (!s.ProxyActive)
        {
            s.ProxyBackupEnable = Convert.ToInt32(key.GetValue("ProxyEnable", 0));
            s.ProxyBackupServer = key.GetValue("ProxyServer") as string;
            s.ProxyBackupOverride = key.GetValue("ProxyOverride") as string;
            s.ProxyActive = true;
            s.Save();
        }

        key.SetValue("ProxyEnable", 1, RegistryValueKind.DWord);
        key.SetValue("ProxyServer", $"127.0.0.1:{port}", RegistryValueKind.String);
        key.SetValue("ProxyOverride", DefaultBypassList, RegistryValueKind.String);
        s.ProxyPort = port;
        s.Save();
        NotifyWindows();
    }

    public static void Restore(AppSettings s)
    {
        if (!s.ProxyActive) return;

        try
        {
            using var key = Registry.CurrentUser.OpenSubKey(RegPath, writable: true);
            if (key != null)
            {
                var current = key.GetValue("ProxyServer") as string;
                // Only revert if Windows still points at our local proxy so we don't clobber a VPN/manual change.
                if (string.IsNullOrEmpty(current) || current.StartsWith("127.0.0.1:", StringComparison.Ordinal))
                {
                    key.SetValue("ProxyEnable", s.ProxyBackupEnable, RegistryValueKind.DWord);
                    if (s.ProxyBackupServer == null) key.DeleteValue("ProxyServer", false);
                    else key.SetValue("ProxyServer", s.ProxyBackupServer, RegistryValueKind.String);

                    if (s.ProxyBackupOverride == null) key.DeleteValue("ProxyOverride", false);
                    else key.SetValue("ProxyOverride", s.ProxyBackupOverride, RegistryValueKind.String);
                    NotifyWindows();
                }
            }
        }
        catch { }

        s.ProxyActive = false;
        s.ProxyBackupEnable = 0;
        s.ProxyBackupServer = null;
        s.ProxyBackupOverride = null;
        s.Save();
    }

    private static void NotifyWindows()
    {
        try
        {
            InternetSetOption(IntPtr.Zero, InternetOptionSettingsChanged, IntPtr.Zero, 0);
            InternetSetOption(IntPtr.Zero, InternetOptionRefresh, IntPtr.Zero, 0);
        }
        catch { }
    }
}

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.Text.RegularExpressions;
using System.Windows.Automation;

namespace DonutLauncher.Services;

// Read the user's selected Xbox collection. Never drive the store, click controls,
// or interpret a game from a recommendation carousel or play history as owned.
internal static class XboxLibrary
{
    internal const string Instructions = "Open Xbox > My Library > My games. Clear Installed, choose Owned under Access and keep the list visible.";
    internal static string? ProductId(string automationId)
    {
        var match = Regex.Match(automationId, @"^PdpTile-([a-zA-Z0-9]{12})$");
        return match.Success ? match.Groups[1].Value.ToUpperInvariant() : null;
    }

    private static AutomationElement? ById(AutomationElement parent, string id) =>
        parent.FindFirst(TreeScope.Descendants, new PropertyCondition(AutomationElement.AutomationIdProperty, id));

    internal static Dictionary<string, string> ReadVisible()
    {
        foreach (var process in Process.GetProcessesByName("ApplicationFrameHost").Concat(Process.GetProcessesByName("XboxPcApp")))
        {
            using (process)
            {
                if (!string.Equals(process.MainWindowTitle, "Xbox", StringComparison.OrdinalIgnoreCase) || process.MainWindowHandle == IntPtr.Zero)
                    continue;
                var window = AutomationElement.FromHandle(process.MainWindowHandle);
                var header = ById(window, "FilterSortHeaderRenderer_FilterAndSortView");
                if (header == null || ById(window, "LibraryScreenTabs_MyGames") == null) continue;
                using var host = Process.GetProcessById(header.Current.ProcessId);
                if (!host.ProcessName.Equals("XboxPcApp", StringComparison.OrdinalIgnoreCase)) continue;

                var buttons = window.FindAll(TreeScope.Descendants,
                    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Button));
                if (!buttons.Cast<AutomationElement>().Any(b => Regex.IsMatch(b.Current.Name,
                    @"^(Owned|Games I own|Owned games|Owned by me)$", RegexOptions.IgnoreCase)))
                    throw new InvalidOperationException(Instructions);

                var items = window.FindAll(TreeScope.Descendants,
                    new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.MenuItem));
                var games = new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
                foreach (AutomationElement item in items)
                {
                    var id = ProductId(item.Current.AutomationId);
                    if (id == null || item.Current.ProcessId != header.Current.ProcessId) continue;
                    var title = item.FindFirst(TreeScope.Descendants,
                        new PropertyCondition(AutomationElement.ControlTypeProperty, ControlType.Text))?.Current.Name?.Trim();
                    if (!string.IsNullOrWhiteSpace(title) && title.Length <= 300 && !title.Any(char.IsControl))
                        games[title] = id;
                }
                if (games.Count == 0) throw new InvalidOperationException("No Xbox games were visible in the Owned filter. " + Instructions);
                return games;
            }
        }
        throw new InvalidOperationException(Instructions);
    }
}

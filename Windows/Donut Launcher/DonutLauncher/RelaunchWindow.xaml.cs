using System.Windows;
using DonutLauncher.Services;

namespace DonutLauncher;

public partial class RelaunchWindow : Window
{
    public RelaunchWindow()
    {
        InitializeComponent();
        Message.Text = $"Relaunch Donut Launcher to use version {UpdateManager.CurrentVersion}. You can also open it later from the Start menu.";
    }

    private void Confirm(object sender, RoutedEventArgs e) => DialogResult = true;
}

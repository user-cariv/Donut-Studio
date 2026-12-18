using System;
using System.Windows;

namespace DonutLauncher;

public partial class App : System.Windows.Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        if (Environment.OSVersion.Version < new Version(10, 0, 22000))
        {
            System.Windows.MessageBox.Show(
                "Donut Launcher requires Windows 11 (build 22000) or later.",
                "Unsupported Windows Version",
                MessageBoxButton.OK,
                MessageBoxImage.Error);
            Shutdown(1);
            return;
        }

        base.OnStartup(e);
        if (Array.Exists(e.Args, arg => arg == "--after-update"))
        {
            // Closing the prompt must not shut down the dispatcher before the main window opens.
            ShutdownMode = ShutdownMode.OnExplicitShutdown;
            if (new RelaunchWindow().ShowDialog() != true)
            {
                Shutdown();
                return;
            }
        }

        MainWindow = new MainWindow();
        ShutdownMode = ShutdownMode.OnLastWindowClose;
        MainWindow.Show();
    }
}

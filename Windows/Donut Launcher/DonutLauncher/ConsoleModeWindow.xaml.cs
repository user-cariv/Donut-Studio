using System;
using System.Collections.Generic;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Threading;
using DonutLauncher.Services;
using WpfKey = System.Windows.Input.Key;
using WpfKeyEventArgs = System.Windows.Input.KeyEventArgs;

namespace DonutLauncher;

public partial class ConsoleModeWindow : Window
{
    private readonly List<GameEntry> _games;
    private readonly Action<GameEntry> _onLaunch;
    private readonly Action<GameEntry> _onOptimize;
    private readonly DispatcherTimer _gamepadTimer = new() { Interval = TimeSpan.FromMilliseconds(100) };
    private DateTime _lastStep = DateTime.MinValue;

    public ConsoleModeWindow(List<GameEntry> games, Action<GameEntry> onLaunch, Action<GameEntry> onOptimize)
    {
        InitializeComponent();
        _games = games.FindAll(g => !string.IsNullOrWhiteSpace(g.InstallPath)
            && System.IO.Directory.Exists(g.InstallPath));
        _onLaunch = onLaunch;
        _onOptimize = onOptimize;
        GameList.ItemsSource = _games;
        if (_games.Count > 0) GameList.SelectedIndex = 0;
        else
        {
            GameActions.Visibility = Visibility.Collapsed;
            HintText.Text = "No installed games. Install a game and rescan your library. Press Esc to exit.";
        }

        _gamepadTimer.Tick += PollGamepad;
        _gamepadTimer.Start();
    }

    protected override void OnClosed(EventArgs e)
    {
        _gamepadTimer.Stop();
        base.OnClosed(e);
    }

    private void PollGamepad(object? sender, EventArgs e)
    {
        var (ok, st) = GameAssistant.PollController();
        if (!ok || (DateTime.UtcNow - _lastStep).TotalMilliseconds < 220) return;

        bool left = (st.wButtons & 0x0004) != 0 || st.sThumbLX < -14000;
        bool right = (st.wButtons & 0x0008) != 0 || st.sThumbLX > 14000;
        bool btnA = (st.wButtons & 0x1000) != 0;
        bool btnB = (st.wButtons & 0x2000) != 0;
        bool btnY = (st.wButtons & 0x8000) != 0;

        if (left) { _lastStep = DateTime.UtcNow; MoveSelection(-1); }
        else if (right) { _lastStep = DateTime.UtcNow; MoveSelection(1); }
        else if (btnA) { _lastStep = DateTime.UtcNow; PlayCurrent(); }
        else if (btnY) { _lastStep = DateTime.UtcNow; OptimizeCurrent(); }
        else if (btnB) { Close(); }
    }

    private void MoveSelection(int delta)
    {
        if (_games.Count == 0) return;
        int next = (GameList.SelectedIndex + delta + _games.Count) % _games.Count;
        GameList.SelectedIndex = next;
        GameList.ScrollIntoView(_games[next]);
    }

    private GameEntry? Current => GameList.SelectedItem as GameEntry;

    private void PlayCurrent()
    {
        if (Current is not { } game) return;
        Close();
        _onLaunch(game);
    }

    private void OptimizeCurrent()
    {
        if (Current is not { } game) return;
        _onOptimize(game);
        HintText.Text = $"Auto-Optimized {game.Title} for your PC hardware.";
    }

    private void Window_KeyDown(object sender, WpfKeyEventArgs e)
    {
        if (e.Key == WpfKey.Left) MoveSelection(-1);
        else if (e.Key == WpfKey.Right) MoveSelection(1);
        else if (e.Key == WpfKey.Enter) PlayCurrent();
        else if (e.Key == WpfKey.Escape) Close();
    }

    private void GameList_SelectionChanged(object sender, SelectionChangedEventArgs e) { }
    private void Play_Click(object sender, RoutedEventArgs e) => PlayCurrent();
    private void Optimize_Click(object sender, RoutedEventArgs e) => OptimizeCurrent();
    private void Exit_Click(object sender, RoutedEventArgs e) => Close();
}

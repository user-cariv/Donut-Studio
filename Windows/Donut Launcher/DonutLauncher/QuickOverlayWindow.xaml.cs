#nullable enable
using System;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using DonutLauncher.Services;
using WpfBrush = System.Windows.Media.Brush;
using WpfBrushes = System.Windows.Media.Brushes;
using WpfButton = System.Windows.Controls.Button;
using WpfColor = System.Windows.Media.Color;
using WpfKey = System.Windows.Input.Key;
using WpfKeyEventArgs = System.Windows.Input.KeyEventArgs;

namespace DonutLauncher;

public partial class QuickOverlayWindow : Window
{
    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

    [DllImport("kernel32.dll")]
    private static extern uint GetCurrentThreadId();

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

    [DllImport("user32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetForegroundWindow(IntPtr hWnd);

    [DllImport("user32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

    private static readonly IntPtr HwndTopmost = new(-1);
    private const uint SwpNomove = 0x0002;
    private const uint SwpNosize = 0x0001;
    private const uint SwpShowwindow = 0x0040;

    private readonly WpfButton[] _buttons;
    private readonly Func<Task<(bool Closed, string Message)>> _onCloseGame;
    private readonly Action _onReturnConsole;
    private readonly string _idleMeta;
    private int _selectedIndex = 1; // Default highlight on Close Game for instant PS5-style exit
    private bool _busy;
    private bool _closed;

    public QuickOverlayWindow(ActiveGameSession session, Func<Task<(bool Closed, string Message)>> onCloseGame, Action onReturnConsole)
    {
        InitializeComponent();
        _onCloseGame = onCloseGame;
        _onReturnConsole = onReturnConsole;
        _buttons = new[] { ResumeBtn, CloseGameBtn, ConsoleBtn };
        Closed += (_, _) => _closed = true;

        GameTitleText.Text = session.Game.Title;
        _idleMeta = $"{session.Game.StoreLabel} · Running on Windows";
        SessionMetaText.Text = _idleMeta;
        var mins = Math.Max(0, (int)Math.Floor((DateTime.UtcNow - session.StartedUtc).TotalMinutes));
        ElapsedText.Text = mins < 1 ? "Just started" : $"{mins}m played";

        Loaded += (_, _) =>
        {
            PositionBottomCenter();
            ForceTopmostForeground();
            ApplySelection();
        };
    }

    private void ForceTopmostForeground()
    {
        try
        {
            var hwnd = new WindowInteropHelper(this).Handle;
            if (hwnd == IntPtr.Zero) return;
            var fg = GetForegroundWindow();
            uint fgThread = fg != IntPtr.Zero ? GetWindowThreadProcessId(fg, out _) : 0;
            uint myThread = GetCurrentThreadId();
            bool attached = fgThread != 0 && fgThread != myThread && AttachThreadInput(myThread, fgThread, true);
            try
            {
                SetWindowPos(hwnd, HwndTopmost, 0, 0, 0, 0, SwpNomove | SwpNosize | SwpShowwindow);
                SetForegroundWindow(hwnd);
                Activate();
                Focus();
            }
            finally
            {
                if (attached) AttachThreadInput(myThread, fgThread, false);
            }
        }
        catch
        {
            try { Activate(); Focus(); } catch { }
        }
    }

    private void PositionBottomCenter()
    {
        var work = SystemParameters.WorkArea;
        Left = work.Left + (work.Width - ActualWidth) / 2;
        Top = work.Bottom - ActualHeight - 28;
    }

    public void HandleNav(OverlayNavCommand cmd)
    {
        if (_busy) return;
        switch (cmd)
        {
            case OverlayNavCommand.Left:
                _selectedIndex = (_selectedIndex + _buttons.Length - 1) % _buttons.Length;
                ApplySelection();
                break;
            case OverlayNavCommand.Right:
                _selectedIndex = (_selectedIndex + 1) % _buttons.Length;
                ApplySelection();
                break;
            case OverlayNavCommand.Select:
                ActivateSelected();
                break;
            case OverlayNavCommand.Back:
                Close();
                break;
        }
    }

    private void ApplySelection()
    {
        for (int i = 0; i < _buttons.Length; i++)
        {
            bool active = i == _selectedIndex;
            var btn = _buttons[i];
            if (i == 1) // Close Game
            {
                btn.Background = new SolidColorBrush(active ? WpfColor.FromRgb(239, 68, 68) : WpfColor.FromArgb(44, 239, 68, 68));
                btn.Foreground = active ? WpfBrushes.White : new SolidColorBrush(WpfColor.FromRgb(254, 202, 202));
                btn.BorderBrush = active ? WpfBrushes.White : new SolidColorBrush(WpfColor.FromArgb(90, 248, 113, 113));
            }
            else
            {
                btn.Background = new SolidColorBrush(active ? WpfColor.FromRgb(245, 247, 252) : WpfColor.FromArgb(30, 255, 255, 255));
                btn.Foreground = active ? new SolidColorBrush(WpfColor.FromRgb(15, 23, 42)) : WpfBrushes.White;
                btn.BorderBrush = active ? WpfBrushes.White : new SolidColorBrush(WpfColor.FromArgb(40, 255, 255, 255));
            }
            btn.BorderThickness = new Thickness(active ? 2 : 1);
            if (active) btn.Focus();
        }
    }

    private void ActivateSelected()
    {
        if (_selectedIndex == 0) Resume_Click(this, new RoutedEventArgs());
        else if (_selectedIndex == 1) CloseGame_Click(this, new RoutedEventArgs());
        else Console_Click(this, new RoutedEventArgs());
    }

    private void Resume_Click(object sender, RoutedEventArgs e)
    {
        if (_busy) return;
        Close();
    }

    private async void CloseGame_Click(object sender, RoutedEventArgs e)
    {
        if (_busy) return;
        _busy = true;
        foreach (var b in _buttons) b.IsEnabled = false;
        FeedbackText.Visibility = Visibility.Collapsed;
        SessionMetaText.Text = "Closing game and returning to Console Mode…";

        var (closed, message) = await _onCloseGame();
        if (_closed) return;
        if (closed)
        {
            Close();
            return;
        }

        _busy = false;
        foreach (var b in _buttons) b.IsEnabled = true;
        SessionMetaText.Text = _idleMeta;
        FeedbackText.Text = message;
        FeedbackText.Visibility = Visibility.Visible;
        ApplySelection();
    }

    private void Console_Click(object sender, RoutedEventArgs e)
    {
        if (_busy) return;
        Close();
        _onReturnConsole();
    }

    private void Window_KeyDown(object sender, WpfKeyEventArgs e)
    {
        if (e.Key == WpfKey.Left) { HandleNav(OverlayNavCommand.Left); e.Handled = true; }
        else if (e.Key == WpfKey.Right) { HandleNav(OverlayNavCommand.Right); e.Handled = true; }
        else if (e.Key == WpfKey.Enter) { HandleNav(OverlayNavCommand.Select); e.Handled = true; }
        else if (e.Key == WpfKey.Escape) { HandleNav(OverlayNavCommand.Back); e.Handled = true; }
    }
}

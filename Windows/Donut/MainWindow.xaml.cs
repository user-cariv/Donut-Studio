using System.Collections.ObjectModel;
using System.ComponentModel;
using System.IO;
using System.Runtime.CompilerServices;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using WpfButton = System.Windows.Controls.Button;
using WpfColor = System.Windows.Media.Color;
using WpfColorConverter = System.Windows.Media.ColorConverter;

namespace Donut;

public partial class MainWindow : Window, INotifyPropertyChanged
{
    private readonly FileConverter converter = new();
    private readonly Action changeShortcut;
    private readonly Func<Task> checkUpdates;
    private OutputFormat? selectedFormat;
    private DateTime nextCheck;
    private Rect? normalBounds;
    internal bool Installing { get; set; }
    private bool isBusy;
    private bool isDragActive;
    private string status = "Choose a format";

    public ObservableCollection<FormatTile> Formats { get; } =
    [
        new(OutputFormat.Jpeg, "JPG", "#D96B3B", 24, 76),
        new(OutputFormat.Png, "PNG", "#C98745", 184, 16),
        new(OutputFormat.Webp, "WEBP", "#A95A45", 342, 76),
        new(OutputFormat.Heic, "HEIC", "#8A4F4B", 342, 326),
        new(OutputFormat.Tiff, "TIFF", "#A2613B", 184, 386),
        new(OutputFormat.Pdf, "PDF", "#B5653F", 24, 326)
    ];

    public string Status
    {
        get => status;
        private set { status = value; OnPropertyChanged(); }
    }

    public bool IsBusy
    {
        get => isBusy;
        private set
        {
            isBusy = value;
            OnPropertyChanged();
            RefreshUpdateControls();
        }
    }

    public bool IsDragActive
    {
        get => isDragActive;
        private set { isDragActive = value; OnPropertyChanged(); }
    }

    public string SelectedFormatLabel =>
        selectedFormat is null ? "Choose a format first" : $"Convert to {selectedFormat.Value.DisplayName()}";

    private readonly Donut.Analytics.WindowsUsage _usageAnalytics;
    private readonly Donut.Analytics.DonutAccountSession _account;

    private void UsageAnalytics_Click(object sender, System.Windows.RoutedEventArgs e) => _usageAnalytics.Configure(this);

    private void Account_Click(object sender, RoutedEventArgs e) => _account.ShowDialog(this, darkTheme: true);

    private void RefreshAccountUi()
    {
        AccountName.Text = _account.IsSignedIn ? _account.DisplayName : "You're signed out";
        AccountDetail.Text = _account.IsSignedIn ? _account.Email : "Sign in or create an account to use Donut Studio across apps.";
        AccountButton.Content = _account.IsSignedIn ? "Manage account" : "Sign in";
        AccountButton.ToolTip = _account.IsSignedIn
            ? $"Signed in as {_account.DisplayName} ({_account.Email})"
            : "Sign in or create a Donut Studio account";
    }

    public MainWindow(Action changeShortcut, Func<Task> checkUpdates)
    {
        InitializeComponent();
        _usageAnalytics = new Donut.Analytics.WindowsUsage(this, "convert", System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Donut"));
        _account = new Donut.Analytics.DonutAccountSession(this, "convert", typeof(MainWindow).Assembly.GetName().Version?.ToString(3));
        _account.AccountChanged += RefreshAccountUi;
        RefreshAccountUi();
        this.changeShortcut = changeShortcut;
        this.checkUpdates = checkUpdates;
        VersionLabel.Text = "Version " + typeof(MainWindow).Assembly.GetName().Version?.ToString(3);
        ShortcutLabel.Text = ShortcutSettings.Load().DisplayName;
        DataContext = this;
    }

    private void LoadLogo()
    {
        // Use the same liquid-glass logo as the website; keep the vector ring as a fallback.
        try
        {
            string path = Path.Combine(AppContext.BaseDirectory, "DonutLogo-transparent.png");
            if (!File.Exists(path))
                return;

            var image = new System.Windows.Media.Imaging.BitmapImage();
            image.BeginInit();
            image.CacheOption = System.Windows.Media.Imaging.BitmapCacheOption.OnLoad;
            image.UriSource = new Uri(path, UriKind.Absolute);
            image.EndInit();
            image.Freeze();

            LogoImage.Source = image;
            LogoImage.Visibility = Visibility.Visible;
            LogoVector.Visibility = Visibility.Collapsed;
        }
        catch
        {
            // Fall back to the vector logo.
        }
    }

    private void Window_Loaded(object sender, RoutedEventArgs e)
    {
        LoadLogo();
        if (SystemParameters.WorkArea.Height < Height) Height = Math.Max(514, SystemParameters.WorkArea.Height);
        if (!SystemParameters.ClientAreaAnimation) return;

        var animation = new DoubleAnimation
        {
            From = 1,
            To = 1.025,
            Duration = TimeSpan.FromSeconds(3.2),
            AutoReverse = true,
            RepeatBehavior = RepeatBehavior.Forever,
            EasingFunction = new SineEase { EasingMode = EasingMode.EaseInOut }
        };
        Logo.RenderTransform.BeginAnimation(ScaleTransform.ScaleXProperty, animation);
        Logo.RenderTransform.BeginAnimation(ScaleTransform.ScaleYProperty, animation);
    }

    private void Window_MouseLeftButtonDown(object sender, MouseButtonEventArgs e)
    {
        if (e.OriginalSource is DependencyObject source
            && FindVisualParent<WpfButton>(source) is not null)
            return;

        if (e.ClickCount == 2) { ToggleSize(); return; }
        if (normalBounds == null && e.ButtonState == MouseButtonState.Pressed)
            DragMove();
    }

    private void Minimize_Click(object sender, RoutedEventArgs e) => Hide();

    private void Close_Click(object sender, RoutedEventArgs e) => Hide();

    private void ChangeShortcut_Click(object sender, RoutedEventArgs e)
    {
        changeShortcut();
        ShortcutLabel.Text = ShortcutSettings.Load().DisplayName;
    }

    private void Size_Click(object sender, RoutedEventArgs e) => ToggleSize();

    private void ToggleSize()
    {
        if (normalBounds is Rect original)
        {
            Left = original.Left;
            Top = original.Top;
            Width = original.Width;
            Height = original.Height;
            normalBounds = null;
        }
        else
        {
            normalBounds = new Rect(Left, Top, Width, Height);
            var area = System.Windows.Forms.Screen.FromHandle(new System.Windows.Interop.WindowInteropHelper(this).Handle).WorkingArea;
            var start = PointFromScreen(new System.Windows.Point(area.Left, area.Top));
            var end = PointFromScreen(new System.Windows.Point(area.Right, area.Bottom));
            Left += start.X;
            Top += start.Y;
            Width = end.X - start.X;
            Height = end.Y - start.Y;
        }
        SizeButton.Content = normalBounds == null ? "\uE922" : "\uE923";
        SizeButton.ToolTip = normalBounds == null ? "Maximize" : "Restore";
    }

    private void Page_Checked(object sender, RoutedEventArgs e)
    {
        if (AccountPage == null) return;
        FrameworkElement selected = sender == SettingsTab ? SettingsPage :
            sender == AccountTab ? AccountPage : ConvertPage;
        foreach (FrameworkElement page in new FrameworkElement[] { ConvertPage, SettingsPage, AccountPage })
            page.Visibility = page == selected ? Visibility.Visible : Visibility.Collapsed;
        if (sender == SettingsTab) ShortcutLabel.Text = ShortcutSettings.Load().DisplayName;
        if (!SystemParameters.ClientAreaAnimation) return;
        var slide = new TranslateTransform();
        selected.RenderTransform = slide;
        var duration = TimeSpan.FromMilliseconds(250);
        var ease = new CubicEase { EasingMode = EasingMode.EaseOut };
        slide.BeginAnimation(TranslateTransform.YProperty, new DoubleAnimation(10, 0, duration) { EasingFunction = ease });
        selected.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, duration) { EasingFunction = ease });
    }

    private bool checkingUpdates;

    internal void SetUpdateActivity(bool active)
    {
        checkingUpdates = active;
        RefreshUpdateControls();
    }

    private void RefreshUpdateControls()
    {
        UpdateNow.IsEnabled = UpdateCheck.IsEnabled = !checkingUpdates && !IsBusy;
        UpdateCheck.Content = checkingUpdates ? "Updating..." : "Check for updates";
        UpdateNow.Content = checkingUpdates ? "Please wait..." : "Update Now";
    }

    private async void Update_Click(object sender, RoutedEventArgs e)
    {
        if (IsBusy || Installing || checkingUpdates) return;
        await checkUpdates();
    }

    private async Task RefreshUpdateBannerAsync()
    {
        if (DateTime.UtcNow < nextCheck) return;
        nextCheck = DateTime.UtcNow.AddHours(4);
        try
        {
            var update = await WindowsUpdate.FindAsync();
            if (update == null) return;
            UpdateVersion.Text = $"Version {update.Version.ToString(3)} is ready to install.";
            UpdateBanner.Visibility = Visibility.Visible;
        }
        catch (Exception ex)
        {
            // Background checks must never interrupt file drops. Manual checks report errors.
            System.Diagnostics.Debug.WriteLine(ex.Message);
            nextCheck = DateTime.UtcNow.AddMinutes(15);
        }
    }

    private static T? FindVisualParent<T>(DependencyObject child)
        where T : DependencyObject
    {
        DependencyObject? parent = VisualTreeHelper.GetParent(child);
        while (parent is not null)
        {
            if (parent is T match)
                return match;
            parent = VisualTreeHelper.GetParent(parent);
        }

        return null;
    }

    public void ShowForDrop()
    {
        ConvertTab.IsChecked = true;
        if (!IsVisible)
            Show();
        _ = RefreshUpdateBannerAsync();
        Activate();
    }

    private void Format_Click(object sender, RoutedEventArgs e)
    {
        if (IsBusy || Installing) return;
        if (sender is WpfButton button && button.Tag is OutputFormat format)
        {
            foreach (FormatTile tile in Formats)
                tile.IsSelected = tile.Format == format;

            selectedFormat = format;
            Status = $"Drop files on {format.DisplayName()}";
            OnPropertyChanged(nameof(SelectedFormatLabel));
        }
    }

    private async void Window_Drop(object sender, System.Windows.DragEventArgs e)
    {
        IsDragActive = false;
        if (IsBusy || Installing
            || selectedFormat is null
            || e.Data.GetData(System.Windows.DataFormats.FileDrop) is not string[] droppedFiles)
            return;

        var files = droppedFiles
            .Where(File.Exists)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToArray();
        if (files.Length == 0)
        {
            Status = "No readable files";
            return;
        }

        ConvertTab.IsChecked = true;
        OutputFormat format = selectedFormat.Value;
        IsBusy = true;
        Status = $"Converting {files.Length} file{(files.Length == 1 ? "" : "s")}…";
        PdfMode pdfMode = PdfMode.Separate;
        if (format == OutputFormat.Pdf)
        {
            var options = new PdfOptionsWindow { Owner = this };
            if (options.ShowDialog() != true)
            {
                IsBusy = false;
                Status = "PDF export cancelled";
                return;
            }

            pdfMode = options.SelectedMode;
        }

        int converted = 0;
        int failed = 0;
        string? firstError = null;
        string? lastFolder = null;

        await Task.Run(async () =>
        {
            if (format == OutputFormat.Pdf && pdfMode == PdfMode.Merge)
            {
                try
                {
                    string saved = converter.ConvertPdf(files, PdfMode.Merge);
                    lastFolder = Path.GetDirectoryName(saved);
                    converted = 1;
                }
                catch (Exception error)
                {
                    failed = files.Length;
                    firstError = error.Message;
                }

                return;
            }

            foreach (string file in files)
            {
                try
                {
                    var saved = await converter.ConvertAsync(file, format);
                    if (saved.Count > 0)
                        lastFolder = Path.GetDirectoryName(saved[0]);
                    converted += saved.Count;
                }
                catch (Exception error)
                {
                    failed++;
                    firstError ??= error.Message;
                }
            }
        });

        IsBusy = false;
        string where = string.IsNullOrEmpty(lastFolder)
            ? string.Empty
            : $" in {(Path.GetFileName(lastFolder) is { Length: > 0 } name ? name : lastFolder)}";
        Status = converted > 0
            ? failed == 0
                ? $"{converted} saved as {format.DisplayName()}{where}"
                : $"{converted} saved{where} · {failed} failed"
            : firstError ?? "Conversion failed";
    }

    private void Window_DragOver(object sender, System.Windows.DragEventArgs e)
    {
        IsDragActive = !IsBusy && !Installing
            && selectedFormat is not null
            && e.Data.GetDataPresent(System.Windows.DataFormats.FileDrop);
        e.Effects = !IsDragActive
            ? System.Windows.DragDropEffects.None
            : System.Windows.DragDropEffects.Copy;
        e.Handled = true;
    }

    private void Window_DragLeave(object sender, System.Windows.DragEventArgs e) =>
        IsDragActive = false;

    public event PropertyChangedEventHandler? PropertyChanged;
    private void OnPropertyChanged([CallerMemberName] string? name = null) =>
        PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(name));
}

public sealed class FormatTile : INotifyPropertyChanged
{
    private bool isSelected;

    public OutputFormat Format { get; }
    public string Label { get; }
    public string Detail { get; }
    public string Icon => Format switch
    {
        OutputFormat.Jpeg => "\uEB9F",
        OutputFormat.Png => "\uE91B",
        OutputFormat.Webp => "\uE774",
        OutputFormat.Heic => "\uE8EA",
        OutputFormat.Tiff => "\uE749",
        _ => "\uE8A5"
    };
    public System.Windows.Media.Brush Brush { get; }
    public double Left { get; }
    public double Top { get; }

    public bool IsSelected
    {
        get => isSelected;
        set
        {
            if (isSelected == value)
                return;
            isSelected = value;
            PropertyChanged?.Invoke(this, new PropertyChangedEventArgs(nameof(IsSelected)));
        }
    }

    public FormatTile(OutputFormat format, string label, string color, double left, double top)
    {
        Format = format;
        Label = label;
    Detail = format switch
    {
        OutputFormat.Jpeg => "Photo",
        OutputFormat.Png => "Lossless",
        OutputFormat.Webp => "Web",
        OutputFormat.Heic => "Apple",
        OutputFormat.Tiff => "Print",
        OutputFormat.Pdf => "Document",
        _ => string.Empty
    };
        Brush = new SolidColorBrush(
            (WpfColor)WpfColorConverter.ConvertFromString(color));
        Left = left;
        Top = top;
    }

    public event PropertyChangedEventHandler? PropertyChanged;
}

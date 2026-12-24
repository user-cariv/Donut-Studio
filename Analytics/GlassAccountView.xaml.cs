using System.Windows;
using System.Windows.Media;

namespace Donut.Analytics;

internal partial class GlassAccountView : System.Windows.Controls.UserControl
{
    internal GlassAccountView() => InitializeComponent();
}

internal sealed partial class DonutAccountDialog
{
    partial void ConfigureGlass()
    {
        WindowStyle = WindowStyle.None;
        AllowsTransparency = true;
        Background = System.Windows.Media.Brushes.Transparent;
        MaxHeight = SystemParameters.WorkArea.Height - 24;
        var view = new GlassAccountView();
        Content = view;
        _authPanel = view.AuthPanel;
        _signedInPanel = view.SignedInPanel;
        _signInTabBtn = view.SignInTab;
        _createTabBtn = view.CreateTab;
        _nameGroup = view.NameGroup;
        _nameBox = view.NameInput;
        _emailBox = view.EmailInput;
        _passwordBox = view.PasswordInput;
        _passwordRevealBox = view.VisiblePassword;
        _revealBtn = view.RevealButton;
        _forgotBtn = view.ForgotButton;
        _submitBtn = view.SubmitButton;
        _statusText = view.Status;
        _signedInName = view.SignedName;
        _signedInEmail = view.SignedEmail;
        _signOutBtn = view.SignOutButton;

        _signInTabBtn.Click += (_, _) => SelectMode(false);
        _createTabBtn.Click += (_, _) => SelectMode(true);
        _submitBtn.Click += async (_, _) => await SubmitAuthAsync();
        _revealBtn.Click += (_, _) => TogglePasswordVisibility();
        _forgotBtn.Click += async (_, _) => await SendResetAsync();
        _signOutBtn.Click += async (_, _) => await HandleSignOutAsync();
        view.DoneButton.Click += (_, _) => Close();
        view.CloseButton.Click += (_, _) => Close();
        view.Header.MouseLeftButtonDown += (_, e) =>
        {
            if (e.LeftButton == System.Windows.Input.MouseButtonState.Pressed) DragMove();
        };
        PreviewKeyDown += (_, e) =>
        {
            if (e.Key == System.Windows.Input.Key.Escape) Close();
        };

        void SelectMode(bool create)
        {
            _createMode = create;
            ClearStatus();
            SyncAuthMode();
        }
    }

    partial void StyleGlassTab(System.Windows.Controls.Button button, bool active)
    {
        button.Background = active ? BrushFrom(0x76, 0x6A, 0x61) : System.Windows.Media.Brushes.Transparent;
        button.Foreground = active ? System.Windows.Media.Brushes.White : BrushFrom(0xDF, 0xD8, 0xD2);
    }
}

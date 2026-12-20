using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using System.Windows.Interop;
using Donut.Analytics;
using DonutLauncher.Services;

namespace DonutLauncher;

public partial class QuickOverlayWindow : Window
{
    readonly GameSessionTracker tracker;
    readonly ActiveGameSession? session;
    readonly DonutAccountSession account;
    readonly OverlayOptions options;
    readonly List<Button> buttons=new();
    static SolidColorBrush Ink(string hex)=>new((Color)ColorConverter.ConvertFromString(hex));
    const string Mint="#80E5EA",Muted="#CCD1D6";
    string active="";
    int revision;
    bool busy;
    static TextBlock Label(string text,double size=14,string color="#EAF0F8")=>new()
    {
        Text=text,FontSize=size,Foreground=Ink(color),FontWeight=size>=17?FontWeights.SemiBold:FontWeights.Normal,
        TextWrapping=TextWrapping.Wrap,VerticalAlignment=VerticalAlignment.Center
    };
    static WrapPanel Row()=>new(){Orientation=Orientation.Horizontal,Margin=new Thickness(0,6,0,0)};
    Button ActionButton(string title,Action action,bool accent=false)
    {
        var b=new Button{Content=title};
        if(accent){b.Foreground=Ink(Mint);b.Background=Ink("#224DE0C2");}
        b.Click+=(_,_)=>{try{action();}catch{Hint.Text="This action is unavailable.";}};
        buttons.Add(b);
        return b;
    }
    void Heading(string title,string sub)
    {
        Panel.Children.Add(Label(title,20));
        Panel.Children.Add(Label(sub,13,Muted));
    }
    internal QuickOverlayWindow(GameSessionTracker tracker,DonutAccountSession account,OverlayOptions options)
    {
        InitializeComponent();
        this.tracker=tracker;this.account=account;this.options=options;
        session=tracker.Current;
        TitleText.Text=session?.Game.Title??"Donut Launcher";
        Exit.Visibility=session==null?Visibility.Collapsed:Visibility.Visible;
        if(session==null)Resume.Content="Done";
        var timer=new System.Windows.Threading.DispatcherTimer { Interval=TimeSpan.FromSeconds(1) };
        timer.Tick+=(_,_)=>UpdateClock();
        Closed+=(_,_)=>{ revision++; timer.Stop(); };
        Loaded+=(_,_)=>{
            using var game=tracker.WindowProcess();
            var bounds=System.Windows.Forms.Screen.FromHandle(game?.MainWindowHandle??new WindowInteropHelper(this).Handle).WorkingArea;
            var dpi=VisualTreeHelper.GetDpi(this);
            Width=Math.Min(Width,bounds.Width/dpi.DpiScaleX);
            Height=Math.Min(Height,bounds.Height/dpi.DpiScaleY);
            Left=(bounds.Left+bounds.Width/2d)/dpi.DpiScaleX-Width/2;
            Top=(bounds.Top+bounds.Height/2d)/dpi.DpiScaleY-Height/2;
            Activate();
            UpdateClock();
            timer.Start();
            ShowFriends();
        };
    }

    void UpdateClock()
    {
        Clock.Text=DateTime.Now.ToString("t");
        Duration.Text=session==null?"◈  PREVIEW":(DateTime.UtcNow-session.StartedUtc).ToString(@"hh\:mm\:ss")+" played";
    }
    void DragHeader(object sender,MouseButtonEventArgs e){if(e.LeftButton==MouseButtonState.Pressed)DragMove();}
    void ResumeClick(object sender,RoutedEventArgs e)=>ResumeGame();
    void ResumeGame()
    {
        Close();
        if(session!=null)tracker.PresentWindow(session);
    }
    void ExitClick(object sender,RoutedEventArgs e)=>Confirm();

    void Transition(string prior,string page)
    {
        if(!SystemParameters.ClientAreaAnimation || prior.Length==0 ||
           Viewport.ActualWidth<1 || Viewport.ActualHeight<1)return;

        // Capture only the clipped viewport, never the entire scrollable list.
        var dpi=VisualTreeHelper.GetDpi(Viewport);
        var frame=new RenderTargetBitmap((int)Math.Ceiling(Viewport.ActualWidth*dpi.DpiScaleX),
            (int)Math.Ceiling(Viewport.ActualHeight*dpi.DpiScaleY),
            dpi.PixelsPerInchX,dpi.PixelsPerInchY,PixelFormats.Pbgra32);
        frame.Render(TransitionArea);
        frame.Freeze();
        Outgoing.Source=frame;
        int direction=page=="Friends"?-1:1;
        DoubleAnimation Motion(double from,double to,int ms)=>new(from,to,TimeSpan.FromMilliseconds(ms))
        {
            EasingFunction=new CubicEase{EasingMode=EasingMode.EaseOut},FillBehavior=FillBehavior.Stop
        };
        var fade=Motion(1,0,210);
        fade.Completed+=(_,_)=>{if(Outgoing.Source==frame)Outgoing.Source=null;};
        Outgoing.BeginAnimation(OpacityProperty,fade);
        Depart.BeginAnimation(TranslateTransform.XProperty,Motion(0,-12*direction,210));
        Slide.BeginAnimation(TranslateTransform.XProperty,Motion(18*direction,0,280));
        Panel.BeginAnimation(OpacityProperty,Motion(0,1,260));
    }

    void Build(string page)
    {
        var prior=active;
        revision++;
        active=page;
        if(prior!=page)Transition(prior,page);
        Viewport.ScrollToTop();
        buttons.Clear();
        Panel.Children.Clear();
        Hint.Text=options.Controller?"A  Select     B  Back     ·     "+options.Shortcut:"Esc  Resume     ·     "+options.Shortcut;
        Exit.IsEnabled=page!="Confirm";
        Resume.IsEnabled=page!="Confirm";
    }

    async void ShowFriends()
    {
        Build("Friends");
        Navigate(Resume);
        var ticket=revision;
        try { await Friends(ticket); }
        catch { if(ticket==revision) Heading("Friends","Friends unavailable"); }
    }

    void Confirm()
    {
        if(session==null)return;
        Build("Confirm");
        Heading("Close this game?","Save your progress first. Donut will ask the game to close normally.");
        var row=Row();
        var error=Label("",13,Muted);
        var cancel=ActionButton("Cancel",()=>{if(!busy)ShowFriends();},true);
        row.Children.Add(cancel);
        row.Children.Add(ActionButton("Close game",async ()=>{
            if(busy)return;
            if(tracker.Current!=session){Hint.Text="Game session has changed.";return;}
            busy=true;
            try
            {
                Hint.Text="Asking game to close…";
                row.IsEnabled=false;
                var result=await tracker.CloseActiveGameAsync(()=>{
                    if(!IsVisible)return;
                    Close();
                    tracker.PresentWindow(session);
                });
                if(IsVisible)
                {
                    if(result.Closed)Close();
                    else
                    {
                        Hint.Text=result.Message;
                        error.Text=result.Message;
                    }
                }
            }
            catch {Hint.Text="Could not complete the action.";}
            finally{busy=false;row.IsEnabled=true;if(IsVisible)Navigate(cancel);}
        }));
        Panel.Children.Add(row);Panel.Children.Add(error);Navigate(cancel);
    }

    async Task Friends(int ticket)
    {
        if(!account.IsSignedIn){Heading("Friends","Sign in to Donut to see friends.");return;}
        Heading("Friends","Loading friends…");
        var result=await DonutFriendsService.LoadBundleAsync(account);
        if(ticket!=revision)return;
        Panel.Children.Clear();
        Heading("Friends",!result.Ok?"Friends unavailable":result.Friends.Count==0?"No friends yet":$"{result.Friends.Count(x=>x.IsOnline)} online");
        foreach(var f in result.Friends.OrderByDescending(x=>x.IsOnline))
        {
            var row=Row();
            var name=Label(f.DisplayName,14,f.IsOnline?Mint:Muted);
            name.Width=125;
            row.Children.Add(name);
            var status=Label(f.IsOnline?string.IsNullOrEmpty(f.CurrentGame)?"Online":f.CurrentGame:"Offline",13,Muted);
            status.Width=135;
            row.Children.Add(status);
            row.Children.Add(ActionButton("Chat",()=>Chat(f)));
            if(session!=null)row.Children.Add(ActionButton("Invite",()=>Chat(f,"Want to play "+session.Game.Title+" together?")));
            Panel.Children.Add(row);
        }
        Panel.Children.Add(ActionButton("Refresh",ShowFriends));
    }
    async void Chat(DonutFriendsService.FriendProfile friend,string draft="")
    {
        Build("Chat");
        var back=ActionButton("Back to Friends",ShowFriends);
        Panel.Children.Add(back);Navigate(back);
        int ticket=revision;
        Heading(friend.DisplayName,"Recent messages");
        try
        {
            var data=await DonutFriendsService.LoadMessagesAsync(account,friend.UserId);
            if(ticket!=revision)return;
            if(!data.Ok){Hint.Text="Chat unavailable";return;}
            foreach(var msg in data.Messages.TakeLast(4))
                Panel.Children.Add(Label((msg.SenderId==account.UserId?"You":friend.DisplayName)+"   "+msg.Body,13,Muted));
            var edit=new TextBox{Text=draft,MaxLength=500,Margin=new Thickness(0,8,0,0)};
            Panel.Children.Add(edit);
            var row=Row();
            row.Children.Add(ActionButton("Send",async ()=>{
                if(busy || ticket!=revision || string.IsNullOrWhiteSpace(edit.Text))return;
                busy=true;
                try
                {
                    var result=await DonutFriendsService.SendMessageAsync(account,friend.UserId,edit.Text.Trim());
                    if(ticket==revision && result.Ok) Chat(friend);
                    else Hint.Text="Could not send the message.";
                }
                catch {Hint.Text="Message failed.";}
                finally{busy=false;}
            },true));
            row.Children.Add(ActionButton("Refresh",()=>Chat(friend,edit.Text)));
            Panel.Children.Add(row);
            edit.Focus();
        }
        catch {Hint.Text="Chat unavailable";}
    }
    Button? cursor;
    void Navigate(Button b)
    {
        if(cursor!=null)cursor.Tag=null;
        cursor=b;
        b.Tag="nav";
        b.Focus();
        b.BringIntoView();
    }
    public void HandleNav(OverlayNavCommand command)
    {
        if(!IsVisible || busy)return;
        if(command==OverlayNavCommand.Back)
        {
            if(active=="Friends")ResumeGame(); else ShowFriends();
            return;
        }
        var list=new[]{Resume,Exit}.Concat(buttons).Where(b=>b.IsVisible&&b.IsEnabled).ToList();
        if(list.Count==0)return;
        var current=list.FirstOrDefault(b=>b.IsKeyboardFocused) ?? cursor;
        if(current==null || !list.Contains(current)){Navigate(list[0]);return;}
        if(command==OverlayNavCommand.Select)
        {
            current.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
            return;
        }
        int step=command is OverlayNavCommand.Left or OverlayNavCommand.Up ? -1 : 1;
        Navigate(list[(list.IndexOf(current)+step+list.Count)%list.Count]);
    }
    void Window_KeyDown(object sender,KeyEventArgs e)
    {
        if(e.Key==Key.Escape){HandleNav(OverlayNavCommand.Back);e.Handled=true;return;}
        if(e.OriginalSource is TextBox or Slider)return;
        if(e.Key is Key.Left or Key.Right or Key.Up or Key.Down)
        {
            HandleNav(e.Key switch {Key.Up=>OverlayNavCommand.Up,Key.Down=>OverlayNavCommand.Down,Key.Left=>OverlayNavCommand.Left,_=>OverlayNavCommand.Right});
            e.Handled=true;
        }
    }
}

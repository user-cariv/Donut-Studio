using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Shapes;
using System.Windows.Media.Animation;
using System.Windows.Media.Imaging;
using System.Windows.Interop;
using Donut.Analytics;
using DonutLauncher.Services;
using NAudio.CoreAudioApi;
using Windows.Media.Control;
using Path=System.IO.Path;
using MediaSession=Windows.Media.Control.GlobalSystemMediaTransportControlsSession;

namespace DonutLauncher;

public partial class QuickOverlayWindow : Window
{
    readonly GameSessionTracker tracker;
    readonly ActiveGameSession? session;
    readonly DonutAccountSession account;
    readonly OverlayOptions options;
    readonly GameCapture capture;
    readonly Action<string,string> change;
    readonly Action console;
    readonly Func<Task> restart;
    readonly List<Button> buttons=new();
    readonly List<IDisposable> audio=new();
    readonly List<double> history=new();
    readonly string[] pages={"Overview","Friends","Music","Mixer","Capture","Notes","Game"};
    readonly string[] icons={"\uE9D9","\uE716","\uE8D6","\uE767","\uE714","\uE70F","\uE7FC"};
    static SolidColorBrush Ink(string hex)=>new((Color)ColorConverter.ConvertFromString(hex));
    const string Mint="#80E5EA",Muted="#CCD1D6";
    string active="";
    int revision;
    bool busy;
    readonly TextBlock[] counters=Enumerable.Range(0,4).Select(_=>Label("—",13)).ToArray();
    readonly Ellipse[] gauges=new Ellipse[3];
    readonly DockPanel top=new();
    readonly Grid stats=new(){Margin=new Thickness(0,2,0,4)};
    readonly TextBlock fps=Label("—",22,"#F9FCFF");
    readonly TextBlock metric=Label("",12,Muted);
    readonly TextBlock reading=Label("",11,Muted);
    readonly Polyline graph=new(){Stroke=Ink(Mint),StrokeThickness=2,StrokeLineJoin=PenLineJoin.Round};
    readonly Canvas chart=new(){Height=28,ClipToBounds=true};
    TextBlock? captureState;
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
    internal QuickOverlayWindow(GameSessionTracker tracker,DonutAccountSession account,OverlayOptions options,
        GameCapture capture,Action<string,string> change,Action console,Func<Task> restart)
    {
        InitializeComponent();
        this.tracker=tracker;this.account=account;this.options=options;this.capture=capture;
        this.change=change;this.console=console;this.restart=restart;
        session=tracker.Current;
        TitleText.Text=session?.Game.Title??"Donut Launcher";
        Exit.Visibility=session==null?Visibility.Collapsed:Visibility.Visible;
        if(session==null)Resume.Content="Done";
        var names=new[]{"CPU","GPU","RAM","VRAM"};
        for(int i=0;i<names.Length;i++)
        {
            stats.ColumnDefinitions.Add(new ColumnDefinition());
            var stack=new StackPanel();
            stack.Children.Add(Label(names[i],11,Muted));
            stack.Children.Add(counters[i]);
            var content=new Grid();
            content.Children.Add(stack);
            if(i<3)
            {
                var dial=new Grid{Width=22,Height=22,HorizontalAlignment=HorizontalAlignment.Right};
                dial.Children.Add(new Ellipse{Stroke=Ink("#24FFFFFF"),StrokeThickness=3});
                gauges[i]=new Ellipse{Stroke=Ink(Mint),StrokeThickness=3,StrokeDashArray=new DoubleCollection{0,22},
                    RenderTransformOrigin=new Point(.5,.5),RenderTransform=new RotateTransform(-90)};
                dial.Children.Add(gauges[i]);
                content.Children.Add(dial);
            }
            var card=new Border{Child=content,CornerRadius=new CornerRadius(13),Background=Ink("#21FFFFFF"),
                Padding=new Thickness(6,4,6,4),Margin=new Thickness(0,0,i==3?0:6,0)};
            Grid.SetColumn(card,i);stats.Children.Add(card);
        }
        for(int i=1;i<=3;i++)
        {
            var line=new Rectangle{Height=1,Fill=Ink("#12FFFFFF")};
            chart.SizeChanged+=(_,_)=>line.Width=chart.ActualWidth;
            Canvas.SetTop(line,i*7);
            chart.Children.Add(line);
        }
        chart.Children.Add(graph);
        fps.Margin=new Thickness(0,0,12,0);
        fps.Foreground=Ink(Mint);
        top.Children.Add(fps);
        top.Children.Add(metric);
        Loaded+=(_,_)=>{
            using var game=tracker.WindowProcess();
            var bounds=System.Windows.Forms.Screen.FromHandle(game?.MainWindowHandle??new WindowInteropHelper(this).Handle).WorkingArea;
            var dpi=VisualTreeHelper.GetDpi(this);
            Width=Math.Min(Width,bounds.Width/dpi.DpiScaleX);
            Height=Math.Min(Height,bounds.Height/dpi.DpiScaleY);
            Left=(bounds.Left+bounds.Width/2d)/dpi.DpiScaleX-Width/2;
            Top=(bounds.Top+bounds.Height/2d)/dpi.DpiScaleY-Height/2;
            Activate();
            ShowPage("Overview");
            Navigate(buttons[0]);
        };
        Closed+=(_,_)=>{ revision++;ReleaseMixer(); };
    }

    void DragHeader(object sender,MouseButtonEventArgs e){if(e.LeftButton==MouseButtonState.Pressed)DragMove();}
    void ResumeClick(object sender,RoutedEventArgs e)=>Close();
    void ExitClick(object sender,RoutedEventArgs e)=>Confirm(false);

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
        int direction=Array.IndexOf(pages,page)<Array.IndexOf(pages,prior)?-1:1;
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
        ReleaseMixer();
        buttons.Clear();
        var widths=Tabs.Children.OfType<Button>().Select(b=>b.Width).ToArray();
        Tabs.Children.Clear();
        Panel.Children.Clear();
        captureState=null;
        Hint.Text=options.Controller?"A  Select     B  Back     ·     "+options.Shortcut:"Esc  Resume     ·     "+options.Shortcut;
        for(int i=0;i<pages.Length;i++)
        {
            string id=pages[i];
            var b=ActionButton(id,()=>ShowPage(id),id==page);
            b.Margin=new Thickness(0);
            b.Padding=new Thickness(5,4,5,4);
            b.Height=27;
            b.ToolTip=id;
            b.Width=id==page?104:53;
            if(id==page){b.Background=Ink("#7958B9C0");b.Foreground=Brushes.White;}
            System.Windows.Automation.AutomationProperties.SetName(b,id);
            var group=new StackPanel{Orientation=Orientation.Horizontal,ClipToBounds=true};
            group.Children.Add(new TextBlock{Text=icons[i],FontSize=14,FontFamily=new FontFamily("Segoe MDL2 Assets"),VerticalAlignment=VerticalAlignment.Center});
            if(id==page)
            {
                var title=new TextBlock{Text=id,Margin=new Thickness(6,0,0,0)};
                if(prior!=id && SystemParameters.ClientAreaAnimation)
                    title.BeginAnimation(OpacityProperty,new DoubleAnimation(0,1,TimeSpan.FromMilliseconds(220)));
                group.Children.Add(title);
            }
            b.Content=group;
            if(widths.Length==pages.Length && widths[i]!=b.Width && SystemParameters.ClientAreaAnimation)
            {
                b.ClipToBounds=true;
                b.BeginAnimation(WidthProperty,new DoubleAnimation(widths[i],b.Width,TimeSpan.FromMilliseconds(220))
                    {EasingFunction=new CubicEase{EasingMode=EasingMode.EaseOut},FillBehavior=FillBehavior.Stop});
            }
            Tabs.Children.Add(b);
            if(id==page)Navigate(b);
        }
    }

    async void ShowPage(string page)
    {
        Build(page);
        var ticket=revision;
        try
        {
            switch(page)
            {
                case "Overview":
                    Panel.Children.Add(top);
                    Panel.Children.Add(chart);
                    Panel.Children.Add(stats);
                    Panel.Children.Add(reading);
                    var row=Row();
                    row.Children.Add(ActionButton(options.Pin&&options.Benchmarks?"Unpin metrics":"Pin metrics",()=>{
                        if(!options.Benchmarks){change("benchmarks","true");change("pin","true");}
                        else change("pin",(!options.Pin).ToString().ToLowerInvariant());
                        ShowPage("Overview");
                    },true));
                    var corner=ActionButton(options.Corner,()=>change("corner",options.Corner=="Top right"?"Top left":"Top right"));
                    corner.ToolTip="Switch benchmark corner";
                    corner.Click+=(_,_)=>corner.Content=options.Corner;
                    row.Children.Add(corner);
                    if(session!=null)row.Children.Add(ActionButton("Screenshot",()=>StartCapture("shot")));
                    row.Children.Add(ActionButton("Console mode",()=>{Close();console();}));
                    foreach(Button item in row.Children)item.Padding=new Thickness(7,5,7,5);
                    Panel.Children.Add(row);
                    break;
                case "Friends": await Friends(ticket); break;
                case "Music": await Music(ticket);break;
                case "Mixer":
                    Heading("Volume","Apps on the default audio output");
                    await System.Windows.Threading.Dispatcher.Yield(System.Windows.Threading.DispatcherPriority.Background);
                    if(ticket==revision)Mixer();
                    break;
                case "Notes": Notes();break;
                case "Capture": CapturePage();break;
                case "Game":
                    Heading(session?.Game.Title??"Game controls",session==null?"Launch a game from Donut to use these actions.":"Game Boost raises this game’s scheduling priority until you reset it or quit.");
                    var controls=Row();
                    if(session!=null)
                    {
                        controls.Children.Add(ActionButton("Game Boost",()=>Boost(true),true));
                        controls.Children.Add(ActionButton("Reset priority",()=>Boost(false)));
                        controls.Children.Add(ActionButton("Restart game",()=>Confirm(true)));
                    }
                    controls.Children.Add(ActionButton("Console mode",()=>{Close();console();}));
                    Panel.Children.Add(controls);
                    Panel.Children.Add(Label("QUICK LAUNCH",11,Muted));
                    var apps=Row();
                    apps.Children.Add(ActionButton("Spotify",()=>Launch("spotify:")));
                    apps.Children.Add(ActionButton("Discord",()=>Launch("discord:")));
                    apps.Children.Add(ActionButton("Steam",()=>Launch("steam://open/main")));
                    apps.Children.Add(ActionButton("Xbox",()=>Launch("xbox:")));
                    Panel.Children.Add(apps);
                    break;
            }
        }
        catch(Exception){if(ticket==revision)Hint.Text="Could not load this panel. Try again.";}
    }

    internal void RefreshStats(LiveBenchmarks live)
    {
        var v=live.Values;
        Clock.Text=DateTime.Now.ToString("t");
        Duration.Text=session==null?"◈  PREVIEW":(DateTime.UtcNow-session.StartedUtc).ToString(@"hh\:mm\:ss")+" played";
        if(capture.Active) Duration.Text=(capture.Buffering?"● Replay   ":"● REC   ")+Duration.Text;
        if(captureState!=null) captureState.Text=capture.Status;
        if(v.ms>0) history.Add(v.ms);
        if(history.Count>90)history.RemoveAt(0);
        if(active!="Overview")return;
        fps.Text=live.Denied?"FPS —":MainWindow.Value(v.fps)+" FPS";
        metric.Text=$"{MainWindow.Value(v.ms,"0.0")} ms     Avg  {MainWindow.Value(v.avg)}     1%  {MainWindow.Value(v.low)}     0.1%  {MainWindow.Value(v.rare)}";
        counters[0].Text=live.Cpu;counters[1].Text=live.Gpu;
        counters[2].Text=live.Ram;counters[3].Text=live.Vram;
        for(int i=0;i<gauges.Length;i++)
        {
            double value=i==2 ? live.RamPercent : double.TryParse(counters[i].Text.TrimEnd('%'),out var pct)?pct:0;
            gauges[i].StrokeDashArray=new DoubleCollection{Math.Clamp(value,0,100)*Math.PI*19/300,22};
        }
        reading.Text=live.Info;
        var peak=Math.Max(33,history.DefaultIfEmpty().Max());
        graph.Points=new PointCollection(history.Select((n,i)=>new Point(i*chart.ActualWidth/89,26-n/peak*24)));
    }

    void Confirm(bool reboot)
    {
        if(session==null)return;
        Build("Confirm");
        Heading(reboot?"Restart this game?":"Close this game?","Save your progress first. Donut will ask the game to close normally.");
        var row=Row();
        var cancel=ActionButton("Cancel",()=>ShowPage("Overview"),true);
        row.Children.Add(cancel);
        row.Children.Add(ActionButton(reboot?"Restart":"Close game",async ()=>{
            if(busy)return;
            if(tracker.Current!=session){Hint.Text="Game session has changed.";return;}
            busy=true;
            try
            {
                if(reboot){Close();await restart();return;}
                Hint.Text="Asking game to close…";
                var result=await tracker.CloseActiveGameAsync();
                if(result.Closed && IsVisible)Close();
                else Hint.Text=result.Message;
            }
            catch {Hint.Text="Could not complete the action.";}
            finally{busy=false;}
        }));
        Panel.Children.Add(row);Navigate(cancel);
    }

    void Boost(bool on)
    {
        using var p=tracker.WindowProcess();
        if(p==null){Hint.Text="Waiting for the game window.";return;}
        p.PriorityClass=on?ProcessPriorityClass.AboveNormal:ProcessPriorityClass.Normal;
        Hint.Text=on?"Game Boost active":"Priority reset";
    }
    static void Launch(string target)=>Process.Start(new ProcessStartInfo(target){UseShellExecute=true});
    void Notes()
    {
        Heading("Notes","Saved on this PC for this game.");
        var key=MainWindow.SessionFolder(account.UserId??"","notes",session?.Game.Id??"launcher");
        string file=Path.Combine(GameAssistant.DataDirectory,key+".txt");
        var edit=new TextBox{Text=File.Exists(file)?File.ReadAllText(file):"",AcceptsReturn=true,TextWrapping=TextWrapping.Wrap,
            Height=69,Margin=new Thickness(0,10,0,10),VerticalScrollBarVisibility=ScrollBarVisibility.Auto,MaxLength=12000};
        Panel.Children.Add(edit);
        Panel.Children.Add(ActionButton("Save note",()=>{File.WriteAllText(file,edit.Text);Hint.Text="Note saved";},true));
    }

    async Task Friends(int ticket)
    {
        Panel.Children.Add(ActionButton("Close Friends",()=>ShowPage("Overview")));
        if(!account.IsSignedIn){Heading("Friends","Sign in to Donut to see friends.");return;}
        Heading("Friends","Loading friends…");
        var result=await DonutFriendsService.LoadBundleAsync(account);
        if(ticket!=revision)return;
        Panel.Children.RemoveRange(1,Panel.Children.Count-1);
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
        Panel.Children.Add(ActionButton("Refresh",()=>ShowPage("Friends")));
    }
    async void Chat(DonutFriendsService.FriendProfile friend,string draft="")
    {
        Build("Chat");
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
    async Task Music(int ticket)
    {
        Heading("Music","Finding the current track…");
        var manager=await GlobalSystemMediaTransportControlsSessionManager.RequestAsync();
        if(ticket!=revision)return;
        var player=manager.GetSessions().FirstOrDefault(s=>s.SourceAppUserModelId.Contains("spotify",StringComparison.OrdinalIgnoreCase))??manager.GetCurrentSession();
        var song=player==null?null:await player.TryGetMediaPropertiesAsync();
        if(ticket!=revision)return;
        Panel.Children.Clear();
        Heading(song?.Title??"Music",song?.Artist??"Play music in Spotify or another Windows media app.");
        var row=Row();
        if(player!=null)
        {
            row.Children.Add(ActionButton("Previous",()=>Media(player,-1)));
            row.Children.Add(ActionButton("Play / Pause",()=>Media(player,0),true));
            row.Children.Add(ActionButton("Next",()=>Media(player,1)));
        }
        row.Children.Add(ActionButton("Open Spotify",()=>Launch("spotify:")));
        row.Children.Add(ActionButton("Refresh",()=>ShowPage("Music")));
        Panel.Children.Add(row);
    }
    async void Media(MediaSession player,int direction)
    {
        int ticket=revision;
        try
        {
            bool ok=direction<0?await player.TrySkipPreviousAsync():direction>0?await player.TrySkipNextAsync():await player.TryTogglePlayPauseAsync();
            if(!ok){Hint.Text="Player does not support this action.";return;}
            await Task.Delay(400);
            if(ticket==revision)ShowPage("Music");
        }
        catch {Hint.Text="Player unavailable";}
    }
    void ReleaseMixer()
    {
        foreach(var a in audio.AsEnumerable().Reverse())a.Dispose();
        audio.Clear();
    }
    void Mixer()
    {
        var devices=new MMDeviceEnumerator();audio.Add(devices);
        var device=devices.GetDefaultAudioEndpoint(DataFlow.Render,Role.Multimedia);audio.Add(device);
        var sessions=device.AudioSessionManager.Sessions;
        for(int i=0;i<sessions.Count;i++)
        {
            try
            {
                var app=sessions[i];audio.Add(app);
                string name="System sounds";
                if(app.GetProcessID!=0)
                {
                    using var p=Process.GetProcessById((int)app.GetProcessID);
                    name=p.ProcessName;
                }
                var row=Row();
                var title=Label(name);
                title.Width=110;
                row.Children.Add(title);
                var volume=app.SimpleAudioVolume;
                var slider=new Slider{Value=volume.Volume*100,Minimum=0,Maximum=100,Width=150,VerticalAlignment=VerticalAlignment.Center};
                slider.ValueChanged+=(_,_)=>{try{volume.Volume=(float)slider.Value/100;}catch{}};
                row.Children.Add(slider);
                row.Children.Add(ActionButton("−",()=>slider.Value-=5));
                row.Children.Add(ActionButton("+",()=>slider.Value+=5));
                row.Children.Add(ActionButton("Mute",()=>volume.Mute=!volume.Mute));
                Panel.Children.Add(row);
            }
            catch { }
        }
    }
    void CapturePage()
    {
        Heading("Capture","Active game window only. Video has no audio. Replay keeps recent frames in memory at 720p / 15 FPS.");
        captureState=Label(capture.Status,14,Mint);
        Panel.Children.Add(captureState);
        var row=Row();
        if(session!=null)
        {
            row.Children.Add(ActionButton("Screenshot",()=>StartCapture("shot")));
            if(capture.Active)
            {
                if(capture.Buffering)row.Children.Add(ActionButton("Save replay",async()=>await capture.SaveReplay(),true));
                row.Children.Add(ActionButton("Stop",async ()=>{
                    capture.Stop();
                    var ticket=revision;
                    for(int i=0;i<60 && capture.Active;i++)await Task.Delay(100);
                    if(ticket==revision)ShowPage("Capture");
                }));
            }
            else
            {
                row.Children.Add(ActionButton("Record",()=>StartCapture("video"),true));
                row.Children.Add(ActionButton("Start replay",()=>StartCapture("replay")));
            }
        }
        row.Children.Add(ActionButton("Open folder",()=>{Directory.CreateDirectory(GameCapture.Folder);Launch(GameCapture.Folder);}));
        Panel.Children.Add(row);
    }
    async void StartCapture(string mode)
    {
        try
        {
            var p=tracker.WindowProcess();
            if(p==null){Hint.Text="Launch a game first.";return;}
            Close();
            if(mode=="shot")await capture.Screenshot(p);
            else await capture.Start(p,options,mode=="replay");
        }
        catch { Hint.Text="Capture unavailable."; }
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
            if(active=="Overview")Close();
            else ShowPage(active=="Chat"?"Friends":"Overview");
            return;
        }
        var list=buttons.Concat(new[]{Resume,Exit}).Where(b=>b.IsVisible&&b.IsEnabled).ToList();
        if(list.Count==0)return;
        var current=list.FirstOrDefault(b=>b.IsKeyboardFocused) ?? cursor;
        if(current==null || !list.Contains(current)){Navigate(list[0]);return;}
        if(command==OverlayNavCommand.Select)
        {
            current.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
            return;
        }
        var tabs=list.Where(b=>Tabs.Children.Contains(b)).ToList();
        var body=list.Except(tabs).Where(b=>b!=Resume && b!=Exit).ToList();
        var footer=list.Where(b=>b==Exit || b==Resume).Reverse().ToList();
        var sections=new[]{tabs,body,footer}.Where(group=>group.Count>0).ToList();
        int section=sections.FindIndex(group=>group.Contains(current));
        var row=sections[section];
        int step=command is OverlayNavCommand.Left or OverlayNavCommand.Up ? -1 : 1;
        int i=row.IndexOf(current)+step;
        if(command is OverlayNavCommand.Up or OverlayNavCommand.Down)
        {
            int next=(section+step+sections.Count)%sections.Count;
            var target=sections[next];
            if(row==body && i>=0 && i<body.Count)Navigate(body[i]);
            else Navigate(target==tabs ? tabs.FirstOrDefault(b=>Equals(b.ToolTip,active))??tabs[0] : target[0]);
            return;
        }
        var button=row[(i+row.Count)%row.Count];
        if(row==tabs)ShowPage((string)button.ToolTip);
        else Navigate(button);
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
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Threading;
using DonutLauncher.Services;

namespace DonutLauncher;

public sealed class OverlayOptions
{
    public bool Enabled { get; set; } = true;
    public bool Controller { get; set; } = true;
    public bool Benchmarks { get; set; }
    public bool Pin { get; set; } = true;
    public string Shortcut { get; set; } = "Alt + D";
    private string _corner="Top left";
    public string Corner
    {
        get => _corner;
        set => _corner=value is "Top right" or "Bottom right" ? "Top right" : "Top left";
    }
    public string Detail { get; set; } = "Full";
    public string Opacity { get; set; } = "90";
    public string Quality { get; set; } = "720p";
    public string Rate { get; set; } = "30";
    public string Replay { get; set; } = "30";
    public bool Reports { get; set; } = true;
    internal static bool TryShortcut(string? chord,out uint mods,out uint key)
    {
        mods=0;key=0;
        if(string.IsNullOrEmpty(chord) || chord.Length>32) return false;
        var parts=chord.Split(" + ",StringSplitOptions.None);
        for(int i=0;i<parts.Length-1;i++)
        {
            uint flag=parts[i] switch {"Ctrl"=>2u,"Alt"=>1u,"Shift"=>4u,_=>0u};
            if(flag==0 || (mods & flag)!=0) return false;
            mods|=flag;
        }
        var last=parts[^1];
        if(last.Length==1 && (last[0] is >= 'A' and <= 'Z' or >= '0' and <= '9'))
        {
            if((mods & 3)==0) return false;
            key=last[0];
        }
        else if(last.StartsWith('F') && uint.TryParse(last.AsSpan(1),out uint n) &&
            n is >=1 and <=11 && last=="F"+n) key=111+n;
        else return false;
        return !(mods==1 && key==115);
    }

    public bool Change(string key,string value)
    {
        switch(key)
        {
            case "enabled": Enabled=value=="true"; break;
            case "controller": Controller=value=="true"; break;
            case "benchmarks": Benchmarks=value=="true"; break;
            case "pin": Pin=value=="true"; break;
            case "reports": Reports=value=="true"; break;
            case "shortcut" when TryShortcut(value,out _,out _): Shortcut=value; break;
            case "corner" when value is "Top left" or "Top right": Corner=value; break;
            case "detail" when value is "Full" or "Compact" or "FPS only": Detail=value; break;
            case "opacity" when value is "70" or "80" or "90" or "100": Opacity=value; break;
            case "quality" when value is "720p" or "1080p": Quality=value; break;
            case "rate" when value is "30" or "60": Rate=value; break;
            case "replay" when value is "15" or "30" or "60": Replay=value; break;
            default: return false;
        }
        return true;
    }
}

public partial class MainWindow
{
    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr window,int id,uint mods,uint key);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr window,int id);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern IntPtr SetWindowLongPtrW(IntPtr h,int index,IntPtr value);
    [DllImport("user32.dll")] static extern IntPtr GetWindowLongPtrW(IntPtr h,int index);
    private IntPtr _overlayHook;
    private readonly DispatcherTimer _metricsTimer = new() {Interval=TimeSpan.FromMilliseconds(750)};
    private ActiveGameSession? _observed;
    private LiveBenchmarks? _live;
    private bool _sampling;
    private Window? _hud;
    private readonly TextBlock _hudText = new() {Foreground=Brushes.White,FontSize=13,FontWeight=FontWeights.SemiBold,LineHeight=21};
    private readonly GameCapture _capture = new();
    private static string ReportsDir => Path.Combine(GameAssistant.DataDirectory,"Reports");
    private void SetupOverlay(IntPtr hwnd)
    {
        _overlayHook=hwnd;
        _state.Overlay ??= new();
        HwndSource.FromHwnd(hwnd)?.AddHook(OverlayKey);
        _metricsTimer.Tick+=async (_,_)=>await ReadOverlay();
    }
    private IntPtr OverlayKey(IntPtr h,int msg,IntPtr w,IntPtr l,ref bool handled)
    {
        if(msg==0x312 && w.ToInt32()==1248)
        {
            handled=true;
            Dispatcher.BeginInvoke(()=>ToggleQuickOverlay());
        }
        return IntPtr.Zero;
    }
    private void BindShortcut()
    {
        UnregisterHotKey(_overlayHook,1248);
        if(!_state.Overlay.Enabled || _observed==null) return;
        var chord=_state.Overlay.Shortcut;
        if(!OverlayOptions.TryShortcut(chord,out var mods,out var key) ||
            !RegisterHotKey(_overlayHook,1248,0x4000u|mods,key))
            PostMessage(new{type="toast",text="Shortcut in use. Choose another in Settings > Overlay."});
    }
    private void ApplyOverlayChoice(string key,string value)
    {
        if(key=="shortcut" && value!=_state.Overlay.Shortcut)
        {
            if(!OverlayOptions.TryShortcut(value,out var mods,out var virtualKey) ||
                !RegisterHotKey(_overlayHook,1249,0x4000u|mods,virtualKey))
            {
                PostMessage(new {type="overlayOptions",overlay=_state.Overlay});
                PostMessage(new {type="toast",text="Shortcut unavailable. Your previous shortcut is still set."});
                return;
            }
            UnregisterHotKey(_overlayHook,1249);
        }
        if(!_state.Overlay.Change(key,value)) return;
        GameAssistant.SaveState(_state);
        if(key is "shortcut" or "enabled") BindShortcut();
        if(!_state.Overlay.Enabled) { _capture.Stop(); _quickOverlay?.Close(); }
        UpdateMonitoring();
        PostMessage(new {type="overlayOptions",overlay=_state.Overlay});
    }
    private void MonitorSession()
    {
        EndMonitoring();
        _observed=_sessionTracker.Current;
        BindShortcut();
        UpdateMonitoring();
    }
    private void UpdateMonitoring()
    {
        var options=_state.Overlay;
        if(_observed!=null || _quickOverlay!=null) _metricsTimer.Start();
        else _metricsTimer.Stop();
        if((_observed!=null && (options.Benchmarks || _capture.Active)) || _quickOverlay!=null) _live??=new();
        else { _live?.Dispose(); _live=null; }
        if(_observed==null || !options.Benchmarks || !options.Pin) _hud?.Hide();
        _=ReadOverlay();
    }
    internal static string Value(double n,string format="0") => n>0?n.ToString(format):"—";
    private async Task ReadOverlay()
    {
        if(_sampling) return;
        if(_observed!=null && _sessionTracker.Current!=_observed) {EndMonitoring();return;}
        if(_observed!=null && _capture.Active) _live??=new();
        if(_observed!=null && !_capture.Active && !_state.Overlay.Benchmarks && _quickOverlay==null)
        {
            _live?.Dispose(); _live=null; _hud?.Hide();
            return;
        }
        if(_live is not {} live) return;
        _sampling=true;
        try
        {
            int pid=_observed?.WindowPid??0;
            if(_state.Overlay.Benchmarks || _quickOverlay!=null) await Task.Run(()=>live.Sample(pid));
            if(_live!=live) return;
            _quickOverlay?.RefreshStats(live);
            var opt=_state.Overlay;
            bool pinned=opt.Benchmarks && opt.Pin;
            if(_observed==null || (!pinned && !_capture.Active) || pid==0 || _quickOverlay!=null)
            { _hud?.Hide();return; }
            using var process=_sessionTracker.WindowProcess();
            if(process==null || process.MainWindowHandle!=GetForegroundWindow()) { _hud?.Hide();return; }
            var n=live.Values;
            string line=live.Denied?"FPS restricted":$"{Value(n.fps)} FPS";
            if(opt.Detail!="FPS only") line+=$"    {Value(n.ms,"0.0")} ms    GPU {live.Gpu}";
            if(opt.Detail=="Full") line+=$"\nCPU {live.Cpu}    RAM {live.Ram}    VRAM {live.Vram}\nAvg {Value(n.avg)}    1% {Value(n.low)}    0.1% {Value(n.rare)}";
            if(!pinned) line="";
            if(_capture.Active) line=(_capture.Buffering?"Replay on":"REC")+(pinned?"    "+line:"");
            _hudText.Text=line;
            if(_hud==null)
            {
                var hud=new Window { ShowActivated=false,ShowInTaskbar=false,WindowStyle=WindowStyle.None,
                    AllowsTransparency=true,Background=Brushes.Transparent,Topmost=true,ResizeMode=ResizeMode.NoResize,
                    SizeToContent=SizeToContent.WidthAndHeight,IsHitTestVisible=false,
                    Content=new Border{CornerRadius=new CornerRadius(14),Background=new SolidColorBrush(Color.FromRgb(16,23,34)),
                    BorderThickness=new Thickness(3,0,0,0),BorderBrush=Brushes.Turquoise,Padding=new Thickness(15,9,15,9),Child=_hudText}};
                hud.SourceInitialized+=(_,_)=>{
                    var h=new WindowInteropHelper(hud).Handle;
                    SetWindowLongPtrW(h,-20,new IntPtr(GetWindowLongPtrW(h,-20).ToInt64()|0x080000A0));
                };
                _hud=hud;
            }
            _hud.Opacity=opt.Opacity switch {"70"=>.7,"80"=>.8,"100"=>1,_=>.9};
            _hudText.Foreground=_capture.Active?Brushes.LightSalmon:Brushes.White;
            if(!_hud.IsVisible) _hud.Show();
            _hud.UpdateLayout();
            var bounds=System.Windows.Forms.Screen.FromHandle(process.MainWindowHandle).WorkingArea;
            var dpi=VisualTreeHelper.GetDpi(_hud);
            _hud.Left=opt.Corner=="Top right"?bounds.Right/dpi.DpiScaleX-_hud.ActualWidth-18:bounds.Left/dpi.DpiScaleX+18;
            _hud.Top=bounds.Top/dpi.DpiScaleY+18;
        }
        catch(Exception ex){ Debug.WriteLine(ex.Message); }
        finally { _sampling=false; }
    }
    private void EndMonitoring()
    {
        var session=_observed;
        _observed=null;
        _capture.Stop();
        _metricsTimer.Stop();
        UnregisterHotKey(_overlayHook,1248);
        _hud?.Hide();
        if(session!=null && _live!=null && _state.Overlay.Reports && _state.Overlay.Benchmarks)
        {
            var n=_live.Values;
            try
            {
                Directory.CreateDirectory(ReportsDir);
                File.WriteAllText(Path.Combine(ReportsDir,$"{DateTime.Now:yyyyMMdd-HHmmss}.txt"),
                    $"{session.Game.Title}\nPlayed {DateTime.UtcNow-session.StartedUtc:hh\\:mm\\:ss}\nAverage FPS  {Value(n.avg)}\n1% low  {Value(n.low)}\n0.1% low  {Value(n.rare)}\n{_live.Info}");
            }
            catch(Exception ex){Debug.WriteLine(ex.Message);}
        }
        _live?.Dispose(); _live=null;
    }
    private void OpenReports()
    {
        Directory.CreateDirectory(ReportsDir);
        Process.Start(new ProcessStartInfo(ReportsDir){UseShellExecute=true});
    }
    private void ShutdownOverlay()
    {
        _quickOverlay?.Close();
        EndMonitoring();
        _hud?.Close();
    }
    private void ToggleQuickOverlay()
    {
        if(_quickOverlay!=null){_quickOverlay.Close();return;}
        if(!_state.Overlay.Enabled) {PostMessage(new{type="toast",text="Enable the overlay in Settings first."});return;}
        var session=_sessionTracker.Current;
        _hud?.Hide();
        var view=new QuickOverlayWindow(_sessionTracker,_account,_state.Overlay,_capture,ApplyOverlayChoice,
            ()=>RestoreConsoleModeToFront(),()=>RestartGame(session));
        _quickOverlay=view;
        _controllerMonitor.OverlayVisible=_state.Overlay.Controller;
        view.Closed+=(_,_)=>{
            _controllerMonitor.OverlayVisible=false;
            _quickOverlay=null;
            UpdateMonitoring();
        };
        view.Show();
        UpdateMonitoring();
    }
    private async Task RestartGame(ActiveGameSession? session)
    {
        if(session==null || session!=_sessionTracker.Current) return;
        using var p=_sessionTracker.WindowProcess();
        if(p==null || !p.CloseMainWindow()) return;
        using var timeout=new System.Threading.CancellationTokenSource(30000);
        try {await p.WaitForExitAsync(timeout.Token);}
        catch(OperationCanceledException){return;}
        if(!IsLoaded || (_sessionTracker.Current!=null && session!=_sessionTracker.Current)) return;
        using var proc=GameAssistant.LaunchAndTrack(session.Game);
        _sessionTracker.StartSession(session.Game,session.FromConsole,proc);
        MonitorSession();
    }
}
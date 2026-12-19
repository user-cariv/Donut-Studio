using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Threading;
using System.Threading.Tasks;
using Windows.Media.Core;
using Windows.Media.MediaProperties;
using Windows.Media.Transcoding;
using Windows.Storage;
using Windows.Storage.Streams;

namespace DonutLauncher.Services;

internal sealed class GameCapture
{
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr window);
    [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr window,IntPtr dc);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr window,out Rectangle rect);
    [DllImport("gdi32.dll")] static extern bool StretchBlt(IntPtr dst,int x,int y,int w,int h,IntPtr src,int sx,int sy,int sw,int sh,uint mode);
    private CancellationTokenSource? source;
    private readonly object gate=new();
    private readonly Queue<byte[]> buffer=new();
    private long bytes;
    private int replayRate;
    public bool Active => source!=null;
    public bool Buffering {get;private set;}
    public string Status {get;private set;}="Video only · Game window";
    public static string Folder => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyVideos),"Donut");
    private static string FilePath(string ext)
    {
        Directory.CreateDirectory(Folder);
        return Path.Combine(Folder,DateTime.Now.ToString("yyyyMMdd-HHmmss-fff")+ext);
    }
    private static Bitmap? Grab(Process p,int height)
    {
        p.Refresh();
        if(p.HasExited || p.MainWindowHandle==IntPtr.Zero) return null;
        var h=p.MainWindowHandle;
        if(h!=GetForegroundWindow() || !GetClientRect(h,out var rect) || rect.Width<=0 || rect.Height<=0) return null;
        int width=height==0?rect.Width:height*16/9;
        if(height==0) height=rect.Height;
        var image=new Bitmap(width,height,PixelFormat.Format32bppRgb);
        using var g=Graphics.FromImage(image);
        double fit=Math.Min((double)width/rect.Width,(double)height/rect.Height);
        int w=(int)(fit*rect.Width),t=(int)(fit*rect.Height);
        var dc=GetDC(h);
        var dst=g.GetHdc();
        bool ok;
        try {ok=dc!=IntPtr.Zero && StretchBlt(dst,(width-w)/2,(height-t)/2,w,t,dc,0,0,rect.Width,rect.Height,0x00CC0020);}
        finally { g.ReleaseHdc(dst);ReleaseDC(h,dc); }
        if(ok && h==GetForegroundWindow()) return image;
        image.Dispose();
        return null;
    }

    public async Task Screenshot(Process process)
    {
        using(process)
        {
            for(int i=0;i<15;i++)
            {
                await Task.Delay(120);
                using var frame=Grab(process,0);
                if(frame==null) continue;
                frame.Save(FilePath(".png"),ImageFormat.Png);
                Status="Screenshot saved";
                return;
            }
            Status="Game window was not active";
        }
    }

    public void Stop()
    {
        source?.Cancel();
        lock(gate) { buffer.Clear(); bytes=0; }
    }

    public async Task Start(Process process,OverlayOptions options,bool replay)
    {
        using(process)
        {
            if(Active) return;
            using var control=new CancellationTokenSource();
            source=control;
            Buffering=replay;
            var token=control.Token;
            var height=options.Quality=="1080p"?1080:720;
            int fps=options.Rate=="60"?60:30;
            Status=replay?"Replay active":"Recording";
            try
            {
                await Task.Run(async ()=>{
                    if(replay)
                    {
                        replayRate=15;
                        var limit=(int.TryParse(options.Replay,out var seconds)?Math.Clamp(seconds,15,60):30)*replayRate;
                        while(!token.IsCancellationRequested && !process.HasExited)
                        {
                            long start=Environment.TickCount64;
                            using var frame=Grab(process,720);
                            if(frame!=null)
                            {
                                using var stream=new MemoryStream();
                                frame.Save(stream,ImageFormat.Jpeg);
                                lock(gate)
                                {
                                    if(token.IsCancellationRequested) break;
                                    buffer.Enqueue(stream.ToArray()); bytes+=stream.Length;
                                    while(buffer.Count>limit || bytes>96*1024*1024) bytes-=buffer.Dequeue().Length;
                                }
                            }
                            await Task.Delay((int)Math.Max(1,1000/replayRate-(Environment.TickCount64-start)),token);
                        }
                    }
                    else
                    {
                        var clock=Stopwatch.StartNew();
                        var due=TimeSpan.Zero;
                        var interval=TimeSpan.FromSeconds(1d/fps);
                        await Encode(height,fps,async ()=>{
                            while(!token.IsCancellationRequested && !process.HasExited)
                            {
                                var delay=due-clock.Elapsed;
                                if(delay>TimeSpan.Zero) await Task.Delay(delay);
                                var frame=Grab(process,height);
                                if(frame!=null)
                                {
                                    var now=clock.Elapsed;
                                    due=now+interval;
                                    return (frame,now);
                                }
                                await Task.Delay(100);
                            }
                            return (null,TimeSpan.Zero);
                        });
                    }
                });
                Status=replay?"Replay stopped":"Recording saved";
            }
            catch(OperationCanceledException){Status="Replay stopped";}
            catch(Exception){Status="Capture unavailable for this game or device";}
            finally
            {
                source=null; Buffering=false;
                lock(gate){buffer.Clear();bytes=0;}
            }
        }
    }

    public async Task SaveReplay()
    {
        byte[][] copy;
        lock(gate) copy=buffer.ToArray();
        if(copy.Length==0){Status="Play with replay enabled first";return;}
        int index=0;
        try
        {
            await Task.Run(()=>Encode(720,replayRate,()=>{
                if(index>=copy.Length) return Task.FromResult<(Bitmap?,TimeSpan)>((null,TimeSpan.Zero));
                using var stream=new MemoryStream(copy[index]);
                using var frame=new Bitmap(stream);
                return Task.FromResult<(Bitmap?,TimeSpan)>((new Bitmap(frame),TimeSpan.FromSeconds((double)index++/replayRate)));
            }));
            Status="Replay saved";
        }
        catch {Status="Unable to save replay";}
    }

    private static async Task Encode(int height,int rate,Func<Task<(Bitmap? frame,TimeSpan time)>> next,string? outputFolder=null)
    {
        int width=height*16/9;
        var props=VideoEncodingProperties.CreateUncompressed(MediaEncodingSubtypes.Bgra8,(uint)width,(uint)height);
        props.FrameRate.Numerator=(uint)rate;
        props.FrameRate.Denominator=1;
        var frames=new MediaStreamSource(new VideoStreamDescriptor(props)){BufferTime=TimeSpan.Zero};
        frames.Starting+=(_,e)=>e.Request.SetActualStartPosition(TimeSpan.Zero);
        var period=TimeSpan.FromSeconds(1d/rate);
        TimeSpan? first=null;
        frames.SampleRequested+=async (_,e)=>{
            var d=e.Request.GetDeferral();
            try
            {
                var (img,time)=await next();
                using var frame=img;
                if(frame==null) {e.Request.Sample=null;return;}
                first??=time;
                var stamp=time-first.Value;
                var data=frame.LockBits(new Rectangle(0,0,width,height),ImageLockMode.ReadOnly,PixelFormat.Format32bppRgb);
                byte[] raw=new byte[width*height*4];
                try{Marshal.Copy(data.Scan0,raw,0,raw.Length);}
                finally{frame.UnlockBits(data);}
                var sample=MediaStreamSample.CreateFromBuffer(raw.AsBuffer(),stamp);
                sample.Duration=period;
                e.Request.Sample=sample;

            }
            catch { e.Request.Sample=null; }
            finally { d.Complete(); }
        };
        var profile=MediaEncodingProfile.CreateMp4(height==1080?VideoEncodingQuality.HD1080p:VideoEncodingQuality.HD720p);
        profile.Audio=null;
        profile.Video.FrameRate.Numerator=(uint)rate;
        profile.Video.FrameRate.Denominator=1;
        string file=outputFolder==null?FilePath(".mp4"):"overlay-capture.mp4";
        var dir=await StorageFolder.GetFolderFromPathAsync(outputFolder??Folder);
        var output=await dir.CreateFileAsync(Path.GetFileName(file),CreationCollisionOption.GenerateUniqueName);
        using var stream=await output.OpenAsync(FileAccessMode.ReadWrite);
        var transcoder=new MediaTranscoder{HardwareAccelerationEnabled=true};
        var job=await transcoder.PrepareMediaStreamSourceTranscodeAsync(frames,stream,profile);
        if(!job.CanTranscode) throw new InvalidOperationException();
        await job.TranscodeAsync();
        if(first==null || stream.Size==0) throw new InvalidOperationException("No game frames captured.");
    }
}
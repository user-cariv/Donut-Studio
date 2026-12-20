using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading.Tasks;

namespace DonutLauncher.Services;

internal sealed class FrameStats
{
    // Bins of 0.1 ms. Fixed memory even for long play sessions.
    private readonly int[] bins = new int[10001];
    private readonly Queue<(long tick,double ms)> recent = new();
    private double total;
    private int count;
    internal void Add(double ms, long tick)
    {
        if (!(ms > 0 && ms <= 10000)) return;
        lock (bins)
        {
            bins[Math.Clamp((int)Math.Round(ms * 10),1,10000)]++;
            total += ms;
            count++;
            recent.Enqueue((tick, ms));
            Trim(tick);
        }
    }
    private void Trim(long tick)
    {
        while (recent.Count > 0 && recent.Peek().tick < tick - 1200) recent.Dequeue();
    }
    internal (double fps,double ms,double avg,double low,double rare) Read(long tick)
    {
        lock (bins)
        {
            Trim(tick);
            double Slowest(int divisor)
            {
                if (count < divisor) return 0;
                int n = count / divisor, left = n;
                double sum = 0;
                for (int i = bins.Length - 1; i > 0 && left > 0; i--)
                {
                    int take = Math.Min(left, bins[i]);
                    sum += take * i;
                    left -= take;
                }
                return n * 10000d / sum;
            }
            var ms = recent.Count == 0 ? 0 : recent.Average(x => x.ms);
            return (ms > 0 ? 1000 / ms : 0, ms, total > 0 ? count * 1000 / total : 0, Slowest(100), Slowest(1000));
        }
    }
}

internal sealed class LiveBenchmarks : IDisposable
{
    [DllImport("kernel32.dll")] static extern bool GetSystemTimes(out long idle,out long kernel,out long user);
    [DllImport("kernel32.dll")] static extern bool GlobalMemoryStatusEx(ref Memory status);
    [StructLayout(LayoutKind.Sequential)] struct Memory
    {
        public uint Size, Load;
        public ulong Total, Free, Page, PageFree, Virtual, VirtualFree, Extended;
    }
    [DllImport("pdh.dll",CharSet=CharSet.Unicode)] static extern uint PdhOpenQuery(string? src, IntPtr data,out IntPtr query);
    [DllImport("pdh.dll",CharSet=CharSet.Unicode)] static extern uint PdhAddEnglishCounter(IntPtr q,string path,IntPtr data,out IntPtr counter);
    [DllImport("pdh.dll")] static extern uint PdhCollectQueryData(IntPtr q);
    [DllImport("pdh.dll")] static extern uint PdhCloseQuery(IntPtr q);
    [DllImport("pdh.dll",CharSet=CharSet.Unicode)] static extern uint PdhGetFormattedCounterArray(IntPtr c,uint format,ref uint bytes,out uint n,IntPtr buffer);
    [StructLayout(LayoutKind.Sequential)] struct Item { public IntPtr Name; public uint Status; public double Value; }
    private IntPtr query, gpu, vram;
    private long oldIdle, oldTotal;
    private readonly FrameStats frames = new();
    private readonly string trace = "Donut-" + Guid.NewGuid().ToString("N");
    private static readonly string Tool = Path.Combine(AppContext.BaseDirectory,"Assets","PresentMon","PresentMon.exe");
    private Process? helper;
    private volatile bool stopped;
    private int attemptedPid;
    private readonly object gate = new();
    public double RamPercent { get; private set; }
    public string Cpu = "—", Ram = "—", Gpu = "—", Vram = "—";
    public volatile string Info = "Waiting for a game";
    public volatile bool Denied;
    public (double fps,double ms,double avg,double low,double rare) Values => frames.Read(Environment.TickCount64);

    private static double? Counter(IntPtr handle,bool engine)
    {
        if (handle == IntPtr.Zero) return null;
        uint bytes=0;
        PdhGetFormattedCounterArray(handle,512,ref bytes,out _,IntPtr.Zero);
        if (bytes==0 || bytes>16_000_000) return null;
        var buf=Marshal.AllocHGlobal((int)bytes);
        try
        {
            if (PdhGetFormattedCounterArray(handle,512,ref bytes,out var n,buf)!=0) return null;
            var groups=new Dictionary<string,double>();
            int size=Marshal.SizeOf<Item>();
            for(int i=0;i<n && (i+1)*size<=bytes;i++)
            {
                var v=Marshal.PtrToStructure<Item>(buf+i*size);
                if(v.Status>1 || !double.IsFinite(v.Value)) continue;
                var name=Marshal.PtrToStringUni(v.Name) ?? "";
                var offset=name.IndexOf("luid_",StringComparison.Ordinal);
                if(offset<0) continue;
                string key=engine ? name[offset..] : "total";
                groups[key]=groups.GetValueOrDefault(key)+v.Value;
            }
            return groups.Count>0 ? groups.Values.Max() : null;
        }
        finally { Marshal.FreeHGlobal(buf); }
    }
    internal static int Column(string[] fields,string name) =>
        Array.FindIndex(fields,f=>string.Equals(f.Trim(),name,StringComparison.OrdinalIgnoreCase));

    public void Sample(int pid)
    {
        lock(gate)
        {
            if(stopped) return;
            if (GetSystemTimes(out var idle,out var k,out var u))
            {
                var total=k+u;
                if(oldTotal!=0 && total>oldTotal) Cpu=$"{Math.Clamp(100-100d*(idle-oldIdle)/(total-oldTotal),0,100):0}%";
                oldIdle=idle;oldTotal=total;
            }
            var m=new Memory{Size=(uint)Marshal.SizeOf<Memory>()};
            if(GlobalMemoryStatusEx(ref m) && m.Total>0)
            {
                RamPercent=100d*(m.Total-m.Free)/m.Total;
                Ram=$"{(m.Total-m.Free)/1073741824d:0.0} GB";
            }
            if(query==IntPtr.Zero && PdhOpenQuery(null,IntPtr.Zero,out query)==0)
            {
                PdhAddEnglishCounter(query,@"\GPU Engine(*)\Utilization Percentage",IntPtr.Zero,out gpu);
                PdhAddEnglishCounter(query,@"\GPU Adapter Memory(*)\Dedicated Usage",IntPtr.Zero,out vram);
            }
            if(query!=IntPtr.Zero && PdhCollectQueryData(query)==0)
            {
                Gpu=Counter(gpu,true) is double g ? $"{Math.Clamp(g,0,100):0}%" : "—";
                Vram=Counter(vram,false) is double v ? $"{v/1073741824:0.0} GB" : "—";
            }
            if(pid>4 && attemptedPid!=pid && (helper==null || helper.HasExited))
            {
                attemptedPid=pid;
                helper?.Dispose();
                try
                {
                    Info="Waiting for frame data";
                    var p=new Process {StartInfo=new ProcessStartInfo(Tool,
                        $"--session_name {trace} --process_id {pid} --terminate_on_proc_exit --output_stdout --no_console_stats --v1_metrics")
                        {UseShellExecute=false,CreateNoWindow=true,RedirectStandardOutput=true,RedirectStandardError=true}};
                    int column=-1, swap=-1;
                    string? chain=null;
                    long last=0;
                    p.OutputDataReceived+=(_,e)=>{
                        if(stopped || string.IsNullOrEmpty(e.Data)) return;
                        var row=e.Data.Split(',');
                        if(column<0)
                        {
                            column=Column(row,"msBetweenPresents");
                            swap=Column(row,"SwapChainAddress");
                            return;
                        }
                        if(column>=row.Length || !double.TryParse(row[column],NumberStyles.Float,CultureInfo.InvariantCulture,out var ms)) return;
                        long now=Environment.TickCount64;
                        if(swap>=0 && swap<row.Length)
                        {
                            if(chain!=null && chain!=row[swap] && now-last<1500) return;
                            chain=row[swap]; last=now;
                        }
                        frames.Add(ms,now);
                        Info="Game frame time";
                    };
                    p.ErrorDataReceived+=(_,e)=>{
                        if(e.Data?.Contains("access denied",StringComparison.OrdinalIgnoreCase)==true)
                        {
                            Denied=true;
                            Info="FPS blocked by Windows. Ask an administrator about Performance Log Users access.";
                        }
                    };
                    p.Start(); helper=p; p.BeginOutputReadLine(); p.BeginErrorReadLine();
                }
                catch { Info="Frame data unavailable"; }
            }
            if(helper?.HasExited==true && !Denied)
            {
                if(helper.ExitCode==6)
                {
                    Denied=true;
                    Info="FPS blocked by Windows. Ask an administrator about Performance Log Users access.";
                }
                else Info="Frame capture stopped";
            }
        }
    }

    public void Dispose()
    {
        stopped=true;
        _=Task.Run(()=>{
            lock(gate)
            {
                if(query!=IntPtr.Zero) { PdhCloseQuery(query); query=IntPtr.Zero; }
                try
                {
                    if(helper is {HasExited:false})
                    {
                        using var stop=Process.Start(new ProcessStartInfo(Tool,"--terminate_existing_session --session_name "+trace)
                            {UseShellExecute=false,CreateNoWindow=true});
                        if(!helper.WaitForExit(3500)) helper.Kill();
                    }
                }
                catch { }
                helper?.Dispose();
                helper=null;
            }
        });
    }
}
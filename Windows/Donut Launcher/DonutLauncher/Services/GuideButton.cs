using System;
using System.Runtime.InteropServices;
using System.Windows.Threading;

namespace DonutLauncher.Services;

// Explicitly request the v1 interface from the installed GameInput runtime.
// Keep XInput and Sony Raw Input active for devices without Guide callbacks.
internal sealed class GuideButton : IDisposable
{
    [DllImport("GameInputRedist.dll", ExactSpelling=true)]
    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    static extern int GameInputCreate(out IntPtr input);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate void Callback(ulong token, IntPtr context, IntPtr device, ulong timestamp, uint current, uint previous);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate int Register(IntPtr self, IntPtr device, uint filter, IntPtr context, Callback callback, out ulong token);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    delegate byte Unregister(IntPtr self, ulong token, ulong timeout);

    private readonly Callback callback;
    private IntPtr input;
    private ulong token;
    internal bool Registered => token != 0;
    private T Method<T>(int slot) where T : Delegate =>
        Marshal.GetDelegateForFunctionPointer<T>(Marshal.ReadIntPtr(Marshal.ReadIntPtr(input),slot*IntPtr.Size));

    internal GuideButton(Dispatcher dispatcher, Action pressed)
    {
        callback=(_,_,_,_,current,previous)=>{
            if((current & 1)==0 || (previous & 1)!=0 || dispatcher.HasShutdownStarted) return;
            try { dispatcher.BeginInvoke(new Action(()=>{if(Registered) pressed();})); }
            catch(InvalidOperationException) { }
        };
        try
        {
            if(GameInputCreate(out var legacy)<0 || legacy==IntPtr.Zero) return;
            var iid=new Guid("40FFB7E4-6150-407A-B439-132BADC08D2D");
            try { if(Marshal.QueryInterface(legacy,ref iid,out input)<0) return; }
            finally { Marshal.Release(legacy); }
            // v1 RegisterSystemButtonCallback (Guide only) and UnregisterCallback.
            if(Method<Register>(9)(input,IntPtr.Zero,1,IntPtr.Zero,callback,out token)<0) token=0;
        }
        catch(DllNotFoundException) {}
        catch(EntryPointNotFoundException) {}
    }

    public void Dispose()
    {
        if(input==IntPtr.Zero) return;
        if(token!=0) Method<Unregister>(12)(input,token,ulong.MaxValue);
        token=0;
        Marshal.Release(input);
        input=IntPtr.Zero;
        GC.KeepAlive(callback);
    }
}
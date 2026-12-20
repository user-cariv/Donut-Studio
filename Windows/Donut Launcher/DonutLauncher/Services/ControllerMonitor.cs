#nullable enable
using System;
using System.Runtime.InteropServices;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Threading;

namespace DonutLauncher.Services;

public enum OverlayNavCommand
{
    Up,
    Down,
    Left,
    Right,
    Select,
    Back
}

/// <summary>
/// Watches controllers globally (even while a fullscreen game has focus)
/// via XInputGetStateEx (Guide / Xbox button) and Win32 RawInput HID (Sony DualSense PS button + L1/R1/Options).
/// </summary>
public sealed class ControllerMonitor : IDisposable
{
    private const int WmInput = 0x00FF;
    private const int RidInput = 0x10000003;
    private const int RidevInputsink = 0x00000100;
    private const int RidiDeviceInfo = 0x2000000b;
    private const int RimTypeHid = 2;
    private const int SonyVendorId = 0x054C;

    [StructLayout(LayoutKind.Sequential)]
    private struct RAWINPUTDEVICE
    {
        public ushort usUsagePage;
        public ushort usUsage;
        public uint dwFlags;
        public IntPtr hwndTarget;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct RAWINPUTHEADER
    {
        public uint dwType;
        public uint dwSize;
        public IntPtr hDevice;
        public IntPtr wParam;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct RAWHID
    {
        public uint dwSizeHid;
        public uint dwCount;
    }

    [StructLayout(LayoutKind.Sequential)]
    internal struct RID_DEVICE_INFO_HID
    {
        public uint dwVendorId;
        public uint dwProductId;
        public uint dwVersionNumber;
        public ushort usUsagePage;
        public ushort usUsage;
    }

    [StructLayout(LayoutKind.Explicit, Size = 32)]
    internal struct RID_DEVICE_INFO
    {
        [FieldOffset(0)] public uint cbSize;
        [FieldOffset(4)] public uint dwType;
        [FieldOffset(8)] public RID_DEVICE_INFO_HID hid;
    }

    [DllImport("user32.dll", SetLastError = true)]
    private static extern bool RegisterRawInputDevices(RAWINPUTDEVICE[] pRawInputDevices, uint uiNumDevices, uint cbSize);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint GetRawInputData(IntPtr hRawInput, uint uiCommand, IntPtr pData, ref uint pcbSize, uint cbSizeHeader);

    [DllImport("user32.dll", SetLastError = true)]
    private static extern uint GetRawInputDeviceInfo(IntPtr hDevice, uint uiCommand, ref RID_DEVICE_INFO pData, ref uint pcbSize);

    private readonly DispatcherTimer _xinputTimer;
    private HwndSource? _hwndSource;
    private bool _rawRegistered;
    private bool _prevTriggerHeld;
    private bool _prevNavUp, _prevNavDown;
    private bool _prevNavLeft;
    private bool _prevNavRight;
    private bool _prevNavSelect;
    private bool _prevNavBack;
    private GuideButton? _guide;
    private long _lastTrigger = -1000;
    internal bool AcceptTrigger(long now)
    {
        if(now-_lastTrigger<280) return false;
        _lastTrigger=now;
        return true;
    }
    private GameAssistant.DualSenseButtons _lastDualSense;

    public event Action? OverlayTriggered;
    public event Action<OverlayNavCommand>? OverlayNavigate;

    public bool OverlayVisible { get; set; }

    public ControllerMonitor()
    {
        _xinputTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(25) };
        _xinputTimer.Tick += (_, _) => PollXInput();
    }

    public void Attach(Window window)
    {
        var hwnd = new WindowInteropHelper(window).Handle;
        if (hwnd == IntPtr.Zero) return;

        _hwndSource = HwndSource.FromHwnd(hwnd);
        _hwndSource?.AddHook(WndProc);

        if (!_rawRegistered)
        {
            var devices = new[]
            {
                new RAWINPUTDEVICE { usUsagePage = 0x01, usUsage = 0x05, dwFlags = RidevInputsink, hwndTarget = hwnd }, // Gamepad
                new RAWINPUTDEVICE { usUsagePage = 0x01, usUsage = 0x04, dwFlags = RidevInputsink, hwndTarget = hwnd }, // Joystick
            };
            _rawRegistered = RegisterRawInputDevices(devices, (uint)devices.Length, (uint)Marshal.SizeOf<RAWINPUTDEVICE>());
        }

        _guide ??= new GuideButton(window.Dispatcher, RaiseTriggerDebounced);
        _xinputTimer.Start();
    }

    private void RaiseTriggerDebounced()
    {
        if (!AcceptTrigger(Environment.TickCount64)) return;
        OverlayTriggered?.Invoke();
    }

    private void PollXInput()
    {
        bool anyTrigger = false;
        bool up = false, down = false, left = false, right = false, select = false, back = false;

        for (uint slot = 0; slot < 4; slot++)
        {
            var (ok, st) = GameAssistant.PollController(slot);
            if (!ok) continue;

            if (GameAssistant.IsXInputOverlayTrigger(st.wButtons))
                anyTrigger = true;

            if (OverlayVisible)
            {
                if ((st.wButtons & GameAssistant.XInputButtonDpadLeft) != 0 || st.sThumbLX < -16000) left = true;
                up |= (st.wButtons & GameAssistant.XInputButtonDpadUp)!=0 || st.sThumbLY>16000;
                down |= (st.wButtons & GameAssistant.XInputButtonDpadDown)!=0 || st.sThumbLY< -16000;
                if ((st.wButtons & GameAssistant.XInputButtonDpadRight) != 0 || st.sThumbLX > 16000) right = true;
                if ((st.wButtons & GameAssistant.XInputButtonA) != 0) select = true;
                if ((st.wButtons & GameAssistant.XInputButtonB) != 0) back = true;
            }
        }

        if (anyTrigger && !_prevTriggerHeld)
            RaiseTriggerDebounced();
        _prevTriggerHeld = anyTrigger;

        if (OverlayVisible)
        {
            if (up && !_prevNavUp) OverlayNavigate?.Invoke(OverlayNavCommand.Up);
            if (down && !_prevNavDown) OverlayNavigate?.Invoke(OverlayNavCommand.Down);
            if (left && !_prevNavLeft) OverlayNavigate?.Invoke(OverlayNavCommand.Left);
            if (right && !_prevNavRight) OverlayNavigate?.Invoke(OverlayNavCommand.Right);
            if (select && !_prevNavSelect) OverlayNavigate?.Invoke(OverlayNavCommand.Select);
            if (back && !_prevNavBack) OverlayNavigate?.Invoke(OverlayNavCommand.Back);
        }
        _prevNavUp=up; _prevNavDown=down;
        _prevNavLeft = left;
        _prevNavRight = right;
        _prevNavSelect = select;
        _prevNavBack = back;
    }

    private IntPtr WndProc(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
    {
        if (msg != WmInput) return IntPtr.Zero;
        ProcessRawInput(lParam);
        return IntPtr.Zero;
    }

    private void ProcessRawInput(IntPtr hRawInput)
    {
        uint dwSize = 0;
        uint headerSize = (uint)Marshal.SizeOf<RAWINPUTHEADER>();
        if (GetRawInputData(hRawInput, RidInput, IntPtr.Zero, ref dwSize, headerSize) != 0 || dwSize == 0 || dwSize > 1024)
            return;

        IntPtr buffer = Marshal.AllocHGlobal((int)dwSize);
        try
        {
            if (GetRawInputData(hRawInput, RidInput, buffer, ref dwSize, headerSize) != dwSize)
                return;

            var header = Marshal.PtrToStructure<RAWINPUTHEADER>(buffer);
            if (header.dwType != RimTypeHid) return;

            var info = new RID_DEVICE_INFO { cbSize = (uint)Marshal.SizeOf<RID_DEVICE_INFO>() };
            uint infoSize = info.cbSize;
            if (GetRawInputDeviceInfo(header.hDevice, RidiDeviceInfo, ref info, ref infoSize) == uint.MaxValue)
                return;
            if (info.hid.dwVendorId != SonyVendorId)
                return;

            int hidOffset = (int)headerSize;
            if (dwSize < hidOffset + Marshal.SizeOf<RAWHID>()) return;
            var rawHid = Marshal.PtrToStructure<RAWHID>(IntPtr.Add(buffer, hidOffset));
            int count = (int)Math.Clamp(rawHid.dwCount, 1, 8);
            int sizeHid = (int)rawHid.dwSizeHid;
            if (sizeHid <= 0 || sizeHid > 256) return;
            int dataOffset = hidOffset + Marshal.SizeOf<RAWHID>();
            if (dataOffset + sizeHid > dwSize) return;

            for (int r = 0; r < count; r++)
            {
                int packetOffset = dataOffset + r * sizeHid;
                if (packetOffset + sizeHid > dwSize) break;
                byte[] report = new byte[sizeHid];
                Marshal.Copy(IntPtr.Add(buffer, packetOffset), report, 0, sizeHid);

                if (!GameAssistant.TryParseDualSenseReport(report, out var ds, info.hid.dwProductId))
                    continue;

                bool psPressed = ds.PsButton && !_lastDualSense.PsButton;
                bool comboNow = ds.L1 && ds.R1 && ds.Options;
                bool comboPrev = _lastDualSense.L1 && _lastDualSense.R1 && _lastDualSense.Options;
                if (psPressed || (comboNow && !comboPrev))
                    RaiseTriggerDebounced();

                if (OverlayVisible)
                {
                    if ((ds.Left && !_lastDualSense.Left)) OverlayNavigate?.Invoke(OverlayNavCommand.Left);
                    if ((ds.Right && !_lastDualSense.Right)) OverlayNavigate?.Invoke(OverlayNavCommand.Right);
                    if (ds.Up && !_lastDualSense.Up) OverlayNavigate?.Invoke(OverlayNavCommand.Up);
                    if (ds.Down && !_lastDualSense.Down) OverlayNavigate?.Invoke(OverlayNavCommand.Down);
                    if (ds.Cross && !_lastDualSense.Cross) OverlayNavigate?.Invoke(OverlayNavCommand.Select);
                    if (ds.Circle && !_lastDualSense.Circle) OverlayNavigate?.Invoke(OverlayNavCommand.Back);
                }

                _lastDualSense = ds;
            }
        }
        catch { }
        finally
        {
            Marshal.FreeHGlobal(buffer);
        }
    }

    public void Dispose()
    {
        _xinputTimer.Stop();
        _guide?.Dispose();
        _guide=null;
        _hwndSource?.RemoveHook(WndProc);
        _hwndSource = null;
    }
}

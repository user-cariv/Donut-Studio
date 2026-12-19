using DonutLauncher.Services;
using Xunit;

namespace DonutLauncher.Tests;

public class OverlayTests
{
    [Fact]
    public void HomeButtonsAndDuplicateDelivery()
    {
        Assert.True(GameAssistant.IsXInputOverlayTrigger(0x0400));
        var packet=new byte[64];
        packet[0]=1; packet[1]=128; packet[5]=8; packet[7]=1;
        Assert.True(GameAssistant.TryParseDualSenseReport(packet,out var ps4,0x09cc));
        Assert.True(ps4.PsButton);
        Assert.True(GameAssistant.TryParseDualSenseReport(packet,out var ps5,0x0ce6));
        Assert.False(ps5.PsButton);
        packet[10]=1;
        Assert.True(GameAssistant.TryParseDualSenseReport(packet,out ps5,0x0ce6));
        Assert.True(ps5.PsButton);
        using var monitor=new ControllerMonitor();
        Assert.True(monitor.AcceptTrigger(10));
        Assert.False(monitor.AcceptTrigger(45));
        Assert.True(monitor.AcceptTrigger(400));
    }

    [Fact]
    public void BenchmarksKeepSessionLowsAndExpireIdleFrames()
    {
        var frames = new FrameStats();
        foreach (double invalid in new[] { double.NaN, 0, -1, double.PositiveInfinity }) frames.Add(invalid, 0);
        Assert.Equal(0, frames.Read(0).fps);
        for(int i=0;i<999;i++) frames.Add(10,i);
        frames.Add(100,1000);
        var measured=frames.Read(1000);
        Assert.Equal(1000000d/10090, measured.avg, 3);
        Assert.Equal(1000d/19, measured.low, 3);
        Assert.Equal(10, measured.rare);
        Assert.Equal(0, frames.Read(2400).fps);
        Assert.Equal(measured.avg,frames.Read(2400).avg);
    }

    [Theory]
    [InlineData("Application,SwapChainAddress,msBetweenPresents")]
    [InlineData("Application,SwapChainAddress,MsBetweenPresents")]
    public void ParsePresentMonHeaders(string header)
    {
        Assert.Equal(2, LiveBenchmarks.Column(header.Split(','), "msBetweenPresents"));
    }

    [Theory]
    [InlineData("Ctrl + Alt + K",3,75)]
    [InlineData("Alt + D",1,68)]
    [InlineData("F9",0,120)]
    [InlineData("Ctrl + Shift + 2",6,50)]
    public void ShortcutKeysMapToWindows(string text,int modifiers,int key)
    {
        Assert.True(OverlayOptions.TryShortcut(text,out var flags,out var vk));
        Assert.Equal((uint)modifiers,flags);
        Assert.Equal((uint)key,vk);
    }

    [Theory]
    [InlineData("A")]
    [InlineData("Alt + F4")]
    [InlineData("F12")]
    [InlineData("Ctrl + Ctrl + K")]
    public void RejectInvalidShortcuts(string text) => Assert.False(OverlayOptions.TryShortcut(text,out _,out _));

    [Fact]
    public void OverlaySettingsValidateHotkeysAndCaptureOptions()
    {
        var options=new OverlayOptions();
        Assert.False(options.Benchmarks);
        Assert.False(options.Change("shortcut","Win + G"));
        Assert.True(options.Change("shortcut","Alt + F10"));
        Assert.Equal("Alt + F10",options.Shortcut);
        Assert.True(options.Change("controller","false"));
        Assert.False(options.Controller);
        Assert.False(options.Change("rate","-1"));
        Assert.False(options.Change("replay","6000"));
        Assert.False(new GameCapture().Active);
    }
}
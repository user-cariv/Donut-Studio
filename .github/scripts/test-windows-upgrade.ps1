param([ValidateSet('Boost','Convert','Blocker','Island')]$Product)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') { throw 'Disposable hosted runners only' }
$site = 'https://user-cariv.github.io/Donut-Studio'
$releases = 'https://github.com/user-cariv/Donut-Studio/releases/download'
$root = Join-Path $env:RUNNER_TEMP "Check$Product"
$flags = ''
switch ($Product) {
    Boost {
        $exe = 'DonutBoost'
        $before = "$site/updates/1.0.22.0/Install%20Donut%20Boost.exe"
        $beforeHash = '7e0fa32e70f8ecc8a26aa113378d84653198d7feb68e0a108b486dae76380ce4'
        $m = Invoke-RestMethod "$site/boost-version.json"
        $after = $m.downloadUrl; $afterHash = $m.installerSha256; $version = $m.latestVersion
        $pref = "$env:LOCALAPPDATA/DonutBoost/speed-limits.json"; $value = '{"WifiMbps":15}'
    }
    Convert {
        $exe = 'Donut'
        $before = "$releases/windows-v1.3.8/Install-Donut-Convert.exe"
        $beforeHash = '604a9f84936ad9ff288793ce495fb05c5788d3d571de4ac1e28ef34fa9a2d6d3'
        $m = Invoke-RestMethod "$site/convert-windows.json"
        $after = "$releases/windows-v$($m.version)/Install-Donut-Convert.exe"; $afterHash = $m.sha256; $version = $m.version
        $pref = "$env:LOCALAPPDATA/Donut/shortcut.txt"; $value = '3|78|Ctrl+Alt+N'
        $flags = '/DONUTUPDATE=1'
    }
    Island {
        $exe = 'WinIsland'
        $before = "$releases/v1.0.16/Install.Donut.Island-v1.0.11.exe"
        $beforeHash = '0E6647989261349250691D62FA44EAF14BF546A7E53E41EAE6817AD2C04839D1'
        $m = Invoke-RestMethod "$releases/v1.0.16/Donut-Island-Windows-Update.json"
        $after = $m.downloadUrl; $afterHash = $m.sha256; $version = $m.version
        $pref = "$env:APPDATA/WinIsland/upgrade-test.txt"; $value = 'keep'
        $flags = '/ISLANDUPDATE=1'
    }
    Blocker {
        $exe = 'DonutBlocker'
        $m = Invoke-RestMethod "$site/ad-blocker/windows/update.json"
        $before = $env:BASELINE; $after = $m.download
        $beforeHash = (Get-FileHash $before).Hash; $afterHash = $m.sha256; $version = $m.version
        $pref = "$env:APPDATA/DonutBlocker/settings.json"; $value = '{"Protect":false,"Allowed":["example.org"]}'
        $flags = '/DONUTUPDATE=1'
    }
}
function Install-CheckedPackage($url,$hash,$stage,$arguments) {
    $installer = Join-Path $env:RUNNER_TEMP "$stage.exe"
    if ($env:BASELINE -and $stage -eq 'previous') {
        Copy-Item -LiteralPath $env:BASELINE -Destination $installer
    } else {
        curl.exe -fsSL --retry 3 --max-time 150 $url -o $installer
        if ($LASTEXITCODE) { throw "$stage download failed" }
    }
    if ((Get-FileHash $installer).Hash -ne $hash) { throw "$stage download failed verification" }
    $p = Start-Process -WindowStyle Hidden -PassThru -FilePath $installer -ArgumentList "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /CLOSEAPPLICATIONS /DIR=`"$root`" $arguments"
    if (!$p.WaitForExit(150000) -or $p.ExitCode -ne 0) { throw "$stage setup failed: $($p.ExitCode)" }
    Start-Sleep -Seconds 6
}
New-Item -ItemType Directory -Path (Split-Path $pref) -Force | Out-Null
Set-Content -LiteralPath $pref -Value $value -NoNewline
Install-CheckedPackage $before $beforeHash previous ''
$binary = Join-Path $root "$exe.exe"
$old = (Get-Item $binary).VersionInfo.FileVersion
$run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$startup = if ($Product -eq 'Convert') {'DonutConvert'} elseif ($Product -eq 'Island') {'WinIsland'}
if ($startup) { Remove-ItemProperty -Path $run -Name $startup -ErrorAction SilentlyContinue }
if ($Product -in 'Convert','Blocker') {
    Start-Process -FilePath $binary -WindowStyle Hidden
    Start-Sleep -Seconds 5
}
$running = Get-Process -Name $exe -ErrorAction SilentlyContinue | Where-Object Path -eq $binary
if (!$running) { throw 'Previous version failed to launch' }
if ($Product -in 'Island','Blocker') { $running | Stop-Process; Start-Sleep 2 }
Install-CheckedPackage $after $afterHash current $flags
$actual = (Get-Item $binary).VersionInfo.FileVersion
if ($actual -ne $version -and $actual -ne "$version.0") { throw "Expected $version, got $actual (was $old)" }
$issues = @()
if ([version]$actual -le [version]$old) { throw 'Expected an upgrade' }
if ($startup -and (Get-ItemProperty -Path $run).$startup) { $issues += 'startup re-enabled' }
$saved = Get-Content -Raw -LiteralPath $pref
if ($Product -eq 'Blocker') {
    if ((ConvertFrom-Json $saved).Allowed -notcontains 'example.org') { $issues += 'allowlist lost' }
} elseif ($Product -eq 'Boost') {
    if ((ConvertFrom-Json $saved).WifiMbps -ne 15) { $issues += 'speed limit lost' }
} elseif ($saved -ne $value) { $issues += 'preference lost' }
$launched = @(Get-Process -Name $exe -ErrorAction SilentlyContinue | Where-Object Path -eq $binary)
if ($launched.Count -ne 1 -or $launched[0].Id -in $running.Id) { $issues += 'updated process did not relaunch' }
if ($issues) { throw "$Product $old to $actual - $($issues -join ', ')" }
Write-Host "::notice::$Product $old to $actual - launch and preferences passed"

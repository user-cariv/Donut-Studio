#define MyAppName "Donut Launcher"
#ifndef MyAppVersion
  #define MyAppVersion "1.0.20"
#endif
#define MyAppPublisher "Donut Studio"
#define MyAppURL "https://user-cariv.github.io/Donut-Studio/launcher.html"
#define MyAppExeName "DonutLauncher.exe"
#ifndef Runtime
  #define Runtime "win-x64"
#endif

[Setup]
AppId={{D6E2A5B4-7E31-428D-9C4E-316B8B7C2A10}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
AppUpdatesURL={#MyAppURL}
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription=Donut Launcher - Your games. One launcher.
VersionInfoProductName={#MyAppName}
VersionInfoVersion={#MyAppVersion}
VersionInfoTextVersion={#MyAppVersion}
SetupIconFile=DonutLauncher\Assets\DonutLauncher.ico
DefaultDirName={autopf}\Donut Launcher
DefaultGroupName=Donut Launcher
DisableProgramGroupPage=yes
OutputDir=installer
OutputBaseFilename=Install Donut Launcher
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
Uninstallable=yes
CloseApplications=yes
RestartApplications=no
PrivilegesRequired=admin
MinVersion=10.0.22000
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayName=Donut Launcher
UninstallDisplayIcon={app}\{#MyAppExeName}

[Tasks]
Name: "desktopicon"; Description: "Create a &desktop shortcut"; GroupDescription: "Additional shortcuts:"

[Files]
Source: "DonutLauncher\bin\Release\net8.0-windows\publish\{#Runtime}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs uninsrestartdelete; Excludes: "*.pdb"
Source: "DonutLauncher\Assets\DonutLauncher.ico"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\DonutLauncher.ico"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; IconFilename: "{app}\DonutLauncher.ico"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent

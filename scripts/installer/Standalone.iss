#ifndef AppVersion
  #define AppVersion "1.6.0-rc.100"
#endif
#ifndef StageDir
  #error "StageDir is required"
#endif

[Setup]
AppId={{B2A711E7-92C1-4418-9F4F-3EA1046B8C2A}
AppName=Blogger Publisher Pro
AppVersion={#AppVersion}
AppPublisher=Blogger Publisher Pro
AppPublisherURL=https://github.com/neoblackied23-creator/Blogger-Publisher-Pro
DefaultDirName={localappdata}\Programs\Blogger Publisher Pro
DefaultGroupName=Blogger Publisher Pro
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UsePreviousAppDir=no
UsePreviousTasks=no
OutputBaseFilename=Blogger-Publisher-Pro-v{#AppVersion}-Windows-x64-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName=Blogger Publisher Pro {#AppVersion}
SetupLogging=yes
CloseApplications=no
RestartApplications=no

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; Flags: unchecked

[Files]
Source: "{#StageDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Start Blogger Publisher Pro"; Filename: "{app}\Start-Dashboard.cmd"; WorkingDir: "{app}"
Name: "{group}\Reset dashboard admin"; Filename: "{app}\Reset-Admin.cmd"; WorkingDir: "{app}"
Name: "{group}\Enable auto-start"; Filename: "{app}\Enable-AutoStart.cmd"; WorkingDir: "{app}"
Name: "{group}\Disable auto-start"; Filename: "{app}\Disable-AutoStart.cmd"; WorkingDir: "{app}"
Name: "{group}\Uninstall Blogger Publisher Pro"; Filename: "{uninstallexe}"
Name: "{autodesktop}\Blogger Publisher Pro"; Filename: "{app}\Start-Dashboard.cmd"; WorkingDir: "{app}"; Tasks: desktopicon

[Code]
function IsEmptyOrMissing(const Dir: String): Boolean;
var
  FindRec: TFindRec;
begin
  Result := True;
  if not DirExists(Dir) then begin
    Result := not FileExists(Dir);
    Exit;
  end;
  if FindFirst(AddBackslash(Dir) + '*', FindRec) then begin
    try
      repeat
        if (FindRec.Name <> '.') and (FindRec.Name <> '..') then begin
          Result := False;
          Exit;
        end;
      until not FindNext(FindRec);
    finally
      FindClose(FindRec);
    end;
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := '';
  if not IsEmptyOrMissing(ExpandConstant('{app}')) then
    Result := 'Choose an empty or new folder. For upgrading an existing installation, use the cumulative patch instead. Your existing files were not changed.';
end;

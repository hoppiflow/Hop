Unicode True
!include "MUI2.nsh"
!include "x64.nsh"
Name "Hop"
OutFile "..\Hop-Setup-0.9.6-win64.exe"
InstallDir "$LOCALAPPDATA\Programs\Hop"
RequestExecutionLevel user
SetCompressor zlib
Icon "..\firefox-162.0.2\browser\branding\unofficial\firefox.ico"
UninstallIcon "..\firefox-162.0.2\browser\branding\unofficial\firefox.ico"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\HopBrowser"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"
!insertmacro MUI_LANGUAGE "English"
Function .onInit
  ${IfNot} ${RunningX64}
    Abort
  ${EndIf}
FunctionEnd
Section
 SetShellVarContext current
 SetOutPath "$INSTDIR"
 File "..\Hop.exe"
 File "..\START.md"
 SetOutPath "$INSTDIR\native"
 File /r "..\native\*.*"
 FileOpen $0 "$INSTDIR\native\browser\.purgecaches" w
 FileClose $0
 SetOutPath "$INSTDIR"
 WriteUninstaller "$INSTDIR\Uninstall.exe"
 IfSilent done
 CreateShortcut "$SMPROGRAMS\Hop.lnk" "$INSTDIR\Hop.exe"
 CreateShortcut "$DESKTOP\Hop.lnk" "$INSTDIR\Hop.exe"
 WriteRegStr HKCU "${KEY}" "DisplayName" "Hop Browser"
 WriteRegStr HKCU "${KEY}" "DisplayVersion" "0.9.6"
 WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\Hop.exe"
 WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
 done:
SectionEnd
Section "Uninstall"
 SetShellVarContext current
 IfSilent clean
 DeleteRegKey HKCU "${KEY}"
 Delete "$SMPROGRAMS\Hop.lnk"
 Delete "$DESKTOP\Hop.lnk"
 clean:
 !include "..\work\hop-files.nsh"
 Delete "$INSTDIR\Hop.exe"
 Delete "$INSTDIR\START.md"
 Delete "$INSTDIR\Uninstall.exe"
 RMDir "$INSTDIR"
SectionEnd

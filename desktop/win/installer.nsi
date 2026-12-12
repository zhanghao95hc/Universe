Unicode true
RequestExecutionLevel user
ManifestDPIAware true
SetCompressor zlib
Name "Universe"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\Universe"
BrandingText "Universe  ${VERSION}   /   NEXUS LAB"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Universe"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "FileDescription" "Universe Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "NEXUS LAB"

!include "MUI2.nsh"
!include "WinVer.nsh"
!include "x64.nsh"
!define APP_ID "com.zhanghao95hc.universe"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_ID}"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TEXT "$(Introduction)"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\Universe.exe"
!define MUI_FINISHPAGE_SHOWREADME
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED
!define MUI_FINISHPAGE_SHOWREADME_TEXT "$(Shortcut)"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION DesktopShortcut
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "SimpChinese"

LangString Introduction ${LANG_SIMPCHINESE} "开始探索三维银河系。$\r$\n$\r$\n安装程序将为当前用户安装 Universe，并添加开始菜单快捷方式。安装前请退出已运行的 Universe。$\r$\n$\r$\n安装位置$\r$\n$INSTDIR"
LangString Introduction ${LANG_ENGLISH} "Explore the Milky Way in 3D.$\r$\n$\r$\nSetup will install Universe for the current user and add a Start menu shortcut. Close any running copies of Universe before continuing.$\r$\n$\r$\nInstall location$\r$\n$INSTDIR"
LangString Shortcut ${LANG_SIMPCHINESE} "创建桌面快捷方式"
LangString Shortcut ${LANG_ENGLISH} "Create a desktop shortcut"
LangString Unsupported ${LANG_SIMPCHINESE} "此版本需要 64 位 Windows 10 或更高版本。"
LangString Unsupported ${LANG_ENGLISH} "This installer requires Windows 10 or newer (64-bit)."

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "$(Unsupported)" /SD IDOK
    Abort
  ${EndIf}
  SetRegView 64
  SetShellVarContext current
FunctionEnd

Function DesktopShortcut
  CreateShortcut "$DESKTOP\Universe.lnk" "$INSTDIR\Universe.exe"
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "DesktopShortcut" 1
FunctionEnd

Section "Universe"
  SetOutPath "$INSTDIR"
  File /r "${PAYLOAD}\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Universe.lnk" "$INSTDIR\Universe.exe"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "Universe"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "NEXUS LAB"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\Universe.exe"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINSTALL_KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "EstimatedSize" ${SIZE_KIB}
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetRegView 64
  SetShellVarContext current
  ReadRegDWORD $0 HKCU "${UNINSTALL_KEY}" "DesktopShortcut"
  ${If} $0 == 1
    Delete "$DESKTOP\Universe.lnk"
  ${EndIf}
  Delete "$SMPROGRAMS\Universe.lnk"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
  !include "${MANIFEST}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd

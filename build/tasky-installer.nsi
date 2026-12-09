; =========================================================
;  Tasky installer – made by phenta23
;  Build: makensis -DVERSION=1.9.0 build/tasky-installer.nsi
; =========================================================
Unicode true
SetCompressor /SOLID lzma
SetCompressorDictSize 64

!ifndef VERSION
  !define VERSION "1.9.0"
!endif
!define APPNAME   "Tasky"
!define PUBLISHER "phenta23"
!define APPID     "com.phenta23.tasky"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPID}"
!define SRC       "..\dist\win-unpacked"

Name "${APPNAME}"
OutFile "..\dist\Tasky-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\${APPNAME}"
InstallDirRegKey HKCU "${UNINSTKEY}" "InstallLocation"
RequestExecutionLevel user
BrandingText "Tasky ${VERSION} – made by phenta23"
ShowInstDetails nevershow
ShowUninstDetails nevershow

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "CompanyName" "${PUBLISHER}"
VIAddVersionKey "LegalCopyright" "Made by ${PUBLISHER}"
VIAddVersionKey "FileDescription" "${APPNAME} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"

!include "MUI2.nsh"
!include "FileFunc.nsh"

!define MUI_ICON   "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING

; ---------- Welcome page with credits ----------
!define MUI_WELCOMEPAGE_TITLE "Welcome to Tasky"
!define MUI_WELCOMEPAGE_TEXT "Tasky – tasks, notes and daily goals.$\r$\n$\r$\nMade by phenta23.$\r$\n$\r$\nOn the next page you can choose where Tasky should be installed.$\r$\n$\r$\nClick Next to continue."
!insertmacro MUI_PAGE_WELCOME

; ---------- Choose install folder ----------
!define MUI_DIRECTORYPAGE_TEXT_TOP "Choose the folder where Tasky should be installed. You can keep the suggested folder or click Browse to pick another one."
!insertmacro MUI_PAGE_DIRECTORY

!insertmacro MUI_PAGE_INSTFILES

; ---------- Finish page: start Tasky ----------
!define MUI_FINISHPAGE_TITLE "Tasky is ready"
!define MUI_FINISHPAGE_TEXT "Tasky has been installed on your computer.$\r$\n$\r$\nMade by phenta23 – thanks for using Tasky!"
!define MUI_FINISHPAGE_RUN "$INSTDIR\Tasky.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Start Tasky now"
!insertmacro MUI_PAGE_FINISH

; ---------- Uninstaller pages ----------
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

; after a silent update (started by Tasky's updater) open Tasky again
Function .onInstSuccess
  IfSilent 0 +2
    Exec '"$INSTDIR\Tasky.exe" --updated'
FunctionEnd

Function .onInit
  ; close a running Tasky so files can be replaced
  nsExec::Exec 'taskkill /IM Tasky.exe /F'
FunctionEnd

Section "Tasky" SecMain
  SectionIn RO
  ; append \Tasky if the user picked a parent folder
  StrCpy $0 $INSTDIR 6 -6
  StrCmp $0 "\Tasky" +2
    StrCpy $INSTDIR "$INSTDIR\Tasky"

  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\resources"
  File /r "${SRC}\*.*"
  File "icon.ico"

  WriteUninstaller "$INSTDIR\Uninstall Tasky.exe"

  ; shortcuts
  CreateShortCut "$DESKTOP\Tasky.lnk" "$INSTDIR\Tasky.exe" "" "$INSTDIR\Tasky.exe" 0
  CreateShortCut "$SMPROGRAMS\Tasky.lnk" "$INSTDIR\Tasky.exe" "" "$INSTDIR\Tasky.exe" 0

  ; "Apps & features" entry
  WriteRegStr   HKCU "${UNINSTKEY}" "DisplayName"     "${APPNAME}"
  WriteRegStr   HKCU "${UNINSTKEY}" "DisplayVersion"  "${VERSION}"
  WriteRegStr   HKCU "${UNINSTKEY}" "Publisher"       "${PUBLISHER}"
  WriteRegStr   HKCU "${UNINSTKEY}" "DisplayIcon"     "$INSTDIR\Tasky.exe"
  WriteRegStr   HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr   HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\Uninstall Tasky.exe"'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINSTKEY}" "EstimatedSize" "$0"
SectionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /IM Tasky.exe /F'
  Delete "$DESKTOP\Tasky.lnk"
  Delete "$SMPROGRAMS\Tasky.lnk"
  ; remove the Windows autostart entry
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APPID}"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "${APPID}"
  DeleteRegKey HKCU "${UNINSTKEY}"
  RMDir /r "$INSTDIR"
  ; your tasks and settings in %APPDATA%\Tasky are kept on purpose
SectionEnd

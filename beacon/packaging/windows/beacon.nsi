; NSIS installer script for Lodestone Beacon (Windows x86_64).
; Expects:
;   /DVERSION=<ver>
;   /DSRC_DIR=<path to staged "Lodestone Beacon" directory>
;   /DOUT_FILE=<path to output setup.exe>
;   /DICON_FILE=<path to .ico file> (optional)

Unicode True
!include "MUI2.nsh"

!ifndef VERSION
  !define VERSION "0.2.5"
!endif
!ifndef SRC_DIR
  !define SRC_DIR "..\..\dist\package\Lodestone Beacon"
!endif
!ifndef OUT_FILE
  !define OUT_FILE "..\..\dist\beacon-artifacts\lodestone-beacon-${VERSION}-windows-x86_64-setup.exe"
!endif

Name "Lodestone Beacon ${VERSION}"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\Lodestone Beacon"
InstallDirRegKey HKCU "Software\LodestoneBeacon" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!ifdef ICON_FILE
  !define MUI_ICON "${ICON_FILE}"
  !define MUI_UNICON "${ICON_FILE}"
!endif

!define MUI_ABORTWARNING

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\bin\lodestone-beacon.exe"
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "Install"
  SetOutPath "$INSTDIR"
  File /r "${SRC_DIR}\*"

  WriteRegStr HKCU "Software\LodestoneBeacon" "InstallDir" "$INSTDIR"
  WriteUninstaller "$INSTDIR\uninstall.exe"

  CreateDirectory "$SMPROGRAMS\Lodestone Beacon"
  CreateShortcut "$SMPROGRAMS\Lodestone Beacon\Lodestone Beacon.lnk" "$INSTDIR\bin\lodestone-beacon.exe"
  CreateShortcut "$SMPROGRAMS\Lodestone Beacon\Uninstall Lodestone Beacon.lnk" "$INSTDIR\uninstall.exe"

  !define UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\LodestoneBeacon"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayName" "Lodestone Beacon"
  WriteRegStr HKCU "${UNINST_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST_KEY}" "Publisher" "Lodestone"
  WriteRegStr HKCU "${UNINST_KEY}" "UninstallString" '"$INSTDIR\uninstall.exe"'
  WriteRegStr HKCU "${UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST_KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$SMPROGRAMS\Lodestone Beacon\Lodestone Beacon.lnk"
  Delete "$SMPROGRAMS\Lodestone Beacon\Uninstall Lodestone Beacon.lnk"
  RMDir "$SMPROGRAMS\Lodestone Beacon"

  RMDir /r "$INSTDIR\bin"
  RMDir /r "$INSTDIR\lib"
  Delete "$INSTDIR\README.txt"
  Delete "$INSTDIR\uninstall.exe"
  RMDir "$INSTDIR"

  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\LodestoneBeacon"
  DeleteRegKey HKCU "Software\LodestoneBeacon"
SectionEnd

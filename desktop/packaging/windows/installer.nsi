; Установщик Cipherion для Windows: ставится в профиль пользователя, без прав администратора.
; /S — тихая установка (её запускает встроенное обновление), /RUN — открыть Cipherion после установки.
Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
RequestExecutionLevel user

!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!ifndef SRC
  !error "SRC не задан"
!endif
!ifndef OUT
  !define OUT "Cipherion-Setup-${VERSION}.exe"
!endif

!include "MUI2.nsh"
!include "FileFunc.nsh"

Name "Cipherion"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Cipherion"
InstallDirRegKey HKCU "Software\Cipherion" "InstallDir"
BrandingText "Cipherion ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1049 "ProductName" "Cipherion"
VIAddVersionKey /LANG=1049 "FileDescription" "Установка Cipherion"
VIAddVersionKey /LANG=1049 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1049 "ProductVersion" "${VERSION}"

!define MUI_ICON "cipherion.ico"
!define MUI_UNICON "cipherion.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\Cipherion.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Запустить Cipherion"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"

!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\Cipherion"

Function CloseRunning
  ; Закрыть запущенный Cipherion, чтобы заменить файлы (иначе Windows не даст их перезаписать).
  nsExec::Exec '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "Get-CimInstance Win32_Process | Where-Object { $$_.ExecutablePath -eq ''$INSTDIR\Cipherion.exe'' -or $$_.ExecutablePath -like ''$INSTDIR\runtime\*'' } | ForEach-Object { Stop-Process -Id $$_.ProcessId -Force }"'
  Sleep 800
FunctionEnd

Section "Cipherion"
  SetShellVarContext current
  Call CloseRunning
  ; Старые библиотеки удаляются, чтобы в app не осталось jar прошлых версий.
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\runtime"
  SetOutPath "$INSTDIR"
  File /r "${SRC}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Cipherion.lnk" "$INSTDIR\Cipherion.exe"
  IfSilent +2
    CreateShortcut "$DESKTOP\Cipherion.lnk" "$INSTDIR\Cipherion.exe"
  WriteRegStr HKCU "Software\Cipherion" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINST}" "DisplayName" "Cipherion"
  WriteRegStr HKCU "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINST}" "Publisher" "Cipherion"
  WriteRegStr HKCU "${UNINST}" "DisplayIcon" "$INSTDIR\Cipherion.exe"
  WriteRegStr HKCU "${UNINST}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINST}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${UNINST}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${UNINST}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINST}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKCU "${UNINST}" "EstimatedSize" $0
  ; Ссылки cipherion:// открываются в приложении.
  WriteRegStr HKCU "Software\Classes\cipherion" "" "URL:Cipherion"
  WriteRegStr HKCU "Software\Classes\cipherion" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\cipherion\shell\open\command" "" '"$INSTDIR\Cipherion.exe" "%1"'
  ; После тихой установки из обновления — сразу запустить новую версию.
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/RUN" $R1
  IfErrors +2
    Exec '"$INSTDIR\Cipherion.exe"'
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  nsExec::Exec '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -Command "Get-CimInstance Win32_Process | Where-Object { $$_.ExecutablePath -eq ''$INSTDIR\Cipherion.exe'' -or $$_.ExecutablePath -like ''$INSTDIR\runtime\*'' } | ForEach-Object { Stop-Process -Id $$_.ProcessId -Force }"'
  Sleep 800
  Delete "$SMPROGRAMS\Cipherion.lnk"
  Delete "$DESKTOP\Cipherion.lnk"
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\runtime"
  Delete "$INSTDIR\Cipherion.exe"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNINST}"
  DeleteRegKey HKCU "Software\Cipherion"
  DeleteRegKey HKCU "Software\Classes\cipherion"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Cipherion"
SectionEnd

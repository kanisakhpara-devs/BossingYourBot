; electron-builder makes the Start menu shortcut on a first install only: later installs and updates take a missing one for
; one the user deleted. Windows shows no notifications without it (updater.ts), so put it back.
!macro customInstall
  ${ifNot} ${FileExists} "$newStartMenuLink"
    CreateShortCut "$newStartMenuLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ClearErrors
    WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
  ${endIf}
!macroend

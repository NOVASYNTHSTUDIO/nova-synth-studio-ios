; Custom NSIS hook for the NOVA Synth Studio electron-builder installer.
;
; Stock electron-builder shows a blocking "close the app" dialog (OK/Cancel,
; then Retry/Cancel) when it finds the app still running, and aborts the
; install/uninstall if the user doesn't respond correctly. Overriding
; customCheckAppRunning replaces that flow: just force-kill the process tree
; silently. electron-builder's built-in uninstallOldVersion step (already
; wired into the stock installer) then removes the previous version
; automatically with no further action needed.
!macro customCheckAppRunning
  nsExec::Exec `"$SYSDIR\taskkill.exe" /F /T /IM "${APP_EXECUTABLE_FILENAME}"`
  Pop $0
  Sleep 500
!macroend

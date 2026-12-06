;; MyDesk installer hooks - by NOAM2509_S
;; Before removing MyDesk, put the Windows taskbar back (in case the dock was replacing it)
;; and stop the guard process.
!macro NSIS_HOOK_PREUNINSTALL
  nsExec::Exec 'taskkill /IM mydesk.exe /F'
  Sleep 500
  ExecWait '"$INSTDIR\mydesk.exe" --restore-taskbar'
  nsExec::Exec 'taskkill /IM MyDeskGuard.exe /F'
  Delete "$APPDATA\com.noam2509s.mydesk\MyDeskGuard.exe"
!macroend

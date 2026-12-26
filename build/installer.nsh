; Haggister does not use automatic updates. The NSIS updater helper copies the
; installer to this folder before running; remove only that one copy and never
; delete other files.

!macro customInstall
  IfFileExists "$LOCALAPPDATA\haggister-updater\installer.exe" 0 haggisterUpdaterCopyMissingInstall
  Delete "$LOCALAPPDATA\haggister-updater\installer.exe"
haggisterUpdaterCopyMissingInstall:
  RMDir "$LOCALAPPDATA\haggister-updater"
!macroend

!macro customUnInstall
  IfFileExists "$LOCALAPPDATA\haggister-updater\installer.exe" 0 haggisterUpdaterCopyMissingUninstall
  Delete "$LOCALAPPDATA\haggister-updater\installer.exe"
haggisterUpdaterCopyMissingUninstall:
  RMDir "$LOCALAPPDATA\haggister-updater"
!macroend
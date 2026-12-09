; Tasky installer – custom pages and credits

!macro customWelcomePage
  !define MUI_WELCOMEPAGE_TITLE "Welcome to Tasky"
  !define MUI_WELCOMEPAGE_TEXT "Tasky – tasks, notes and daily goals.$\r$\n$\r$\nMade by phenta23.$\r$\n$\r$\nOn the next pages you can choose where Tasky should be installed.$\r$\n$\r$\nClick Next to continue."
  !insertmacro MUI_PAGE_WELCOME
!macroend

!define MUI_FINISHPAGE_TITLE "Tasky is ready"
!define MUI_FINISHPAGE_TEXT "Tasky has been installed on your computer.$\r$\n$\r$\nMade by phenta23 – thanks for using Tasky!"

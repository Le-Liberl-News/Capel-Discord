@echo off
cd /d "%~dp0\..\.."
if not exist "node_modules" (
  if exist "..\Capel-Discord\node_modules" (
    set "NODE_PATH=%~dp0..\..\..\Capel-Discord\node_modules"
  )
)
start "" http://127.0.0.1:3456
node tools\christmas-editor\server.cjs
pause

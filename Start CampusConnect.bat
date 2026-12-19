@echo off
setlocal
cd /d "%~dp0"
echo Starting CampusConnect. Keep your phone connected and allow the USB prompt.
node lab\manager.mjs start
if errorlevel 1 (
  echo Check Node.js and the setup guide in docs.
  pause
  exit /b 1
)
start "" "http://127.0.0.1:3177/"
start "" "http://127.0.0.1:3000/"

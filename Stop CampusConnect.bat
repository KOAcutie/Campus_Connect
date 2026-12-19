@echo off
setlocal
cd /d "%~dp0"
node lab\manager.mjs quit
if errorlevel 1 (
  echo End ongoing calls and retry.
  pause
  exit /b 1
)

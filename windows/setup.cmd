@echo off
setlocal
cd /d "%~dp0.."
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Node.js not found. Install Node.js 24 LTS, then reopen this window.
  if not defined CI pause
  exit /b 1
)
where npm.cmd >nul 2>&1
if errorlevel 1 (
  echo npm.cmd not found. Reinstall Node.js with npm included.
  if not defined CI pause
  exit /b 1
)
call npm.cmd ci
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" (
  echo Official Electron download failed. Retrying once with the npmmirror mirror...
  set "ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/"
  set "ELECTRON_CUSTOM_DIR=45.5.0"
  call npm.cmd ci
  set "RESULT=%ERRORLEVEL%"
)
if not "%RESULT%"=="0" echo Failed. See docs/WINDOWS_COLLABORATION.md for help.
if not defined CI pause
exit /b %RESULT%

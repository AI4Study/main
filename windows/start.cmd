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
if not defined VIBE_STUDIO_DATA set "VIBE_STUDIO_DATA=%CD%\.dev-data\desktop"
call npm.cmd start
set "RESULT=%ERRORLEVEL%"
if not "%RESULT%"=="0" echo Failed. See docs/WINDOWS_COLLABORATION.md for help.
if not defined CI pause
exit /b %RESULT%

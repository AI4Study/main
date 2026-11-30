@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo 这台电脑还没有 Node.js。请先安装 Node.js 22 或更新的版本，再双击本文件。
  pause
  exit /b 1
)
node serve.mjs
if errorlevel 1 pause

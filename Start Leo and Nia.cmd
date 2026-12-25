@echo off
title Leo and Nia
cd /d "%~dp0"
set "PY="
if exist ".venv\Scripts\python.exe" set "PY=.venv\Scripts\python.exe"
if not defined PY where py >nul 2>nul && set "PY=py -3.11"
if not defined PY set "PY=python"
%PY% -c "import playwright, websockets, psutil, win32com" 2>nul
if errorlevel 1 (
  echo Some Python packages are missing. Run this once, then start again:
  echo   %PY% -m pip install -r requirements.txt
  pause
  exit /b 1
)
%PY% -X utf8 egg\server.py %*
if errorlevel 1 pause

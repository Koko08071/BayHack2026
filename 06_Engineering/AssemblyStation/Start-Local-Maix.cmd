@echo off
setlocal
cd /d "%~dp0"
set "MAIX_SOURCE=ssh"
if not defined MAIX_PORT set "MAIX_PORT=18769"
if not defined MAIX_SAVE_FRAMES set "MAIX_SAVE_FRAMES=0"
set "PYTHONUTF8=1"
if not defined MAIX_SSH_HOST (echo Set MAIX_SSH_HOST to a verified SSH alias. & exit /b 1)
if not exist ".venv\Scripts\python.exe" (echo Create .venv first. See README.md. & exit /b 1)
if not exist "Matter-Server.exe" (echo Build Matter-Server.exe first. See README.md. & exit /b 1)
".venv\Scripts\python.exe" -B Camera\start.py
if errorlevel 1 pause

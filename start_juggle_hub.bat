@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo === Juggle Hub — Почтовый ящик и сторож Джагла (Яндекс.Диск) ===
set "PY=python"
if exist ".venv\Scripts\python.exe" set "PY=.venv\Scripts\python.exe"
"%PY%" -m src.juggle_hub --port 8787 --open %*
pause

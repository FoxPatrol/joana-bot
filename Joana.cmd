@echo off
setlocal
cd /d "%~dp0"
rem Downloaded once into joana\ on first run, never updated after that
if not exist joana\setup.ps1 (
    echo Downloading Joana...
    rmdir /s /q joana.stage 2>nul
    rmdir /s /q joana 2>nul
    mkdir joana.stage
    rem joana.stage is renamed to joana last, so an interrupted download is redone
    curl.exe -fL -o joana.zip https://github.com/FoxPatrol/joana-bot/releases/latest/download/joana-windows.zip && tar.exe -xf joana.zip -C joana.stage && ren joana.stage joana
    del joana.zip 2>nul
    if not exist joana\setup.ps1 (echo Could not download Joana. Check the internet connection and start again. & pause & exit /b 1)
)
powershell -NoProfile -ExecutionPolicy Bypass -File joana\setup.ps1 -EnvFile "%~dp0.env"
pause

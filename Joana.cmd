@echo off
setlocal
cd /d "%~dp0"
set "SETUP=joana\windows\setup.ps1"
rem Repo checkout: run the setup from here
if exist windows\setup.ps1 set "SETUP=windows\setup.ps1"
rem Downloaded once into joana\ on first run, never updated after that
if not exist %SETUP% (
    echo Downloading Joana...
    rmdir /s /q joana.stage 2>nul
    rmdir /s /q joana 2>nul
    mkdir joana.stage
    rem joana.stage is renamed to joana last, so an interrupted download is redone
    curl.exe -fL -o joana.zip https://codeload.github.com/FoxPatrol/joana-bot/zip/refs/heads/main && tar.exe -xf joana.zip -C joana.stage --strip-components=1 && ren joana.stage joana
    del joana.zip 2>nul
    if not exist joana\windows\setup.ps1 (echo Could not download Joana. Check the internet connection and start again. & pause & exit /b 1)
)
powershell -NoProfile -ExecutionPolicy Bypass -File %SETUP% -EnvFile "%~dp0.env"
pause

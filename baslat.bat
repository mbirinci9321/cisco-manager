@echo off
setlocal
cd /d "%~dp0"
title Cisco Network Manager

powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0baslat.ps1"
set "EXIT_CODE=%ERRORLEVEL%"

if not "%EXIT_CODE%"=="0" (
    echo.
    echo Baslatma basarisiz oldu. Yukaridaki hata mesajini kontrol edin.
    pause
)

exit /b %EXIT_CODE%

@echo off
title QA Automation Dashboard - Dairy Live Automation
color 0B

echo ===============================================================
echo   Hitech Dairy - QA Automation Dashboard
echo ===============================================================
echo.

REM 1. Detect project folder - works inside project OR when copied to Desktop
set "PROJECT_DIR=%~dp0"
if exist "%PROJECT_DIR%package.json" goto found_project

set "PROJECT_DIR=C:\Users\niting\Dairy Live Automation\"
if exist "%PROJECT_DIR%package.json" goto found_project

echo [!] Project folder not found automatically.
echo     Please paste the full path to the "Dairy Live Automation" folder
echo     and press Enter:
set /p "PROJECT_DIR=> "
if not "%PROJECT_DIR:~-1%"=="\" set "PROJECT_DIR=%PROJECT_DIR%\"

if not exist "%PROJECT_DIR%package.json" (
    color 0C
    echo.
    echo [ERROR] Could not find package.json in:
    echo         "%PROJECT_DIR%"
    echo.
    pause
    exit /b 1
)

:found_project
cd /d "%PROJECT_DIR%"

REM 2. Check Node.js availability
where node >nul 2>&1
if errorlevel 1 (
    color 0C
    echo [ERROR] Node.js is not installed or not in PATH.
    echo         Install Node.js from https://nodejs.org and try again.
    echo.
    pause
    exit /b 1
)

echo [OK] Project folder: "%PROJECT_DIR%"
echo [OK] Opening QA Automation Dashboard at http://127.0.0.1:4173
echo.

REM Always open the dashboard in the default browser as well
start "" "http://127.0.0.1:4173"

echo [OK] Starting dashboard server (if not already running)...
echo      Keep this window open while using the dashboard.
echo      Press Ctrl+C to stop the dashboard server.
echo.

node dashboard\server.js
if errorlevel 1 (
    color 0C
    echo.
    echo [ERROR] Dashboard server stopped with an error.
    echo.
    pause
    exit /b 1
)

echo.
pause

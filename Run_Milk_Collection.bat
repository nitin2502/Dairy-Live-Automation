@echo off
title Hitech Dairy - Milk Collection Automation
color 0B

echo ===============================================================
echo   Hitech Dairy - Farmer Milk Collection Automation
echo ===============================================================
echo.

REM 1. Detect project folder - works inside project OR when copied to Desktop
set "PROJECT_DIR=%~dp0"
if exist "%PROJECT_DIR%package.json" goto :found_project

set "PROJECT_DIR=C:\Users\niting\Dairy Live Automation\"
if exist "%PROJECT_DIR%package.json" goto :found_project

REM 2. For teammates whose project folder is in a different location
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
echo [OK] Project folder: "%PROJECT_DIR%"
echo.

REM 3. Check Node.js / npm availability
where npm >nul 2>&1
if errorlevel 1 (
    color 0C
    echo [ERROR] Node.js / npm is not installed or not in PATH.
    echo         Install Node.js from https://nodejs.org and try again.
    echo.
    pause
    exit /b 1
)

REM 4. Auto-install dependencies if running for the first time on a teammate PC
if not exist "node_modules" (
    echo [INFO] Installing dependencies - first-time setup...
    call npm install
    if errorlevel 1 (
        color 0C
        echo [ERROR] npm install failed.
        pause
        exit /b 1
    )
    echo [INFO] Installing Playwright Chromium browser...
    call npx playwright install chromium
    if errorlevel 1 (
        color 0C
        echo [ERROR] Playwright browser install failed.
        pause
        exit /b 1
    )
    echo.
)

REM 5. Run Milk Collection automation in headed mode
echo [RUN] Starting Milk Collection automation...
echo.
call npm run test:milk-collection
set "EXIT_CODE=%ERRORLEVEL%"

echo.
echo ===============================================================
if "%EXIT_CODE%"=="0" (
    color 0A
    echo   COMPLETED SUCCESSFULLY
    echo   Check the generated Milk_Collection_Live_Report_*.xlsx file
    echo   in: "%PROJECT_DIR%"
) else (
    color 0C
    echo   FINISHED WITH ERRORS - Exit code: %EXIT_CODE%
)
echo ===============================================================
echo.
pause
exit /b %EXIT_CODE%

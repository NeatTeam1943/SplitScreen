@echo off
REM Change to the project directory
cd /d "%~dp0"

REM Wait a bit for system to fully boot
timeout /t 10 /nobreak >nul

REM Start the development server
call npm run dev

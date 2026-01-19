@echo off
REM Batch file to install auto-start on Windows
REM This creates a shortcut in the Startup folder (simpler method)

echo Installing auto-start for Split Screen App...

REM Get the path to the Startup folder
set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"

REM Create a shortcut to the batch file
set "SCRIPT=%~dp0start-app.bat"
set "SHORTCUT=%STARTUP%\SplitScreenApp.lnk"

REM Use PowerShell to create the shortcut
powershell -Command "$WshShell = New-Object -ComObject WScript.Shell; $Shortcut = $WshShell.CreateShortcut('%SHORTCUT%'); $Shortcut.TargetPath = '%SCRIPT%'; $Shortcut.WorkingDirectory = '%~dp0'; $Shortcut.Save()"

echo.
echo Auto-start has been installed!
echo The app will automatically start when you log in to Windows.
echo.
echo To uninstall, delete the shortcut from:
echo %STARTUP%
echo.
pause

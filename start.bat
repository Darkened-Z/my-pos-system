@echo off
cd /d "%~dp0"

echo Starting Shop POS server...
start "" cmd /c "python app.py"

timeout /t 5 /nobreak >nul

echo Opening browser...
start http://127.0.0.1:5000

echo.
echo If browser shows "site can't be reached":
echo 1. Wait 5 seconds for server to start, then refresh
echo 2. Or manually open: http://127.0.0.1:5000
echo 3. Check if firewall is blocking Python
echo.
pause

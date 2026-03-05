@echo off
cd /d "%~dp0"
echo Starting Shop POS...
echo.
python -c "import flask" 2>nul || (
    echo Installing Flask...
    pip install flask
)
echo.
python app.py
pause

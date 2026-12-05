@echo off
setlocal
title Warehouse Inventory System
cd /d "%~dp0"
echo ============================================
echo  Warehouse Inventory System
echo ============================================
where python >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Python was not found. Install Python 3.10+ from https://www.python.org/downloads/
  echo         Tick "Add python.exe to PATH" during installation, then run this file again.
  pause & exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo [ERROR] Node.js was not found. Install Node.js LTS from https://nodejs.org/
  pause & exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm was not found. Reinstall Node.js LTS from https://nodejs.org/
  pause & exit /b 1
)
if not exist "backend\.venv\Scripts\python.exe" (
  echo Creating Python virtual environment...
  python -m venv backend\.venv
  if errorlevel 1 ( echo [ERROR] Could not create virtual environment. & pause & exit /b 1 )
)
echo Installing backend libraries (first run may take a minute)...
backend\.venv\Scripts\python.exe -m pip install --upgrade pip >nul
backend\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
if errorlevel 1 ( echo [ERROR] Backend library installation failed. Check your internet connection. & pause & exit /b 1 )
if not exist "frontend\node_modules" (
  echo Installing frontend libraries (first run may take a minute)...
  pushd frontend & call npm install & popd
  if errorlevel 1 ( echo [ERROR] Frontend library installation failed. Check your internet connection. & pause & exit /b 1 )
)
echo Starting backend on http://127.0.0.1:8000 ...
start "Backend - Warehouse Inventory System" cmd /k "cd /d %~dp0backend && .venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000"
timeout /t 3 /nobreak >nul
echo Starting frontend on http://127.0.0.1:5173 ...
start "Frontend - Warehouse Inventory System" cmd /k "cd /d %~dp0frontend && npm run dev"
timeout /t 4 /nobreak >nul
start http://127.0.0.1:5173
echo.
echo App is starting. Keep the Backend and Frontend windows open.
echo Default login: admin / admin123
echo Open http://127.0.0.1:5173 if the browser does not open automatically.
pause

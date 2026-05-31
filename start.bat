@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo Node.js not found. Install from https://nodejs.org
  pause
  exit /b 1
)

powershell -NoProfile -Command "try { (Invoke-WebRequest -Uri 'http://localhost:3000/api/health' -UseBasicParsing -TimeoutSec 2).Content | Out-Null; exit 0 } catch { exit 1 }" >nul 2>&1
if not errorlevel 1 (
  echo App is already running at http://localhost:3000
  echo Close the other terminal first if you want to restart.
  start http://localhost:3000
  pause
  exit /b 0
)

echo Starting Forex Breakout Filter...
node server/index.js
pause

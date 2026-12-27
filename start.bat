@echo off
rem Sets BrainMirror up the first time, then starts it in the browser.
cd /d "%~dp0"
where npm >nul 2>nul
if errorlevel 1 (
  echo BrainMirror needs Node.js. Install the LTS version from https://nodejs.org, then open this file again.
  pause
  exit /b 1
)
if not exist "node_modules\three" call npm install
if errorlevel 1 (
  echo Setup failed.
  pause
  exit /b 1
)
if not exist "public\models\face_landmarker.task" call npm install
node server.mjs --open
pause

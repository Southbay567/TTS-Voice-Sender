@echo off
cd /d "%~dp0"
if exist "%~dp0runtime\node.exe" (
  "%~dp0runtime\node.exe" server.mjs
) else (
  node server.mjs
)
if errorlevel 1 (
  echo.
  echo Failed to start. See the error above.
  pause
)
@echo off
setlocal
pushd "%~dp0" || exit /b 1
if exist "next-level.ico" if exist "desktop.ini" (
  attrib +r "%~dp0."
  attrib +h +s "desktop.ini"
)
docker compose up --build --wait
if errorlevel 1 (
  echo Start fehlgeschlagen. Docker Desktop muss mit Linux-Containern laufen.
  popd
  pause
  exit /b 1
)
if not defined PORT set "PORT=3001"
start "" "http://127.0.0.1:%PORT%"
popd
endlocal

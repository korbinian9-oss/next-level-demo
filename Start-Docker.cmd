@echo off
setlocal
pushd "%~dp0" || exit /b 1
if exist "next-level.ico" if exist "desktop.ini" (
  attrib +r "%~dp0."
  attrib +h +s "desktop.ini"
)
where docker >nul 2>&1
if errorlevel 1 (
  echo Docker wurde nicht gefunden. Bitte Docker Desktop installieren und dieses Fenster erneut oeffnen.
  goto failed
)
call :probe_engine
if not errorlevel 1 goto run_compose
if errorlevel 3 goto local_context_required
if errorlevel 2 goto windows_engine
echo Docker Desktop wird gestartet. Bitte ggf. die Ersteinrichtung im Docker-Fenster abschliessen.
docker desktop start --detach >nul 2>&1
if errorlevel 1 (
  if exist "%ProgramFiles%\Docker\Docker\Docker Desktop.exe" (
    start "" "%ProgramFiles%\Docker\Docker\Docker Desktop.exe"
  ) else if exist "%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe" (
    start "" "%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe"
  ) else (
    echo Bitte Docker Desktop jetzt ueber das Windows-Startmenue oeffnen.
  )
)
set /a NEXT_LEVEL_WAIT=0 >nul
echo Warte auf die Linux-Engine ...
:wait_engine
call :probe_engine
if not errorlevel 1 goto run_compose
if errorlevel 3 goto local_context_required
if errorlevel 2 goto windows_engine
set /a NEXT_LEVEL_WAIT+=1 >nul
if %NEXT_LEVEL_WAIT% GEQ 90 goto engine_unavailable
timeout /t 2 /nobreak >nul
goto wait_engine

:run_compose
docker --context %NEXT_LEVEL_CONTEXT% compose up --build --wait
if errorlevel 1 (
  echo Der Projektstart ist fehlgeschlagen. Details stehen oben.
  echo Diagnose: docker --context %NEXT_LEVEL_CONTEXT% compose logs app db
  goto failed
)
if not defined PORT set "PORT=3001"
start "" "http://127.0.0.1:%PORT%"
popd
exit /b 0

:probe_engine
set "NEXT_LEVEL_CONTEXT=default"
docker context inspect desktop-linux >nul 2>&1
if not errorlevel 1 set "NEXT_LEVEL_CONTEXT=desktop-linux"
set "NEXT_LEVEL_ENDPOINT="
for /f "delims=" %%E in ('docker context inspect %NEXT_LEVEL_CONTEXT% --format "{{.Endpoints.docker.Host}}" 2^>nul') do set "NEXT_LEVEL_ENDPOINT=%%E"
if /i not "%NEXT_LEVEL_ENDPOINT:~0,17%"=="npipe:////./pipe/" exit /b 3
set "NEXT_LEVEL_ENGINE="
for /f "delims=" %%E in ('docker --context %NEXT_LEVEL_CONTEXT% info --format "{{.OSType}}" 2^>nul') do set "NEXT_LEVEL_ENGINE=%%E"
if /i "%NEXT_LEVEL_ENGINE%"=="linux" exit /b 0
if /i "%NEXT_LEVEL_ENGINE%"=="windows" exit /b 2
exit /b 1

:windows_engine
echo Docker verwendet Windows-Container. Bitte im Docker-Menue zu Linux-Containern wechseln und erneut starten.
goto failed
:local_context_required
echo Kein lokaler Docker-Desktop-Kontext gefunden. Bitte Docker Desktop oeffnen und die Ersteinrichtung abschliessen.
echo Das Skript startet keine Container auf einem entfernten Docker-Server.
goto failed
:engine_unavailable
echo Die Linux-Engine ist weiterhin nicht erreichbar.
echo Im Docker-Menue muessen Linux-Container aktiv sein.
echo Bitte Docker Desktop oeffnen, die Ersteinrichtung abschliessen und angezeigte WSL- oder Virtualisierungsfehler beheben.
echo Danach dieses Skript erneut starten. Es wurden keine Daten geloescht.
:failed
popd
pause
exit /b 1

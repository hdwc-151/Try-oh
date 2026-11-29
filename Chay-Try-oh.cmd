@echo off
setlocal EnableExtensions
pushd "%~dp0" || exit /b 1
if /I "%~1"=="check" goto check
if /I "%~1"=="stop" goto stop
if not "%~1"=="" goto usage
docker compose up -d --build --wait
if errorlevel 1 goto failed
set "DEMO_PORT="
for /f "tokens=2 delims=:" %%a in ('docker compose port tryoh 8787 ^| findstr /r /x "127[.]0[.]0[.]1:[0-9][0-9]*"') do set "DEMO_PORT=%%a"
if not defined DEMO_PORT goto failed
echo Try-oh: http://127.0.0.1:%DEMO_PORT%
start "" "http://127.0.0.1:%DEMO_PORT%"
goto done
:check
docker compose config --quiet
if errorlevel 1 goto failed
goto done
:stop
docker compose stop tryoh
if errorlevel 1 goto failed
goto done
:usage
echo Usage: Chay-Try-oh.cmd [check^|stop]
:failed
popd
exit /b 1
:done
popd
exit /b 0

@echo off
setlocal EnableExtensions
title Clearlane launcher
cd /d "%~dp0"
set "ROOT=%CD%"
set "VENV=%USERPROFILE%\.venvs\importcheck"
set "PY=%VENV%\Scripts\python.exe"
set "UV_PROJECT_ENVIRONMENT=%VENV%"
set "PYTHONUTF8=1"

echo.
echo   ============  Clearlane  ============
echo.

rem ---------- 1. tools -------------------------------------------------
where uv >nul 2>nul
if errorlevel 1 goto :no_uv
where node >nul 2>nul
if errorlevel 1 goto :no_node
where npm >nul 2>nul
if errorlevel 1 goto :no_node

rem ---------- 2. settings (.env) ---------------------------------------
if exist ".env" goto :env_found
echo   First run: creating your settings file.
echo   Get a Gemini API key at https://aistudio.google.com/apikey and paste it here.
echo.
set "KEY="
set /p "KEY=  GEMINI_API_KEY: "
if "%KEY%"=="" goto :no_key
powershell -NoProfile -Command "$s1=[guid]::NewGuid().ToString('N')+[guid]::NewGuid().ToString('N'); $s2=[guid]::NewGuid().ToString('N')+[guid]::NewGuid().ToString('N'); @('APP_ENV=development','GEMINI_API_KEY='+$env:KEY,'LLM_PROVIDER=gemini','JWT_SECRET='+$s1,'SIGNING_SECRET='+$s2,'CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000') | Set-Content -Encoding ascii '.env'"
echo   Saved .env
echo.
goto :env_ready
:env_found
findstr /c:"your-gemini-api-key-here" ".env" >nul
if not errorlevel 1 goto :bad_key
:env_ready

rem ---------- 3. backend packages --------------------------------------
echo   [1/4] Checking backend packages...
pushd backend
uv sync --frozen
set "RC=%ERRORLEVEL%"
popd
if not "%RC%"=="0" if not exist "%PY%" goto :fail_uv

rem ---------- 4. database + rules (first run only) ---------------------
if exist "data\pg\PG_VERSION" goto :db_ready
echo   [2/4] First run: preparing the database and rules. This can take a few minutes...
pushd backend
"%PY%" -m app.migrate
"%PY%" -m app.ingest.load
popd
goto :db_done
:db_ready
echo   [2/4] Database found.
:db_done

rem ---------- 5. free ports 8000 / 3000 ---------------------------------
set "BUSY="
for /f "tokens=5" %%a in ('netstat -ano ^| findstr /r /c:":8000 .*LISTENING" /c:":3000 .*LISTENING"') do set "BUSY=1"
if not defined BUSY goto :ports_ok
echo.
echo   Port 8000 or 3000 is already in use (probably an older Clearlane run).
choice /c YN /m "  Stop whatever is using them and continue"
if errorlevel 2 exit /b 1
powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort 8000,3000 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"
timeout /t 2 /nobreak >nul
:ports_ok

rem ---------- 6. dashboard packages + build ----------------------------
if exist "web\node_modules" goto :web_deps_ok
echo   [3/4] Installing dashboard packages (first run, a few minutes)...
call npm --prefix web ci --no-audit --no-fund
if errorlevel 1 goto :fail_web
:web_deps_ok
set "SRCHASH="
for /f %%h in ('powershell -NoProfile -ExecutionPolicy Bypass -File "scripts\webhash.ps1"') do set "SRCHASH=%%h"
set "OLDHASH="
if exist "web\.next\src.hash" set /p OLDHASH=<"web\.next\src.hash"
if defined SRCHASH if "%SRCHASH%"=="%OLDHASH%" goto :web_built
echo   [3/4] Building the dashboard (about a minute)...
call npm --prefix web run build
if errorlevel 1 goto :fail_web
if defined SRCHASH >"web\.next\src.hash" echo %SRCHASH%
goto :web_done
:web_built
echo   [3/4] Dashboard is up to date.
:web_done

rem ---------- 7. start ---------------------------------------------------
echo   [4/4] Starting the API and the dashboard...
start "Clearlane API" /D "%ROOT%\backend" cmd /k ""%PY%" -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
start "Clearlane Dashboard" /D "%ROOT%\web" cmd /k "npm start"

echo.
echo   Waiting for the API (the first start can take up to a minute)...
powershell -NoProfile -Command "for($i=0;$i -lt 120;$i++){ try{ Invoke-WebRequest 'http://127.0.0.1:8000/healthz' -UseBasicParsing -TimeoutSec 2 | Out-Null; exit 0 }catch{}; Start-Sleep 1 }; exit 1"
if errorlevel 1 goto :api_slow
echo   Waiting for the dashboard...
powershell -NoProfile -Command "for($i=0;$i -lt 90;$i++){ try{ Invoke-WebRequest 'http://127.0.0.1:3000/login' -UseBasicParsing -TimeoutSec 2 | Out-Null; exit 0 }catch{ if($_.Exception.Response){ exit 0 } }; Start-Sleep 1 }; exit 1"
if errorlevel 1 goto :web_slow

rem ---------- 8. demo accounts (once) ------------------------------------
if exist "data\.demo_seeded" goto :seeded
echo.
echo   Creating demo accounts...
"%PY%" scripts\seed_demo_users.py
if not errorlevel 1 echo seeded>"data\.demo_seeded"
:seeded

start "" "http://localhost:3000"
echo.
echo   ----------------------------------------------------------
echo   Clearlane is running:  http://localhost:3000
echo.
echo   Demo importer       importer@clearlane.demo / Demo@Clearlane1
echo   Demo clearing agent agent@clearlane.demo    / Demo@Clearlane1
echo   (Suppliers do not log in. A demo supplier contact is under Suppliers.)
echo.
echo   To stop: close the two windows named "Clearlane API" and "Clearlane Dashboard".
echo   To start again later: run start.bat.
echo   ----------------------------------------------------------
echo.
pause
exit /b 0

rem ---------- problems ---------------------------------------------------
:no_uv
echo   uv (the Python manager) is not installed.
echo   Install it with:   winget install --id=astral-sh.uv -e
echo   then close this window, open a new one and run start.bat again.
goto :end_fail
:no_node
echo   Node.js is not installed. Install the LTS version from https://nodejs.org
echo   then close this window, open a new one and run start.bat again.
goto :end_fail
:no_key
echo   No key entered. Run start.bat again and paste your Gemini API key.
goto :end_fail
:bad_key
echo   Your .env still has the placeholder Gemini key.
echo   Opening .env: replace your-gemini-api-key-here with your real key, save, then run start.bat again.
start "" notepad ".env"
goto :end_fail
:fail_uv
echo   Installing the backend packages failed. Check your internet connection and run start.bat again.
goto :end_fail
:fail_web
echo   The dashboard step failed. Read the messages above, fix the problem and run start.bat again.
goto :end_fail
:api_slow
echo.
echo   The API did not answer in time. Look at the "Clearlane API" window for the error.
goto :end_fail
:web_slow
echo.
echo   The dashboard did not answer in time. Look at the "Clearlane Dashboard" window for the error.
goto :end_fail
:end_fail
echo.
pause
exit /b 1

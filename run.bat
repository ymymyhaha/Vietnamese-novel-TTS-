@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ==========================================
echo   Ke Chuyen AI - VieNeu-TTS Novel Reader
echo ==========================================
echo.

:: Find Python (prefer system python, fallback to py launcher)
set "PY_CMD="
where python >nul 2>&1
if %errorlevel%==0 (
    set "PY_CMD=python"
) else (
    where py >nul 2>&1
    if %errorlevel%==0 (
        set "PY_CMD=py -3"
    )
)

if "%PY_CMD%"=="" (
    echo [LOI] Khong tim thay Python tren may!
    echo Vui long tai va cai Python 3.10+ tai: https://www.python.org/downloads/
    echo (Luu y: Tick chon "Add python.exe to PATH" khi cai dat)
    pause
    exit /b 1
)

:: Check if system Python already has vieneu + fastapi + pymupdf
%PY_CMD% -c "import vieneu, fastapi, uvicorn, pymupdf, soundfile" >nul 2>&1
if %errorlevel%==0 (
    set "RUN_PY=%PY_CMD%"
    goto :start_app
)

:: Otherwise use / create local .venv automatically
if not exist ".venv\Scripts\python.exe" (
    echo [1/2] Dang tao moi truong ao (.venv)...
    %PY_CMD% -m venv .venv
    if errorlevel 1 (
        echo [LOI] Khong tao duoc .venv.
        pause
        exit /b 1
    )
)

set "RUN_PY=.venv\Scripts\python.exe"

:: Ensure pip exists inside .venv, then install requirements if needed
"%RUN_PY%" -c "import vieneu, fastapi, uvicorn, pymupdf, soundfile" >nul 2>&1
if errorlevel 1 (
    echo [2/2] Dang cai dat thu vien can thiet (chi chay lan dau)...
    "%RUN_PY%" -m pip --version >nul 2>&1
    if errorlevel 1 (
        "%RUN_PY%" -m ensurepip --upgrade
    )
    "%RUN_PY%" -m pip install --upgrade pip
    "%RUN_PY%" -m pip install -r requirements.txt
    if errorlevel 1 (
        echo [LOI] Cai dat thu vien that bai. Kiem tra ket noi mang va thu lai.
        pause
        exit /b 1
    )
)

:start_app
echo.
echo Dang khoi dong server tai http://127.0.0.1:8765 ...
start "" "http://127.0.0.1:8765"
"%RUN_PY%" -m uvicorn app:app --host 127.0.0.1 --port 8765
pause

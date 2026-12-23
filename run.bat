@echo off
chcp 65001 >nul
cd /d "%~dp0"

echo ==========================================
echo   Ke Chuyen AI - VieNeu-TTS Novel Reader
echo ==========================================
echo.

:: Prefer compatible Python 3.10 - 3.13 (vieneu/onnxruntime/pymupdf lack wheels on 3.14+/3.15)
set "PY_CMD="

for %%V in (3.12 3.11 3.13 3.10) do (
    if "%PY_CMD%"=="" (
        py -%%V -c "import sys" >nul 2>&1
        if not errorlevel 1 set "PY_CMD=py -%%V"
    )
)

if not "%PY_CMD%"=="" goto :found_py

where python >nul 2>&1
if errorlevel 1 goto :try_winget
python -c "import sys; assert sys.version_info.major == 3 and 10 <= sys.version_info.minor <= 13" >nul 2>&1
if not errorlevel 1 set "PY_CMD=python"

:try_winget
if not "%PY_CMD%"=="" goto :found_py

echo [CANH BAO] VieNeu-TTS va cac thu vien AI chua ho tro Python 3.14 / 3.15.
echo May can Python 3.10 - 3.12 (khuyen dung Python 3.12).
echo.
where winget >nul 2>&1
if errorlevel 1 goto :no_python

echo Dang tu dong cai dat Python 3.12 bang winget (khong anh huong Python 3.15)...
winget install -e --id Python.Python.3.12 --accept-package-agreements --accept-source-agreements
py -3.12 -c "import sys" >nul 2>&1
if not errorlevel 1 set "PY_CMD=py -3.12"

:no_python
if "%PY_CMD%"=="" (
    echo.
    echo [LOI] Khong tim thay Python 3.10 - 3.12 phu hop!
    echo Vui long cai Python 3.12 tai: https://www.python.org/downloads/release/python-31210/
    echo ^(Co the cai song song voi Python 3.15, sau do chay lai run.bat^)
    pause
    exit /b 1
)

:found_py
echo Dang dung: %PY_CMD%

:: Check if chosen Python already has all required packages
%PY_CMD% -c "import vieneu, fastapi, uvicorn, pymupdf, soundfile" >nul 2>&1
if not errorlevel 1 (
    set "RUN_PY=%PY_CMD%"
    goto :start_app
)

:: Recreate .venv if it was previously created with an incompatible Python (e.g. 3.15)
if not exist ".venv\Scripts\python.exe" goto :create_venv
".venv\Scripts\python.exe" -c "import sys; assert sys.version_info.major == 3 and 10 <= sys.version_info.minor <= 13" >nul 2>&1
if errorlevel 1 (
    echo Dang xoa .venv cu khong tuong thich...
    rmdir /s /q ".venv"
)

:create_venv
if not exist ".venv\Scripts\python.exe" (
    echo [1/2] Dang tao moi truong ao ^(.venv^) voi %PY_CMD%...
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
if not errorlevel 1 goto :start_app

echo [2/2] Dang cai dat thu vien can thiet ^(chi chay lan dau^)...
"%RUN_PY%" -m pip --version >nul 2>&1
if errorlevel 1 "%RUN_PY%" -m ensurepip --upgrade
"%RUN_PY%" -m pip install --upgrade pip
"%RUN_PY%" -m pip install -r requirements.txt
if errorlevel 1 (
    echo [LOI] Cai dat thu vien that bai. Kiem tra ket noi mang va thu lai.
    pause
    exit /b 1
)

:start_app
echo.
echo Dang khoi dong server tai http://127.0.0.1:8765 ...
start "" "http://127.0.0.1:8765"
%RUN_PY% -m uvicorn app:app --host 127.0.0.1 --port 8765
pause

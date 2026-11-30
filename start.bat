@echo off
cd /d "%~dp0"
echo Starting JAL-SANKETH 2.0 (Odisha Weather Intelligence)...
if not exist "frontend\dist\index.html" (
    echo Building frontend bundle...
    cd frontend
    call npm install
    call npm run build
    cd ..
)
echo Launching server at http://127.0.0.1:8000
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
pause

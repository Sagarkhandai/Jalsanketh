$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

Write-Host "Starting JAL-SANKETH 2.0 (Odisha Weather Intelligence & Flood Risk Platform)..." -ForegroundColor Cyan

if (-not (Test-Path "frontend\dist\index.html")) {
    Write-Host "Building frontend production bundle..." -ForegroundColor Yellow
    Push-Location frontend
    npm install
    npm run build
    Pop-Location
}

Write-Host "Launching FastAPI + React UI on http://127.0.0.1:8000" -ForegroundColor Green
python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000

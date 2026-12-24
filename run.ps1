# One-Command Launch Script: Starts C++ Backend + Vite Frontend
$ErrorActionPreference = "Stop"

if (-not (Test-Path "backend\traffic_backend.exe")) {
    Write-Host "Backend executable not found. Running build.ps1 first..." -ForegroundColor Yellow
    .\build.ps1
}

Write-Host "Starting C++ REST API Backend on http://localhost:8080 ..." -ForegroundColor Cyan
$backend = Start-Process -FilePath ".\backend\traffic_backend.exe" -ArgumentList "8080" -PassThru -NoNewWindow

try {
    Write-Host "Starting Frontend Dashboard on http://localhost:5173 ..." -ForegroundColor Cyan
    Write-Host "Press Ctrl+C to stop both servers." -ForegroundColor Yellow
    npm run dev -- --port 5173
}
finally {
    if ($backend -and -not $backend.HasExited) {
        Stop-Process -Id $backend.Id -Force
        Write-Host "Stopped C++ Backend." -ForegroundColor Gray
    }
}

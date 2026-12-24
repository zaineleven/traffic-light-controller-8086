# Build Both C++ Backend and React Frontend
$ErrorActionPreference = "Stop"

Write-Host "[1/2] Compiling C++ Backend with Inline Assembly..." -ForegroundColor Cyan
g++ -std=c++17 -O2 -Wall -Wextra `
  backend/main.cpp `
  backend/traffic_controller.cpp `
  backend/api_server.cpp `
  backend/assembly_bridge.cpp `
  -o backend/traffic_backend.exe `
  -lws2_32 -pthread

Write-Host "[2/2] Building React + TypeScript Frontend..." -ForegroundColor Cyan
npm install
npm run build

Write-Host "Build complete! Run .\run.ps1 to launch." -ForegroundColor Green

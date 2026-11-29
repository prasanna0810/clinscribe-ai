# ClinScribe AI — One-Click Launcher (Ollama + Qwen2.5 + Whisper + Docker)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$ollamaExe = "$env:LOCALAPPDATA\Programs\Ollama\ollama.exe"
if (-not (Test-Path $ollamaExe)) {
    $cmd = Get-Command ollama -ErrorAction SilentlyContinue
    if ($cmd) { $ollamaExe = $cmd.Source }
}

Write-Host "=== ClinScribe AI Launcher ===" -ForegroundColor Cyan

# 1. Ensure Ollama is running and reachable from Docker
$ollamaUp = $false
try {
    Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -TimeoutSec 2 | Out-Null
    $ollamaUp = $true
    Write-Host "[OK] Ollama is already running." -ForegroundColor Green
} catch {
    if (Test-Path $ollamaExe) {
        Write-Host "[..] Starting Ollama in background..." -ForegroundColor Yellow
        $env:OLLAMA_HOST = "0.0.0.0"
        Start-Process -FilePath $ollamaExe -ArgumentList "serve" -WindowStyle Hidden
        for ($i = 0; $i -lt 15; $i++) {
            Start-Sleep -Seconds 1
            try {
                Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -TimeoutSec 2 | Out-Null
                $ollamaUp = $true
                break
            } catch {}
        }
    } else {
        Write-Host "[!] Ollama not found. Install from https://ollama.com/download/windows" -ForegroundColor Red
    }
}

# 2. Ensure qwen2.5:3b-instruct is pulled (instant if already downloaded)
if ($ollamaUp -and (Test-Path $ollamaExe)) {
    $tags = Invoke-RestMethod -Uri "http://127.0.0.1:11434/api/tags" -TimeoutSec 3
    $hasQwen = $tags.models | Where-Object { $_.name -like "qwen2.5:3b-instruct*" }
    if (-not $hasQwen) {
        Write-Host "[..] Pulling qwen2.5:3b-instruct (one-time download)..." -ForegroundColor Yellow
        & $ollamaExe pull qwen2.5:3b-instruct
    } else {
        Write-Host "[OK] Model qwen2.5:3b-instruct is ready." -ForegroundColor Green
    }
}

# 3. Start ClinScribe Docker container with Local AI (Whisper + Ollama Qwen2.5)
Write-Host "[..] Starting ClinScribe AI container (Docker + Local AI)..." -ForegroundColor Yellow
docker compose -f docker-compose.yml -f docker-compose.local-ai.yml up --build -d

# 4. Wait for health check and open browser
Write-Host "[..] Waiting for http://localhost:3000 ..." -ForegroundColor Yellow
for ($i = 0; $i -lt 30; $i++) {
    try {
        $h = Invoke-RestMethod -Uri "http://localhost:3000/api/health" -TimeoutSec 2
        if ($h.status -eq "ok") {
            Write-Host "[OK] ClinScribe AI is live at http://localhost:3000" -ForegroundColor Green
            Start-Process "http://localhost:3000"
            exit 0
        }
    } catch {}
    Start-Sleep -Seconds 1
}

Write-Host "[!] Container started, opening http://localhost:3000 ..." -ForegroundColor Yellow
Start-Process "http://localhost:3000"

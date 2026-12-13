# One-command setup for Windows (called by start.bat)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Write-Host "Please install Docker Desktop first: https://www.docker.com/products/docker-desktop/"; exit 1 }
docker info *> $null
if ($LASTEXITCODE -ne 0) { Write-Host "Docker Desktop is not running. Start it and try again."; exit 1 }
function Rand($n) { -join ((48..57) + (65..90) + (97..122) | Get-Random -Count $n | ForEach-Object { [char]$_ }) }
function SetEnv($k, $v) { (Get-Content .env) -replace "^$k=.*", "$k=$v" | Set-Content .env }
if (-not (Test-Path .env)) {
  Copy-Item .env.example .env
  SetEnv POSTGRES_PASSWORD (Rand 24); SetEnv SEARXNG_SECRET (Rand 32)
  Write-Host "Created .env with fresh random passwords."
}
(Get-Content .env) -replace '^(FAST_MODEL|REASONING_MODEL|VISION_MODEL)=\s*#.*', '$1=' -replace '^SEARCH_ENABLED=(\w+)\s*#.*', 'SEARCH_ENABLED=$1' | Set-Content .env   # repair old .env files
$hostOllama = $false
try { Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://localhost:11434/api/tags | Out-Null; $hostOllama = $true } catch {}
if ($hostOllama) {
  Write-Host "Found Ollama on this machine - using it."; SetEnv OLLAMA_BASE_URL http://host.docker.internal:11434; $profile = @()
} else {
  Write-Host "No local Ollama found - using the bundled one."; SetEnv OLLAMA_BASE_URL http://ollama:11434; $profile = @("--profile", "ollama")
}
docker compose @profile up -d --build
if (-not $hostOllama) {
  do { Start-Sleep 2; docker compose @profile exec -T ollama ollama list *> $null } while ($LASTEXITCODE -ne 0)
  $models = docker compose @profile exec -T ollama ollama list | Select-Object -Skip 1
  if (-not $models) { Write-Host "Downloading the default model (llama3.2, about 2 GB, first run only)..."; docker compose @profile exec -T ollama ollama pull llama3.2 }
}
Write-Host "Ready: http://localhost:3000"
Start-Process http://localhost:3000

# Starts the API (port 8000), dashboard (port 3000), and landing page (port 3001) in separate windows.
# Usage (from the project folder):  powershell -ExecutionPolicy Bypass -File .\start.ps1
$root = $PSScriptRoot
$py = Join-Path $HOME ".venvs\importcheck\Scripts\python.exe"
if (-not (Test-Path $py)) { $py = Join-Path $root "backend\.venv\Scripts\python.exe" }
if (-not (Test-Path (Join-Path $root ".env"))) { Write-Host "Missing .env - copy .env.example to .env and set GEMINI_API_KEY" -ForegroundColor Red; exit 1 }
if (-not (Test-Path $py)) {
  Write-Host "Backend Python environment not found. Run 'uv sync' from the backend folder, then run start.ps1 again." -ForegroundColor Red
  exit 1
}

function Test-Endpoint([string]$url) {
  try {
    Invoke-WebRequest $url -UseBasicParsing -TimeoutSec 2 | Out-Null
    return $true
  } catch {
    return $false
  }
}

function Test-ListeningPort([int]$port) {
  return [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
}

$apiReady = Test-Endpoint "http://127.0.0.1:8000/healthz"
if ($apiReady) {
  Write-Host "API is already running; reusing it."
} else {
  if (Test-ListeningPort 8000) {
    Write-Host "Port 8000 is occupied, but the Clearlane API health check failed. Check the process using port 8000." -ForegroundColor Red
    exit 1
  }

  Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\backend'; `$env:PYTHONUTF8='1'; & '$py' -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
  Write-Host "Waiting for the API to finish starting..."
  for ($i = 0; $i -lt 120; $i++) {
    if (Test-Endpoint "http://127.0.0.1:8000/healthz") {
      $apiReady = $true
      break
    }
    Start-Sleep -Seconds 1
  }
  if (-not $apiReady) {
    Write-Host "The API did not become ready. Check the API window for its startup error; the dashboard was not started." -ForegroundColor Red
    exit 1
  }
}

$webReady = Test-Endpoint "http://127.0.0.1:3000/login"
if ($webReady) {
  Write-Host "Dashboard is already running; reusing it."
} elseif (Test-ListeningPort 3000) {
  Write-Host "Port 3000 is occupied, but the dashboard did not respond. Check the process using port 3000." -ForegroundColor Red
  exit 1
} else {
  Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\web'; if (-not (Test-Path .next)) { npm run build }; npm start"
}

$landing = Join-Path (Split-Path $root -Parent) "import-landing"
if (Test-Path $landing) {
  if (Test-Endpoint "http://127.0.0.1:3001/") {
    Write-Host "Landing page is already running; reusing it."
  } elseif (Test-ListeningPort 3001) {
    Write-Host "Port 3001 is occupied, but the landing page did not respond." -ForegroundColor Red
    exit 1
  } else {
    Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$landing'; if (-not (Test-Path .next)) { npm run build }; npm start"
  }
  Write-Host "Landing:   http://localhost:3001"
}
Write-Host "API:       http://127.0.0.1:8000/v1/docs"
Write-Host "Dashboard: http://localhost:3000  (first start takes ~30s)"

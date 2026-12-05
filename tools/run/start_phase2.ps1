# PHASE 2 only (C:\full project\projects - Copy) - starts the API on 8000 and the web app (npm run preview:https) on 5173,
# each in its own minimized window (RUN_GUIDE.md section 3). Close either window, or run stop_phase2.ps1, to stop it.
# Does not touch Phase 1 files. The only AWS call is one free identity check of the copilot's keys (D95, step 6).

$root = 'C:\full project\projects - Copy\geo-cascadia-app'

# 1. free the ports (old python / node only)
& "$PSScriptRoot\stop_phase2.ps1"
if (Get-NetTCPConnection -State Listen -LocalPort 8000,5173 -ErrorAction SilentlyContinue) {
    Write-Host "Ports are still in use - not starting." -ForegroundColor Red
    exit 1
}

# 2. API window (Terminal 1 in RUN_GUIDE section 3)
$api = "`$host.UI.RawUI.WindowTitle = 'Phase 2 API (8000)'; cd '$root'; backend\.venv\Scripts\python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000"
Start-Process powershell.exe -WindowStyle Minimized -ArgumentList "-NoProfile -Command `"$api`""

# 3. web window (Terminal 2, production preview over https on all addresses)
$web = "`$host.UI.RawUI.WindowTitle = 'Phase 2 web (5173)'; cd '$root\web'; npm run preview:https"
Start-Process powershell.exe -WindowStyle Minimized -ArgumentList "-NoProfile -Command `"$web`""

# 4. wait until both ports listen (the web build takes a few seconds)
Write-Host "Starting API and web..."
$ok = $false
for ($i = 0; $i -lt 120; $i++) {
    $ports = Get-NetTCPConnection -State Listen -LocalPort 8000,5173 -ErrorAction SilentlyContinue | Select-Object -ExpandProperty LocalPort -Unique
    if ($ports -contains 8000 -and $ports -contains 5173) { $ok = $true; break }
    Start-Sleep -Seconds 1
}
if (-not $ok) {
    Write-Host "Not both up after 2 minutes. Open the minimized 'Phase 2' windows to see the error (or run the commands from RUN_GUIDE.md section 3 by hand)." -ForegroundColor Red
    exit 1
}

# 5. API health (expect ok = True, offline = False; offline = True means the test Supabase project is paused)
try {
    $h = Invoke-RestMethod 'http://127.0.0.1:8000/health' -TimeoutSec 15
    Write-Host ("API health: ok = {0}, offline = {1}" -f $h.ok, $h.offline)
} catch { Write-Host "API health check failed: $($_.Exception.Message)" -ForegroundColor Yellow }

# 6. the copilot's AWS keys (D95): one identity check (AWS STS, free; not a Nova call). The app starts either way.
try {
    $aws = & "$root\backend\.venv\Scripts\python.exe" -c "import sys; sys.path.insert(0, r'$root\backend'); from app.awskeys import startup_line; print(startup_line())" 2>$null | Select-Object -Last 1
    if (-not $aws) { $aws = "AWS keys not checked (the check did not run)." }
} catch { $aws = "AWS keys not checked: $($_.Exception.Message)" }
$awsColor = if ($aws -like 'AWS keys OK*') { 'Green' } elseif ($aws -like 'AWS keys EXPIRED*') { 'Red' } else { 'Yellow' }
Write-Host $aws -ForegroundColor $awsColor

# 7. URLs (current Wi-Fi / LAN address)
$ip = (Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' } | Select-Object -First 1).IPv4Address.IPAddress
Write-Host ""
Write-Host "Laptop: https://localhost:5173" -ForegroundColor Green
if ($ip) { Write-Host "Phone:  https://${ip}:5173" -ForegroundColor Green } else { Write-Host "Phone:  no network address found" -ForegroundColor Yellow }
if ($ip -and $ip -ne '10.171.166.146') {
    Write-Host "Note: the address is not 10.171.166.146 - the phone URL needs 'npm run cert' and that address added to the Google browser key." -ForegroundColor Yellow
}
Write-Host "Stop: & 'C:\full project\stop_phase2.ps1'"

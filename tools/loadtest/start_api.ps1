# Load test only: (re)start the Phase 2 API on 127.0.0.1:8000 with N uvicorn workers and its log in out\api_<RUN>.log.
# Same command as start_phase2.ps1 plus --workers; no project file changes. Restore with C:\full project\start_phase2.ps1.
param([string]$Run = 'A', [int]$Workers = 1)
$root = 'C:\full project\projects - Copy\geo-cascadia-app'
Get-NetTCPConnection -State Listen -LocalPort 8000 -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { $p = Get-Process -Id $_ -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -eq 'python') { Stop-Process -Id $p.Id -Force } }
Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -like '*multiprocessing*' -and $_.CommandLine -like '*spawn*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep 2
$argv = @('-m','uvicorn','app.main:app','--app-dir','backend','--host','127.0.0.1','--port','8000')
if ($Workers -gt 1) { $argv += @('--workers', "$Workers") }
$p = Start-Process -FilePath "$root\backend\.venv\Scripts\python.exe" -ArgumentList $argv -WorkingDirectory $root -WindowStyle Hidden -RedirectStandardOutput "C:\full project\loadtest\out\api_$Run.out" -RedirectStandardError "C:\full project\loadtest\out\api_$Run.log" -PassThru
"api pid $($p.Id), workers $Workers"
for ($i = 0; $i -lt 60; $i++) { try { $h = Invoke-RestMethod http://127.0.0.1:8000/health -TimeoutSec 10; "health ok=$($h.ok) offline=$($h.offline)"; break } catch { Start-Sleep 1 } }


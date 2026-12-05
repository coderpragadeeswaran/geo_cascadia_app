# PHASE 2 only - stops the local API (python, port 8000) and web app (node, port 5173). RUN_GUIDE.md section 4, step 2.
# Anything else on those ports is reported and left alone. Does not touch Phase 1 files or AWS.

Get-NetTCPConnection -State Listen -LocalPort 8000,5173 -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { $p = Get-Process -Id $_ -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -in 'python','node') { Stop-Process -Id $p.Id -Force; "Stopped $($p.ProcessName) PID $($p.Id)" } elseif ($p) { "Left alone: $($p.ProcessName) PID $($p.Id)" } }

Start-Sleep -Seconds 1
$left = Get-NetTCPConnection -State Listen -LocalPort 8000,5173 -ErrorAction SilentlyContinue
if ($left) {
    Write-Host "Still in use:" -ForegroundColor Yellow
    $left | Select-Object LocalPort, OwningProcess, @{n='Process';e={(Get-Process -Id $_.OwningProcess).ProcessName}} | Format-Table -AutoSize
} else {
    Write-Host "Ports 8000 and 5173 are free." -ForegroundColor Green
}

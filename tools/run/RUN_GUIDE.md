# GEO-CASCADIA — Run guide (Phase 1 on AWS, Phase 2 on localhost)

Two copies live in `C:\full project`:

| Folder | What it is | Where it runs | Supabase project |
|---|---|---|---|
| `C:\full project\projects` | **PHASE 1** — the deployed version | ONE AWS GPU server (g4dn.xlarge, ap-south-1), site `http://65.1.253.18/` | live: `hfqsdxpjedetkveankrf` |
| `C:\full project\projects - Copy` | **PHASE 2** — test copy: sign-in, roles, field app | your laptop only, `http://localhost:5173` | TEST: `vasrdiqjlhksciwavbjw` |

Rules: always use **Windows PowerShell** (VS Code terminal is fine). Paths have spaces, so keep the quotes.
Run **one** local app at a time (both copies use the same ports 8000 + 5173). Never leave the GPU server running.

---

## 1. Before anything: paste fresh AWS keys (only needed for Phase 1)

AWS access-portal keys expire after a few hours. You need fresh ones **every** session that touches AWS.

| File | AWS role | Used for |
|---|---|---|
| `C:\full project\projects\aws_ec2.env` | **EC2 role** | `status.ps1`, `start.ps1`, `stop.ps1`, `extend.ps1`, `deploy.ps1` — starting/stopping the server |
| `C:\full project\projects\aws_builder.env` | **Builder role (Amazon Bedrock / Nova)** | only the analysis worker on the server; sent there by `refresh_keys.ps1` |

1. Open the AWS access portal → the account → the **EC2** role → "Access keys".
2. Copy the block from the **macOS and Linux** tab (lines `export AWS_ACCESS_KEY_ID="..."`, `export AWS_SECRET_ACCESS_KEY="..."`,
   `export AWS_SESSION_TOKEN="..."`). Do **not** use the PowerShell tab (`$Env:...` lines are not understood).
3. Open the file and replace its 3 lines with the pasted ones, save:
   ```powershell
   notepad "C:\full project\projects\aws_ec2.env"        # opens the EC2-role key file; paste, save, close
   ```
4. Only if you will run street analyses on the server: do the same with the **Builder** role into `aws_builder.env`,
   then (with the server running, step 2.3) send them to the server:
   ```powershell
   notepad "C:\full project\projects\aws_builder.env"    # opens the Builder-role key file; paste, save, close
   & "C:\full project\projects\geo-cascadia-app\tools\deploy\refresh_keys.ps1"   # checks the keys with 1 tiny Nova call, copies them to the server
   ```
   Expected: `Worker restarted with the new keys...`

Never paste keys into chat, git, or any other file.

---

## 2. Phase 1 (AWS server)

Costs **$0.579/hour while running**. It stops by itself 90 minutes after each start, but always stop it yourself.

1. Check the status:
   ```powershell
   & "C:\full project\projects\geo-cascadia-app\tools\deploy\status.ps1"     # asks AWS for the server state
   ```
   Expected (normal, off): `Instance i-09e10c6bc76bb84dc | g4dn.xlarge | state stopped | Elastic IP 65.1.253.18 | site http://65.1.253.18/`
   then `Not running (start.ps1 starts it).`
   If it says **"The AWS keys in ... aws_ec2.env are expired"** → go back to section 1.

2. Start it (takes 2–6 minutes):
   ```powershell
   & "C:\full project\projects\geo-cascadia-app\tools\deploy\start.ps1"      # starts the server, arms the 90-min auto-stop, waits for the site
   ```
   Wait for: `API ok | database online | analysis worker online` and finally `Site: http://65.1.253.18/`.
   (`database OFFLINE` = the live Supabase project is paused; see section 6.)

3. Open the site and check the backend answers:
   ```powershell
   Start-Process "http://65.1.253.18/"                                     # opens the live site in your browser
   Invoke-RestMethod "http://65.1.253.18/api/health"                       # backend health; expect ok = True, offline = False
   ```
   Need more time than 90 minutes?
   ```powershell
   & "C:\full project\projects\geo-cascadia-app\tools\deploy\extend.ps1"     # pushes the auto-stop back by 60 minutes
   ```

4. **STOP when done** (always):
   ```powershell
   & "C:\full project\projects\geo-cascadia-app\tools\deploy\stop.ps1"       # stops the server and waits until AWS says stopped
   ```
   Expected last lines: `i-09e10c6bc76bb84dc: stopped` and a line with `"state": "stopped"`.
   If it ends with a red Python traceback (`EndpointConnectionError`), just run the same command again (section 6).

5. Confirm:
   ```powershell
   & "C:\full project\projects\geo-cascadia-app\tools\deploy\status.ps1"     # must show: state stopped / Not running
   ```

---

## 3. Phase 2 (localhost, test copy)

Uses the TEST Supabase project `vasrdiqjlhksciwavbjw` only (set in `projects - Copy\geo-cascadia-app\backend\.env`).
Optional check that it points at the test project (prints only True/False, no secrets):
```powershell
(Get-Content "C:\full project\projects - Copy\geo-cascadia-app\backend\.env" -Raw) -match 'vasrdiqjlhksciwavbjw' -and -not ((Get-Content "C:\full project\projects - Copy\geo-cascadia-app\backend\.env" -Raw) -match 'hfqsdxpjedetkveankrf')   # must print True
```

0. Make sure the ports are free (section 4, step 1). Must show nothing.

1. **Terminal 1 — API** (VS Code: Terminal → New Terminal):
   ```powershell
   cd "C:\full project\projects - Copy\geo-cascadia-app"                     # the Phase 2 repo root
   backend\.venv\Scripts\python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000   # starts the API
   ```
   Wait for: `Application startup complete.` and `Uvicorn running on http://127.0.0.1:8000`.
   Bad sign: `database unavailable ... serving the offline JSON copy` → the test Supabase project is paused (section 6).
   (Use `python -m uvicorn`, never `uvicorn.exe`: the `.exe` still points at the old C:\projects folder.)

2. **Terminal 2 — web** (a second new terminal):
   ```powershell
   cd "C:\full project\projects - Copy\geo-cascadia-app\web"                 # the Phase 2 web folder
   npm run dev                                                              # starts the web app on port 5173
   ```
   Wait for: `VITE ... ready in ... ms` and `Local: http://localhost:5173/`.

3. Open the site — use **localhost**, not 127.0.0.1 (the API and the Maps key only accept localhost:5173):
   ```powershell
   Start-Process "http://localhost:5173/"                                  # opens the Phase 2 app
   Invoke-RestMethod "http://127.0.0.1:8000/health"                        # expect ok = True and offline = False
   ```

4. Sign in with a demo account.
   - User names: `coimbatore.commissioner` (Head office), `north.zonal`, `south.zonal` (Zonal office), `north.field1`,
     `north.electrical1` (Field), `trichy.commissioner`, `tiruppur.commissioner`, `madurai.commissioner`, `platform.admin`,
     `salem.commissioner` (temporary password; asks for a new one). Full list with roles: `docs\MANUAL_CHECK_UPDATES_3.md`, section 0.
   - Passwords: `C:\full project\projects - Copy\geo-cascadia-app\data\org\demo_users.local.json` (open it in VS Code; never paste it anywhere).
   - Or press **Try the demo** on the landing page (read-only, no password).

5. **Optional — the analysis worker (Colab).** Only needed if you want to **analyse a new street** (Analyse → click a
   street → Start). Browsing, review, sign-in, work orders and the field app all work without it.
   - **Terminal 3 — tunnel**:
     ```powershell
     cloudflared tunnel --url http://127.0.0.1:8000                         # exposes the local API to Colab
     ```
     Copy the `https://....trycloudflare.com` address it prints (new each start).
   - Colab: Runtime → T4 GPU → run setup cells **S0, S1a, S1ba, S1bb** (`worker\colab_setup_cells.md`), then a new cell
     with all of `worker\colab_worker.py`. Answer: Enter (setup cells), fresh **Builder-role** AWS keys, Google server
     key (Enter keeps S1ba's), the tunnel URL, the worker token (`WORKER_TOKEN` in `backend\.env`).
   - It prints `Worker ready on GPU ... Waiting for a street...`; the app's top bar shows the worker online.
   Details: `projects - Copy\geo-cascadia-app\worker\README.md`.

---

## 4. "Already running" / "port in use" fix

Why it happens: closing VS Code does not always end the API (python) or web (node) process — VS Code can keep
terminal sessions alive after a window reload/close, and child processes can be orphaned. They keep holding ports
8000 / 5173, so the next start fails with `[Errno 10048] ... only one usage of each socket address` (API) or
`Port 5173 is already in use` (web, strictPort). There are no lock files in this project. On AWS, "already running"
just means the server is still on (fix: `stop.ps1`, section 2.4).

Ports:

| Port | What | Phase 1 local | Phase 2 local |
|---|---|---|---|
| 8000 | API (uvicorn, python.exe) | yes | yes — **clash** |
| 5173 | web (Vite, node.exe) — dev, preview and https modes all use 5173 | yes | yes — **clash** |
| none local | cloudflared tunnel (only outbound; process `cloudflared`) | optional | optional |
| 80 / 22 | the AWS server (site / SSH) — on the server, not the laptop | — | — |

So: run Phase 1 local **or** Phase 2 local, never both. Phase 1 on AWS never clashes with Phase 2 local.

1. See what is using the ports:
   ```powershell
   Get-NetTCPConnection -State Listen -LocalPort 8000,5173 -ErrorAction SilentlyContinue | Select-Object LocalPort, OwningProcess, @{n='Process';e={(Get-Process -Id $_.OwningProcess).ProcessName}}   # empty = ports free
   ```
   Also check for a left-over tunnel:
   ```powershell
   Get-Process cloudflared -ErrorAction SilentlyContinue                    # empty = no tunnel running
   ```

2. Kill only those processes (only python / node on these ports; anything else is reported and left alone):
   ```powershell
   Get-NetTCPConnection -State Listen -LocalPort 8000,5173 -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique | ForEach-Object { $p = Get-Process -Id $_ -ErrorAction SilentlyContinue; if ($p -and $p.ProcessName -in 'python','node') { Stop-Process -Id $p.Id -Force; "Stopped $($p.ProcessName) PID $($p.Id)" } elseif ($p) { "Left alone: $($p.ProcessName) PID $($p.Id)" } }   # prints one line per process
   Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force   # stops a left-over tunnel (no output)
   ```
   Then run step 1 again: it must print nothing.

3. Check the EC2 state (needs fresh keys in `aws_ec2.env`):
   ```powershell
   & "C:\full project\projects\geo-cascadia-app\tools\deploy\status.ps1"     # state stopped = good; state running = run stop.ps1
   ```

4. Restart: section 3 (Phase 2) or section 2 (Phase 1).

---

## 5. Shutting down correctly (every time)

1. Local: in each terminal (API, web, tunnel) press **Ctrl+C** and wait for the prompt to come back.
   (Answer `Y` if PowerShell asks "Terminate batch job".)
2. Check the ports are free and kill left-overs: section 4, steps 1–2. Step 1 must print nothing.
3. AWS (if you used it today):
   ```powershell
   & "C:\full project\projects\geo-cascadia-app\tools\deploy\stop.ps1"       # stops the GPU server
   & "C:\full project\projects\geo-cascadia-app\tools\deploy\status.ps1"     # must say: state stopped / Not running
   ```
   If the keys expired meanwhile, paste fresh EC2-role keys (section 1) and run `stop.ps1` anyway. The 90-minute
   auto-stop also stops it, but do not rely on it.
4. Colab: Runtime → Disconnect and delete runtime.
5. Only then close VS Code.

---

## 6. Common errors and the exact fix

| You see | Cause | Fix |
|---|---|---|
| `The AWS keys in C:\full project\projects\aws_ec2.env are expired` | session keys expired (a few hours) | Section 1: paste fresh **EC2-role** keys into `aws_ec2.env`, run the command again |
| `refresh_keys.ps1` fails on the Nova check | Builder keys expired / wrong role | paste fresh **Builder-role** keys into `aws_builder.env` |
| `[Errno 10048] error while attempting to bind on address ('127.0.0.1', 8000)` | old API still running | Section 4, steps 1–2 |
| `Port 5173 is already in use` | old web server still running | Section 4, steps 1–2 |
| API log: `database unavailable - OperationalError ... serving the offline JSON copy`; `/health` shows `offline: True`; sign-in fails (HTTP 503) | the Supabase project is **paused** (free plan pauses after ~7 days idle; its hostname then stops existing) | supabase.com → Dashboard → project `vasrdiqjlhksciwavbjw` (test; for Phase 1: `hfqsdxpjedetkveankrf`) → **Restore project**, wait until it says healthy (a few minutes), then restart the API (Ctrl+C, start again) |
| `start.ps1`: `API ok | database OFFLINE` | live Supabase project paused | same, project `hfqsdxpjedetkveankrf`; then `status.ps1` again (the API retries every 30 s) |
| `stop.ps1` prints a long Python traceback ending in `EndpointConnectionError` / `getaddrinfo failed` / `aws_ops stop failed (exit 1)` | a short internet/DNS drop on your PC while it waited (the stop request itself usually already went through) | run `stop.ps1` again (safe any time); it shows `stopping -> ... stopped`. Then `status.ps1` must say `state stopped` |
| `start.ps1` has the same traceback | same network drop | check your internet, run `start.ps1` again (safe if already running) |
| `start.ps1`: `The server does not answer SSH after 5 minutes` | your home IP changed and the SSH rule did not update, or boot is slow | run `start.ps1` once more; if it fails again run `stop.ps1` |
| `Could not update the SSH rule` (yellow) | the EC2 keys cannot change the security group | harmless if SSH then works; otherwise fresh EC2 keys |
| ssh: `Permissions for '...pem' are too open` | the key file's rights changed | `icacls "C:\full project\projects\geo-cascadia-keys\geo-cascadia-team22.pem" /inheritance:r /grant:r "$($env:USERNAME):(R)"` |
| `uvicorn : The term 'uvicorn' is not recognized` / `Fatal error in launcher` | the venv `.exe` launchers still point at the old `C:\projects` | always use `backend\.venv\Scripts\python -m uvicorn ...` (section 3.1); for pip: `backend\.venv\Scripts\python -m pip ...` |
| Site loads but map is grey / "For development purposes only" / API calls blocked (CORS) | opened `127.0.0.1:5173` or another port | open exactly `http://localhost:5173` |
| `analysis worker not connected` (Phase 2) | no Colab worker | normal; only needed to analyse new streets (section 3.5) |
| Scripts in `projects - Copy\geo-cascadia-app\tools\deploy` fail with `C:\projects\...` not found | left unfixed on purpose: Phase 2 is localhost-only, and those scripts control the **same** EC2 server | use the Phase 1 scripts (`C:\full project\projects\...\tools\deploy`) for AWS |

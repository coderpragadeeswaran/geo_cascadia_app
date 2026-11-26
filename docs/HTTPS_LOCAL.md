# Use and install the app on a real phone over HTTPS (laptop + phone on one network)

The phone's **location** (the on-site check) and **"Install app"** need a secure (https) address that the phone
**trusts**. These steps serve the app from the laptop over HTTPS with a certificate the phone trusts (mkcert), so there
is no "Your connection is not private" warning, and the app installs like a real app. Nothing here touches the live
server (that is [HTTPS_LIVE_NOTES.md](HTTPS_LIVE_NOTES.md)).

What the commands do (web/vite.config.ts, web/scripts/make-cert.mjs):
- `npm run cert` (D76) — mkcert makes a small **local certificate authority** once (`web/certs/ca/`; its private key
  never leaves the laptop) and a certificate for `localhost` and **every current address of the laptop**
  (`web/certs/dev-cert.pem`, `dev-key.pem`). It does **not** change the laptop's own trust store. The phone installs the
  authority's public certificate **once** (`web/certs/geo-cascadia-dev-CA.crt`); every certificate made later is
  trusted. `web/certs/` is git-ignored (private keys) — never commit, send or share anything in it except the `.crt`.
- `npm run dev:https` — the app (development, quick to change) on `https://<laptop address>:5173`, the API through the
  same address at `/api` (proxy to `127.0.0.1:8000`). It uses `web/certs/dev-cert.pem` when present (else a self-signed
  certificate the phone warns about).
- `npm run preview:https` — the **production build** (with the service worker the installed app uses) on the same
  address and port. Use this one to install the app.

## 0. Once on the laptop

```powershell
cd "C:\projects - Copy\geo-cascadia-app\web"
npm run cert
```

It prints the addresses it covered, for example:

```
Certificate made for: localhost, 127.0.0.1, 10.145.53.146
  Wi-Fi: https://10.145.53.146:5173/
Phone, once: install web/certs/geo-cascadia-dev-CA.crt as a CA certificate (docs/HTTPS_LOCAL.md).
```

mkcert itself is `web/certs/bin/mkcert.exe` (v1.4.4, from github.com/FiloSottile/mkcert, SHA-256 `d2660b50…31398`); if
it is missing, download it there again or install it (`winget install FiloSottile.mkcert`) — the script uses either.

## 1. Once on the phone: trust the laptop's certificate authority

Copy **`web\certs\geo-cascadia-dev-CA.crt`** to the phone (USB, Google Drive, e-mail to yourself). Only this file: never
anything else from `web\certs`.

**Android** (Chrome):
1. Settings → **Security** (or "Security & privacy") → **More security settings** → **Encryption & credentials** →
   **Install a certificate** → **CA certificate** → "Install anyway" → choose `geo-cascadia-dev-CA.crt`.
   (Some phones: Settings → Security → Install from storage. The phone may ask you to set a screen lock first.)
2. Check: Settings → … → **Trusted credentials** → **User** tab: "mkcert development CA" is listed.
3. Chrome on Android trusts user-installed authorities for websites, so the page opens with a normal lock.

**iPhone** (Safari; what differs):
1. Send the `.crt` by AirDrop or e-mail and open it → "Profile Downloaded".
2. Settings → General → **VPN & Device Management** → the profile → **Install**.
3. Settings → General → About → **Certificate Trust Settings** → turn on **full trust** for "mkcert development CA"
   (without this step Safari still warns).
4. Installing: Safari → Share → **Add to Home Screen** (iPhone has no "Install app" prompt; Chrome on iPhone can't
   install web apps). Long-press shortcuts ("My jobs", "Confirm ward") are not shown on iPhone. The service worker,
   the offline message and the update prompt work the same.

Remove the authority from the phone when the project ends (Android: Trusted credentials → User → remove; iPhone:
VPN & Device Management → remove the profile).

## 2. Start the API (terminal 1)

```powershell
cd "C:\projects - Copy\geo-cascadia-app"
backend\.venv\Scripts\python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

The API stays on 127.0.0.1 (not reachable from the network): the phone reaches it only through the web server's `/api`.

## 3. Start the app over HTTPS (terminal 2)

Stop a running `npm run dev` first (Ctrl+C): all of them use port 5173.

```powershell
cd "C:\projects - Copy\geo-cascadia-app\web"
npm run preview:https        # to install the app (production build + service worker)
# or: npm run dev:https      # while changing code (no service worker, no install prompt)
```

It prints the **Network** address (e.g. `https://10.145.53.146:5173/`). If Windows asks whether Node.js may use the
network, allow **Private networks** only. (An API on another port: `$env:API_PORT = "8001"` first.)

## 4. Let the Google key accept the address (once per address)

Street View photos load with the browser key, which accepts only listed addresses. Cloud Console → APIs & Services →
Credentials → the browser key → Website restrictions → add the Network address, e.g. `https://10.145.53.146:5173/*`.
Without it the app works but each photo box says "No Street View image for this view".

## 5. Open and install it on the phone

1. Same network as the laptop (a guest network that isolates devices won't work).
2. Chrome → the Network address. **No warning** (if Chrome still says "not private", step 1 is not done, or the address
   changed: see 6).
3. Sign in. Field staff land on **My jobs**, Head office and zonal offices on the **map**.
4. Chrome ⋮ → **Install app** (a real install: the app appears in the app drawer as **GEO-CASCADIA** with the orange
   hexagon, opens without the browser bar, with a dark splash screen). Not "Add to home screen" (a bookmark): if only
   that is offered, the address is not trusted or not https.
5. Long-press the app icon: **My jobs** (Field) and **Confirm ward** (zonal office).
6. Opening the installed app: signed out → the sign-in panel; Field → My jobs; Head office / zonal office → the map.

## 6. The laptop got a new address (another Wi-Fi, the venue)

One command, then restart step 3:

```powershell
cd "C:\projects - Copy\geo-cascadia-app\web"; npm run cert
```

The phone keeps trusting it (same authority), but the **installed app** is tied to its address: an app installed from
`https://10.145.53.146:5173` does not open `https://10.0.0.7:5173`. Open the new address in Chrome and install again (the
old icon can be removed). Add the new address to the Google key (step 4).

### At the venue: the phone's own hotspot

When the venue Wi-Fi isolates devices or is unreliable:
1. Phone: Settings → Hotspot → on. Laptop: join the phone's hotspot.
2. Laptop: `ipconfig` shows the new address (often `192.168.43.x` on Android, `172.20.10.x` on iPhone).
3. `npm run cert` (it picks the new address up; or name it: `npm run cert -- 192.168.43.20`), restart step 3.
4. Phone: open `https://<that address>:5173` (the phone reaches the laptop through its own hotspot). Add the address to
   the Google key (step 4) — before the event, if the hotspot address is known.
The phone's mobile data then serves both the app and Google's photos.

## 7. Check it

| Check | How | Expected |
|---|---|---|
| Trusted https | the phone's address bar | a normal lock; no "Not secure" |
| The API through the same address | `https://<address>:5173/api/version` | `{"version":"0.75.0","hash":"…","branch":"gislink",…}` |
| Real install | Chrome ⋮ | "**Install app**" (not only "Add to home screen") |
| Start screen | open the installed app signed out / as north.field1 / as north.zonal | sign-in / My jobs / the map |
| Shortcuts | long-press the icon | My jobs, Confirm ward |
| Offline | airplane mode → open the installed app | it opens; "No connection — your answers will send when you’re back online." |
| Location | answer a job standing near it | "Answered on site ✓" (within 50 m); far away: "Answered off site" |
| Camera | step "Add" → Take a photo | the camera opens |

Measured on the laptop (16 Oct 2026, D76): `npm run cert` covered `localhost, 127.0.0.1, 10.145.53.146`; with
`dev:https` on port 5175, `openssl s_client -CAfile web/certs/ca/rootCA.pem` → **Verify return code: 0 (ok)**, and a
client given only the authority read `/api/version` (HTTP 200) while one without it refused the certificate
(`UNABLE_TO_VERIFY_LEAF_SIGNATURE`) — what the phone sees before and after step 1. **Not tried on a real phone**
(none attached): steps 1 and 5 are for the owner (manual check N).

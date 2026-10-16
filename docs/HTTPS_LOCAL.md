# Use the app from a real phone over HTTPS (laptop, same Wi-Fi)

The phone's **location** (the on-site check) works only on a secure (https) address. The field app's camera button works
on http too, but the location does not, so on plain http every answer is saved as "Answered off site". These steps
serve the app from the laptop over HTTPS on the Wi-Fi address, with a local certificate. Nothing here touches the live
server (that is [HTTPS_LIVE_NOTES.md](HTTPS_LIVE_NOTES.md)).

What `npm run dev:https` does (web/vite.config.ts, D75):
- serves the app on `https://<laptop Wi-Fi address>:5173` with a self-signed certificate made by the Vite plugin
  `@vitejs/plugin-basic-ssl` (name `geo-cascadia-dev`, valid 30 days, re-made automatically);
- sends the API through the **same address** at `/api` (to the API on `127.0.0.1:8000`), so the phone never needs to
  reach port 8000 and the sign-in cookie stays on one origin.

## 1. Start the API (terminal 1)

```powershell
cd "C:\projects - Copy\geo-cascadia-app"
backend\.venv\Scripts\python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

The API stays on 127.0.0.1 (not reachable from the Wi-Fi): the phone reaches it only through the web server's `/api`.

## 2. Start the web app over HTTPS (terminal 2)

Stop a running `npm run dev` first (Ctrl+C): both use port 5173.

```powershell
cd "C:\projects - Copy\geo-cascadia-app\web"
npm run dev:https
```

It prints two addresses, for example:

```
➜  Local:   https://localhost:5173/
➜  Network: https://10.143.74.146:5173/      <- the one for the phone
```

If Windows asks whether Node.js may use the network, allow **Private networks** only.

(An API on another port: `$env:API_PORT = "8001"; npm run dev:https`.)

## 3. Let the Google key accept the new address (once)

Street View photos are loaded with the browser key, which only accepts listed addresses (referrers). Today it lists
`http://localhost:5173/*`. In Google Cloud Console → APIs & Services → Credentials → the browser key → Website
restrictions, add the **Network** address from step 2 (it changes when the laptop gets another Wi-Fi address):

```
https://10.143.74.146:5173/*
```

Without it the app works but each photo box says "No Street View image for this view".

## 4. Open it on the phone

1. Phone and laptop on the **same Wi-Fi** (a guest network that isolates devices won't work).
2. In Chrome on the phone, open the **Network** address, e.g. `https://10.143.74.146:5173`.
3. Chrome warns "Your connection is not private" (the certificate is made on the laptop, not by a public authority):
   **Advanced → Proceed to 10.143.74.146 (unsafe)**. This is expected for a laptop certificate.
4. Sign in as a Field user (e.g. `north.field1`). Open a job, answer: Chrome asks **"Allow location?" → Allow**.
5. Optional: Chrome menu ⋮ → **Add to home screen** / **Install app** ("My jobs" with the GEO-CASCADIA icon).

### If location is refused after "Proceed"

Some phones treat a page whose certificate they had to accept by hand as not secure enough for location. Then use a
certificate the phone trusts, made with **mkcert** (one-time set-up):

```powershell
winget install FiloSottile.mkcert
mkcert -install                                  # trusts mkcert's local authority on the laptop
cd "C:\projects - Copy\geo-cascadia-app\web"
mkcert -key-file dev-key.pem -cert-file dev-cert.pem 10.143.74.146 localhost   # your Network address
mkcert -CAROOT                                   # the folder with rootCA.pem
```

Copy `rootCA.pem` to the phone (e.g. by USB) and install it: Android Settings → Security → Encryption & credentials →
Install a certificate → CA certificate. Then start the app with those files instead of the plugin's certificate:

```powershell
$env:HTTPS_KEY = "dev-key.pem"; $env:HTTPS_CERT = "dev-cert.pem"; npm run dev:https
```

(`dev-key.pem` / `dev-cert.pem` are local secrets: `.gitignore` keeps `*.pem` out of git; never commit or share them.
Remove the CA from the phone when the project ends.)

## 5. Check it

| Check | How | Expected |
|---|---|---|
| The page is https | the phone's address bar | `https://…` (with "Not secure" / a crossed lock while the certificate is the laptop's own) |
| The API answers through the same address | open `https://<Network address>:5173/api/version` | `{"version":"0.75.0","hash":"…","branch":"fieldapp",…}` |
| Sign-in keeps its session | sign in, reload | still signed in |
| Location works | answer a job standing near it | "Answered on site ✓" (within 50 m); far away or "Block": "Answered off site" |
| Camera works | step "Add" → **Take a photo** | the phone's camera opens; the photo appears small and sharp |

Measured on the laptop (16 Oct 2026, `npm run dev:https` on port 5175 → API on 8001): the page, the manifest and
`/api/version` answered over TLS on the Wi-Fi address; a sign-in through it set the cookie `HttpOnly; Secure;
SameSite=lax` and the session worked. **Not tried on a real phone in this batch** (no phone attached): steps 4–5 are
for the owner (manual check M).

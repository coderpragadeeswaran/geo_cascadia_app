# HTTPS for the live server — notes (prepared, NOT done)

Status: **prepared only** (D75, 16 Oct 2026). Nothing was installed, deployed, opened or changed on the live server,
its security group, the live database or the Google keys. These notes feed `GO_LIVE.md` later.

Today the live app is `http://65.1.253.18/` (Elastic IP of instance `i-09e10c6bc76bb84dc`, Ubuntu 22.04, nginx on port
80 → the web build + the API under `/api`). Over plain http the phone's location is refused by the browser, so every
field answer would be "Answered off site", and the session cookie travels unencrypted.

## What is prepared

| File | What |
|---|---|
| `tools/deploy/server/Caddyfile.https` | Caddy site for **`65-1-253-18.sslip.io`**: automatic Let's Encrypt certificate (and renewal), HTTP → HTTPS redirect, HSTS (1 year, no subdomains), the same routes as `nginx-geo-cascadia.conf` (`/api/*` → `127.0.0.1:8000` with the prefix stripped, `/api/worker/*` closed except `/api/worker/status`, long cache for `/assets/`, `no-cache` + single-page fallback for the rest), 10 MB request limit, gzip. Checked on the laptop with Caddy 2.8.4: `caddy fmt` + `caddy adapt` parse it with no warning (HSTS header and both `/api` proxies to `127.0.0.1:8000` present); not run as a server |
| (no change needed) `geo-cascadia-api.service` | already runs uvicorn with `--root-path /api --proxy-headers --forwarded-allow-ips 127.0.0.1`: behind Caddy the API sees `https`, so the sign-in cookie gets **`Secure`** (plus `HttpOnly; SameSite=Lax`, as now) |

`65-1-253-18.sslip.io` is a free name that resolves to `65.1.253.18` (sslip.io's public DNS). Let's Encrypt issues a
certificate for it like for any name (HTTP-01 challenge on port 80). If issuance ever fails on sslip.io's rate limits,
`65.1.253.18.nip.io` works the same way, or a cheap own domain (an A record to the Elastic IP).

Why Caddy rather than nginx + certbot: one file, the certificate and its renewal are built in (no cron / certbot timer),
and the redirect and HTTPS defaults are automatic. The nginx + certbot alternative is at the end.

## GIS access keys in access logs (D76)

QGIS sends the personal GIS key in the address (`/api/ogc/…?key=gck_…`). The API hides it in its own log
(`?key=[hidden]`, `gis.install_log_redaction`); `Caddyfile.https` hides it in Caddy's access log too (the `key` query
value replaced, the `X-GIS-Key`, `Authorization` and `Cookie` headers dropped). **Today's nginx** writes the full request
line to `/var/log/nginx/access.log`: before the GIS link is used on the live server, either switch to Caddy, or give
nginx a log format without the query (`log_format gc '$remote_addr [$time_local] "$request_method $uri" $status';
access_log /var/log/nginx/access.log gc;`). Keys already written to a log: revoke them in the app.

## Steps when going live (not now)

1. **Security group** of the instance (EC2 → Security groups → the app's group → Inbound rules):
   - keep **80/tcp from 0.0.0.0/0** (it exists: "web"): Let's Encrypt's HTTP-01 check and the http → https redirect;
   - **add 443/tcp from 0.0.0.0/0** (and `::/0` if IPv6 is enabled on the instance), description "web https";
   - SSH (22) stays limited to the owner's address, as now.
2. **Google Maps browser key** (Cloud Console → Credentials → the browser key → Website restrictions): add
   ```
   https://65-1-253-18.sslip.io/*
   ```
   Keep `http://65.1.253.18/*` until the switch is checked, then remove it. (Without the new entry the map and every
   Street View photo fail on the https address with `RefererNotAllowedMapError` / a 403 image.) The server-side key
   needs no change.
3. **On the server** (SSH; Ubuntu 22.04):
   ```bash
   sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
   curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
   curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
   sudo apt update && sudo apt install -y caddy
   echo 'CADDY_ACME_EMAIL=<owner e-mail>' | sudo tee /etc/default/caddy
   sudo mkdir -p /var/log/caddy && sudo chown caddy:caddy /var/log/caddy
   sudo cp /opt/geo-cascadia/current/deploy/Caddyfile.https /etc/caddy/Caddyfile     # path inside the bundle
   sudo caddy validate --config /etc/caddy/Caddyfile
   sudo systemctl disable --now nginx            # frees port 80 (nginx stays installed for a rollback)
   sudo systemctl enable --now caddy
   sudo journalctl -u caddy -n 50 --no-pager     # "certificate obtained successfully"
   ```
   The `caddy` user must be able to read `/opt/geo-cascadia/current/web` (world-readable today).
   **Rollback:** `sudo systemctl disable --now caddy && sudo systemctl enable --now nginx`.
4. **Deploy scripts** (`tools/deploy/*.ps1`, `install_release.sh`): they install and reload nginx; update them to
   install the Caddyfile and reload Caddy instead (not done in D75), and print the https address.
5. **The auto-stop timer** (`gc-autostop`) is unaffected; after a restart Caddy starts by itself and keeps its
   certificate (stored in `/var/lib/caddy`), renewing it ~30 days before expiry while the server runs. A server that is
   off for longer than the certificate's 90 days gets a new one at the next start (port 80 must be open).

## How to check it

| Check | Command / place | Expected |
|---|---|---|
| Redirect | `curl -sI http://65-1-253-18.sslip.io/` | `308 Permanent Redirect`, `Location: https://65-1-253-18.sslip.io/` |
| Certificate | `curl -sI https://65-1-253-18.sslip.io/` | `HTTP/2 200`; `strict-transport-security: max-age=31536000`; no `server:` header |
| Issuer and dates | `echo \| openssl s_client -connect 65-1-253-18.sslip.io:443 -servername 65-1-253-18.sslip.io 2>/dev/null \| openssl x509 -noout -issuer -dates` | issuer Let's Encrypt; valid ~90 days |
| API and version | `curl -s https://65-1-253-18.sslip.io/api/version` | `{"version":…,"hash":…,"branch":…}` = the deployed commit |
| Worker routes closed | `curl -sI https://65-1-253-18.sslip.io/api/worker/next` | `404` |
| Secure cookie | sign in on the site, DevTools → Application → Cookies → `gc_session` | **Secure ✓**, HttpOnly ✓, SameSite Lax |
| Map and photos | open the app, a building's evidence photo | map and photo load (the new referrer works) |
| Location on a phone | Field user → a job → answer | the browser asks for location; near the building: "Answered on site ✓" |
| Install | phone Chrome ⋮ → Install app | "My jobs" on the home screen |
| Grade | https://www.ssllabs.com/ssltest/ on the name | A or A+ |

## Alternative: nginx + certbot (if Caddy is not wanted)

Keep `nginx-geo-cascadia.conf`, set `server_name 65-1-253-18.sslip.io;`, then
`sudo apt install -y certbot python3-certbot-nginx && sudo certbot --nginx -d 65-1-253-18.sslip.io --redirect -m <e-mail> --agree-tos`
(certbot adds the 443 server block, the certificate and the redirect; its systemd timer renews). Add HSTS by hand in
the 443 block: `add_header Strict-Transport-Security "max-age=31536000" always;`, and `proxy_set_header
X-Forwarded-Proto $scheme;` is already there (the Secure cookie follows). Same security group and key steps.

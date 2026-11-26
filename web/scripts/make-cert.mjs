/** D76: `npm run cert` — a certificate the PHONE trusts for `npm run dev:https` (docs/HTTPS_LOCAL.md).
 *  mkcert makes a small local certificate authority once (web/certs/ca/, kept on this laptop; its private key never
 *  leaves it) and, every time this runs, a certificate for localhost and every current Wi-Fi / hotspot address of the
 *  laptop (web/certs/dev-cert.pem + dev-key.pem). The phone installs the authority's PUBLIC certificate once
 *  (web/certs/geo-cascadia-dev-CA.crt); after that every certificate made here is trusted. The laptop's own trust store is
 *  not changed (no `mkcert -install`). Run it again when the laptop gets a new address (another Wi-Fi, a phone hotspot).
 *  Extra addresses: npm run cert -- 192.168.43.20 */
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const web = join(dirname(fileURLToPath(import.meta.url)), '..')
const certs = join(web, 'certs')
const ca = join(certs, 'ca')
mkdirSync(ca, { recursive: true })
const local = join(certs, 'bin', process.platform === 'win32' ? 'mkcert.exe' : 'mkcert')
const mkcert = existsSync(local) ? local : 'mkcert'

const addrs = Object.entries(networkInterfaces()).flatMap(([name, list]) => (list ?? [])
  .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
  .map((a) => ({ name, address: a.address })))
const extra = process.argv.slice(2).filter((x) => /^\d+\.\d+\.\d+\.\d+$/.test(x))
const hosts = ['localhost', '127.0.0.1', ...new Set([...addrs.map((a) => a.address), ...extra])]
const env = { ...process.env, CAROOT: ca }
execFileSync(mkcert, ['-cert-file', join(certs, 'dev-cert.pem'), '-key-file', join(certs, 'dev-key.pem'), ...hosts],
  { env, stdio: ['ignore', 'ignore', 'pipe'] })
copyFileSync(join(ca, 'rootCA.pem'), join(certs, 'geo-cascadia-dev-CA.crt'))      // Android wants .crt

console.log('Certificate made for:', hosts.join(', '))
for (const a of addrs) console.log(`  ${a.name}: https://${a.address}:5173/`)
console.log('Phone, once: install web/certs/geo-cascadia-dev-CA.crt as a CA certificate (docs/HTTPS_LOCAL.md).')
console.log('Then: npm run dev:https   (it uses web/certs/dev-cert.pem automatically)')

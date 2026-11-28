import { defineConfig, loadEnv, type PluginOption } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import basicSsl from '@vitejs/plugin-basic-ssl'
import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** D75: the version stamp baked into the web build (About this build, the reports read the API's). The build FAILS when the
 *  git commit can't be read: never a silent "unknown". */
function buildInfo() {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const git = (args: string) => execSync(`git ${args}`, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const version = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version as string
  let hash = '', branch = '', dirty = false
  try {
    hash = git('rev-parse --short=7 HEAD')
    branch = git('branch --show-current') || '(detached)'
    dirty = !!git('status --porcelain --untracked-files=no')
  } catch (e) {
    throw new Error(`Version stamp: the git commit can't be read (${(e as Error).message.split('\n')[0]}). Build from a git working copy.`)
  }
  if (!hash || !version) throw new Error('Version stamp: the git commit or the package version is empty.')
  return { version, hash, branch, dirty, built_at: new Date().toISOString() }
}

/** D76: /sw.js for production builds: the cache policy (src/sw/policy.js) + the worker (src/sw/sw-main.js) + this build's id
 *  and file list (a new build = a new worker = "New version — tap to update"). Not served in development. */
function serviceWorker(build: { hash: string; built_at: string }): PluginOption {
  return {
    name: 'gc-service-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => /\.(js|css|woff2?|ttf|svg|png)$/.test(f)).map((f) => `/${f}`)
      const read = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/^export /gm, '')
      const source = [
        `/* GEO-CASCADIA service worker · build ${build.hash} · ${build.built_at} */`,
        `const BUILD = ${JSON.stringify(`${build.hash}-${build.built_at}`)};`,
        `const PRECACHE = ${JSON.stringify(files)};`,
        read('./src/sw/policy.js'),
        read('./src/sw/sw-main.js'),
      ].join('\n')
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // D75: `npm run dev:https` serves the app over HTTPS on the Wi-Fi address with a local self-signed certificate (the
  // phone's camera and location need https), and the API through the same origin at /api (docs/HTTPS_LOCAL.md)
  const https = mode === 'https' || env.HTTPS === '1'
  const apiPort = env.API_PORT || '8000'
  if (https && !process.env.VITE_API_URL) process.env.VITE_API_URL = '/api'   // the API through this same origin
  // a certificate the phone trusts (mkcert, docs/HTTPS_LOCAL.md) instead of the plugin's self-signed one
  // D76: `npm run cert` writes certs/dev-cert.pem + dev-key.pem (mkcert): used automatically when present
  const certFile = env.HTTPS_CERT || (existsSync('certs/dev-cert.pem') ? 'certs/dev-cert.pem' : '')
  const keyFile = env.HTTPS_KEY || (existsSync('certs/dev-key.pem') ? 'certs/dev-key.pem' : '')
  const own = https && certFile && keyFile ? { key: readFileSync(keyFile), cert: readFileSync(certFile) } : null
  const build = buildInfo()
  return {
    plugins: [react(), tailwindcss(), serviceWorker(build), ...(https && !own ? [basicSsl({ name: 'geo-cascadia-dev' }) as PluginOption] : [])],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    define: { __BUILD__: JSON.stringify(build) },
    server: {
      port: 5173, strictPort: true,
      ...(https ? {
        ...(own ? { https: own } : {}),
        host: true,                                          // listen on the Wi-Fi address too
        // D93: X-Forwarded-Prefix tells the API its public path, so the OGC links it writes keep /api (QGIS follows them)
        proxy: { '/api': { target: `http://127.0.0.1:${apiPort}`, rewrite: (p: string) => p.replace(/^\/api/, ''), xfwd: true,
          headers: { 'X-Forwarded-Prefix': '/api' } } },
      } : {}),
    },
    // D76: `npm run preview:https` = the production build (with the service worker, for "Install app") on the same
    // address and port as dev:https, through the same /api proxy (preview inherits server.proxy / https / host)
    ...(https ? { preview: { port: 5173, strictPort: true } } : {}),
    build: {
      chunkSizeWarningLimit: 1100, // deck.gl + luma.gl is one ~800 kB WebGL engine; split from app code for caching
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: 'deck', test: /node_modules[\/](@deck\.gl|@luma\.gl|@loaders\.gl|@math\.gl|@probe\.gl|earcut|d3-hexbin)/ },
              { name: 'react', test: /node_modules[\/](react|react-dom|scheduler)[\/]/ },
              { name: 'ui', test: /node_modules[\/](@radix-ui|framer-motion|motion-dom|motion-utils|@tanstack|lucide-react|@vis\.gl)/ },
            ],
          },
        },
      },
    },
  }
})

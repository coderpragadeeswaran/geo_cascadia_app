import './design/fonts'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { AppBanners } from './components/AppBanners'
import { markInstalledLaunch, registerServiceWorker } from './lib/pwa'
import { applyMode } from './design/mode'
import './index.css'
import { storedMode } from './store/ui'

// Night Survey tokens on <html> before the first paint (Night by default, docs/DESIGN.md)
applyMode(storedMode())
document.body.classList.add('ns')
markInstalledLaunch()                                 // D76: opened from the installed app's icon (/?app=1)
registerServiceWorker()                               // D76: the installed app's shell (production builds)
// D78: a page opened before a rebuild asks for code files that no longer exist (e.g. the app's chunks after "Explore
// the pilot"): load the current build once instead of a blank page (the session cookie is kept, so the demo opens)
window.addEventListener('vite:preloadError', (e) => {
  try { if (sessionStorage.getItem('gc.reloaded') === '1') return; sessionStorage.setItem('gc.reloaded', '1') } catch { return }
  e.preventDefault()
  location.reload()
})
setTimeout(() => { try { sessionStorage.removeItem('gc.reloaded') } catch { /* private mode */ } }, 15_000)   // one reload per failure, never a loop

// D79 (temporary, this laptop only): the landing story's pool review page (the API refuses any other address)
const StoryReview = lazy(() => import('./pages/StoryReview'))
const reviewing = location.pathname === '/story-review'

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      {reviewing ? <Suspense fallback={null}><StoryReview /></Suspense> : <><AppBanners /><App /></>}
    </QueryClientProvider>
  </StrictMode>,
)

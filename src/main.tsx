import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { FONT_FAMILY } from './constants'
import { calibrateFont } from './textMetrics'
import './index.css'

// iPadOS: stop pinch-zooming the page itself; the canvas handles its own zoom.
document.addEventListener('gesturestart', (e) => e.preventDefault())
document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false })

async function boot() {
  // Text is measured with canvas, so wait for Geist before the first render.
  try {
    await Promise.race([document.fonts.load(`16px ${FONT_FAMILY}`), new Promise((r) => setTimeout(r, 2500))])
  } catch {
    /* fall back to whatever is available */
  }
  calibrateFont()
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

/** Nobody has used Canvas in this browser yet, and they didn't open a link to a board. */
function brandNew() {
  if (location.hash || location.search) return false
  try {
    return !['canvas-keys-v1', 'canvas-welcomed', 'canvas-intro-seen'].some((k) => localStorage.getItem(k))
  } catch {
    return false
  }
}

// A board link opened where /b/<id> isn't handled by the server: turn it into the app's #id(.key)
const boardPath = /\/b\/([a-z0-9]{4,32})\/?$/.exec(location.pathname)
if (boardPath) {
  const key = location.hash.length > 1 ? `.${location.hash.slice(1)}` : ''
  history.replaceState(null, '', `${location.pathname.slice(0, boardPath.index + 1)}#${boardPath[1]}${key}`)
}

// Works offline: keep a copy of the app so it opens without internet (public/sw.js). Only on the
// real site, after the board is up, so it never slows the first visit or gets in the way of development.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    setTimeout(() => navigator.serviceWorker.register('sw.js').catch(() => {}), 3000)
  })
}

// The optional front page: with VITE_FRONT_PAGE=on, brand-new visitors see /intro/ first
if (import.meta.env.VITE_FRONT_PAGE === 'on' && brandNew()) location.replace('intro/')
else void boot()

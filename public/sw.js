/*
 * Canvas works offline: this keeps a copy of the app itself (its page, code, styles and fonts),
 * so it opens without internet, for example from the Home Screen on a plane. Boards are already
 * kept on the device (IndexedDB), and saving to the cloud catches up once you're back online.
 *
 * - Pages: always from the internet first, so you get the newest Canvas; the saved copy only
 *   when there's no connection.
 * - The app's files (/assets/): their names change with every release, so a saved copy is never
 *   out of date. After each visit, the files the current release needs are saved in the
 *   background and those of older releases are cleared out.
 * - Boards, images, sharing and sync (/api/), and anything from other sites: never touched here.
 *
 * To switch it off, replace this file with one that only unregisters itself:
 *   self.addEventListener('install', () => self.skipWaiting())
 *   self.addEventListener('activate', () => self.registration.unregister())
 */

const CACHE = 'canvas-app'
const SHELL = new URL('./', self.registration.scope).href
// saved files are matched by their address alone (servers may vary them by request details)
const ANY = { ignoreSearch: false, ignoreVary: true }
const ICONS = ['manifest.webmanifest', 'favicon.svg', 'apple-touch-icon.png', 'icon-192.png', 'icon-512.png']

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    fetch(SHELL, { cache: 'no-cache' })
      .then((res) => (res.ok ? saveShell(res) : undefined))
      .catch(() => {}),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // caches from any earlier way of doing this
      for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name)
      await self.clients.claim()
    })(),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  // boards, images, sync, sharing, analytics: always straight to the server
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/b/') || url.pathname.startsWith('/_vercel/')) return
  if (url.pathname.endsWith('/sw.js')) return

  if (req.mode === 'navigate') {
    event.respondWith(page(event, req, url))
  } else if (url.pathname.includes('/assets/')) {
    event.respondWith(appFile(req))
  } else {
    event.respondWith(fresh(event, req))
  }
})

/** A page: the newest from the internet, or the saved copy when offline. */
async function page(event, req, url) {
  const isShell = url.origin + url.pathname === SHELL || (url.pathname.endsWith('/index.html') && url.href.startsWith(SHELL))
  try {
    const res = await fetch(req)
    if (res.ok && isShell) event.waitUntil(saveShell(res.clone()))
    else if (res.ok) event.waitUntil(caches.open(CACHE).then((c) => c.put(url.origin + url.pathname, res.clone())))
    return res
  } catch (err) {
    const cache = await caches.open(CACHE)
    const saved = (await cache.match(url.origin + url.pathname, ANY)) || (isShell ? await cache.match(SHELL, ANY) : undefined)
    if (saved) return saved
    throw err
  }
}

/** One of the app's files: names change with every release, so a saved copy is always right. */
async function appFile(req) {
  const cache = await caches.open(CACHE)
  const saved = await cache.match(req.url, ANY)
  if (saved) return saved
  const res = await fetch(req)
  if (res.ok) await cache.put(req.url, res.clone())
  return res
}

/** Icons, fonts and the like: from the internet when possible (and saved), else the saved copy. */
async function fresh(event, req) {
  const cache = await caches.open(CACHE)
  try {
    const res = await fetch(req)
    if (res.ok) event.waitUntil(cache.put(req.url, res.clone()))
    return res
  } catch (err) {
    const saved = await cache.match(req.url, ANY)
    if (saved) return saved
    throw err
  }
}

/**
 * Save the app's page and every file it needs (following the code and styles to the files they
 * load later, such as the PDF export), then clear out files from older releases.
 */
async function saveShell(res) {
  const cache = await caches.open(CACHE)
  const html = await res.clone().text()
  await cache.put(SHELL, res)
  const needed = new Set()
  const queue = []
  const want = (href) => {
    if (needed.has(href)) return
    needed.add(href)
    queue.push(href)
  }
  for (const m of html.matchAll(/(?:\.\/)?assets\/[\w.-]+\.(?:js|css|woff2|ttf)/g)) want(new URL(m[0], SHELL).href)
  for (const icon of ICONS) {
    try {
      const r = await fetch(new URL(icon, SHELL).href)
      if (r.ok) await cache.put(new URL(icon, SHELL).href, r)
    } catch {
      /* not essential */
    }
  }
  while (queue.length) {
    const href = queue.shift()
    let r = await cache.match(href, ANY)
    if (!r) {
      try {
        r = await fetch(href)
      } catch {
        continue
      }
      if (!r.ok) continue
      await cache.put(href, r.clone())
    }
    if (/\.(js|css)$/.test(href)) {
      const text = await r.text()
      for (const m of text.matchAll(/\.\/[\w.-]+\.(?:js|css|woff2|ttf)/g)) want(new URL(m[0], href).href)
    }
  }
  // files from older releases aren't needed any more
  if (needed.size) {
    for (const key of await cache.keys()) {
      if (key.url.includes('/assets/') && !needed.has(key.url)) await cache.delete(key)
    }
  }
}

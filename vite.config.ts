import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'

const staticFiles = [
  'favicon.svg', 'manifest.webmanifest', 'icons/aether-192.png',
  'icons/aether-512.png', 'fonts/barlow-condensed-800.woff2',
]

function offlineBundle(): Plugin {
  return {
    name: 'aether-offline-bundle',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const entries = [...new Set(['index.html', ...Object.keys(bundle), ...staticFiles])].sort()
      const checksum = createHash('sha256').update(entries.join('\n'))
      checksum.update(readFileSync('index.html'))
      for (const file of staticFiles) checksum.update(readFileSync(`public/${file}`))
      const version = checksum.digest('hex').slice(0, 16)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: `
const PREFIX = 'aether-bastion:' + self.registration.scope;
const CACHE = PREFIX + '${version}';
const INDEX = new URL('index.html', self.registration.scope).href;
const OFFLINE = ${JSON.stringify(entries)}.map(path => new URL(path, self.registration.scope).href);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(OFFLINE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith(PREFIX) && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(CACHE);
      return (await cache.match(INDEX)) || Response.error();
    }));
    return;
  }
  if (!OFFLINE.includes(request.url)) return;
  event.respondWith(caches.open(CACHE).then(async cache => (await cache.match(request)) || fetch(request)));
});
`,
      })
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [offlineBundle()],
  build: {
    rollupOptions: {
      output: { manualChunks: { three: ['three'] } },
    },
  },
})

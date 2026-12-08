import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'

// Public assets are copied verbatim by Vite. Include the same files in the offline release.
function publicAssets(directory = 'public', prefix = ''): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = prefix + entry.name
    return entry.isDirectory() ? publicAssets(join(directory, entry.name), path + '/') : [path]
  })
}

function offlineBundle(): Plugin {
  let appId = '/'
  return {
    name: 'aether-offline-bundle',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      // Chromium resolves the identity against the origin, unlike start_url and scope.
      appId = config.base === './' ? '/' : config.base
    },
    generateBundle(_options, bundle) {
      const manifest = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
      const manifestSource = JSON.stringify({ ...manifest, id: appId }, null, 2) + '\n'
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: manifestSource })
      const staticFiles = publicAssets()
      const entries = [...new Set(['index.html', ...Object.keys(bundle), ...staticFiles])].sort()
      const checksum = createHash('sha256').update(entries.join('\n')).update(manifestSource)
      for (const file of Object.values(bundle)) {
        checksum.update(file.type === 'chunk' ? file.code : file.source)
      }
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
    .filter(key => key.startsWith(PREFIX) && /^[a-f0-9]{16}$/.test(key.slice(PREFIX.length)) && key !== CACHE)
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

export default defineConfig(({ mode }) => ({
  base: mode === 'pages' || process.env.AETHER_DEPLOY_TARGET === 'pages' ? '/codex-aether-bastion/' : './',
  plugins: [offlineBundle()],
  build: {
    rollupOptions: {
      output: { manualChunks: { three: ['three'] } },
    },
  },
}))

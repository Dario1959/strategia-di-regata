// Conserva l'app sul telefono. La copia nuova si usa alla riapertura successiva.
const NOME = 'rotta-a3320bc234', BASE = ["./","manifest.webmanifest","icona-180.png","icona-192.png","icona-512.png","caratteri/barlow-latin-500-normal.woff2","caratteri/barlow-latin-600-normal.woff2","caratteri/barlow-latin-700-normal.woff2","caratteri/barlow-semi-condensed-latin-600-normal.woff2","caratteri/barlow-semi-condensed-latin-700-normal.woff2"];
self.addEventListener('install', e => e.waitUntil(caches.open(NOME).then(c => c.addAll(BASE.map(u => new Request(u, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('rotta-') && n !== NOME).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(NOME).then(async c => {
    const chiave = e.request.mode === 'navigate' ? './' : e.request, x = await c.match(chiave); if (x) return x;
    const r = await fetch(e.request); if (r.ok) c.put(chiave, r.clone()); return r;
  }));
});

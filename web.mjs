// Crea web/: la versione installabile sul telefono, da mettere su un sito.
import { buildSync } from 'esbuild'; import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, copyFileSync } from 'node:fs'; import { createHash } from 'node:crypto';
import { costruisci } from './crea.mjs';
rmSync('web', { recursive: true, force: true }); cpSync('sito', 'web', { recursive: true }); mkdirSync('web/caratteri');
const facce = [['barlow', 'Barlow', [500, 600, 700]], ['barlow-semi-condensed', 'Barlow Semi Condensed', [600, 700]]].flatMap(([d, n, pp]) => pp.map(p => {
  const f = `${d}-latin-${p}-normal.woff2`; copyFileSync(`node_modules/@fontsource/${d}/files/${f}`, 'web/caratteri/' + f);
  return `@font-face{font-family:"${n}";font-weight:${p};font-display:swap;src:url(caratteri/${f}) format("woff2")}`; })).join('\n');
const dati = readFileSync('sito/index.html', 'utf8').match(/<script type="application\/json"[\s\S]*?<\/script>\n(?=<script>)/)[0];
const testa = `<link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icona-192.png"><link rel="apple-touch-icon" href="icona-180.png">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Rotta"><meta name="theme-color" content="#0b4f86"><meta name="robots" content="noindex">
<style>${facce}
main{padding-top:max(18px,env(safe-area-inset-top));padding-left:max(16px,env(safe-area-inset-left));padding-right:max(16px,env(safe-area-inset-right));padding-bottom:max(40px,env(safe-area-inset-bottom))}</style></head>`;
const html = costruisci(true).replace(/<link rel="stylesheet" href="https:\/\/fonts[^>]*>\n/, '').replace('width=device-width,initial-scale=1', 'width=device-width,initial-scale=1,viewport-fit=cover')
  .replace('</head>', () => testa).replace('<!--DATI-->', () => dati);
writeFileSync('web/index.html', html);
writeFileSync('web/manifest.webmanifest', JSON.stringify({ name: 'Strategia di regata', short_name: 'Rotta', lang: 'it', start_url: './', scope: './', display: 'standalone', background_color: '#ffffff', theme_color: '#0b4f86',
  icons: [192, 512].flatMap(n => ['any', 'maskable'].map(purpose => ({ src: `icona-${n}.png`, sizes: `${n}x${n}`, type: 'image/png', purpose }))) }, null, 1));
for (const n of [180, 192, 512]) copyFileSync(`icone/icona-${n}.png`, `web/icona-${n}.png`);
const base = ['./', 'manifest.webmanifest', 'icona-180.png', 'icona-192.png', 'icona-512.png', ...facce.match(/caratteri\/[^)]+/g)];
const h = createHash('sha256').update(html).digest('hex').slice(0, 10);
writeFileSync('web/sw.js', `// Conserva l'app sul telefono. La copia nuova si usa alla riapertura successiva.
const NOME = 'rotta-${h}', BASE = ${JSON.stringify(base)};
self.addEventListener('install', e => e.waitUntil(caches.open(NOME).then(c => c.addAll(BASE.map(u => new Request(u, { cache: 'reload' }))))));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('rotta-') && n !== NOME).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(NOME).then(async c => {
    const chiave = e.request.mode === 'navigate' ? './' : e.request, x = await c.match(chiave); if (x) return x;
    const r = await fetch(e.request); if (r.ok) c.put(chiave, r.clone()); return r;
  }));
});
`);
writeFileSync('web/.nojekyll', ''); console.log('web/ pronta', h);

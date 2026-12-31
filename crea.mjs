import { buildSync } from 'esbuild'; import { readFileSync, writeFileSync } from 'node:fs';
const o = { bundle: true, write: false, format: 'iife', target: 'es2020', charset: 'utf8' };
const motore = buildSync({ ...o, entryPoints: ['motore.ts'], globalName: 'Motore' }).outputFiles[0].text;
const stile = readFileSync('node_modules/leaflet/dist/leaflet.css', 'utf8').replace(/background-image:\s*url\([^)]*\);?/g, '').replace(/behavior:[^;]*;/g, '');
export function costruisci(web) {
  const pagina = buildSync({ ...o, entryPoints: ['pagina.ts'], define: { TESTO_MOTORE: JSON.stringify(motore), WEB: String(web) } }).outputFiles[0].text;
  return readFileSync('pagina.html', 'utf8').replace('/*LEAFLET*/', () => stile).replace('/*MOTORE*/', () => motore).replace('/*PAGINA*/', () => pagina.replace(/<\/script/g, '<\\/script'));
}
writeFileSync('index.html', costruisci(false));
await import('./impacca.mjs');

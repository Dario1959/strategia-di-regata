// Mappa disegnata con i nostri dati: costa GSHHG, fondali EMODnet, nomi GeoNames.
import * as L from 'leaflet';
import { metri, type Griglia } from './ostacoli.ts';

type Anello = Float64Array; // lon, lat alternati
interface Cella { x: number; y: number; anelli: Anello[]; linee: Anello[]; path?: Path2D; costa?: Path2D; fondo?: Uint8Array | null; quadro?: { min: number; c: HTMLCanvasElement } }
type Luogo = [string, number, number, number, number];
const N = 960, LATO = 2;
let indice: { box: number[]; celle: Record<string, number> } | null = null, conFondali = new Set<string>(), senzaMare = new Set<string>(), luoghi: Luogo[] = [], generale: { path: Path2D } | null = null;
const celle = new Map<string, Promise<Cella | null>>(), pronte = new Map<string, Cella>();
// I dati dei mari italiani sono dentro la pagina; gli altri si caricano a parte
const dentro = (f: string) => { const e = document.getElementById(f); return e?.textContent ? JSON.parse(e.textContent) : null; };
const json = async (f: string) => {
  const d = dentro(f); if (d) return d; const r = await fetch(f); if (!r.ok) throw new Error(f + ' ' + r.status); return r.json(); };
// Mercatore normalizzato 0..1, come le mappe del web
const mx = (lon: number) => (lon + 180) / 360, my = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / 2 / Math.PI;
const latDi = (y: number) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180 / Math.PI;

const leggiAnelli = (d: number[][], x: number, y: number, u: number): Anello[] => d.map(r => { const o = new Float64Array(r.length); let a = 0, b = 0; for (let i = 0; i < r.length; i += 2) { o[i] = x + (a += r[i]) / u; o[i + 1] = y + (b += r[i + 1]) / u; } return o; });
// Linea di costa vera: salta i lati che stanno sul bordo della tessera
function linee(r: Anello, x: number, y: number): Anello[] {
  const o: Anello[] = [], n = r.length, bordo = (v: number, k: number) => Math.abs(v - k) < 1e-7; let c: number[] = [];
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n, ax = r[i], ay = r[i + 1], bx = r[j], by = r[j + 1];
    const sul = [x, x + LATO].some(k => bordo(ax, k) && bordo(bx, k)) || [y, y + LATO].some(k => bordo(ay, k) && bordo(by, k));
    if (sul) { if (c.length) o.push(new Float64Array(c)); c = []; continue; }
    if (!c.length) c.push(ax, ay);
    c.push(bx, by);
  }
  if (c.length) o.push(new Float64Array(c));
  return o;
}
function traccia(rr: Anello[], chiuso: boolean): Path2D {
  const p = new Path2D();
  for (const r of rr) { for (let i = 0; i < r.length; i += 2) { const x = mx(r[i]) * 1e4 - 5000, y = my(r[i + 1]) * 1e4 - 3700; i ? p.lineTo(x, y) : p.moveTo(x, y); } if (chiuso) p.closePath(); }
  return p;
}
async function scompatta(b64: string): Promise<Uint8Array> {
  const b = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const d = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  for (let r = 0; r < N; r++) { let v = 0; for (let i = r * N; i < (r + 1) * N; i++) d[i] = v = (v + d[i]) & 255; }
  return d;
}
// I fondali arrivano a blocchi di 4x4 gradi
const coste = new Map<string, number[][]>(), blocchi = new Map<string, Promise<Map<string, string>>>();
function blocco(x: number, y: number) {
  const k = `${-6 + 4 * Math.floor((x + 6) / 4)}_${30 + 4 * Math.floor((y - 30) / 4)}`; let p = blocchi.get(k);
  if (!p) { p = json(`fondali_${k}.json`).then(r => new Map<string, string>(r)); p.catch(() => blocchi.delete(k)); blocchi.set(k, p); }
  return p;
}
function cella(x: number, y: number): Promise<Cella | null> {
  const k = `${x}_${y}`, v = indice?.celle[k];
  if (v === undefined) return Promise.resolve(null);
  let p = celle.get(k);
  if (!p) {
    p = (async () => {
      const [d, f] = await Promise.all([v === 2 ? coste.get(k)! : null, conFondali.has(k) ? blocco(x, y).then(q => scompatta(q.get(k)!)).catch(() => null) : null]);
      const anelli = d ? leggiAnelli(d, x, y, 1e4) : v === 1 ? [new Float64Array([x, y, x + LATO, y, x + LATO, y + LATO, x, y + LATO])] : [];
      const c: Cella = { x, y, anelli, linee: d ? anelli.flatMap(r => linee(r, x, y)) : [], fondo: f };
      pronte.set(k, c); return c;
    })();
    p.then(c => { if (c && !c.fondo && conFondali.has(k)) celle.delete(k); }, () => celle.delete(k)); celle.set(k, p);
  }
  return p;
}
const chiavi = (o: number, s: number, e: number, n: number) => {
  const r: [number, number][] = [], b = indice!.box;
  for (let x = b[0] + LATO * Math.floor((o - b[0]) / LATO); x < e; x += LATO) for (let y = b[1] + LATO * Math.floor((s - b[1]) / LATO); y < n; y += LATO) r.push([x, y]);
  return r;
};

// Dati per il calcolo, dentro un rettangolo geografico, portati sul piano locale
export async function datiTerra(o: number, s: number, e: number, n: number, piano: (lat: number, lon: number) => [number, number]) {
  if (!indice) await avviate;
  const cc = await Promise.all(chiavi(o, s, e, n).map(([x, y]) => cella(x, y)));
  const conv = (r: Anello) => { const q = new Float64Array(r.length); for (let i = 0; i < r.length; i += 2) { const p = piano(r[i + 1], r[i]); q[i] = p[0]; q[i + 1] = p[1]; } return q; };
  const anelli: Anello[] = [], coste: Anello[] = [], fondali: Griglia[] = []; let fuori = false, senza = false;
  for (const c of cc) {
    if (!c) { fuori = true; continue; }
    for (const r of c.anelli) anelli.push(conv(r)); for (const r of c.linee) coste.push(conv(r));
    if (c.fondo) { const a = piano(c.y, c.x), b = piano(c.y + LATO, c.x + LATO); fondali.push({ x0: a[0], y0: a[1], dx: (b[0] - a[0]) / N, dy: (b[1] - a[1]) / N, nx: N, ny: N, dati: c.fondo }); }
    else if (indice!.celle[`${c.x}_${c.y}`] !== 1 && !senzaMare.has(`${c.x}_${c.y}`)) senza = true;
  }
  return { anelli, linee: coste, fondali, fuori, senza };
}

const COLORI = { chiaro: { mare: '#a9d6ea', terra: '#f3efe3', costa: '#8aa3ac', basso: [214, 96, 77], isolotto: [243, 239, 227], fondi: [[5, 214, 238, 243], [10, 200, 231, 241], [20, 187, 224, 238], [50, 178, 219, 236], [1e9, 169, 214, 234]] },
  scuro: { mare: '#12344a', terra: '#2b3438', costa: '#5d7480', basso: [150, 62, 56], isolotto: [43, 52, 56], fondi: [[5, 44, 92, 112], [10, 36, 80, 101], [20, 29, 70, 90], [50, 23, 61, 81], [1e9, 18, 52, 74]] } };
let fondaleMin = 5;
function quadro(c: Cella, C: typeof COLORI.chiaro): HTMLCanvasElement | null {
  if (!c.fondo) return null;
  const min = fondaleMin * (C === COLORI.scuro ? -1 : 1);
  if (c.quadro?.min === min) return c.quadro.c;
  const k = document.createElement('canvas'); k.width = k.height = N; const g = k.getContext('2d')!, im = g.createImageData(N, N), tab = new Uint8Array(256 * 3);
  for (let v = 0; v < 256; v++) { const m = v === 255 ? 1e8 : metri(v), q = v === 254 ? C.isolotto : v && m < fondaleMin ? C.basso : v ? C.fondi.find(f => m < f[0])!.slice(1) : C.fondi[0].slice(1); tab.set(q, v * 3); }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const v = c.fondo[j * N + i] * 3, o = ((N - 1 - j) * N + i) * 4; im.data[o] = tab[v]; im.data[o + 1] = tab[v + 1]; im.data[o + 2] = tab[v + 2]; im.data[o + 3] = 255; }
  g.putImageData(im, 0, 0); c.quadro = { min, c: k }; return k;
}
const scuro = () => { const t = document.documentElement.dataset.theme; return t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches; };

const Sfondo = L.GridLayer.extend({
  createTile(this: L.GridLayer, co: L.Coords, fine: L.DoneCallback) {
    const t = document.createElement('canvas'), R = Math.min(2, window.devicePixelRatio || 1); t.width = t.height = 256 * R;
    const g = t.getContext('2d')!, C = scuro() ? COLORI.scuro : COLORI.chiaro, z = 2 ** co.z, x0 = co.x / z, y0 = co.y / z, S = 256 * R * z;
    g.fillStyle = C.mare; g.fillRect(0, 0, t.width, t.height);
    const piano = () => g.setTransform(S / 1e4, 0, 0, S / 1e4, (0.5 - x0) * S, (0.37 - y0) * S);
    const terra = (p: Path2D) => { piano(); g.fillStyle = C.terra; g.fill(p, 'evenodd'); };
    const vai = async () => {
      await avviate;
      if (co.z < 8) { if (generale) terra(generale.path); return; }
      const o = x0 * 360 - 180, e = (x0 + 1 / z) * 360 - 180, n = latDi(y0), s = latDi(y0 + 1 / z);
      const cc = (await Promise.all(chiavi(o, s, e, n).map(([x, y]) => cella(x, y).catch(() => null)))).filter((c): c is Cella => !!c);
      for (const c of cc) {
        const q = quadro(c, C); if (!q) continue;
        // il quadro è a passo di latitudine: si disegna a strisce per seguire il Mercatore
        g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = false;
        const X = (mx(c.x) - x0) * S, W = LATO / 360 * S, strisce = 32, H = N / strisce;
        for (let i = 0; i < strisce; i++) { const la = c.y + LATO - LATO * i / strisce, a = (my(la) - y0) * S, b = (my(la - LATO / strisce) - y0) * S; if (b < 0 || a > t.height) continue; g.drawImage(q, 0, i * H, N, H, X, a, W, b - a + 0.6); }
      }
      for (const c of cc) if (c.anelli.length) terra(c.path ??= traccia(c.anelli, true));
      for (const c of cc) if (c.linee.length) { piano(); g.strokeStyle = C.costa; g.lineWidth = 1.1 * R * 1e4 / S; g.stroke(c.costa ??= traccia(c.linee, false)); }
    };
    vai().then(() => fine(undefined, t), er => fine(er, t));
    return t;
  }
}) as unknown as new (o: L.GridLayerOptions) => L.GridLayer;

export let mappa: L.Map;
let sfondo: L.GridLayer, scritte: L.LayerGroup;
export function impostaFondale(m: number) { if (Math.abs(m - fondaleMin) < 0.01) return; fondaleMin = m; sfondo?.redraw(); }

let occupati: [number, number][] = [];
// I nomi lasciano libero lo spazio attorno ai punti del percorso
export function liberaNomi(p: [number, number][]) { occupati = p; if (luoghi.length) nomi(); }
function nomi() {
  scritte.clearLayers(); const z = mappa.getZoom(), v = mappa.getBounds().pad(-0.02), presi: [number, number, number, number][] = occupati.map(o => { const p = mappa.latLngToContainerPoint(o); return [p.x - 32, p.y - 34, p.x + 32, p.y + 12]; }); let n = 0;
  const soglia = z >= 12 ? 0 : z === 11 ? 3000 : z === 10 ? 12000 : z === 9 ? 35000 : z === 8 ? 80000 : z === 7 ? 200000 : 500000;
  for (const [nome, lon, lat, pop, it] of luoghi) {
    const isola = pop < 0, grande = /^(Corsica|Sardegna|Sicilia|Creta|Cipro|Maiorca)$/.test(nome);
    if (isola ? z < (grande ? 6 : 9) || (grande && z > 9) : pop < soglia * (it ? 0.6 : 1.4)) continue;
    if (n > 45 || !v.contains([lat, lon])) continue;
    const p = mappa.latLngToContainerPoint([lat, lon]), l = nome.length * 3.6 + 8, q: [number, number, number, number] = [p.x - l, p.y - 11, p.x + l, p.y + 11];
    if (presi.some(r => q[0] < r[2] && q[2] > r[0] && q[1] < r[3] && q[3] > r[1])) continue;
    presi.push(q); n++;
    const s = document.createElement('span'); s.textContent = nome;
    L.marker([lat, lon], { interactive: false, keyboard: false, pane: 'nomi', icon: L.divIcon({ className: 'nome' + (isola ? ' isola' : ''), html: s, iconSize: [0, 0] }) }).addTo(scritte);
  }
}
let avviate: Promise<void>;
export function creaMappa(el: HTMLElement): L.Map {
  mappa = L.map(el, { minZoom: 5, maxZoom: 16, zoomControl: false, maxBounds: [[29, -8], [48, 39]], maxBoundsViscosity: 0.6, zoomSnap: 1 });
  L.control.zoom({ position: 'bottomright', zoomInTitle: 'Ingrandisci', zoomOutTitle: 'Riduci' }).addTo(mappa);
  L.control.scale({ imperial: false, metric: false, position: 'bottomleft' }).addTo(mappa);
  mappa.attributionControl.setPrefix('').addAttribution('Costa <a href="https://www.soest.hawaii.edu/pwessel/gshhg/">GSHHG</a>, fondali <a href="https://emodnet.ec.europa.eu/en/bathymetry">EMODnet</a>, nomi <a href="https://www.geonames.org/">GeoNames</a>');
  mappa.createPane('nomi').style.cssText = 'z-index:350;pointer-events:none';
  avviate = (async () => {
    const [i, g, l, ...t] = await json('costa.json');
    indice = i; conFondali = new Set(i.conFondali); senzaMare = new Set(i.senzaMare); for (const [k, r] of t) coste.set(k, r); luoghi = l; generale = { path: traccia(leggiAnelli(g, 0, 0, 1000), true) };
  })();
  sfondo = new Sfondo({ updateWhenZooming: false, keepBuffer: 2 }); sfondo.addTo(mappa);
  scritte = L.layerGroup().addTo(mappa);
  mappa.on('moveend', () => { if (luoghi.length) nomi(); });
  avviate.then(nomi, e => { const a = document.getElementById('avviso-mappa')!; a.hidden = false; a.textContent = 'La costa non si è caricata: ' + (e?.message || e); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => sfondo.redraw());
  new MutationObserver(() => sfondo.redraw()).observe(document.documentElement, { attributeFilter: ['data-theme'] });
  return mappa;
}
export const pronto = () => avviate;

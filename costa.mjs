// Prepara la costa del Mediterraneo: tessere da 1° con precisione di circa 15 m e una mappa generale leggera.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
const [,, sorgente, uscita] = process.argv, BOX = [-6, 30, 37, 46.5];
const g = JSON.parse(readFileSync(sorgente, 'utf8'));
const poligoni = Array.isArray(g) ? g.map(([livello, r]) => livello === 1 ? [r] : [null, r]) // GSHHG: 1 terra, 2 lago, 3 isola in un lago
  : (g.features ? g.features.map(f => f.geometry) : g.geometries ?? [g]).flatMap(x => x.type === 'Polygon' ? [x.coordinates] : x.coordinates);
// taglio di un anello con un semipiano (Sutherland-Hodgman): i lati doppi sul bordo si annullano nel riempimento pari-dispari
function taglia(r, asse, lim, segno) {
  const o = [], n = r.length; let a = r[n - 1], da = (a[asse] - lim) * segno;
  for (let i = 0; i < n; i++) {
    const b = r[i], db = (b[asse] - lim) * segno;
    if ((da >= 0) !== (db >= 0)) { const t = da / (da - db), p = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]; p[asse] = lim; o.push(p); }
    if (db >= 0) o.push(b);
    a = b; da = db;
  }
  return o.length > 2 ? o : null;
}
function semplifica(r, tol) { // Douglas-Peucker in gradi, longitudine corretta
  const c = Math.cos(r[0][1] * Math.PI / 180), n = r.length; if (n < 5) return r;
  const tieni = new Uint8Array(n), pila = [[0, n >> 1], [n >> 1, n - 1]]; tieni[0] = tieni[n - 1] = tieni[n >> 1] = 1;
  while (pila.length) {
    const [i, j] = pila.pop(); let m = tol * tol, k = -1; const dx = (r[j][0] - r[i][0]) * c, dy = r[j][1] - r[i][1], l = dx * dx + dy * dy || 1e-18;
    for (let q = i + 1; q < j; q++) { const x = (r[q][0] - r[i][0]) * c, y = r[q][1] - r[i][1], t = Math.max(0, Math.min(1, (x * dx + y * dy) / l)), e = (x - t * dx) ** 2 + (y - t * dy) ** 2; if (e > m) { m = e; k = q; } }
    if (k > 0) { tieni[k] = 1; pila.push([i, k], [k, j]); }
  }
  return r.filter((_, i) => tieni[i]);
}
let anelli = [];
function area(r) { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return Math.abs(s / 2) * 3600 * Math.cos(r[0][1] * Math.PI / 180); }
for (const p of poligoni) for (let r of p) {
  if (!r) continue;
  const buco = r !== p[0];
  let a = 999, b = 999, c = -999, d = -999; for (const q of r) { if (q[0] < a) a = q[0]; if (q[0] > c) c = q[0]; if (q[1] < b) b = q[1]; if (q[1] > d) d = q[1]; }
  if (c < BOX[0] || a > BOX[2] || d < BOX[1] || b > BOX[3]) continue;
  r = r.slice(0, -1);
  for (const [asse, lim, s] of [[0, BOX[0], 1], [0, BOX[2], -1], [1, BOX[1], 1], [1, BOX[3], -1]]) r = r && taglia(r, asse, lim, s);
  if (r && !(buco && area(r) < 0.6)) anelli.push(r); // via i laghetti dell'entroterra
}
const codifica = (r, x0, y0, u) => { let a = 0, b = 0; const o = []; for (const q of r) { const x = Math.round((q[0] - x0) * u), y = Math.round((q[1] - y0) * u); if (o.length && x === a && y === b) continue; o.push(x - a, y - b); a = x; b = y; } return o; };
rmSync(uscita, { recursive: true, force: true }); mkdirSync(uscita, { recursive: true });
const gen = anelli.filter(r => area(r) > 0.3).map(r => semplifica(r, 0.008)).filter(r => r.length > 3).map(r => codifica(r, 0, 0, 1000));
writeFileSync(uscita + '/generale.json', '[\n' + gen.map(r => JSON.stringify(r)).join(',\n') + '\n]');
const LATO2 = 4, superficie = d => { let a = 0, b = 0, s = 0; const P = []; for (let i = 0; i < d.length; i += 2) P.push([a += d[i], b += d[i + 1]]); for (let i = 0, j = P.length - 1; i < P.length; j = i++) s += P[j][0] * P[i][1] - P[i][0] * P[j][1]; return s / 2; };
const celle = {}; let tot = 0, nc = 0;
for (let x = BOX[0]; x < BOX[2]; x += 2) {
  const col = anelli.map(r => taglia(r, 0, x, 1)).map(r => r && taglia(r, 0, x + 2, -1)).filter(Boolean);
  for (let y = BOX[1]; y < BOX[3]; y += 2) {
    const c = col.map(r => taglia(r, 1, y, 1)).map(r => r && taglia(r, 1, y + 2, -1)).filter(Boolean).map(r => semplifica(r, 0.00012)).map(r => codifica(r, x, y, 10000)).filter(r => r.length > 5);
    const v = c.reduce((s, r) => s + r.length / 2, 0);
    if (!v) { celle[`${x}_${y}`] = 0; continue; }           // tutto mare
    const piena = LATO2 * Math.cos((y + 1) * Math.PI / 180) * 3600, coperta = Math.abs(superficie(c[0])) / 1e8 * 3600 * Math.cos((y + 1) * Math.PI / 180);
    if (c.length === 1 && v < 6 && coperta > piena * 0.999) { celle[`${x}_${y}`] = 1; continue; } // tutta terra
    const t = '[\n' + c.map(r => JSON.stringify(r)).join(',\n') + '\n]'; writeFileSync(`${uscita}/${x}_${y}.json`, t); celle[`${x}_${y}`] = 2; tot += t.length; nc++;
  }
}
writeFileSync(uscita + '/indice.json', JSON.stringify([{ box: BOX, lato: 2, celle }]));
console.log(poligoni.length, 'poligoni,', anelli.length, 'anelli nel riquadro,', nc, 'tessere', (tot / 1e6).toFixed(1), 'MB');

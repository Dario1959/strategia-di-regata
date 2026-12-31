// Dove si può navigare: costa, fondali e zone da evitare su una griglia di quadretti.
// Ogni quadretto conosce la distanza dal pericolo più vicino, così controllare un tratto è veloce.
import type { Punto } from './motore.ts';

export interface Griglia { x0: number; y0: number; dx: number; dy: number; nx: number; ny: number; dati: Uint8Array }
export interface Terra {
  box: [number, number, number, number];
  anelli: Float64Array[];           // terra, x e y alternati, riempimento pari-dispari
  linee: Float64Array[];            // linea di costa vera, senza i bordi delle tessere
  margine: number;                  // distanza minima dalla costa, miglia
  fondali?: Griglia[];              // riga 0 a sud; valori codificati, vedi metri()
  fondaleMin?: number;              // metri
  zone?: { p: Punto; r: number }[]; // cerchi da evitare, miglia
}
export interface Mare {
  valore: (p: Punto) => number;     // maggiore di zero: si può navigare
  libero: (a: Punto, b: Punto) => boolean;
  terra: (p: Punto) => boolean;
  dentro: (p: Punto) => boolean;
  distanze: (meta: Punto) => (p: Punto) => number;
  lato: number; vuoto: boolean;
}

// Profondità in un byte, arrotondata per difetto: 0 terra, 254 isolotto, 20 cm di passo fino a 20 m, poi 2 m fino a 326 m.
export const codice = (m: number) => m <= 0 ? 0 : m < 20 ? 1 + Math.floor(m * 5) : Math.min(253, 101 + Math.floor((m - 20) / 2));
export const metri = (c: number) => c === 0 || c === 254 ? 0 : c < 101 ? (c - 1) / 5 : 20 + (c - 101) * 2;

export function fondale(g: Griglia[] | undefined, p: Punto): number | null {
  for (const t of g || []) {
    const i = Math.floor((p[0] - t.x0) / t.dx), j = Math.floor((p[1] - t.y0) / t.dy);
    if (i >= 0 && j >= 0 && i < t.nx && j < t.ny) return metri(t.dati[j * t.nx + i]);
  }
  return null;
}

// Distanza (in quadretti) dal quadretto segnato più vicino: trasformata esatta di Felzenszwalb.
function distanza(m: Uint8Array, nx: number, ny: number): Float32Array {
  const INF = 1e12, d = new Float32Array(nx * ny), n = Math.max(nx, ny), f = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let i = 0; i < d.length; i++) d[i] = m[i] ? 0 : INF;
  const passata = (inizio: number, salto: number, q: number) => {
    let k = -1;
    for (let i = 0; i < q; i++) {
      f[i] = d[inizio + i * salto]; if (f[i] >= INF) continue;
      let s = -Infinity;
      while (k >= 0) { s = (f[i] + i * i - f[v[k]] - v[k] * v[k]) / (2 * (i - v[k])); if (s <= z[k]) k--; else break; }
      if (k < 0) s = -Infinity;
      v[++k] = i; z[k] = s; z[k + 1] = Infinity;
    }
    if (k < 0) return;
    for (let i = 0, j = 0; i < q; i++) { while (z[j + 1] < i) j++; d[inizio + i * salto] = (i - v[j]) ** 2 + f[v[j]]; }
  };
  for (let x = 0; x < nx; x++) passata(x, nx, ny);
  for (let y = 0; y < ny; y++) passata(y * nx, 1, nx);
  for (let i = 0; i < d.length; i++) d[i] = Math.sqrt(d[i]);
  return d;
}

// porto: raggio in miglia attorno ai punti dell'utente in cui si accettano passaggi stretti e fondali bassi.
export function creaMare(t: Terra, fissi: Punto[], porto = 0): Mare {
  const [X0, Y0, X1, Y1] = t.box, lato = Math.max(X1 - X0, Y1 - Y0), q = Math.max(0.03, lato / 1000);
  const nx = Math.ceil((X1 - X0) / q), ny = Math.ceil((Y1 - Y0) / q), T = new Uint8Array(nx * ny);
  // riempimento a righe
  const tagli: number[][] = Array.from({ length: ny }, () => []);
  for (const r of t.anelli) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    let ax = r[j], ay = r[j + 1], bx = r[i], by = r[i + 1];
    if (ay === by) continue;
    if (ay > by) { [ax, ay, bx, by] = [bx, by, ax, ay]; }
    const da = Math.max(0, Math.ceil((ay - Y0) / q - 0.5)), a = Math.min(ny - 1, Math.ceil((by - Y0) / q - 0.5) - 1);
    for (let y = da; y <= a; y++) tagli[y].push(ax + (Y0 + (y + 0.5) * q - ay) * (bx - ax) / (by - ay));
  }
  tagli.forEach((s, y) => {
    s.sort((a, b) => a - b);
    for (let i = 0; i + 1 < s.length; i += 2) {
      const a = Math.max(0, Math.ceil((s[i] - X0) / q - 0.5)), b = Math.min(nx, Math.ceil((s[i + 1] - X0) / q - 0.5));
      if (b > a) T.fill(1, y * nx + a, y * nx + b);
    }
  });
  // isolotti che la linea di costa non ha, presi dai fondali
  for (const g of t.fondali || []) for (let k = 0; k < g.dati.length; k++) if (g.dati[k] === 254) {
    const i = k % g.nx, j = (k - i) / g.nx, xa = g.x0 + i * g.dx, ya = g.y0 + j * g.dy;
    for (let y = Math.max(0, Math.floor((ya - Y0) / q)); y <= Math.min(ny - 1, Math.floor((ya + g.dy - Y0) / q)); y++)
      for (let x = Math.max(0, Math.floor((xa - X0) / q)); x <= Math.min(nx - 1, Math.floor((xa + g.dx - X0) / q)); x++) T[y * nx + x] = 1;
  }
  const piena = T.slice(); // terra vera, prima di aggiungere i quadretti toccati dalla costa
  for (const r of t.linee) for (let i = 2; i < r.length; i += 2) {
    const n = Math.max(1, Math.ceil(Math.hypot(r[i] - r[i - 2], r[i + 1] - r[i - 1]) / q * 2));
    for (let k = 0; k <= n; k++) {
      const x = Math.floor((r[i - 2] + (r[i] - r[i - 2]) * k / n - X0) / q), y = Math.floor((r[i - 1] + (r[i + 1] - r[i - 1]) * k / n - Y0) / q);
      if (x >= 0 && y >= 0 && x < nx && y < ny) T[y * nx + x] = 1;
    }
  }
  const dT = distanza(T, nx, ny), idx = (p: Punto) => {
    const x = Math.floor((p[0] - X0) / q), y = Math.floor((p[1] - Y0) / q);
    return x < 0 || y < 0 || x >= nx || y >= ny ? -1 : y * nx + x;
  };
  let haTerra = T.includes(1), dF: Float32Array | null = null;
  if (t.fondali && t.fondaleMin) {
    const F = new Uint8Array(nx * ny);
    // vicino a un punto messo dall'utente su fondale basso (per esempio un porto) i fondali non bloccano
    const esenti = fissi.filter((p, i) => { const m = fondale(t.fondali, p); return m !== null && (m > 0 || i === 0 || i === fissi.length - 1) && (porto || m < t.fondaleMin!) && !(idx(p) >= 0 && piena[idx(p)]); });
    for (const g of t.fondali) {
      // quadretti bassi della griglia dei fondali, riportati su questa
      for (let j = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++) {
        const c = g.dati[j * g.nx + i]; if (c === 255 || metri(c) >= t.fondaleMin) continue;
        const xa = g.x0 + i * g.dx, ya = g.y0 + j * g.dy;
        const a = Math.max(0, Math.floor((xa - X0) / q)), b = Math.min(nx - 1, Math.floor((xa + g.dx - X0) / q));
        const e = Math.max(0, Math.floor((ya - Y0) / q)), h = Math.min(ny - 1, Math.floor((ya + g.dy - Y0) / q));
        if (a > b || e > h || esenti.some(p => Math.hypot(xa - p[0], ya - p[1]) < Math.max(0.5, porto))) continue;
        for (let y = e; y <= h; y++) F.fill(1, y * nx + a, y * nx + b + 1);
      }
    }
    if (F.includes(1)) { dF = distanza(F, nx, ny); haTerra = true; }
  }
  // Il margine dalla costa si riduce solo vicino ai punti messi dall'utente sotto costa.
  const vicini = fissi.map(p => ({ p, d: idx(p) < 0 ? 0 : dT[idx(p)] * q })).filter(v => v.d > 0 && (porto || v.d < t.margine + q));
  const V = new Float32Array(nx * ny);
  for (let y = 0, i = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
    let m = t.margine; const px = X0 + (x + 0.5) * q, py = Y0 + (y + 0.5) * q;
    for (const v of vicini) { const l = Math.hypot(px - v.p[0], py - v.p[1]); m = Math.min(m, porto ? 0.4 * Math.max(0, l - porto) : 0.4 * v.d + 0.4 * l); }
    let f = T[i] ? -q : dT[i] * q - m;
    if (dF) f = Math.min(f, dF[i] ? dF[i] * q : -q);
    for (const z of t.zone || []) f = Math.min(f, Math.hypot(px - z.p[0], py - z.p[1]) - z.r);
    V[i] = f > 1e3 ? 1e3 : f;
  }
  const valore = (p: Punto) => { const i = idx(p); return i < 0 ? -1 : V[i]; };
  const libero = (a: Punto, b: Punto) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
    for (let s = 0; ;) {
      const x = Math.floor((a[0] + dx * s / (l || 1) - X0) / q), y = Math.floor((a[1] + dy * s / (l || 1) - Y0) / q);
      if (x < 0 || y < 0 || x >= nx || y >= ny) return false;
      const f = V[y * nx + x]; if (f <= 0) return false;
      if (s >= l) return true;
      s = Math.min(l, s + Math.max(q * 0.5, f / 1.45 - q));
    }
  };
  // Distanza via mare da una meta, su quadretti più grandi: serve a scartare le strade inutili.
  const distanze = (meta: Punto) => {
    const k = Math.max(1, Math.ceil(Math.max(nx, ny) / 220)), gx = Math.ceil(nx / k), gy = Math.ceil(ny / k), L = new Uint8Array(gx * gy), D = new Float32Array(gx * gy).fill(1e9);
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) if (V[y * nx + x] > 0) L[Math.floor(y / k) * gx + Math.floor(x / k)] = 1;
    const cella = (p: Punto) => Math.min(gy - 1, Math.max(0, Math.floor((p[1] - Y0) / q / k))) * gx + Math.min(gx - 1, Math.max(0, Math.floor((p[0] - X0) / q / k)));
    const s0 = cella(meta); D[s0] = 0;
    const mucchi: number[][] = [[s0]]; // code per distanza, larghe un quadretto
    for (let m = 0; m < mucchi.length; m++) for (let h = 0; mucchi[m] && h < mucchi[m].length; h++) {
      const c = mucchi[m][h], d = D[c]; if (Math.floor(d) !== m) continue;
      const x = c % gx, y = (c - x) / gx;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const u = x + dx, w = y + dy; if ((!dx && !dy) || u < 0 || w < 0 || u >= gx || w >= gy) continue;
        const e = w * gx + u, n = d + (dx && dy ? 1.41421 : 1);
        if (L[e] && n < D[e] - 1e-4) { D[e] = n; (mucchi[Math.floor(n)] ??= []).push(e); }
      }
    }
    return (p: Punto) => { const d = D[cella(p)]; return d >= 1e9 ? Infinity : Math.max(0, d - 1.5) * q * k / 1.0824; };
  };
  return { valore, libero, distanze, lato, terra: p => { const i = idx(p); return i >= 0 && !!piena[i]; }, dentro: p => idx(p) >= 0, vuoto: !haTerra && !(t.zone || []).length };
}

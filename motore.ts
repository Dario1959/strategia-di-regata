// Motore di calcolo della rotta. Distanze in miglia, velocità in nodi, tempi in ore, angoli in gradi.
// Piano locale: x verso est, y verso nord. Nessuna dipendenza: gira nel browser e in Node.
import { creaMare, fondale, type Mare, type Terra } from './ostacoli.ts';
export type { Terra, Griglia } from './ostacoli.ts';
export { codice, metri } from './ostacoli.ts';
export type Punto = [number, number];
export type Mure = 1 | -1;
export interface Polare { venti: number[]; angoli: number[]; v: number[][] }
export interface Onde { altezza: number; da: number }
export interface Corrente { nodi: number; verso: number }
export interface Boa { p: Punto; lato: 'sinistra' | 'dritta' }
export type Categoria = 'crociera' | 'crocieraRegata' | 'regata';
export interface Barca { polare?: Polare; categoria?: Categoria; spi?: boolean; k?: number; corrVirata?: number; corrStrambata?: number; resa?: number }
export interface Condizioni { vento: number; ventoDa: number; rotazione?: number; corrente?: Corrente; onde?: Onde }
export interface Dati { partenza: Punto; arrivo: Punto; boe?: Boa[]; barca?: Barca; condizioni: Condizioni; minBordo?: number; terra?: Terra }
export type Manovra = 'virata' | 'strambata' | null;
export interface Bordo {
da: Punto; a: Punto; inizio: number; ore: number; persi: number; miglia: number; fondo: number;
prua: number; pruaFine: number; mure: Mure; angolo: number; velocita: number; scarroccio: number;
manovra?: Manovra; boa?: number; arrivo?: boolean; corto?: boolean;
}
export interface Rotta { ore: number; miglia: number; bordi: Bordo[]; punti: Punto[]; avvisi: string[] }
export type Esito = Rotta | { errore: string };

interface Moto { angolo: number; mure: Mure; prua: number; v: number; scarroccio: number; gx: number; gy: number }
interface Ambiente { vento: number; ventoDa: number; corrente?: Corrente; onde?: Onde; tabelle?: Map<number, Moto[]> }
interface Barchetta extends Barca { polare: Polare; k: number; categoria: Categoria }
// Boa con verso del giro: +1 = resta a sinistra (antiorario), -1 = resta a dritta.
interface Perno { c: Punto; s: 1 | -1 }
interface Ricordo { libero: boolean; [1]?: Tratto | null; [-1]?: Tratto | null }
interface Cond { ricordi?: WeakMap<Punto, Map<Punto, Ricordo>>; mare?: Mare; perni?: Perno[]; minBordo?: number; costante: boolean; a: (t: number) => Ambiente }
interface Tratto { ore: number; primo: Moto; ultimo: Moto; dir: number; miglia: number }
interface Nodo { p: Punto; t: number; mure: Mure | 0; ang: number; tMan: number; su: Nodo | null; r?: number; ga?: number; gp?: number }
interface Sim { arrivo: number; bordi: Bordo[] }
// Passaggio obbligato: può scorrere verso l'esterno lungo una semiretta che parte dalla boa.
interface Slitta { o: Punto; u: Punto; min: number }
type Fermo = boolean | Slitta;
interface Fine extends Sim { punti: Punto[]; mure: Mure[]; fissi: Fermo[] }

const RAD = Math.PI / 180;
export const norm = (a: number) => ((a % 360) + 360) % 360;
export const diff = (a: number, b: number) => { const d = norm(a - b); return d > 180 ? d - 360 : d; };
export const vett = (dir: number, v: number): Punto => [v * Math.sin(dir * RAD), v * Math.cos(dir * RAD)];
export const dirDi = (x: number, y: number) => norm(Math.atan2(x, y) / RAD);

// Polare di esempio del piano (numeri indicativi).
export const POLARE: Polare = {
  venti: [6, 12, 20], angoli: [45, 60, 90, 120, 150, 180],
  v: [[4.6, 6.0, 6.6], [5.4, 6.7, 7.2], [5.9, 7.0, 7.7], [5.6, 7.0, 8.1], [4.4, 6.4, 7.8], [3.6, 5.3, 7.0]]
};
export const MANOVRE = {
  venti: [6, 12, 20, 25], virata: [39, 21, 15, 21], strambata: [13, 5, 4, 6], strambataSpi: [22, 12, 16, 25]
};
const CATEGORIE: Record<Categoria, number> = { crociera: 1.4, crocieraRegata: 1, regata: 0.6 };
const ONDE = { h: [0, 0.5, 1, 1.5, 2], prua: [0, -3, -8, -13, -18], lato: [0, 0, -1, -2, -3], poppa: [0, 1, 2, 4, 5] };

function interp(xs: number[], ys: number[], x: number): number {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++)
    if (x <= xs[i]) return ys[i - 1] + (ys[i] - ys[i - 1]) * (x - xs[i - 1]) / (xs[i] - xs[i - 1]);
  return ys[ys.length - 1];
}

export function velocitaPolare(p: Polare, angolo: number, vento: number): number {
  if (angolo < p.angoli[0] - 0.05 || vento <= 0) return 0;
  const colonna = p.angoli.map((_, i) => interp(p.venti, p.v[i], vento));
  // sotto il vento minimo della tabella la velocità scende in proporzione
  const scala = vento < p.venti[0] ? vento / p.venti[0] : 1;
  return interp(p.angoli, colonna, angolo) * scala;
}

// Stima dell'inclinazione: serve solo a calcolare lo scarroccio, finché non viene misurata.
export function inclinazione(angolo: number, vento: number): number {
  return interp([0, 6, 12, 20, 25], [0, 8, 20, 26, 28], vento) * interp([60, 130], [1, 0], angolo);
}
export function scarroccio(k: number, angolo: number, vento: number, velocita: number): number {
  if (!k || velocita <= 0) return 0;
  return Math.min(15, k * inclinazione(angolo, vento) / (velocita * velocita));
}
export function effettoOnde(onde: Onde | undefined, prua: number): number {
  if (!onde || !onde.altezza) return 1;
  const a = Math.abs(diff(onde.da, prua));
  const serie = a < 60 ? ONDE.prua : a <= 120 ? ONDE.lato : ONDE.poppa;
  return 1 + interp(ONDE.h, serie, onde.altezza) / 100;
}

// mure: +1 = mure a dritta (vento da dritta), -1 = mure a sinistra.
export function moto(b: Barchetta, amb: Ambiente, angolo: number, mure: Mure): Moto {
  const prua = norm(amb.ventoDa - mure * angolo);
  const v = velocitaPolare(b.polare, angolo, amb.vento) * effettoOnde(amb.onde, prua);
  const sc = scarroccio(b.k, angolo, amb.vento, v);
  const w = vett(prua - mure * sc, v);
  const c = amb.corrente ? vett(amb.corrente.verso, amb.corrente.nodi) : [0, 0];
  return { angolo, mure, prua, v, scarroccio: sc, gx: w[0] + c[0], gy: w[1] + c[1] };
}

// Moti ogni 5 gradi, calcolati una sola volta per ogni ambiente e mure.
function tabella(b: Barchetta, amb: Ambiente, mure: Mure): Moto[] {
  amb.tabelle ??= new Map();
  let t = amb.tabelle.get(mure);
  if (!t) {
    t = [];
    for (let a = b.polare.angoli[0]; a < 180; a += 5) t.push(moto(b, amb, a, mure));
    t.push(moto(b, amb, 180, mure));
    amb.tabelle.set(mure, t);
  }
  return t;
}

// Trova come navigare lungo una direzione sul fondo, su mure date. null se non si può.
function versoDirezione(b: Barchetta, amb: Ambiente, dir: number, mure: Mure): (Moto & { avanzo: number }) | null {
  const ux = Math.sin(dir * RAD), uy = Math.cos(dir * RAD), tab = tabella(b, amb, mure);
  let meglio: Moto | null = null, avanzo = 0.05;
  const prova = (m: Moto) => { const l = m.gx * ux + m.gy * uy; if (l > avanzo) { meglio = m; avanzo = l; } };
  const lato = (m: Moto) => m.gx * uy - m.gy * ux;
  let p = tab[0], fp = lato(p);
  if (Math.abs(fp) < 1e-4) prova(p);
  for (let i = 1; i < tab.length; i++) {
    const q = tab[i], fq = lato(q);
    if (Math.abs(fq) < 1e-4) prova(q);
    else if (fp * fq < 0 && (q.gx + p.gx) * ux + (q.gy + p.gy) * uy > 0) {
      let lo = p.angolo, hi = q.angolo, fl = fp, fh = fq, r = q;
      for (let k = 0; k < 12; k++) {
        const s = k % 3 === 2 ? 0.5 : Math.min(0.98, Math.max(0.02, fl / (fl - fh)));
        r = moto(b, amb, lo + (hi - lo) * s, mure);
        const f = lato(r);
        if (Math.abs(f) < 1e-6) break;
        if (f * fl > 0) { lo = r.angolo; fl = f; } else { hi = r.angolo; fh = f; }
      }
      if (Math.abs(lato(r)) < 0.01) prova(r);
    }
    p = q; fp = fq;
  }
  return meglio && { ...(meglio as Moto), avanzo };
}

export function costoManovra(b: Barca, amb: Ambiente, a1: number, m1: Mure | 0, a2: number, m2: Mure): { tipo: Manovra; ore: number } {
  if (!m1 || m1 === m2) return { tipo: null, ore: 0 };
  const virata = a1 + a2 <= 180;
  const tab = virata ? MANOVRE.virata : b.spi ? MANOVRE.strambataSpi : MANOVRE.strambata;
  let s = interp(MANOVRE.venti, tab, amb.vento) * (CATEGORIE[b.categoria ?? 'crocieraRegata'] || 1);
  s *= 1 + ((virata ? b.corrVirata : b.corrStrambata) || 0) / 100;
  if (virata && amb.onde && amb.onde.altezza && Math.abs(diff(amb.onde.da, amb.ventoDa)) < 60)
    s *= interp([0, 1, 1.5, 2], [1, 1.2, 1.35, 1.5], amb.onde.altezza);
  return { tipo: virata ? 'virata' : 'strambata', ore: s / 3600 };
}

// Quando il vento gira, un tratto diritto può finire pochi gradi troppo vicino al vento: in mare
// la barca segue il vento con una rotta leggermente curva. Qui si naviga all'angolo minimo, con una penalità.
function alLimite(b: Barchetta, amb: Ambiente, dir: number, mure: Mure): (Moto & { avanzo: number }) | null {
  const m = tabella(b, amb, mure)[0], fuori = Math.abs(diff(dirDi(m.gx, m.gy), dir));
  if (fuori > 5 || m.v <= 0) return null;
  return { ...m, avanzo: Math.hypot(m.gx, m.gy) * Math.cos(fuori * RAD) * (1 - 0.015 * fuori) };
}

// Naviga un tratto diritto. Se le condizioni cambiano nel tempo, ricontrolla ogni "ogni" ore.
function tratto(b: Barchetta, cond: Cond, da: Punto, a: Punto, t0: number, mure: Mure, ogni = 1 / 12): Tratto | null {
  const dx = a[0] - da[0], dy = a[1] - da[1], tot = Math.hypot(dx, dy);
  if (tot < 1e-9) return null;
  const dir = dirDi(dx, dy);
  let fatto = 0, t = t0, primo: Moto | null = null;
  for (let i = 0; i < 5000; i++) {
    const amb = cond.a(cond.costante ? t : t + ogni / 2);
    const m = versoDirezione(b, amb, dir, mure) ?? (cond.costante ? null : alLimite(b, amb, dir, mure));
    if (!m) return null;
    primo ??= m;
    const ore = (tot - fatto) / m.avanzo;
    if (cond.costante || ore <= ogni) return { ore: t + ore - t0, primo, ultimo: m, dir, miglia: tot };
    fatto += m.avanzo * ogni; t += ogni;
  }
  return null;
}

// Tempo totale di una lista di punti con le mure di ogni tratto.
// Gradi percorsi attorno a un punto andando diritti da p a q (positivi in senso antiorario).
const giroAttorno = (c: Punto, p: Punto, q: Punto) => {
  const ax = p[0] - c[0], ay = p[1] - c[1], bx = q[0] - c[0], by = q[1] - c[1];
  return Math.atan2(ax * by - ay * bx, ax * bx + ay * by) / RAD;
};
// Fra due punti fissi i giri possibili differiscono di 360 gradi: uno solo lascia la boa dal lato chiesto.
const giroGiusto = (k: Perno, g: number) => g * k.s > -60 && g * k.s <= 300;

function giriGiusti(perni: Perno[], punti: Punto[], fissi: Fermo[]): boolean {
  let t = 0, prima = 0, dopo = 0; // tappa t: arriva alla boa t e parte dalla boa t-1
  for (let i = 1; i < punti.length; i++) {
    if (perni[t]) prima += giroAttorno(perni[t].c, punti[i - 1], punti[i]);
    if (perni[t - 1]) dopo += giroAttorno(perni[t - 1].c, punti[i - 1], punti[i]);
    if (fissi[i] || i === punti.length - 1) {
      if ((perni[t] && !giroGiusto(perni[t], prima)) || (perni[t - 1] && !giroGiusto(perni[t - 1], dopo))) return false;
      t++; prima = dopo = 0;
    }
  }
  return true;
}
function simula(b: Barchetta, cond: Cond, punti: Punto[], mure: Mure[], t0: number, fissi: Fermo[], completo = false): Sim | null {
  if (cond.perni && !giriGiusti(cond.perni, punti, fissi)) return null;
  const ricordi = cond.ricordi ??= new WeakMap();
  let t = t0; const bordi: Bordo[] = []; let prec: Tratto | null = null;
  // Un bordo più corto del minimo, fra due manovre, conta come tempo in più: serve solo a scegliere la rotta.
  let pena = 0, ultima = -1;
  for (let i = 0; i < mure.length; i++) {
    // I punti non vengono mai modificati, solo sostituiti: i tratti già calcolati si riusano.
    let per = ricordi.get(punti[i]); if (!per) ricordi.set(punti[i], per = new Map());
    let nota = per.get(punti[i + 1]);
    if (!nota) per.set(punti[i + 1], nota = { libero: !cond.mare || cond.mare.libero(punti[i], punti[i + 1]) });
    if (!nota.libero) return null;
    let r = cond.costante ? nota[mure[i]] : undefined;
    if (r === undefined) { r = tratto(b, cond, punti[i], punti[i + 1], t, mure[i]); if (cond.costante) nota[mure[i]] = r; }
    if (!r) return null;
    let man: { tipo: Manovra; ore: number } = { tipo: null, ore: 0 };
    if (prec) man = costoManovra(b, cond.a(t), prec.ultimo.angolo, prec.ultimo.mure, r.primo.angolo, r.primo.mure);
    if (man.ore && !cond.costante) { r = tratto(b, cond, punti[i], punti[i + 1], t + man.ore, mure[i]); if (!r) return null; }
    if (man.tipo && cond.minBordo) { if (ultima >= 0 && t - ultima < cond.minBordo) pena += cond.minBordo - (t - ultima) + 0.01; ultima = t; }
    if (completo && bordi.length) bordi[bordi.length - 1].manovra = man.tipo;
    if (completo) bordi.push({ da: punti[i], a: punti[i + 1], inizio: t, persi: man.ore * 3600, ore: r.ore + man.ore, miglia: r.miglia, fondo: r.dir, ...datiMoto(r.primo), pruaFine: r.ultimo.prua });
    t += man.ore + r.ore; prec = r;
  }
  return { arrivo: t + pena, bordi };
}
const datiMoto = (m: Moto) => ({ prua: m.prua, mure: m.mure, angolo: m.angolo, velocita: m.v, scarroccio: m.scarroccio });

// Una tappa con le isocrone. Restituisce il modo migliore di arrivare su ciascuna delle mure.
function tappa(b: Barchetta, cond: Cond, da: Punto, a: Punto, t0: number, stato: { mure: Mure | 0; ang: number }, passo: number, minBordo: number): Nodo[] {
  const min = b.polare.angoli[0], migliori: Record<'1' | '-1', Nodo | null> = { '1': null, '-1': null };
  const DUE: Mure[] = [1, -1];
  const vmax = 12, tetto = t0 + 96;
  const arriva = (n: Nodo, libero: boolean) => {
    const dist = Math.hypot(a[0] - n.p[0], a[1] - n.p[1]);
    for (const mure of DUE) {
      const k = String(mure) as '1' | '-1', mio = migliori[k];
      if (mio && n.t + dist / vmax >= mio.t) continue;
      const r = tratto(b, cond, n.p, a, n.t, mure, Math.max(passo, dist / 6 / 6));
      if (!r) continue;
      const man = costoManovra(b, cond.a(n.t), n.ang, n.mure, r.primo.angolo, mure);
      if (man.tipo && !libero && n.su && n.t - n.tMan < minBordo) continue;
      const t = n.t + r.ore + man.ore;
      if (!mio || t < mio.t - 1e-9) migliori[k] = { t, p: a, mure, ang: r.ultimo.angolo, tMan: 0, su: n };
    }
  };
  let fronte: Nodo[] = [{ p: da, t: t0, mure: stato.mure, ang: stato.ang, tMan: -1e9, su: null }];
  arriva(fronte[0], true);
  for (let t = t0; t < tetto;) {
    const tempi = [migliori['1'], migliori['-1']].filter((m): m is Nodo => !!m).map(m => m.t);
    if (tempi.length && t > Math.min(...tempi) + (tempi.length === 2 ? 0 : 0.1)) break;
    const t1 = t + passo, amb = cond.a(t + passo / 2), settori = new Map<number, Nodo>();
    const mosse: Moto[] = [];
    for (const mure of DUE) {
      let su: (Moto & { alto: number }) | null = null, giu: (Moto & { alto: number }) | null = null;
      for (let ang = min; ang <= 180; ang += 1) {
        const m = moto(b, amb, ang, mure), alto = m.gx * Math.sin(amb.ventoDa * RAD) + m.gy * Math.cos(amb.ventoDa * RAD);
        if (!su || alto > su.alto) su = { ...m, alto };
        if (!giu || alto < giu.alto) giu = { ...m, alto };
        if ((ang - min) % 5 === 0) mosse.push(m);
      }
      mosse.push(su!, giu!);
    }
    for (const n of fronte) for (const m of mosse) {
      if (m.v <= 0) continue;
      const man = costoManovra(b, amb, n.ang, n.mure, m.angolo, m.mure);
      if (man.tipo && n.su && n.t - n.tMan < minBordo - 1e-9) continue;
      const ore = Math.max(0, passo - man.ore);
      const p: Punto = [n.p[0] + m.gx * ore, n.p[1] + m.gy * ore];
      const dx = p[0] - da[0], dy = p[1] - da[1];
      const chiave = m.mure * (1 + Math.floor(dirDi(dx, dy) / 1.5)), r = dx * dx + dy * dy;
      const c = settori.get(chiave);
      if (!c || r > c.r!) settori.set(chiave, { p, t: t1, mure: m.mure, ang: m.angolo, tMan: man.tipo ? n.t : n.tMan, su: n, r });
    }
    fronte = [...settori.values()];
    for (const n of fronte) arriva(n, false);
    t = t1;
  }
  return [migliori['1'], migliori['-1']].filter((m): m is Nodo => !!m);
}

// Tappa con terra o zone in mezzo: le isocrone avanzano per quadretti, così possono girare attorno a capi e isole.
function tappaCosta(b: Barchetta, cond: Cond, mare: Mare, da: Punto, a: Punto, t0: number, stato: { mure: Mure | 0; ang: number }, passo: number, minBordo: number, verso?: Perno, daPerno?: Perno): Nodo[] {
  const min = b.polare.angoli[0], DUE: Mure[] = [1, -1], G = mare.distanze(a), G0 = G(da);
  if (!Number.isFinite(G0)) return [];
  const vmax = Math.max(...b.polare.v.flat()) * 1.05 + (cond.a(t0).corrente?.nodi || 0), fascia = 4 + G0 * 0.4;
  const cella = Math.max(vmax * passo * 0.3, mare.lato / 220), visti = new Map<number, number>();
  const migliori: Record<'1' | '-1', Nodo | null> = { '1': null, '-1': null };
  const arriva = (n: Nodo, primo: boolean) => {
    const dist = Math.hypot(a[0] - n.p[0], a[1] - n.p[1]);
    let visto: boolean | null = null;
    for (const mure of DUE) {
      const k = String(mure) as '1' | '-1', mio = migliori[k];
      if (mio && n.t + dist / vmax >= mio.t) continue;
      visto ??= mare.libero(n.p, a) && (!verso || giroGiusto(verso, n.ga! + giroAttorno(verso.c, n.p, a))) && (!daPerno || giroGiusto(daPerno, n.gp! + giroAttorno(daPerno.c, n.p, a)));
      if (!visto) return;
      const r = tratto(b, cond, n.p, a, n.t, mure, Math.max(passo, dist / 36));
      if (!r) continue;
      const man = costoManovra(b, cond.a(n.t), n.ang, n.mure, r.primo.angolo, mure);
      if (man.tipo && !primo && n.su && n.t - n.tMan < minBordo) continue;
      const t = n.t + r.ore + man.ore;
      if (!mio || t < mio.t - 1e-9) migliori[k] = { t, p: a, mure, ang: r.ultimo.angolo, tMan: 0, su: n };
    }
  };
  let fronte: Nodo[] = [{ p: da, t: t0, mure: stato.mure, ang: stato.ang, tMan: -1e9, su: null, ga: 0, gp: 0 }];
  // quante volte un percorso ha già girato attorno alla boa rispetto alla linea diretta: strade diverse restano separate
  const classe = (k: Perno | undefined, p: Punto, g: number) => k ? Math.round((g - giroAttorno(k.c, da, p)) / 360) : 0;
  arriva(fronte[0], true);
  for (let t = t0; t < t0 + 96 && fronte.length;) {
    const limite = Math.min(migliori['1']?.t ?? Infinity, migliori['-1']?.t ?? Infinity) + 0.05;
    const amb = cond.a(t + passo / 2), nuovi = new Map<number, Nodo>(), mosse: Moto[] = [];
    for (const mure of DUE) {
      let su: (Moto & { alto: number }) | null = null, giu: (Moto & { alto: number }) | null = null;
      for (let ang = min; ang <= 180; ang += 1) {
        const m = moto(b, amb, ang, mure), alto = m.gx * Math.sin(amb.ventoDa * RAD) + m.gy * Math.cos(amb.ventoDa * RAD);
        if (!su || alto > su.alto) su = { ...m, alto };
        if (!giu || alto < giu.alto) giu = { ...m, alto };
        if ((ang - min) % 7.5 < 1) mosse.push(m);
      }
      mosse.push(su!, giu!);
    }
    const vicino = new Map<number, number>();
    for (const n of fronte) for (const m of mosse) {
      if (m.v <= 0) continue;
      const man = costoManovra(b, amb, n.ang, n.mure, m.angolo, m.mure);
      if (man.tipo && n.su && n.t - n.tMan < minBordo - 1e-9) continue;
      const ore = Math.max(0, passo - man.ore), p: Punto = [n.p[0] + m.gx * ore, n.p[1] + m.gy * ore];
      const cx = Math.floor((p[0] - da[0]) / cella) + 2000, cy = Math.floor((p[1] - da[1]) / cella) + 2000, ga = verso ? n.ga! + giroAttorno(verso.c, n.p, p) : 0, gp = daPerno ? n.gp! + giroAttorno(daPerno.c, n.p, p) : 0;
      const ka = classe(verso, p, ga), kp = classe(daPerno, p, gp); if (Math.abs(ka) > 1 || Math.abs(kp) > 1) continue;
      const kl = (ka + 1) * 3 + kp + 1, chiave = ((cx * 4000 + cy) * 2 + (m.mure > 0 ? 1 : 0)) * 9 + kl;
      if (visti.has(chiave)) continue;
      const g = G(p), c = nuovi.get(chiave);
      if ((c && c.r! <= g) || t + passo + g / vmax >= limite || !mare.libero(n.p, p)) continue;
      if (g < (vicino.get(kl) ?? Infinity)) vicino.set(kl, g);
      nuovi.set(chiave, { p, t: t + passo, mure: m.mure, ang: m.angolo, tMan: man.tipo ? n.t : n.tMan, su: n, r: g, ga, gp });
    }
    for (const k of nuovi.keys()) visti.set(k, 1);
    fronte = [...nuovi].filter(([k, n]) => n.r! < vicino.get(k % 9)! + fascia).map(([, n]) => n);
    fronte.sort((x, y) => x.r! - y.r!);
    for (const n of fronte) arriva(n, false);
    t += passo;
  }
  return [migliori['1'], migliori['-1']].filter((m): m is Nodo => !!m);
}

function percorso(n: Nodo): { punti: Punto[]; mure: Mure[] } {
  const punti: Punto[] = [], mure: Mure[] = [];
  for (let q = n; q.su; q = q.su) { punti.unshift(q.p); mure.unshift(q.mure as Mure); }
  return { punti, mure };
}

// Unisce i tratti quasi allineati sulle stesse mure e ottimizza i punti liberi.
// Prima riduzione: toglie i punti che stanno quasi sulla retta tra due punti della stessa serie di mure.
function sfoltisci(P: Punto[], M: Mure[], F: Fermo[], tol: number): { P: Punto[]; M: Mure[]; F: Fermo[] } {
  const tieni = P.map((_, i) => i === 0 || i === P.length - 1 || !!F[i] || M[i - 1] !== M[i]);
  const dividi = (i: number, j: number) => {
    let k = -1, max = tol;
    const dx = P[j][0] - P[i][0], dy = P[j][1] - P[i][1], l = Math.hypot(dx, dy) || 1e-9;
    for (let q = i + 1; q < j; q++) { const d = Math.abs((P[q][0] - P[i][0]) * dy - (P[q][1] - P[i][1]) * dx) / l; if (d > max) { max = d; k = q; } }
    if (k > 0) { tieni[k] = true; dividi(i, k); dividi(k, j); }
  };
  let u = 0;
  for (let i = 1; i < P.length; i++) if (tieni[i]) { dividi(u, i); u = i; }
  const idx = P.map((_, i) => i).filter(i => tieni[i]);
  return { P: idx.map(i => P[i]), M: idx.slice(1).map(i => M[i - 1]), F: idx.map(i => F[i]) };
}

function rifinisci(b: Barchetta, cond: Cond, punti: Punto[], mure: Mure[], fissi: Fermo[], t0: number): Fine | null {
  let P = punti.map(p => [p[0], p[1]] as Punto), M = mure.slice(), F = fissi.slice();
  let val = simula(b, cond, P, M, t0, F);
  const lung = P.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - P[i][0], p[1] - P[i][1]), 0);
  for (const tol of [lung / 80, lung / 200, lung / 500, lung / 2000]) {
    const q = sfoltisci(P, M, F, tol), v = simula(b, cond, q.P, q.M, t0, q.F);
    if (v && (!val || v.arrivo < val.arrivo + 0.01)) { ({ P, M, F } = q); val = v; break; }
  }
  const togli = (tolleranza: number) => {
    for (let i = 1; i < P.length - 1; i++) {
      if (F[i]) continue;
      for (const m of M[i - 1] === M[i] ? [M[i]] : [M[i - 1], M[i]]) {
        const P2: Punto[] = P.filter((_, j) => j !== i), M2 = M.slice(); M2.splice(i - 1, 2, m);
        const v2 = simula(b, cond, P2, M2, t0, F.filter((_, j) => j !== i));
        if (v2 && (!val || v2.arrivo <= val.arrivo + tolleranza)) { P = P2; M = M2; F.splice(i, 1); val = v2; i = 0; break; }
      }
    }
  };
  const muovi = () => {
    for (let passo = lung / 25; passo > 0.001; passo /= 2) {
      for (let giro = 0; giro < 6; giro++) {
        let migliorato = false;
        for (let i = 1; i < P.length - 1; i++) {
          const s = F[i];
          if (s) {
            if (s !== true) for (const v of [passo, -passo]) {
              const vecchio = P[i], l = Math.max(s.min, Math.hypot(vecchio[0] - s.o[0], vecchio[1] - s.o[1]) + v);
              P[i] = [s.o[0] + s.u[0] * l, s.o[1] + s.u[1] * l];
              const v2 = simula(b, cond, P, M, t0, F);
              if (v2 && (!val || v2.arrivo < val.arrivo - 1e-7)) { val = v2; migliorato = true; } else P[i] = vecchio;
            }
            continue;
          }
          const d1 = dirDi(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]), d2 = dirDi(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]);
          for (const d of [d1, d1 + 180, d2, d2 + 180, 0, 45, 90, 135, 180, 225, 270, 315]) {
            const v = vett(d, passo), vecchio = P[i];
            P[i] = [vecchio[0] + v[0], vecchio[1] + v[1]];
            const v2 = simula(b, cond, P, M, t0, F);
            if (v2 && (!val || v2.arrivo < val.arrivo - 1e-7)) { val = v2; migliorato = true; } else P[i] = vecchio;
          }
        }
        if (!migliorato) break;
      }
    }
  };
  // Scambia l'ordine di due bordi vicini e unisce quelli rimasti sulle stesse mure: può risparmiare una manovra.
  const scambia = (): boolean => {
    for (let i = 1; i < P.length - 1; i++) {
      if (F[i] || M[i - 1] === M[i]) continue;
      // con la terra vicina non sempre si possono unire i tratti da entrambe le parti: prova tutte le combinazioni
      for (const unisci of [[i + 1, i - 1], [i + 1], [i - 1]]) {
        const P2 = P.slice(), M2 = M.slice(), F2 = F.slice();
        P2[i] = [P[i - 1][0] + P[i + 1][0] - P[i][0], P[i - 1][1] + P[i + 1][1] - P[i][1]];
        M2[i - 1] = M[i]; M2[i] = M[i - 1];
        for (const j of unisci) if (j > 0 && j < P2.length - 1 && !F2[j] && M2[j - 1] === M2[j]) { P2.splice(j, 1); M2.splice(j, 1); F2.splice(j, 1); }
        const v2 = simula(b, cond, P2, M2, t0, F2);
        if (v2 && val && v2.arrivo < val.arrivo - 0.1 / 3600) { P = P2; M = M2; F = F2; val = v2; return true; }
      }
    }
    return false;
  };
  // Passaggi obbligati: prova a girare più larghi, togliendo i cambi di bordo vicini.
  const allarga = () => {
    for (let i = 1; i < P.length - 1; i++) {
      const s = F[i]; if (!s || s === true) continue;
      let best: { P: Punto[]; M: Mure[]; F: Fermo[]; v: Sim } | null = null;
      const larghi = Array.from({ length: 14 }, (_, k) => lung * 0.35 * (k / 13) ** 2 + s.min);
      // e dove il prolungamento dei bordi vicini incontra la semiretta: si prosegue dritti senza virare
      for (let k = Math.max(1, i - 2); k <= Math.min(P.length - 1, i + 2); k++) {
        const A = P[k - 1], dx = P[k][0] - A[0], dy = P[k][1] - A[1], den = s.u[0] * dy - s.u[1] * dx;
        if (Math.abs(den) < 1e-9) continue;
        const l = ((A[0] - s.o[0]) * dy - (A[1] - s.o[1]) * dx) / den; if (l > s.min && l < lung * 0.35) larghi.push(l);
      }
      for (const l of larghi) {
        const q: Punto = [s.o[0] + s.u[0] * l, s.o[1] + s.u[1] * l];
        for (const prima of [0, 1, 2]) for (const dopo of [0, 1, 2]) {
          let ok = i - prima >= 1 - (prima ? 0 : 1) && i + dopo <= P.length - 2;
          for (let j = 1; j <= prima; j++) if (F[i - j]) ok = false;
          for (let j = 1; j <= dopo; j++) if (F[i + j]) ok = false;
          if (!ok) continue;
          const P2 = [...P.slice(0, i - prima), q, ...P.slice(i + dopo + 1)], F2 = [...F.slice(0, i - prima), s, ...F.slice(i + dopo + 1)];
          const c = i - prima;
          for (const m1 of [1, -1] as Mure[]) for (const m2 of [1, -1] as Mure[]) for (const inverti of [false, true]) {
            const M2 = [...M.slice(0, i - 1 - prima), m1, m2, ...M.slice(i + 1 + dopo)];
            let P3 = P2;
            if (inverti) { // scambia i due bordi dopo la boa
              if (c + 2 >= P2.length || F2[c + 1]) continue;
              P3 = P2.slice(); P3[c + 1] = [q[0] + P2[c + 2][0] - P2[c + 1][0], q[1] + P2[c + 2][1] - P2[c + 1][1]]; M2[c + 1] = -m2 as Mure;
            }
            const v = simula(b, cond, P3, M2, t0, F2);
            if (v && v.arrivo < (best?.v.arrivo ?? val?.arrivo ?? Infinity) - 0.5 / 3600) best = { P: P3, M: M2, F: F2, v };
          }
        }
      }
      if (best) { P = best.P; M = best.M; F = best.F; val = best.v; return true; }
    }
    return false;
  };
  togli(1 / 3600); muovi(); togli(1 / 3600); muovi();
  for (let n = 0; n < 6 && (allarga() || scambia()); n++) { togli(1 / 3600); muovi(); }
  for (let n = 0; n < 20 && scambia(); n++) { togli(1 / 3600); muovi(); }
  const tutto = val && simula(b, cond, P, M, t0, F, true);
  return tutto && { ...tutto, punti: P, mure: M, fissi: F };
}

// Punto in cui passare per lasciare la boa dal lato giusto, a una certa distanza.
function puntoBoa(boa: Boa, prima: Punto, dopo: Punto, raggio: number): Punto {
  const u = (p: Punto, q: Punto): Punto => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [(q[0] - p[0]) / d, (q[1] - p[1]) / d]; };
  const a = u(prima, boa.p), c = u(boa.p, dopo);
  let mx = a[0] + c[0], my = a[1] + c[1]; const l = Math.hypot(mx, my);
  if (l < 0.05) return [boa.p[0] + a[0] * raggio, boa.p[1] + a[1] * raggio];
  mx /= l; my /= l;
  const s = boa.lato === 'sinistra' ? 1 : -1; // boa a sinistra: si passa alla sua destra
  return [boa.p[0] + s * my * raggio, boa.p[1] - s * mx * raggio];
}

/* dati: { partenza:[x,y], arrivo:[x,y], boe:[{p:[x,y], lato:'sinistra'|'dritta'}],
   barca:{ polare?, categoria, spi, k, corrVirata, corrStrambata, resa },
   condizioni:{ vento, ventoDa, rotazione (gradi/ora), corrente:{nodi,verso}, onde:{altezza,da} },
   minBordo (minuti) } */
export function calcola(dati: Dati): Esito {
  const c = dati.condizioni, base = dati.barca || {}, resa = (base.resa || 100) / 100, pol = base.polare || POLARE;
  const b: Barchetta = { k: 0, categoria: 'crocieraRegata', ...base, polare: { ...pol, v: pol.v.map(r => r.map(x => x * resa)) } };
  const costante = !c.rotazione, memo = new Map<number, Ambiente>();
  // L'ambiente si ricorda per ogni minuto: evita di rifare gli stessi conti.
  const cond: Cond = { costante, a: t => {
    const minuto = costante ? 0 : Math.round(t * 60);
    let amb = memo.get(minuto);
    if (!amb) memo.set(minuto, amb = { vento: c.vento, ventoDa: norm(c.ventoDa + (c.rotazione || 0) * minuto / 60), corrente: c.corrente, onde: c.onde });
    return amb;
  } };
  if (!(c.vento > 0)) return { errore: 'Serve un vento maggiore di zero.' };
  const boe = dati.boe || [], mete = [...boe.map(x => x.p), dati.arrivo];
  let lung = 0, q = dati.partenza;
  for (const m of mete) { lung += Math.hypot(m[0] - q[0], m[1] - q[1]); q = m; }
  if (lung < 0.05) return { errore: 'Partenza e arrivo sono troppo vicini.' };
  const nomi = ['La partenza', ...boe.map((_, i) => `La boa ${i + 1}`), "L'arrivo"], avvisiTerra: string[] = [];
  if (dati.terra?.fondali?.length && [dati.partenza, ...mete].every(p => !fondale(dati.terra!.fondali, p))) {
    dati = { ...dati, terra: { ...dati.terra, fondali: [] } }; // per esempio un lago: EMODnet copre solo il mare
    avvisiTerra.push('In questa zona i fondali non sono disponibili: controlla la carta nautica.');
  }
  const mare = dati.terra ? creaMare(dati.terra, [dati.partenza, ...mete]) : null, centri = [dati.partenza, ...mete];
  if (mare) {
    centri.forEach((p, i) => {
      const f = fondale(dati.terra!.fondali, p);
      if (!mare.terra(p) && f !== null && f < (dati.terra!.fondaleMin || 0)) (f > 0 || i === 0 || i === centri.length - 1) && avvisiTerra.push(f > 0 ? `${nomi[i]} è su un fondale di circa ${f.toFixed(1).replace('.', ',')} m, meno di quanto hai chiesto: controlla la carta nautica.` : `${nomi[i]} è in un punto dove il fondale non è noto: controlla la carta nautica.`);
    });
    for (const i of [0, centri.length - 1]) if (mare.terra(centri[i])) return { errore: `${nomi[i]} è sulla terra: ${i ? 'spostalo' : 'spostala'} in mare.` };
    for (const i of [0, centri.length - 1]) if (mare.valore(centri[i]) <= 0) return { errore: `${nomi[i]} è troppo vicin${i ? 'o' : 'a'} alla costa o dentro una zona da evitare: ${i ? 'spostalo' : 'spostala'} un po'.` };
    cond.ricordi = undefined;
    if (!mare.vuoto) { cond.mare = mare; if (boe.length) cond.perni = boe.map(x => ({ c: x.p, s: x.lato === 'sinistra' ? 1 : -1 })); }
  }
  // Una boa può essere anche un'isola: allora si passa in mare, dal lato giusto.
  const passaggio = (boa: Boa, prima: Punto, dopo: Punto, raggio: number): Punto => {
    let p = puntoBoa(boa, prima, dopo, raggio);
    for (let r = raggio; cond.mare && cond.mare.valore(p) <= 0 && r < cond.mare.lato; r += 0.02) p = puntoBoa(boa, prima, dopo, r);
    return p;
  };
  const passo = Math.min(lung <= 20 ? 1 / 12 : lung <= 100 ? 1 / 6 : 0.5, lung / 60);
  const minBordo = Math.min((dati.minBordo ?? 5) / 60, lung / 30);
  cond.minBordo = minBordo;
  type Via = { t: number; mure: Mure | 0; ang: number; punti: Punto[]; lati: Mure[]; fissi: Fermo[] };
  const risolvi = (punti: Punto[], slitte: Fermo[] = []): Fine | null => {
    let vie: Via[] = [{ t: 0, mure: 0, ang: 0, punti: [dati.partenza], lati: [], fissi: [true] }];
    let da = dati.partenza;
    for (const [im, m] of punti.entries()) {
      const nuove: Record<string, Via> = {};
      for (const v of vie) for (const n of (cond.mare ? tappaCosta(b, cond, cond.mare, da, m, v.t, v, passo, minBordo, cond.perni?.[im], cond.perni?.[im - 1]) : tappa(b, cond, da, m, v.t, v, passo, minBordo))) {
        const s = percorso(n), k = n.mure;
        if (!nuove[k] || n.t < nuove[k].t)
          nuove[k] = { t: n.t, mure: n.mure, ang: n.ang, punti: [...v.punti, ...s.punti], lati: [...v.lati, ...s.mure], fissi: [...v.fissi, ...s.punti.map((_, i) => i === s.punti.length - 1 && (slitte[im] || true))] };
      }
      vie = Object.values(nuove); da = m;
      if (!vie.length) return null;
    }
    let meglio: Fine | null = null;
    for (const v of vie) {
      const r = rifinisci(b, cond, v.punti, v.lati, v.fissi, 0);
      if (r && (!meglio || r.arrivo < meglio.arrivo)) meglio = r;
    }
    return meglio;
  };
  const primaVia = () => risolvi(mete.map((m, i) => cond.mare && i < boe.length ? passaggio(boe[i], centri[i], centri[i + 2], 0.02) : m));
  let prima = primaVia();
  if (!prima && cond.mare) { // porti e golfi stretti: vicino ai punti dell'utente si accettano passaggi stretti
    cond.mare = creaMare(dati.terra!, centri, 2); cond.ricordi = undefined;
    prima = primaVia();
    if (prima) avvisiTerra.push('Vicino a un porto o a un punto del percorso ho dovuto accettare un passaggio stretto o un fondale basso: controlla quel tratto sulla carta nautica.');
  }
  if (!prima) return { errore: cond.mare ? 'Nessuna rotta trovata via mare. Controlla i punti, il pescaggio e le zone da evitare.' : 'Nessuna rotta trovata: la barca non riesce ad avanzare con queste condizioni.' };
  let r: Fine = prima;
  if (boe.length) {
    const raggio = Math.min(0.03, lung / 200);
    // Una boa "gira" se resta dentro la curva: solo allora ha senso passare più larghi. Altrimenti si passa accanto.
    const gira = boe.map((b, j) => {
      const a = centri[j], c = centri[j + 2], q = puntoBoa(b, a, c, 1), u = [q[0] - b.p[0], q[1] - b.p[1]];
      const l1 = Math.hypot(a[0] - b.p[0], a[1] - b.p[1]) || 1, l2 = Math.hypot(c[0] - b.p[0], c[1] - b.p[1]) || 1;
      const s = u[0] * ((a[0] - b.p[0]) / l1 + (c[0] - b.p[0]) / l2) + u[1] * ((a[1] - b.p[1]) / l1 + (c[1] - b.p[1]) / l2);
      if (s > 0.6) avvisiTerra.push(`${nomi[j + 1]} resta fuori dalla curva: la rotta le passa accanto ma non le gira attorno. Se volevi girarla, cambia il lato.`);
      return s < -0.2;
    });
    for (let giro = 0; giro < 2; giro++) {
      const idx = r.fissi.map((f, i) => f ? i : -1).filter(i => i > 0 && i < r.punti.length - 1);
      const nuovi = boe.map((boa, j) => passaggio(boa, r.punti[idx[j] - 1], r.punti[idx[j] + 1], raggio));
      const slitte = nuovi.map((p, j): Fermo => { if (!gira[j]) return true; const o = boe[j].p, l = Math.hypot(p[0] - o[0], p[1] - o[1]) || 1; return { o, u: [(p[0] - o[0]) / l, (p[1] - o[1]) / l], min: raggio }; });
      const r2 = risolvi([...nuovi, dati.arrivo], slitte);
      if (!r2) break;
      r = r2;
      // ultimo giro: prova anche a passare più larghi, se si risparmiano manovre
      if (giro === 1 && r.bordi.filter(x => x.manovra).length > 1) for (const largo of [0.04, 0.1]) for (let j = 0; j < boe.length; j++) {
        const P = nuovi.map((p, k): Punto => { const s = slitte[k]; return k === j && typeof s === 'object' ? [p[0] + s.u[0] * lung * largo, p[1] + s.u[1] * lung * largo] : p; });
        if (!gira[j] || (cond.mare && cond.mare.valore(P[j]) <= 0)) continue;
        const r3 = risolvi([...P, dati.arrivo], slitte);
        if (r3 && r3.arrivo < r.arrivo - 1 / 3600) r = r3;
      }
    }
  }
  const idx = r.fissi.map((f, i) => f ? i : -1).filter(i => i > 0 && i < r.punti.length - 1);
  r.bordi.forEach((x, i) => { x.boa = idx.indexOf(i + 1); if (i === r.bordi.length - 1) x.arrivo = true; x.corto = x.ore * 60 < (dati.minBordo ?? 5); });
  const ultimo = r.bordi[r.bordi.length - 1];
  return { ore: ultimo.inizio + ultimo.ore, miglia: r.bordi.reduce((s, x) => s + x.miglia, 0), bordi: r.bordi, punti: r.punti,
    avvisi: [...avvisiTerra, c.vento > pol.venti[pol.venti.length - 1] ? 'Vento oltre la tabella della barca: la velocità non aumenta più.' : '',
      c.vento > 25 && r.bordi.some(x => x.manovra === 'strambata') ? 'Strambata con vento forte.' : '',
      c.onde && c.onde.altezza > 2 ? 'Onde oltre 2 m: la stima è meno affidabile.' : ''].filter((x): x is string => !!x) };
}


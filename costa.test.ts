import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from './motore.ts';
const anello = (...p: number[]) => new Float64Array(p), chiudi = (r: Float64Array) => new Float64Array([...r, r[0], r[1]]);
const terra = (anelli: Float64Array[], o: Partial<M.Terra> = {}): M.Terra => ({ box: [-15, -15, 15, 15], anelli, linee: anelli.map(chiudi), margine: 0.1, ...o });
const base = { partenza: [-5, 0] as M.Punto, arrivo: [5, 0] as M.Punto, barca: { k: 0 }, condizioni: { vento: 12, ventoDa: 0 } };
const calc = (o: Partial<M.Dati>): M.Rotta => { const t0 = Date.now(), r = M.calcola({ ...base, ...o }); if ('errore' in r) throw new Error(r.errore); console.log('  ms', Date.now() - t0, 'ore', r.ore.toFixed(3), 'bordi', r.bordi.length); return r; };
// distanza minima della rotta da un rettangolo
const distRett = (r: M.Rotta, x0: number, y0: number, x1: number, y1: number) => Math.min(...r.bordi.flatMap(b => Array.from({ length: 201 }, (_, i) => {
  const x = b.da[0] + (b.a[0] - b.da[0]) * i / 200, y = b.da[1] + (b.a[1] - b.da[1]) * i / 200;
  return Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)); })));
const ISOLA = anello(-1, -1, 1, -1, 1, 3, -1, 3);

test('terra lontana dalla rotta: stesso tempo di mare aperto', () => {
  const a = calc({}), b = calc({ terra: terra([anello(-1, 8, 1, 8, 1, 10, -1, 10)]) });
  assert.ok(Math.abs(a.ore - b.ore) < 0.002, `${a.ore} ${b.ore}`);
});
test('isola in mezzo: ci gira attorno dal lato corto e tiene la distanza', () => {
  const a = calc({}), r = calc({ terra: terra([ISOLA]) });
  const d = distRett(r, -1, -1, 1, 3); assert.ok(d > 0.07 && d < 0.25, 'distanza ' + d);
  assert.ok(r.punti.some(p => p[1] < -1)); assert.ok(r.ore > a.ore && r.ore < a.ore * 1.08, `${a.ore} ${r.ore}`);
});
test('isola come passaggio obbligato: la lascia a dritta oppure a sinistra', () => {
  for (const lato of ['sinistra', 'dritta'] as const) {
    const r = calc({ boe: [{ p: [0, 1], lato }], terra: terra([ISOLA]) });
    const y = r.bordi.flatMap(b => [b.da, b.a]).filter(p => Math.abs(p[0]) < 1.6).map(p => p[1]);
    assert.ok(lato === 'sinistra' ? Math.max(...y) < 0 : Math.min(...y) > 2.9, lato + ' ' + y);
    assert.ok(distRett(r, -1, -1, 1, 3) > 0.07);
  }
});
test('esce da un golfo chiuso verso l\'arrivo', () => {
  const U = anello(-7, -3, -2, -3, -2, 3, -7, 3, -7, 2, -3, 2, -3, -2, -7, -2);
  const r = calc({ terra: terra([U]) }); assert.ok(distRett(r, -3, -3, -2, 3) > 0.07); assert.ok(Math.max(...r.punti.map(p => Math.abs(p[1]))) > 3);
});
test('di bolina fra due coste vira senza toccare terra', () => {
  const r = calc({ partenza: [0, -5], arrivo: [0, 5], terra: terra([anello(-9, -6, -1, -6, -1, 6, -9, 6), anello(1, -6, 9, -6, 9, 6, 1, 6)]) });
  assert.ok(r.bordi.filter(b => b.manovra === 'virata').length >= 4); assert.ok(Math.max(...r.punti.map(p => Math.abs(p[0]))) < 0.93);
});
test('secca di 4 m: la evita chi ha bisogno di 5,3 m, non chi ha bisogno di 3,5 m', () => {
  const nx = 600, g: M.Griglia = { x0: -15, y0: -15, dx: 0.05, dy: 0.05, nx, ny: nx, dati: new Uint8Array(nx * nx).fill(255) };
  for (let j = 280; j < 320; j++) for (let i = 280; i < 320; i++) g.dati[j * nx + i] = M.codice(4);
  const a = calc({ terra: terra([], { fondali: [g], fondaleMin: 5.3 }) }), b = calc({ terra: terra([], { fondali: [g], fondaleMin: 3.5 }) });
  assert.ok(distRett(a, -1, -1, 1, 1) > 0); assert.equal(b.bordi.length, 1);
});
test('zona da evitare rotonda', () => {
  const r = calc({ terra: terra([], { zone: [{ p: [0, 0.3], r: 1 }] }) });
  assert.ok(Math.min(...r.bordi.flatMap(b => Array.from({ length: 101 }, (_, i) => Math.hypot(b.da[0] + (b.a[0] - b.da[0]) * i / 100, b.da[1] + (b.a[1] - b.da[1]) * i / 100 - 0.3)))) > 0.97);
});
test('partenza in porto vicino al molo: parte lo stesso', () => {
  const r = calc({ partenza: [-4.95, 0], terra: terra([anello(-8, -4, -5, -4, -5, 4, -8, 4)]) }); assert.ok(r.ore > 1);
});
test('partenza a terra o in un lago: lo dice', () => {
  const a = M.calcola({ ...base, terra: terra([anello(-6, -1, -4, -1, -4, 1, -6, 1)]) }); assert.ok('errore' in a && /terra/.test(a.errore));
  const lago = M.calcola({ ...base, terra: terra([anello(-8, -3, -2, -3, -2, 3, -8, 3), anello(-6, -1, -4, -1, -4, 1, -6, 1)]) }); assert.ok('errore' in lago && /via mare/.test(lago.errore));
});
test('profondità in un byte: mai più profonda del vero', () => {
  for (const m of [0.1, 3.93, 5.3, 19.9, 20, 77.6, 300]) assert.ok(M.metri(M.codice(m)) <= m + 1e-9 && M.metri(M.codice(m)) > m - 2.01);
});
test('isola di bolina: il passaggio può allargarsi e non aggiunge virate inutili', () => {
  const r = calc({ partenza: [10, 6], arrivo: [2, -12], boe: [{ p: [0, 0], lato: 'sinistra' }], condizioni: { vento: 12, ventoDa: 180 }, terra: terra([anello(-0.6, -0.8, 0.6, -0.8, 0.6, 0.8, -0.6, 0.8)]) });
  assert.ok(r.bordi.filter(b => b.manovra === 'virata').length <= 1, 'virate ' + r.bordi.filter(b => b.manovra).length);
});
test('porto con uscita stretta: esce e avvisa', () => {
  const r = calc({ partenza: [-5, 0], terra: terra([anello(-9, -4, -3.9, -4, -3.9, -0.06, -4, -0.06, -4, -1, -6, -1, -6, 1, -4, 1, -4, 0.06, -3.9, 0.06, -3.9, 4, -9, 4)]) });
  assert.ok(r.avvisi.some(a => /passaggio stretto/.test(a)));
});
test('boa fuori dalla curva: ci passa accanto davvero e avvisa', () => {
  const r = calc({ partenza: [0, 12], arrivo: [-12, 6], boe: [{ p: [3, -10], lato: 'sinistra' }], condizioni: { vento: 12, ventoDa: 230 }, terra: terra([anello(3, -10.1, 3.2, -10.1, 3.2, -9.9, 3, -9.9)]) });
  assert.ok(Math.min(...r.punti.map(p => Math.hypot(p[0] - 3, p[1] + 10))) < 0.6); assert.ok(r.avvisi.some(a => /cambia il lato/.test(a)));
});
test('tessere: mare a est della Sardegna e davanti a Roma, terra a Roma e a Nuoro', async () => {
  const { readFileSync } = await import('node:fs'), c = JSON.parse(readFileSync('costa/indice.json', 'utf8'))[0].celle;
  assert.notEqual(c['10_40'], 1);
  // ogni tessera tutta terra deve avere anche i fondali tutti a terra, dove li abbiamo
  const [conAcqua] = JSON.parse(readFileSync('fondali/indice.json', 'utf8')) as string[][];
  const { inflateSync } = await import('node:zlib');
  // 6_32 e 6_34 sono il deserto algerino: hanno laghi salati asciutti sotto il livello del mare
  for (const k of conAcqua.filter(k => c[k] === 1 && !['6_32', '6_34'].includes(k))) {
    const d = inflateSync(Buffer.from(JSON.parse(readFileSync(`fondali/${k}.json`, 'utf8'))[0].z, 'base64')); let n = 0;
    for (let r = 0; r < 960; r++) { let v = 0; for (let i = 0; i < 960; i++) if ((v = (v + d[r * 960 + i]) & 255) > 10) n++; }
    assert.ok(n < 9000, k + ' acqua ' + n);
  }
});

test('gira davvero attorno all\'isola anche se la strada corta è dall\'altra parte', () => {
  // isola come Capri: partenza a nord-est, arrivo a est, stretto fra isola e terraferma
  const isola = anello(-1.7, -0.5, 1.7, -0.5, 1.7, 0.6, -1.7, 0.6), costa = anello(4, 0.5, 14, 0.5, 14, 5, 7, 5);
  for (const da of [240, 60, 0]) for (const lato of ['sinistra', 'dritta'] as const) {
    const o = { partenza: [6, 9] as M.Punto, arrivo: [9, -1] as M.Punto, condizioni: { vento: 12, ventoDa: da }, terra: terra([isola, costa]) };
    const r = calc({ ...o, boe: [{ p: [0, 0], lato }] });
    let giro = 0; for (const b of r.bordi) giro += Math.atan2(b.da[0] * b.a[1] - b.da[1] * b.a[0], b.da[0] * b.a[0] + b.da[1] * b.a[1]) * 180 / Math.PI;
    assert.ok(lato === 'sinistra' ? giro > 200 : giro < 0, `${da} ${lato} giro ${giro}`);
  }
});
test('isolotto noto solo dai fondali: è terra, anche se ci si mette sopra una boa', () => {
  const nx = 600, g: M.Griglia = { x0: -15, y0: -15, dx: 0.05, dy: 0.05, nx, ny: nx, dati: new Uint8Array(nx * nx).fill(255) };
  for (let j = 296; j < 304; j++) for (let i = 296; i < 304; i++) g.dati[j * nx + i] = 254;
  for (const lato of ['sinistra', 'dritta'] as const) {
    const r = calc({ boe: [{ p: [0, 0], lato }], terra: terra([], { fondali: [g], fondaleMin: 5.1 }) });
    assert.ok(distRett(r, -0.2, -0.2, 0.2, 0.2) > 0.07);
  }
});

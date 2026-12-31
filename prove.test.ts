import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from './motore.ts';
const vicino = (a: number, b: number, tol: number, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} atteso ${b}, trovato ${a}`);
const lontano = (dir: number, d: number) => M.vett(dir, d);
const V = { vento: 12, ventoDa: 315 };
const prova = (o: Partial<M.Dati>) => M.calcola({ partenza: [0, 0], arrivo: [0, 1], barca: { k: 0 }, condizioni: V, ...o });
const calc = (o: Partial<M.Dati>): M.Rotta => { const r = prova(o); if ('errore' in r) throw new Error(r.errore); return r; };

test('al traverso: un solo tratto diritto a 7 nodi', () => {
  const r = calc({ arrivo: lontano(225, 7) });
  assert.equal(r.bordi.length, 1); vicino(r.ore, 1, 1e-3);
});
test('controvento: due bordi a 45 gradi e una virata da 21 secondi', () => {
  const r = calc({ arrivo: lontano(315, 8) });
  assert.equal(r.bordi.length, 2); assert.equal(r.bordi[0].manovra, 'virata');
  vicino(r.ore * 60, 2 * 8 / Math.SQRT2 / 6 * 60 + 21 / 60, 0.1);
  assert.deepEqual(r.bordi.map(b => Math.round(b.prua) % 360).sort((a, b) => a - b), [0, 270]);
});
test('esempio del piano: boa a sinistra, poi arrivo al traverso', () => {
  const boa = lontano(315, 8), a = lontano(225, 7);
  const r = calc({ boe: [{ p: boa, lato: 'sinistra' }], arrivo: [boa[0] + a[0], boa[1] + a[1]] });
  // mai peggio dell'esempio scritto a mano (2 virate)
  assert.ok(r.ore * 60 <= 2 * 8 / Math.SQRT2 / 6 * 60 + 60 + 42 / 60 + 0.5, String(r.ore * 60));
});
for (const lato of ['sinistra', 'dritta'] as const) test('la boa resta a ' + lato, () => {
  for (const dir of [225, 135, 60, 300, 20]) {
    const boa = lontano(315, 5), a = lontano(dir, 4);
    const r = calc({ boe: [{ p: boa, lato }], arrivo: [boa[0] + a[0], boa[1] + a[1]] });
    const i = r.bordi.findIndex(b => b.boa === 0); assert.ok(i >= 0);
    for (const b of [r.bordi[i], r.bordi[i + 1]]) {
      const c = (b.a[0] - b.da[0]) * (boa[1] - b.da[1]) - (b.a[1] - b.da[1]) * (boa[0] - b.da[0]); // >0: boa a sinistra
      assert.ok(lato === 'sinistra' ? c > 0 : c < 0, `direzione ${dir}`);
    }
  }
});
test('corrente contraria di 1 nodo: da 6 a 5 nodi', () => {
  const p = { venti: [12, 20], angoli: [45, 180], v: [[6, 6], [6, 6]] };
  const r = calc({ arrivo: lontano(225, 5), barca: { polare: p, k: 0 }, condizioni: { ...V, corrente: { nodi: 1, verso: 45 } } });
  vicino(r.ore, 1, 2e-3);
});
test('corrente di lato: la prua si corregge e la rotta sul fondo resta giusta', () => {
  const r = calc({ arrivo: lontano(225, 7), condizioni: { ...V, corrente: { nodi: 1, verso: 135 } } });
  vicino(r.bordi[0].fondo, 225, 0.01); assert.ok(M.diff(r.bordi[0].prua, 225) > 5);
});
test('onde di 1,5 m contrarie: meno 13 per cento', () => {
  vicino(M.effettoOnde({ altezza: 1.5, da: 270 }, 270), 0.87, 1e-9);
  vicino(M.effettoOnde({ altezza: 1.5, da: 270 }, 0), 0.98, 1e-9);
  vicino(M.effettoOnde({ altezza: 1.5, da: 270 }, 90), 1.04, 1e-9);
});
test('scarroccio: 20 gradi di inclinazione a 6 nodi con K 10', () => {
  vicino(M.inclinazione(45, 12), 20, 1e-9); vicino(M.scarroccio(10, 45, 12, 6), 5.56, 0.01);
});
test('con lo scarroccio di bolina si impiega di più', () => {
  const a = calc({ arrivo: lontano(315, 8) }), b = calc({ arrivo: lontano(315, 8), barca: { k: 10 } });
  assert.ok(b.ore > a.ore * 1.05); vicino(b.bordi[0].scarroccio, 5.56, 0.7);
});
test('tempi di manovra per vento, tipo di barca e correzione', () => {
  const amb = { vento: 12, ventoDa: 0 }, b: M.Barca = { categoria: 'crocieraRegata' };
  vicino(M.costoManovra(b, amb, 45, 1, 45, -1).ore * 3600, 21, 1e-6);
  assert.equal(M.costoManovra(b, amb, 150, 1, 150, -1).tipo, 'strambata');
  vicino(M.costoManovra({ categoria: 'crociera', corrVirata: 50 }, amb, 45, 1, 45, -1).ore * 3600, 21 * 1.4 * 1.5, 1e-6);
});
test('in poppa non sceglie una strada peggiore di quella diritta', () => {
  const r = calc({ arrivo: lontano(135, 10) });
  const vmgMax = Math.max(...Array.from({ length: 91 }, (_, i) => 90 + i).map(a => -Math.cos(a * Math.PI / 180) * M.velocitaPolare(M.POLARE, a, 12)));
  assert.ok(r.ore <= 10 / 5.3 + 1e-3 && r.ore >= 10 / vmgMax - 0.02, String(r.ore));
});
test('se il vento gira, conviene andare prima verso il lato da cui girerà', () => {
  // da 0 gradi gira a destra (verso est): il primo bordo va a destra
  const r = calc({ arrivo: [0, 12], condizioni: { vento: 12, ventoDa: 0, rotazione: 15 } });
  assert.ok(r.bordi[0].a[0] > r.bordi[0].da[0], 'primo bordo verso est');
  const s = calc({ arrivo: [0, 12], condizioni: { vento: 12, ventoDa: 0, rotazione: -15 } });
  assert.ok(s.bordi[0].a[0] < s.bordi[0].da[0], 'primo bordo verso ovest');
  vicino(r.ore, s.ore, 0.03);
});
test('ruotare tutto il problema non cambia il tempo', () => {
  const t = [0, 37, 118, 251].map(g => calc({ arrivo: lontano(g + 10, 9), condizioni: { vento: 14, ventoDa: g } }).ore);
  for (const x of t) vicino(x, t[0], 0.01);
});
test('senza vento dice che non può calcolare', () => assert.ok('errore' in prova({ arrivo: [0, 5], condizioni: { vento: 0, ventoDa: 0 } })));
test('regata lunga: resta veloce', () => {
  const t = Date.now(); const r = calc({ arrivo: lontano(320, 90), condizioni: { ...V, rotazione: 5 } });
  assert.ok(r.ore > 0); console.log('90 miglia, vento che gira:', Date.now() - t, 'ms', r.bordi.length, 'bordi', r.ore.toFixed(2), 'ore');
});

test('con lo scarroccio non fa virate inutili: una sola prima della boa', () => {
  const r = calc({ boe: [{ p: [-5.657, 5.657], lato: 'sinistra' }], arrivo: [-10.607, 0.707], barca: { k: 10 }, condizioni: { vento: 12, ventoDa: 315 } });
  assert.equal(r.bordi.filter(b => b.manovra === 'virata').length, 1);
});

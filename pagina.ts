import type * as T from './motore.ts';
import { POLARE } from './motore.ts';
import * as L from 'leaflet';
import { telefono } from './telefono.ts';
import { creaMappa, datiTerra, impostaFondale, liberaNomi } from './mappa.ts';
declare const TESTO_MOTORE: string, WEB: boolean;

type Geo = [number, number]; // lat, lon
interface Stato {
  partenza: Geo; arrivo: Geo; boe: { p: Geo; lato: 'sinistra' | 'dritta'; nome?: string }[]; versione?: number;
  ora: string; vento: number; ventoDa: number; rotazione: number;
  corrente: number; correnteVerso: number; onde: number; ondeDa: number;
  k: number; spi: boolean; resa: number; corrVirata: number; corrStrambata: number; minBordo: number; polare: number[][];
  zone: { p: Geo; r: number }[]; pescaggio: number; margineFondo: number; margineCosta: number;
}
type Percorso = Pick<Stato, 'partenza' | 'arrivo' | 'boe'>;
const PERCORSI: [string, Percorso][] = [
  ['Castellammare, Capri, Li Galli e ritorno', { partenza: [40.705, 14.462], arrivo: [40.705, 14.462], boe: [{ p: [40.55, 14.235], lato: 'sinistra', nome: 'Capri' }, { p: [40.5807, 14.4328], lato: 'sinistra', nome: 'Li Galli' }] }],
  ['Livorno, Gorgona, Elba', { partenza: [43.535, 10.262], arrivo: [42.835, 10.33], boe: [{ p: [43.43, 9.9], lato: 'sinistra', nome: 'Gorgona' }] }]
];
const ESEMPIO: Stato = {
  ...PERCORSI[0][1], versione: 3,
  zone: [], pescaggio: 2.1, margineFondo: 3, margineCosta: 0.1,
  ora: '10:00', vento: 12, ventoDa: 240, rotazione: 0, corrente: 0, correnteVerso: 90, onde: 0, ondeDa: 240,
  k: 10, spi: false, resa: 100, corrVirata: 0, corrStrambata: 0, minBordo: 5, polare: POLARE.v.map(r => r.slice())
};
const $ = (id: string) => document.getElementById(id)!;
const copia = <X,>(x: X): X => JSON.parse(JSON.stringify(x));
const it = (n: number, d = 1) => n.toFixed(d).replace('.', ',');
const gradi = (n: number) => `${Math.round(n) % 360}°`;
const CHIAVE = 'prova-rotta-2';

let S: Stato = copia(ESEMPIO), strumento = 'sposta', rotta: T.Rotta | null = null, linea: Geo[][] = [], richiesta = 0;

// --- coordinate
const unaCoord = (v: number, pos: string, neg: string) => {
  const m = Math.round(Math.abs(v) * 600) / 10; // minuti con un decimale
  return `${Math.floor(m / 60)}°${it(m % 60).padStart(4, '0')}' ${v < 0 ? neg : pos}`;
};
const scrivi = (g: Geo) => `${unaCoord(g[0], 'N', 'S')}  ${unaCoord(g[1], 'E', 'O')}`;
function leggi(t: string): Geo | null {
  const u = t.toUpperCase().replace(/W/g, 'O');
  const m = [...u.matchAll(/(-?\d+(?:[.,]\d+)?)\s*°?\s*(?:(\d+(?:[.,]\d+)?)\s*['′’]?)?\s*([NSEO])/g)];
  let c: number[] = [];
  if (m.length === 2) c = m.map(x => {
    const v = parseFloat(x[1].replace(',', '.')) + (x[2] ? parseFloat(x[2].replace(',', '.')) / 60 : 0);
    return /[SO]/.test(x[3]) ? -v : v;
  });
  else { const n = u.match(/-?\d+\.\d+|-?\d+/g); if (n && n.length === 2) c = n.map(Number); }
  return c.length === 2 && c.every(Number.isFinite) && Math.abs(c[0]) <= 75 && Math.abs(c[1]) <= 180 ? [c[0], c[1]] : null;
}

// --- calcolo in un processo a parte, così la pagina non si blocca
let operaio: Worker | null = null;
async function calcola(largo = 1) {
  const id = ++richiesta, tutti = [S.partenza, S.arrivo, ...S.boe.map(b => b.p)];
  operaio?.terminate(); operaio = null;
  $('riassunto').textContent = 'Calcolo in corso…'; $('stato').hidden = false;
  const lat = tutti.map(p => p[0]), lon = tutti.map(p => p[1]);
  const C: Geo = [(Math.min(...lat) + Math.max(...lat)) / 2, S.partenza[1]], k = Math.cos(C[0] * Math.PI / 180);
  const piano = (la: number, lo: number): T.Punto => [(lo - S.partenza[1]) * 60 * k, (la - S.partenza[0]) * 60];
  const P0 = S.partenza.slice() as Geo, geo = (p: T.Punto): Geo => [P0[0] + p[1] / 60, P0[1] + p[0] / 60 / k];
  const xy = tutti.map(p => piano(p[0], p[1])), xs = xy.map(p => p[0]), ys = xy.map(p => p[1]);
  const bordo = largo * Math.max(9, 0.5 * Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)));
  const box: [number, number, number, number] = [Math.min(...xs) - bordo, Math.min(...ys) - bordo, Math.max(...xs) + bordo, Math.max(...ys) + bordo];
  const avvisi: string[] = []; let terra: T.Terra | undefined;
  try {
    const so = geo([box[0], box[1]]), ne = geo([box[2], box[3]]), d = await datiTerra(so[1], so[0], ne[1], ne[0], piano);
    if (id !== richiesta) return;
    if (d.fuori) avvisi.push('Una parte del percorso è fuori dalla nostra mappa: lì la costa non è controllata.');
    if (d.senza) avvisi.push('In una parte di questa zona i fondali non ci sono ancora: lì viene evitata solo la terra.');
    terra = { box, anelli: d.anelli, linee: d.linee, margine: S.margineCosta, fondali: d.fondali, fondaleMin: S.pescaggio + S.margineFondo, zone: S.zone.map(z => ({ p: piano(z.p[0], z.p[1]), r: z.r })) };
  } catch { if (id !== richiesta) return; avvisi.push('Non riesco a caricare la costa: la rotta NON tiene conto della terra. Ricarica la pagina.'); }
  const dati: T.Dati = {
    partenza: xy[0], arrivo: xy[1], boe: S.boe.map((b, i) => ({ p: xy[i + 2], lato: b.lato })),
    barca: { polare: { ...POLARE, v: S.polare }, k: S.k, spi: S.spi, resa: S.resa, corrVirata: S.corrVirata, corrStrambata: S.corrStrambata },
    condizioni: { vento: S.vento, ventoDa: S.ventoDa, rotazione: S.rotazione,
      corrente: S.corrente ? { nodi: S.corrente, verso: S.correnteVerso } : undefined,
      onde: S.onde ? { altezza: S.onde, da: S.ondeDa } : undefined },
    minBordo: S.minBordo, terra
  };
  const fine = (r: T.Esito) => { if (id !== richiesta) return;
    // se la strada passa fuori dall'area controllata, riprova con un'area più grande
    if ('errore' in r && /via mare/.test(r.errore) && largo < 5) { calcola(largo * 2.4); return; }
    if (!('errore' in r)) { r.avvisi.unshift(...avvisi); linea = r.bordi.map(b => [geo(b.da), geo(b.a)]); } mostra(r); };
  const guasto = () => fine({ errore: 'Il calcolo si è interrotto. Cambia un dato per riprovare.' });
  try {
    operaio = new Worker(URL.createObjectURL(new Blob([TESTO_MOTORE + ';onmessage=e=>postMessage(Motore.calcola(e.data))'], { type: 'text/javascript' })));
    operaio.onmessage = e => fine(e.data); operaio.onerror = guasto; operaio.postMessage(dati);
  } catch { setTimeout(() => { try { fine((window as any).Motore.calcola(dati)); } catch { guasto(); } }, 20); }
}
let attesa = 0;
function cambiato(ridisegna = true) {
  rotta = null; linea = []; if (ridisegna) disegna();
  try { localStorage.setItem(CHIAVE, JSON.stringify(S)); } catch { /* senza memoria funziona lo stesso */ }
  clearTimeout(attesa); attesa = window.setTimeout(() => calcola(), 250);
}

// --- risultato
interface Gruppo { b: T.Bordo[]; fine: string }
const nomeBoa = (i: number) => S.boe[i]?.nome || (S.boe.length > 1 ? 'boa ' + (i + 1) : 'boa');
function gruppi(r: T.Rotta): Gruppo[] {
  const g: Gruppo[] = [];
  let boa = 0;
  for (const b of r.bordi) {
    const u = g.at(-1), prec = u?.b.at(-1);
    if (u && prec && prec.mure === b.mure && !(prec.boa! >= 0) && Math.abs(((b.prua - u.b[0].prua + 540) % 360) - 180) <= 5) u.b.push(b); else g.push({ b: [b], fine: '' });
  }
  for (const x of g) {
    const u = x.b.at(-1)!, m = u.manovra === 'virata' ? 'virata' : u.manovra === 'strambata' ? 'strambata' : '';
    x.fine = u.arrivo ? 'arrivo' : u.boa! >= 0 ? `${nomeBoa(boa++)} ${m ? 'e ' + m : 'senza manovra'}` : m || 'cambio di rotta';
  }
  return g;
}
const orario = (ore: number) => {
  const [h, m] = S.ora.split(':').map(Number), t = Math.round(h * 60 + m + ore * 60), g = Math.floor(t / 1440);
  return `${String(Math.floor(t / 60) % 24).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}${g ? ` +${g}g` : ''}`;
};
const durata = (ore: number) => { const m = Math.round(ore * 60); return m < 1 ? 'meno di 1 min' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`; };
const andatura = (a: number) => a < 56 ? 'bolina' : a < 80 ? 'bolina larga' : a < 100 ? 'traverso' : a < 160 ? 'lasco' : 'poppa';
function mostra(r: T.Esito) {
  $('stato').hidden = true;
  $('bordi').replaceChildren(); $('avvisi').textContent = '';
  if ('errore' in r) { rotta = null; linea = []; $('arrivo').textContent = '–'; $('riassunto').textContent = ''; $('avvisi').textContent = r.errore; return disegna(); }
  rotta = r;
  const man = r.bordi.filter(b => b.manovra).length;
  $('arrivo').textContent = orario(r.ore);
  $('riassunto').innerHTML = `<b>${durata(r.ore)}</b><br><span class="dim">${it(r.miglia)} miglia, ${man === 1 ? '1 manovra' : man + ' manovre'}</span>`;
  $('avvisi').textContent = r.avvisi.join(' ');
  $('bordi').innerHTML = gruppi(r).map(g => {
    const a = g.b[0], z = g.b.at(-1)!, ore = g.b.reduce((s, b) => s + b.ore, 0), mg = g.b.reduce((s, b) => s + b.miglia, 0);
    const c = a.mure > 0 ? 'dritta' : 'sin';
    const gira = Math.round(a.prua) !== Math.round(z.pruaFine) && Math.abs(a.prua - z.pruaFine) > 1.5;
    return `<div class="bordo"><span class="num ora">${orario(a.inizio)}</span><svg width="34" height="6" aria-hidden="true"><path d="M3 3H31" stroke="var(--${c})" stroke-width="5" stroke-linecap="round"${a.mure > 0 ? '' : ' stroke-dasharray="8 8"'}/></svg><span><span class="num prua">${gradi(a.prua)}${gira ? ' → ' + gradi(z.pruaFine) : ''}</span> mure a ${a.mure > 0 ? 'dritta' : 'sinistra'}</span><span>${durata(ore)}</span><span class="sotto">${andatura(a.angolo)} a ${it(a.velocita)} nodi, ${it(mg)} miglia, scarroccio ${it(a.scarroccio)}°. Alla fine: ${g.fine}.${ore * 60 < S.minBordo - 0.01 && /virata|strambata/.test(g.fine) ? ' <b>Bordo più corto del minimo.</b>' : ''}</span></div>`;
  }).join('');
  disegna();
}

// --- mappa
const mappa = creaMappa($('carta')), sopra = L.layerGroup().addTo(mappa);
const chiuso = () => [S.partenza, S.arrivo, ...S.boe.map(b => b.p), ...linea.flat()];
function adatta() { mappa.invalidateSize(); mappa.fitBounds(L.latLngBounds(chiuso()), { padding: [48, 48], maxZoom: 14, animate: false }); }
const targhetta = (classe: string, dentro: string) => L.divIcon({ className: classe, html: dentro, iconSize: [44, 44], iconAnchor: [22, 22] });
function disegna() {
  sopra.clearLayers(); liberaNomi([S.partenza, S.arrivo, ...S.boe.map(b => b.p)]); impostaFondale(S.pescaggio + S.margineFondo);
  S.zone.forEach((z, i) => {
    const c = L.circle(z.p, { radius: z.r * 1852, className: 'zona' }).addTo(sopra);
    L.marker(z.p, { draggable: true, title: `Zona ${i + 1}`, icon: targhetta('segno', '<i class="q-zona"></i>') }).addTo(sopra)
      .on('drag', e => c.setLatLng((e as L.LeafletMouseEvent).latlng)).on('dragend', e => { const q = e.target.getLatLng(); z.p = [q.lat, q.lng]; cambiato(); });
  });
  if (rotta) rotta.bordi.forEach((b, i) => {
    L.polyline(linea[i], { className: 'filo-sotto', interactive: false }).addTo(sopra);
    L.polyline(linea[i], { className: 'filo ' + (b.mure > 0 ? 'dritta' : 'sin'), interactive: false }).addTo(sopra);
  });
  if (rotta) rotta.bordi.forEach((b, i) => { if (b.manovra && !(b.boa! >= 0)) L.marker(linea[i][1], { interactive: false, keyboard: false, icon: targhetta('giro', `<i></i><b>${orario(b.inizio + b.ore)}</b>`) }).addTo(sopra); });
  const punto = (g: Geo, id: string, nome: string, q: string) => L.marker(g, { draggable: true, title: nome, zIndexOffset: 500, icon: targhetta('segno', `<i class="${q}"></i><b>${nome}</b>`) }).addTo(sopra)
    .on('dragend', e => { const p = e.target.getLatLng(); mettiPunto(id, [p.lat, p.lng]); pannello(); cambiato(); });
  S.boe.forEach((b, i) => punto(b.p, 'b' + i, b.nome || (S.boe.length > 1 ? 'Boa ' + (i + 1) : 'Boa'), 'q-boa'));
  const pp = () => punto(S.partenza, 'partenza', 'Partenza', 'q-partenza'); punto(S.arrivo, 'arrivo', Math.abs(S.arrivo[0] - S.partenza[0]) + Math.abs(S.arrivo[1] - S.partenza[1]) < 1e-3 ? ' ' : 'Arrivo', 'q-arrivo'); pp();
  $('vento-mappa').innerHTML = `<svg viewBox="-24 -24 48 48" width="48" height="48" aria-hidden="true"><path transform="rotate(${S.ventoDa})" d="M0 -18V18M0 18l-8 -10M0 18l8 -10" stroke="var(--blu)" stroke-width="4" stroke-linecap="round" fill="none"/></svg><b>${it(S.vento, 0)} nodi</b>`;
}
const mettiPunto = (id: string, g: Geo) => { if (id === 'partenza') S.partenza = g; else if (id === 'arrivo') S.arrivo = g; else { const b = S.boe[+id.slice(1)]; b.p = g; delete b.nome; } };
mappa.on('click', e => {
  if (strumento === 'sposta') return;
  const g: Geo = [e.latlng.lat, e.latlng.lng];
  if (strumento === 'boa') S.boe.push({ p: g, lato: 'sinistra' }); else if (strumento === 'zona') { S.zone.push({ p: g, r: 0.5 }); aperti.add('d-mappa'); } else mettiPunto(strumento, g);
  strumento = 'sposta'; barra(); pannello(); cambiato();
});

function barra() {
  const t: [string, string][] = [['partenza', 'Partenza'], ['boa', 'Aggiungi boa'], ['arrivo', 'Arrivo'], ['zona', 'Zona da evitare']];
  $('strumenti').innerHTML = t.map(([k, n]) => `<button type="button" id="st-${k}" aria-pressed="${strumento === k}">${n}</button>`).join('') + '<button type="button" id="st-adatta">Vedi tutto</button>';
  t.forEach(([k]) => $('st-' + k).onclick = () => { strumento = strumento === k ? 'sposta' : k; barra(); });
  $('st-adatta').onclick = adatta; $('carta').classList.toggle('mira', strumento !== 'sposta');
  $('aiuto').textContent = strumento === 'sposta' ? 'Trascina un punto per spostarlo. Verde: mure a dritta. Rosso tratteggiato: mure a sinistra. In rosa i fondali troppo bassi per la tua barca.' : 'Tocca la mappa dove vuoi metterlo.';
}

// --- dati
type Num = 'pescaggio' | 'margineFondo' | 'margineCosta' | 'vento' | 'ventoDa' | 'rotazione' | 'corrente' | 'correnteVerso' | 'onde' | 'ondeDa' | 'k' | 'resa' | 'corrVirata' | 'corrStrambata' | 'minBordo';
const numero = (k: Num, nome: string, min: number, max: number, passo = 1) => `<label for="f-${k}">${nome}<input type="number" inputmode="decimal" id="f-${k}" data-n="${k}" min="${min}" max="${max}" step="${passo}" value="${S[k]}"></label>`;
const cursore = (k: Num, nome: string, min: number, max: number, unita: string) => `<label class="largo" for="f-${k}"><span>${nome}: <b id="v-${k}" style="color:var(--ink);font-size:18px">${S[k]}${unita}</b></span><input type="range" id="f-${k}" data-n="${k}" data-u="${unita}" min="${min}" max="${max}" step="1" value="${S[k]}"></label>`;
const aperti = new Set<string>();
const gruppo = (id: string, nome: string, dentro: string) => `<details id="${id}"${aperti.has(id) ? ' open' : ''}><summary>${nome}</summary><div class="campi">${dentro}</div></details>`;
function pannello() {
  const el = $('pannello');
  el.innerHTML = `<h2>Vento</h2><div class="campi" style="margin-bottom:14px">${cursore('vento', 'Forza', 2, 30, ' nodi')}${cursore('ventoDa', 'Direzione da cui arriva', 0, 359, '°')}${numero('rotazione', 'Gira di gradi ogni ora', -30, 30)}<label for="f-ora">Ora di partenza<input type="time" id="f-ora" value="${S.ora}"></label></div>`
    + `<h2>Percorso</h2><div class="campi"><label class="largo" for="f-pronto">Percorsi pronti<select id="f-pronto"><option value="">Scegli…</option>${PERCORSI.map((p, i) => `<option value="${i}">${p[0]}</option>`).join('')}</select></label><label class="largo" for="g-partenza">Partenza<input type="text" id="g-partenza" data-g="partenza" value="${scrivi(S.partenza)}"></label></div>`
    + S.boe.map((b, i) => `<div class="boa"><label for="g-b${i}">${b.nome || 'Boa ' + (i + 1)}<input type="text" id="g-b${i}" data-g="b${i}" value="${scrivi(b.p)}"></label><label for="lato-${i}">Da lasciare<select id="lato-${i}"><option value="sinistra"${b.lato === 'sinistra' ? ' selected' : ''}>a sinistra</option><option value="dritta"${b.lato === 'dritta' ? ' selected' : ''}>a dritta</option></select></label><button type="button" id="via-${i}" aria-label="Togli la boa ${i + 1}">×</button></div>`).join('')
    + `<div class="campi" style="margin:10px 0 14px"><label class="largo" for="g-arrivo">Arrivo<input type="text" id="g-arrivo" data-g="arrivo" value="${scrivi(S.arrivo)}"></label></div>`
    + gruppo('d-mappa', 'Costa, fondali e zone', numero('pescaggio', 'Pescaggio, metri', 0.3, 6, 0.1) + numero('margineFondo', 'Acqua in più sotto, metri', 0, 20, 0.5) + numero('margineCosta', 'Distanza dalla costa, miglia', 0.03, 3, 0.01)
      + S.zone.map((z, i) => `<div class="largo boa zona-riga"><label for="z-${i}">Zona ${i + 1}, raggio in miglia<input type="number" inputmode="decimal" id="z-${i}" min="0.05" max="30" step="0.1" value="${z.r}"></label><button type="button" id="viaz-${i}" aria-label="Togli la zona ${i + 1}">×</button></div>`).join(''))
    + gruppo('d-mare', 'Corrente e onde', numero('corrente', 'Corrente, nodi', 0, 5, 0.1) + numero('correnteVerso', 'Va verso, gradi', 0, 359) + numero('onde', 'Altezza onde, metri', 0, 4, 0.1) + numero('ondeDa', 'Onde da, gradi', 0, 359))
    + gruppo('d-barca', 'Barca e manovre', `<p class="largo dim">Crociera-regata di 11-12 m. I numeri sono di esempio: correggili con quelli della tua barca.</p>${cursore('corrVirata', 'Correzione tempo di virata', -50, 100, '%')}${cursore('corrStrambata', 'Correzione tempo di strambata', -50, 100, '%')}${numero('resa', 'Resa equipaggio, %', 50, 110)}${numero('minBordo', 'Bordo minimo, minuti', 0, 30)}${numero('k', 'Scarroccio, valore K', 0, 20, 0.5)}<label class="riga" for="f-spi" style="display:flex"><input type="checkbox" id="f-spi"${S.spi ? ' checked' : ''}> Spinnaker</label>`)
    + gruppo('d-polare', 'Velocità della barca (polare)', `<table class="largo"><thead><tr><th>Angolo</th>${POLARE.venti.map(v => `<th>${v} nodi</th>`).join('')}</tr></thead><tbody>${S.polare.map((r, i) => `<tr><td>${POLARE.angoli[i]}°</td>${r.map((v, j) => `<td><input type="number" inputmode="decimal" id="p-${i}-${j}" step="0.1" min="0" max="25" value="${v}" aria-label="Velocità a ${POLARE.angoli[i]} gradi con ${POLARE.venti[j]} nodi"></td>`).join('')}</tr>`).join('')}</tbody></table>`)
    + '<div class="barra" style="margin-top:14px"><button type="button" id="esempio">Torna all\'esempio</button></div>';
  el.querySelectorAll('details').forEach(d => d.addEventListener('toggle', () => { d.open ? aperti.add(d.id) : aperti.delete(d.id); }));
  $('esempio').onclick = () => { S = copia(ESEMPIO); pannello(); adatta(); cambiato(); };
  S.zone.forEach((_, i) => $('viaz-' + i).onclick = () => { S.zone.splice(i, 1); pannello(); cambiato(); });
  S.boe.forEach((_, i) => $('via-' + i).onclick = () => { S.boe.splice(i, 1); pannello(); cambiato(); });
}
$('pannello').addEventListener('input', e => {
  const t = e.target as HTMLInputElement, k = t.dataset.n as Num | undefined;
  const entro = (v: number) => Math.min(+t.max, Math.max(+t.min, v));
  if (k) {
    if (t.value === '' || !Number.isFinite(+t.value)) return;
    S[k] = entro(+t.value); if (t.dataset.u) $('v-' + k).textContent = S[k] + t.dataset.u;
  } else if (t.id === 'f-ora') { if (!t.value) return; S.ora = t.value; }
  else if (t.id === 'f-spi') S.spi = t.checked;
  else if (t.id.startsWith('lato-')) S.boe[+t.id.slice(5)].lato = t.value as 'sinistra' | 'dritta';
  else if (t.id.startsWith('z-')) { if (t.value === '') return; S.zone[+t.id.slice(2)].r = entro(+t.value); }
  else if (t.id.startsWith('p-')) { if (t.value === '') return; const [, i, j] = t.id.split('-').map(Number); S.polare[i][j] = entro(+t.value); }
  else return;
  cambiato();
});
$('pannello').addEventListener('change', e => {
  const t = e.target as HTMLInputElement;
  if (t.id === 'f-pronto') { if (t.value !== '') { Object.assign(S, copia(PERCORSI[+t.value][1])); pannello(); adatta(); cambiato(); } return; }
  if (t.dataset.n) t.value = String(S[t.dataset.n as Num]);
  if (!t.dataset.g) return;
  const g = leggi(t.value);
  if (!g) { t.setCustomValidity('Scrivi per esempio 43°50,0\' N 9°12,0\' E'); t.reportValidity(); t.setCustomValidity(''); return; }
  mettiPunto(t.dataset.g, g); t.value = scrivi(g); adatta(); cambiato();
});

function avvia(salvato?: Partial<Stato>) {
  let memoria: Partial<Stato> = {};
  try {
    memoria = JSON.parse(localStorage.getItem(CHIAVE) || 'null') ?? {};
    // dati della prima versione: si tengono solo se il percorso era stato cambiato
    const prima = JSON.parse(localStorage.getItem('prova-rotta-1') || 'null');
    if (!memoria.partenza && prima && JSON.stringify([prima.partenza, prima.arrivo]) !== '[[43.8333,9.2],[43.8451,8.9549]]') memoria = prima;
  } catch { /* si parte dall'esempio */ }
  S = { ...copia(ESEMPIO), versione: 0, ...memoria, ...(salvato || {}) };
  if (S.versione !== 3) Object.assign(S, copia(PERCORSI[0][1]), { versione: 3, ventoDa: 240 }); // nuovo percorso di esempio
  barra(); pannello(); adatta(); disegna(); calcola();
  const ro = new ResizeObserver(() => mappa.invalidateSize()); ro.observe($('carta'));
}
const caldo = (window as any).claude?.hot;
caldo?.snapshot?.(() => S);
if (WEB) telefono(mappa);
caldo?.ready ? caldo.ready(avvia) : avvia(caldo?.data);

// Nomi sulla mappa: città da GeoNames (CC BY 4.0) entro circa 12 km dal mare, isole principali.
import { createRequire } from 'node:module'; import { readFileSync, writeFileSync } from 'node:fs';
const req = createRequire(import.meta.url), { default: Pbf } = await import('pbf'); req.cache;
const dir = '/home/user/dati/citta/package/', src = readFileSync(dir + 'index.js', 'utf8').replace(/__dirname/g, JSON.stringify(dir));
const mod = { exports: {} }; new Function('require', 'module', src)(n => n === 'pbf' ? Pbf : req(n), mod);
const IT = { Genoa: 'Genova', Naples: 'Napoli', Venice: 'Venezia', Leghorn: 'Livorno', Rome: 'Roma', Syracuse: 'Siracusa', Trieste: 'Trieste', Barcelona: 'Barcellona', Valencia: 'Valencia', Marseille: 'Marsiglia', Nice: 'Nizza', Athens: 'Atene', Tunis: 'Tunisi', Algiers: 'Algeri', Tripoli: 'Tripoli', Alexandria: 'Alessandria', Rijeka: 'Fiume', Split: 'Spalato', Dubrovnik: 'Ragusa di Dalmazia', Milan: 'Milano', Turin: 'Torino', Florence: 'Firenze', Istanbul: 'Istanbul', Izmir: 'Smirne', 'İzmir': 'Smirne', Beirut: 'Beirut', Thessaloníki: 'Salonicco', Patra: 'Patrasso', Cartagena: 'Cartagena', Palma: 'Palma di Maiorca', Padova: 'Padova', Corfu: 'Corfù', Syracusa: 'Siracusa' };
delete IT.Dubrovnik;
const ind = JSON.parse(readFileSync('costa/indice.json', 'utf8'))[0], tess = {};
const tessera = k => tess[k] ??= ind.celle[k] === 2 ? JSON.parse(readFileSync(`costa/${k}.json`, 'utf8')) : [];
export const terra = (x, y) => {
  const a = -6 + 2 * Math.floor((x + 6) / 2), b = 30 + 2 * Math.floor((y - 30) / 2), k = `${a}_${b}`; if (ind.celle[k] !== 2) return !!ind.celle[k];
  const X = (x - a) * 1e4, Y = (y - b) * 1e4; let d = false;
  for (const r of tessera(k)) { const P = []; let u = 0, v = 0; for (let i = 0; i < r.length; i += 2) P.push([u += r[i], v += r[i + 1]]); for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > Y) !== (P[j][1] > Y) && X < (P[j][0] - P[i][0]) * (Y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) d = !d; }
  return d;
};
const vicinoMare = (x, y) => { for (const r of [0.02, 0.05, 0.09, 0.13]) for (let a = 0; a < 12; a++) if (!terra(x + r * 1.35 * Math.cos(a * Math.PI / 6), y + r * Math.sin(a * Math.PI / 6))) return true; return false; };
const v = mod.exports.filter(c => { const [x, y] = c.loc.coordinates; return x > -6 && x < 37 && y > 30 && y < 46.5; });
const c = v.filter(c => { const [x, y] = c.loc.coordinates; return c.population > 700000 || c.population > (c.country === 'IT' ? 1000 : 6000) && vicinoMare(x, y); }).sort((a, b) => b.population - a.population)
  .map(c => [IT[c.name] ?? c.name, +c.loc.coordinates[0].toFixed(3), +c.loc.coordinates[1].toFixed(3), c.population, c.country === 'IT' ? 1 : 0]);
const isole = [['Elba', 10.25, 42.78], ['Capraia', 9.82, 43.04], ['Gorgona', 9.9, 43.43], ['Pianosa', 10.08, 42.585], ['Montecristo', 10.31, 42.33], ['Giglio', 10.9, 42.36], ['Giannutri', 11.1, 42.255], ['Giraglia', 9.4058, 43.0255], ['Corsica', 9.1, 42.2], ['Sardegna', 9.0, 40.1], ['Sicilia', 14.2, 37.6], ['Capri', 14.23, 40.55], ['Li Galli', 14.4328, 40.5807], ['Ischia', 13.9, 40.73], ['Procida', 14.02, 40.76], ['Ponza', 12.96, 40.9], ['Ventotene', 13.425, 40.795], ['Ustica', 13.18, 38.705], ['Stromboli', 15.213, 38.79], ['Lipari', 14.94, 38.48], ['Salina', 14.84, 38.56], ['Vulcano', 14.97, 38.4], ['Filicudi', 14.565, 38.57], ['Alicudi', 14.355, 38.545], ['Panarea', 15.065, 38.637], ['Favignana', 12.32, 37.93], ['Marettimo', 12.06, 37.97], ['Pantelleria', 12.0, 36.79], ['Lampedusa', 12.6, 35.51], ['Malta', 14.42, 35.88], ['Asinara', 8.28, 41.06], ['La Maddalena', 9.41, 41.23], ['Caprera', 9.47, 41.21], ['Maiorca', 3.0, 39.62], ['Minorca', 4.1, 39.96], ['Ibiza', 1.43, 39.0], ['Formentera', 1.45, 38.69], ['Creta', 24.9, 35.2], ['Cipro', 33.1, 34.95], ['Rodi', 27.95, 36.2], ['Zante', 20.8, 37.8], ['Cefalonia', 20.55, 38.2], ['Eubea', 23.8, 38.6], ['Lesina', 16.6, 43.15], ['Lissa', 16.13, 43.04], ['Cherso', 14.4, 44.85], ['Palmarola', 12.86, 40.935], ['Gallinara', 8.226, 44.0255], ['Palmaria', 9.844, 44.043], ['Tavolara', 9.71, 40.905]];
const cerca = i => { if (i[0] === 'Li Galli') return i; for (let r = 0; r < 0.05; r += 0.002) for (let a = 0; a < 16; a++) { const x = i[1] + r * Math.cos(a * Math.PI / 8), y = i[2] + r * Math.sin(a * Math.PI / 8); if (terra(x, y)) return [i[0], +x.toFixed(4), +y.toFixed(4)]; } return i; };
const buone = isole.map(cerca).filter(i => i[0] === 'Li Galli' || terra(i[1], i[2]) || (console.log('isola fuori terra:', i[0]), false));
writeFileSync('costa/luoghi.json', '[\n' + [...buone.map(i => [...i, -1, 0]), ...c].map(x => JSON.stringify(x)).join(',\n') + '\n]');
console.log(c.length, 'città', buone.length, 'isole', c.filter(x => x[4]).slice(0, 40).map(x => x[0]).join(', '), '|', c.slice(0, 40).map(x => x[0]).join(', '));

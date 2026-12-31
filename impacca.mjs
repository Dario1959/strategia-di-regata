// Riunisce i dati della mappa in pochi file: costa.json e un file di fondali ogni 4x4 gradi. Uscita: sito/
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
const J = f => JSON.parse(readFileSync(f, 'utf8')), righe = a => '[\n' + a.map(x => JSON.stringify(x)).join(',\n') + '\n]';
rmSync('sito', { recursive: true, force: true }); mkdirSync('sito');
const ind = J('costa/indice.json')[0], [con, vuoti] = J('fondali/indice.json');
const blocco = k => { const [x, y] = k.split('_').map(Number); return `${-6 + 4 * Math.floor((x + 6) / 4)}_${30 + 4 * Math.floor((y - 30) / 4)}`; }, B = {};
for (const k of con) (B[blocco(k)] ??= []).push([k, J(`fondali/${k}.json`)[0].z]);
for (const b in B) writeFileSync(`sito/fondali_${b}.json`, righe(B[b]));
writeFileSync('sito/costa.json', righe([{ box: ind.box, celle: ind.celle, conFondali: con, senzaMare: vuoti }, J('costa/generale.json'), J('costa/luoghi.json'), ...Object.keys(ind.celle).filter(k => ind.celle[k] === 2).map(k => [k, J(`costa/${k}.json`)])]));
// dentro la pagina: la costa e i fondali dei mari italiani
const italiani = ['6_38', '6_42', '10_34', '10_38', '10_42', '14_34', '14_38', '14_42', '18_38'].map(b => `fondali_${b}.json`);
const pezzi = ['costa.json', ...italiani].map(f => `<script type="application/json" id="${f}">${readFileSync('sito/' + f, 'utf8').replace(/</g, '\\u003c')}</script>`).join('\n');
writeFileSync('sito/index.html', readFileSync('index.html', 'utf8').replace('<!--DATI-->', () => pezzi));
for (const f of ['costa.json', ...italiani]) rmSync('sito/' + f);

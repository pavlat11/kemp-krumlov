/* Kontrola, že cena rezervace vychází v prohlížeči (js/cenik.js, KKR.cenaRez) stejně jako na serveru (api/cena.php).
   Vygeneruje stovky náhodných rezervací (pevné semínko), spočítá je v JS i v PHP a porovná.
   Použití: node nastroje/test-ceny.js [test]   (test = složka test/) – spouští se i v GitHub Actions před nasazením. */
const vm = require('vm'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const koren = path.join(__dirname, '..', process.argv.includes('test') ? 'test' : '');
let chyb = 0;
function nactiJS(nast) {
  const store = new Map(); if (nast) store.set('kkt.rez.nast', JSON.stringify(nast));
  const ls = { getItem: k => store.has(k) ? store.get(k) : null, setItem: (k, v) => store.set(k, String(v)), removeItem: k => store.delete(k), key: i => [...store.keys()][i], get length() { return store.size } };
  const el = () => ({ style: {}, setAttribute() {}, appendChild() {} });
  const ctx = { console, localStorage: ls, setTimeout, clearTimeout, addEventListener() {}, dispatchEvent() {}, CustomEvent: function () {}, navigator: {},
    location: { href: 'http://x/', pathname: '/', search: '', protocol: 'http:' },
    document: { addEventListener() {}, getElementById() { return null }, querySelector() { return null }, querySelectorAll() { return [] }, createElement: el,
      documentElement: { lang: 'cs', classList: { add() {}, remove() {}, contains() { return false } } }, currentScript: null, readyState: 'loading' } };
  ctx.window = ctx; ctx.self = ctx; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(koren, 'js/cenik.js'), 'utf8'), ctx);
  return ctx;
}
/* 1) výchozí ceník v api/cenik-vychozi.json musí odpovídat js/cenik.js */
{
  const s = fs.readFileSync(path.join(koren, 'js/cenik.js'), 'utf8'), i = s.indexOf('var VYCHOZI='); let d = 0, j = s.indexOf('{', i);
  for (let k = j; k < s.length; k++) { if (s[k] === '{') d++; else if (s[k] === '}') { d--; if (!d) { j = k; break } } }
  const V = Function('return (' + s.slice(s.indexOf('{', i), j + 1) + ')')();
  const J = JSON.parse(fs.readFileSync(path.join(koren, 'api/cenik-vychozi.json'), 'utf8'));
  if (JSON.stringify(V) !== JSON.stringify(J)) { console.error('✗ api/cenik-vychozi.json neodpovídá výchozímu ceníku v js/cenik.js (node nastroje/cenik-vychozi.js js/cenik.js api/cenik-vychozi.json)'); chyb++ }
  else console.log('✓ výchozí ceník: JS a server stejný');
}
/* 2) náhodné rezervace */
let sem = 12345; const rnd = n => { sem = (sem * 1103515245 + 12345) % 2147483648; return sem % n };
const pick = a => a[rnd(a.length)];
function den(rok, m, d) { return rok + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0') }
function pridej(s, n) { const t = new Date(s + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10) }
const lode = ['kanoe', 'raft4', 'raft6', 'raft8', 'baraka'], mista = ['chatka-1', 'chatka-7', 'chatka-21', 'podsad-3', 'podsad-11', 'teepee-1'], dop = ['dop1', 'dop2', 'dop3', 'dop5', 'dop7', 'dop9', 'kemp'];
const rez = [];
for (let i = 0; i < 400; i++) {
  const od = den(2027, 4 + rnd(7), 1 + rnd(28)), r = { od, do: pridej(od, rnd(8)), osoby: { dosp: rnd(7), dite: rnd(3), zak: rnd(2) ? 0 : rnd(4) } };
  r.mista = [...new Set(Array.from({ length: rnd(3) }, () => pick(mista)))];
  if (rnd(3) === 0) r.dalsi = { stan: rnd(3), karavan: rnd(2) };
  if (rnd(2)) r.doplnky = { auto: rnd(3), pes: rnd(2), elek: rnd(2), moto: rnd(2) };
  if (rnd(2)) { const k = {}; for (let j = 0; j <= rnd(3); j++) k[pick(lode)] = 1 + rnd(12); r.lode = { den: pridej(od, rnd(3)), dni: 1 + rnd(4), kusy: k, odkud: pick(dop), kam: 'dop7' } }
  if (rnd(3) === 0) r.doprava = { misto: pick(dop), osob: 1 + rnd(20) };
  if (rnd(5) === 0) r.vyzved = { misto: pick(dop), osob: 1 + rnd(10) };
  if (rnd(8) === 0 && r.do > r.od) { const m = pridej(r.od, 1); if (m < r.do) r.casti = [[r.od, m], [m, r.do]] }
  rez.push(r);
}
for (const nast of [{ doplnky: true }, { doplnky: false }]) {
  const C = nactiJS(nast), js = rez.map(r => Math.round(C.KKR.cenaRez(JSON.parse(JSON.stringify(r)))));
  const tmp = path.join(require('os').tmpdir(), 'kk-ceny.json'); fs.writeFileSync(tmp, JSON.stringify({ nast, rez }));
  const php = JSON.parse(execFileSync('php', [path.join(__dirname, 'test-ceny.php'), path.join(koren, 'api'), tmp], { encoding: 'utf8' }));
  let zle = 0;
  rez.forEach((r, i) => { if (js[i] !== php[i]) { if (zle < 5) console.error('✗ ' + JSON.stringify(r) + '\n   JS ' + js[i] + ' Kč, server ' + php[i] + ' Kč'); zle++ } });
  if (zle) { console.error('✗ cena (doplňky ' + (nast.doplnky ? 'zap' : 'vyp') + '): ' + zle + ' z ' + rez.length + ' rezervací nesedí'); chyb++ }
  else console.log('✓ cena (doplňky ' + (nast.doplnky ? 'zap' : 'vyp') + '): ' + rez.length + ' rezervací sedí');
}
process.exit(chyb ? 1 : 0);

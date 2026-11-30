/* Vytáhne výchozí šablony e-mailů (KKR.SABL_VYCH) a kontakty z js/cenik.js do api/sablony-vychozi.json,
   aby je server skládal stejně jako prohlížeč.  Použití: node nastroje/sablony-export.js [test]
   Kontrola (GitHub Actions): node nastroje/sablony-export.js test --kontrola  → chyba, když JSON nesedí */
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2), koren = path.join(__dirname, '..', args.includes('test') ? 'test' : '');
const js = fs.readFileSync(path.join(koren, 'js/cenik.js'), 'utf8');
function vytahni(jm) {
  const i = js.indexOf(' ' + jm + ':{'); if (i < 0) throw new Error('V cenik.js chybí ' + jm);
  let j = js.indexOf('{', i), h = 0, s = null;
  for (let k = j; k < js.length; k++) {
    const c = js[k];
    if (s) { if (c === '\\') { k++; continue } if (c === s) s = null; continue }
    if (c === "'" || c === '"') { s = c; continue }
    if (c === '{') h++; else if (c === '}') { h--; if (!h) return Function('return ' + js.slice(j, k + 1))() }
  }
  throw new Error('Nedokončený objekt ' + jm);
}
const out = { sablony: vytahni('SABL_VYCH'), kontakt: vytahni('KONTAKT'), kontaktPela: vytahni('KONTAKT_PELA') };
const cil = path.join(koren, 'api/sablony-vychozi.json'), txt = JSON.stringify(out, null, 1) + '\n';
if (args.includes('--kontrola')) {
  if (!fs.existsSync(cil) || fs.readFileSync(cil, 'utf8') !== txt) { console.error('api/sablony-vychozi.json neodpovídá js/cenik.js – spusťte node nastroje/sablony-export.js' + (args.includes('test') ? ' test' : '')); process.exit(1) }
  console.log('Šablony e-mailů: v pořádku');
} else { fs.writeFileSync(cil, txt); console.log('Zapsáno', cil) }

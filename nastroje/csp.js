#!/usr/bin/env node
/* Kemp Krumlov – bezpečnostní hlavička Content-Security-Policy (audit S4).
   Prohlížeč pak spustí jen skripty ze souborů webu a vložené skripty, které jsou přesně tady spočítané (otisk sha256).
   Skript, který by se do stránky dostal jinak (např. přes text z administrace), se nespustí.

   Použití:  node nastroje/csp.js [kořen]          – přepíše blok CSP v .htaccess
             node nastroje/csp.js [kořen] --kontrola – jen ověří, že .htaccess odpovídá stránkám (kontrola.sh)
   Deploy ho spouští po vytvoření EN/DE stránek, takže otisky vždy sedí na nahrávané soubory. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const KOREN = path.resolve(process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : '.');
const KONTROLA = process.argv.includes('--kontrola');
const VYNECH = new Set(['.git', 'node_modules', 'prototyp', '_nahled', 'databaze', 'nastroje', 'data']);

function html(d, o = []) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    if (VYNECH.has(f.name)) continue;
    const p = path.join(d, f.name);
    if (f.isDirectory()) html(p, o); else if (f.name.endsWith('.html')) o.push(p);
  }
  return o;
}
const ent = s => s.replace(/&(quot|amp|lt|gt|#39|apos);/g, (a, e) => ({ quot: '"', amp: '&', lt: '<', gt: '>', '#39': "'", apos: "'" })[e]);
const otisk = s => "'sha256-" + crypto.createHash('sha256').update(s, 'utf8').digest('base64') + "'";

const skripty = new Set(), udalosti = new Set();
for (const f of html(KOREN).sort()) {
  const s = fs.readFileSync(f, 'utf8');
  for (const m of s.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const atr = m[1];
    if (/\bsrc\s*=/.test(atr)) continue;
    const typ = (atr.match(/\btype\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
    if (typ && !/^(text|application)\/(javascript|ecmascript)$|^module$/i.test(typ)) continue; /* JSON-LD a data se nespouštějí */
    skripty.add(otisk(m[2]));
  }
  for (const m of s.matchAll(/\son[a-z]+="([^"]*)"/gi)) udalosti.add(otisk(ent(m[1])));
}

const PELA = 'https://www.pe-la.cz https://pe-la.cz';
const pravidla = [
  "default-src 'self'",
  "script-src 'self' " + [...skripty].sort().join(' ') + (udalosti.size ? " 'unsafe-hashes' " + [...udalosti].sort().join(' ') : ''),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' " + PELA,
  "frame-src 'self' blob: https://mapy.com https://*.mapy.com https://mapy.cz https://*.mapy.cz",
  "worker-src 'self'",
  "manifest-src 'self'",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self' " + PELA
].join('; ');

const blok = `# CSP-ZACATEK – vygenerováno nastroje/csp.js, ručně neupravovat (spustí se při každém deployi)
<IfModule mod_headers.c>
  <If "%{HTTP_HOST} !~ /pe-la\\.cz$/i">
    Header always set Content-Security-Policy "${pravidla}"
  </If>
</IfModule>
# CSP-KONEC`;

const HT = path.join(KOREN, '.htaccess');
const h = fs.readFileSync(HT, 'utf8');
const re = /# CSP-ZACATEK[\s\S]*?# CSP-KONEC/;
if (KONTROLA) {
  const m = h.match(re);
  if (!m || m[0] !== blok) { console.error('CSP v .htaccess neodpovídá vloženým skriptům ve stránkách – spusťte: node nastroje/csp.js'); process.exit(1); }
  console.log('CSP v .htaccess sedí (' + skripty.size + ' vložených skriptů, ' + udalosti.size + ' obsluh událostí).');
} else {
  fs.writeFileSync(HT, re.test(h) ? h.replace(re, () => blok) : h.replace(/\s*$/, '\n\n') + blok + '\n');
  console.log('CSP zapsána do .htaccess (' + skripty.size + ' vložených skriptů, ' + udalosti.size + ' obsluh událostí).');
}

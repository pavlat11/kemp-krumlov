#!/usr/bin/env node
/* Kemp Krumlov – anglická a německá verze úvodní stránky na vlastních adresách /en/ a /de/ (kvůli Googlu).
   Ze <složka>/index.html vytvoří <složka>/en/index.html a <složka>/de/index.html:
   jazyk je daný adresou (window.KK_LANG_PEVNY), titulek, popis a odkazy pro vyhledávače jsou rovnou v daném jazyce,
   texty stránky přeloží js/start.js a js/web.js stejně jako dosud (výchozí překlady + překlady z administrace).
   Cesty k souborům řeší <base href="../">, odkazy na kotvy (#cenik …) zůstávají na stejné stránce.

   Použití: node nastroje/jazykove-stranky.js [složka …]        (výchozí: . = kořen webu)
            node nastroje/jazykove-stranky.js . --kontrola  (jen ověří, že vygenerované stránky odpovídají) */
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const KOREN = path.resolve(__dirname, '..'), WEB = 'https://www.kemp-krumlov.cz/';
const args = process.argv.slice(2), kontrola = args.includes('--kontrola');
const slozky = args.filter(a => !a.startsWith('--')); if (!slozky.length) slozky.push('.');
const LOC = { cs: 'cs_CZ', en: 'en_GB', de: 'de_DE' };
const esc = s => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
let chyby = 0;

for (const sl of slozky) {
  const dir = path.join(KOREN, sl === '.' ? '' : sl), zdroj = path.join(dir, 'index.html');
  let html = fs.readFileSync(zdroj, 'utf8');
  const ctx = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(dir, 'js/preklady.js'), 'utf8'), ctx);
  const P = ctx.window.KK_PREKLADY;
  const alt = '\n' + ['cs', 'en', 'de'].map(l => `<link rel="alternate" hreflang="${l}" href="${WEB}${l === 'cs' ? '' : l + '/'}">`).join('\n') +
    `\n<link rel="alternate" hreflang="x-default" href="${WEB}">`;
  /* česká stránka: odkazy na jazykové verze (doplní se jen jednou) */
  if (!/hreflang="en"/.test(html)) {
    html = html.replace(/(<link rel="canonical"[^>]*>)/, '$1' + alt);
    if (kontrola) { console.error(`${sl}/index.html: chybí odkazy hreflang – spusť node nastroje/jazykove-stranky.js ${sl}`); chyby++; }
    else fs.writeFileSync(zdroj, html);
  }
  for (const L of ['en', 'de']) {
    const seo = (P[L] && P[L].seo) || {}, url = WEB + L + '/';
    let h = html;
    h = h.replace(/<html lang="cs">/, `<html lang="${L}">`);
    h = h.replace(/<head>/, `<head>\n<!-- Vygenerováno z ../index.html (nastroje/jazykove-stranky.js) – neupravovat ručně. -->\n<base href="../">\n<script>window.KK_LANG_PEVNY="${L}";</script>`);
    if (seo.title) {
      h = h.replace(/<title>[^<]*<\/title>/, `<title>${esc(seo.title)}</title>`);
      h = h.replace(/(<meta property="og:title" content=")[^"]*/, '$1' + esc(seo.title));
    }
    if (seo.desc) {
      h = h.replace(/(<meta content=")[^"]*(" name="description">)/, '$1' + esc(seo.desc) + '$2');
      h = h.replace(/(<meta property="og:description" content=")[^"]*/, '$1' + esc(seo.desc));
    }
    h = h.replace(/(<link rel="canonical" href=")[^"]*/, '$1' + url);
    h = h.split('<meta property="og:url" content="' + WEB + '">').join(`<meta property="og:url" content="${url}">`);
    h = h.replace(/(<meta property="og:locale" content=")[^"]*/, '$1' + LOC[L]);
    const cil = path.join(dir, L, 'index.html');
    const ted = fs.existsSync(cil) ? fs.readFileSync(cil, 'utf8') : '';
    if (ted === h) continue;
    if (kontrola) { console.error(`${path.relative(KOREN, cil)} neodpovídá index.html – spusť node nastroje/jazykove-stranky.js ${sl}`); chyby++; continue; }
    fs.mkdirSync(path.dirname(cil), { recursive: true }); fs.writeFileSync(cil, h); console.log('zapsáno', path.relative(KOREN, cil));
  }
}
if (chyby) process.exit(1);
if (kontrola) console.log('Jazykové stránky: v pořádku');

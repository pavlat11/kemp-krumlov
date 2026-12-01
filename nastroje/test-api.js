#!/usr/bin/env node
/* Automatický test API rezervací – běží v GitHub Actions s prázdnou databází (viz .github/workflows/testy.yml),
   dá se spustit i doma proti lokálnímu serveru:
     node nastroje/test-api.js http://127.0.0.1:8080/test/api/ admin HesloSpravce
   NIKDY ne proti ostrému webu: zakládá a maže rezervace a uživatele. Proto jen localhost. */
'use strict';
const [URL0, LOGIN, HESLO] = process.argv.slice(2);
if (!URL0 || !LOGIN || !HESLO) { console.error('Použití: node nastroje/test-api.js <adresa api/> <login správce> <heslo>'); process.exit(2); }
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(URL0)) { console.error('Test smí běžet jen proti lokálnímu serveru (localhost).'); process.exit(2); }

let chyb = 0, ok = 0;
const over = (podminka, popis, detail) => { if (podminka) { ok++; console.log('  ✓ ' + popis); } else { chyb++; console.log('  ✗ ' + popis + (detail ? ' – ' + JSON.stringify(detail).slice(0, 300) : '')); } };

function klient() {
  let cookie = '';
  return async function (a, body) {
    const o = { method: body ? 'POST' : 'GET', headers: { 'X-KK': '1' } };
    if (cookie) o.headers.Cookie = cookie;
    if (body) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
    const r = await fetch(URL0 + '?a=' + a, o);
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(/,(?=\s*\w+=)/).map(c => c.split(';')[0].trim()).join('; ');
    let d = null; try { d = await r.json(); } catch (e) { }
    return { kod: r.status, d: d || {} };
  };
}

(async () => {
  const anon = klient(), spr = klient(), obs = klient();
  const rok = new Date().getFullYear() + 1, den = 1 + Math.floor(Math.random() * 20);
  const D = n => `${rok}-07-${String(den + n).padStart(2, '0')}`;
  const host = { jmeno: 'Test API', telefon: '+420 600 000 000', email: '', stav: 'pop', osoby: { dosp: 2 } };
  const ids = [];

  console.log('== Přihlášení správce');
  let x = await spr('login', { login: LOGIN, heslo: HESLO });
  over(x.kod === 200, 'správce se přihlásí', x.d);
  if (x.kod !== 200) process.exit(1);
  await spr('stav');

  console.log('== Rezervace z webu – kontroly serveru');
  x = await anon('rez_nova', { r: Object.assign({}, host, { od: D(0), do: D(2), mista: ['chatka-1'], osoby: { dosp: 0 } }) });
  over(x.kod === 400 && /osob/i.test(x.d.chyba), 'bez osob se nerezervuje', x.d);
  x = await anon('rez_nova', { r: Object.assign({}, host, { od: `${rok}-01-10`, do: `${rok}-01-12`, mista: ['chatka-1'] }) });
  over(x.kod === 400 && /sezón/i.test(x.d.chyba), 'mimo otevírací dobu se nerezervuje', x.d);
  x = await anon('rez_nova', { r: Object.assign({}, host, { od: D(0), do: D(2), mista: ['chatka-1'], osoby: { dosp: 12 } }) });
  over(x.kod === 400 && /lůžek/.test(x.d.chyba), '12 osob se do jedné chatky nevejde', x.d);
  x = await anon('rez_nova', { r: Object.assign({}, host, { od: D(0), do: D(2), mista: ['chatka-21'] }) });
  over(x.kod === 400, 'chatka 21 neexistuje (chatek je 20)', x.d);

  /* volné místo – v lokální databázi už můžou být jiné rezervace */
  let A = null, B = null;
  for (let n = 1; n <= 20 && !B; n++) {
    x = await anon('rez_nova', { r: Object.assign({}, host, { od: D(0), do: D(2), mista: ['chatka-' + n] }) });
    if (x.kod === 200) { ids.push(x.d.r.id); if (!A) A = x.d.r; else B = x.d.r; }
  }
  over(A && B, 'host z webu vytvoří rezervaci', x.d);
  if (!A || !B) { await uklid(); process.exit(1); }
  over(A.cena > 0 && A.zdroj === 'web', 'cenu a zdroj určí server', A);
  x = await anon('rez_nova', { r: Object.assign({}, host, { od: D(1), do: D(3), mista: A.mista }) });
  over(x.kod === 409, 'obsazené místo nejde rezervovat podruhé', x.d);

  console.log('== Úpravy ze správy');
  x = await spr('rez', { upsert: [Object.assign({}, A, { zprava: 'změna 1' })], smaz: [], zaklad: { [A.id]: Object.assign({}, A, { jmeno: 'Někdo jiný' }) } });
  over(x.kod === 409, 'změna ze zastaralé verze se odmítne (někdo jiný mezitím upravil)', x.d);
  const A2 = Object.assign({}, A, { zprava: 'změna 1' });
  x = await spr('rez', { upsert: [A2], smaz: [], zaklad: { [A.id]: A } });
  over(x.kod === 200, 'změna z aktuální verze se uloží', x.d);
  x = await spr('rez', { upsert: [Object.assign({}, B, { mista: A.mista })], smaz: [], zaklad: { [B.id]: B } });
  over(x.kod === 409 && /obsazeno/.test(x.d.chyba), 'přesun na obsazené místo se odmítne', x.d);

  console.log('== Obsluha bez práva měnit cenu a mazat');
  const login = 'ci-obsluha-' + Date.now().toString(36);
  x = await spr('uziv_pridej', { login, jmeno: 'CI obsluha', heslo: 'CiObsluha123', role: 'obsluha' });
  const uid = x.d.id; over(x.kod === 200 && uid, 'správce založí účet obsluhy', x.d);
  x = await obs('login', { login, heslo: 'CiObsluha123' });
  over(x.kod === 200, 'obsluha se přihlásí', x.d);
  x = await obs('rez', { upsert: [], smaz: [A.id] });
  over(x.kod === 403, 'obsluha nesmí mazat rezervace', x.d);
  x = await obs('rez', { upsert: [Object.assign({}, A2, { cena: A2.cena + 500 })], smaz: [], zaklad: { [A.id]: A2 } });
  over(x.kod === 403 && /Cenu/.test(x.d.chyba), 'obsluha bez práva nezmění cenu', x.d);
  x = await obs('rez', { upsert: [Object.assign({}, A2, { zprava: 'změna obsluhy' })], smaz: [], zaklad: { [A.id]: A2 } });
  over(x.kod === 200, 'obsluha upraví poznámku', x.d);
  if (uid) {
    x = await spr('uziv_uprav', { id: uid, zmena: { cena: true } });
    const A3 = Object.assign({}, A2, { zprava: 'změna obsluhy' });
    x = await obs('rez', { upsert: [Object.assign({}, A3, { cena: A3.cena + 500 })], smaz: [], zaklad: { [A.id]: A3 } });
    over(x.kod === 200, 's právem „Smí měnit cenu rezervace“ obsluha cenu změní', x.d);
  }

  await uklid(uid);
  console.log(`\n${ok} v pořádku, ${chyb} chyb`);
  process.exit(chyb ? 1 : 0);

  async function uklid(u) {
    if (ids.length) { const y = await spr('rez', { upsert: [], smaz: ids }); over(y.kod === 200, 'správce smaže testovací rezervace', y.d); }
    if (u) await spr('uziv_smaz', { id: u });
  }
})().catch(e => { console.error(e); process.exit(1); });

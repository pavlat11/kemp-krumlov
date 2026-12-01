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

  console.log('== Docházka – úpravy z píchačky jen jako žádost, schvaluje správce');
  await dochazka(obs);

  await uklid(uid);
  console.log(`\n${ok} v pořádku, ${chyb} chyb`);
  process.exit(chyb ? 1 : 0);

  /* posun 'RRRR-MM-DD HH:MM:SS' o n minut (bez časových pásem – server počítá v místním čase) */
  function posun(dt, n) { const d = new Date(Date.UTC(+dt.slice(0, 4), +dt.slice(5, 7) - 1, +dt.slice(8, 10), +dt.slice(11, 13), +dt.slice(14, 16)) + n * 60000); return d.toISOString().slice(0, 16).replace('T', ' '); }
  async function dochazka(obs) {
    const kio = klient();
    let y = await kio('login', { login: LOGIN, heslo: HESLO });
    y = await kio('doch_parovat', { nazev: 'CI píchačka' });
    over(y.kod === 200, 'správce povolí zařízení píchačky', y.d);
    y = await spr('doch_demo', {});
    const demo = y.kod === 200;
    over(demo, 'ukázková data docházky (lidé s PINem)', y.d);
    if (!demo) return;
    const U = 'dhdemo2', PIN = '2468';
    y = await kio('doch_kiosk_moje', { uid: U, pin: '0000' });
    over(y.kod === 401, 'špatný PIN – úpravy se neotevřou', y.d);
    y = await kio('doch_kiosk_moje', { uid: U, pin: PIN });
    over(y.kod === 200 && Array.isArray(y.d.zaznamy), 'po PINu vidí své směny', y.d);
    const R = (y.d.zaznamy || []).filter(r => r.odchod && r.stav === 'ok');
    if (R.length < 2) { over(false, 'ukázkové směny k úpravě', y.d); return; }
    const r = R[0], r2 = R[1];
    y = await kio('doch_kiosk_zadost', { uid: U, pin: PIN, zaznam: r.id, prichod: posun(r.prichod, -30), odchod: r.odchod.slice(0, 16), duvod: 'CI test' });
    over(y.kod === 200 && y.d.nova, 'obsluha podá žádost o úpravu', y.d);
    const zid = y.d.nova;
    y = await spr('doch_zaznam&id=' + r.id);
    over(y.kod === 200 && y.d.zaznam.prichod === r.prichod && y.d.zaznam.zadost && y.d.zaznam.zadost.id === zid, 'záznam se do schválení nezmění', y.d);
    y = await kio('doch_kiosk_zadost', { uid: U, pin: PIN, zaznam: r.id, prichod: posun(r.prichod, 60 * 24 * 3), odchod: '' });
    over(y.kod === 400, 'nejde navrhnout směnu bez odchodu / v budoucnu', y.d);
    y = await kio('doch_kiosk_zadost', { uid: U, pin: PIN, zaznam: 0, prichod: posun(r.prichod, 10), odchod: posun(r.prichod, 70) });
    over(y.kod === 409, 'doplněná směna se nesmí překrývat s jinou', y.d);
    y = await obs('doch_zadost_vyrid', { id: zid, schvalit: true });
    over(y.kod === 403, 'obsluha nesmí schvalovat (kontrola na serveru)', y.d);
    y = await spr('doch_kontrola');
    over(y.kod === 200 && (y.d.zadosti || []).some(z => z.id === zid && z.puvodni.prichod === r.prichod), 'správce vidí žádost s původním a navrženým časem', y.d);
    y = await spr('doch_pocet');
    over(y.kod === 200 && y.d.zadosti >= 1 && y.d.pocet >= y.d.zadosti, 'počet čekajících pro odznak v menu', y.d);
    y = await spr('doch_zadost_vyrid', { id: zid, schvalit: true });
    over(y.kod === 200 && y.d.zadost.stav === 'schvaleno', 'správce žádost schválí', y.d);
    y = await spr('doch_zaznam&id=' + r.id);
    over(y.kod === 200 && y.d.zaznam.prichod === posun(r.prichod, -30) + ':00' && y.d.zaznam.stav === 'schvaleno', 'po schválení je změna v docházce', y.d.zaznam);
    over((y.d.zaznam.historie || []).some(h => h.nove && /Schválena žádost/.test(h.nove.zadost || '')), 'schválení je v historii záznamu', y.d.zaznam && y.d.zaznam.historie);
    y = await spr('doch_zadost_vyrid', { id: zid, schvalit: false });
    over(y.kod === 409, 'vyřízenou žádost nejde vyřídit znovu', y.d);
    /* zamítnutí */
    y = await kio('doch_kiosk_zadost', { uid: U, pin: PIN, zaznam: r2.id, prichod: r2.prichod.slice(0, 16), odchod: posun(r2.odchod, 45) });
    const z2 = y.d.nova; over(y.kod === 200 && z2, 'druhá žádost (delší odchod)', y.d);
    y = await spr('doch_zadost_vyrid', { id: z2, schvalit: false, odpoved: 'Nesedí s rozpisem' });
    over(y.kod === 200 && y.d.zadost.stav === 'zamitnuto', 'správce žádost zamítne', y.d);
    y = await spr('doch_zaznam&id=' + r2.id);
    over(y.kod === 200 && y.d.zaznam.odchod === r2.odchod, 'zamítnutá žádost záznam nezmění', y.d.zaznam);
    /* doplnění chybějící směny (noc předevčírem – ukázková data tam nic nemají) */
    const t = new Date(Date.now() - 2 * 86400000), dn = t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
    y = await kio('doch_kiosk_zadost', { uid: U, pin: PIN, zaznam: 0, prichod: dn + ' 02:00', odchod: dn + ' 03:30', duvod: 'Noční služba' });
    const z3 = y.d.nova; over(y.kod === 200 && z3, 'žádost o doplnění chybějící směny', y.d);
    y = await kio('doch_kiosk_zadost_zrus', { uid: U, pin: PIN, id: z3 });
    over(y.kod === 200 && y.d.zadosti.some(z => z.id === z3 && z.stav === 'zruseno'), 'obsluha může čekající žádost stáhnout', y.d);
    y = await kio('doch_kiosk_zadost', { uid: U, pin: PIN, zaznam: 0, prichod: dn + ' 02:00', odchod: dn + ' 03:30' });
    const z4 = y.d.nova;
    y = await spr('doch_zadost_vyrid', { id: z4, schvalit: true });
    over(y.kod === 200 && y.d.zadost.zaznam, 'schválená žádost vytvoří novou směnu', y.d);
    if (y.d.zadost && y.d.zadost.zaznam) { y = await spr('doch_zaznam&id=' + y.d.zadost.zaznam); over(y.kod === 200 && y.d.zaznam.zdroj === 'zadost' && y.d.zaznam.pocita, 'nová směna se počítá do hodin', y.d.zaznam); }
    y = await spr('doch_demo', { akce: 'smaz' });
    over(y.kod === 200, 'ukázková data docházky smazána', y.d);
  }

  async function uklid(u) {
    if (ids.length) { const y = await spr('rez', { upsert: [], smaz: ids }); over(y.kod === 200, 'správce smaže testovací rezervace', y.d); }
    if (u) await spr('uziv_smaz', { id: u });
  }
})().catch(e => { console.error(e); process.exit(1); });

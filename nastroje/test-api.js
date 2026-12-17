#!/usr/bin/env node
/* Automatický test API rezervací – běží v GitHub Actions s prázdnou databází (viz .github/workflows/testy.yml),
   dá se spustit i doma proti lokálnímu serveru:
     node nastroje/test-api.js http://127.0.0.1:8080/api/ admin HesloSpravce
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
  over(/^\d{6,10}$/.test(A.cislo || '') && A.cislo !== B.cislo, 'číslo rezervace = variabilní symbol (jen číslice, různé)', [A.cislo, B.cislo]);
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

  console.log('== Docházka – profese u směn');
  {
    let y = await spr('doch_profese');
    const P0 = y.d.profese || [];
    over(y.kod === 200 && P0.length > 0, 'seznam profesí (výchozí recepce, úklid, gril…)', y.d);
    y = await obs('doch_profese', { profese: [{ id: '', nazev: 'CI', barva: '#000000' }] });
    over(y.kod === 403, 'obsluha nesmí měnit seznam profesí', y.d);
    y = await obs('doch_rozpis_tym');
    over(y.kod === 200 && Array.isArray(y.d.plan) && Array.isArray(y.d.lide) && !JSON.stringify(y.d).includes('pozn') && !JSON.stringify(y.d).includes('sazba'), 'obsluha vidí rozpis směn týmu jen ke čtení (bez poznámek a mezd)', y.d);
    y = await obs('doch_rozpis_tym&dny=42&od=2000-01-01'); over(y.kod === 200 && y.d.od === y.d.dnes && y.d.dny === 42, 'rozpis týmu: datum mimo rozsah se nahradí dneškem', y.d);
    y = await anon('doch_rozpis_tym');
    over(y.kod === 401, 'rozpis týmu bez přihlášení nejde', y.d);
    y = await spr('doch_profese', { profese: P0.concat([{ id: '', nazev: 'CI plavčík', barva: '#123456' }]) });
    const nova = (y.d.profese || []).filter(p => p.nazev === 'CI plavčík')[0];
    over(y.kod === 200 && nova && nova.id === 'ci-plavcik', 'správce přidá profesi (id z názvu bez diakritiky)', y.d);
    y = await spr('doch_plan_uloz', { id: 0, uid: 'neexistuje', smeny: [{ den: '2031-01-01', od: '08:00', do: '12:00' }], profese: 'nic-takoveho' });
    over(y.kod >= 400 && /profese/i.test(y.d.chyba || ''), 'neznámou profesi server odmítne', y.d);
    y = await spr('doch_profese', { profese: P0 });
    over(y.kod === 200 && (y.d.profese || []).length === P0.length, 'seznam profesí vrácen zpět', y.d);
  }

  console.log('== Docházka – limit DPP v nastavení');
  {
    let y = await spr('doch_nast');
    const N0 = y.d.nast || {};
    over(y.kod === 200 && N0.dppLimit > 0, 'nastavení obsahuje limit DPP', y.d);
    y = await obs('doch_nast', { dppLimit: 100 });
    over(y.kod === 403, 'obsluha nesmí měnit limit DPP', y.d);
    y = await spr('doch_nast', { dppLimit: 250, dppVarovani: 220, dppMesic: 40 });
    over(y.kod === 200 && y.d.nast.dppLimit === 250 && y.d.nast.dppVarovani === 220 && y.d.nast.dppMesic === 40, 'správce změní roční, varování i měsíční limit', y.d);
    y = await spr('doch_nast');
    over(y.d.nast.dppLimit === 250 && y.d.nast.dppMesic === 40, 'limit DPP zůstane uložený na serveru', y.d.nast);
    y = await spr('doch_nast', { dppLimit: 100, dppVarovani: 150 });
    over(y.kod >= 400, 'varování nad limitem server odmítne', y.d);
    y = await spr('doch_nast', { dppLimit: 'abc' });
    over(y.kod >= 400, 'nečíselný limit server odmítne', y.d);
    y = await spr('doch_plan&od=2026-12-01&dny=7');
    over(y.kod === 200 && y.d.mes === 12 && (y.d.dpp || []).every(x => typeof x.mes === 'number'), 'rozpis vrací i hodiny DPP za měsíc', y.d.dpp);
    y = await spr('doch_nast', { dppLimit: N0.dppLimit, dppVarovani: N0.dppVarovani, dppMesic: N0.dppMesic || 0 });
    over(y.kod === 200 && y.d.nast.dppLimit === N0.dppLimit, 'limit DPP vrácen zpět', y.d);
  }

  console.log('== Platby – stav platby vždy z jediného zdroje (spárované platby), přepočet po každé změně');
  {
    const pl = (co, b) => spr('platby&co=' + co, b);
    const ef = async () => { const y = await spr('platby&co=vse'); return { e: (y.d.ef || {})[B.id] || null, d: y.d }; };
    const fak = (d, id) => (d.faktury || []).filter(f => f.id === id)[0];
    const spl = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    const ted = async () => { const y = await spr('data'); let L = (y.d.data || y.d).rezervace; if (typeof L === 'string') L = JSON.parse(L); return (L || []).filter(r => r.id === B.id)[0]; };
    let rB = await ted(), y, e; over(rB, 'rezervace B načtena ze serveru', rB);
    /* rezervaci mění i server (spárovaná platba se propíše do rezervace) – vždy z aktuální verze */
    const ulozB = async (zmena, popis) => { rB = await ted(); if (typeof zmena === 'function') zmena = zmena(rB); const n = Object.assign({}, rB, zmena); const z = await spr('rez', { upsert: [n], smaz: [], zaklad: { [B.id]: rB } }); over(z.kod === 200, popis, z.d); if (z.kod === 200) rB = n; };
    await ulozB({ platba: { stav: 'ceka', zaloha: 500, splatnost: spl } }, 'rezervace se zálohou 500 Kč uložena');
    e = (await ef()).e; over(e && e.stav === 'ceka' && e.zaplaceno === 0, 'bez platby: čeká na zálohu', e);
    y = await pl('faktura', { rez: B.id, typ: 'zal', data: { odberatel: { jmeno: 'Test API' }, celkem: 500, polozky: [{ t: 'Záloha', c: 500 }] } });
    const fId = y.d.faktura && y.d.faktura.id; over(y.kod === 200 && fId, 'zálohová faktura vystavena', y.d);
    y = await ef(); over(fak(y.d, fId) && fak(y.d, fId).stav.zaplacena === false, 'faktura bez platby: nezaplacena', fak(y.d, fId));
    y = await pl('pridej', { castka: 500, rez: B.id, nazev: 'Test API', vs: '1234' }); const p1 = y.d.id;
    e = (y.d.ef || {})[B.id]; over(e && e.stav === 'zal' && e.zaplaceno === 500 && e.zbyva === B.cena - 500, 'ruční platba zálohy: záloha zaplacena, zbývá doplatek', e);
    over(fak(y.d, fId) && fak(y.d, fId).stav.zaplacena === true, 'zálohová faktura je po platbě zaplacená', fak(y.d, fId));
    over(e && e.z_uctu === 500 && e.hotove === 0 && (y.d.platby || []).some(p => p.id === p1 && p.hotove === false), 'převod s VS je platba z účtu, ne hotovost', e);
    rB = await ted(); over(rB && rB.platba && rB.platba.stav === 'zal' && rB.stav === 'pot', 'spárovaná záloha se propíše do rezervace (záloha zaplacena, potvrzeno)', rB && { platba: rB.platba, stav: rB.stav });
    y = await pl('odparuj', { id: p1 }); e = (y.d.ef || {})[B.id];
    over(e && e.stav === 'ceka' && e.zaplaceno === 0, 'zrušené spárování: zpět na „čeká na zálohu“, zaplaceno 0', e);
    rB = await ted(); over(rB && rB.platba && rB.platba.stav === 'ceka', 'zrušené spárování se propíše do rezervace (čeká)', rB && rB.platba);
    over(fak(y.d, fId) && fak(y.d, fId).stav.zaplacena === false, 'zrušené spárování: faktura zase nezaplacená', fak(y.d, fId));
    y = await pl('paruj', { id: p1, rez: B.id }); e = (y.d.ef || {})[B.id]; over(e && e.stav === 'zal', 'znovu spárováno: záloha zaplacena', e);
    await ulozB(r => ({ platba: Object.assign({}, r.platba, { zaloha: 800 }) }), 'záloha zvýšena na 800 Kč');
    e = (await ef()).e; over(e && e.stav === 'ceka' && e.zaplaceno === 500, 'vyšší záloha: přišlo jen 500 → čeká', e);
    await ulozB(r => ({ platba: Object.assign({}, r.platba, { zaloha: 500 }), cena: B.cena + 1000 }), 'cena zvýšena o 1000 Kč');
    e = (await ef()).e; over(e && e.stav === 'zal' && e.zbyva === B.cena + 500, 'změna ceny: doplatek se přepočítá', e);
    y = await pl('pridej', { castka: B.cena + 500, rez: B.id, nazev: 'Test API' }); const p2 = y.d.id; e = (y.d.ef || {})[B.id];
    over(e && e.stav === 'vse' && e.zbyva === 0, 'doplatek: zaplaceno celé', e);
    y = await pl('smaz', { id: p2 }); over(y.kod === 404, 'platby nejde mazat (akce smaz neexistuje)', y.d);
    y = await pl('zrus', { id: p2, duvod: '' }); over(y.kod === 400 && /důvod/i.test(y.d.chyba || ''), 'zrušení platby bez důvodu se odmítne', y.d);
    /* právo „Smí zrušit platbu“: obsluha s Platbami bez něj zrušit nesmí, se zapnutým ano */
    const lgP = 'ci-platby-' + Date.now().toString(36);
    y = await spr('uziv_pridej', { login: lgP, jmeno: 'CI platby', heslo: 'CiPlatby1234', role: 'obsluha', prava: { platby: 1 } }); const uidP = y.d.id;
    over(y.kod === 200 && (y.d.uzivatele || []).some(u => u.id === uidP && !u.zrusPlatbu), 'nový uživatel nemá právo zrušit platbu', y.d);
    const obp = klient(); await obp('login', { login: lgP, heslo: 'CiPlatby1234' });
    y = await obp('platby&co=zrus', { id: p2, duvod: 'bez práva' }); over(y.kod === 403, 'bez práva „Smí zrušit platbu“ se platba nezruší', y.d);
    y = await spr('uziv_uprav', { id: uidP, zmena: { zrusPlatbu: true } }); over(y.kod === 200 && (y.d.uzivatele || []).some(u => u.id === uidP && u.zrusPlatbu), 'správce zapne právo zrušit platbu', y.d);
    y = await obp('platby&co=zrus', { id: p2, duvod: 'CI test – omylem zadáno' }); e = (y.d.ef || {})[B.id];
    over(y.kod === 200, 's právem obsluha platbu zruší', y.d);
    await spr('uziv_uprav', { id: uidP, zmena: { zrusPlatbu: false } });
    const yb = await obp('platby&co=obnov', { id: p2 }); over(yb.kod === 403, 'bez práva „Smí zrušit platbu“ se platba ani neobnoví', yb.d);
    await spr('uziv_smaz', { id: uidP });
    over(e && e.stav === 'zal' && e.zbyva === B.cena + 500, 'zrušená platba: zpět na zálohu', e);
    const pz = (y.d.platby || []).find(p => p.id === p2);
    over(pz && pz.stav === 'zrus' && pz.zruseno && pz.zruseno.duvod === 'CI test – omylem zadáno' && pz.hist.some(h => /zrušena/.test(h.co)), 'zrušená platba zůstane v seznamu s důvodem a historií', pz);
    y = await pl('paruj', { id: p2, rez: B.id }); over(y.kod === 400, 'zrušenou platbu nejde znovu spárovat', y.d);
    y = await pl('zrus', { id: p2, duvod: 'znovu' }); over(y.kod === 400, 'zrušenou platbu nejde zrušit podruhé', y.d);
    y = await pl('obnov', { id: p2, duvod: 'CI omyl' }); e = (y.d.ef || {})[B.id]; const po = (y.d.platby || []).find(p => p.id === p2);
    over(y.kod === 200 && po && po.stav === 'sparovana' && po.rez === B.id && !po.zruseno && e && e.stav === 'vse', 'obnovená platba: znovu spárovaná, zaplaceno celé', { po, e });
    over(po && po.hist.some(h => /obnovena/.test(h.co)), 'obnovení je v historii platby', po && po.hist);
    y = await pl('obnov', { id: p2 }); over(y.kod === 400, 'nezrušenou platbu nejde obnovit', y.d);
    y = await pl('zrus', { id: p2, duvod: 'CI znovu zrušeno' }); e = (y.d.ef || {})[B.id]; over(e && e.stav === 'zal', 'znovu zrušená: zpět na zálohu', e);
    y = await pl('odparuj', { id: p1 }); e = (y.d.ef || {})[B.id]; over(e && e.stav === 'ceka', 'zrušené spárování zálohy: čeká', e);
    await ulozB(r => ({ platba: Object.assign({}, r.platba, { stav: 'vse', kdy: Date.now() }) }), 'obsluha označí „zaplaceno celé“');
    y = await ef(); e = y.e; const hot = (y.d.platby || []).filter(p => p.rez === B.id && p.stav === 'sparovana' && p.nazev === 'Hotově na recepci');
    over(e && e.stav === 'vse' && hot.length === 1 && hot[0].castka === B.cena + 1000, 'ruční označení se zapíše jako platba hotově a stav sedí', { e, hot });
    over(e && e.hotove === B.cena + 1000 && e.z_uctu === 0 && e.zaplaceno === e.hotove + e.z_uctu && hot[0] && hot[0].hotove === true, 'hotovost se nepočítá mezi platby z účtu, do zaplaceno ano', e);
    await ulozB({ stav: 'zru' }, 'rezervace stornována');
    e = (await ef()).e; over(e === null, 'stornovaná rezervace nemá stav platby', e);
    y = await pl('nast', { nast: { rezim: 'demo' } }); over(y.kod === 200 && y.d.nast.rezim === 'rucne' && y.d.banka === false, 'bez banky je zdroj plateb „ručně“', y.d.nast);
  }

  console.log('== Zkušební data (Nastavení) – nahrát a smazat najednou');
  {
    let y = await obs('zkusebni', { akce: 'vloz' }); over(y.kod === 403, 'obsluha zkušební data nenahraje', y.d);
    /* zkušební rezervaci ukládá prohlížeč přes a=rez (s ukazka: 1) – tady jedna ručně */
    const Z = { id: 'zk' + Date.now().toString(36), cislo: '999' + String(Date.now()).slice(-5), jmeno: 'Zkušební host', stav: 'pot', od: D(5), do: D(7), mista: ['chatka-20'], osoby: { dosp: 2 }, cena: 1780,
      platba: { stav: 'zal', zaloha: 500, splatnost: D(0), kdy: Date.now() }, email: 'zk@example.com', ukazka: 1, hist: [] };
    y = await spr('rez', { upsert: [Z], smaz: [], zaklad: {} }); over(y.kod === 200, 'zkušební rezervace uložena', y.d);
    y = await spr('zkusebni', { akce: 'vloz' });
    over(y.kod === 200 && y.d.rezervaci >= 1 && y.d.lidi === 24 && y.d.smen > 0 && y.d.platby && y.d.platby.sparovano >= 1 && y.d.platby.nfaktur >= 1, 'nahráno: platby a faktury ke zkušebním rezervacím a docházka', y.d);
    y = await spr('platby&co=vse');
    over((y.d.platby || []).some(p => p.rez === Z.id && p.stav === 'sparovana') && (y.d.faktury || []).some(f => f.rez === Z.id && f.demo), 'zkušební rezervace má spárovanou platbu a fakturu', null);
    y = await spr('doch_volno&od=' + new Date().toISOString().slice(0, 10)); over(y.kod === 200 && (y.d.volno || []).some(v => /^dhdemo/.test(v.uid)), 'zkušební volno v docházce', y.d);
    y = await anon('data'); let L = (y.d.data || {}).rezervace; if (typeof L === 'string') L = JSON.parse(L);
    over(Array.isArray(L) && !L.some(r => r.id === Z.id), 'host na webu zkušební rezervaci nevidí', null);
    x = await anon('rez_nova', { r: Object.assign({}, host, { od: D(5), do: D(7), mista: ['chatka-20'] }) });
    over(x.kod === 200, 'zkušební rezervace nebrání skutečné rezervaci', x.d); if (x.kod === 200) ids.push(x.d.r.id);
    y = await spr('zkusebni', { akce: 'smaz' });
    over(y.kod === 200 && y.d.rezervaci >= 1 && y.d.lidi === 24, 'zkušební data smazána', y.d);
    y = await spr('platby&co=vse');
    over(!(y.d.platby || []).some(p => p.rez === Z.id || p.zdroj === 'demo') && !(y.d.faktury || []).some(f => f.demo), 'po smazání žádné zkušební platby ani faktury', null);
    y = await spr('zkusebni', { akce: 'stav' }); over(y.kod === 200 && y.d.rezervaci === 0 && y.d.dochazka === false, 'nic zkušebního nezůstalo', y.d);
  }

  console.log('== Zkušební data jen pro docházku (Nastavení → Import)');
  {
    let y = await obs('zkusebni', { akce: 'doch_vloz' }); over(y.kod === 403, 'obsluha zkušební docházku nenahraje', y.d);
    y = await spr('zkusebni', { akce: 'doch_vloz' }); over(y.kod === 200 && y.d.lidi === 24 && y.d.smen > 0, 'zkušební docházka nahrána', y.d);
    y = await spr('zkusebni', { akce: 'stav' }); over(y.kod === 200 && y.d.dochazka === true && y.d.rezervaci === 0, 'jen docházka – žádné zkušební rezervace', y.d);
    y = await spr('platby&co=vse'); over(!(y.d.platby || []).some(p => p.zdroj === 'demo') && !(y.d.faktury || []).some(f => f.demo), 'jen docházka – žádné zkušební platby ani faktury', null);
    y = await spr('zkusebni', { akce: 'doch_smaz' }); over(y.kod === 200 && y.d.lidi === 24, 'zkušební docházka smazána', y.d);
    y = await spr('zkusebni', { akce: 'stav' }); over(y.kod === 200 && y.d.dochazka === false, 'žádní zkušební lidé nezůstali', y.d);
  }

  console.log('== Docházka – žádost o povolení zařízení s píchačkou');
  {
    const zad = klient(), zad2 = klient();
    let y = await zad('doch_zar_zadost', { nazev: '', kdo: '' }); over(y.kod === 400, 'žádost bez názvu zařízení nejde', y.d);
    y = await zad('doch_zar_zadost', { nazev: 'CI mobil', kdo: 'CI <b>tester</b>' }); over(y.kod === 200, 'žádost o povolení zařízení se pošle bez přihlášení', y.d);
    y = await zad('doch_kiosk'); over(y.kod === 200 && y.d.zarizeni === false && y.d.zadost && y.d.zadost.stav === 'ceka', 'píchačka ukáže, že žádost čeká', y.d);
    y = await zad('doch_zar_zadost', { nazev: 'CI mobil' }); over(y.kod === 409, 'druhá žádost ze stejného zařízení se odmítne', y.d);
    y = await spr('doch_kontrola'); const zz = (y.d.zarZadosti || []).filter(z => z.nazev === 'CI mobil');
    over(zz.length === 1 && zz[0].kdo === 'CI <b>tester</b>', 'správce vidí čekající žádost', y.d.zarZadosti);
    y = await spr('doch_pocet'); over(y.kod === 200 && y.d.pocet >= 1, 'žádost se počítá do odznaku Ke schválení', y.d);
    y = await obs('doch_zar_vyrid', { id: zz[0] && zz[0].id, povolit: true }); over(y.kod === 403, 'obsluha žádost nepovolí', y.d);
    y = await spr('doch_zar_vyrid', { id: zz[0] && zz[0].id, povolit: true }); over(y.kod === 200, 'správce žádost povolí', y.d);
    y = await zad('doch_kiosk'); over(y.kod === 200 && y.d.zarizeni === true, 'po povolení píchačka na zařízení funguje', y.d);
    y = await zad2('doch_zar_zadost', { nazev: 'CI cizí' }); const y2 = await spr('doch_kontrola'); const z2 = (y2.d.zarZadosti || []).filter(z => z.nazev === 'CI cizí')[0];
    y = await spr('doch_zar_vyrid', { id: z2 && z2.id, povolit: false }); over(y.kod === 200, 'správce žádost zamítne', y.d);
    y = await zad2('doch_kiosk'); over(y.d.zarizeni === false && y.d.zadost && y.d.zadost.stav === 'zamitnuto', 'zamítnuté zařízení píchačku neotevře a ukáže zamítnutí', y.d);
    y = await spr('doch_nast'); for (const z of (y.d.zarizeni || []).filter(z => z.nazev === 'CI mobil')) await spr('doch_zarizeni_smaz', { id: z.id });
  }

  console.log('== Docházka – úprava vlastního času z profilu jde ke schválení');
  {
    const vcera = new Date(Date.now() - 86400000), dv = vcera.getFullYear() + '-' + String(vcera.getMonth() + 1).padStart(2, '0') + '-' + String(vcera.getDate()).padStart(2, '0');
    await spr('doch_uziv_prava', { id: uid, eviduje: true, profil: false });
    let y = await obs('doch_moje_zadost', { zaznam: 0, prichod: dv + ' 08:00', odchod: dv + ' 16:00', duvod: 'CI' }); over(y.kod === 403, 'bez povolení ze svého účtu úpravu poslat nejde', y.d);
    await spr('doch_uziv_prava', { id: uid, eviduje: true, profil: true });
    y = await obs('doch_moje_zadost', { zaznam: 0, prichod: dv + ' 08:00', odchod: dv + ' 16:00', duvod: 'CI zapomněl' }); const zid = y.d.id;
    over(y.kod === 200 && zid, 's povolením pošle chybějící směnu ke schválení', y.d);
    y = await obs('doch_moje&mesic=' + dv.slice(0, 7)); over((y.d.zadosti || []).some(z => z.id === zid && z.stav === 'ceka' && z.zdroj === 'profil'), 'v Moje docházka vidí svou čekající úpravu', y.d.zadosti);
    y = await spr('doch_kontrola'); over((y.d.zadosti || []).some(z => z.id === zid), 'správce ji vidí v Ke schválení', null);
    y = await obs('doch_zadost_vyrid', { id: zid, schvalit: true }); over(y.kod === 403, 'obsluha si úpravu sama neschválí', y.d);
    y = await obs('doch_moje_zadost_zrus', { id: zid }); over(y.kod === 200, 'obsluha žádost stáhne', y.d);
    await spr('doch_uziv_prava', { id: uid, eviduje: false, profil: false });
  }

  console.log('== Docházka – úpravy z píchačky jen jako žádost, schvaluje správce');
  await dochazka(obs);

  console.log('== Docházka – vlastní PIN pro píchačku');
  if (uid) {
    let y = await obs('doch_pin', { id: uid, pin: '4826' });
    over(y.kod === 403, 'obsluha nesmí nastavit PIN', y.d);
    y = await spr('doch_pin', { id: uid, pin: '48a6' });
    over(y.kod >= 400 && /4 číslice/.test(y.d.chyba || ''), 'PIN, který nejsou 4 číslice, server odmítne', y.d);
    y = await spr('doch_pin', { id: uid });
    const P = y.d.pin; over(y.kod === 200 && /^\d{4}$/.test(P || ''), 'správce vygeneruje PIN', y.d);
    y = await spr('doch_pin', { id: uid, pin: P });
    over(y.kod === 200 && y.d.pin === P, 'vlastní PIN (stejný jako dosavadní) pro téhož člověka projde', y.d);
    y = await spr('doch_pin_ukaz', { id: uid });
    over(y.kod === 200 && y.d.pin === P, 'vlastní PIN jde zobrazit', y.d);
    y = await spr('uziv_pridej', { login: login + '-2', jmeno: 'CI obsluha 2', heslo: 'CiObsluha123', role: 'obsluha' });
    const uid2 = y.d.id;
    if (uid2) {
      y = await spr('doch_pin', { id: uid2, pin: P });
      over(y.kod >= 400 && /někdo jiný/.test(y.d.chyba || ''), 'stejný PIN jako má někdo jiný server odmítne', y.d);
      y = await spr('doch_pin', { id: uid2 });
      over(y.kod === 200 && /^\d{4}$/.test(y.d.pin) && y.d.pin !== P, 'vygenerovaný PIN se s jiným nepotká', y.d);
      await spr('uziv_smaz', { id: uid2 });
    }
  }

  console.log('== Dvoufázové ověření (volitelné)');
  if (uid) {
    const crypto = require('crypto');
    const b32 = t => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bity = ''; for (const c of t) bity += A.indexOf(c).toString(2).padStart(5, '0'); const o = []; for (let i = 0; i + 8 <= bity.length; i += 8) o.push(parseInt(bity.slice(i, i + 8), 2)); return Buffer.from(o); };
    const totp = (t, krok) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(krok)); const h = crypto.createHmac('sha1', b32(t)).update(b).digest(); const o = h[19] & 15; return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0'); };
    const krok = () => Math.floor(Date.now() / 30000);
    let y = await obs('uziv_uprav', { id: uid, zmena: { mfa: true } });
    over(y.kod === 403, 'obsluha si ověření sama zapnout nemůže', y.d);
    y = await spr('uziv_uprav', { id: uid, zmena: { mfa: true } });
    let ven = (y.d.uzivatele || []).filter(u => u.id === uid)[0] || {};
    over(y.kod === 200 && ven.mfaZap === true && !ven.mfa, 'správce ověření zapne (čeká na nastavení)', ven);
    const o2 = klient();
    y = await o2('login', { login, heslo: 'CiObsluha123' });
    over(y.kod === 200 && y.d.mfa === true && y.d.nastavit === true, 'po hesle musí nastavit telefon', y.d);
    y = await o2('data');
    over(y.d.prihlasen === false, 'bez nastavení přihlášený není', y.d.prihlasen);
    y = await o2('login_kod', { kod: '123456' });
    over(y.kod === 401, 'bez nastavení kód nepřihlásí', y.d);
    await o2('login', { login, heslo: 'CiObsluha123' });
    y = await o2('login_nastav', {});
    const T = y.d.tajne;
    over(y.kod === 200 && /^[A-Z2-7]{32}$/.test(T || '') && /^otpauth:\/\/totp\//.test(y.d.uri || ''), 'klíč a odkaz pro QR kód', y.d);
    y = await o2('login_nastav', { kod: '000000' === totp(T, krok()) ? '111111' : '000000' });
    over(y.kod === 400, 'špatný kód nastavení neuloží', y.d);
    const prvni = totp(T, krok());
    y = await o2('login_nastav', { kod: prvni });
    const kody = y.d.kody || [];
    over(y.kod === 200 && kody.length === 10 && kody.every(k => /^[a-z2-9]{4}-[a-z2-9]{4}$/.test(k)), 'nastavení přihlásí a vrátí 10 záložních kódů', y.d);
    y = await o2('data');
    over(y.d.prihlasen === true, 'po nastavení je přihlášený', y.d.prihlasen);
    ven = (JSON.parse(y.d.data.uzivatele || '[]').filter(u => u.id === uid)[0]) || {};
    over(ven.mfa === true && ven.mfaKody === 10 && !y.d.data.uzivatele.includes(T), 'seznam uživatelů ukáže 2FA, ale ne klíč', ven);
    const o3 = klient();
    y = await o3('login', { login, heslo: 'CiObsluha123' });
    over(y.kod === 200 && y.d.mfa === true && !y.d.nastavit, 'příště po hesle chce kód', y.d);
    y = await o3('login_kod', { kod: '12345' });
    over(y.kod === 400, 'špatný kód nepřihlásí', y.d);
    y = await o3('login_kod', { kod: prvni });
    over(y.kod === 400, 'už použitý kód nejde použít znovu', y.d);
    y = await o3('login_kod', { kod: kody[0].toUpperCase().replace('-', ' ') });
    over(y.kod === 200 && y.d.zalozni === true && y.d.zbyva === 9, 'záložní kód přihlásí (zbývá 9)', y.d);
    const o4 = klient();
    await o4('login', { login, heslo: 'CiObsluha123' });
    y = await o4('login_kod', { kod: kody[0] });
    over(y.kod === 400, 'záložní kód jde použít jen jednou', y.d);
    y = await o3('uziv_uprav', { id: uid, zmena: { mfa: false } });
    over(y.kod === 403, 'obsluha si ověření sama vypnout nemůže', y.d);
    y = await spr('uziv_mfa_zrus', { id: uid });
    ven = (y.d.uzivatele || []).filter(u => u.id === uid)[0] || {};
    over(y.kod === 200 && ven.mfaZap && !ven.mfa, 'nový telefon: zůstane zapnuté, čeká na nastavení', ven);
    y = await spr('uziv_uprav', { id: uid, zmena: { mfa: false } });
    ven = (y.d.uzivatele || []).filter(u => u.id === uid)[0] || {};
    over(y.kod === 200 && !ven.mfaZap && !ven.mfa, 'správce ověření vypne', ven);
    y = await o4('login', { login, heslo: 'CiObsluha123' });
    over(y.kod === 200 && !y.d.mfa, 'po vypnutí stačí heslo', y.d);
  }

  console.log('== Bezpečnost (audit 15. 12. 2026)');
  {
    /* účet bez práv: nula */
    let y = await spr('uziv_pridej', { login: 'ci-nula', jmeno: 'CI Nula', heslo: 'CiNula12345', role: 'obsluha', prava: { upravit: 0, galerie: 0, seo: 0, pela_upravit: 0, pela_galerie: 0, pela_seo: 0, ubytovani: 0, pujcovna: 0, doprava: 0, rez_nastaveni: 0, rezervace: 0, cenik: 0, nastaveni: 0, zaznam: 0, kalkulace: 0, dochazka: 0, platby: 0 } });
    const nulaId = y.d.id;
    const nula = klient(); await nula('login', { login: 'ci-nula', heslo: 'CiNula12345' });
    /* K1: HTML v textech webu – zůstane jen formátování */
    y = await spr('data'); const texty0 = (y.d.data || {}).texty || null;
    y = await spr('kv', { klic: 'texty', hodnota: JSON.stringify({ 'ci.test': 'A <b onclick="x()">b</b><img src=x onerror=alert(1)><script>alert(2)</script>' }) });
    y = await anon('data');
    const tx = JSON.parse(((y.d.data || {}).texty) || '{}')['ci.test'] || '';
    over(tx === 'A <b>b</b>', 'K1: text webu bez skriptu a obsluhy událostí', tx);
    y = await spr('kv', { klic: 'ikony', hodnota: JSON.stringify({ k: { n: 'tent', s: '<path d="M1 2"/><script>alert(1)</script><image href="x" onerror="alert(1)"/>' } }) });
    y = await anon('data');
    over((JSON.parse(((y.d.data || {}).ikony) || '{}').k || {}).s === '<path d="M1 2"/>', 'K1: ikona jen jako tvary SVG', (y.d.data || {}).ikony);
    await spr('kv', { klic: 'texty', hodnota: texty0 });
    await spr('kv', { klic: 'ikony', hodnota: null });
    /* V1: e-mail hostovi jen s právem */
    y = await nula('mail', { id: A.id, druh: 'pripominka', znovu: 1, predmet: 'x', html: '<p>x</p>', text: 'x' });
    over(y.kod === 403, 'V1: účet bez práv nepošle e-mail hostovi', y.d);
    /* S1: účet bez práv nevidí údaje hostů ani e-maily kolegů */
    y = await nula('data');
    const rz = JSON.parse((y.d.data || {}).rezervace || '[]'), uz = JSON.parse((y.d.data || {}).uzivatele || '[]');
    over(y.kod === 200 && rz.length && rz.every(r => !r.jmeno && !r.telefon && !r.email), 'S1: bez práv jen obsazenost, bez jmen a kontaktů', rz[0]);
    over(uz.filter(u => u.id !== nulaId).every(u => !('email' in u) && !('login' in u)), 'S1: bez práva Uživatelé jen jména kolegů', uz[0]);
    /* S3: záznam akcí podepíše server */
    y = await nula('hist', { polozky: [{ kdy: Date.now(), co: 'Test', popis: 'ci-padelek', kdo: 'Správce' }] });
    y = await spr('data');
    const h = JSON.parse((y.d.data || {}).historie || '[]').filter(z => z.popis === 'ci-padelek')[0] || {};
    over(h.kdo === 'CI Nula', 'S3: jméno v záznamu akcí určí server', h);
    /* S6: číslo účtu pro zálohy mění jen správce */
    await spr('uziv_uprav', { id: nulaId, zmena: { prava: { rez_nastaveni: 1 } } });
    y = await nula('data'); const rn = JSON.parse((y.d.data || {})['rez.nast'] || '{}');
    rn.zaloha = Object.assign({}, rn.zaloha || {}, { ucet: '2900000000/2010' });
    y = await nula('kv', { klic: 'rez.nast', hodnota: JSON.stringify(rn) });
    over(y.kod === 403, 'S6: účet pro zálohy nezmění ne-správce', y.d);
    /* V2: druhá část pobytu za 0 Kč jen se stejnými místy a osobami */
    const S = n => `${rok}-08-${String(10 + n).padStart(2, '0')}`;
    y = await anon('rez_nova', { r: Object.assign({}, host, { od: S(0), do: S(1), dalsi: { stan: 1 }, casti: [[S(0), S(1)], [S(2), S(3)]] }) });
    const p1 = y.d.r; if (p1) ids.push(p1.id);
    y = await anon('rez_nova', { r: Object.assign({}, host, { od: S(2), do: S(3), mista: ['chatka-18', 'chatka-19'], osoby: { dosp: 8 }, spoj: p1 && p1.id, cena: 0 }) });
    if (y.d.r) ids.push(y.d.r.id);
    over(y.kod === 200 && y.d.r.cena > 0 && !y.d.r.spoj, 'V2: jiná místa ve druhé části se platí podle ceníku', y.d.r);
    y = await anon('rez_nova', { r: Object.assign({}, host, { od: S(2), do: S(3), dalsi: { stan: 1 }, spoj: p1 && p1.id, cena: 0 }) });
    if (y.d.r) ids.push(y.d.r.id);
    over(y.kod === 200 && y.d.r.cena === 0 && y.d.r.spoj === p1.id, 'V2: stejná druhá část zůstane v ceně první', y.d.r);
    await spr('uziv_smaz', { id: nulaId });
  }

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
    y = await spr('zkusebni', { akce: 'vloz' });
    const demo = y.kod === 200;
    over(demo, 'zkušební data docházky (lidé s PINem)', y.d);
    if (!demo) return;
    const U = 'dhdemo2', PIN = '1111';
    y = await kio('doch_kiosk_moje', { uid: U, pin: '0000' });
    over(y.kod === 401, 'špatný PIN – úpravy se neotevřou', y.d);
    y = await kio('doch_kiosk_moje', { uid: U, pin: PIN });
    over(y.kod === 200 && Array.isArray(y.d.zaznamy), 'po PINu vidí své směny', y.d);
    const R = (y.d.zaznamy || []).filter(r => r.odchod && r.stav === 'ok');
    if (R.length < 2) { over(false, 'zkušební směny k úpravě', y.d); return; }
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
    /* karta „Vyřízeno vedoucím“ v aplikaci: seznam vyřízených žádostí a počet nových (podle už skrytých) */
    y = await obs('doch_moje'); over(y.kod === 200 && Array.isArray(y.d.vyrizeno) && y.d.vyrizeno.every(v => v.nazev && v.vyrizeno), 'doch_moje vrací vyřízené žádosti', y.d.vyrizeno);
    const vNove = y.d.vyrizeno.length;
    y = await obs('doch_ted'); over(y.kod === 200 && y.d.nove === vNove, 'doch_ted počítá nové vyřízené žádosti', y.d);
    y = await obs('doch_ted&videno=2999-01-01%2000:00:00'); over(y.kod === 200 && y.d.nove === 0, 'skryté vyřízené žádosti se už nepočítají', y.d);
    await rozpisNastroje(obs);
    await uzaverka(obs);
    await zapomenutyAPlan(obs);
    await pinAVolno(obs, kio);
    await vymenyAOznameni(obs, kio);
    y = await spr('zkusebni', { akce: 'smaz' });
    over(y.kod === 200, 'zkušební data docházky smazána', y.d);
  }

  /* uzávěrka měsíce: zamkne hodiny, oprava jen s důvodem do historie; výplatní podklady z doch_mesic */
  async function uzaverka(obs) {
    console.log('== Docházka – uzávěrka měsíce');
    const U = 'dhdemo2', M = '2020-03', M2 = '2020-04';
    let y = await spr('doch_uloz', { id: 0, uid: U, prichod: M + '-10 08:00', odchod: M + '-10 16:30', pauzy: [], poznamka: 'CI uzávěrka' });
    const id = y.d.id; over(y.kod === 200 && id, 'směna ve starém měsíci', y.d);
    y = await spr('doch_uloz', { id: 0, uid: U, prichod: M2 + '-10 08:00', odchod: '', pauzy: [] });
    const id2 = y.d.id;
    y = await spr('doch_uzaverka', { mesic: M2, akce: 'uzavrit' });
    over(y.kod === 409 && (y.d.prekazky || []).some(p => p.id === id2), 'neukončená směna brání uzávěrce (vrátí seznam)', y.d);
    await spr('doch_smaz', { id: id2 });
    y = await obs('doch_uzaverka', { mesic: M, akce: 'uzavrit' });
    over(y.kod === 403, 'obsluha nesmí uzavřít měsíc', y.d);
    const tm = new Date(); const ted = tm.getFullYear() + '-' + String(tm.getMonth() + 1).padStart(2, '0');
    y = await spr('doch_uzaverka', { mesic: ted, akce: 'uzavrit' });
    over(y.kod === 400, 'běžící měsíc nejde uzavřít', y.d);
    y = await spr('doch_uzaverka', { mesic: M, akce: 'uzavrit' });
    over(y.kod === 200 && y.d.uzaverka.stav === 'uzavreno' && (y.d.uzaverka.souhrn || []).some(x => x.uid === U && x.min === 510), 'správce uzavře měsíc, souhrn hodin se uloží', y.d);
    y = await spr('doch_mesic&mesic=' + M);
    over(y.kod === 200 && y.d.uzaverka && y.d.uzaverka.stav === 'uzavreno', 'Měsíc ukazuje uzávěrku', y.d.uzaverka);
    y = await spr('doch_moje&mesic=' + M);
    over(y.kod === 200 && (y.d.uzavreno || []).includes(M), 'Moje docházka ví o uzavřeném měsíci (Upravit čas se neukáže)', y.d.uzavreno);
    y = await spr('doch_uloz', { id, prichod: M + '-10 07:30', odchod: M + '-10 16:30', pauzy: [] });
    over(y.kod === 423, 'změna v uzavřeném měsíci bez důvodu se odmítne', y.d);
    y = await spr('doch_smaz', { id });
    over(y.kod === 423, 'smazání v uzavřeném měsíci bez důvodu se odmítne', y.d);
    y = await spr('doch_uloz', { id: 0, uid: U, prichod: M + '-12 08:00', odchod: M + '-12 12:00', pauzy: [] });
    over(y.kod === 423, 'nová směna do uzavřeného měsíce bez důvodu se odmítne', y.d);
    y = await spr('doch_uloz', { id, prichod: M + '-10 07:30', odchod: M + '-10 16:30', pauzy: [], oprava: 'CI oprava' });
    over(y.kod === 200, 'oprava s důvodem projde', y.d);
    y = await spr('doch_zaznam&id=' + id);
    over(y.d.zaznam && y.d.zaznam.uzavreno && (y.d.zaznam.historie || []).some(h => h.nove && /Oprava po uzávěrce.*CI oprava/.test(h.nove.uzaverka || '')), 'důvod opravy je v historii záznamu', y.d.zaznam);
    y = await spr('doch_uzaverka&mesic=' + M);
    over(y.kod === 200 && y.d.uzaverka.opravy === 1, 'uzávěrka počítá opravy', y.d.uzaverka);
    y = await spr('doch_uzaverka', { mesic: M, akce: 'otevrit' });
    over(y.kod === 400, 'otevřít měsíc jde jen s důvodem', y.d);
    y = await spr('doch_uzaverka', { mesic: M, akce: 'otevrit', duvod: 'CI test' });
    over(y.kod === 200 && y.d.uzaverka.stav === 'otevreno' && y.d.uzaverka.duvod === 'CI test', 'správce měsíc znovu otevře', y.d);
    y = await spr('doch_smaz', { id });
    over(y.kod === 200, 'v otevřeném měsíci jde měnit bez důvodu', y.d);
  }

  /* zapomenutý odchod (návrh podle rozpisu, doplnění jedním klikem) a plán vs. skutečnost */
  async function zapomenutyAPlan(obs) {
    console.log('== Docházka – zapomenutý odchod, plán vs. skutečnost');
    const U = 'dhdemo3', loc = t => new Date(t).toLocaleString('sv-SE', { timeZone: 'Europe/Prague' }).slice(0, 16);   /* server počítá v pražském čase */
    let y = await spr('doch_nast', { zapomenutyPo: 60, zapomenutyMail: false });
    over(y.kod === 200 && y.d.nast.zapomenutyPo === 60 && y.d.nast.zapomenutyMail === false, 'nastavení zapomenutého odchodu', y.d.nast);
    const a = loc(Date.now() - 4 * 3600e3), b = loc(Date.now() - 100 * 60e3);
    y = await spr('doch_plan_uloz', { id: 0, uid: U, smeny: [{ den: a.slice(0, 10), od: a.slice(11), do: b.slice(11) }] });
    over(y.kod === 200, 'směna v rozpisu, která už skončila', y.d);
    y = await spr('doch_uloz', { id: 0, uid: U, prichod: a, odchod: '', pauzy: [] });
    const id = y.d.id;
    y = await spr('doch_dnes');
    const zp = (y.d.zapomenute || []).filter(x => x.id === id)[0];
    let navrh = zp && zp.navrh;
    if (!zp) { const k = await spr('doch_kontrola'); const kz = (k.d.zaznamy || []).filter(x => x.id === id)[0]; navrh = kz && kz.navrh; }
    over(navrh && navrh.slice(0, 16) === b, 'zapomenutý odchod se ukáže s návrhem = konec směny', { zp, navrh, b });
    y = await obs('doch_ukoncit', { id, odchod: b });
    over(y.kod === 403, 'obsluha nesmí doplnit odchod za jiné', y.d);
    y = await spr('doch_ukoncit', { id, odchod: loc(Date.now() + 3600e3) });
    over(y.kod === 400, 'odchod v budoucnosti server odmítne', y.d);
    y = await spr('doch_ukoncit', { id, odchod: b, podlePlanu: 1 });
    over(y.kod === 200 && y.d.min > 0, 'správce doplní odchod jedním klikem', y.d);
    y = await spr('doch_zaznam&id=' + id);
    over(y.d.zaznam && y.d.zaznam.odchod.slice(0, 16) === b && y.d.zaznam.pocita && /Zapomenutý odchod/.test(y.d.zaznam.poznamka), 'odchod zapsán, počítá se, poznámka v záznamu', y.d.zaznam);
    y = await spr('doch_dnes');
    over(!(y.d.zapomenute || []).some(x => x.id === id), 'po doplnění upozornění zmizí', y.d.zapomenute);
    await spr('doch_smaz', { id });
    /* plán vs. skutečnost ve starém měsíci */
    const M = '2020-05';
    y = await spr('doch_plan_uloz', { id: 0, uid: U, smeny: [{ den: M + '-04', od: '8:00', do: '16:00' }, { den: M + '-05', od: '8:00', do: '16:00' }] });
    over(y.kod === 200 && y.d.pocet === 2, 'dvě směny v rozpisu', y.d);
    y = await spr('doch_uloz', { id: 0, uid: U, prichod: M + '-04 08:20', odchod: M + '-04 17:00', pauzy: [] }); const r1 = y.d.id;
    y = await spr('doch_uloz', { id: 0, uid: U, prichod: M + '-06 10:00', odchod: M + '-06 12:00', pauzy: [] }); const r2 = y.d.id;
    y = await spr('doch_plan_vs&mesic=' + M);
    const x = (y.d.lide || []).filter(l => l.uid === U)[0];
    over(x && x.planMin === 960 && x.pozde === 1 && x.pozdeMin === 20 && x.dele === 1 && x.deleMin === 60 && x.ne === 1 && x.bez === 1 && x.bezMin === 120,
      'plán vs. skutečnost: pozdě, déle, nedorazil(a), bez rozpisu', x);
    over(x && x.skutMin === 520 + 120 && x.detail.length === 3, 'skutečné hodiny a rozpis po směnách', x);
    const dm = new Date(+M.slice(0, 4), +M.slice(5, 7), 0).getDate();
    y = await spr('doch_plan_vs&od=' + M + '-01&do=' + M + '-' + String(dm).padStart(2, '0'));
    const xt = (y.d.lide || []).filter(l => l.uid === U)[0];
    over(xt && xt.planMin === x.planMin && xt.skutMin === x.skutMin && y.d.od === M + '-01', 'plán vs. skutečnost jde i za zadané období (týden ve Výkazech)', xt);
    y = await obs('doch_plan_vs&mesic=' + M);
    over(y.kod === 403, 'obsluha přehled nevidí', y.d);
    await spr('doch_smaz', { id: r1 }); await spr('doch_smaz', { id: r2 });
    y = await spr('doch_plan&od=' + M + '-04&dny=2');
    for (const p of (y.d.plan || []).filter(p => p.uid === U)) await spr('doch_plan_smaz', { id: p.id });
    y = await spr('doch_plan&od=' + a.slice(0, 10) + '&dny=1');
    for (const p of (y.d.plan || []).filter(p => p.uid === U && p.od === String(+a.slice(11, 13)) + a.slice(13, 16))) await spr('doch_plan_smaz', { id: p.id });
    await spr('doch_nast', { zapomenutyMail: true });
  }

  /* změna PINu na píchačce samotným člověkem; volno a nepřítomnost (píchačka, správce, rozpis) */
  async function pinAVolno(obs, kio) {
    console.log('== Docházka – změna PINu na píchačce, volno a nepřítomnost');
    const U = 'dhdemo5', P0 = '1111', dnes = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Prague' }).slice(0, 10);
    const dd = n => { const d = new Date(dnes + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    let y = await kio('doch_kiosk_pin', { uid: U, pin: '0000', novy: '7314' });
    over(y.kod === 401, 'změna PINu se špatným starým PINem neprojde', y.d);
    y = await kio('doch_kiosk_pin', { uid: U, pin: P0, novy: '1234' });
    over(y.kod === 400 && /jednoduch/.test(y.d.chyba || ''), 'příliš jednoduchý PIN server odmítne', y.d);
    y = await kio('doch_kiosk_pin', { uid: U, pin: P0, novy: '73a4' });
    over(y.kod === 400, 'PIN, který nejsou 4 číslice, server odmítne', y.d);
    y = await kio('doch_kiosk_pin', { uid: U, pin: P0, novy: '7314' });
    over(y.kod === 200, 'člověk si na píchačce změní PIN', y.d);
    y = await kio('doch_kiosk_moje', { uid: U, pin: P0 });
    over(y.kod === 401, 'starý PIN přestal platit', y.d);
    y = await kio('doch_kiosk_moje', { uid: U, pin: '7314' });
    over(y.kod === 200 && Array.isArray(y.d.volno), 'nový PIN platí', y.d);
    y = await spr('doch_pin_ukaz', { id: U });
    over(y.kod === 200 && y.d.pin === '7314', 'správce vidí nový PIN', y.d);
    await spr('doch_pin', { id: U, pin: P0 });
    /* volno z píchačky: dovolená čeká, nemoc platí hned */
    y = await spr('doch_plan_uloz', { id: 0, uid: U, smeny: [{ den: dd(20), od: '8:00', do: '16:00', profese: 'recepce' }] });
    y = await kio('doch_kiosk_volno', { uid: U, pin: P0, typ: 'dovolena', od: dd(20), do: dd(22), pozn: 'CI dovolená' });
    const v1 = y.d.nova; over(y.kod === 200 && v1 && y.d.volno.some(v => v.id === v1 && v.stav === 'ceka'), 'obsluha zadá dovolenou – čeká na schválení', y.d);
    y = await kio('doch_kiosk_volno', { uid: U, pin: P0, typ: 'nemuzu', od: dd(21), do: dd(21) });
    over(y.kod === 409, 'překrývající se volno nejde zadat podruhé', y.d);
    y = await kio('doch_kiosk_volno', { uid: U, pin: P0, typ: 'dovolena', od: dd(-3), do: dd(-3) });
    over(y.kod === 400, 'dovolenou zpětně obsluha nezadá', y.d);
    y = await kio('doch_kiosk_volno', { uid: U, pin: P0, typ: 'nemoc', od: dd(30), do: dd(31) });
    const v2 = y.d.nova; over(y.kod === 200 && y.d.volno.some(v => v.id === v2 && v.stav === 'schvaleno'), 'nemoc platí hned', y.d);
    y = await spr('doch_plan&od=' + dd(20) + '&dny=7');
    over((y.d.volno || []).some(v => v.id === v1) && (y.d.konflikty || []).some(k => k.typ === 'volno' && k.uid === U), 'rozpis ukáže volno a hlídání hlásí směnu v den volna', y.d.konflikty);
    y = await spr('doch_kontrola');
    over(y.kod === 200 && (y.d.volno || []).some(v => v.id === v1 && v.smeny.some(p => p.den === dd(20))), 'správce vidí žádost o volno i se směnou v těch dnech', y.d.volno);
    y = await spr('doch_pocet');
    over(y.d.pocet >= 1, 'žádost o volno je v počtu ke schválení', y.d);
    y = await obs('doch_volno', { akce: 'vyridit', id: v1, schvalit: true });
    over(y.kod === 403, 'obsluha nesmí schvalovat volno', y.d);
    y = await spr('doch_volno', { akce: 'vyridit', id: v1, schvalit: true });
    over(y.kod === 200 && y.d.volno.stav === 'schvaleno', 'správce volno schválí', y.d);
    y = await spr('doch_volno', { akce: 'pridat', uid: U, typ: 'jine', od: dd(40), do: dd(40) });
    const v3 = y.d.id; over(y.kod === 200 && v3, 'správce zapíše volno za někoho (platí hned)', y.d);
    y = await spr('doch_volno&od=' + dd(0) + '&do=' + dd(60));
    over((y.d.volno || []).filter(v => [v1, v2, v3].includes(v.id) && v.stav === 'schvaleno').length === 3, 'přehled volna pro správce', y.d.volno);
    y = await kio('doch_kiosk_volno_zrus', { uid: U, pin: P0, id: v2 });
    over(y.kod === 200 && !y.d.volno.some(v => v.id === v2), 'obsluha své volno zruší', y.d);
    for (const id of [v1, v3]) await spr('doch_volno', { akce: 'zrus', id });
    y = await spr('doch_plan&od=' + dd(20) + '&dny=1');
    for (const p of (y.d.plan || []).filter(p => p.uid === U)) await spr('doch_plan_smaz', { id: p.id });
  }

  /* výměna směn (nabídka → převzetí → schválení správcem) a upozornění na změny rozpisu */
  async function vymenyAOznameni(obs, kio) {
    console.log('== Docházka – výměna směn a upozornění na změny rozpisu');
    const A = 'dhdemo6', B = 'dhdemo7', PA = '6931', PB = '7942', dnes = new Date().toLocaleString('sv-SE', { timeZone: 'Europe/Prague' }).slice(0, 10);
    const dd = n => { const d = new Date(dnes + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    await spr('doch_pin', { id: A, pin: PA }); await spr('doch_pin', { id: B, pin: PB });
    /* uvolnit dny +9 až +12 pro oba */
    let y = await spr('doch_plan&od=' + dd(9) + '&dny=4');
    for (const p of (y.d.plan || []).filter(p => p.uid === A || p.uid === B)) await spr('doch_plan_smaz', { id: p.id });
    await spr('doch_plan_uloz', { id: 0, uid: A, smeny: [{ den: dd(10), od: '9:00', do: '17:00', profese: 'recepce' }] });
    await spr('doch_plan_uloz', { id: 0, uid: B, smeny: [{ den: dd(11), od: '9:00', do: '17:00', profese: 'bar' }] });
    y = await kio('doch_kiosk_moje', { uid: A, pin: PA });
    const sm = ((y.d.vymeny || {}).smeny || []).find(p => p.den === dd(10));
    over(y.kod === 200 && sm, 'na píchačce jsou moje budoucí směny pro výměnu', y.d.vymeny);
    if (!sm) return;
    y = await kio('doch_kiosk_vymena', { uid: A, pin: PA, akce: 'nabidni', plan: sm.id, pozn: 'CI svatba' });
    const nab = (y.d.vymeny.smeny.find(p => p.id === sm.id) || {}).vymena;
    over(y.kod === 200 && nab && nab.stav === 'nabidka', 'člověk nabídne směnu k výměně', y.d);
    over(nab && nab.pozn === 'CI svatba', 'poznámka při nabídce směny se uloží', nab);
    y = await kio('doch_kiosk_vymena', { uid: A, pin: PA, akce: 'nabidni', plan: sm.id });
    over(y.kod === 409, 'stejnou směnu nejde nabídnout dvakrát', y.d);
    y = await kio('doch_kiosk_vymena', { uid: A, pin: PA, akce: 'prevezmi', id: nab.id });
    over(y.kod === 400, 'vlastní směnu převzít nejde', y.d);
    /* B má volno v ten den → převzít nejde */
    y = await spr('doch_volno', { akce: 'pridat', uid: B, typ: 'jine', od: dd(10), do: dd(10) });
    const vb = y.d.id;
    y = await kio('doch_kiosk_moje', { uid: B, pin: PB });
    over((y.d.vymeny.nabidky || []).some(v => v.id === nab.id && /volno/.test(v.prekazka || '')), 'kolega vidí nabídku i proč si ji vzít nemůže', y.d.vymeny.nabidky);
    over((y.d.vymeny.nabidky || []).some(v => v.id === nab.id && v.pozn === 'CI svatba'), 'kolega u nabídky vidí poznámku', y.d.vymeny.nabidky);
    y = await kio('doch_kiosk_vymena', { uid: B, pin: PB, akce: 'prevezmi', id: nab.id });
    over(y.kod === 409 && /volno/.test(y.d.chyba || ''), 'kdo má ten den volno, směnu nepřevezme', y.d);
    await spr('doch_volno', { akce: 'zrus', id: vb });
    y = await kio('doch_kiosk_vymena', { uid: B, pin: PB, akce: 'prevezmi', id: nab.id });
    over(y.kod === 200 && y.d.vymeny.moje.some(v => v.id === nab.id && v.stav === 'prevzato'), 'kolega směnu převezme – čeká na správce', y.d);
    y = await spr('doch_kontrola');
    over((y.d.vymeny || []).some(v => v.id === nab.id && v.stav === 'prevzato' && v.komu === B), 'správce vidí výměnu v Ke schválení', y.d.vymeny);
    y = await spr('doch_pocet');
    over(y.d.pocet >= 1, 'výměna je v počtu ke schválení', y.d);
    y = await obs('doch_vymeny', { id: nab.id, schvalit: true });
    over(y.kod === 403, 'obsluha nesmí výměnu schválit', y.d);
    y = await spr('doch_vymeny', { id: nab.id, schvalit: true });
    over(y.kod === 200 && y.d.vymena.stav === 'schvaleno', 'správce výměnu schválí jedním klikem', y.d);
    y = await spr('doch_plan&od=' + dd(10) + '&dny=1');
    over((y.d.plan || []).some(p => p.id === sm.id && p.uid === B), 'po schválení má směnu kolega', y.d.plan);
    /* nabídka zmizí, když správce směnu smaže */
    const smB = (y.d.plan || []).find(p => p.id === sm.id);
    y = await kio('doch_kiosk_vymena', { uid: B, pin: PB, akce: 'nabidni', plan: smB.id });
    const n2 = (y.d.vymeny.smeny.find(p => p.id === smB.id) || {}).vymena;
    over(y.kod === 200 && n2, 'převzatou směnu jde zase nabídnout', y.d);
    await spr('doch_plan_smaz', { id: smB.id });
    y = await spr('doch_vymeny');
    over((y.d.vymeny || []).some(v => v.id === n2.id && v.stav === 'zruseno'), 'smazáním směny se nabídka sama zruší', y.d.vymeny);
    y = await spr('doch_plan&od=' + dd(11) + '&dny=1');
    for (const p of (y.d.plan || []).filter(p => p.uid === B)) await spr('doch_plan_smaz', { id: p.id });
    /* upozornění: obyčejný (ne ukázkový) člověk s e-mailem */
    if (!uid) return;
    y = await spr('doch_uziv_uloz', { id: uid, eviduje: true, profil: false, uvazek: 'DPP', sazba: '', upozorneni: 'sms' });
    over(y.kod === 200 && y.d.lide.some(u => u.id === uid && u.upozorneni === 'email'), 'neznámý způsob upozornění se uloží jako e-mail (SMS už nejsou)', y.d.lide && y.d.lide.find(u => u.id === uid));
    y = await spr('doch_uziv_uloz', { id: uid, eviduje: true, profil: false, uvazek: 'DPP', sazba: '', upozorneni: 'ne' });
    over(y.kod === 200 && y.d.lide.some(u => u.id === uid && u.upozorneni === 'ne'), 'správce uloží „neposílat“', y.d.lide && y.d.lide.find(u => u.id === uid));
    await spr('doch_uziv_uloz', { id: uid, eviduje: true, profil: false, uvazek: 'DPP', sazba: '', upozorneni: 'email' });
    await spr('doch_oznameni', { akce: 'oznacit' });
    y = await spr('doch_oznameni');
    over(y.kod === 200 && !(y.d.zmeny || []).some(z => z.uid === uid), 'po označení nejsou žádné změny k oznámení', y.d);
    await spr('doch_plan_uloz', { id: 0, uid, smeny: [{ den: dd(27), od: '8:00', do: '14:00', profese: 'recepce' }, { den: dd(28), od: '8:00', do: '14:00' }] });
    y = await spr('doch_oznameni');
    let z = (y.d.zmeny || []).find(z => z.uid === uid);
    over(z && z.pridano.length === 2, 'nové směny jsou ve změnách k oznámení', y.d);
    y = await spr('doch_plan&od=' + dd(27) + '&dny=2');
    over(y.d.oznamit >= 1, 'Směny ukazují počet lidí se změnou', y.d.oznamit);
    const P27 = (y.d.plan || []).filter(p => p.uid === uid);
    await spr('doch_oznameni', { akce: 'poslat', uids: [uid] });
    const p27 = P27.find(p => p.den === dd(27)), p28 = P27.find(p => p.den === dd(28));
    await spr('doch_plan_uloz', { id: p27.id, uid, den: dd(27), od: '10:00', do: '16:00', profese: 'recepce' });
    await spr('doch_plan_smaz', { id: p28.id });
    y = await spr('doch_oznameni');
    z = (y.d.zmeny || []).find(z => z.uid === uid);
    over(z && z.zmeneno.length === 1 && /10:00–16:00/.test(z.zmeneno[0]) && z.zruseno.length === 1 && !z.pridano.length, 'po odeslání se hlásí jen nové změny (posun času, zrušení)', z);
    y = await obs('doch_oznameni', { akce: 'poslat' });
    over(y.kod === 403, 'obsluha nesmí rozesílat oznámení', y.d);
    y = await spr('doch_oznameni', { akce: 'poslat', uids: [uid] });
    over(y.kod === 200 && y.d.vysledek.lide === 1 && !(y.d.zmeny || []).some(z => z.uid === uid), 'odeslání změny vyřídí', y.d);
    y = await spr('doch_plan&od=' + dd(27) + '&dny=2');
    for (const p of (y.d.plan || []).filter(p => p.uid === uid)) await spr('doch_plan_smaz', { id: p.id });
    await spr('doch_oznameni', { akce: 'oznacit', uids: [uid] });
    /* člověk s rozpisem, ale bez evidence docházky, se v oznámení taky objeví (dřív zůstalo okno prázdné) */
    await spr('doch_uziv_prava', { id: uid, eviduje: false, profil: false });
    await spr('doch_plan_uloz', { id: 0, uid, smeny: [{ den: dd(29), od: '8:00', do: '14:00', profese: 'recepce' }] });
    y = await spr('doch_oznameni');
    z = (y.d.zmeny || []).find(z => z.uid === uid);
    over(z && z.pridano.length === 1, 'člověk s rozpisem bez evidence docházky je v oznámení', y.d);
    y = await spr('doch_plan&od=' + dd(29) + '&dny=1');
    for (const p of (y.d.plan || []).filter(p => p.uid === uid)) await spr('doch_plan_smaz', { id: p.id });
    await spr('doch_oznameni', { akce: 'oznacit', uids: [uid] });
    await spr('doch_uziv_prava', { id: uid, eviduje: true, profil: false });
    /* přesun směny na jiný den se hlásí jako změna – i v nedávných (už proběhlých) dnech */
    await spr('doch_plan_uloz', { id: 0, uid, smeny: [{ den: dd(-3), od: '8:00', do: '14:00', profese: 'recepce' }] });
    await spr('doch_oznameni', { akce: 'oznacit', uids: [uid] });
    y = await spr('doch_plan&od=' + dd(-3) + '&dny=1');
    const pm = (y.d.plan || []).find(p => p.uid === uid);
    y = pm ? await spr('doch_plan_presun', { id: pm.id, uid, den: dd(-2) }) : { kod: 0 };
    over(y.kod === 200, 'směna se přesune na jiný den', y.d);
    y = await spr('doch_oznameni');
    z = (y.d.zmeny || []).find(z => z.uid === uid);
    over(z && z.pridano.length === 1 && z.zruseno.length === 1, 'přesun na jiný den je ve změnách (nová + zrušená směna)', z);
    y = await spr('doch_plan&od=' + dd(-2) + '&dny=1');
    for (const p of (y.d.plan || []).filter(p => p.uid === uid)) await spr('doch_plan_smaz', { id: p.id });
    await spr('doch_oznameni', { akce: 'oznacit', uids: [uid] });
  }

  /* šablony směn, přetahování, kopie týdne, hlídání rozpisu, sdílení rozpisu bez citlivých údajů */
  async function rozpisNastroje(obs) {
    console.log('== Docházka – šablony, přetahování, hlídání, sdílení rozpisu');
    let y = await spr('doch_sablony');
    const S0 = y.d.sablony || [];
    over(y.kod === 200 && Array.isArray(S0), 'seznam šablon směn', y.d);
    y = await obs('doch_sablony', { sablony: [] });
    over(y.kod === 403, 'obsluha nesmí měnit šablony', y.d);
    y = await spr('doch_sablony', { sablony: [{ nazev: 'CI ranní', od: '6:00', do: '6:00' }] });
    over(y.kod >= 400, 'šablonu se stejným začátkem a koncem server odmítne', y.d);
    y = await spr('doch_sablony', { sablony: S0.concat([{ id: '', nazev: 'CI noční', od: '22:00', do: '06:00', profese: 'recepce', barva: '#123456' }]) });
    const sn = (y.d.sablony || []).filter(s => s.nazev === 'CI noční')[0];
    over(y.kod === 200 && sn && sn.od === '22:00' && sn.do === '6:00' && sn.profese === 'recepce', 'správce přidá šablonu (čas, profese)', y.d);
    y = await spr('doch_sablony', { sablony: S0 });
    over(y.kod === 200 && y.d.sablony.length === S0.length, 'šablony vráceny zpět', y.d);
    /* přetahování a kopie týdne – daleko v budoucnu, ať nic neruší */
    const po = '2031-03-03', U1 = 'dhdemo1', U2 = 'dhdemo2';
    /* Přidat směny: každý den si nese vlastní šablonu (čas + profese) */
    y = await spr('doch_plan_uloz', { id: 0, uid: U1, smeny: [{ den: '2031-04-07', od: '6:00', do: '14:00', profese: 'recepce' }, { den: '2031-04-08', od: '14:00', do: '22:00', profese: '' }], profese: 'recepce' });
    over(y.kod === 200 && y.d.pocet === 2, 'směny s různou šablonou v jednom uložení', y.d);
    y = await spr('doch_plan&od=2031-04-07&dny=2');
    const PS = (y.d.plan || []).filter(p => p.uid === U1);
    const ps1 = PS.filter(p => p.den === '2031-04-07')[0], ps2 = PS.filter(p => p.den === '2031-04-08')[0];
    over(ps1 && ps2 && ps1.od === '6:00' && (ps1.profese || '') === 'recepce' && ps2.od === '14:00' && !ps2.profese, 'každá směna má svůj čas a profesi (druhá den nepřepsal)', PS);
    for (const x of PS) await spr('doch_plan_smaz', { id: x.id });
    y = await spr('doch_plan_uloz', { id: 0, uid: U1, smeny: [{ den: '2031-04-07', od: '6:00', do: '14:00', profese: 'nic-takoveho' }] });
    over(y.kod >= 400, 'neznámou profesi u jednotlivé směny server odmítne', y.d);
    y = await spr('doch_plan_uloz', { id: 0, uid: U1, smeny: [{ den: po, od: '14:00', do: '22:00' }, { den: '2031-03-04', od: '6:00', do: '14:00' }], profese: 'recepce' });
    over(y.kod === 200 && y.d.pocet === 2, 'směny pro test přetahování', y.d);
    y = await spr('doch_plan&od=' + po + '&dny=7');
    const P = (y.d.plan || []).filter(p => p.uid === U1);
    over((y.d.konflikty || []).some(k => k.typ === 'odpocinek' && k.uid === U1), 'hlídání: odpočinek pod 11 h mezi směnami', y.d.konflikty);
    y = await obs('doch_plan_presun', { id: P[0].id, uid: U2, den: '2031-03-05' });
    over(y.kod === 403, 'obsluha nesmí přesouvat směny', y.d);
    y = await spr('doch_plan_presun', { id: P[0].id, uid: U2, den: '2031-03-05' });
    over(y.kod === 200, 'správce přesune směnu na jiného člověka a den', y.d);
    y = await spr('doch_plan_presun', { id: P[1].id, uid: U2, den: '2031-03-05', kopie: true });
    over(y.kod === 200 && y.d.id !== P[1].id, 'kopie směny přetažením (s Ctrl)', y.d);
    y = await spr('doch_plan_presun', { id: P[1].id, uid: U2, den: '2031-03-05', kopie: true });
    over(y.kod >= 400, 'stejnou směnu podruhé na stejný den nezdvojí', y.d);
    y = await spr('doch_plan_presun', { id: P[0].id, uid: U2, den: '2031-03-05', kopie: true });
    y = await spr('doch_plan&od=' + po + '&dny=7');
    over((y.d.konflikty || []).some(k => k.typ === 'prekryv' && k.uid === U2), 'hlídání: překryv směn', y.d.konflikty);
    y = await spr('doch_nast', { hlidatPrekryv: false, hlidatDpp: false });
    over(y.kod === 200 && y.d.nast.hlidatPrekryv === false && y.d.nast.hlidatDpp === false, 'hlídání překryvu a DPP jde vypnout', y.d);
    y = await spr('doch_plan&od=' + po + '&dny=7');
    over(!(y.d.konflikty || []).some(k => k.typ === 'prekryv' || k.typ === 'dpp'), 'vypnuté hlídání nic nehlásí', y.d.konflikty);
    await spr('doch_nast', { hlidatPrekryv: true, hlidatDpp: true });
    y = await spr('doch_plan_kopie', { z: po, na: '2031-03-10', tydnu: 2 });
    over(y.kod === 200 && y.d.pocet === 8, 'kopie týdne na 2 týdny dopředu', y.d);
    y = await spr('doch_plan_kopie', { z: po, na: '2031-03-10', tydnu: 2 });
    over(y.kod === 200 && y.d.pocet === 0, 'opakovaná kopie týdne nic nezdvojí', y.d);
    /* sdílení */
    y = await obs('doch_sdileni', { akce: 'novy', uid: '' });
    over(y.kod === 403, 'obsluha nesmí vytvářet odkazy na rozpis', y.d);
    y = await spr('doch_sdileni', { akce: 'novy', uid: '' });
    const T = (y.d.odkazy || []).filter(o => !o.uid)[0];
    y = await spr('doch_sdileni', { akce: 'novy', uid: U2 });
    const O = (y.d.odkazy || []).filter(o => o.uid === U2)[0];
    over(T && O && /^[a-f0-9]{64}$/.test(O.token), 'odkaz pro tým i osobní odkaz', y.d);
    const ver = klient();
    y = await ver('doch_rozpis_sdil&t=' + T.token + '&tyden=0');
    const txt = JSON.stringify(y.d);
    over(y.kod === 200 && y.d.typ === 'tym' && !/sazba|pin|uvazek|pozn|uid|prichod/i.test(txt), 'týmový rozpis bez přihlášení a bez citlivých údajů', y.d);
    y = await ver('doch_rozpis_sdil&t=' + O.token);
    over(y.kod === 200 && y.d.typ === 'osoba' && (y.d.smeny || []).every(s => !s.kdo) && !/sazba|pin|uvazek/i.test(JSON.stringify(y.d)), 'osobní rozpis: jen vlastní směny', y.d);
    y = await ver('doch_rozpis_sdil&t=' + 'a'.repeat(64));
    over(y.kod === 404, 'neznámý odkaz neplatí', y.d);
    await spr('doch_sdileni', { akce: 'zrus', id: T.id });
    await spr('doch_sdileni', { akce: 'zrus', id: O.id });
    y = await ver('doch_rozpis_sdil&t=' + O.token);
    over(y.kod === 404, 'zrušený odkaz přestane fungovat', y.d);
  }

  async function uklid(u) {
    if (ids.length) { const y = await spr('rez', { upsert: [], smaz: ids }); over(y.kod === 200, 'správce smaže testovací rezervace', y.d); }
    if (u) await spr('uziv_smaz', { id: u });
  }
})().catch(e => { console.error(e); process.exit(1); });

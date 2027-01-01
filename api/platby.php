<?php
/* =====================================================================
   Kemp Krumlov – PLATBY (příchozí platby z účtu, párování s rezervacemi, faktury)
   Adresa: /api/?a=platby&co=<akce>   (jen přihlášená administrace)

   Zdroj plateb (nastavení 'rezim'):
     - 'rucne' platby zadané ručně v Platbách a označené v rezervaci (Záloha zaplacena / Zaplaceno celé),
     - 'kb'    navíc pohyby z Komerční banky – KB API (PSD2 / Account Information), funkce kk_banka_*.
   Každý pohyb na účtu se uloží jednou (zdroj + ext_id) a hned se zkusí spárovat
   s rezervací podle variabilního symbolu (VS = číslice z čísla rezervace, max. 10).

   Stav platby rezervace se počítá jen ze spárovaných plateb (kk_platby_ef_rez) a po každé změně
   se propíše do rezervace (kk_platby_propis): záloha zaplacena / zaplaceno celé + e-mail „Záloha přijata“.
   Zkušební data (Nastavení → Zkušební data): pohyby se zdrojem 'demo' a faktury s demo = 1,
   patří jen ke zkušebním rezervacím (ukazka = 1) a jdou celé smazat.

   Tabulky (jen přidané, nic stávajícího se nemění; verze v kk_meta 'schema_platby'):
     kk_platby   pohyby na účtu
     kk_faktury  vystavené faktury (číslo + otisk údajů, PDF skládá prohlížeč)
   ===================================================================== */

if (!defined('KK_API')) { http_response_code(403); exit; }

const KK_PLATBY_SCHEMA = 1;

function kk_platby_instaluj() {
  $db = kk_db();
  $v = 0;
  try { $v = (int) $db->query("SELECT v FROM kk_meta WHERE k = 'schema_platby'")->fetchColumn(); } catch (PDOException $e) { $v = 0; }
  if ($v >= KK_PLATBY_SCHEMA) return;
  try { $a = kk_pdo(true); } catch (PDOException $e) { $a = kk_pdo(false); }
  $T = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_czech_ci';
  $a->exec("CREATE TABLE IF NOT EXISTS kk_platby (
     id VARCHAR(40) NOT NULL PRIMARY KEY,
     zdroj VARCHAR(10) NOT NULL DEFAULT 'demo',
     ext_id VARCHAR(80) NOT NULL,
     datum DATE NOT NULL,
     castka DECIMAL(12,2) NOT NULL,
     mena VARCHAR(3) NOT NULL DEFAULT 'CZK',
     vs VARCHAR(10) NULL,
     ks VARCHAR(10) NULL,
     ss VARCHAR(10) NULL,
     protiucet VARCHAR(60) NULL,
     nazev VARCHAR(160) NULL,
     zprava VARCHAR(255) NULL,
     rez_id VARCHAR(40) NULL,
     stav VARCHAR(10) NOT NULL DEFAULT 'nova',
     parovani VARCHAR(10) NULL,
     data LONGTEXT NULL,
     created_at DATETIME NULL,
     updated_at DATETIME NULL,
     UNIQUE KEY kk_platby_ext (zdroj, ext_id),
     KEY kk_platby_rez (rez_id),
     KEY kk_platby_vs (vs),
     KEY kk_platby_datum (datum)) $T");
  $a->exec("CREATE TABLE IF NOT EXISTS kk_faktury (
     id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
     cislo VARCHAR(20) NOT NULL,
     rez_id VARCHAR(40) NOT NULL,
     vystaveno DATE NOT NULL,
     demo TINYINT(1) NOT NULL DEFAULT 0,
     data LONGTEXT NOT NULL,
     created_at DATETIME NULL,
     updated_at DATETIME NULL,
     UNIQUE KEY kk_faktury_cislo (cislo),
     KEY kk_faktury_rez (rez_id)) $T");
  $a->prepare("REPLACE INTO kk_meta (k, v) VALUES ('schema_platby', ?)")->execute([(string) KK_PLATBY_SCHEMA]);
}

/* ---------------- nastavení (kk_meta, ne kk_kv – kk_kv se posílá i návštěvníkům webu) ---------------- */
function kk_platby_nast_vychozi() {
  return [
    'rezim' => 'rucne',           // rucne | kb
    'autoVs' => true,             // automaticky párovat podle VS
    'navrhy' => true,             // navrhovat podle částky a jména
    'posledniSync' => 0,
    'dodavatel' => [
      'nazev' => 'Libor Pokorný – Kemp Krumlov',
      'adresa' => "Domoradice 107\n381 01 Český Krumlov",
      'ico' => '02080109',
      'dic' => '',
      'platceDph' => false,
      'email' => 'kempkrumlov2017@gmail.com',
      'telefon' => '',
      'rejstrik' => 'Fyzická osoba zapsaná v živnostenském rejstříku.',
    ],
    'faktura' => ['rada' => '', 'splatnostDni' => 7, 'poznamka' => 'Děkujeme za návštěvu a těšíme se na vás zase u řeky.'],
  ];
}
function kk_platby_nast() {
  $v = kk_db()->query("SELECT v FROM kk_meta WHERE k = 'platby_nast'")->fetchColumn();
  $n = $v ? json_decode($v, true) : null;
  $d = kk_platby_nast_vychozi();
  if (!is_array($n)) return $d;
  $n = array_replace($d, $n);
  $n['dodavatel'] = array_replace($d['dodavatel'], (array) ($n['dodavatel'] ?? []));
  $n['faktura'] = array_replace($d['faktura'], (array) ($n['faktura'] ?? []));
  if ($n['rezim'] !== 'kb' || !kk_banka_kb_pripravena()) $n['rezim'] = 'rucne';
  unset($n['propisovat']);
  return $n;
}
function kk_platby_nast_uloz($n) {
  kk_db()->prepare("REPLACE INTO kk_meta (k, v) VALUES ('platby_nast', ?)")->execute([json_encode($n, JSON_UNESCAPED_UNICODE)]);
}

/* ---------------- variabilní symbol rezervace (stejně jako QR platba v e-mailu: číslice z čísla, posledních 10) ---------------- */
function kk_vs($cislo) { $d = preg_replace('/\D/', '', (string) $cislo); return substr($d, -10); }
function kk_vs_norm($vs) { return ltrim(preg_replace('/\D/', '', (string) $vs), '0'); }

/* ---------------- banka: zdroj pohybů ---------------- */
/* KB API – přístupové údaje patří do private/.env (nikdy do databáze ani do repozitáře):
     KB_CLIENT_ID, KB_CLIENT_SECRET   aplikace registrovaná na portálu KB API (developers.kb.cz)
     KB_API_KEY                       klíč k API (hlavička apiKey)
     KB_REFRESH_TOKEN                 dlouhodobý token z jednorázového souhlasu majitele účtu (SCA)
     KB_IBAN                          účet kempu, ze kterého se stahují pohyby
     KB_SANDBOX=1                     sandbox banky (jen při zkoušení napojení)
   Postup napojení: registrace aplikace → souhlas majitele účtu v internetovém bankovnictví →
   refresh token do .env → v administraci Nastavení → Platby přepnout zdroj na „Komerční banka“. */
function kk_banka_kb_pripravena() {
  return (bool) (kk_env('KB_CLIENT_ID') && kk_env('KB_CLIENT_SECRET') && kk_env('KB_API_KEY') && kk_env('KB_REFRESH_TOKEN') && kk_env('KB_IBAN'));
}
/* vrací pole pohybů v jednotném tvaru:
   ['ext_id','datum'=>'Y-m-d','castka'=>float (+ příchozí, − odchozí),'mena','vs','ks','ss','protiucet','nazev','zprava'] */
function kk_banka_kb_pohyby($od) {
  if (!kk_banka_kb_pripravena()) throw new Exception('KB API není nastavené (chybí údaje v private/.env).');
  /* TODO po získání přístupu:
     1) POST token endpoint (grant_type=refresh_token) → access_token
     2) GET  /accounts → najít účet podle KB_IBAN → accountId
     3) GET  /accounts/{accountId}/transactions?fromDate=$od (stránkovat)
     4) převést každou transakci: id → ext_id, bookingDate → datum, amount.value × (creditDebitIndicator=DBIT ? −1 : 1),
        variableSymbol / constantSymbol / specificSymbol, counterParty account + name, remittance info → zprava */
  throw new Exception('Stahování pohybů z KB API není v této verzi dokončené.');
}

/* ---------------- uložení pohybů + automatické párování ---------------- */
/* platba hotově / kartou na recepci (ne přes účet): zapsaná jako „Hotově na recepci“, nebo ručně zadaná bez VS a protiúčtu */
const KK_SQL_HOTOVE = "(nazev LIKE 'Hotov%' OR (zdroj = 'rucne' AND COALESCE(vs, '') = '' AND COALESCE(protiucet, '') = ''))";
function kk_platba_hotove($r) { return (bool) preg_match('/^hotov/iu', (string) ($r['nazev'] ?? '')) || (($r['zdroj'] ?? '') === 'rucne' && (string) ($r['vs'] ?? '') === '' && (string) ($r['protiucet'] ?? '') === ''); }
function kk_platba_ven($r) {
  $d = $r['data'] ? json_decode($r['data'], true) : [];
  return [
    'id' => $r['id'], 'zdroj' => $r['zdroj'], 'datum' => $r['datum'], 'castka' => (float) $r['castka'], 'mena' => $r['mena'],
    'vs' => $r['vs'] ?? '', 'ks' => $r['ks'] ?? '', 'ss' => $r['ss'] ?? '', 'protiucet' => $r['protiucet'] ?? '', 'nazev' => $r['nazev'] ?? '',
    'zprava' => $r['zprava'] ?? '', 'rez' => $r['rez_id'], 'stav' => $r['stav'], 'parovani' => $r['parovani'],
    'pozn' => $d['pozn'] ?? '', 'hist' => $d['hist'] ?? [], 'zruseno' => $d['zruseno'] ?? null, 'pridano' => $r['created_at'], 'hotove' => kk_platba_hotove($r),
  ];
}
function kk_platba($id) {
  $s = kk_db()->prepare("SELECT * FROM kk_platby WHERE id = ?"); $s->execute([$id]); $r = $s->fetch();
  return $r ?: null;
}
function kk_platba_hist(&$data, $kdo, $co) {
  $data['hist'] = array_slice(array_merge((array) ($data['hist'] ?? []), [['t' => kk_ms(), 'kdo' => $kdo, 'co' => $co]]), -100);
}
function kk_platby_vloz($pohyby, $zdroj, $kdo) {
  $db = kk_db(); $n = 0;
  $s = $db->prepare("INSERT IGNORE INTO kk_platby (id, zdroj, ext_id, datum, castka, mena, vs, ks, ss, protiucet, nazev, zprava, stav, data, created_at, updated_at)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'nova', ?, NOW(), NOW())");
  foreach ($pohyby as $p) {
    $d = []; kk_platba_hist($d, $kdo, $zdroj === 'rucne' ? 'Platba zadána ručně' : 'Načteno z banky');
    if (!empty($p['pozn'])) $d['pozn'] = mb_substr((string) $p['pozn'], 0, 500);
    $s->execute([kk_id('p'), $zdroj, mb_substr((string) $p['ext_id'], 0, 80), $p['datum'], round((float) $p['castka'], 2), $p['mena'] ?? 'CZK',
      ($p['vs'] ?? '') !== '' ? substr(preg_replace('/\D/', '', $p['vs']), 0, 10) : null,
      ($p['ks'] ?? '') ?: null, ($p['ss'] ?? '') ?: null, mb_substr((string) ($p['protiucet'] ?? ''), 0, 60) ?: null,
      mb_substr((string) ($p['nazev'] ?? ''), 0, 160) ?: null, mb_substr((string) ($p['zprava'] ?? ''), 0, 255) ?: null,
      json_encode($d, JSON_UNESCAPED_UNICODE)]);
    $n += $s->rowCount();
  }
  return $n;
}
/* rezervace, ke kterým jde platba přiřadit: VS → [id, …] */
function kk_platby_rez_vs() {
  $m = [];
  foreach (kk_db()->query("SELECT id, cislo, stav FROM kk_rezervace WHERE smazano = 0 AND stav <> 'blk' AND cislo IS NOT NULL")->fetchAll() as $r) {
    $v = kk_vs_norm(kk_vs($r['cislo'])); if ($v === '') continue;
    $m[$v][] = $r['id'];
  }
  return $m;
}
function kk_platby_auto($kdo) {
  $n = kk_platby_nast(); if (!$n['autoVs']) return 0;
  $db = kk_db(); $M = kk_platby_rez_vs(); $k = 0;
  $u = $db->prepare("UPDATE kk_platby SET rez_id = ?, stav = 'sparovana', parovani = 'auto', data = ?, updated_at = NOW() WHERE id = ? AND stav = 'nova'");
  foreach ($db->query("SELECT * FROM kk_platby WHERE stav = 'nova' AND castka > 0 AND vs IS NOT NULL")->fetchAll() as $p) {
    $v = kk_vs_norm($p['vs']);
    if ($v === '' || empty($M[$v]) || count($M[$v]) !== 1) continue;
    $d = $p['data'] ? json_decode($p['data'], true) : [];
    kk_platba_hist($d, $kdo, 'Automaticky spárováno podle VS ' . $p['vs']);
    $u->execute([$M[$v][0], json_encode($d, JSON_UNESCAPED_UNICODE), $p['id']]);
    $k += $u->rowCount();
  }
  return $k;
}

/* ---------------- pro cron a jiné moduly ---------------- */
/* stažení pohybů z KB + automatické spárování podle VS. Volat z kk_cron PŘED kk_propadle.
   Bez napojené banky nedělá nic. Vrací ['nove'=>n,'sparovano'=>n] nebo null. */
function kk_platby_cron() {
  kk_platby_instaluj(); $n = kk_platby_nast();
  if ($n['rezim'] !== 'kb' || !kk_banka_kb_pripravena()) return null;
  $od = date('Y-m-d', $n['posledniSync'] ? $n['posledniSync'] - 3 * 86400 : strtotime('-60 days'));
  try { $nove = kk_platby_vloz(kk_banka_kb_pohyby($od), 'kb', 'Banka'); }
  catch (Throwable $e) { error_log('KK platby cron: ' . $e->getMessage()); return null; }
  $sp = kk_platby_auto('Automaticky');
  $n['posledniSync'] = time(); kk_platby_nast_uloz($n);
  $pr = kk_platby_propis('Banka');
  return ['nove' => $nove, 'sparovano' => $sp, 'propsano' => $pr];
}
/* kolik peněz k rezervaci skutečně přišlo (spárované příchozí platby z účtu i ručně zadané – hotově/kartou na recepci) */
function kk_platby_prijato($rezId) {
  kk_platby_instaluj();
  $s = kk_db()->prepare("SELECT COALESCE(SUM(castka), 0) FROM kk_platby WHERE rez_id = ? AND stav = 'sparovana' AND castka > 0");
  $s->execute([(string) $rezId]);
  return round((float) $s->fetchColumn(), 2);
}

/* Stav platby rezervace z JEDINÉHO zdroje: spárovaných příchozích plateb (z účtu i ručně zadaných – hotově/kartou).
   Ruční označení v rezervaci se nepočítá, takže po zrušení spárování, zrušení platby nebo přesunu platby se vše přepočítá samo.
   Pravidlo zálohy: se zálohou se čeká jen na zálohu (pak „zal“), bez zálohy na celou částku; celé zaplaceno = „vse“.
   Vrací null, když rezervace žádnou platbu předem nečeká a nic nepřišlo (platí na místě). */
function kk_platby_ef_rez($r, $prijato, $posledni = null, $hotove = 0.0) {
  $p = is_array($r['platba'] ?? null) ? $r['platba'] : []; $ce = round((float) ($r['cena'] ?? 0), 2);
  $zal = round(min($ce, (float) ($p['zaloha'] ?? 0)), 2); $zap = round((float) $prijato, 2);
  if (!$p && $zap <= 0) return null;
  $st = ($ce > 0 && $zap >= $ce - 0.5) ? 'vse' : (($zal > 0 && $zap >= $zal - 0.5) ? 'zal' : 'ceka');
  $kdy = $posledni ? strtotime($posledni . ' 12:00:00') * 1000 : (int) ($p['kdy'] ?? 0);
  return ['stav' => $st, 'zaloha' => $zal, 'splatnost' => (string) ($p['splatnost'] ?? ''), 'zaplaceno' => $zap, 'zbyva' => max(0, round($ce - $zap, 2)), 'kdy' => $kdy,
    'z_uctu' => round($zap - (float) $hotove, 2), 'hotove' => round((float) $hotove, 2)]; /* zaplaceno = z účtu + hotově */
}
/* rezervace ručně označená jako zaplacená (záloha / celé) → chybějící částka se zapíše jako platba hotově na recepci, spárovaná s rezervací.
   Stav platby se tak i dál počítá jen ze spárovaných plateb. */
function kk_platby_z_oznaceni($r, $kdo, $pozn = 'Označeno v rezervaci') {
  kk_platby_instaluj();
  $p = (array) ($r['platba'] ?? []); $ce = round((float) ($r['cena'] ?? 0), 2);
  $cil = ($p['stav'] ?? '') === 'vse' ? $ce : round(min($ce, (float) ($p['zaloha'] ?? 0)), 2);
  $chybi = round($cil - kk_platby_prijato($r['id']), 2);
  if ($chybi < 1) return 0;
  $id = kk_id('r');
  kk_platby_vloz([['ext_id' => $id, 'datum' => date('Y-m-d'), 'castka' => $chybi, 'vs' => '', 'nazev' => 'Hotově na recepci', 'zprava' => (($p['stav'] ?? '') === 'vse' ? 'Doplatek ' : 'Zaloha ') . ($r['cislo'] ?? ''), 'pozn' => $pozn]], 'rucne', $kdo);
  $s = kk_db()->prepare("SELECT * FROM kk_platby WHERE zdroj = 'rucne' AND ext_id = ?"); $s->execute([$id]); $x = $s->fetch(); if (!$x) return 0;
  $d = json_decode($x['data'] ?: '{}', true) ?: []; kk_platba_hist($d, $kdo, 'Zaplaceno na místě – označeno v rezervaci ' . ($r['cislo'] ?? '') . ' ' . ($r['jmeno'] ?? ''));
  kk_db()->prepare("UPDATE kk_platby SET rez_id = ?, stav = 'sparovana', parovani = 'rucne', data = ?, updated_at = NOW() WHERE id = ?")->execute([$r['id'], json_encode($d, JSON_UNESCAPED_UNICODE), $x['id']]);
  return $chybi;
}
/* přepočet pro všechny živé rezervace (posílá se s každou odpovědí Plateb, tj. po každém spárování, zrušení spárování, ruční platbě i zrušení platby) */
function kk_platby_ef_vse() {
  $db = kk_db(); $S = [];
  foreach ($db->query("SELECT rez_id, SUM(castka) s, MAX(datum) d, SUM(CASE WHEN " . KK_SQL_HOTOVE . " THEN castka ELSE 0 END) h FROM kk_platby WHERE stav = 'sparovana' AND castka > 0 AND rez_id IS NOT NULL GROUP BY rez_id")->fetchAll() as $x) $S[$x['rez_id']] = [(float) $x['s'], $x['d'], (float) $x['h']];
  $E = [];
  foreach ($db->query("SELECT id, data FROM kk_rezervace WHERE smazano = 0 AND stav NOT IN ('zru','blk')")->fetchAll() as $x) {
    $r = json_decode($x['data'], true); if (!$r) continue; $s = $S[$x['id']] ?? [0, null, 0];
    $e = kk_platby_ef_rez($r, $s[0], $s[1], $s[2]); if ($e) $E[$x['id']] = $e;
  }
  return (object) $E;
}
/* stav ze spárovaných plateb → do rezervace (r.platba.stav / zaplaceno), aby s ním počítalo vše ostatní
   (rušení propadlých, připomínky, obsluha, web). Zaplacená záloha potvrdí poptávku a hostovi jde e-mail „Záloha přijata“
   (zkušebním rezervacím se e-maily neposílají). Vrací počet změněných rezervací. */
function kk_platby_propis($kdo) {
  $db = kk_db(); $n = 0; $E = (array) kk_platby_ef_vse(); $mail = [];
  $s = $db->query("SELECT id, data FROM kk_rezervace WHERE smazano = 0 AND stav NOT IN ('zru','blk')");
  foreach ($s->fetchAll() as $x) {
    $e = $E[$x['id']] ?? null; if (!$e) continue;
    $r = kk_rez_cis(json_decode($x['data'], true)); if (!$r) continue;
    $p = is_array($r['platba'] ?? null) ? $r['platba'] : []; $st0 = (string) ($p['stav'] ?? '');
    if ($st0 === $e['stav'] && abs((float) ($p['zaplaceno'] ?? 0) - $e['zaplaceno']) < 0.5) continue;
    $p['stav'] = $e['stav']; $p['zaplaceno'] = $e['zaplaceno'];
    if ($e['stav'] !== 'ceka' && $e['kdy']) $p['kdy'] = $e['kdy']; elseif ($e['stav'] === 'ceka') unset($p['kdy']);
    if (!isset($p['zaloha'])) $p['zaloha'] = $e['zaloha'];
    $r['platba'] = $p;
    $txt = ['vse' => 'Zaplaceno celé', 'zal' => 'Záloha zaplacena', 'ceka' => 'Čeká na platbu'][$e['stav']] . ' – podle přijatých plateb (' . round($e['zaplaceno']) . ' Kč)';
    if ($st0 === 'ceka' && $e['stav'] !== 'ceka' && ($r['stav'] ?? '') === 'pop') { $r['stav'] = 'pot'; $txt .= ' – rezervace potvrzena'; }
    if ($st0 === $e['stav']) $txt = '';
    if ($txt !== '') $r['hist'] = array_slice(array_merge((array) ($r['hist'] ?? []), [['t' => kk_ms(), 'kdo' => $kdo, 'co' => $txt]]), -200);
    kk_rez_uloz($r); $n++;
    if ($st0 === 'ceka' && $e['stav'] !== 'ceka' && empty($r['ukazka'])) $mail[] = $r['id'];
  }
  if ($mail) { try { require_once __DIR__ . '/maily.php'; foreach ($mail as $id) kk_posli_maily_rez($id, ['zaplaceno'], $kdo); } catch (Throwable $e) { error_log('KK platby propis mail: ' . $e->getMessage()); } }
  if ($n && function_exists('kk_verejna_cache_obnov')) kk_verejna_cache_obnov(true);
  return $n;
}
/* jednou při prvním spuštění Plateb: pryč se všemi pohyby a fakturami z dřívějšího zkoušení a pro každou rezervaci,
   která je v rezervacích označená jako zaplacená, se zapíše platba ve výši označení (ať stav zůstane stejný). */
function kk_platby_start() {
  $db = kk_db();
  if (kk_meta('platby_start')) return;
  $db->exec("DELETE FROM kk_platby WHERE zdroj <> 'kb'");
  $db->exec("DELETE FROM kk_faktury WHERE demo = 1 OR cislo LIKE 'T%' OR cislo LIKE 'ZT%'");
  $v = $db->query("SELECT v FROM kk_meta WHERE k = 'platby_nast'")->fetchColumn();
  if ($v && ($n = json_decode($v, true)) && is_array($n)) {
    if (($n['faktura']['rada'] ?? '') === 'T') $n['faktura']['rada'] = '';
    if (($n['rezim'] ?? '') === 'demo') $n['rezim'] = 'rucne';
    unset($n['propisovat']); kk_platby_nast_uloz($n);
  }
  foreach ($db->query("SELECT data FROM kk_rezervace WHERE smazano = 0 AND stav NOT IN ('zru','blk')")->fetchAll() as $x) {
    $r = kk_rez_cis(json_decode($x['data'], true));
    if (!$r || !empty($r['ukazka']) || !in_array((string) (($r['platba'] ?? [])['stav'] ?? ''), ['zal', 'vse'], true)) continue;
    kk_platby_z_oznaceni($r, 'Systém', 'Zaplaceno před spuštěním Plateb (podle označení v rezervaci)');
  }
  kk_meta('platby_start', (string) time());
}

/* jednorázově (Patrik 1. 1. 2027): faktury zrušené při zkoušení pryč z databáze. Jen ty, které byly zrušené do chvíle zadání
   (pozdější zrušené zůstávají v řadě jako dřív), předem se celé uloží do kk_faktury_zal_2027. Platby, rezervace ani nahrazené
   nezrušené faktury se nemění. Když cokoli selže, nesmaže se nic a zkusí se to při dalším otevření Plateb. */
const KK_STORNA_DO = 1798816649000; /* 1. 1. 2027 16:17:29 */
function kk_platby_smaz_testovaci_storna($do = KK_STORNA_DO) {
  if (kk_meta('storna_test_smazana') !== null) return;
  $db = kk_db();
  try {
    try { $a = kk_pdo(true); } catch (PDOException $e) { $a = kk_pdo(false); }
    $a->exec("CREATE TABLE IF NOT EXISTS kk_faktury_zal_2027 LIKE kk_faktury");
    $db->beginTransaction();
    $L = [];
    foreach ($db->query("SELECT id, cislo, data FROM kk_faktury ORDER BY id FOR UPDATE")->fetchAll() as $x) {
      $t = (float) (((json_decode($x['data'], true) ?: [])['storno'] ?? [])['t'] ?? 0);
      if ($t > 0 && $t <= $do) $L[(int) $x['id']] = $x['cislo'];
    }
    foreach (array_chunk(array_keys($L), 300) as $ch) {
      $q = implode(',', array_fill(0, count($ch), '?'));
      $db->prepare("INSERT IGNORE INTO kk_faktury_zal_2027 SELECT * FROM kk_faktury WHERE id IN ($q)")->execute($ch);
      $s = $db->prepare("SELECT COUNT(*) FROM kk_faktury_zal_2027 WHERE id IN ($q)"); $s->execute($ch);
      if ((int) $s->fetchColumn() !== count($ch)) throw new Exception('záloha zrušených faktur není úplná');
      $db->prepare("DELETE FROM kk_faktury WHERE id IN ($q)")->execute($ch);
    }
    if ($L) $db->prepare("INSERT INTO kk_historie (kdy, data) VALUES (?, ?)")->execute([kk_ms(), json_encode(['kdy' => kk_ms(), 'co' => 'Platby',
      'popis' => 'smazány zrušené testovací faktury (' . count($L) . '): ' . implode(', ', $L), 'kdo' => 'Systém'], JSON_UNESCAPED_UNICODE)]);
    kk_meta('storna_test_smazana', json_encode(['t' => time(), 'n' => count($L)]));
    $db->commit();
  } catch (Throwable $e) { if ($db->inTransaction()) $db->rollBack(); error_log('KK smazání zrušených faktur: ' . $e->getMessage()); }
}

/* ---------------- zkušební data: pohyby vytvořené podle zkušebních rezervací ----------------
   Čistá a konzistentní data: pohyby přesně odpovídají tomu, co je zapsané v rezervaci.
     - záloha zaplacena (zal)        → příchozí platba = záloha se správným VS, spáruje se sama; zálohová faktura
     - zaplaceno celé (vse) se zálohou → platba zálohy z účtu + doplatek hotově na místě (ručně zadaná platba); zálohová faktura
     - zaplaceno celé (vse) bez zálohy → jedna platba na celou částku; faktura na celou částku
     - čeká na zálohu (ceka)         → žádná platba, jen zálohová faktura (výzva k platbě), stav „čeká“
     - čeká na celou částku (ceka, záloha 0) → žádná platba, faktura na celou částku
     - bez platby                    → platí na místě, nic se negeneruje
   Žádné cizí ani nespárované příchozí platby, žádné přeplatky, duplicity ani překlepy. Na účtu jsou navíc jen
   běžné odchozí platby (poplatek bance, energie, servis), které se k rezervacím nepárují. */
function kk_platby_demo_rez() {
  $L = [];
  foreach (kk_db()->query("SELECT id, cislo, stav, od, data FROM kk_rezervace WHERE smazano = 0 AND stav NOT IN ('zru','blk') AND cislo IS NOT NULL ORDER BY od DESC")->fetchAll() as $r) {
    $d = json_decode($r['data'], true); if (!$d || empty($d['ukazka']) || !(+($d['cena'] ?? 0) > 0) || kk_vs($r['cislo']) === '') continue;
    $d['id'] = $r['id']; $d['cislo'] = kk_cislo_vs($r['cislo']); $d['stav'] = $r['stav']; $d['od'] = $d['od'] ?? $r['od'];
    $L[] = $d;
  }
  return $L;
}
function kk_demo_ucet($i) { $b = ['0100', '0800', '2010', '0300', '3030', '0600', '5500']; return (string) (100000 + ($i * 7919) % 899999) . (string) (1000 + $i * 37 % 8999) . '/' . $b[$i % count($b)]; }
function kk_demo_jmeno($j) { /* jak to banka ukáže: PŘÍJMENÍ JMÉNO bez diakritiky, velkými */
  $t = @iconv('UTF-8', 'ASCII//TRANSLIT', (string) $j); if ($t === false || $t === '') $t = (string) $j;
  $c = preg_split('/\s+/', trim($t)); if (count($c) > 1) $c = array_merge([array_pop($c)], $c);
  return strtoupper(implode(' ', $c));
}
/* co rezervace podle svého zápisu očekává: [druh platby, záloha, stav] */
function kk_demo_ocekava($r) {
  $p = (array) ($r['platba'] ?? []); $ce = round((float) ($r['cena'] ?? 0), 2);
  $z = round(min($ce, (float) ($p['zaloha'] ?? 0)), 2); $st = (string) ($p['stav'] ?? '');
  return ['zal' => $z, 'stav' => $st, 'cena' => $ce];
}
/* den, kdy platba „přišla“: kdy ji kemp označil v rezervaci, jinak 2 dny po vytvoření; nikdy v budoucnu ani před vytvořením */
function kk_demo_den($r, $posun = 2) {
  $dnes = date('Y-m-d'); $vyt = +($r['vytvoreno'] ?? 0) ? date('Y-m-d', (int) ($r['vytvoreno'] / 1000)) : null;
  $kdy = +($r['platba']['kdy'] ?? 0) ? date('Y-m-d', (int) ($r['platba']['kdy'] / 1000)) : null;
  $d = $kdy ?: ($vyt ? date('Y-m-d', strtotime("$vyt +$posun days")) : null);
  if (!$d) $d = date('Y-m-d', strtotime(($r['od'] ?? $dnes) . ' -14 days'));
  if ($vyt && $d < $vyt) $d = $vyt;
  return $d > $dnes ? $dnes : $d;
}
function kk_platby_demo($R = null) {
  $R = $R ?? kk_platby_demo_rez();
  $dn = function ($o) { return date('Y-m-d', strtotime("-$o days")); };
  $P = []; $i = 0;
  foreach ($R as $r) {
    $o = kk_demo_ocekava($r); $vs = kk_vs($r['cislo']); $jm = kk_demo_jmeno($r['jmeno'] ?? ''); $i++;
    $pl = function ($typ, $castka, $den, $zprava, $hotove = false) use (&$P, $r, $vs, $jm, $i) {
      $P[] = ['rez' => $r['id'], 'ext_id' => 'demo-' . $typ . '-' . substr(md5($r['id']), 0, 12), 'datum' => $den, 'castka' => round($castka, 2), 'vs' => $hotove ? '' : $vs,
        'protiucet' => $hotove ? '' : kk_demo_ucet($i), 'nazev' => $hotove ? 'Hotově na recepci' : $jm, 'zprava' => $zprava . ' ' . $r['cislo']]; };
    if ($o['stav'] === 'zal' && $o['zal'] > 0) $pl('zal', $o['zal'], kk_demo_den($r), 'Zaloha');
    elseif ($o['stav'] === 'vse' && $o['zal'] > 0) { $pl('zal', $o['zal'], kk_demo_den($r), 'Zaloha');
      /* zbytek doplacen na místě – i ten je platba, ať stav plyne jen ze spárovaných plateb */
      if ($o['cena'] - $o['zal'] > 0.5) { $d = max(kk_demo_den($r), substr((string) ($r['od'] ?? ''), 0, 10)); $pl('dop', $o['cena'] - $o['zal'], $d > date('Y-m-d') ? date('Y-m-d') : $d, 'Doplatek na miste', true); } }
    elseif ($o['stav'] === 'vse') $pl('cela', $o['cena'], kk_demo_den($r), 'Kemp Krumlov');
    elseif (($r['stav'] ?? '') === 'odj' && $o['cena'] > 0) { /* bez platby předem: zaplatili celé na recepci při odjezdu */
      $d = substr((string) ($r['do'] ?? ''), 0, 10) ?: date('Y-m-d'); $pl('cela', $o['cena'], $d > date('Y-m-d') ? date('Y-m-d') : $d, 'Platba na recepci', true); }
  }
  /* běžné odchozí platby z účtu – nepárují se, v přehledu nespárovaných se neukazují */
  $P[] = ['ext_id' => 'demo-odch-1', 'datum' => $dn(7), 'castka' => -129, 'vs' => '', 'protiucet' => '', 'nazev' => 'KOMERCNI BANKA', 'zprava' => 'Poplatek za vedeni uctu'];
  $P[] = ['ext_id' => 'demo-odch-3', 'datum' => $dn(14), 'castka' => -3450, 'vs' => '1125', 'protiucet' => '43-1234567/0100', 'nazev' => 'CEZ PRODEJ', 'zprava' => 'elektrina'];
  $P[] = ['ext_id' => 'demo-odch-4', 'datum' => $dn(21), 'castka' => -1890, 'vs' => '', 'protiucet' => '2000123456/2010', 'nazev' => 'LODE SERVIS', 'zprava' => 'oprava kanoe'];
  return $P;
}
/* faktury ke zkušebním rezervacím: se zálohou zálohová, s platbou celé částky převodem faktura na celou částku.
   Číslo z běžné řady podle roku vystavení, vystaveno v den vytvoření rezervace. Rezervace bez platby (platí na místě) fakturu nemají. */
function kk_platby_demo_faktury($R, $nast, $kdo) {
  $db = kk_db(); $ucet = ''; try { if (!function_exists('kk_rnast')) require_once __DIR__ . '/maily.php'; $ucet = (string) ((kk_rnast()['zaloha'] ?? [])['ucet'] ?? ''); } catch (Throwable $e) {}
  $dnes = date('Y-m-d'); $F = [];
  foreach ($R as $r) {
    $o = kk_demo_ocekava($r); $p = (array) ($r['platba'] ?? []);
    if (!in_array($o['stav'], ['zal', 'vse', 'ceka'], true)) continue;
    $typ = $o['zal'] > 0 ? 'zal' : 'cela';
    $vyt = +($r['vytvoreno'] ?? 0) ? date('Y-m-d', (int) ($r['vytvoreno'] / 1000)) : min($dnes, kk_demo_den($r));
    if ($vyt > $dnes) $vyt = $dnes;
    $obd = (($r['od'] ?? '') && ($r['do'] ?? '')) ? date('j. n.', strtotime($r['od'])) . ' – ' . date('j. n. Y', strtotime($r['do'])) : '';
    $pol = $typ === 'zal'
      ? [['t' => 'Záloha na pobyt ' . $obd, 'pod' => 'Rezervace ' . $r['cislo'] . ' · celková cena ' . number_format($o['cena'], 0, ',', ' ') . ' Kč · zbytek se doplácí na místě', 'c' => $o['zal']]]
      : [['t' => 'Pobyt v kempu ' . $obd, 'pod' => 'Rezervace ' . $r['cislo'], 'c' => $o['cena']]];
    $F[] = [$vyt, $r['id'], ['typ' => $typ,
      'odberatel' => ['jmeno' => (string) ($r['jmeno'] ?? ''), 'adresa' => '', 'ico' => '', 'dic' => '', 'email' => (string) ($r['email'] ?? ''), 'telefon' => (string) ($r['telefon'] ?? '')],
      'polozky' => $pol, 'uhrazeno' => [], 'celkem' => $typ === 'zal' ? $o['zal'] : $o['cena'], 'dodavatel' => $nast['dodavatel'], 'ucet' => $ucet, 'vs' => kk_vs($r['cislo']),
      'splatnost' => ($p['splatnost'] ?? '') ?: date('Y-m-d', strtotime($vyt . ' +' . (int) $nast['faktura']['splatnostDni'] . ' days')),
      'duzp' => $typ === 'zal' ? '' : (($r['do'] ?? '') ?: $vyt), 'poznamka' => $nast['faktura']['poznamka'], 'kdo' => $kdo]];
  }
  usort($F, function ($a, $b) { return strcmp($a[0], $b[0]); });
  $rada = preg_replace('/[^A-Za-z0-9]/', '', (string) $nast['faktura']['rada']);
  $ins = $db->prepare("INSERT INTO kk_faktury (cislo, rez_id, vystaveno, demo, data, created_at, updated_at) VALUES (?, ?, ?, 1, ?, NOW(), NOW())");
  $por = []; $n = 0;
  foreach ($F as $f) {
    $pre = ($f[2]['typ'] === 'zal' ? 'Z' : '') . $rada . substr($f[0], 0, 4);
    if (!isset($por[$pre])) { $s = $db->prepare("SELECT cislo FROM kk_faktury WHERE cislo LIKE ? ORDER BY cislo DESC LIMIT 1"); $s->execute([$pre . '%']); $x = $s->fetchColumn(); $por[$pre] = $x ? (int) substr($x, strlen($pre)) : 0; }
    $por[$pre]++;
    $ins->execute([$pre . str_pad((string) $por[$pre], 4, '0', STR_PAD_LEFT), $f[1], $f[0], json_encode($f[2], JSON_UNESCAPED_UNICODE)]); $n++;
  }
  return $n;
}
/* zkušební data plateb: smazat (pohyby 'demo', vše ke zkušebním rezervacím, faktury demo = 1) */
function kk_platby_zkusebni_smaz() {
  $db = kk_db(); kk_platby_instaluj();
  $ids = [];
  foreach ($db->query("SELECT id, data FROM kk_rezervace")->fetchAll() as $x) { $d = json_decode($x['data'], true); if (!empty($d['ukazka'])) $ids[] = $x['id']; }
  $db->exec("DELETE FROM kk_platby WHERE zdroj = 'demo'");
  $db->exec("DELETE FROM kk_faktury WHERE demo = 1");
  foreach (array_chunk($ids, 300) as $ch) {
    $q = implode(',', array_fill(0, count($ch), '?'));
    $db->prepare("DELETE FROM kk_platby WHERE rez_id IN ($q)")->execute($ch);
    $db->prepare("DELETE FROM kk_faktury WHERE rez_id IN ($q)")->execute($ch);
  }
}
/* zkušební data plateb: k zkušebním rezervacím platby (spárované) a faktury, navíc pár odchozích plateb */
function kk_platby_zkusebni_vloz($kdo) {
  $db = kk_db(); kk_platby_instaluj(); kk_platby_start(); kk_platby_zkusebni_smaz();
  $nast = kk_platby_nast();
  $R = kk_platby_demo_rez();
  $P = kk_platby_demo($R);
  $nove = kk_platby_vloz($P, 'demo', 'Banka');
  /* každá platba patří ke své rezervaci (i když by VS sdílely dvě rezervace) */
  $sel = $db->prepare("SELECT id, vs, data FROM kk_platby WHERE zdroj = 'demo' AND ext_id = ?");
  $u = $db->prepare("UPDATE kk_platby SET rez_id = ?, stav = 'sparovana', parovani = 'auto', data = ?, updated_at = NOW() WHERE id = ?");
  $sp = 0;
  foreach ($P as $p) { if (empty($p['rez'])) continue; $sel->execute([$p['ext_id']]); $x = $sel->fetch(); if (!$x) continue;
    $d = $x['data'] ? json_decode($x['data'], true) : []; kk_platba_hist($d, 'Automaticky', 'Automaticky spárováno podle VS ' . $x['vs']);
    $u->execute([$p['rez'], json_encode($d, JSON_UNESCAPED_UNICODE), $x['id']]); $sp += $u->rowCount(); }
  $fa = kk_platby_demo_faktury($R, $nast, $kdo);
  kk_platby_propis('Systém');
  return ['nove' => $nove, 'sparovano' => $sp, 'nfaktur' => $fa];
}

/* ---------------- faktury ---------------- */
function kk_faktura_cislo($rada) {
  $db = kk_db(); $rok = date('Y'); $pre = preg_replace('/[^A-Za-z0-9]/', '', (string) $rada) . $rok;
  $s = $db->prepare("SELECT cislo FROM kk_faktury WHERE cislo LIKE ? ORDER BY cislo DESC LIMIT 1"); $s->execute([$pre . '%']);
  $p = $s->fetchColumn(); $n = $p ? (int) substr($p, strlen($pre)) + 1 : 1;
  return $pre . str_pad((string) $n, 4, '0', STR_PAD_LEFT);
}
function kk_faktura_ven($r) { $d = json_decode($r['data'], true) ?: []; return ['id' => (int) $r['id'], 'cislo' => $r['cislo'], 'rez' => $r['rez_id'], 'vystaveno' => $r['vystaveno'], 'demo' => (bool) $r['demo'], 'data' => $d]; }
/* nová faktura s dalším číslem řady (Z… zálohové) – v transakci, aby dvě souběžná vystavení nedostala stejné číslo */
function kk_faktura_vloz($rid, $typ, $data, $demo) {
  $db = kk_db(); $nast = kk_platby_nast();
  if (empty($data['tok'])) $data['tok'] = bin2hex(random_bytes(12)); /* klíč do odkazu pro hosta (faktura.html) */
  $db->beginTransaction();
  try {
    $db->query("SELECT id FROM kk_faktury ORDER BY id DESC LIMIT 1 FOR UPDATE");
    $c = kk_faktura_cislo(($typ === 'zal' ? 'Z' : '') . $nast['faktura']['rada']);
    $db->prepare("INSERT INTO kk_faktury (cislo, rez_id, vystaveno, demo, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NOW(), NOW())")
       ->execute([$c, $rid, date('Y-m-d'), $demo ? 1 : 0, json_encode($data, JSON_UNESCAPED_UNICODE)]);
    $id = (int) $db->lastInsertId(); $db->commit();
  } catch (Throwable $e) { $db->rollBack(); throw $e; }
  $s = $db->prepare("SELECT * FROM kk_faktury WHERE id = ?"); $s->execute([$id]);
  return $s->fetch();
}
function kk_faktura_radek($id) { $s = kk_db()->prepare("SELECT * FROM kk_faktury WHERE id = ?"); $s->execute([(int) $id]); return $s->fetch() ?: null; }
/* nejnovější faktura daného druhu k rezervaci (opravný doklad nahrazuje původní) */
function kk_faktura_rez($rid, $typ) {
  $s = kk_db()->prepare("SELECT * FROM kk_faktury WHERE rez_id = ? ORDER BY id DESC"); $s->execute([$rid]);
  foreach ($s->fetchAll() as $x) { $d = json_decode($x['data'], true) ?: []; if (!empty($d['storno'])) continue; if (($d['typ'] ?? 'cela') === $typ) return $x; }
  return null;
}
/* odkaz pro hosta: faktura.html složí PDF v jeho prohlížeči (stejně jako administrace); starší faktura dostane klíč při prvním odeslání */
function kk_faktura_odkaz($row) {
  $d = json_decode($row['data'], true) ?: [];
  if (empty($d['tok'])) { $d['tok'] = bin2hex(random_bytes(12)); kk_db()->prepare("UPDATE kk_faktury SET data = ?, updated_at = NOW() WHERE id = ?")->execute([json_encode($d, JSON_UNESCAPED_UNICODE), $row['id']]); }
  return rtrim(kk_env('APP_URL', 'https://www.kemp-krumlov.cz'), '/') . '/faktura.html?f=' . rawurlencode($row['cislo']) . '&k=' . $d['tok'];
}
/* záznam o odeslání faktury hostovi (kdy, komu, kdo, jak) – ukazuje se u faktury v rezervaci i v Platbách */
function kk_faktura_odeslano($id, $komu, $kdo, $jak) {
  $row = kk_faktura_radek($id); if (!$row) return;
  $d = json_decode($row['data'], true) ?: [];
  $d['odeslano'] = array_slice(array_merge((array) ($d['odeslano'] ?? []), [['t' => kk_ms(), 'komu' => (string) $komu, 'kdo' => (string) $kdo, 'jak' => (string) $jak]]), -30);
  kk_db()->prepare("UPDATE kk_faktury SET data = ?, updated_at = NOW() WHERE id = ?")->execute([json_encode($d, JSON_UNESCAPED_UNICODE), $id]);
}
/* zálohová faktura k rezervaci se zálohou: vystaví ji server sám, když hostovi jde výzva k zaplacení zálohy.
   Je-li už vystavená (i ručně nebo opravný doklad), vrátí tu nejnovější. Bez zálohy nic – platí se celá částka. */
function kk_faktura_zal_zajisti($r, $kdo = 'Systém') {
  if (!empty($r['ukazka']) || empty($r['id']) || ($r['stav'] ?? '') === 'zru') return null;
  $pl = (array) ($r['platba'] ?? []); $ce = round((float) ($r['cena'] ?? 0), 2); $zal = round((float) ($pl['zaloha'] ?? 0), 2);
  if ($ce > 0) $zal = min($zal, $ce);
  if ($zal <= 0) return null;
  kk_platby_instaluj();
  $f = kk_faktura_rez($r['id'], 'zal'); if ($f) return $f;
  $nast = kk_platby_nast(); $rn = kk_kv('rez.nast', []) ?: [];
  $dt = function ($s) { $p = explode('-', (string) $s); return count($p) === 3 ? ((int) $p[2]) . '. ' . ((int) $p[1]) . '. ' . $p[0] : ''; };
  $kc = function ($n) { return number_format(round((float) $n), 0, ',', ' ') . ' Kč'; };
  $dnes = date('Y-m-d'); $sp = (string) ($pl['splatnost'] ?? '');
  $data = ['typ' => 'zal', 'odberatel' => ['jmeno' => mb_substr(trim((string) ($r['jmeno'] ?? '')), 0, 160), 'adresa' => '', 'ico' => '', 'dic' => '', 'email' => (string) ($r['email'] ?? ''), 'telefon' => (string) ($r['telefon'] ?? '')],
    'polozky' => [['t' => 'Záloha na pobyt ' . $dt($r['od'] ?? '') . ' – ' . $dt($r['do'] ?? ''), 'pod' => 'Rezervace ' . ($r['cislo'] ?? '') . ' · celková cena ' . $kc($ce) . ' · zbytek se doplácí na místě', 'c' => $zal]],
    'uhrazeno' => [], 'celkem' => $zal, 'dodavatel' => $nast['dodavatel'], 'ucet' => (string) (($rn['zaloha'] ?? [])['ucet'] ?? ''), 'vs' => kk_vs($r['cislo'] ?? ''),
    'splatnost' => $sp !== '' && $sp >= $dnes ? $sp : date('Y-m-d', strtotime('+' . (int) $nast['faktura']['splatnostDni'] . ' days')),
    'duzp' => '', 'poznamka' => $nast['faktura']['poznamka'], 'kdo' => $kdo, 'auto' => 1];
  return kk_faktura_vloz($r['id'], 'zal', $data, false);
}
/* faktura pro hosta (faktura.html): jen se správným klíčem z odkazu, bez interních údajů; uhrazeno podle spárovaných plateb */
function kk_faktura_host($cislo, $k) {
  kk_platby_instaluj();
  $s = kk_db()->prepare("SELECT * FROM kk_faktury WHERE cislo = ?"); $s->execute([(string) $cislo]); $row = $s->fetch();
  $d = $row ? (json_decode($row['data'], true) ?: []) : [];
  if (!$row || empty($d['tok']) || !hash_equals((string) $d['tok'], (string) $k)) return null;
  $zap = min((float) ($d['celkem'] ?? 0), kk_platby_prijato($row['rez_id']));
  $d['uhrazeno'] = $zap >= 1 ? [['t' => 'Uhrazeno', 'castka' => round($zap, 2)]] : [];
  $nh = kk_db()->prepare("SELECT cislo FROM kk_faktury WHERE rez_id = ? AND id > ? AND data LIKE ? LIMIT 1"); $nh->execute([$row['rez_id'], $row['id'], '%"opravuje":"' . $row['cislo'] . '"%']);
  $zrusena = !empty($d['storno']);
  unset($d['tok'], $d['odeslano'], $d['auto'], $d['storno']);
  return ['cislo' => $row['cislo'], 'vystaveno' => $row['vystaveno'], 'data' => $d, 'nahrazena' => (string) ($nh->fetchColumn() ?: ''), 'zrusena' => $zrusena];
}

/* ---------------- obsluha požadavků ---------------- */
function kk_platby($db) {
  $ja = kk_musi();
  kk_musi_pravo($ja, 'platby', 'Platby vidí jen účty s oprávněním Platby (Uživatelé → Upravit).');
  kk_platby_instaluj(); kk_platby_start(); kk_platby_smaz_testovaci_storna();
  $co = preg_replace('/[^a-z_]/', '', (string) ($_GET['co'] ?? 'vse'));
  $V = kk_vstup(); $kdo = $ja['jmeno'];
  $POST = $_SERVER['REQUEST_METHOD'] === 'POST';
  if ($co !== 'vse' && !$POST) kk_chyba('POST', 405);
  $nast = kk_platby_nast();
  $vrat = function ($extra = []) use ($db) {
    $P = array_map('kk_platba_ven', $db->query("SELECT * FROM kk_platby ORDER BY datum DESC, created_at DESC, id DESC LIMIT 3000")->fetchAll());
    $F = array_map('kk_faktura_ven', $db->query("SELECT * FROM kk_faktury ORDER BY id DESC LIMIT 2000")->fetchAll());
    $n = kk_platby_nast(); $E = (array) kk_platby_ef_vse();
    /* stav faktury ze stejného zdroje: zálohová je zaplacená, když přišla záloha; faktura na celé, když přišlo všechno */
    foreach ($F as &$f) { $e = $E[$f['rez']] ?? null; $cil = (float) ($f['data']['celkem'] ?? 0); $zb = max(0, round($cil - ($e ? $e['zaplaceno'] : 0), 2)); $f['stav'] = ['zaplacena' => $zb < 1, 'zbyva' => $zb]; } unset($f);
    kk_out(array_merge(['ok' => true, 'platby' => $P, 'faktury' => $F, 'nast' => $n, 'kb' => kk_banka_kb_pripravena(), 'banka' => $n['rezim'] === 'kb', 'ef' => (object) $E], $extra));
  };
  $najdi = function () use ($V) { $p = kk_platba((string) ($V['id'] ?? '')); if (!$p) kk_chyba('Platba nenalezena.', 404); return $p; };
  /* se zrušenou platbou už nejde nic dělat (jen poznámka) */
  $aktivni = function ($p) { if ($p['stav'] === 'zrus') kk_chyba('Platba je zrušená – nejde ji párovat ani přesouvat.'); return $p; };
  $rezOk = function ($id) use ($db) { $s = $db->prepare("SELECT cislo, data FROM kk_rezervace WHERE id = ? AND smazano = 0"); $s->execute([$id]); $r = $s->fetch(); if (!$r) kk_chyba('Rezervace nenalezena.', 404); return kk_rez_cis(json_decode($r['data'], true)); };
  $uloz = function ($p, $set, $d) use ($db) {
    $cols = []; $vals = [];
    foreach ($set as $k => $v) { $cols[] = "$k = ?"; $vals[] = $v; }
    $cols[] = 'data = ?'; $vals[] = json_encode($d, JSON_UNESCAPED_UNICODE); $vals[] = $p['id'];
    $db->prepare("UPDATE kk_platby SET " . implode(', ', $cols) . ", updated_at = NOW() WHERE id = ?")->execute($vals);
  };

  switch ($co) {
  case 'vse':
    $vrat();

  /* načíst nové pohyby z banky a spárovat */
  case 'sync':
    kk_limit('platby-sync:' . $ja['id'], 30, 600);
    if ($nast['rezim'] !== 'kb') kk_chyba('Banka není napojená – platby zadávejte ručně.');
    $od = date('Y-m-d', $nast['posledniSync'] ? $nast['posledniSync'] - 3 * 86400 : strtotime('-60 days'));
    try { $nove = kk_platby_vloz(kk_banka_kb_pohyby($od), 'kb', 'Banka'); } catch (Exception $e) { kk_chyba($e->getMessage(), 502); }
    $sp = kk_platby_auto('Automaticky');
    $nast['posledniSync'] = time(); kk_platby_nast_uloz($nast);
    kk_platby_propis($kdo);
    $vrat(['nove' => $nove, 'sparovano' => $sp]);

  case 'auto':
    $sp = kk_platby_auto($kdo); kk_platby_propis($kdo);
    $vrat(['sparovano' => $sp]);

  /* ruční zadání (hotově na recepci, kartou, nebo platba, kterou banka ještě neposlala) */
  case 'pridej':
    $c = round((float) ($V['castka'] ?? 0), 2); $dt = kk_datum($V['datum'] ?? '') ?: date('Y-m-d');
    if (!$c) kk_chyba('Zadejte částku.');
    $id = kk_id('r');
    kk_platby_vloz([['ext_id' => $id, 'datum' => $dt, 'castka' => $c, 'vs' => (string) ($V['vs'] ?? ''), 'nazev' => (string) ($V['nazev'] ?? ''), 'zprava' => (string) ($V['zprava'] ?? ''), 'pozn' => (string) ($V['pozn'] ?? '')]], 'rucne', $kdo);
    $s = $db->prepare("SELECT * FROM kk_platby WHERE zdroj = 'rucne' AND ext_id = ?"); $s->execute([$id]); $p = $s->fetch();
    if ($p && !empty($V['rez'])) { $r = $rezOk((string) $V['rez']); $d = json_decode($p['data'], true) ?: [];
      kk_platba_hist($d, $kdo, 'Spárováno ručně s ' . ($r['cislo'] ?? '') . ' ' . ($r['jmeno'] ?? ''));
      $uloz($p, ['rez_id' => $V['rez'], 'stav' => 'sparovana', 'parovani' => 'rucne'], $d); }
    else kk_platby_auto($kdo);
    kk_platby_propis($kdo);
    $vrat(['id' => $p ? $p['id'] : null]);

  case 'paruj':
    $p = $aktivni($najdi()); $rid = (string) ($V['rez'] ?? ''); $r = $rezOk($rid);
    $d = json_decode($p['data'] ?: '{}', true) ?: [];
    kk_platba_hist($d, $kdo, ($p['rez_id'] && $p['rez_id'] !== $rid ? 'Přesunuto k ' : 'Spárováno ručně s ') . ($r['cislo'] ?? '') . ' ' . ($r['jmeno'] ?? ''));
    $uloz($p, ['rez_id' => $rid, 'stav' => 'sparovana', 'parovani' => 'rucne'], $d);
    kk_platby_propis($kdo);
    $vrat();

  case 'odparuj':
    $p = $aktivni($najdi()); $d = json_decode($p['data'] ?: '{}', true) ?: [];
    kk_platba_hist($d, $kdo, 'Spárování zrušeno' . (($V['duvod'] ?? '') !== '' ? ' – ' . mb_substr((string) $V['duvod'], 0, 200) : ''));
    $uloz($p, ['rez_id' => null, 'stav' => 'nova', 'parovani' => null], $d);
    kk_platby_propis($kdo);
    $vrat();

  case 'ignoruj':
    $p = $aktivni($najdi()); $d = json_decode($p['data'] ?: '{}', true) ?: []; $ig = !empty($V['ignor']);
    if ($ig && $p['rez_id']) kk_chyba('Platba je spárovaná – nejdřív zrušte spárování.');
    kk_platba_hist($d, $kdo, $ig ? 'Označeno: nepatří k rezervaci' . (($V['duvod'] ?? '') !== '' ? ' – ' . mb_substr((string) $V['duvod'], 0, 200) : '') : 'Vráceno mezi nespárované');
    $uloz($p, ['stav' => $ig ? 'ignor' : 'nova'], $d);
    $vrat();

  case 'pozn':
    $p = $najdi(); $d = json_decode($p['data'] ?: '{}', true) ?: []; $t = mb_substr(trim((string) ($V['pozn'] ?? '')), 0, 500);
    if ($t === ($d['pozn'] ?? '')) $vrat();
    kk_platba_hist($d, $kdo, 'Poznámka: ' . (($d['pozn'] ?? '') ?: '—') . ' → ' . ($t ?: '—'));
    $d['pozn'] = $t; $uloz($p, [], $d);
    $vrat();

  /* platby se nemažou: zrušená platba zůstane v seznamu i v historii (kdo, kdy, proč), jen se nepočítá do zaplaceného.
     Smí správce a ten, komu to správce zapne (Uživatelé → Upravit → Platby: Smí zrušit platbu). */
  case 'zrus':
    if (!kk_smi_zrusit_platbu($ja)) kk_chyba('Zrušit platbu smí jen správce nebo uživatel s oprávněním „Smí zrušit platbu“ (Uživatelé → Upravit).', 403);
    $p = $najdi(); if ($p['stav'] === 'zrus') kk_chyba('Platba je už zrušená.');
    $du = mb_substr(trim((string) ($V['duvod'] ?? '')), 0, 200); if ($du === '') kk_chyba('Napište důvod zrušení.');
    $d = json_decode($p['data'] ?: '{}', true) ?: [];
    $r = null;
    if ($p['rez_id'] && $p['stav'] === 'sparovana') { $s = $db->prepare("SELECT data FROM kk_rezervace WHERE id = ?"); $s->execute([$p['rez_id']]); $r = kk_rez_cis(json_decode((string) $s->fetchColumn(), true)); }
    $d['zruseno'] = ['t' => kk_ms(), 'kdo' => $kdo, 'duvod' => $du, 'stav' => $p['stav']];
    kk_platba_hist($d, $kdo, 'Platba zrušena' . ($r ? ' (byla spárovaná s ' . trim(($r['cislo'] ?? '') . ' ' . ($r['jmeno'] ?? '')) . ')' : '') . ' – ' . $du);
    $uloz($p, ['stav' => 'zrus'], $d);
    /* do historie rezervace zapíše server (stav platby se hned potom přepočítá taky tady, ať prohlížeč nehlásí cizí změnu) */
    if ($r && !empty($r['id'])) { $r['hist'] = array_slice(array_merge((array) ($r['hist'] ?? []), [['t' => kk_ms(), 'kdo' => $kdo, 'co' => 'Zrušena platba ' . number_format((float) $p['castka'], 0, ',', ' ') . ' Kč z ' . date('j. n. Y', strtotime($p['datum'])) . ' – ' . $du]]), -200); kk_rez_uloz($r); }
    kk_platby_propis($kdo);
    $vrat();

  /* obnovení zrušené platby: vrátí se do stavu před zrušením (spárovaná s toutéž rezervací, nespárovaná, nepatří k rezervaci).
     Stejné právo jako zrušení; kdo, kdy a proč se zapíše do historie platby i rezervace, stav platby se přepočítá. */
  case 'obnov':
    if (!kk_smi_zrusit_platbu($ja)) kk_chyba('Obnovit platbu smí jen správce nebo uživatel s oprávněním „Smí zrušit platbu“ (Uživatelé → Upravit).', 403);
    $p = $najdi(); if ($p['stav'] !== 'zrus') kk_chyba('Platba není zrušená.');
    $du = mb_substr(trim((string) ($V['duvod'] ?? '')), 0, 200);
    $d = json_decode($p['data'] ?: '{}', true) ?: []; $st = (string) (($d['zruseno'] ?? [])['stav'] ?? 'nova');
    $r = null;
    if ($st === 'sparovana' && $p['rez_id']) { $s = $db->prepare("SELECT data FROM kk_rezervace WHERE id = ? AND smazano = 0"); $s->execute([$p['rez_id']]); $r = kk_rez_cis(json_decode((string) $s->fetchColumn(), true)) ?: null; }
    if ($st === 'sparovana' && !$r) $st = 'nova'; /* rezervace mezitím smazaná – platba se vrátí mezi nespárované */
    if (!in_array($st, ['nova', 'sparovana', 'ignor'], true)) $st = 'nova';
    unset($d['zruseno']);
    kk_platba_hist($d, $kdo, 'Platba obnovena' . ($r ? ' (znovu spárovaná s ' . trim(($r['cislo'] ?? '') . ' ' . ($r['jmeno'] ?? '')) . ')' : '') . ($du !== '' ? ' – ' . $du : ''));
    $uloz($p, $st === 'sparovana' ? ['stav' => 'sparovana'] : ['stav' => $st, 'rez_id' => null, 'parovani' => null], $d);
    if ($r && !empty($r['id'])) { $r['hist'] = array_slice(array_merge((array) ($r['hist'] ?? []), [['t' => kk_ms(), 'kdo' => $kdo, 'co' => 'Obnovena platba ' . number_format((float) $p['castka'], 0, ',', ' ') . ' Kč z ' . date('j. n. Y', strtotime($p['datum'])) . ($du !== '' ? ' – ' . $du : '')]]), -200); kk_rez_uloz($r); }
    if ($st === 'nova') kk_platby_auto($kdo);
    kk_platby_propis($kdo);
    $vrat();

  case 'nast':
    if ($ja['role'] !== 'admin') kk_chyba('Nastavení plateb smí měnit jen správce.', 403);
    $x = (array) ($V['nast'] ?? []); $n = $nast;
    foreach (['autoVs', 'navrhy'] as $k) if (array_key_exists($k, $x)) $n[$k] = (bool) $x[$k];
    if (isset($x['rezim'])) $n['rezim'] = $x['rezim'] === 'kb' ? 'kb' : 'rucne';
    if ($n['rezim'] === 'kb' && !kk_banka_kb_pripravena()) kk_chyba('KB API není nastavené – chybí přístupové údaje v private/.env.');
    if (isset($x['dodavatel']) && is_array($x['dodavatel'])) foreach ($n['dodavatel'] as $k => $v) if (array_key_exists($k, $x['dodavatel'])) $n['dodavatel'][$k] = is_bool($v) ? (bool) $x['dodavatel'][$k] : mb_substr(trim((string) $x['dodavatel'][$k]), 0, 300);
    if (isset($x['faktura']) && is_array($x['faktura'])) { $f = $x['faktura'];
      if (isset($f['rada'])) $n['faktura']['rada'] = substr(preg_replace('/[^A-Za-z0-9]/', '', (string) $f['rada']), 0, 6);
      if (isset($f['splatnostDni'])) $n['faktura']['splatnostDni'] = max(0, min(60, (int) $f['splatnostDni']));
      if (isset($f['poznamka'])) $n['faktura']['poznamka'] = mb_substr(trim((string) $f['poznamka']), 0, 300); }
    if ($n['rezim'] === 'kb' && $nast['rezim'] !== 'kb') $n['posledniSync'] = 0;
    kk_platby_nast_uloz($n);
    $vrat();

  /* faktura k rezervaci: první stažení přidělí číslo, další stažení vrací stejnou beze změny.
     Vystavená faktura je zamčená – oprava (obnov) vystaví NOVÝ opravný doklad s novým číslem, původní zůstává. */
  case 'faktura':
    $rid = (string) ($V['rez'] ?? ''); $r = $rezOk($rid);
    $o = (array) ($V['data'] ?? []);
    /* typ: 'zal' = zálohová faktura (jen záloha), 'cela' = faktura na celou částku; ke každé rezervaci jedna od každého typu */
    $typ = ($V['typ'] ?? '') === 'zal' ? 'zal' : 'cela';
    /* audit S6: částka musí sedět s rezervací (záloha / celá cena) a číslo účtu je vždy z nastavení, ne z prohlížeče */
    $pl = is_array($r['platba'] ?? null) ? $r['platba'] : [];
    $maBy = $typ === 'zal' ? round((float) ($pl['zaloha'] ?? 0), 2) : round((float) ($r['cena'] ?? 0), 2);
    if (abs((float) ($o['celkem'] ?? 0) - $maBy) >= 1) kk_chyba('Částka faktury neodpovídá rezervaci (' . ($typ === 'zal' ? 'záloha' : 'cena') . ' ' . $maBy . ' Kč). Obnovte stránku a zkuste to znovu.');
    $o['celkem'] = $maBy;
    $o['ucet'] = (string) (((array) (kk_kv('rez.nast', []) ?: [])['zaloha'] ?? [])['ucet'] ?? '');
    $s = $db->prepare("SELECT * FROM kk_faktury WHERE rez_id = ? ORDER BY id DESC"); $s->execute([$rid]); $f = null;
    foreach ($s->fetchAll() as $x) { $xd = json_decode($x['data'], true) ?: []; if (!empty($xd['storno'])) continue; if (($xd['typ'] ?? 'cela') === $typ) { $f = $x; break; } }
    $data = json_encode(['typ' => $typ, 'odberatel' => array_map(function ($v) { return mb_substr(trim((string) $v), 0, 300); }, (array) ($o['odberatel'] ?? [])),
      'polozky' => array_slice((array) ($o['polozky'] ?? []), 0, 40), 'uhrazeno' => array_slice((array) ($o['uhrazeno'] ?? []), 0, 40),
      'celkem' => (float) ($o['celkem'] ?? 0), 'dodavatel' => $nast['dodavatel'], 'ucet' => (string) ($o['ucet'] ?? ''), 'vs' => kk_vs($r['cislo'] ?? ''),
      'splatnost' => kk_datum($o['splatnost'] ?? '') ?: date('Y-m-d', strtotime('+' . (int) $nast['faktura']['splatnostDni'] . ' days')),
      'duzp' => kk_datum($o['duzp'] ?? '') ?: date('Y-m-d'), 'poznamka' => $nast['faktura']['poznamka'], 'kdo' => $kdo]
      + ($f ? ['opravuje' => $f['cislo']] : []), JSON_UNESCAPED_UNICODE);
    if ($f && empty($V['nova']) && empty($V['obnov'])) kk_out(['ok' => true, 'faktura' => kk_faktura_ven($f), 'existovala' => true]);
    $row = kk_faktura_vloz($rid, $typ, json_decode($data, true), !empty($r['ukazka']));
    kk_out(['ok' => true, 'faktura' => kk_faktura_ven($row), 'existovala' => false]);

  /* faktura hostovi e-mailem: PDF složí prohlížeč (stejné jako při stažení), server ho pošle jako přílohu
     s odkazem ke stažení; odeslání se zapíše k faktuře */
  case 'posli':
    kk_limit('faktura-posli:' . $ja['id'], 60, 3600);
    $row = kk_faktura_radek($V['id'] ?? 0); if (!$row) kk_chyba('Faktura nenalezena.', 404);
    $s = $db->prepare("SELECT data FROM kk_rezervace WHERE id = ? AND smazano = 0"); $s->execute([$row['rez_id']]);
    $r = kk_rez_cis(json_decode((string) $s->fetchColumn(), true)); if (!$r) kk_chyba('Rezervace k faktuře už neexistuje.', 404);
    if ($row['demo'] || !empty($r['ukazka'])) kk_chyba('Zkušební faktury se neposílají.');
    if (!empty((json_decode($row['data'], true) ?: [])['storno'])) kk_chyba('Zrušená faktura se neposílá.');
    $komu = trim((string) ($V['komu'] ?? '')); if (!filter_var($komu, FILTER_VALIDATE_EMAIL)) kk_chyba('Zadejte platnou e-mailovou adresu.');
    /* audit S6: fakturu jde poslat hostovi (e-mail z rezervace nebo odběratele na faktuře), jinam jen správce */
    $fd = json_decode($row['data'], true) ?: [];
    $smi = array_filter([(string) ($r['email'] ?? ''), (string) (($fd['odberatel'] ?? [])['email'] ?? '')]);
    if ($ja['role'] !== 'admin' && !in_array(mb_strtolower($komu), array_map('mb_strtolower', $smi), true)) kk_chyba('Fakturu jde poslat jen na e-mail hosta z rezervace (nebo odběratele na faktuře). Na jinou adresu ji pošle správce.', 403);
    $pdf = base64_decode((string) ($V['pdf'] ?? ''), true);
    if ($pdf === false || strncmp($pdf, '%PDF', 4) !== 0 || strlen($pdf) > 4000000) kk_chyba('PDF faktury se nepodařilo připravit.');
    require_once __DIR__ . '/maily.php';
    $x = kk_posli_fakturu($r, $row, $komu, $pdf);
    kk_faktura_odeslano($row['id'], $komu, $kdo, 'ručně');
    /* do historie rezervace zapíše prohlížeč (KKR.uprav) – stejně jako u ostatních e-mailů z administrace, ať nehlásí cizí změnu */
    $vrat(['odeslano' => ['komu' => $komu, 'kdy' => $x['kdy']]]);

  /* zrušení nezaplacené faktury: číslo zůstane v řadě jako zrušené (nic se nemaže), host na odkazu uvidí „zrušena“,
     připomínky splatnosti se neposílají a k rezervaci jde vystavit novou. Zrušit jde i odeslanou fakturu a fakturu nahrazenou
     opravným dokladem (např. odešla se špatným účtem); zaplacenou ne. Zápis do historie dělá prohlížeč. */
  case 'storno_faktury':
    $row = kk_faktura_radek($V['id'] ?? 0); if (!$row) kk_chyba('Faktura nenalezena.', 404);
    $d = json_decode($row['data'], true) ?: [];
    if (!empty($d['storno'])) kk_chyba('Faktura je už zrušená.');
    if (kk_platby_prijato($row['rez_id']) >= (float) ($d['celkem'] ?? 0) - 0.5 && (float) ($d['celkem'] ?? 0) > 0) kk_chyba('Zaplacenou fakturu zrušit nejde.');
    $d['storno'] = ['t' => kk_ms(), 'kdo' => $kdo, 'duvod' => mb_substr(trim((string) ($V['duvod'] ?? '')), 0, 200)];
    $db->prepare("UPDATE kk_faktury SET data = ?, updated_at = NOW() WHERE id = ?")->execute([json_encode($d, JSON_UNESCAPED_UNICODE), $row['id']]);
    $vrat();

  default:
    kk_chyba('Neznámá akce plateb.', 404);
  }
}

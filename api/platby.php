<?php
/* =====================================================================
   Kemp Krumlov – PLATBY (příchozí platby z účtu, párování s rezervacemi, faktury)
   Adresa: /api/?a=platby&co=<akce>   (jen přihlášená administrace)

   Zdroj plateb je oddělený od zbytku (funkce kk_banka_*):
     - 'demo'  ukázková data (teď) – vygenerují se z existujících rezervací,
     - 'kb'    Komerční banka – KB API (PSD2 / Account Information), připraveno, zatím nenapojeno.
   Každý pohyb na účtu se uloží jednou (zdroj + ext_id) a hned se zkusí spárovat
   s rezervací podle variabilního symbolu (VS = číslice z čísla rezervace, max. 10).

   UKÁZKOVÝ REŽIM (test se společnou databází): spárování se zapisuje jen do kk_platby,
   rezervace se NEMĚNÍ a hostům nechodí e-maily. Po napojení KB se v administraci
   přepne „propisovat do rezervací“ – pak spárování označí zálohu / celou platbu.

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
    'rezim' => 'demo',            // demo | kb
    'propisovat' => false,        // po spárování označit rezervaci jako zaplacenou (v ukázce vypnuto napevno)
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
    'faktura' => ['rada' => 'T', 'splatnostDni' => 7, 'poznamka' => 'Děkujeme za návštěvu a těšíme se na vás zase u řeky.'],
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
  if (!kk_banka_kb_pripravena()) { $n['rezim'] = 'demo'; }
  if ($n['rezim'] === 'demo') $n['propisovat'] = false;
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
     KB_SANDBOX=1                     testovací prostředí banky
   Postup napojení: registrace aplikace → souhlas majitele účtu v internetovém bankovnictví →
   refresh token do .env → v administraci Platby → Nastavení přepnout zdroj na „Komerční banka“. */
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
  throw new Exception('Napojení na KB API je připravené, ale zatím není spuštěné.');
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
    'pozn' => $d['pozn'] ?? '', 'hist' => $d['hist'] ?? [], 'pridano' => $r['created_at'], 'hotove' => kk_platba_hotove($r),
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
    $d = []; kk_platba_hist($d, $kdo, $zdroj === 'rucne' ? 'Platba zadána ručně' : 'Načteno z banky' . ($zdroj === 'demo' ? ' (ukázková data)' : ''));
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
   V ukázkovém režimu nedělá nic (ukázková data se z cronu nevkládají). Vrací ['nove'=>n,'sparovano'=>n] nebo null. */
function kk_platby_cron() {
  kk_platby_instaluj(); $n = kk_platby_nast();
  if ($n['rezim'] !== 'kb' || !kk_banka_kb_pripravena()) return null;
  $od = date('Y-m-d', $n['posledniSync'] ? $n['posledniSync'] - 3 * 86400 : strtotime('-60 days'));
  try { $nove = kk_platby_vloz(kk_banka_kb_pohyby($od), 'kb', 'Banka'); }
  catch (Throwable $e) { error_log('KK platby cron: ' . $e->getMessage()); return null; }
  $sp = kk_platby_auto('Automaticky');
  $n['posledniSync'] = time(); kk_platby_nast_uloz($n);
  return ['nove' => $nove, 'sparovano' => $sp];
}
/* kolik peněz k rezervaci skutečně přišlo (spárované příchozí platby). Ukázkové pohyby (zdroj demo) se nepočítají,
   ruční (hotově/kartou na recepci) ano. */
function kk_platby_prijato($rezId, $vcetneUkazky = false) {
  kk_platby_instaluj();
  $s = kk_db()->prepare("SELECT COALESCE(SUM(castka), 0) FROM kk_platby WHERE rez_id = ? AND stav = 'sparovana' AND castka > 0" . ($vcetneUkazky ? '' : " AND zdroj <> 'demo'"));
  $s->execute([(string) $rezId]);
  return round((float) $s->fetchColumn(), 2);
}

/* Stav platby rezervace z JEDINÉHO zdroje: spárovaných příchozích plateb (z účtu i ručně zadaných – hotově/kartou).
   Ruční označení v rezervaci se nepočítá, takže po zrušení spárování, smazání nebo přesunu platby se vše přepočítá samo.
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
   Jen v testu (ukázkový režim): stav platby se tak i dál počítá jen ze spárovaných plateb. Rezervace se nemění. */
function kk_platby_z_oznaceni($r, $kdo) {
  kk_platby_instaluj(); if (kk_platby_nast()['rezim'] !== 'demo') return 0;
  $p = (array) ($r['platba'] ?? []); $ce = round((float) ($r['cena'] ?? 0), 2);
  $cil = ($p['stav'] ?? '') === 'vse' ? $ce : round(min($ce, (float) ($p['zaloha'] ?? 0)), 2);
  $chybi = round($cil - kk_platby_prijato($r['id'], true), 2);
  if ($chybi < 1) return 0;
  $id = kk_id('r');
  kk_platby_vloz([['ext_id' => $id, 'datum' => date('Y-m-d'), 'castka' => $chybi, 'vs' => '', 'nazev' => 'Hotově na recepci', 'zprava' => (($p['stav'] ?? '') === 'vse' ? 'Doplatek ' : 'Zaloha ') . ($r['cislo'] ?? ''), 'pozn' => 'Označeno v rezervaci']], 'rucne', $kdo);
  $s = kk_db()->prepare("SELECT * FROM kk_platby WHERE zdroj = 'rucne' AND ext_id = ?"); $s->execute([$id]); $x = $s->fetch(); if (!$x) return 0;
  $d = json_decode($x['data'] ?: '{}', true) ?: []; kk_platba_hist($d, $kdo, 'Zaplaceno na místě – označeno v rezervaci ' . ($r['cislo'] ?? '') . ' ' . ($r['jmeno'] ?? ''));
  kk_db()->prepare("UPDATE kk_platby SET rez_id = ?, stav = 'sparovana', parovani = 'rucne', data = ?, updated_at = NOW() WHERE id = ?")->execute([$r['id'], json_encode($d, JSON_UNESCAPED_UNICODE), $x['id']]);
  return $chybi;
}
/* přepočet pro všechny živé rezervace (posílá se s každou odpovědí Plateb, tj. po každém spárování, zrušení, ruční platbě i smazání) */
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

/* ---------------- ukázková data: pohyby vytvořené podle existujících rezervací ----------------
   Čistá a konzistentní ukázka (verze KK_PLATBY_DEMO_V): pohyby přesně odpovídají tomu, co je zapsané v rezervaci.
     - záloha zaplacena (zal)        → příchozí platba = záloha se správným VS, spáruje se sama; zálohová faktura
     - zaplaceno celé (vse) se zálohou → platba zálohy z účtu + doplatek hotově na místě (ručně zadaná platba); zálohová faktura
     - zaplaceno celé (vse) bez zálohy → jedna platba na celou částku; faktura na celou částku
     - čeká na zálohu (ceka)         → žádná platba, jen zálohová faktura (výzva k platbě), stav „čeká“
     - čeká na celou částku (ceka, záloha 0) → žádná platba, faktura na celou částku
     - bez platby                    → platí na místě, nic se negeneruje
   Žádné cizí ani nespárované příchozí platby, žádné přeplatky, duplicity ani překlepy. Na účtu jsou navíc jen
   běžné odchozí platby (poplatek bance, energie, servis), které se k rezervacím nepárují. */
const KK_PLATBY_DEMO_V = 4; /* 4: číslo rezervace = VS (260231); 3: doplatek na místě je spárovaná platba; obnoví i data rozbitá ručním rušením spárování */
function kk_platby_demo_rez() {
  $L = [];
  foreach (kk_db()->query("SELECT id, cislo, stav, od, data FROM kk_rezervace WHERE smazano = 0 AND stav NOT IN ('zru','blk') AND cislo IS NOT NULL ORDER BY od DESC")->fetchAll() as $r) {
    $d = json_decode($r['data'], true); if (!$d || !(+($d['cena'] ?? 0) > 0) || kk_vs($r['cislo']) === '') continue;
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
  }
  /* běžné odchozí platby z účtu – nepárují se, v přehledu nespárovaných se neukazují */
  $P[] = ['ext_id' => 'demo-odch-1', 'datum' => $dn(7), 'castka' => -129, 'vs' => '', 'protiucet' => '', 'nazev' => 'KOMERCNI BANKA', 'zprava' => 'Poplatek za vedeni uctu'];
  $P[] = ['ext_id' => 'demo-odch-3', 'datum' => $dn(14), 'castka' => -3450, 'vs' => '1125', 'protiucet' => '43-1234567/0100', 'nazev' => 'CEZ PRODEJ', 'zprava' => 'elektrina'];
  $P[] = ['ext_id' => 'demo-odch-4', 'datum' => $dn(21), 'castka' => -1890, 'vs' => '', 'protiucet' => '2000123456/2010', 'nazev' => 'LODE SERVIS', 'zprava' => 'oprava kanoe'];
  return $P;
}
/* ukázkové faktury: k rezervaci se zálohou zálohová, k rezervaci s platbou celé částky převodem faktura na celou částku.
   Číslo z testovací řady podle roku vystavení, vystaveno v den vytvoření rezervace. Rezervace bez platby (platí na místě) fakturu nemají. */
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
/* smaže všechna testovací data plateb (ukázkové + ručně zadané platby, ukázkové faktury) a vloží čistou ukázku znovu.
   Ostrých dat se nedotkne: zdroj 'kb' a faktury s demo = 0 zůstávají, rezervace se nemění. */
function kk_platby_demo_obnov($kdo) {
  $db = kk_db(); $nast = kk_platby_nast();
  if ($nast['rezim'] !== 'demo') return null;
  $db->exec("DELETE FROM kk_platby WHERE zdroj IN ('demo','rucne')");
  $db->exec("DELETE FROM kk_faktury WHERE demo = 1");
  $R = kk_platby_demo_rez();
  $P = kk_platby_demo($R);
  $nove = kk_platby_vloz($P, 'demo', 'Banka');
  /* každá ukázková platba patří ke své rezervaci (i když by VS sdílely dvě rezervace) */
  $sel = $db->prepare("SELECT id, vs, data FROM kk_platby WHERE zdroj = 'demo' AND ext_id = ?");
  $u = $db->prepare("UPDATE kk_platby SET rez_id = ?, stav = 'sparovana', parovani = 'auto', data = ?, updated_at = NOW() WHERE id = ?");
  $sp = 0;
  foreach ($P as $p) { if (empty($p['rez'])) continue; $sel->execute([$p['ext_id']]); $x = $sel->fetch(); if (!$x) continue;
    $d = $x['data'] ? json_decode($x['data'], true) : []; kk_platba_hist($d, 'Automaticky', 'Automaticky spárováno podle VS ' . $x['vs']);
    $u->execute([$p['rez'], json_encode($d, JSON_UNESCAPED_UNICODE), $x['id']]); $sp += $u->rowCount(); }
  $fa = kk_platby_demo_faktury($R, $nast, $kdo);
  $nast['posledniSync'] = time(); kk_platby_nast_uloz($nast);
  $db->prepare("REPLACE INTO kk_meta (k, v) VALUES ('platby_demo_v', ?)")->execute([(string) KK_PLATBY_DEMO_V]);
  return ['nove' => $nove, 'sparovano' => $sp, 'nfaktur' => $fa];
}
/* jednou po nasazení nové verze ukázky ji obnovit samo (staré ukázkové pohyby s chybami a duplicitami pryč) */
function kk_platby_demo_aktualizuj($kdo) {
  try { $v = (int) kk_db()->query("SELECT v FROM kk_meta WHERE k = 'platby_demo_v'")->fetchColumn(); } catch (PDOException $e) { $v = 0; }
  if ($v >= KK_PLATBY_DEMO_V) return null;
  return kk_platby_demo_obnov($kdo);
}
/* „Načíst z banky“ v ukázce: přijde jedna nová záloha k rezervaci, která na ni čeká */
function kk_platby_demo_nova() {
  $db = kk_db(); $maji = [];
  foreach ($db->query("SELECT DISTINCT rez_id FROM kk_platby WHERE rez_id IS NOT NULL")->fetchAll() as $x) $maji[$x['rez_id']] = 1;
  $vs = [];
  foreach ($db->query("SELECT vs FROM kk_platby WHERE vs IS NOT NULL AND stav = 'nova'")->fetchAll() as $x) $vs[kk_vs_norm($x['vs'])] = 1;
  foreach (kk_platby_demo_rez() as $r) {
    if (($r['platba']['stav'] ?? '') !== 'ceka' || isset($maji[$r['id']]) || isset($vs[kk_vs_norm(kk_vs($r['cislo']))])) continue;
    $o = kk_demo_ocekava($r); $z = $o['zal'] > 0 ? $o['zal'] : $o['cena']; /* se zálohou přijde záloha, bez zálohy celá částka */
    return [['ext_id' => 'demo-sync-' . substr(md5($r['id']), 0, 10), 'datum' => date('Y-m-d'), 'castka' => $z, 'vs' => kk_vs($r['cislo']), 'protiucet' => kk_demo_ucet(crc32($r['id']) % 97), 'nazev' => kk_demo_jmeno($r['jmeno'] ?? ''), 'zprava' => ($o['zal'] > 0 ? 'Zaloha ' : 'Kemp Krumlov ') . ($r['cislo'] ?? '')]];
  }
  return [];
}

/* ---------------- faktury ---------------- */
function kk_faktura_cislo($rada) {
  $db = kk_db(); $rok = date('Y'); $pre = preg_replace('/[^A-Za-z0-9]/', '', (string) $rada) . $rok;
  $s = $db->prepare("SELECT cislo FROM kk_faktury WHERE cislo LIKE ? ORDER BY cislo DESC LIMIT 1"); $s->execute([$pre . '%']);
  $p = $s->fetchColumn(); $n = $p ? (int) substr($p, strlen($pre)) + 1 : 1;
  return $pre . str_pad((string) $n, 4, '0', STR_PAD_LEFT);
}
function kk_faktura_ven($r) { $d = json_decode($r['data'], true) ?: []; return ['id' => (int) $r['id'], 'cislo' => $r['cislo'], 'rez' => $r['rez_id'], 'vystaveno' => $r['vystaveno'], 'demo' => (bool) $r['demo'], 'data' => $d]; }

/* ---------------- obsluha požadavků ---------------- */
function kk_platby($db) {
  $ja = kk_musi();
  kk_musi_pravo($ja, 'platby', 'Platby vidí jen účty s oprávněním Platby (Uživatelé → Upravit).');
  kk_platby_instaluj();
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
    kk_out(array_merge(['ok' => true, 'platby' => $P, 'faktury' => $F, 'nast' => $n, 'kb' => kk_banka_kb_pripravena(), 'ukazka' => $n['rezim'] === 'demo', 'ef' => (object) $E], $extra));
  };
  $najdi = function () use ($V) { $p = kk_platba((string) ($V['id'] ?? '')); if (!$p) kk_chyba('Platba nenalezena.', 404); return $p; };
  $rezOk = function ($id) use ($db) { $s = $db->prepare("SELECT cislo, data FROM kk_rezervace WHERE id = ? AND smazano = 0"); $s->execute([$id]); $r = $s->fetch(); if (!$r) kk_chyba('Rezervace nenalezena.', 404); return kk_rez_cis(json_decode($r['data'], true)); };
  $uloz = function ($p, $set, $d) use ($db) {
    $cols = []; $vals = [];
    foreach ($set as $k => $v) { $cols[] = "$k = ?"; $vals[] = $v; }
    $cols[] = 'data = ?'; $vals[] = json_encode($d, JSON_UNESCAPED_UNICODE); $vals[] = $p['id'];
    $db->prepare("UPDATE kk_platby SET " . implode(', ', $cols) . ", updated_at = NOW() WHERE id = ?")->execute($vals);
  };

  switch ($co) {
  case 'vse':
    if ($nast['rezim'] === 'demo') kk_platby_demo_aktualizuj($kdo);
    $vrat();

  /* načíst nové pohyby z banky a spárovat */
  case 'sync':
    kk_limit('platby-sync:' . $ja['id'], 30, 600);
    if ($nast['rezim'] === 'kb') { $od = date('Y-m-d', $nast['posledniSync'] ? $nast['posledniSync'] - 3 * 86400 : strtotime('-60 days'));
      try { $nove = kk_platby_vloz(kk_banka_kb_pohyby($od), 'kb', 'Banka'); } catch (Exception $e) { kk_chyba($e->getMessage(), 502); } }
    else $nove = kk_platby_vloz(kk_platby_demo_nova(), 'demo', 'Banka');
    $sp = kk_platby_auto('Automaticky');
    $nast['posledniSync'] = time(); kk_platby_nast_uloz($nast);
    $vrat(['nove' => $nove, 'sparovano' => $sp]);

  case 'demo':
    if ($nast['rezim'] !== 'demo') kk_chyba('Ukázková data jdou jen v ukázkovém režimu.');
    if (!empty($V['smazat'])) {
      $db->exec("DELETE FROM kk_platby WHERE zdroj IN ('demo','rucne')");
      $db->exec("DELETE FROM kk_faktury WHERE demo = 1");
      $db->prepare("REPLACE INTO kk_meta (k, v) VALUES ('platby_demo_v', ?)")->execute([(string) KK_PLATBY_DEMO_V]);
      $vrat(['smazano' => true]);
    }
    $vrat(kk_platby_demo_obnov($kdo)); /* vložit znovu = čistá ukázka, bez starých ručních plateb a faktur */

  case 'auto':
    $vrat(['sparovano' => kk_platby_auto($kdo)]);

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
    $vrat(['id' => $p ? $p['id'] : null]);

  case 'paruj':
    $p = $najdi(); $rid = (string) ($V['rez'] ?? ''); $r = $rezOk($rid);
    $d = json_decode($p['data'] ?: '{}', true) ?: [];
    kk_platba_hist($d, $kdo, ($p['rez_id'] && $p['rez_id'] !== $rid ? 'Přesunuto k ' : 'Spárováno ručně s ') . ($r['cislo'] ?? '') . ' ' . ($r['jmeno'] ?? ''));
    $uloz($p, ['rez_id' => $rid, 'stav' => 'sparovana', 'parovani' => 'rucne'], $d);
    $vrat();

  case 'odparuj':
    $p = $najdi(); $d = json_decode($p['data'] ?: '{}', true) ?: [];
    kk_platba_hist($d, $kdo, 'Spárování zrušeno' . (($V['duvod'] ?? '') !== '' ? ' – ' . mb_substr((string) $V['duvod'], 0, 200) : ''));
    $uloz($p, ['rez_id' => null, 'stav' => 'nova', 'parovani' => null], $d);
    $vrat();

  case 'ignoruj':
    $p = $najdi(); $d = json_decode($p['data'] ?: '{}', true) ?: []; $ig = !empty($V['ignor']);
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

  case 'smaz':
    $p = $najdi(); if ($p['zdroj'] !== 'rucne') kk_chyba('Smazat jde jen ručně zadanou platbu. Pohyb z banky můžete označit, že k rezervaci nepatří.');
    $db->prepare("DELETE FROM kk_platby WHERE id = ?")->execute([$p['id']]);
    $vrat();

  case 'nast':
    if ($ja['role'] !== 'admin') kk_chyba('Nastavení plateb smí měnit jen správce.', 403);
    $x = (array) ($V['nast'] ?? []); $n = $nast;
    foreach (['autoVs', 'navrhy', 'propisovat'] as $k) if (array_key_exists($k, $x)) $n[$k] = (bool) $x[$k];
    if (isset($x['rezim'])) $n['rezim'] = $x['rezim'] === 'kb' ? 'kb' : 'demo';
    if ($n['rezim'] === 'kb' && !kk_banka_kb_pripravena()) kk_chyba('KB API ještě není nastavené – chybí přístupové údaje v private/.env.');
    if (isset($x['dodavatel']) && is_array($x['dodavatel'])) foreach ($n['dodavatel'] as $k => $v) if (array_key_exists($k, $x['dodavatel'])) $n['dodavatel'][$k] = is_bool($v) ? (bool) $x['dodavatel'][$k] : mb_substr(trim((string) $x['dodavatel'][$k]), 0, 300);
    if (isset($x['faktura']) && is_array($x['faktura'])) { $f = $x['faktura'];
      if (isset($f['rada'])) $n['faktura']['rada'] = substr(preg_replace('/[^A-Za-z0-9]/', '', (string) $f['rada']), 0, 6);
      if (isset($f['splatnostDni'])) $n['faktura']['splatnostDni'] = max(0, min(60, (int) $f['splatnostDni']));
      if (isset($f['poznamka'])) $n['faktura']['poznamka'] = mb_substr(trim((string) $f['poznamka']), 0, 300); }
    if ($n['rezim'] === 'demo') $n['propisovat'] = false;
    if ($n['rezim'] === 'kb' && $nast['rezim'] !== 'kb') { /* ostrý start: ukázkové platby a faktury pryč, číslování začne od 1 */
      $db->exec("DELETE FROM kk_platby WHERE zdroj IN ('demo','rucne')");
      $db->exec("DELETE FROM kk_faktury WHERE demo = 1");
      $n['posledniSync'] = 0;
    }
    kk_platby_nast_uloz($n);
    $vrat();

  /* faktura k rezervaci: první stažení přidělí číslo, další stažení vrací stejnou beze změny.
     Vystavená faktura je zamčená – oprava (obnov) vystaví NOVÝ opravný doklad s novým číslem, původní zůstává. */
  case 'faktura':
    $rid = (string) ($V['rez'] ?? ''); $r = $rezOk($rid);
    $o = (array) ($V['data'] ?? []);
    /* typ: 'zal' = zálohová faktura (jen záloha), 'cela' = faktura na celou částku; ke každé rezervaci jedna od každého typu */
    $typ = ($V['typ'] ?? '') === 'zal' ? 'zal' : 'cela';
    $s = $db->prepare("SELECT * FROM kk_faktury WHERE rez_id = ? ORDER BY id DESC"); $s->execute([$rid]); $f = null;
    foreach ($s->fetchAll() as $x) { $xd = json_decode($x['data'], true) ?: []; if (($xd['typ'] ?? 'cela') === $typ) { $f = $x; break; } }
    $data = json_encode(['typ' => $typ, 'odberatel' => array_map(function ($v) { return mb_substr(trim((string) $v), 0, 300); }, (array) ($o['odberatel'] ?? [])),
      'polozky' => array_slice((array) ($o['polozky'] ?? []), 0, 40), 'uhrazeno' => array_slice((array) ($o['uhrazeno'] ?? []), 0, 40),
      'celkem' => (float) ($o['celkem'] ?? 0), 'dodavatel' => $nast['dodavatel'], 'ucet' => (string) ($o['ucet'] ?? ''), 'vs' => kk_vs($r['cislo'] ?? ''),
      'splatnost' => kk_datum($o['splatnost'] ?? '') ?: date('Y-m-d', strtotime('+' . (int) $nast['faktura']['splatnostDni'] . ' days')),
      'duzp' => kk_datum($o['duzp'] ?? '') ?: date('Y-m-d'), 'poznamka' => $nast['faktura']['poznamka'], 'kdo' => $kdo]
      + ($f ? ['opravuje' => $f['cislo']] : []), JSON_UNESCAPED_UNICODE);
    if ($f && empty($V['nova']) && empty($V['obnov'])) kk_out(['ok' => true, 'faktura' => kk_faktura_ven($f), 'existovala' => true]);
    $db->beginTransaction();
    try {
      $db->query("SELECT id FROM kk_faktury ORDER BY id DESC LIMIT 1 FOR UPDATE");
      $c = kk_faktura_cislo(($typ === 'zal' ? 'Z' : '') . $nast['faktura']['rada']);
      $db->prepare("INSERT INTO kk_faktury (cislo, rez_id, vystaveno, demo, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, NOW(), NOW())")
         ->execute([$c, $rid, date('Y-m-d'), $nast['rezim'] === 'demo' ? 1 : 0, $data]);
      $id = (int) $db->lastInsertId(); $db->commit();
    } catch (Throwable $e) { $db->rollBack(); throw $e; }
    $s = $db->prepare("SELECT * FROM kk_faktury WHERE id = ?"); $s->execute([$id]);
    kk_out(['ok' => true, 'faktura' => kk_faktura_ven($s->fetch()), 'existovala' => false]);

  default:
    kk_chyba('Neznámá akce plateb.', 404);
  }
}

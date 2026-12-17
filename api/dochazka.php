<?php
/* =====================================================================
   Kemp Krumlov – DOCHÁZKA OBSLUHY
   Akce /api/?a=doch_* – volá je api/index.php.

   Píchačka na recepci (/dochazka/): zařízení jednou povolí správce
   (cookie kkdoch), pak se píchá jménem + 4místným PINem.
   Aplikace obsluhy: doch_moje. Plná administrace: doch_dnes, doch_mesic, …

   Tabulky (vytvoří se samy, jen přidávají):
     kk_dochazka            směny: příchod, odchod, pauzy v minutách, stav, zdroj
     kk_dochazka_pauzy      jednotlivé pauzy směny
     kk_dochazka_historie   každá změna záznamu (kdo, kdy, původní a nový stav)
     kk_dochazka_zarizeni   zařízení, na kterých smí běžet píchačka
     kk_dochazka_zar_zadosti žádosti o povolení píchačky ze zařízení (tlačítko na píchačce) – správce povolí nebo zamítne
     kk_dochazka_plan       rozpis směn (kdo, den, od–do, poznámka)
     kk_dochazka_zadosti    žádosti obsluhy o úpravu docházky (píchačka po PINu) – platí až po schválení správcem
     kk_dochazka_sdileni    odkazy na rozpis směn pro tým (bez přihlášení): vlastní směny jednoho člověka, nebo rozpis bez citlivých údajů
     kk_dochazka_volno      volno a nepřítomnost (dovolená, nemoc, nemůžu…) – zadává obsluha (píchačka po PINu, aplikace) i správce
     kk_dochazka_uzaverky   uzávěrka měsíce: uzavřený měsíc už nejde měnit bez důvodu, který se zapíše do historie
     kk_users + sloupce     pin_hash, uvazek, sazba, eviduje_dochazku, foto
   Nastavení: kk_meta 'dochazka_nast' (JSON). Verze: kk_meta 'schema_dochazka'.
   Časy se ukládají jako místní čas (Europe/Prague) – počítá je PHP, ne databáze.
   ===================================================================== */
if (!defined('KK_API')) { http_response_code(403); exit; }

const KK_DOCH_SCHEMA = 14;
/* záznamy, které čekají na schválení: neukončené / doplněné obsluhou (stav ke_kontrole) nebo zapsané ručně se změněným časem (ke_schvaleni) */
const KK_DOCH_KE_SCHV = "(stav = 'ke_kontrole' OR (ke_schvaleni = 1 AND stav <> 'smazano'))";
const KK_DOCH_COOKIE = 'kkdoch';
const KK_DOCH_NAST0 = ['pauzy' => false, 'penize' => true, 'uzavreni' => '23:00', 'zaokrouhleni' => 0, 'dppLimit' => 300, 'dppVarovani' => 270, 'dppMesic' => 0, 'tolerance' => 5,
  'odpocinek' => 11, 'rusnyPrijezdy' => 10, 'rusnyLode' => 20, 'obsazeni' => [], 'hlidatDpp' => true, 'hlidatPrekryv' => true,
  'zapomenutyPo' => 60, 'zapomenutyMail' => true, 'oznamovat' => 'rucne', 'narokDovolene' => 20, 'ucetniEmail' => ''];   /* oznamovat: změny rozpisu lidem – rucne (tlačítko ve Směnách) / auto */   /* zapomenutý odchod: kolik minut po konci směny z rozpisu se ozvat (0 = nehlídat), poslat správci e-mail */   /* hlídání rozpisu: odpočinek mezi směnami (h, 0 = nehlídat), velký provoz (příjezdy+odjezdy / lodě), minimum lidí na profesi ve dny s velkým provozem */   /* dppMesic: měsíční limit hodin DPP, 0 = bez měsíčního limitu; tolerance: kolik minut po začátku směny je příchod ještě včas */
const KK_DOCH_UVAZKY = ['DPP', 'DPČ', 'HPP', 'OSVČ'];
/* profese u směn v rozpisu (výchozí seznam; správce ho mění v Nastavení docházky, uloženo v kk_meta 'dochazka_profese') */
const KK_DOCH_PROFESE0 = [
  ['id' => 'recepce', 'nazev' => 'Recepce', 'barva' => '#2F6F9F'],
  ['id' => 'uklid', 'nazev' => 'Úklid', 'barva' => '#7A5EA8'],
  ['id' => 'gril', 'nazev' => 'Gril', 'barva' => '#C0532B'],
  ['id' => 'bar', 'nazev' => 'Bar', 'barva' => '#B0306A'],
  ['id' => 'bistro', 'nazev' => 'Bistro', 'barva' => '#B7791F'],
  ['id' => 'lode', 'nazev' => 'Půjčovna lodí', 'barva' => '#1F8A8A'],
  ['id' => 'udrzba', 'nazev' => 'Údržba', 'barva' => '#5B6B2E'],
  ['id' => 'vedouci', 'nazev' => 'Vedoucí směny', 'barva' => '#33475B'],
];

/* šablony směn (výchozí; správce je mění v Nastavení docházky, uloženo v kk_meta 'dochazka_sablony') */
const KK_DOCH_SABLONY0 = [
  ['id' => 'ranni', 'nazev' => 'Ranní', 'od' => '7:00', 'do' => '15:00', 'profese' => null, 'barva' => '#2F7D4C'],
  ['id' => 'odpoledni', 'nazev' => 'Odpolední', 'od' => '14:00', 'do' => '22:00', 'profese' => null, 'barva' => '#B7791F'],
  ['id' => 'vecerni', 'nazev' => 'Večerní', 'od' => '17:00', 'do' => '23:00', 'profese' => null, 'barva' => '#6B4F8A'],
];

/* ---------------- tabulky ---------------- */
function kk_doch_db() {
  static $ok = false;
  $db = kk_db();
  if ($ok) return $db;
  $v = 0;
  try { $v = (int) $db->query("SELECT v FROM kk_meta WHERE k = 'schema_dochazka'")->fetchColumn(); } catch (PDOException $e) { $v = 0; }
  if ($v < KK_DOCH_SCHEMA) { kk_doch_instaluj(); $ok = true; if ($v < 12) kk_doch_oznam_zaklad(); }
  $ok = true;
  return $db;
}
function kk_doch_instaluj() {
  try { $a = kk_pdo(true); } catch (PDOException $e) { $a = kk_pdo(false); }
  $T = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_czech_ci';
  $sql = [
    "CREATE TABLE IF NOT EXISTS kk_dochazka (
       id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
       user_id VARCHAR(40) NOT NULL,
       prichod DATETIME NOT NULL,
       odchod DATETIME NULL,
       pauza_min INT NOT NULL DEFAULT 0,
       stav VARCHAR(12) NOT NULL DEFAULT 'ok',
       zdroj VARCHAR(10) NOT NULL DEFAULT 'recepce',
       poznamka TEXT NULL,
       created_at DATETIME NULL,
       updated_at DATETIME NULL,
       KEY kk_doch_user (user_id, prichod),
       KEY kk_doch_prichod (prichod),
       KEY kk_doch_stav (stav)) $T",
    "CREATE TABLE IF NOT EXISTS kk_dochazka_pauzy (
       id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
       dochazka_id INT UNSIGNED NOT NULL,
       zacatek DATETIME NOT NULL,
       konec DATETIME NULL,
       KEY kk_dochp_doch (dochazka_id)) $T",
    "CREATE TABLE IF NOT EXISTS kk_dochazka_historie (
       id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
       dochazka_id INT UNSIGNED NOT NULL,
       user_id VARCHAR(40) NULL,
       puvodni LONGTEXT NULL,
       nove LONGTEXT NULL,
       cas DATETIME NOT NULL,
       KEY kk_dochh_doch (dochazka_id)) $T",
    "CREATE TABLE IF NOT EXISTS kk_dochazka_zarizeni (
       id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
       token CHAR(64) NOT NULL,
       nazev VARCHAR(120) NULL,
       vytvoril VARCHAR(120) NULL,
       user_id VARCHAR(40) NULL,
       created_at DATETIME NULL,
       posledni DATETIME NULL,
       UNIQUE KEY kk_dochz_token (token)) $T",
    "CREATE TABLE IF NOT EXISTS kk_dochazka_plan (
       id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
       user_id VARCHAR(40) NOT NULL,
       den DATE NOT NULL,
       od TIME NOT NULL,
       do_ TIME NOT NULL,
       poznamka VARCHAR(190) NULL,
       vytvoril VARCHAR(40) NULL,
       created_at DATETIME NULL,
       updated_at DATETIME NULL,
       KEY kk_dochpl_den (den, user_id)) $T",
    /* uživatelé: jen nové sloupce, ostrý web je nečte ani nemění */
    "ALTER TABLE kk_users ADD COLUMN IF NOT EXISTS pin_hash VARCHAR(255) NULL",
    "ALTER TABLE kk_users ADD COLUMN IF NOT EXISTS uvazek VARCHAR(5) NULL",
    "ALTER TABLE kk_users ADD COLUMN IF NOT EXISTS sazba DECIMAL(8,2) NULL",
    "ALTER TABLE kk_users ADD COLUMN IF NOT EXISTS eviduje_dochazku TINYINT(1) NOT NULL DEFAULT 0",
    "ALTER TABLE kk_users ADD COLUMN IF NOT EXISTS foto VARCHAR(190) NULL",
    "ALTER TABLE kk_users ADD COLUMN IF NOT EXISTS pichani_profil TINYINT(1) NOT NULL DEFAULT 0",
    "ALTER TABLE kk_dochazka ADD COLUMN IF NOT EXISTS ke_schvaleni TINYINT(1) NOT NULL DEFAULT 0",
    "ALTER TABLE kk_dochazka ADD COLUMN IF NOT EXISTS upozorneno DATETIME NULL",
    "ALTER TABLE kk_users ADD COLUMN IF NOT EXISTS pin_sifra VARCHAR(255) NULL",
    "ALTER TABLE kk_dochazka_plan ADD COLUMN IF NOT EXISTS profese VARCHAR(40) NULL",
    "CREATE TABLE IF NOT EXISTS kk_dochazka_zadosti (
       id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
       user_id VARCHAR(40) NOT NULL,
       dochazka_id INT UNSIGNED NULL,
       puv_prichod DATETIME NULL,
       puv_odchod DATETIME NULL,
       prichod DATETIME NOT NULL,
       odchod DATETIME NULL,
       duvod VARCHAR(500) NULL,
       zdroj VARCHAR(10) NOT NULL DEFAULT 'recepce',
       stav VARCHAR(12) NOT NULL DEFAULT 'ceka',
       vyridil VARCHAR(40) NULL,
       odpoved VARCHAR(500) NULL,
       created_at DATETIME NULL,
       vyrizeno_at DATETIME NULL,
       KEY kk_dochzd_stav (stav),
       KEY kk_dochzd_user (user_id, created_at),
       KEY kk_dochzd_doch (dochazka_id)) $T",
    "CREATE TABLE IF NOT EXISTS kk_dochazka_sdileni (
       id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
       token CHAR(64) NOT NULL,
       user_id VARCHAR(40) NULL,
       vytvoril VARCHAR(40) NULL,
       created_at DATETIME NULL,
       zruseno_at DATETIME NULL,
       posledni DATETIME NULL,
       UNIQUE KEY kk_dochsd_token (token),
       KEY kk_dochsd_user (user_id)) $T",
    "CREATE TABLE IF NOT EXISTS kk_dochazka_uzaverky (
       mesic CHAR(7) NOT NULL PRIMARY KEY,
       stav VARCHAR(10) NOT NULL DEFAULT 'uzavreno',
       uzavrel VARCHAR(40) NULL,
       uzavreno_at DATETIME NULL,
       otevrel VARCHAR(40) NULL,
       otevreno_at DATETIME NULL,
       duvod VARCHAR(500) NULL,
       souhrn LONGTEXT NULL,
       opravy INT NOT NULL DEFAULT 0) $T",
    "CREATE TABLE IF NOT EXISTS kk_dochazka_volno (
       id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
       user_id VARCHAR(40) NOT NULL,
       od DATE NOT NULL,
       do_ DATE NOT NULL,
       typ VARCHAR(10) NOT NULL DEFAULT 'dovolena',
       poznamka VARCHAR(300) NULL,
       stav VARCHAR(12) NOT NULL DEFAULT 'ceka',
       zdroj VARCHAR(10) NOT NULL DEFAULT 'recepce',
       zadal VARCHAR(40) NULL,
       vyridil VARCHAR(40) NULL,
       odpoved VARCHAR(300) NULL,
       created_at DATETIME NULL,
       vyrizeno_at DATETIME NULL,
       KEY kk_dochv_od (od, do_),
       KEY kk_dochv_user (user_id, od),
       KEY kk_dochv_stav (stav)) $T",
    "CREATE TABLE IF NOT EXISTS kk_dochazka_vymeny (
       id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
       plan_id INT UNSIGNED NOT NULL,
       user_id VARCHAR(40) NOT NULL,
       komu VARCHAR(40) NULL,
       den DATE NOT NULL,
       od TIME NOT NULL,
       do_ TIME NOT NULL,
       poznamka VARCHAR(300) NULL,
       stav VARCHAR(12) NOT NULL DEFAULT 'nabidka',
       zdroj VARCHAR(10) NOT NULL DEFAULT 'recepce',
       created_at DATETIME NULL,
       prevzato_at DATETIME NULL,
       vyridil VARCHAR(40) NULL,
       odpoved VARCHAR(300) NULL,
       vyrizeno_at DATETIME NULL,
       KEY kk_dochvy_stav (stav),
       KEY kk_dochvy_plan (plan_id),
       KEY kk_dochvy_user (user_id)) $T",
    "CREATE TABLE IF NOT EXISTS kk_dochazka_oznameni (
       user_id VARCHAR(40) NOT NULL PRIMARY KEY,
       snimek LONGTEXT NULL,
       odeslano_at DATETIME NULL,
       kanal VARCHAR(20) NULL) $T",
    "ALTER TABLE kk_users ADD COLUMN IF NOT EXISTS upozorneni VARCHAR(10) NULL",
    /* žádost o povolení zařízení: token = otisk cookie kkdoch, kterou zařízení dostalo už při žádosti; po povolení se přesune do kk_dochazka_zarizeni */
    "CREATE TABLE IF NOT EXISTS kk_dochazka_zar_zadosti (
       id INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
       token CHAR(64) NOT NULL,
       nazev VARCHAR(120) NULL,
       kdo VARCHAR(120) NULL,
       zarizeni VARCHAR(120) NULL,
       stav VARCHAR(12) NOT NULL DEFAULT 'ceka',
       created_at DATETIME NULL,
       vyridil VARCHAR(120) NULL,
       vyrizeno_at DATETIME NULL,
       UNIQUE KEY kk_dochzz_token (token),
       KEY kk_dochzz_stav (stav)) $T",
  ];
  foreach ($sql as $s) $a->exec($s);
  /* poznámka u směny, která je názvem profese („recepce“, „bar“…), se převede na profesi */
  $u = $a->prepare("UPDATE kk_dochazka_plan SET profese = ?, poznamka = NULL WHERE profese IS NULL AND LOWER(TRIM(poznamka)) = ?");
  foreach (kk_doch_profese($a) as $p) $u->execute([$p['id'], mb_strtolower($p['nazev'])]);
  /* starší zkušební lidé měli za jménem dovětek v závorce – pryč */
  $a->exec("UPDATE kk_users SET jmeno = TRIM(REPLACE(jmeno, ' (ukázka)', '')) WHERE id LIKE 'dhdemo%' AND jmeno LIKE '% (ukázka)'");
  $a->prepare("REPLACE INTO kk_meta (k, v) VALUES ('schema_dochazka', ?)")->execute([(string) KK_DOCH_SCHEMA]);
}
/* seznam profesí v pořadí, jak je správce seřadil */
function kk_doch_profese($db = null) {
  $db = $db ?: kk_db();
  try { $j = $db->query("SELECT v FROM kk_meta WHERE k = 'dochazka_profese'")->fetchColumn(); } catch (PDOException $e) { $j = false; }
  $L = $j ? json_decode($j, true) : null;
  return is_array($L) && $L ? $L : KK_DOCH_PROFESE0;
}
function kk_doch_sablony() {
  try { $j = kk_db()->query("SELECT v FROM kk_meta WHERE k = 'dochazka_sablony'")->fetchColumn(); } catch (PDOException $e) { $j = false; }
  $L = $j !== false ? json_decode($j, true) : null;
  $L = is_array($L) ? $L : KK_DOCH_SABLONY0;
  $M = kk_doch_profese_mapa();
  foreach ($L as &$s) if ($s['profese'] && !isset($M[$s['profese']])) $s['profese'] = null;   /* profese mezitím odebraná */
  unset($s);
  return $L;
}
function kk_doch_profese_mapa() { $o = []; foreach (kk_doch_profese() as $p) $o[$p['id']] = $p; return $o; }
function kk_doch_profese_ok($id) { $id = (string) $id; if ($id === '') return null; $M = kk_doch_profese_mapa(); if (!isset($M[$id])) kk_chyba('Neznámá profese.'); return $id; }

/* ---------------- pomocné ---------------- */
function kk_doch_ted() { return date('Y-m-d H:i:s'); }
function kk_doch_nast() {
  $v = kk_doch_db()->query("SELECT v FROM kk_meta WHERE k = 'dochazka_nast'")->fetchColumn();
  $n = $v ? json_decode($v, true) : [];
  $n = array_merge(KK_DOCH_NAST0, is_array($n) ? $n : []);
  $n['pauzy'] = false;   /* pauzy se neevidují – jen příchod a odchod (tabulka pauz zůstává kvůli starším záznamům) */
  return $n;
}
function kk_doch_hm($dt) { return $dt ? date('G:i', strtotime($dt)) : ''; }
function kk_doch_dt($s) {
  /* 'YYYY-MM-DD HH:MM' nebo 'YYYY-MM-DDTHH:MM' → 'YYYY-MM-DD HH:MM:00' */
  if (!is_string($s) || !preg_match('/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})/', $s, $m)) return null;
  if ((int) $m[2] > 23 || (int) $m[3] > 59) return null;
  return $m[1] . ' ' . str_pad($m[2], 2, '0', STR_PAD_LEFT) . ':' . $m[3] . ':00';
}
/* odpracované minuty: příchod se zaokrouhlí nahoru, odchod dolů (podle nastavení), minus pauzy */
function kk_doch_minuty($r, $nast, $doTed = false) {
  $od = strtotime($r['prichod']);
  $do = $r['odchod'] ? strtotime($r['odchod']) : ($doTed ? time() : null);
  if (!$do || $do <= $od) return 0;
  $z = (int) $nast['zaokrouhleni'] * 60;
  if ($z > 0) { $od = (int) (ceil($od / $z) * $z); $do = (int) (floor($do / $z) * $z); }
  $p = (int) $r['pauza_min'];
  if ($doTed && !empty($r['_pauza_od'])) $p += max(0, (int) floor((time() - strtotime($r['_pauza_od'])) / 60));
  return max(0, (int) floor(($do - $od) / 60) - $p);
}
/* počítá se do hodin: uzavřená směna ve stavu ok nebo schválená */
function kk_doch_pocita($r) { return $r['odchod'] && ($r['stav'] === 'ok' || $r['stav'] === 'schvaleno') && empty($r['ke_schvaleni']); }
function kk_doch_radek($id) {
  $s = kk_doch_db()->prepare("SELECT * FROM kk_dochazka WHERE id = ?"); $s->execute([(int) $id]);
  $r = $s->fetch(); if (!$r) return null;
  $p = kk_doch_db()->prepare("SELECT zacatek, konec FROM kk_dochazka_pauzy WHERE dochazka_id = ? ORDER BY zacatek"); $p->execute([(int) $id]);
  $r['pauzy'] = $p->fetchAll();
  return $r;
}
function kk_doch_snimek($r) {
  if (!$r) return null;
  return ['prichod' => $r['prichod'], 'odchod' => $r['odchod'], 'pauza_min' => (int) $r['pauza_min'], 'stav' => $r['stav'],
          'zdroj' => $r['zdroj'], 'poznamka' => $r['poznamka'], 'ke_schvaleni' => (int) ($r['ke_schvaleni'] ?? 0), 'pauzy' => $r['pauzy'] ?? []];
}
function kk_doch_hist($id, $kdo, $pred, $po) {
  kk_doch_db()->prepare("INSERT INTO kk_dochazka_historie (dochazka_id, user_id, puvodni, nove, cas) VALUES (?, ?, ?, ?, ?)")
    ->execute([(int) $id, $kdo, $pred === null ? null : json_encode($pred, JSON_UNESCAPED_UNICODE), $po === null ? null : json_encode($po, JSON_UNESCAPED_UNICODE), kk_doch_ted()]);
}
/* uloží změnu řádku a zapíše historii */
function kk_doch_zmen($id, $zmeny, $kdo) {
  $db = kk_doch_db();
  $pred = kk_doch_snimek(kk_doch_radek($id));
  $zmeny['updated_at'] = kk_doch_ted();
  $set = []; $hod = [];
  foreach ($zmeny as $k => $v) { $set[] = "`$k` = ?"; $hod[] = $v; }
  $hod[] = (int) $id;
  $db->prepare("UPDATE kk_dochazka SET " . implode(', ', $set) . " WHERE id = ?")->execute($hod);
  kk_doch_hist($id, $kdo, $pred, kk_doch_snimek(kk_doch_radek($id)));
}
function kk_doch_prepocti_pauzy($id) {
  $s = kk_doch_db()->prepare("SELECT zacatek, konec FROM kk_dochazka_pauzy WHERE dochazka_id = ? AND konec IS NOT NULL"); $s->execute([(int) $id]);
  $m = 0; foreach ($s->fetchAll() as $p) $m += max(0, (int) floor((strtotime($p['konec']) - strtotime($p['zacatek'])) / 60));
  return $m;
}

/* otevřené směny po nastaveném čase → „Neukončeno – ke kontrole“ (běží při každém požadavku na docházku) */
function kk_doch_uzavri() {
  $db = kk_doch_db(); $nast = kk_doch_nast();
  $hm = preg_match('/^\d{1,2}:\d{2}$/', $nast['uzavreni']) ? $nast['uzavreni'] : '23:00';
  foreach ($db->query("SELECT id, prichod FROM kk_dochazka WHERE odchod IS NULL AND stav = 'ok'")->fetchAll() as $r) {
    $mez = strtotime(substr($r['prichod'], 0, 10) . ' ' . $hm);
    if ($mez <= strtotime($r['prichod'])) $mez = strtotime('+1 day', $mez);
    if (time() < $mez) continue;
    $db->prepare("UPDATE kk_dochazka_pauzy SET konec = ? WHERE dochazka_id = ? AND konec IS NULL")->execute([date('Y-m-d H:i:s', $mez), $r['id']]);
    kk_doch_zmen($r['id'], ['stav' => 'ke_kontrole', 'pauza_min' => kk_doch_prepocti_pauzy($r['id'])], 'system');
  }
}

/* stav člověka: otevřená směna (+ běžící pauza) */
function kk_doch_otevrena($uid) {
  $s = kk_doch_db()->prepare("SELECT * FROM kk_dochazka WHERE user_id = ? AND odchod IS NULL AND stav = 'ok' ORDER BY prichod DESC LIMIT 1");
  $s->execute([$uid]); $r = $s->fetch();
  if (!$r) return null;
  $p = kk_doch_db()->prepare("SELECT zacatek FROM kk_dochazka_pauzy WHERE dochazka_id = ? AND konec IS NULL ORDER BY zacatek DESC LIMIT 1");
  $p->execute([$r['id']]); $r['_pauza_od'] = $p->fetchColumn() ?: null;
  return $r;
}
/* neukončená směna, ke které obsluha ještě nedoplnila odchod */
function kk_doch_zapomenuta($uid) {
  $s = kk_doch_db()->prepare("SELECT * FROM kk_dochazka WHERE user_id = ? AND odchod IS NULL AND stav = 'ke_kontrole' ORDER BY prichod DESC LIMIT 1");
  $s->execute([$uid]); return $s->fetch() ?: null;
}

/* ---------------- PIN: otisk pro ověření + šifrovaná kopie, aby ho správce mohl zobrazit ----------------
   Klíč je odvozený z údajů v .env (není v databázi), takže samotná záloha DB PINy neprozradí. */
function kk_doch_pin_klic() { return hash('sha256', 'kk-dochazka-pin|' . kk_env('APP_KEY', '') . '|' . kk_env('DB_PASSWORD', '') . '|' . kk_env('DB_DATABASE', ''), true); }
function kk_doch_pin_zasifruj($pin) {
  if (!function_exists('openssl_encrypt')) return null;
  $iv = random_bytes(12); $tag = '';
  $c = openssl_encrypt($pin, 'aes-256-gcm', kk_doch_pin_klic(), OPENSSL_RAW_DATA, $iv, $tag);
  return $c === false ? null : base64_encode($iv . $tag . $c);
}
function kk_doch_pin_desifruj($s) {
  if (!$s || !function_exists('openssl_decrypt')) return null;
  $b = base64_decode($s, true); if ($b === false || strlen($b) < 29) return null;
  $p = openssl_decrypt(substr($b, 28), 'aes-256-gcm', kk_doch_pin_klic(), OPENSSL_RAW_DATA, substr($b, 0, 12), substr($b, 12, 16));
  return $p === false ? null : $p;
}

/* ---------------- uživatelé docházky ---------------- */
function kk_doch_lide($jenEvid = true) {
  $o = [];
  foreach (kk_doch_db()->query("SELECT id, jmeno, role, data, email, upozorneni, pin_hash, pin_sifra, uvazek, sazba, eviduje_dochazku, pichani_profil, foto FROM kk_users ORDER BY jmeno")->fetchAll() as $u) {
    $d = json_decode($u['data'] ?: '{}', true) ?: [];
    $akt = !isset($d['aktivni']) || $d['aktivni'] !== false;
    if ($jenEvid && (!(int) $u['eviduje_dochazku'] || !$akt)) continue;
    $o[$u['id']] = ['id' => $u['id'], 'jmeno' => $u['jmeno'], 'aktivni' => $akt, 'eviduje' => (bool) (int) $u['eviduje_dochazku'],
      'uvazek' => $u['uvazek'] ?: '', 'sazba' => $u['sazba'] !== null ? (float) $u['sazba'] : null, 'foto' => $u['foto'] ?: '', 'maPin' => (bool) $u['pin_hash'], 'pinVidet' => (bool) $u['pin_hash'] && (bool) $u['pin_sifra'], 'profil' => (bool) (int) $u['pichani_profil'] || ($u['role'] === 'admin' && (int) $u['eviduje_dochazku']), 'role' => $u['role'],
      'email' => (string) $u['email'], 'upozorneni' => $u['upozorneni'] ?: 'email'];
  }
  return $o;
}
function kk_doch_smi_admin($ja) {
  if (!$ja) return false;
  if ($ja['role'] === 'admin') return true;
  $d = $ja['data'] ?? [];
  if (($d['vzhled'] ?? 'plna') === 'aplikace') return false;
  return !empty($d['prava']['dochazka']);
}
/* audit S8: vlastní docházku vedoucímu schvaluje správce – vedoucí (ne správce) si ji smí zapsat jen „ke schválení“ */
function kk_doch_vlastni($ja, $uid) { return $ja && $ja['role'] !== 'admin' && (string) $uid === (string) $ja['id']; }
function kk_doch_admin() { $ja = kk_musi(); if (!kk_doch_smi_admin($ja)) kk_chyba('Do docházky nemáte přístup.', 403); return $ja; }

/* ---------------- zařízení píchačky ---------------- */
function kk_doch_zarizeni() {
  $t = (string) ($_COOKIE[KK_DOCH_COOKIE] ?? '');
  if (!preg_match('/^[a-f0-9]{64}$/', $t)) return null;
  $s = kk_doch_db()->prepare("SELECT * FROM kk_dochazka_zarizeni WHERE token = ?"); $s->execute([hash('sha256', $t)]);
  $z = $s->fetch(); if (!$z) return null;
  if (!$z['posledni'] || strtotime($z['posledni']) < time() - 600)
    kk_doch_db()->prepare("UPDATE kk_dochazka_zarizeni SET posledni = ? WHERE id = ?")->execute([kk_doch_ted(), $z['id']]);
  return $z;
}
/* koho píchačka ukáže (sloupec user_id je připravený pro případné osobní zařízení, zatím vždy NULL = všichni) */
function kk_doch_lide_zarizeni($z) {
  $L = kk_doch_lide(true);
  if (!empty($z['user_id'])) return isset($L[$z['user_id']]) ? [$z['user_id'] => $L[$z['user_id']]] : [];
  return $L;
}
/* žádost o povolení tohoto zařízení (podle cookie kkdoch, která ještě není povolená) */
function kk_doch_zar_zadost() {
  $t = (string) ($_COOKIE[KK_DOCH_COOKIE] ?? '');
  if (!preg_match('/^[a-f0-9]{64}$/', $t)) return null;
  $s = kk_doch_db()->prepare("SELECT * FROM kk_dochazka_zar_zadosti WHERE token = ?"); $s->execute([hash('sha256', $t)]);
  return $s->fetch() ?: null;
}
/* krátký popis zařízení pro správce (Android · Chrome) – jen orientačně, z hlavičky prohlížeče */
function kk_doch_ua_popis() {
  $u = (string) ($_SERVER['HTTP_USER_AGENT'] ?? '');
  $os = preg_match('/iPhone|iPad/', $u) ? 'iPhone / iPad' : (stripos($u, 'Android') !== false ? 'Android' : (stripos($u, 'Windows') !== false ? 'Windows' : (stripos($u, 'Mac OS') !== false ? 'Mac' : (stripos($u, 'Linux') !== false ? 'Linux' : ''))));
  $pr = preg_match('/Edg\//', $u) ? 'Edge' : (preg_match('/OPR\//', $u) ? 'Opera' : (preg_match('/Firefox\//', $u) ? 'Firefox' : (preg_match('/Chrome\//', $u) ? 'Chrome' : (preg_match('/Safari\//', $u) ? 'Safari' : ''))));
  return trim($os . ($os && $pr ? ' · ' : '') . $pr) ?: 'neznámé zařízení';
}
function kk_doch_https() { return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https'); }

/* ---------------- PIN ---------------- */
function kk_doch_pin_blok($uid) {
  /* audit N3: po třetím zablokování za 24 hodin zůstane PIN zamčený, dokud správce nenastaví nový (nejdéle 24 h) */
  $s = kk_doch_db()->prepare("SELECT do_kdy FROM kk_limity WHERE klic = ? AND do_kdy > ?"); $s->execute(['dochpin-zamek:' . $uid, time()]);
  if ($z = (int) $s->fetchColumn()) return $z;
  $s = kk_doch_db()->prepare("SELECT pocet, do_kdy FROM kk_limity WHERE klic = ?"); $s->execute(['dochpin:' . $uid]);
  $x = $s->fetch();
  if ($x && (int) $x['pocet'] >= 5 && (int) $x['do_kdy'] > time()) return (int) $x['do_kdy'];
  return 0;
}
function kk_doch_pin_over($uid, $pin) {
  $db = kk_doch_db();
  $blok = kk_doch_pin_blok($uid);
  $s = $db->prepare("SELECT 1 FROM kk_limity WHERE klic = ? AND do_kdy > ?"); $s->execute(['dochpin-zamek:' . $uid, time()]);
  if ($blok && $s->fetchColumn()) kk_out(['chyba' => 'PIN je kvůli opakovaným pokusům zamčený. Požádejte správce o nový PIN.', 'blok' => date('G:i', $blok)], 423);
  if ($blok) kk_out(['chyba' => 'Zadávání PINu je zablokované do ' . date('G:i', $blok) . '.', 'blok' => date('G:i', $blok)], 423);
  $s = $db->prepare("SELECT pin_hash FROM kk_users WHERE id = ? AND eviduje_dochazku = 1"); $s->execute([$uid]);
  $h = $s->fetchColumn();
  if (!$h) kk_chyba('Tento člověk nemá nastavený PIN. Požádejte správce.', 403);
  if (preg_match('/^\d{4}$/', $pin) && password_verify($pin, $h)) {
    $db->prepare("DELETE FROM kk_limity WHERE klic = ?")->execute(['dochpin:' . $uid]);
    return true;
  }
  $t = time();
  $db->prepare("DELETE FROM kk_limity WHERE klic = ? AND do_kdy < ?")->execute(['dochpin:' . $uid, $t]);
  $db->prepare("INSERT INTO kk_limity (klic, pocet, do_kdy) VALUES (?, 1, ?) ON DUPLICATE KEY UPDATE pocet = pocet + 1, do_kdy = VALUES(do_kdy)")->execute(['dochpin:' . $uid, $t + 300]);
  usleep(250000);
  $blok = kk_doch_pin_blok($uid);
  if ($blok) {
    $db->prepare("DELETE FROM kk_limity WHERE klic = ? AND do_kdy < ?")->execute(['dochpin-den:' . $uid, $t]);
    $db->prepare("INSERT INTO kk_limity (klic, pocet, do_kdy) VALUES (?, 1, ?) ON DUPLICATE KEY UPDATE pocet = pocet + 1")->execute(['dochpin-den:' . $uid, $t + 86400]);
    $s = $db->prepare("SELECT pocet FROM kk_limity WHERE klic = ?"); $s->execute(['dochpin-den:' . $uid]);
    if ((int) $s->fetchColumn() >= 3) {
      $db->prepare("REPLACE INTO kk_limity (klic, pocet, do_kdy) VALUES (?, 1, ?)")->execute(['dochpin-zamek:' . $uid, $t + 86400]);
      $jm = kk_doch_jmena()[$uid] ?? $uid;
      kk_upozorni_spravce('Zamčený PIN na píchačce', 'Na píchačce někdo potřetí za den zadal pětkrát špatný PIN pro: ' . $jm . '. PIN je zamčený na 24 hodin – odemknete ho nastavením nového PINu (Docházka → Lidé).');
      kk_out(['chyba' => 'PIN je kvůli opakovaným pokusům zamčený. Požádejte správce o nový PIN.', 'blok' => date('G:i', $t + 86400)], 423);
    }
    kk_out(['chyba' => 'Pětkrát špatný PIN. Zadávání je zablokované na 5 minut (do ' . date('G:i', $blok) . ').', 'blok' => date('G:i', $blok)], 423);
  }
  $s = $db->prepare("SELECT pocet FROM kk_limity WHERE klic = ?"); $s->execute(['dochpin:' . $uid]);
  $zbyva = max(0, 5 - (int) $s->fetchColumn());
  kk_out(['chyba' => 'Špatný PIN.', 'zbyva' => $zbyva], 401);
}
function kk_doch_novy_pin() {
  do {
    $p = str_pad((string) random_int(0, 9999), 4, '0', STR_PAD_LEFT);
    $spatny = preg_match('/^(\d)\1{3}$/', $p) || strpos('0123456789', $p) !== false || strpos('9876543210', $p) !== false || preg_match('/^(19|20)\d\d$/', $p);
  } while ($spatny);
  return $p;
}

/* má tenhle PIN už někdo jiný? Nejdřív přes šifrovanou kopii (rychlé), starší PINy bez kopie přes otisk */
function kk_doch_pin_obsazeny($pin, $krome) {
  $s = kk_doch_db()->prepare("SELECT pin_hash, pin_sifra FROM kk_users WHERE pin_hash IS NOT NULL AND pin_hash <> '' AND id <> ? AND id NOT LIKE 'dhdemo%'");   /* zkušební data se nepočítají */
  $s->execute([(string) $krome]);
  foreach ($s->fetchAll() as $x) {
    $p = $x['pin_sifra'] ? kk_doch_pin_desifruj($x['pin_sifra']) : null;
    if ($p !== null && $p !== false && $p !== '') { if (hash_equals((string) $p, $pin)) return true; }
    elseif (password_verify($pin, $x['pin_hash'])) return true;
  }
  return false;
}

/* ---------------- souhrny ---------------- */
function kk_doch_mesic_rozsah($m) {
  if (!preg_match('/^\d{4}-\d{2}$/', (string) $m)) $m = date('Y-m');
  $od = $m . '-01 00:00:00';
  return [$m, $od, date('Y-m-d H:i:s', strtotime('+1 month', strtotime($od)))];
}
function kk_doch_radky($od, $do, $uid = null) {
  $q = "SELECT * FROM kk_dochazka WHERE stav <> 'smazano' AND prichod >= ? AND prichod < ?" . ($uid ? " AND user_id = ?" : "") . " ORDER BY prichod";
  $s = kk_doch_db()->prepare($q); $s->execute($uid ? [$od, $do, $uid] : [$od, $do]);
  return $s->fetchAll();
}
function kk_doch_ven($r, $nast, $doTed = false) {
  return ['id' => (int) $r['id'], 'uid' => $r['user_id'], 'prichod' => $r['prichod'], 'odchod' => $r['odchod'], 'pauza' => (int) $r['pauza_min'],
          'stav' => $r['stav'], 'zdroj' => $r['zdroj'], 'poznamka' => (string) $r['poznamka'], 'min' => kk_doch_minuty($r, $nast, $doTed),
          'pocita' => kk_doch_pocita($r), 'rucne' => !empty($r['ke_schvaleni'])];
}
function kk_doch_dpp($rok, $nast, $mesic = null) {
  /* minuty DPP za kalendářní rok, s $mesic (1–12) jen za ten měsíc */
  $od = $mesic ? sprintf('%04d-%02d-01 00:00:00', $rok, $mesic) : "$rok-01-01 00:00:00";
  $do = $mesic ? date('Y-m-01 00:00:00', strtotime("+1 month", strtotime($od))) : ($rok + 1) . "-01-01 00:00:00";
  $s = kk_doch_db()->prepare("SELECT d.* FROM kk_dochazka d JOIN kk_users u ON u.id = d.user_id WHERE u.uvazek = 'DPP' AND d.prichod >= ? AND d.prichod < ?");
  $s->execute([$od, $do]);
  $o = [];
  foreach ($s->fetchAll() as $r) if (kk_doch_pocita($r)) $o[$r['user_id']] = ($o[$r['user_id']] ?? 0) + kk_doch_minuty($r, $nast);
  return $o;
}

/* příchod / pauza / odchod – společné pro píchačku (zdroj recepce) a vlastní profil (zdroj profil) */
function kk_doch_pichni($uid, $V, $zdroj) {
  $db = kk_doch_db(); $nast = kk_doch_nast();
  $akce = (string) ($V['akce'] ?? '');
  $ted = kk_doch_ted();
  $otev = kk_doch_otevrena($uid);
  $zap = $otev ? null : kk_doch_zapomenuta($uid);

  /* zapomenutý odchod: nejdřív se zeptat, pak doplnit čas a píchnout příchod */
  if ($zap && $akce !== 'zapomenuto') {
    $d = strtotime($zap['prichod']);
    $pk = kk_doch_plan_k($uid, $zap['prichod']);
    kk_out(['potreba' => 'zapomenuto', 'smena' => ['id' => (int) $zap['id'], 'den' => date('Y-m-d', $d), 'prichod' => kk_doch_hm($zap['prichod']), 'navrh' => $pk ? kk_doch_hm($pk['do']) : null,
            'vcera' => date('Y-m-d', $d) === date('Y-m-d', strtotime('-1 day'))]]);
  }
  if ($akce === 'zapomenuto') {
    if (!$zap) kk_chyba('Není co doplnit.');
    $hm = (string) ($V['cas'] ?? '');
    if (!preg_match('/^(\d{1,2}):(\d{2})$/', $hm, $m) || (int) $m[1] > 23 || (int) $m[2] > 59) kk_chyba('Zadejte čas odchodu.');
    $odch = substr($zap['prichod'], 0, 10) . ' ' . str_pad($m[1], 2, '0', STR_PAD_LEFT) . ':' . $m[2] . ':00';
    if (strtotime($odch) <= strtotime($zap['prichod'])) $odch = date('Y-m-d H:i:s', strtotime('+1 day', strtotime($odch)));
    if (strtotime($odch) > time()) kk_chyba('Odchod nemůže být v budoucnosti.');
    kk_doch_zmen($zap['id'], ['odchod' => $odch, 'poznamka' => trim(($zap['poznamka'] ? $zap['poznamka'] . "\n" : '') . ($zdroj === 'profil' ? 'Odchod doplnil(a) ve svém profilu ' : 'Odchod doplnil(a) na recepci ') . date('j. n. G:i'))], $uid);
    $akce = 'prichod'; $otev = null;
    $doplneno = kk_doch_hm($odch);
  }

  if (!$otev) {
    if ($akce && $akce !== 'prichod') kk_chyba('Nejste v práci – píchněte příchod.');
    $db->prepare("INSERT INTO kk_dochazka (user_id, prichod, stav, zdroj, created_at, updated_at) VALUES (?, ?, 'ok', ?, ?, ?)")->execute([$uid, $ted, $zdroj, $ted, $ted]);
    $id = (int) $db->lastInsertId();
    kk_doch_hist($id, $uid, null, kk_doch_snimek(kk_doch_radek($id)));
    kk_out(['akce' => 'prichod', 'cas' => kk_doch_hm($ted), 'doplneno' => $doplneno ?? null]);
  }
  if ($otev['_pauza_od']) {
    if ($akce && $akce !== 'konecPauzy' && $akce !== 'odchod') kk_chyba('Jste na pauze.');
    $db->prepare("UPDATE kk_dochazka_pauzy SET konec = ? WHERE dochazka_id = ? AND konec IS NULL")->execute([$ted, $otev['id']]);
    kk_doch_zmen($otev['id'], ['pauza_min' => kk_doch_prepocti_pauzy($otev['id'])], $uid);
    $pm = max(0, (int) floor((time() - strtotime($otev['_pauza_od'])) / 60));
    if ($akce !== 'odchod') kk_out(['akce' => 'konecPauzy', 'cas' => kk_doch_hm($ted), 'pauza' => $pm]);
    $otev = kk_doch_otevrena($uid);
  }
  if (!$akce) {
    if ($nast['pauzy']) kk_out(['potreba' => 'volba', 'od' => kk_doch_hm($otev['prichod'])]);
    /* dvojí ťuknutí: odchod hned po příchodu (do 2 minut) nejdřív potvrdit – jinak by vznikla směna 0 minut */
    if (time() - strtotime($otev['prichod']) < 120) kk_out(['potreba' => 'brzy', 'od' => kk_doch_hm($otev['prichod'])]);
    $akce = 'odchod';
  }
  if ($akce === 'pauza') {
    if (!$nast['pauzy']) kk_chyba('Pauzy jsou vypnuté.');
    $db->prepare("INSERT INTO kk_dochazka_pauzy (dochazka_id, zacatek) VALUES (?, ?)")->execute([$otev['id'], $ted]);
    kk_doch_hist($otev['id'], $uid, null, ['pauza' => 'začátek ' . kk_doch_hm($ted)]);
    kk_out(['akce' => 'pauza', 'cas' => kk_doch_hm($ted)]);
  }
  if ($akce !== 'odchod') kk_chyba('Neznámá akce.');
  kk_doch_zmen($otev['id'], ['odchod' => $ted], $uid);
  $r = kk_doch_radek($otev['id']);
  kk_out(['akce' => 'odchod', 'cas' => kk_doch_hm($ted), 'min' => kk_doch_minuty($r, $nast), 'pauza' => (int) $r['pauza_min']]);
}

/* ---------------- zkušební data (Nastavení → Zkušební data; jdou celá smazat) ----------------
   24 lidí s id 'dhdemo1'–'dhdemo24' (nedá se pod nimi přihlásit),
   z různých středisek (recepce, bar, bistro, půjčovna lodí, úklid, údržba) s různými úvazky a sazbami.
   Jejich směny za posledních 5 týdnů (s drobnými odchylkami, pár zpožděními a absencemi), rozpis
   na tento a další 3 týdny, dnešní provoz (v práci / ještě přijde / nepřišel), záznamy ke kontrole,
   žádosti o úpravu ke schválení, volno, nabídnuté výměny směn a DPP blízko limitu i přes limit.
   Smazání odstraní jen věci těchto lidí (vše s id 'dhdemo…'), skutečných lidí se nic netýká.
   Všichni zkušební lidé mají PIN 1111 (Patrikovo přání).
   Položky: id, jméno, úvazek, sazba, PIN, smí píchat z profilu, středisko, vzor dnů, směny (střídají se po dnech),
   případně druhá profese, kterou člověk dělá každou třetí směnu (profese patří ke směně, lidé je střídají). */
const KK_DOCH_DEMO = [
  ['dhdemo1',  'Jana Nováková',       'DPP', 180, '1111', 1, 'recepce',        '2z3',    [['14:00', '22:00'], ['07:00', '15:00'], ['07:00', '15:00'], ['07:00', '15:00']], 'bar'],
  ['dhdemo2',  'Petr Dvořák',         'DPČ', 190, '1111', 0, 'bar',            '2z3',    [['14:00', '22:00']]],
  ['dhdemo3',  'Lucie Malá',          'DPP', 175, '1111', 0, 'recepce',        '2z3',    [['14:00', '22:00'], ['08:00', '16:00'], ['08:00', '16:00'], ['08:00', '16:00']]],
  ['dhdemo4',  'Tomáš Král',          'HPP', 210, '1111', 0, 'půjčovna lodí',  'po-pa',  [['09:00', '17:00']]],
  ['dhdemo5',  'Karolína Svobodová',  'DPP', 170, '1111', 1, 'recepce',        '2z3',    [['07:00', '15:00'], ['14:00', '22:00']], 'bar'],
  ['dhdemo6',  'Martin Procházka',    'HPP', 220, '1111', 0, 'údržba',         'po-pa',  [['07:00', '15:30']]],
  ['dhdemo7',  'Eva Černá',           'DPČ', 185, '1111', 0, 'úklid',          'po-so',  [['08:00', '14:00']]],
  ['dhdemo8',  'Jakub Veselý',        'DPP', 175, '1111', 0, 'půjčovna lodí',  'vikend', [['09:00', '18:00']]],
  ['dhdemo9',  'Tereza Horáková',     'DPP', 180, '1111', 1, 'bar',            '2z3',    [['15:00', '23:00'], ['16:00', '23:00']], 'recepce'],
  ['dhdemo10', 'Ondřej Němec',        'DPČ', 195, '1111', 0, 'gril',           'obden',  [['14:00', '22:00']]],
  ['dhdemo11', 'Kateřina Marková',    'HPP', 215, '1111', 0, 'recepce',        'po-pa',  [['07:00', '15:00']]],
  ['dhdemo12', 'Lukáš Pokorný',       'DPP', 170, '1111', 0, 'půjčovna lodí',  '2z3',    [['09:00', '17:00'], ['10:00', '18:00']], 'bar'],
  ['dhdemo13', 'Barbora Pospíšilová', 'DPP', 165, '1111', 0, 'úklid',          'obden',  [['08:00', '13:00']]],
  ['dhdemo14', 'David Hájek',         'DPP', 175, '1111', 0, 'bistro',         '2z3',    [['10:00', '18:00'], ['11:00', '19:00']], 'gril'],
  ['dhdemo15', 'Veronika Jelínková',  'DPČ', 180, '1111', 1, 'bistro',         'po-so',  [['11:00', '19:00'], ['12:00', '20:00']], 'gril'],
  ['dhdemo16', 'Filip Růžička',       'DPP', 160, '1111', 0, 'údržba',         'obden',  [['08:00', '12:00']]],
  ['dhdemo17', 'Michaela Benešová',   'DPP', 175, '1111', 0, 'recepce',        '2z3',    [['14:00', '22:00']], 'bar'],
  ['dhdemo18', 'Jan Fiala',           'HPP', 230, '1111', 0, 'vedoucí směny',  'po-pa',  [['08:00', '16:30']]],
  ['dhdemo19', 'Adéla Sedláčková',    'DPP', 165, '1111', 0, 'bar',            'vikend', [['16:00', '23:00']]],
  ['dhdemo20', 'Vojtěch Doležal',     'DPP', 170, '1111', 0, 'půjčovna lodí',  'obden',  [['09:00', '17:00']], 'údržba'],
  ['dhdemo21', 'Kristýna Zemanová',   'DPČ', 180, '1111', 1, 'úklid',          '2z3',    [['07:00', '13:00'], ['09:00', '15:00']], 'recepce'],
  ['dhdemo22', 'Matěj Kolář',         'DPP', 170, '1111', 0, 'gril',           'vikend', [['10:00', '20:00']]],
  ['dhdemo23', 'Anna Navrátilová',    'DPP', 165, '1111', 0, 'recepce',        'obden',  [['15:00', '22:00'], ['07:00', '14:00']], 'úklid'],
  ['dhdemo24', 'Roman Čermák',        'HPP', 210, '1111', 0, 'údržba',         'po-pa',  [['06:30', '15:00']]],
];
function kk_doch_demo_je() { return (int) kk_doch_db()->query("SELECT COUNT(*) FROM kk_users WHERE id LIKE 'dhdemo%'")->fetchColumn() > 0; }
function kk_doch_demo_smaz() {
  $db = kk_doch_db();
  $ids = $db->query("SELECT id FROM kk_dochazka WHERE user_id LIKE 'dhdemo%'")->fetchAll(PDO::FETCH_COLUMN);
  foreach (array_chunk($ids, 500) as $ch) {
    $q = implode(',', array_map('intval', $ch));
    $db->exec("DELETE FROM kk_dochazka_historie WHERE dochazka_id IN ($q)");
    $db->exec("DELETE FROM kk_dochazka_pauzy WHERE dochazka_id IN ($q)");
  }
  $db->exec("DELETE FROM kk_dochazka WHERE user_id LIKE 'dhdemo%'");
  $db->exec("DELETE FROM kk_dochazka_historie WHERE user_id LIKE 'dhdemo%' AND dochazka_id NOT IN (SELECT id FROM kk_dochazka)");   /* zbytky po starší ukázce */
  $db->exec("DELETE FROM kk_dochazka_plan WHERE user_id LIKE 'dhdemo%'");
  $db->exec("DELETE FROM kk_dochazka_zadosti WHERE user_id LIKE 'dhdemo%'");
  $db->exec("DELETE FROM kk_dochazka_sdileni WHERE user_id LIKE 'dhdemo%'");
  $db->exec("DELETE FROM kk_dochazka_volno WHERE user_id LIKE 'dhdemo%'");
  $db->exec("DELETE FROM kk_dochazka_vymeny WHERE user_id LIKE 'dhdemo%' OR komu LIKE 'dhdemo%'");
  $db->exec("DELETE FROM kk_dochazka_oznameni WHERE user_id LIKE 'dhdemo%'");
  $db->exec("DELETE FROM kk_limity WHERE klic LIKE 'dochpin:dhdemo%' OR klic LIKE 'dochprofil:dhdemo%'");
  $db->prepare("DELETE FROM kk_users WHERE id LIKE 'dhdemo%'")->execute();
  kk_rev();
  return count($ids);
}
function kk_doch_demo_vloz($ja) {
  $db = kk_doch_db();
  if (kk_doch_demo_je()) kk_doch_demo_smaz();   /* nahrát znovu = čistá data k dnešku */
  mt_srand(20261130);
  $db->beginTransaction();
  try { $n = kk_doch_demo_vloz_data($ja); $db->commit(); }
  catch (Throwable $e) { if ($db->inTransaction()) $db->rollBack(); throw $e; }
  return $n;
}
function kk_doch_demo_vloz_data($ja) {
  $db = kk_doch_db();
  $rev = kk_rev(); $tedTs = time(); $dnes = date('Y-m-d');
  $insU = $db->prepare("INSERT INTO kk_users (id, login, email, jmeno, role, heslo, data, rev, updated_at, pin_hash, pin_sifra, uvazek, sazba, eviduje_dochazku, pichani_profil) VALUES (?, ?, '', ?, 'obsluha', ?, ?, ?, NOW(), ?, ?, ?, ?, 1, ?)");
  $nahodne = password_hash(bin2hex(random_bytes(24)), PASSWORD_DEFAULT);   /* nikdo nezná heslo → nedá se přihlásit */
  foreach (KK_DOCH_DEMO as $i => $u) {
    $data = ['aktivni' => true, 'vzhled' => 'aplikace', 'prava' => new stdClass(), 'demoDochazka' => true, 'vytvoren' => kk_ms()];
    $insU->execute([$u[0], 'demo.dochazka' . ($i + 1), $u[1], $nahodne, json_encode($data), $rev,
                    password_hash($u[4], PASSWORD_DEFAULT), kk_doch_pin_zasifruj($u[4]), $u[2], $u[3], $u[5]]);
  }
  $pon = strtotime('monday this week', $tedTs);
  $od = strtotime('-35 days', $pon); $do = strtotime('+28 days', $pon);   /* 5 týdnů zpět, rozpis na tento a další 3 týdny */
  $insP = $db->prepare("INSERT INTO kk_dochazka_plan (user_id, den, od, do_, poznamka, profese, vytvoril, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
  $PRF = ['recepce' => 'recepce', 'bar' => 'bar', 'bistro' => 'bistro', 'gril' => 'gril', 'půjčovna lodí' => 'lode', 'úklid' => 'uklid', 'údržba' => 'udrzba', 'vedoucí směny' => 'vedouci'];
  $Mp = kk_doch_profese_mapa();
  $insD = $db->prepare("INSERT INTO kk_dochazka (user_id, prichod, odchod, stav, zdroj, poznamka, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
  $ted = kk_doch_ted(); $n = 0;
  $sn = function ($pri, $odc, $stav = 'ok', $zdroj = 'recepce', $pozn = null) { return ['prichod' => $pri, 'odchod' => $odc, 'pauza_min' => 0, 'stav' => $stav, 'zdroj' => $zdroj, 'poznamka' => $pozn, 'pauzy' => []]; };
  $zapis = function ($uid, $pri, $odc, $stav, $zdroj, $pozn) use ($insD, $db, $sn, &$n) {
    $insD->execute([$uid, $pri, $odc, $stav, $zdroj, $pozn, $pri, $odc ?: $pri]);
    $id = (int) $db->lastInsertId(); $n++;
    kk_doch_hist($id, $uid, null, $sn($pri, null, 'ok', $zdroj));
    if ($odc && $stav !== 'ke_kontrole') kk_doch_hist($id, $uid, $sn($pri, null, 'ok', $zdroj), $sn($pri, $odc, 'ok', $zdroj));
    return $id;
  };
  $jit = function ($ts, $max) { return $ts + 60 * mt_rand(-$max, $max); };
  $dt = function ($ts) { return date('Y-m-d H:i:00', $ts); };
  $smazDen = function ($uid, $den) use ($db) {   /* smaže záznamy člověka v daný den i s jejich historií */
    $w = "user_id = ? AND prichod >= ? AND prichod < ?"; $h = [$uid, "$den 00:00:00", date('Y-m-d', strtotime('+1 day', strtotime($den))) . ' 00:00:00'];
    $db->prepare("DELETE FROM kk_dochazka_historie WHERE dochazka_id IN (SELECT id FROM kk_dochazka WHERE $w)")->execute($h);
    $db->prepare("DELETE FROM kk_dochazka WHERE $w")->execute($h);
  };
  /* kdo dnes nepřijde, i když má směnu (Tomáš a Jakub), a kdo dnes přišel pozdě */
  $dnesNeprisel = ['dhdemo4', 'dhdemo8', 'dhdemo19']; $dnesPozde = ['dhdemo12' => 18, 'dhdemo21' => 9];
  /* ranní směna od 6:00, která dnes už skončila (úklid a údržba) – ať jsou dnes vidět i odpracované hodiny a sloupec Odešli */
  $hod = (int) date('G', $tedTs); $dnesRano = $hod >= 9 ? ['dhdemo7' => '06:00', 'dhdemo13' => '06:30', 'dhdemo16' => '06:00'] : [];
  $ranoDo = sprintf('%02d:00', min(14, $hod - 1));

  foreach (KK_DOCH_DEMO as $k => $u) {
    for ($t = $od, $i = 0; $t < $do; $t = strtotime('+1 day', $t), $i++) {
      $wd = (int) date('N', $t);
      switch ($u[7]) {
        case 'po-pa':  $ma = $wd <= 5; break;
        case 'po-so':  $ma = $wd <= 6 && ($i + $k) % 5 !== 0; break;
        case 'vikend': $ma = $wd >= 5; break;
        case 'obden':  $ma = ($i + $k) % 2 === 0; break;
        default:       $ma = ($i + $k) % 3 !== 0;            /* 2 ze 3 dnů */
      }
      $den = date('Y-m-d', $t);
      $rano = $den === $dnes && isset($dnesRano[$u[0]]);
      if (!$ma && !$rano) continue;
      $sab = $rano ? [$dnesRano[$u[0]], $ranoDo] : $u[8][$i % count($u[8])];
      $st = isset($u[9]) && $i % 3 === 2 ? $u[9] : $u[6];
      $pr = $PRF[$st] ?? null; if ($pr && !isset($Mp[$pr])) $pr = null;
      $insP->execute([$u[0], $den, $sab[0] . ':00', $sab[1] . ':00', $pr ? null : $st, $pr, $ja['id'], $ted, $ted]);
      $a = strtotime("$den {$sab[0]}"); $b = strtotime("$den {$sab[1]}");
      if ($den > $dnes) continue;
      if ($den === $dnes) {                                   /* dnes: kdo už měl začít, je v práci; pár lidí nepřišlo nebo přišlo pozdě */
        if (in_array($u[0], $dnesNeprisel, true)) continue;
        $p = isset($dnesPozde[$u[0]]) ? $a + 60 * $dnesPozde[$u[0]] : $jit($a, 5);
        if ($a < $tedTs && $b > $tedTs) { if ($p < $tedTs) $zapis($u[0], $dt($p), null, 'ok', $u[5] ? 'profil' : 'recepce', null); }
        elseif ($b <= $tedTs) $zapis($u[0], $dt($p), $dt(min($tedTs - 300, $jit($b, 9))), 'ok', 'recepce', null);
        continue;
      }
      if ($k === 2 && $i === 9) continue;                     /* Lucie: jedna absence proti plánu */
      if ($k >= 4 && ($i * 5 + $k) % 31 === 0) continue;      /* občas někdo nedorazí */
      $p = ($k >= 4 && ($i * 7 + $k * 3) % 13 === 0) ? $a + 60 * mt_rand(12, 35) : $jit($a, 7);   /* občas zpoždění */
      $zapis($u[0], $dt($p), $dt($jit($b, 12)), 'ok', $u[5] && $i % 2 ? 'profil' : 'recepce', null);
    }
  }
  /* poslední dokončená směna člověka před daným dnem */
  $posledni = function ($uid, $pred) use ($db) {
    $s = $db->prepare("SELECT * FROM kk_dochazka WHERE user_id = ? AND odchod IS NOT NULL AND stav = 'ok' AND prichod < ? ORDER BY prichod DESC LIMIT 1");
    $s->execute([$uid, "$pred 00:00:00"]); return $s->fetch();
  };
  $vcera = date('Y-m-d', strtotime('-1 day', $tedTs));

  /* ke kontrole: Petr zapomněl odejít (předevčírem), Jana doplnila odchod na recepci, Jan Fiala nepíchl odchod */
  $d2 = date('Y-m-d', strtotime('-2 days', $tedTs)); $d4 = date('Y-m-d', strtotime('-4 days', $tedTs));
  $smazDen('dhdemo2', $d2); $zapis('dhdemo2', "$d2 14:03:00", null, 'ke_kontrole', 'recepce', null);
  $smazDen('dhdemo1', $d4); $zapis('dhdemo1', "$d4 07:04:00", "$d4 15:30:00", 'ke_kontrole', 'recepce', 'Odchod doplnil(a) na recepci ' . date('j. n.', strtotime('-3 days', $tedTs)) . ' 7:02');
  if ($r = $posledni('dhdemo18', $vcera)) {
    $smazDen('dhdemo18', substr($r['prichod'], 0, 10)); $zapis('dhdemo18', $r['prichod'], null, 'ke_kontrole', 'recepce', null);
  }
  /* schválená oprava s historií */
  $d6 = date('Y-m-d', strtotime('-6 days', $tedTs));
  $smazDen('dhdemo4', $d6);
  $id = $zapis('dhdemo4', "$d6 09:12:00", "$d6 17:01:00", 'schvaleno', 'admin', 'Přišel dřív, zapomněl píchnout – opraveno');
  kk_doch_hist($id, $ja['id'], $sn("$d6 09:42:00", "$d6 17:01:00"), $sn("$d6 09:12:00", "$d6 17:01:00", 'schvaleno', 'admin', 'Přišel dřív, zapomněl píchnout – opraveno'));

  /* žádosti o úpravu z píchačky (čekají na schválení) */
  $insZ = $db->prepare("INSERT INTO kk_dochazka_zadosti (user_id, dochazka_id, puv_prichod, puv_odchod, prichod, odchod, duvod, zdroj, stav, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ceka', ?)");
  $uprava = function ($uid, $dPri, $dOdc, $duvod, $zdroj = 'recepce') use ($posledni, $vcera, $insZ, $db, $ted) {
    $r = $posledni($uid, $vcera); if (!$r) return;
    $np = date('Y-m-d H:i:00', strtotime($r['prichod']) + 60 * $dPri); $no = date('Y-m-d H:i:00', strtotime($r['odchod']) + 60 * $dOdc);
    $insZ->execute([$uid, $r['id'], $r['prichod'], $r['odchod'], $np, $no, $duvod, $zdroj, $ted]);
    kk_doch_hist($r['id'], $uid, null, ['zadost' => 'Žádost č. ' . $db->lastInsertId() . ' o úpravu (' . ($zdroj === 'profil' ? 'z profilu' : 'na píchačce') . '): ' . kk_doch_zadost_popis($r['prichod'], $r['odchod'], $np, $no) . ' · čeká na schválení']);
  };
  $nova = function ($uid, $den, $a, $b, $duvod) use ($smazDen, $insZ, $ted) {
    $smazDen($uid, $den); $insZ->execute([$uid, null, null, null, "$den $a:00", "$den $b:00", $duvod, 'recepce', $ted]);
  };
  $uprava('dhdemo3', -40, 0, 'Přišla jsem dřív, pomáhala jsem s příjezdem skupiny a zapomněla píchnout.');
  $uprava('dhdemo9', 0, 45, 'Zůstala jsem déle, na baru byla oslava a pomáhala jsem s úklidem.', 'profil');
  $uprava('dhdemo21', -30, 0, 'Přišla jsem dřív kvůli úklidu chatek po odjezdu skupiny, píchla jsem až potom.', 'profil');
  $uprava('dhdemo14', 0, -60, 'Odešel jsem o hodinu dřív (domluveno s vedoucím), odchod jsem píchl až večer.');
  $d8 = date('Y-m-d', strtotime('-8 days', $tedTs)); if ((int) date('N', strtotime($d8)) > 5) $d8 = date('Y-m-d', strtotime('-10 days', $tedTs));
  $nova('dhdemo4', $d8, '09:00', '17:00', 'Zapomněl jsem píchnout příchod i odchod.');
  $d5 = date('Y-m-d', strtotime('-5 days', $tedTs));
  $nova('dhdemo15', $d5, '11:00', '19:00', 'Píchačka na recepci nešla (výpadek internetu), směnu jsem odpracovala celou.');

  /* DPP: starší směny letos, ať se projeví limity (limit 300 h, varování od 270 h):
     Lucie a Karolína blízko limitu, Jakub přes limit */
  $dpp = function ($uid, $cilH, $a, $b, $kolik) use ($db, $tedTs, $dt, $jit, $zapis) {
    $rok = date('Y') . '-01-01';
    $s = $db->prepare("SELECT COALESCE(SUM(TIMESTAMPDIFF(MINUTE, prichod, odchod)), 0) FROM kk_dochazka WHERE user_id = ? AND odchod IS NOT NULL AND prichod >= ?");
    $s->execute([$uid, "$rok 00:00:00"]); $min = (int) $s->fetchColumn();
    for ($t = strtotime('-40 days', $tedTs), $j = 0; $min < $cilH * 60 && $j < 120 && date('Y-m-d', $t) >= $rok; $j++, $t = strtotime("-$kolik days", $t)) {
      $den = date('Y-m-d', $t); $p = $jit(strtotime("$den $a"), 5); $o = $jit(strtotime("$den $b"), 8);
      $zapis($uid, $dt($p), $dt($o), 'ok', 'recepce', null); $min += (int) (($o - $p) / 60);
    }
  };
  $dpp('dhdemo3', 279, '08:00', '16:00', 4);
  $dpp('dhdemo5', 286, '07:00', '15:00', 3);
  $dpp('dhdemo8', 312, '09:00', '18:00', 2);
  /* volno: schválená dovolená, nemoc, dovolená čekající na schválení */
  $insV = $db->prepare("INSERT INTO kk_dochazka_volno (user_id, od, do_, typ, poznamka, stav, zdroj, zadal, vyridil, created_at, vyrizeno_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  $dd = function ($k) use ($tedTs) { return date('Y-m-d', strtotime(($k >= 0 ? '+' : '') . $k . ' days', $tedTs)); };
  $kdo = $ja['jmeno'] ?? 'Správce'; $tc = date('Y-m-d H:i:s', $tedTs - 3 * 86400);
  $insV->execute(['dhdemo16', $dd(9), $dd(13), 'dovolena', 'Rodinná oslava', 'schvaleno', 'profil', 'Filip Růžička', $kdo, $tc, $tc]);
  $insV->execute(['dhdemo10', $dd(0), $dd(1), 'nemoc', null, 'schvaleno', 'recepce', 'Ondřej Němec', null, date('Y-m-d H:i:s', $tedTs - 7200), null]);
  $insV->execute(['dhdemo13', $dd(16), $dd(20), 'dovolena', 'Svatba sestry', 'ceka', 'profil', 'Barbora Pospíšilová', null, $tc, null]);
  /* výměny směn: jedna nabídnutá, jedna převzatá a čeká na schválení */
  $pl = function ($uid, $min) use ($db) { $s = $db->prepare("SELECT * FROM kk_dochazka_plan WHERE user_id = ? AND den >= ? ORDER BY den LIMIT 1"); $s->execute([$uid, $min]); return $s->fetch(); };
  $insX = $db->prepare("INSERT INTO kk_dochazka_vymeny (plan_id, user_id, komu, den, od, do_, poznamka, stav, zdroj, created_at, prevzato_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  if ($p = $pl('dhdemo12', $dd(3))) $insX->execute([(int) $p['id'], 'dhdemo12', null, $p['den'], $p['od'], $p['do_'], 'Mám zkoušku ve škole', 'nabidka', 'profil', $tc, null]);
  if ($p = $pl('dhdemo14', $dd(5))) $insX->execute([(int) $p['id'], 'dhdemo14', 'dhdemo22', $p['den'], $p['od'], $p['do_'], null, 'prevzato', 'recepce', $tc, date('Y-m-d H:i:s', $tedTs - 86400)]);
  return $n;
}
/* ---------------- hlídání rozpisu: překryv směn, krátký odpočinek, limit DPP s naplánovanými směnami ----------------
   (málo lidí na profesi v den s velkým provozem počítá prohlížeč – zná rezervace) */
function kk_doch_konflikty($od, $do, $nast) {
  $K = []; $jm = kk_doch_jmena();
  $fd = function ($s) { $d = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so']; $t = strtotime($s); return $d[(int) date('w', $t)] . ' ' . date('j. n.', $t); };
  $P = kk_doch_plan(date('Y-m-d', strtotime('-1 day', strtotime($od))), date('Y-m-d', strtotime('+1 day', strtotime($do))));
  $U = []; foreach ($P as $p) { $p['_a'] = strtotime($p['den'] . ' ' . $p['od']); $p['_b'] = $p['_a'] + $p['min'] * 60; $U[$p['uid']][] = $p; }
  $odp = (int) ($nast['odpocinek'] ?? 11);
  foreach ($U as $uid => $L) {
    usort($L, function ($x, $y) { return $x['_a'] - $y['_a']; });
    $jmeno = $jm[$uid] ?? $uid; $pred = null;
    foreach ($L as $y) {
      if ($pred) {
        $vr = ($y['den'] >= $od && $y['den'] < $do) || ($pred['den'] >= $od && $pred['den'] < $do);
        $mez = ($y['_a'] - $pred['_b']) / 60;
        $txt = $fd($pred['den']) . ' ' . $pred['od'] . '–' . $pred['do'] . ' a ' . ($pred['den'] === $y['den'] ? '' : $fd($y['den']) . ' ') . $y['od'] . '–' . $y['do'];
        if ($vr && $mez < 0 && !empty($nast['hlidatPrekryv'])) $K[] = ['typ' => 'prekryv', 'uid' => $uid, 'den' => $y['den'], 'ids' => [$pred['id'], $y['id']], 'text' => $jmeno . ': směny se překrývají (' . $txt . ')'];
        elseif ($vr && $odp > 0 && $mez < $odp * 60) $K[] = ['typ' => 'odpocinek', 'uid' => $uid, 'den' => $y['den'], 'ids' => [$pred['id'], $y['id']],
          'text' => $jmeno . ': mezi směnami jen ' . str_replace('.', ',', (string) round($mez / 60, 1)) . ' h odpočinku, méně než ' . $odp . ' h (' . $txt . ')'];
      }
      if (!$pred || $y['_b'] > $pred['_b']) $pred = $y;
    }
  }
  /* směna v den volna (dovolená, nemoc, nemůžu – i čekající na schválení) */
  $VO = []; foreach (kk_doch_volno($od, date('Y-m-d', strtotime('-1 day', strtotime($do)))) as $v) $VO[$v['uid']][] = $v;
  foreach ($P as $p) {
    if ($p['den'] < $od || $p['den'] >= $do || empty($VO[$p['uid']])) continue;
    foreach ($VO[$p['uid']] as $v) if ($p['den'] >= $v['od'] && $p['den'] <= $v['do']) {
      $K[] = ['typ' => 'volno', 'uid' => $p['uid'], 'den' => $p['den'], 'ids' => [$p['id']], 'volno' => $v['id'],
              'text' => ($jm[$p['uid']] ?? $p['uid']) . ': ' . $fd($p['den']) . ' má ' . mb_strtolower($v['typNazev']) . ($v['stav'] === 'ceka' ? ' (čeká na schválení)' : '') . ', ale i směnu ' . $p['od'] . '–' . $p['do'] . ' – přeobsaďte ji'];
      break;
    }
  }
  /* DPP: odpracováno + naplánované směny, které ještě nezačaly, proti ročnímu (a měsíčnímu) limitu */
  if (empty($nast['hlidatDpp'])) return $K;
  $lide = kk_doch_lide(false); $ted = time();
  $roky = array_unique([(int) substr($od, 0, 4), (int) date('Y', strtotime('-1 day', strtotime($do)))]);
  foreach ($roky as $rok) {
    $dpp = kk_doch_dpp($rok, $nast); $bud = []; $budM = [];
    foreach (kk_doch_plan("$rok-01-01", ($rok + 1) . '-01-01') as $p) {
      if (($lide[$p['uid']]['uvazek'] ?? '') !== 'DPP' || strtotime($p['den'] . ' ' . $p['od']) <= $ted) continue;
      $bud[$p['uid']] = ($bud[$p['uid']] ?? 0) + $p['min']; $m = (int) substr($p['den'], 5, 2); $budM[$p['uid']][$m] = ($budM[$p['uid']][$m] ?? 0) + $p['min'];
    }
    foreach ($bud as $uid => $m) {
      $cel = ($dpp[$uid] ?? 0) + $m;
      if ($cel > $nast['dppLimit'] * 60) $K[] = ['typ' => 'dpp', 'uid' => $uid, 'den' => null, 'ids' => [],
        'text' => ($jm[$uid] ?? $uid) . ': s naplánovanými směnami ' . str_replace('.', ',', (string) round($cel / 60, 1)) . ' h na DPP za rok ' . $rok . ', limit je ' . $nast['dppLimit'] . ' h'];
    }
    if ((int) $nast['dppMesic'] > 0) {
      $MS = []; for ($x = strtotime(substr($od, 0, 7) . '-01'); $x < strtotime($do); $x = strtotime('+1 month', $x)) if ((int) date('Y', $x) === $rok) $MS[(int) date('n', $x)] = 1;
      foreach ($budM as $uid => $MM) foreach ($MM as $mes => $m) {
        if (!isset($MS[$mes])) continue;
        $cel = (kk_doch_dpp($rok, $nast, $mes)[$uid] ?? 0) + $m;
        if ($cel > $nast['dppMesic'] * 60) $K[] = ['typ' => 'dpp', 'uid' => $uid, 'den' => null, 'ids' => [],
          'text' => ($jm[$uid] ?? $uid) . ': v ' . $mes . '. měsíci ' . str_replace('.', ',', (string) round($cel / 60, 1)) . ' h na DPP, měsíční limit je ' . $nast['dppMesic'] . ' h'];
      }
    }
  }
  return $K;
}

/* ---------------- rozpis směn ---------------- */
function kk_doch_plan($od, $do, $uid = null) {
  $s = kk_doch_db()->prepare("SELECT * FROM kk_dochazka_plan WHERE den >= ? AND den < ?" . ($uid ? " AND user_id = ?" : "") . " ORDER BY den, od");
  $s->execute($uid ? [$od, $do, $uid] : [$od, $do]);
  $o = []; $M = kk_doch_profese_mapa();
  foreach ($s->fetchAll() as $r) {
    $a = strtotime($r['den'] . ' ' . $r['od']); $b = strtotime($r['den'] . ' ' . $r['do_']); if ($b <= $a) $b += 86400;
    $pr = $r['profese'] ?? null; $px = $pr && isset($M[$pr]) ? $M[$pr] : null;
    /* poznamka = popisek pro zobrazení (profese · poznámka), pozn = jen poznámka */
    $o[] = ['id' => (int) $r['id'], 'uid' => $r['user_id'], 'den' => $r['den'], 'od' => date('G:i', $a), 'do' => date('G:i', $b),
            'min' => (int) (($b - $a) / 60), 'profese' => $px ? $pr : null, 'profeseNazev' => $px ? $px['nazev'] : null, 'barva' => $px ? $px['barva'] : null,
            'pozn' => (string) $r['poznamka'], 'poznamka' => implode(' · ', array_filter([$px ? $px['nazev'] : null, (string) $r['poznamka']]))];
  }
  return $o;
}
function kk_doch_profese_pouziti() { $o = []; foreach (kk_doch_db()->query("SELECT profese, COUNT(*) n FROM kk_dochazka_plan WHERE profese IS NOT NULL GROUP BY profese")->fetchAll() as $r) $o[$r['profese']] = (int) $r['n']; return (object) $o; }
function kk_doch_hm_ok($s) { return is_string($s) && preg_match('/^([01]?\d|2[0-3]):([0-5]\d)$/', $s) ? str_pad($s, 5, '0', STR_PAD_LEFT) . ':00' : null; }

/* =====================================================================
   ŽÁDOSTI O ÚPRAVU DOCHÁZKY
   Obsluha si na píchačce po zadání PINu může opravit příchod / odchod
   nebo doplnit chybějící směnu. Nic se nemění hned – vznikne žádost
   (kk_dochazka_zadosti, stav „ceka“) a do záznamů a výkazů se promítne
   až po schválení správcem. Schválit / zamítnout smí jen role admin
   (kk_spravce – kontroluje server, ne jen prohlížeč).
   Stavy: ceka · schvaleno · zamitnuto · zruseno (stáhl(a) ji sám/sama nebo ji nahradila novější)
   Každý krok se zapisuje do historie záznamu (kk_dochazka_historie).
   ===================================================================== */
const KK_DOCH_ZADOST_DNY = 31;     /* jak daleko zpět jde žádat */
const KK_DOCH_ZADOST_MAX_H = 20;   /* nejdelší možná směna v žádosti */
const KK_DOCH_ZADOST_MAX = 10;     /* kolik žádostí může jeden člověk mít najednou rozpracovaných */

function kk_doch_zadosti_cekaji() { return (int) kk_doch_db()->query("SELECT COUNT(*) FROM kk_dochazka_zadosti WHERE stav = 'ceka'")->fetchColumn(); }
/* vše, co čeká na správce: záznamy ke kontrole + žádosti o úpravu */
function kk_doch_pocet_kontrol() { return (int) kk_doch_db()->query("SELECT COUNT(*) FROM kk_dochazka WHERE " . KK_DOCH_KE_SCHV)->fetchColumn() + kk_doch_zadosti_cekaji() + kk_doch_volno_cekaji() + kk_doch_vymeny_cekaji()
  + (int) kk_doch_db()->query("SELECT COUNT(*) FROM kk_dochazka_zar_zadosti WHERE stav = 'ceka'")->fetchColumn(); }
function kk_doch_kdy($dt) { return $dt ? date('j. n. G:i', strtotime($dt)) : '—'; }
function kk_doch_jmena() { $jm = []; foreach (kk_doch_db()->query("SELECT id, jmeno FROM kk_users")->fetchAll() as $u) $jm[$u['id']] = $u['jmeno']; return $jm; }
/* „příchod 1. 12. 8:00 → 1. 12. 7:30 · odchod …“ – jen to, co se mění */
function kk_doch_zadost_popis($p0, $o0, $p1, $o1) {
  $t = [];
  if ((string) $p0 !== (string) $p1) $t[] = ($p0 ? 'příchod ' . kk_doch_kdy($p0) . ' → ' : 'příchod ') . kk_doch_kdy($p1);
  if ((string) $o0 !== (string) $o1) $t[] = ($p0 ? 'odchod ' . kk_doch_kdy($o0) . ' → ' : 'odchod ') . kk_doch_kdy($o1);
  return implode(' · ', $t);
}
function kk_doch_min_casy($pri, $odc, $nast) { return $odc ? kk_doch_minuty(['prichod' => $pri, 'odchod' => $odc, 'pauza_min' => 0], $nast) : null; }

function kk_doch_zadost_ven($z, $jm, $nast) {
  $o = ['id' => (int) $z['id'], 'uid' => $z['user_id'], 'jmeno' => $jm[$z['user_id']] ?? $z['user_id'],
        'zaznam' => $z['dochazka_id'] ? (int) $z['dochazka_id'] : null, 'typ' => $z['puv_prichod'] ? 'oprava' : 'nova',
        'puvodni' => $z['puv_prichod'] ? ['prichod' => $z['puv_prichod'], 'odchod' => $z['puv_odchod'], 'min' => kk_doch_min_casy($z['puv_prichod'], $z['puv_odchod'], $nast)] : null,
        'navrh' => ['prichod' => $z['prichod'], 'odchod' => $z['odchod'], 'min' => kk_doch_min_casy($z['prichod'], $z['odchod'], $nast)],
        'duvod' => (string) $z['duvod'], 'zdroj' => $z['zdroj'], 'stav' => $z['stav'], 'vytvoreno' => $z['created_at'], 'vyrizeno' => $z['vyrizeno_at'],
        'vyridil' => $z['vyridil'] ? ($z['vyridil'] === $z['user_id'] ? 'sám/sama' : ($jm[$z['vyridil']] ?? $z['vyridil'])) : null, 'odpoved' => (string) $z['odpoved']];
  /* upozornění pro správce: záznam se od podání žádosti změnil (např. ho mezitím upravil) */
  if ($z['stav'] === 'ceka' && $z['dochazka_id']) {
    $r = kk_doch_radek($z['dochazka_id']);
    if (!$r || $r['stav'] === 'smazano') $o['zmeneno'] = 'Záznam byl mezitím smazán – žádost jde jen zamítnout.';
    elseif ($r['prichod'] !== $z['puv_prichod'] || (string) $r['odchod'] !== (string) $z['puv_odchod']) {
      $o['zmeneno'] = 'Záznam se od podání žádosti změnil: teď ' . kk_doch_kdy($r['prichod']) . ' – ' . ($r['odchod'] ? kk_doch_kdy($r['odchod']) : 'stále v práci') . '.';
    }
  }
  return $o;
}

/* jiná směna téhož člověka ve stejnou dobu? (otevřená směna trvá do teď, neukončená ke kontrole jen chvíli po příchodu) */
function kk_doch_prekryv($uid, $pri, $odc, $krome) {
  $a = strtotime($pri); $b = $odc ? strtotime($odc) : time();
  $s = kk_doch_db()->prepare("SELECT id, prichod, odchod, stav FROM kk_dochazka WHERE user_id = ? AND stav <> 'smazano' AND id <> ? AND prichod < ? AND prichod > ?");
  $s->execute([$uid, (int) $krome, date('Y-m-d H:i:s', max($b, $a + 60)), date('Y-m-d H:i:s', $a - 2 * 86400)]);
  foreach ($s->fetchAll() as $x) {
    $xa = strtotime($x['prichod']);
    $xb = $x['odchod'] ? strtotime($x['odchod']) : ($x['stav'] === 'ok' ? time() : $xa + 60);
    if ($xb > $a && $xa < max($b, $a + 60)) kk_chyba('V tu dobu už je zapsaná jiná směna (' . kk_doch_kdy($x['prichod']) . ' – ' . ($x['odchod'] ? date('G:i', $xb) : ($x['stav'] === 'ok' ? 'stále v práci' : 'bez odchodu')) . ').', 409);
  }
}

/* kontrola navržených časů; $r = opravovaný záznam (null = doplnění chybějící směny) → [příchod, odchod] */
function kk_doch_zadost_casy($uid, $r, $V) {
  $pri = kk_doch_dt($V['prichod'] ?? '');
  $odcV = $V['odchod'] ?? '';
  $odc = ($odcV === '' || $odcV === null) ? null : kk_doch_dt($odcV);
  if (!$pri) kk_chyba('Zadejte den a čas příchodu.');
  if ($odcV !== '' && $odcV !== null && !$odc) kk_chyba('Neplatný čas odchodu.');
  $tPri = strtotime($pri);
  if ($tPri > time()) kk_chyba('Příchod nemůže být v budoucnosti.');
  if ($tPri < strtotime('-' . KK_DOCH_ZADOST_DNY . ' days', strtotime(date('Y-m-d')))) kk_chyba('Opravit jde jen posledních ' . KK_DOCH_ZADOST_DNY . ' dní. Starší záznamy upraví správce.');
  $bezi = $r && !$r['odchod'] && $r['stav'] === 'ok';
  if ($bezi && $odc) kk_chyba('Směna ještě běží – odchod píchněte normálně na píchačce.');
  if (!$bezi && !$odc) kk_chyba('Zadejte čas odchodu.');
  if ($odc) {
    $tOdc = strtotime($odc);
    if ($tOdc <= $tPri) kk_chyba('Odchod musí být po příchodu.');
    if ($tOdc > time()) kk_chyba('Odchod nemůže být v budoucnosti.');
    if ($tOdc - $tPri > KK_DOCH_ZADOST_MAX_H * 3600) kk_chyba('Směna nemůže být delší než ' . KK_DOCH_ZADOST_MAX_H . ' hodin.');
  }
  if ($r && $r['prichod'] === $pri && (string) $r['odchod'] === (string) $odc) kk_chyba('Časy jsou stejné jako teď – není co měnit.');
  kk_doch_prekryv($uid, $pri, $odc, $r ? (int) $r['id'] : 0);
  return [$pri, $odc];
}

/* podání žádosti (píchačka po PINu, případně vlastní profil) – nic nemění v docházce */
function kk_doch_zadost_podej($uid, $V, $zdroj) {
  $db = kk_doch_db();
  $zid = (int) ($V['zaznam'] ?? 0); $r = null;
  if ($zid) {
    $r = kk_doch_radek($zid);
    if (!$r || $r['user_id'] !== $uid || $r['stav'] === 'smazano') kk_chyba('Záznam neexistuje.', 404);
  }
  list($pri, $odc) = kk_doch_zadost_casy($uid, $r, $V);
  foreach ([$pri, $r ? $r['prichod'] : null] as $x) if ($u = kk_doch_uzavreno($x)) kk_chyba('Docházka za ' . kk_doch_mesic_txt($u['mesic']) . ' je uzavřená (výplaty). Opravu domluvte s vedoucím.', 423);
  $duvod = mb_substr(trim(preg_replace('/\s+/u', ' ', (string) ($V['duvod'] ?? ''))), 0, 500);
  $ted = kk_doch_ted(); $kde = $zdroj === 'profil' ? 've svém profilu' : 'na píchačce';
  $db->beginTransaction();
  $n = $db->prepare("SELECT COUNT(*) FROM kk_dochazka_zadosti WHERE user_id = ? AND stav = 'ceka' AND (dochazka_id IS NULL OR dochazka_id <> ?)"); $n->execute([$uid, $zid]);
  if ((int) $n->fetchColumn() >= KK_DOCH_ZADOST_MAX) { $db->rollBack(); kk_chyba('Na schválení už čeká ' . KK_DOCH_ZADOST_MAX . ' vašich žádostí. Počkejte, až je správce vyřídí.'); }
  /* novější žádost ke stejnému záznamu nahradí starší */
  if ($zid) {
    $s = $db->prepare("SELECT id FROM kk_dochazka_zadosti WHERE dochazka_id = ? AND stav = 'ceka' FOR UPDATE"); $s->execute([$zid]);
    foreach ($s->fetchAll(PDO::FETCH_COLUMN) as $st)
      $db->prepare("UPDATE kk_dochazka_zadosti SET stav = 'zruseno', vyridil = ?, odpoved = 'Nahrazeno novější žádostí.', vyrizeno_at = ? WHERE id = ?")->execute([$uid, $ted, $st]);
  }
  $db->prepare("INSERT INTO kk_dochazka_zadosti (user_id, dochazka_id, puv_prichod, puv_odchod, prichod, odchod, duvod, zdroj, stav, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'ceka', ?)")
     ->execute([$uid, $zid ?: null, $r ? $r['prichod'] : null, $r ? $r['odchod'] : null, $pri, $odc, $duvod ?: null, $zdroj, $ted]);
  $id = (int) $db->lastInsertId();
  if ($zid) kk_doch_hist($zid, $uid, null, ['zadost' => 'Žádost č. ' . $id . ' o úpravu (' . $kde . '): ' . kk_doch_zadost_popis($r['prichod'], $r['odchod'], $pri, $odc) . ($duvod ? ' – „' . $duvod . '“' : '') . ' · čeká na schválení']);
  $db->commit();
  return $id;
}

/* obsluha stáhne svou čekající žádost */
function kk_doch_zadost_zrus($uid, $id) {
  $db = kk_doch_db();
  $s = $db->prepare("SELECT * FROM kk_dochazka_zadosti WHERE id = ? AND user_id = ?"); $s->execute([$id, $uid]); $z = $s->fetch();
  if (!$z) kk_chyba('Žádost neexistuje.', 404);
  if ($z['stav'] !== 'ceka') kk_chyba('Žádost už je vyřízená.', 409);
  $db->prepare("UPDATE kk_dochazka_zadosti SET stav = 'zruseno', vyridil = ?, odpoved = 'Žádost stažena.', vyrizeno_at = ? WHERE id = ? AND stav = 'ceka'")->execute([$uid, kk_doch_ted(), $id]);
  if ($z['dochazka_id']) kk_doch_hist($z['dochazka_id'], $uid, null, ['zadost' => 'Žádost č. ' . $id . ' stažena']);
}

/* správce: schválit (změna se promítne do docházky) nebo zamítnout (nic se nemění) */
function kk_doch_zadost_vyrid($id, $schvalit, $ja, $odpoved) {
  $db = kk_doch_db();
  $odpoved = mb_substr(trim(preg_replace('/\s+/u', ' ', (string) $odpoved)), 0, 500);
  $db->beginTransaction();
  $s = $db->prepare("SELECT * FROM kk_dochazka_zadosti WHERE id = ? FOR UPDATE"); $s->execute([$id]); $z = $s->fetch();
  if (!$z) { $db->rollBack(); kk_chyba('Žádost neexistuje.', 404); }
  if ($z['stav'] !== 'ceka') { $db->rollBack(); kk_chyba('Žádost už je vyřízená.', 409); }
  $jm = kk_doch_jmena(); $kdo = $jm[$z['user_id']] ?? $z['user_id'];
  /* vlastní žádost správce schvaluje jiný správce (když nějaký je); zamítnout / stáhnout ji smí sám */
  if ($schvalit && $z['user_id'] === $ja['id']) {
    $n = $db->prepare("SELECT COUNT(*) FROM kk_users WHERE role = 'admin' AND id <> ? AND (data IS NULL OR data NOT LIKE '%\"aktivni\":false%')"); $n->execute([$ja['id']]);
    if ((int) $n->fetchColumn() > 0) { $db->rollBack(); kk_chyba('Vlastní žádost musí schválit jiný správce.', 403); }
  }
  $ted = kk_doch_ted(); $zid = (int) $z['dochazka_id'];
  if ($schvalit) foreach ([$z['prichod'], $z['puv_prichod']] as $x) if ($u = kk_doch_uzavreno($x)) { $db->rollBack(); kk_chyba('Měsíc ' . kk_doch_mesic_txt($u['mesic']) . ' je uzavřený. Žádost zamítněte, nebo záznam opravte ručně s důvodem.', 423); }
  if ($schvalit) {
    if ($zid) {
      $r = kk_doch_radek($zid);
      if (!$r || $r['stav'] === 'smazano') { $db->rollBack(); kk_chyba('Záznam byl mezitím smazán – žádost můžete jen zamítnout.', 409); }
      /* žádost o opravu příchodu běžící směny nemá odchod: platí ten, který je teď v záznamu */
      $odc = $z['odchod'] ?: $r['odchod'];
      if ($odc && strtotime($odc) <= strtotime($z['prichod'])) { $db->rollBack(); kk_chyba('Odchod v záznamu je teď před navrženým příchodem – žádost zamítněte nebo záznam upravte ručně.', 409); }
      kk_doch_prekryv($z['user_id'], $z['prichod'], $odc, $zid);
      kk_doch_hist($zid, $ja['id'], null, ['zadost' => 'Schválena žádost č. ' . $id . ' (' . $kdo . ')' . ($odpoved ? ' – ' . $odpoved : '')]);
      kk_doch_zmen($zid, ['prichod' => $z['prichod'], 'odchod' => $odc, 'stav' => $odc ? 'schvaleno' : $r['stav'], 'ke_schvaleni' => 0], $ja['id']);
    } else {
      kk_doch_prekryv($z['user_id'], $z['prichod'], $z['odchod'], 0);
      $db->prepare("INSERT INTO kk_dochazka (user_id, prichod, odchod, stav, zdroj, poznamka, created_at, updated_at) VALUES (?, ?, ?, 'schvaleno', 'zadost', ?, ?, ?)")
         ->execute([$z['user_id'], $z['prichod'], $z['odchod'], trim('Doplněno žádostí č. ' . $id . ($z['duvod'] ? ': ' . $z['duvod'] : '')), $ted, $ted]);
      $zid = (int) $db->lastInsertId();
      kk_doch_hist($zid, $z['user_id'], null, ['zadost' => 'Žádost č. ' . $id . ' o doplnění směny (podáno ' . kk_doch_kdy($z['created_at']) . ', ' . ($z['zdroj'] === 'profil' ? 've svém profilu' : 'na píchačce') . '): ' . kk_doch_zadost_popis(null, null, $z['prichod'], $z['odchod']) . ($z['duvod'] ? ' – „' . $z['duvod'] . '“' : '')]);
      kk_doch_hist($zid, $ja['id'], null, kk_doch_snimek(kk_doch_radek($zid)));
      kk_doch_hist($zid, $ja['id'], null, ['zadost' => 'Schválena žádost č. ' . $id . ($odpoved ? ' – ' . $odpoved : '')]);
    }
  } elseif ($zid) {
    kk_doch_hist($zid, $ja['id'], null, ['zadost' => 'Zamítnuta žádost č. ' . $id . ' (' . $kdo . ')' . ($odpoved ? ' – ' . $odpoved : '') . ' · záznam beze změny']);
  }
  $db->prepare("UPDATE kk_dochazka_zadosti SET stav = ?, vyridil = ?, odpoved = ?, vyrizeno_at = ?, dochazka_id = ? WHERE id = ?")
     ->execute([$schvalit ? 'schvaleno' : 'zamitnuto', $ja['id'], $odpoved ?: null, $ted, $zid ?: null, $id]);
  $db->commit();
  $s = $db->prepare("SELECT * FROM kk_dochazka_zadosti WHERE id = ?"); $s->execute([$id]);
  return kk_doch_zadost_ven($s->fetch(), $jm, kk_doch_nast());
}

/* co člověk vidí na píchačce po zadání PINu: své směny za posledních 31 dní a své žádosti */
function kk_doch_moje_zadosti($uid, $nast) {
  $db = kk_doch_db(); $jm = kk_doch_jmena();
  $od = date('Y-m-d 00:00:00', strtotime('-' . KK_DOCH_ZADOST_DNY . ' days', strtotime(date('Y-m-d'))));
  $ceka = [];
  $s = $db->prepare("SELECT * FROM kk_dochazka_zadosti WHERE user_id = ? AND (stav = 'ceka' OR created_at >= ?) ORDER BY created_at DESC, id DESC LIMIT 40"); $s->execute([$uid, $od]);
  $Z = array_map(function ($z) use ($jm, $nast) { return kk_doch_zadost_ven($z, $jm, $nast); }, $s->fetchAll());
  foreach ($Z as $z) if ($z['stav'] === 'ceka' && $z['zaznam']) $ceka[$z['zaznam']] = $z['id'];
  $R = [];
  foreach (array_reverse(kk_doch_radky($od, date('Y-m-d 00:00:00', strtotime('+1 day')), $uid)) as $r) {
    $x = kk_doch_ven($r, $nast, true);
    $R[] = ['id' => $x['id'], 'prichod' => $x['prichod'], 'odchod' => $x['odchod'], 'stav' => $x['stav'], 'min' => $x['min'], 'pocita' => $x['pocita'],
            'bezi' => !$r['odchod'] && $r['stav'] === 'ok', 'zadost' => $ceka[$x['id']] ?? null];
  }
  return ['jmeno' => $jm[$uid] ?? $uid, 'zaznamy' => $R, 'zadosti' => $Z, 'dny' => KK_DOCH_ZADOST_DNY, 'dnes' => date('Y-m-d'), 'ted' => date('Y-m-d H:i'),
          'volno' => kk_doch_moje_volno($uid), 'volnoTypy' => KK_DOCH_VOLNO_TYP, 'volnoHned' => KK_DOCH_VOLNO_HNED, 'vymeny' => kk_doch_moje_vymeny($uid, $nast)];
}

/* =====================================================================
   VOLNO A NEPŘÍTOMNOST
   Dovolenou a „jiné“ schvaluje správce (stav ceka → schvaleno / zamitnuto),
   nemoc a „nemůžu“ platí hned (správce je jen vidí). Rozpis s nimi počítá:
   směna v den volna je v hlídání rozpisu (typ volno) a do minima lidí
   na profesi se takový člověk nepočítá.
   ===================================================================== */
const KK_DOCH_VOLNO_TYP = ['dovolena' => 'Dovolená', 'nemoc' => 'Nemoc', 'nemuzu' => 'Nemůžu', 'jine' => 'Jiné'];
const KK_DOCH_VOLNO_HNED = ['nemoc', 'nemuzu'];   /* platí hned bez schválení */
function kk_doch_volno_cekaji() { return (int) kk_doch_db()->query("SELECT COUNT(*) FROM kk_dochazka_volno WHERE stav = 'ceka'")->fetchColumn(); }
function kk_doch_volno_ven($r, $jm) {
  return ['id' => (int) $r['id'], 'uid' => $r['user_id'], 'jmeno' => $jm[$r['user_id']] ?? $r['user_id'], 'od' => $r['od'], 'do' => $r['do_'], 'typ' => $r['typ'],
          'typNazev' => KK_DOCH_VOLNO_TYP[$r['typ']] ?? $r['typ'], 'pozn' => (string) $r['poznamka'], 'stav' => $r['stav'], 'zdroj' => $r['zdroj'], 'vytvoreno' => $r['created_at'],
          'vyridil' => $r['vyridil'] ? ($r['vyridil'] === $r['user_id'] ? 'sám/sama' : ($jm[$r['vyridil']] ?? $r['vyridil'])) : null, 'odpoved' => (string) $r['odpoved'], 'vyrizeno' => $r['vyrizeno_at']];
}
/* volno, které zasahuje do dnů od–do (včetně) */
function kk_doch_volno($od, $do, $uid = null, $stavy = ['ceka', 'schvaleno']) {
  $q = "SELECT * FROM kk_dochazka_volno WHERE od <= ? AND do_ >= ? AND stav IN ('" . implode("','", $stavy) . "')" . ($uid ? " AND user_id = ?" : "") . " ORDER BY od, id";
  $s = kk_doch_db()->prepare($q); $s->execute($uid ? [$do, $od, $uid] : [$do, $od]);
  $jm = kk_doch_jmena();
  return array_map(function ($r) use ($jm) { return kk_doch_volno_ven($r, $jm); }, $s->fetchAll());
}
function kk_doch_d($s) { return is_string($s) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $s) && strtotime($s) ? $s : null; }
function kk_doch_dtxt($d) { return date('j. n.', strtotime($d)); }
function kk_doch_volno_txt($v) { return ($v['typNazev'] ?? (KK_DOCH_VOLNO_TYP[$v['typ']] ?? $v['typ'])) . ' ' . ($v['od'] === $v['do'] ? kk_doch_dtxt($v['od']) : kk_doch_dtxt($v['od']) . ' – ' . kk_doch_dtxt($v['do'])); }
/* přidání: $spravce = zadává správce (platí hned, smí i do minulosti) */
function kk_doch_volno_pridej($uid, $V, $zdroj, $kdo, $spravce) {
  $od = kk_doch_d($V['od'] ?? ''); $do = kk_doch_d($V['do'] ?? '') ?: $od; $typ = (string) ($V['typ'] ?? '');
  if (!$od) kk_chyba('Vyberte, od kdy.');
  if (!isset(KK_DOCH_VOLNO_TYP[$typ])) kk_chyba('Vyberte druh volna.');
  if ($do < $od) kk_chyba('Konec nemůže být před začátkem.');
  if ((strtotime($do) - strtotime($od)) / 86400 > 92) kk_chyba('Najednou nejvýš 3 měsíce.');
  if (strtotime($od) > strtotime('+400 days')) kk_chyba('Tak daleko dopředu volno zadat nejde.');
  if (!$spravce && $od < date('Y-m-d', strtotime('-7 days'))) kk_chyba('Zpětně jde zadat nejvýš týden. Starší volno zapíše vedoucí.');
  if ($typ === 'dovolena' && !$spravce && $od < date('Y-m-d')) kk_chyba('Dovolenou zadejte dopředu. Zpětně ji zapíše vedoucí.');
  if (kk_doch_volno($od, $do, $uid)) kk_chyba('V těchto dnech už volno zadané máte – nejdřív ho zrušte.', 409);
  $pozn = mb_substr(trim(preg_replace('/\s+/u', ' ', (string) ($V['pozn'] ?? ''))), 0, 300);
  $stav = $spravce || in_array($typ, KK_DOCH_VOLNO_HNED, true) ? 'schvaleno' : 'ceka';
  $ted = kk_doch_ted();
  kk_doch_db()->prepare("INSERT INTO kk_dochazka_volno (user_id, od, do_, typ, poznamka, stav, zdroj, zadal, vyridil, created_at, vyrizeno_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
    ->execute([$uid, $od, $do, $typ, $pozn ?: null, $stav, $zdroj, $kdo, $spravce ? $kdo : null, $ted, $spravce ? $ted : null]);
  $id = (int) kk_doch_db()->lastInsertId();
  $jm = kk_doch_jmena();
  if (!$spravce) kk_doch_zaznam(($jm[$uid] ?? $uid) . ' – ' . ($stav === 'ceka' ? 'žádá o ' : 'zadal(a) ') . mb_strtolower(kk_doch_volno_txt(['typ' => $typ, 'od' => $od, 'do' => $do])) . ($pozn ? ' („' . $pozn . '“)' : '') . ($zdroj === 'profil' ? ' – ve svém profilu' : ' – na píchačce'), $jm[$uid] ?? $uid);
  return $id;
}
function kk_doch_volno_zrus($id, $uid, $kdo, $spravce) {
  $s = kk_doch_db()->prepare("SELECT * FROM kk_dochazka_volno WHERE id = ?"); $s->execute([(int) $id]); $r = $s->fetch();
  if (!$r || (!$spravce && $r['user_id'] !== $uid)) kk_chyba('Volno neexistuje.', 404);
  if (!in_array($r['stav'], ['ceka', 'schvaleno'], true)) kk_chyba('Toto volno už neplatí.', 409);
  if (!$spravce && $r['stav'] === 'schvaleno' && $r['do_'] < date('Y-m-d')) kk_chyba('Proběhlé volno zrušit nejde.', 409);
  kk_doch_db()->prepare("UPDATE kk_dochazka_volno SET stav = 'zruseno', vyridil = ?, vyrizeno_at = ? WHERE id = ?")->execute([$kdo, kk_doch_ted(), (int) $id]);
  $jm = kk_doch_jmena();
  if (!$spravce) kk_doch_zaznam(($jm[$r['user_id']] ?? $r['user_id']) . ' – zrušil(a) ' . mb_strtolower(kk_doch_volno_txt($r + ['do' => $r['do_']])), $jm[$r['user_id']] ?? $r['user_id']);
  return kk_doch_volno_ven(array_merge($r, ['stav' => 'zruseno']), $jm);
}
/* moje volno (píchačka, aplikace): od týdne zpět dál, bez zrušených */
function kk_doch_moje_volno($uid) {
  $s = kk_doch_db()->prepare("SELECT * FROM kk_dochazka_volno WHERE user_id = ? AND do_ >= ? AND stav <> 'zruseno' ORDER BY od LIMIT 40"); $s->execute([$uid, date('Y-m-d', strtotime('-7 days'))]);
  $jm = kk_doch_jmena();
  return array_map(function ($r) use ($jm) { return kk_doch_volno_ven($r, $jm); }, $s->fetchAll());
}

/* ---------------- změna PINu samotným člověkem (píchačka, po zadání starého PINu) ---------------- */
function kk_doch_pin_slaby($p) { return (bool) (preg_match('/^(\d)\1{3}$/', $p) || strpos('0123456789', $p) !== false || strpos('9876543210', $p) !== false || preg_match('/^(19|20)\d\d$/', $p)); }

/* =====================================================================
   VÝMĚNA SMĚN
   Člověk nabídne svou budoucí směnu (stav nabidka), kolega ji převezme
   (stav prevzato – server ověří překryv, odpočinek a volno), správce
   jedním klikem schválí (směna v rozpisu přejde na kolegu) nebo zamítne.
   Stavy: nabidka · prevzato · schvaleno · zamitnuto · zruseno
   Změní-li správce mezitím směnu (smaže, přesune na jiného), nabídka
   se sama zruší.
   ===================================================================== */
const KK_DOCH_VYMENA_AKTIVNI = "('nabidka','prevzato')";
function kk_doch_plan_vymeny() { kk_doch_vymeny_uklid(); $o = []; $jm = kk_doch_jmena(); foreach (kk_doch_db()->query("SELECT id, plan_id, stav, komu FROM kk_dochazka_vymeny WHERE stav IN " . KK_DOCH_VYMENA_AKTIVNI)->fetchAll() as $r) $o[$r['plan_id']] = ['id' => (int) $r['id'], 'stav' => $r['stav'], 'komu' => $r['komu'] ? ($jm[$r['komu']] ?? $r['komu']) : null]; return (object) $o; }
function kk_doch_vymeny_cekaji() { return (int) kk_doch_db()->query("SELECT COUNT(*) FROM kk_dochazka_vymeny WHERE stav = 'prevzato'")->fetchColumn(); }
/* nabídky, jejichž směna zmizela, patří jinému nebo už začala → zruseno */
function kk_doch_vymeny_uklid() {
  kk_doch_db()->prepare("UPDATE kk_dochazka_vymeny v LEFT JOIN kk_dochazka_plan p ON p.id = v.plan_id
      SET v.stav = 'zruseno', v.odpoved = 'Směna se mezitím změnila nebo už začala.', v.vyrizeno_at = ?
      WHERE v.stav IN " . KK_DOCH_VYMENA_AKTIVNI . " AND (p.id IS NULL OR p.user_id <> v.user_id OR TIMESTAMP(p.den, p.od) <= ?)")
    ->execute([kk_doch_ted(), date('Y-m-d H:i:s')]);
}
function kk_doch_vymena_ven($r, $jm) {
  $a = strtotime($r['den'] . ' ' . $r['od']); $b = strtotime($r['den'] . ' ' . $r['do_']); if ($b <= $a) $b += 86400;
  $M = kk_doch_profese_mapa(); $pr = $r['profese'] ?? null;
  return ['id' => (int) $r['id'], 'plan' => (int) $r['plan_id'], 'uid' => $r['user_id'], 'jmeno' => $jm[$r['user_id']] ?? $r['user_id'],
          'komu' => $r['komu'], 'komuJmeno' => $r['komu'] ? ($jm[$r['komu']] ?? $r['komu']) : null, 'den' => $r['den'], 'od' => date('G:i', $a), 'do' => date('G:i', $b),
          'min' => (int) (($b - $a) / 60), 'profese' => $pr, 'profeseNazev' => $pr && isset($M[$pr]) ? $M[$pr]['nazev'] : null, 'barva' => $pr && isset($M[$pr]) ? $M[$pr]['barva'] : null,
          'pozn' => (string) $r['poznamka'], 'stav' => $r['stav'], 'vytvoreno' => $r['created_at'], 'prevzato' => $r['prevzato_at'],
          'vyridil' => $r['vyridil'] ? ($jm[$r['vyridil']] ?? $r['vyridil']) : null, 'odpoved' => (string) $r['odpoved'], 'vyrizeno' => $r['vyrizeno_at']];
}
function kk_doch_vymena_txt($v) { $d = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so']; $t = strtotime($v['den']); return $d[(int) date('w', $t)] . ' ' . date('j. n.', $t) . ' ' . $v['od'] . '–' . $v['do'] . (!empty($v['profeseNazev']) ? ' (' . $v['profeseNazev'] . ')' : ''); }
function kk_doch_vymena_nacti($id) {
  $s = kk_doch_db()->prepare("SELECT v.*, p.profese FROM kk_dochazka_vymeny v LEFT JOIN kk_dochazka_plan p ON p.id = v.plan_id WHERE v.id = ?"); $s->execute([(int) $id]);
  return $s->fetch() ?: null;
}
/* proč si $uid nemůže vzít směnu $v (překryv, odpočinek, volno) – null = může */
function kk_doch_vymena_prekazka($uid, $v, $nast) {
  $a = strtotime($v['den'] . ' ' . $v['od']); $b = $a + $v['min'] * 60;
  foreach (kk_doch_plan(date('Y-m-d', strtotime('-1 day', $a)), date('Y-m-d', strtotime('+2 days', $a)), $uid) as $p) {
    $pa = strtotime($p['den'] . ' ' . $p['od']); $pb = $pa + $p['min'] * 60;
    if ($pa < $b && $pb > $a) return 'V tu dobu už máte směnu (' . $p['od'] . '–' . $p['do'] . ').';
    $odp = (int) ($nast['odpocinek'] ?? 0);
    if ($odp > 0 && min(abs($a - $pb), abs($pa - $b)) < $odp * 3600) return 'Mezi směnami byste neměl(a) ' . $odp . ' h odpočinku.';
  }
  foreach (kk_doch_volno($v['den'], $v['den'], $uid) as $x) return 'Ten den máte zadané volno (' . mb_strtolower($x['typNazev']) . ').';
  return null;
}
/* co člověk vidí: své budoucí směny (14 dní) s nabídkou + nabídky ostatních, které si může vzít */
function kk_doch_moje_vymeny($uid, $nast) {
  kk_doch_vymeny_uklid();
  $db = kk_doch_db(); $jm = kk_doch_jmena(); $ted = time();
  $s = $db->prepare("SELECT v.*, p.profese FROM kk_dochazka_vymeny v LEFT JOIN kk_dochazka_plan p ON p.id = v.plan_id
      WHERE (v.user_id = ? OR v.komu = ?) AND (v.stav IN " . KK_DOCH_VYMENA_AKTIVNI . " OR v.vyrizeno_at >= ?) ORDER BY v.den, v.od");
  $s->execute([$uid, $uid, date('Y-m-d H:i:s', strtotime('-7 days'))]);
  $moje = array_map(function ($r) use ($jm) { return kk_doch_vymena_ven($r, $jm); }, $s->fetchAll());
  $akt = []; foreach ($moje as $v) if (in_array($v['stav'], ['nabidka', 'prevzato'], true) && $v['uid'] === $uid) $akt[$v['plan']] = $v;
  $smeny = [];
  foreach (kk_doch_plan(date('Y-m-d'), date('Y-m-d', strtotime('+15 days')), $uid) as $p) {
    if (strtotime($p['den'] . ' ' . $p['od']) <= $ted) continue;
    $smeny[] = ['id' => $p['id'], 'den' => $p['den'], 'od' => $p['od'], 'do' => $p['do'], 'profeseNazev' => $p['profeseNazev'], 'barva' => $p['barva'], 'vymena' => $akt[$p['id']] ?? null];
  }
  $s = $db->prepare("SELECT v.*, p.profese FROM kk_dochazka_vymeny v LEFT JOIN kk_dochazka_plan p ON p.id = v.plan_id WHERE v.stav = 'nabidka' AND v.user_id <> ? ORDER BY v.den, v.od LIMIT 40");
  $s->execute([$uid]);
  $nab = array_map(function ($r) use ($jm, $uid, $nast) { $v = kk_doch_vymena_ven($r, $jm); $v['prekazka'] = kk_doch_vymena_prekazka($uid, $v, $nast); return $v; }, $s->fetchAll());
  return ['ja' => $uid, 'smeny' => $smeny, 'nabidky' => $nab, 'moje' => array_values(array_filter($moje, function ($v) use ($uid) { return $v['uid'] === $uid || $v['stav'] !== 'nabidka'; }))];
}
/* akce obsluhy: nabidni (plan), zrus (svou nabídku), prevezmi (cizí nabídku), vrat (převzatou, dokud ji správce neschválil) */
function kk_doch_vymena_akce($uid, $V, $zdroj, $nast) {
  $db = kk_doch_db(); $jm = kk_doch_jmena(); $ja = $jm[$uid] ?? $uid; $kde = $zdroj === 'profil' ? ' – ve svém profilu' : ' – na píchačce';
  $akce = (string) ($V['akce'] ?? '');
  kk_doch_vymeny_uklid();
  if ($akce === 'nabidni') {
    $s = $db->prepare("SELECT * FROM kk_dochazka_plan WHERE id = ? AND user_id = ?"); $s->execute([(int) ($V['plan'] ?? 0), $uid]); $p = $s->fetch();
    if (!$p) kk_chyba('Směna neexistuje.', 404);
    if (strtotime($p['den'] . ' ' . $p['od']) <= time()) kk_chyba('Směna už začala, nabídnout ji nejde.', 409);
    $s = $db->prepare("SELECT COUNT(*) FROM kk_dochazka_vymeny WHERE plan_id = ? AND stav IN " . KK_DOCH_VYMENA_AKTIVNI); $s->execute([(int) $p['id']]);
    if ((int) $s->fetchColumn()) kk_chyba('Tuto směnu už nabízíte.', 409);
    $pozn = mb_substr(trim(preg_replace('/\s+/u', ' ', (string) ($V['pozn'] ?? ''))), 0, 300);
    $db->prepare("INSERT INTO kk_dochazka_vymeny (plan_id, user_id, den, od, do_, poznamka, stav, zdroj, created_at) VALUES (?, ?, ?, ?, ?, ?, 'nabidka', ?, ?)")
       ->execute([(int) $p['id'], $uid, $p['den'], $p['od'], $p['do_'], $pozn ?: null, $zdroj, kk_doch_ted()]);
    $v = kk_doch_vymena_ven(kk_doch_vymena_nacti((int) $db->lastInsertId()), $jm);
    kk_doch_zaznam($ja . ' – nabízí k výměně směnu ' . kk_doch_vymena_txt($v) . ($pozn ? ' („' . $pozn . '“)' : '') . $kde, $ja);
    return 'Směna je nabídnutá. Kolegové ji uvidí na píchačce a v aplikaci.';
  }
  $r = kk_doch_vymena_nacti((int) ($V['id'] ?? 0));
  if (!$r) kk_chyba('Nabídka neexistuje.', 404);
  $v = kk_doch_vymena_ven($r, $jm);
  if ($akce === 'zrus') {
    if ($r['user_id'] !== $uid) kk_chyba('Nabídka neexistuje.', 404);
    if (!in_array($r['stav'], ['nabidka', 'prevzato'], true)) kk_chyba('Nabídka už je vyřízená.', 409);
    $db->prepare("UPDATE kk_dochazka_vymeny SET stav = 'zruseno', vyridil = ?, vyrizeno_at = ? WHERE id = ?")->execute([$uid, kk_doch_ted(), (int) $r['id']]);
    kk_doch_zaznam($ja . ' – stáhl(a) nabídku směny ' . kk_doch_vymena_txt($v) . $kde, $ja);
    return 'Nabídka je stažená, směna zůstává vaše.';
  }
  if ($akce === 'prevezmi') {
    if ($r['user_id'] === $uid) kk_chyba('Vlastní směnu převzít nejde.');
    if ($r['stav'] !== 'nabidka') kk_chyba('Tuto směnu už si vzal někdo jiný.', 409);
    if ($x = kk_doch_vymena_prekazka($uid, $v, $nast)) kk_chyba($x, 409);
    $u = $db->prepare("UPDATE kk_dochazka_vymeny SET stav = 'prevzato', komu = ?, prevzato_at = ? WHERE id = ? AND stav = 'nabidka'");
    $u->execute([$uid, kk_doch_ted(), (int) $r['id']]);
    if (!$u->rowCount()) kk_chyba('Tuto směnu už si vzal někdo jiný.', 409);
    kk_doch_zaznam($ja . ' – bere si směnu od ' . $v['jmeno'] . ': ' . kk_doch_vymena_txt($v) . ' (čeká na schválení)' . $kde, $ja);
    return 'Hotovo. Směna bude vaše, jakmile výměnu schválí vedoucí.';
  }
  if ($akce === 'vrat') {
    if ($r['komu'] !== $uid || $r['stav'] !== 'prevzato') kk_chyba('Tuto směnu nemáte převzatou.', 409);
    $db->prepare("UPDATE kk_dochazka_vymeny SET stav = 'nabidka', komu = NULL, prevzato_at = NULL WHERE id = ?")->execute([(int) $r['id']]);
    kk_doch_zaznam($ja . ' – nakonec si nevezme směnu od ' . $v['jmeno'] . ': ' . kk_doch_vymena_txt($v) . $kde, $ja);
    return 'Vráceno. Směna je zase nabídnutá ostatním.';
  }
  kk_chyba('Neznámá akce.');
}
/* správce: schválit (směna přejde na kolegu) / zamítnout / zrušit */
function kk_doch_vymena_vyrid($id, $schvalit, $odpoved, $ja) {
  $db = kk_doch_db(); $jm = kk_doch_jmena();
  kk_doch_vymeny_uklid();
  $db->beginTransaction();
  $s = $db->prepare("SELECT v.*, p.profese FROM kk_dochazka_vymeny v LEFT JOIN kk_dochazka_plan p ON p.id = v.plan_id WHERE v.id = ? FOR UPDATE"); $s->execute([(int) $id]); $r = $s->fetch();
  if (!$r) { $db->rollBack(); kk_chyba('Výměna neexistuje.', 404); }
  if ($schvalit && $r['stav'] !== 'prevzato') { $db->rollBack(); kk_chyba($r['stav'] === 'nabidka' ? 'Směnu si zatím nikdo nevzal.' : 'Výměna už je vyřízená.', 409); }
  if (!$schvalit && !in_array($r['stav'], ['nabidka', 'prevzato'], true)) { $db->rollBack(); kk_chyba('Výměna už je vyřízená.', 409); }
  $v = kk_doch_vymena_ven($r, $jm);
  if ($schvalit) {
    if ($x = kk_doch_vymena_prekazka($r['komu'], $v, kk_doch_nast())) { $db->rollBack(); kk_chyba(($v['komuJmeno']) . ': ' . $x, 409); }
    $db->prepare("UPDATE kk_dochazka_plan SET user_id = ?, updated_at = ? WHERE id = ? AND user_id = ?")->execute([$r['komu'], kk_doch_ted(), (int) $r['plan_id'], $r['user_id']]);
  }
  $db->prepare("UPDATE kk_dochazka_vymeny SET stav = ?, vyridil = ?, odpoved = ?, vyrizeno_at = ? WHERE id = ?")
     ->execute([$schvalit ? 'schvaleno' : 'zamitnuto', $ja['id'], $odpoved ?: null, kk_doch_ted(), (int) $r['id']]);
  $db->commit();
  return kk_doch_vymena_ven(kk_doch_vymena_nacti((int) $r['id']), $jm);
}

/* =====================================================================
   UPOZORNĚNÍ NA ZMĚNU ROZPISU (e-mail)
   U každého člověka si pamatujeme, jaký rozpis (budoucí směny) mu byl
   naposledy oznámen (kk_dochazka_oznameni.snimek). Rozdíl proti
   dnešnímu rozpisu = změny k oznámení. Správce je pošle tlačítkem
   ve Směnách, nebo automaticky (nast.oznamovat = 'auto'): 30 minut
   poté, co se rozpis přestal měnit, ať nechodí zpráva po každém kliku.
   ===================================================================== */
const KK_DOCH_KANALY = ['email' => 'E-mail', 'ne' => 'Neposílat'];
/* Sleduje se rozpis od Dnes − 14 dní (úprava včerejší nebo letošního týdne se tedy taky ozve).
   Snímek je mapa 'den|od|do' => profese + klíč '_od' (odkdy snímek platí). */
const KK_DOCH_OZNAM_ZPET = 14;
function kk_doch_oznam_okno() { return date('Y-m-d', strtotime('-' . KK_DOCH_OZNAM_ZPET . ' days')); }
function kk_doch_rozpis_snimek($P, $od) { $o = []; foreach ($P as $p) if ($p['den'] >= $od) $o[$p['den'] . '|' . $p['od'] . '|' . $p['do']] = (string) ($p['profeseNazev'] ?? ''); ksort($o); return $o + ['_od' => $od]; }
/* ze snímku jen směny od dne $od (bez klíče _od) */
function kk_doch_snimek_od($S, $od) { $o = []; foreach ((array) $S as $k => $v) if ($k !== '_od' && substr($k, 0, 10) >= $od) $o[$k] = $v; return $o; }
function kk_doch_oznam_zaklad() {
  $db = kk_doch_db(); $P = []; $okno = kk_doch_oznam_okno();
  foreach (kk_doch_plan($okno, '2999-01-01') as $p) $P[$p['uid']][] = $p;
  $ins = $db->prepare("INSERT IGNORE INTO kk_dochazka_oznameni (user_id, snimek, odeslano_at, kanal) VALUES (?, ?, ?, 'zaklad')");
  foreach (kk_doch_lide(true) as $uid => $u) $ins->execute([$uid, json_encode(kk_doch_rozpis_snimek($P[$uid] ?? [], $okno)), kk_doch_ted()]);
}
function kk_doch_oznam_dtxt($k, $pr) { list($d, $a, $b) = explode('|', $k); $D = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so']; $t = strtotime($d); return $D[(int) date('w', $t)] . ' ' . date('j. n.', $t) . ' ' . $a . '–' . $b . ($pr !== '' ? ' (' . $pr . ')' : ''); }
/* změny k oznámení: [uid => {jmeno, kontakt, pridano[], zruseno[], zmeneno[], snimek}] */
function kk_doch_oznam_zmeny() {
  $db = kk_doch_db(); $dnes = date('Y-m-d'); $okno = kk_doch_oznam_okno(); $P = []; $S = []; $SOD = []; $o = [];
  foreach (kk_doch_plan($okno, '2999-01-01') as $p) $P[$p['uid']][] = $p;
  /* snímek platí od dne, který si pamatuje (_od); starší snímky bez něj od dne odeslání */
  foreach ($db->query("SELECT user_id, snimek, odeslano_at FROM kk_dochazka_oznameni")->fetchAll() as $r) {
    $S[$r['user_id']] = json_decode($r['snimek'] ?: '{}', true) ?: [];
    $SOD[$r['user_id']] = $S[$r['user_id']]['_od'] ?? substr((string) $r['odeslano_at'], 0, 10);
  }
  $K = []; foreach ($db->query("SELECT id, email, upozorneni FROM kk_users")->fetchAll() as $r) $K[$r['id']] = $r;
  /* lidé s rozpisem i bez evidence docházky (ten je v rozpisu taky), ne jen evidovaní */
  foreach (kk_doch_lide(false) as $uid => $u) {
    if (!$u['aktivni'] || (!$u['eviduje'] && empty($P[$uid]) && empty($S[$uid]))) continue;
    $od = max($okno, $SOD[$uid] ?? $dnes);   /* porovnává se jen to, co snímek pokrývá */
    $ted = kk_doch_snimek_od(kk_doch_rozpis_snimek($P[$uid] ?? [], $od), $od);
    $byl = kk_doch_snimek_od($S[$uid] ?? [], $od);
    if ($ted == $byl) continue;
    $prid = array_diff_key($ted, $byl); $zrus = array_diff_key($byl, $ted); $zm = [];
    foreach ($prid as $k => $pr) { $d = substr($k, 0, 10);
      foreach ($zrus as $k2 => $pr2) if (substr($k2, 0, 10) === $d) { $x = explode('|', $k); $zm[] = kk_doch_oznam_dtxt($k2, $pr2) . ' → ' . $x[1] . '–' . $x[2] . ($pr !== '' ? ' (' . $pr . ')' : ''); unset($prid[$k], $zrus[$k2]); break; } }
    foreach ($ted as $k => $pr) if (isset($byl[$k]) && $byl[$k] !== $pr) $zm[] = kk_doch_oznam_dtxt($k, $byl[$k]) . ' → ' . ($pr !== '' ? $pr : 'bez profese');
    $k = $K[$uid] ?? []; $kan = ($k['upozorneni'] ?? '') === 'ne' ? 'ne' : 'email';   /* staré hodnoty sms / oboji se berou jako e-mail */
    $em = filter_var((string) ($k['email'] ?? ''), FILTER_VALIDATE_EMAIL) ? $k['email'] : '';
    $o[$uid] = ['uid' => $uid, 'jmeno' => $u['jmeno'], 'kanal' => $kan, 'email' => $kan === 'email' ? $em : '',
      'pridano' => array_values(array_map('kk_doch_oznam_dtxt', array_keys($prid), $prid)), 'zruseno' => array_values(array_map('kk_doch_oznam_dtxt', array_keys($zrus), $zrus)), 'zmeneno' => $zm,
      '_snimek' => kk_doch_rozpis_snimek($P[$uid] ?? [], $okno), '_plan' => array_values(array_filter($P[$uid] ?? [], function ($p) use ($dnes) { return $p['den'] >= $dnes; }))];
  }
  return $o;
}
function kk_doch_oznam_ven($Z) { $o = []; foreach ($Z as $z) { unset($z['_snimek'], $z['_plan']); $o[] = $z; } return $o; }
/* pošle oznámení vybraným lidem (null = všem se změnou) a uloží jim nový snímek; $poslat=false jen označí jako oznámené */
function kk_doch_oznam_posli($uids, $poslat, $kdo) {
  $db = kk_doch_db(); $Z = kk_doch_oznam_zmeny(); $vys = ['email' => 0, 'bez' => [], 'chyby' => [], 'lide' => 0];
  $up = $db->prepare("REPLACE INTO kk_dochazka_oznameni (user_id, snimek, odeslano_at, kanal) VALUES (?, ?, ?, ?)");
  $D = ['ne', 'po', 'út', 'st', 'čt', 'pá', 'so'];
  foreach ($Z as $uid => $z) {
    if ($uids !== null && !in_array($uid, $uids, true)) continue;
    $kan = [];
    if ($poslat) {
      $R = []; foreach ($z['zmeneno'] as $t) $R[] = ['Změna', $t]; foreach ($z['pridano'] as $t) $R[] = ['Nová směna', $t]; foreach ($z['zruseno'] as $t) $R[] = ['Zrušeno', $t];
      $dal = array_slice(array_values(array_filter($z['_plan'], function ($p) { return $p['den'] < date('Y-m-d', strtotime('+15 days')); })), 0, 20);
      $dtx = function ($p) use ($D) { $t = strtotime($p['den']); return $D[(int) date('w', $t)] . ' ' . date('j. n.', $t) . ' ' . $p['od'] . '–' . $p['do'] . ($p['profeseNazev'] ? ' · ' . $p['profeseNazev'] : ''); };
      if ($z['email']) {
        $txt = 'Dobrý den, ' . $z['jmeno'] . ",\n\nv rozpisu směn se u vás něco změnilo:\n\n" . implode("\n", array_map(function ($r) { return $r[0] . ': ' . $r[1]; }, $R)) .
               "\n\nVaše směny na 14 dní:\n" . ($dal ? implode("\n", array_map($dtx, $dal)) : '(žádné)') . "\n\nRozpis najdete i na píchačce a v aplikaci.\nKemp Krumlov";
        $html = '<p>Dobrý den, ' . htmlspecialchars($z['jmeno']) . ',</p><p>v rozpisu směn se u vás něco změnilo:</p><ul>' . implode('', array_map(function ($r) { return '<li><b>' . htmlspecialchars($r[0]) . ':</b> ' . htmlspecialchars($r[1]) . '</li>'; }, $R)) . '</ul>' .
                '<p><b>Vaše směny na 14 dní:</b></p>' . ($dal ? '<ul>' . implode('', array_map(function ($p) use ($dtx) { return '<li>' . htmlspecialchars($dtx($p)) . '</li>'; }, $dal)) . '</ul>' : '<p>(žádné)</p>') . '<p>Rozpis najdete i na píchačce a v aplikaci.<br>Kemp Krumlov</p>';
        try { kk_mail($z['email'], 'Změna v rozpisu směn', $html, $txt); $vys['email']++; $kan[] = 'email'; } catch (Throwable $e) { $vys['chyby'][] = $z['jmeno'] . ': e-mail se nepodařilo poslat'; }
      }
      if (!$kan) $vys['bez'][] = $z['jmeno'];
    }
    $up->execute([$uid, json_encode($z['_snimek']), kk_doch_ted(), $poslat ? (implode(',', $kan) ?: 'nic') : 'oznaceno']);
    $vys['lide']++;
  }
  if ($vys['lide']) kk_doch_zaznam($poslat ? 'Rozpis směn – oznámeny změny (' . $vys['lide'] . ' lidí: e-mailů ' . $vys['email'] . ')' : 'Rozpis směn – změny označeny jako oznámené bez posílání (' . $vys['lide'] . ' lidí)', $kdo);
  return $vys;
}
/* automatické oznamování: jednou za 5 min; pošle, když se změny 30 min nehnuly */
function kk_doch_oznam_hlidej($nast) {
  if (($nast['oznamovat'] ?? 'rucne') !== 'auto') return;
  $db = kk_doch_db();
  $k = $db->query("SELECT v FROM kk_meta WHERE k = 'doch_oznam_kontrola'")->fetchColumn();
  if ($k && (int) $k > time() - 300) return;
  $db->prepare("REPLACE INTO kk_meta (k, v) VALUES ('doch_oznam_kontrola', ?)")->execute([(string) time()]);
  $Z = kk_doch_oznam_zmeny();
  if (!$Z) return;
  $h = md5(json_encode(kk_doch_oznam_ven($Z)));
  $c = json_decode((string) $db->query("SELECT v FROM kk_meta WHERE k = 'doch_oznam_cekani'")->fetchColumn(), true) ?: [];
  if (($c['h'] ?? '') !== $h) { $db->prepare("REPLACE INTO kk_meta (k, v) VALUES ('doch_oznam_cekani', ?)")->execute([json_encode(['h' => $h, 't' => time()])]); return; }
  if ((int) $c['t'] > time() - 30 * 60) return;
  kk_doch_oznam_posli(null, true, 'Automaticky');
}

/* =====================================================================
   ZAPOMENUTÝ ODCHOD
   Otevřená směna, jejíž směna v rozpisu skončila před víc než
   nast.zapomenutyPo minutami → upozornění v Dnes (+ jednou e-mail správci)
   a návrh času odchodu podle rozpisu. Bez rozpisu se ozve po 12 hodinách.
   ===================================================================== */
/* směna z rozpisu, ke které patří příchod: začátek nejvýš 3 h po příchodu, příchod před koncem → ['od','do'] jako Y-m-d H:i:s */
function kk_doch_plan_k($uid, $prichod) {
  $t = strtotime($prichod); $d = date('Y-m-d', $t);
  $s = kk_doch_db()->prepare("SELECT den, od, do_ FROM kk_dochazka_plan WHERE user_id = ? AND den >= ? AND den <= ? ORDER BY den, od");
  $s->execute([$uid, date('Y-m-d', strtotime('-1 day', $t)), $d]);
  $nej = null;
  foreach ($s->fetchAll() as $p) {
    $a = strtotime($p['den'] . ' ' . $p['od']); $b = strtotime($p['den'] . ' ' . $p['do_']); if ($b <= $a) $b += 86400;
    if ($t >= $a - 3 * 3600 && $t < $b && (!$nej || abs($t - $a) < abs($t - $nej[0]))) $nej = [$a, $b];
  }
  return $nej ? ['od' => date('Y-m-d H:i:s', $nej[0]), 'do' => date('Y-m-d H:i:s', $nej[1])] : null;
}
/* žádosti, které za člověka vyřídil někdo jiný (schváleno / zamítnuto) – karta „Vyřízeno vedoucím“ v aplikaci.
   $videno = nejnovější už skrytá položka (čas serveru), starší než 14 dní se neukazuje */
function kk_doch_vyrizeno($uid, $videno = '') {
  $db = kk_doch_db();
  $od = date('Y-m-d H:i:s', strtotime('-14 days'));
  if (preg_match('/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/', (string) $videno) && $videno > $od) $od = $videno;
  $dm = function ($d) { return $d ? date('j. n.', strtotime($d)) : ''; };
  $hm = function ($t) { return $t ? substr($t, 0, 5) : ''; };
  $o = [];
  $s = $db->prepare("SELECT * FROM kk_dochazka_zadosti WHERE user_id = ? AND stav IN ('schvaleno','zamitnuto') AND vyridil IS NOT NULL AND vyridil <> user_id AND vyrizeno_at > ? ORDER BY vyrizeno_at DESC LIMIT 10");
  $s->execute([$uid, $od]);
  foreach ($s->fetchAll() as $r) $o[] = ['druh' => 'uprava', 'ok' => $r['stav'] === 'schvaleno', 'nazev' => 'Úprava času ' . ($r['stav'] === 'schvaleno' ? 'schválena' : 'zamítnuta'),
    'popis' => $dm($r['prichod']) . ' · ' . kk_doch_hm($r['prichod']) . ($r['odchod'] ? ' – ' . kk_doch_hm($r['odchod']) : ''), 'odpoved' => (string) $r['odpoved'], 'vyrizeno' => $r['vyrizeno_at']];
  $s = $db->prepare("SELECT * FROM kk_dochazka_volno WHERE user_id = ? AND stav IN ('schvaleno','zamitnuto') AND vyridil IS NOT NULL AND vyridil <> user_id AND vyrizeno_at > ? ORDER BY vyrizeno_at DESC LIMIT 10");
  $s->execute([$uid, $od]);
  foreach ($s->fetchAll() as $r) $o[] = ['druh' => 'volno', 'ok' => $r['stav'] === 'schvaleno', 'nazev' => (KK_DOCH_VOLNO_TYP[$r['typ']] ?? 'Volno') . ' ' . ($r['stav'] === 'schvaleno' ? 'schváleno' : 'zamítnuto'),
    'popis' => $dm($r['od']) . ($r['do_'] !== $r['od'] ? ' – ' . $dm($r['do_']) : ''), 'odpoved' => (string) $r['odpoved'], 'vyrizeno' => $r['vyrizeno_at']];
  $s = $db->prepare("SELECT * FROM kk_dochazka_vymeny WHERE (user_id = ? OR komu = ?) AND stav IN ('schvaleno','zamitnuto') AND vyridil IS NOT NULL AND vyridil <> ? AND vyrizeno_at > ? ORDER BY vyrizeno_at DESC LIMIT 10");
  $s->execute([$uid, $uid, $uid, $od]);
  foreach ($s->fetchAll() as $r) $o[] = ['druh' => 'vymena', 'ok' => $r['stav'] === 'schvaleno', 'nazev' => 'Výměna směny ' . ($r['stav'] === 'schvaleno' ? 'schválena' : 'zamítnuta'),
    'popis' => $dm($r['den']) . ' · ' . $hm($r['od']) . ' – ' . $hm($r['do_']), 'odpoved' => (string) $r['odpoved'], 'vyrizeno' => $r['vyrizeno_at']];
  usort($o, function ($a, $b) { return strcmp($b['vyrizeno'], $a['vyrizeno']); });
  return array_slice($o, 0, 10);
}
/* pruh průběhu běžící směny: uplynulo od příchodu a zbývá do konce směny z rozpisu (pokud k příchodu nějaká je) */
function kk_doch_beh_pruh($o, $uid) {
  if (!$o) return [];
  $r = ['sek' => max(0, time() - strtotime($o['prichod']))];
  if ($pk = kk_doch_plan_k($uid, $o['prichod'])) { $r['planDo'] = substr($pk['do'], 11, 5); $r['zbyva'] = strtotime($pk['do']) - time(); }
  return $r;
}
function kk_doch_zapomenute($nast) {
  $po = (int) $nast['zapomenutyPo'];
  if ($po <= 0) return [];
  $jm = kk_doch_jmena(); $o = [];
  foreach (kk_doch_db()->query("SELECT * FROM kk_dochazka WHERE odchod IS NULL AND stav = 'ok' ORDER BY prichod")->fetchAll() as $r) {
    $p = kk_doch_plan_k($r['user_id'], $r['prichod']);
    $mez = $p ? strtotime($p['do']) + $po * 60 : strtotime($r['prichod']) + 12 * 3600;
    if (time() < $mez) continue;
    $o[] = ['id' => (int) $r['id'], 'uid' => $r['user_id'], 'jmeno' => $jm[$r['user_id']] ?? $r['user_id'], 'prichod' => $r['prichod'],
            'planOd' => $p ? $p['od'] : null, 'planDo' => $p ? $p['do'] : null, 'navrh' => $p ? $p['do'] : null,
            'po' => (int) floor((time() - ($p ? strtotime($p['do']) : strtotime($r['prichod']))) / 60), 'upozorneno' => $r['upozorneno']];
  }
  return $o;
}
/* jednou za 5 minut: nové zapomenuté odchody → jeden e-mail správcům (zkušební data ne) */
function kk_doch_zapomenute_hlidej($nast) {
  if (!$nast['zapomenutyMail'] || (int) $nast['zapomenutyPo'] <= 0) return;
  $db = kk_doch_db();
  $k = $db->query("SELECT v FROM kk_meta WHERE k = 'doch_zapom_kontrola'")->fetchColumn();
  if ($k && (int) $k > time() - 300) return;
  $db->prepare("REPLACE INTO kk_meta (k, v) VALUES ('doch_zapom_kontrola', ?)")->execute([(string) time()]);
  $nove = array_values(array_filter(kk_doch_zapomenute($nast), function ($x) { return !$x['upozorneno'] && strpos($x['uid'], 'dhdemo') !== 0; }));
  if (!$nove) return;
  $u = $db->prepare("UPDATE kk_dochazka SET upozorneno = ? WHERE id = ?");
  foreach ($nove as $x) $u->execute([kk_doch_ted(), $x['id']]);
  $komu = [];
  foreach ($db->query("SELECT email FROM kk_users WHERE role = 'admin' AND email IS NOT NULL AND email <> ''")->fetchAll(PDO::FETCH_COLUMN) as $e) if (filter_var($e, FILTER_VALIDATE_EMAIL)) $komu[strtolower($e)] = $e;
  if (!$komu && function_exists('kk_email_kemp')) { $e = kk_email_kemp(); if (filter_var($e, FILTER_VALIDATE_EMAIL)) $komu[$e] = $e; }
  $rad = array_map(function ($x) { return $x['jmeno'] . ' – v práci od ' . date('j. n. G:i', strtotime($x['prichod'])) . ($x['planDo'] ? ', směna měla skončit v ' . date('G:i', strtotime($x['planDo'])) : ', bez směny v rozpisu'); }, $nove);
  $txt = "Tito lidé nejspíš zapomněli píchnout odchod:\n\n" . implode("\n", $rad) . "\n\nOdchod doplníte jedním klikem v administraci: Provoz → Docházka → Dnes (u směny z rozpisu se navrhne čas jejího konce).";
  $html = '<p>Tito lidé nejspíš zapomněli píchnout odchod:</p><ul>' . implode('', array_map(function ($t) { return '<li>' . htmlspecialchars($t) . '</li>'; }, $rad)) . '</ul><p>Odchod doplníte jedním klikem v administraci: <b>Provoz → Docházka → Dnes</b> (u směny z rozpisu se navrhne čas jejího konce).</p>';
  foreach ($komu as $e) { try { kk_mail($e, 'Docházka: zapomenutý odchod (' . count($nove) . ')', $html, $txt); } catch (Throwable $ex) { error_log('KK docházka mail: ' . $ex->getMessage()); } }
}

/* =====================================================================
   PLÁN VS. SKUTEČNOST
   Ke každé směně z rozpisu se najde záznam docházky (stejný člověk, příchod
   nejvýš 3 h před začátkem a před koncem směny). Počítá se pozdní příchod
   (nad toleranci), dřívější odchod, delší směna (přesčas), nedorazil(a)
   a směny bez rozpisu. Jen to, co už skončilo.
   ===================================================================== */
function kk_doch_plan_vs($od, $do, $nast) {
  $tol = (int) $nast['tolerance']; $ted = time();
  $P = kk_doch_plan($od, $do); $R = kk_doch_radky("$od 00:00:00", date('Y-m-d 00:00:00', strtotime('+1 day', strtotime($do))));
  $Z = []; foreach ($R as $r) $Z[$r['user_id']][] = $r;
  $pouz = []; $L = []; $D = [];
  $nu = function ($u) use (&$L) { if (!isset($L[$u])) $L[$u] = ['uid' => $u, 'smen' => 0, 'planMin' => 0, 'skutMin' => 0, 'pozde' => 0, 'pozdeMin' => 0, 'driv' => 0, 'drivMin' => 0, 'dele' => 0, 'deleMin' => 0, 'ne' => 0, 'bez' => 0, 'bezMin' => 0]; };
  foreach ($P as $p) {
    $a = strtotime($p['den'] . ' ' . $p['od']); $b = $a + $p['min'] * 60;
    if ($a > $ted) continue;
    $u = $p['uid']; $nu($u); $x = &$L[$u];
    $z = null;
    foreach ($Z[$u] ?? [] as $r) { $t = strtotime($r['prichod']); if (!isset($pouz[$r['id']]) && $t >= $a - 3 * 3600 && $t < $b) { $z = $r; break; } }
    $det = ['den' => $p['den'], 'od' => $p['od'], 'do' => $p['do'], 'profese' => $p['profeseNazev'], 'planMin' => $p['min']];
    if ($b > $ted && !$z) continue;   /* běží a ještě nepřišel – nepočítat */
    $x['smen']++; $x['planMin'] += $p['min'];
    if (!$z) { $x['ne']++; $det['stav'] = 'ne'; $D[$u][] = $det; unset($x); continue; }
    $pouz[$z['id']] = 1;
    $tp = strtotime($z['prichod']); $to = $z['odchod'] ? strtotime($z['odchod']) : null;
    $det += ['id' => (int) $z['id'], 'prichod' => $z['prichod'], 'odchod' => $z['odchod'], 'min' => kk_doch_pocita($z) ? kk_doch_minuty($z, $nast) : 0, 'pocita' => kk_doch_pocita($z)];
    $x['skutMin'] += $det['min'];
    $pz = (int) floor(($tp - $a) / 60);
    if ($pz > $tol) { $x['pozde']++; $x['pozdeMin'] += $pz; $det['pozde'] = $pz; }
    if ($to) {
      $dr = (int) floor(($b - $to) / 60); $dl = (int) floor(($to - $b) / 60);
      if ($dr > $tol) { $x['driv']++; $x['drivMin'] += $dr; $det['driv'] = $dr; }
      if ($dl > $tol) { $x['dele']++; $x['deleMin'] += $dl; $det['dele'] = $dl; }
    }
    $det['stav'] = 'ok'; $D[$u][] = $det; unset($x);
  }
  foreach ($R as $r) {
    if (isset($pouz[$r['id']]) || strtotime($r['prichod']) >= strtotime($do . ' 00:00:00 +1 day') || !kk_doch_pocita($r)) continue;
    $u = $r['user_id']; $nu($u); $m = kk_doch_minuty($r, $nast);
    $L[$u]['bez']++; $L[$u]['bezMin'] += $m; $L[$u]['skutMin'] += $m;
    $D[$u][] = ['den' => substr($r['prichod'], 0, 10), 'stav' => 'bez', 'id' => (int) $r['id'], 'prichod' => $r['prichod'], 'odchod' => $r['odchod'], 'min' => $m];
  }
  foreach ($D as &$x) usort($x, function ($a, $b) { return strcmp($a['den'] . ($a['od'] ?? substr($a['prichod'] ?? '', 11)), $b['den'] . ($b['od'] ?? substr($b['prichod'] ?? '', 11))); });
  unset($x);
  foreach ($L as $u => &$x) $x['detail'] = $D[$u] ?? [];
  unset($x);
  return array_values($L);
}

/* =====================================================================
   UZÁVĚRKA MĚSÍCE
   Po skončení měsíce a vyřízení všeho ke schválení ho správce uzavře.
   Uzavřený měsíc: obsluha už nemůže žádat o úpravy, správce mění záznamy
   jen s důvodem („oprava po uzávěrce“), který jde do historie záznamu.
   Otevřít ho znovu smí správce, taky jen s důvodem.
   ===================================================================== */
function kk_doch_uzaverka($m, $obnov = false) {
  static $C = [];
  if (!preg_match('/^\d{4}-\d{2}$/', (string) $m)) return null;
  if ($obnov || !array_key_exists($m, $C)) {
    $s = kk_doch_db()->prepare("SELECT * FROM kk_dochazka_uzaverky WHERE mesic = ?"); $s->execute([$m]);
    $C[$m] = $s->fetch() ?: null;
  }
  return $C[$m];
}
function kk_doch_uzavreno($dt) { $u = $dt ? kk_doch_uzaverka(substr((string) $dt, 0, 7)) : null; return $u && $u['stav'] === 'uzavreno' ? $u : null; }
function kk_doch_mesic_txt($m) { $M = ['leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec']; return $M[(int) substr($m, 5, 2) - 1] . ' ' . substr($m, 0, 4); }
/* zápis do společné historie administrace (Záznam akcí) – pro akce, které nejdou přes prohlížeč správce */
function kk_doch_zaznam($popis, $kdo) {
  try { kk_doch_db()->prepare("INSERT INTO kk_historie (kdy, data) VALUES (?, ?)")->execute([kk_ms(), json_encode(['kdy' => kk_ms(), 'co' => 'Docházka', 'popis' => $popis, 'kdo' => $kdo], JSON_UNESCAPED_UNICODE)]); } catch (Throwable $e) { }
}
/* hlídá změnu v uzavřeném měsíci: bez důvodu odmítne (423), s důvodem od správce ji pustí a zapíše do historie záznamu */
function kk_doch_hlidej_uzaverku($casy, $V, $ja, $zaznamId = 0) {
  $zamc = [];
  foreach ((array) $casy as $dt) { $u = kk_doch_uzavreno($dt); if ($u) $zamc[$u['mesic']] = 1; }
  if (!$zamc) return null;
  $m = implode(', ', array_map('kk_doch_mesic_txt', array_keys($zamc)));
  $duvod = mb_substr(trim(preg_replace('/\s+/u', ' ', (string) ($V['oprava'] ?? ''))), 0, 300);
  if (!$ja || $ja['role'] !== 'admin') kk_out(['chyba' => 'Měsíc ' . $m . ' je uzavřený. Změnu může udělat jen správce.', 'uzaverka' => array_keys($zamc)], 423);
  if ($duvod === '') kk_out(['chyba' => 'Měsíc ' . $m . ' je uzavřený. Napište důvod opravy – uloží se do historie.', 'uzaverka' => array_keys($zamc)], 423);
  kk_doch_db()->prepare("UPDATE kk_dochazka_uzaverky SET opravy = opravy + 1 WHERE mesic IN (" . implode(',', array_fill(0, count($zamc), '?')) . ")")->execute(array_keys($zamc));
  return 'Oprava po uzávěrce (' . $m . '): ' . $duvod;
}
/* co v měsíci brání uzávěrce: neukončené směny, záznamy ke schválení, čekající žádosti */
function kk_doch_uzaverka_prekazky($m) {
  list($m, $od, $do) = kk_doch_mesic_rozsah($m);
  $db = kk_doch_db(); $jm = kk_doch_jmena(); $o = [];
  $s = $db->prepare("SELECT * FROM kk_dochazka WHERE prichod >= ? AND prichod < ? AND stav <> 'smazano' AND (odchod IS NULL OR " . KK_DOCH_KE_SCHV . ") ORDER BY prichod"); $s->execute([$od, $do]);
  foreach ($s->fetchAll() as $r) $o[] = ['typ' => !$r['odchod'] && $r['stav'] === 'ok' ? 'bezi' : 'zaznam', 'id' => (int) $r['id'], 'jmeno' => $jm[$r['user_id']] ?? $r['user_id'], 'prichod' => $r['prichod'], 'odchod' => $r['odchod']];
  $s = $db->prepare("SELECT * FROM kk_dochazka_zadosti WHERE stav = 'ceka' AND ((prichod >= ? AND prichod < ?) OR (puv_prichod >= ? AND puv_prichod < ?)) ORDER BY prichod"); $s->execute([$od, $do, $od, $do]);
  foreach ($s->fetchAll() as $z) $o[] = ['typ' => 'zadost', 'id' => (int) $z['id'], 'zaznam' => $z['dochazka_id'] ? (int) $z['dochazka_id'] : null, 'jmeno' => $jm[$z['user_id']] ?? $z['user_id'], 'prichod' => $z['prichod'], 'odchod' => $z['odchod']];
  return $o;
}
/* souhrn měsíce po lidech (hodiny, směny, částka) – uloží se k uzávěrce */
function kk_doch_mesic_souhrn($m, $nast) {
  list($m, $od, $do) = kk_doch_mesic_rozsah($m);
  $L = kk_doch_lide(false); $o = [];
  foreach (kk_doch_radky($od, $do) as $r) {
    if (!kk_doch_pocita($r)) continue;
    $u = $r['user_id'];
    if (!isset($o[$u])) $o[$u] = ['uid' => $u, 'jmeno' => $L[$u]['jmeno'] ?? $u, 'uvazek' => $L[$u]['uvazek'] ?? '', 'sazba' => $L[$u]['sazba'] ?? null, 'smen' => 0, 'min' => 0];
    $o[$u]['smen']++; $o[$u]['min'] += kk_doch_minuty($r, $nast);
  }
  foreach ($o as &$x) $x['kc'] = $nast['penize'] && $x['sazba'] ? round($x['min'] / 60 * $x['sazba']) : null;
  unset($x);
  return array_values($o);
}
function kk_doch_uzaverka_ven($m) {
  $u = kk_doch_uzaverka($m); if (!$u) return null;
  $jm = kk_doch_jmena();
  return ['mesic' => $u['mesic'], 'stav' => $u['stav'], 'uzavrel' => $u['uzavrel'] ? ($jm[$u['uzavrel']] ?? $u['uzavrel']) : null, 'uzavreno' => $u['uzavreno_at'],
          'otevrel' => $u['otevrel'] ? ($jm[$u['otevrel']] ?? $u['otevrel']) : null, 'otevreno' => $u['otevreno_at'], 'duvod' => (string) $u['duvod'], 'opravy' => (int) $u['opravy'],
          'souhrn' => $u['souhrn'] ? json_decode($u['souhrn'], true) : null];
}

/* =====================================================================
   AKCE
   ===================================================================== */
function kk_doch($A, $POST) {
  $db = kk_doch_db();
  kk_doch_uzavri();
  $nast = kk_doch_nast();
  $V = kk_vstup();
  try { kk_doch_zapomenute_hlidej($nast); } catch (Throwable $e) { error_log('KK docházka zapomenuté: ' . $e->getMessage()); }
  try { kk_doch_oznam_hlidej($nast); } catch (Throwable $e) { error_log('KK docházka oznámení: ' . $e->getMessage()); }

  switch ($A) {

  /* ---------- PÍCHAČKA ---------- */
  case 'doch_kiosk':
    $z = kk_doch_zarizeni();
    $ja = kk_ja();
    if (!$z) { $zd = kk_doch_zar_zadost();
      kk_out(['zarizeni' => false, 'muzeParovat' => $ja && $ja['role'] === 'admin', 'jmeno' => $ja ? $ja['jmeno'] : null,
              'zadost' => $zd ? ['stav' => $zd['stav'], 'nazev' => $zd['nazev'], 'kdy' => $zd['created_at']] : null]); }
    $o = [];
    foreach (kk_doch_lide_zarizeni($z) as $u) {
      $r = kk_doch_otevrena($u['id']);
      $x = ['id' => $u['id'], 'jmeno' => $u['jmeno'], 'foto' => $u['foto'], 'stav' => 'mimo'];
      if ($r) { $x['stav'] = $r['_pauza_od'] ? 'pauza' : 'prace'; $x['od'] = kk_doch_hm($r['prichod']); $x['odTs'] = strtotime($r['prichod']) * 1000;
                $x['min'] = kk_doch_minuty($r, $nast, true); if ($r['_pauza_od']) $x['pauzaOd'] = kk_doch_hm($r['_pauza_od']); }
      if (empty($u['maPin'])) $x['bezPinu'] = true;
      if (kk_doch_pin_blok($u['id'])) $x['blok'] = date('G:i', kk_doch_pin_blok($u['id']));
      $o[] = $x;
    }
    /* rozpis směn na 7 dní od dneška – vidí ho všichni u píchačky (jen jména a časy) */
    $ids = array_column($o, 'id');
    /* ?od=RRRR-MM-DD – listování týdny (2 týdny zpět až 10 týdnů dopředu) */
    $pod = date('Y-m-d');
    if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $_GET['od'] ?? '') && strtotime($_GET['od']) && abs(strtotime($_GET['od'] . ' 12:00') - strtotime($pod . ' 12:00')) <= 70 * 86400) $pod = date('Y-m-d', strtotime($_GET['od'] . ' 12:00'));
    /* dny: 7 = týden rozpisu, až 42 = měsíční kalendář na píchačce */
    $pdny = max(1, min(42, (int) ($_GET['dny'] ?? 7)));
    $plan = array_values(array_filter(kk_doch_plan($pod, date('Y-m-d', strtotime('+' . $pdny . ' days', strtotime($pod . ' 12:00')))), function ($p) use ($ids) { return in_array($p['uid'], $ids, true); }));
    $plan = array_map(function ($p) { return ['uid' => $p['uid'], 'den' => $p['den'], 'od' => $p['od'], 'do' => $p['do'], 'poznamka' => $p['poznamka'], 'pozn' => $p['pozn'], 'profese' => $p['profese'], 'barva' => $p['barva']]; }, $plan);
    kk_out(['zarizeni' => true, 'nazev' => $z['nazev'], 'osobni' => (bool) $z['user_id'], 'pauzy' => (bool) $nast['pauzy'], 'lide' => $o, 'plan' => $plan, 'planOd' => $pod, 'profese' => array_map(function ($x) { return ['id' => $x['id'], 'nazev' => $x['nazev'], 'barva' => $x['barva']]; }, array_values(kk_doch_profese())), 'planDnes' => array_values(array_map(function ($p) { return ['uid' => $p['uid'], 'den' => $p['den'], 'od' => $p['od'], 'do' => $p['do'], 'profese' => $p['profese'] ?? null]; }, array_filter(kk_doch_plan(date('Y-m-d'), date('Y-m-d', strtotime('+1 day'))), function ($p) use ($ids) { return in_array($p['uid'], $ids, true); }))), 'dnes' => date('Y-m-d'), 'cas' => date('G:i')]);

  case 'doch_parovat':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_spravce();   /* povolit zařízení smí jen správce */
    $t = bin2hex(random_bytes(32));
    $naz = mb_substr(trim((string) ($V['nazev'] ?? '')), 0, 120) ?: 'Recepce';
    if ($zd = kk_doch_zar_zadost()) $db->prepare("DELETE FROM kk_dochazka_zar_zadosti WHERE id = ?")->execute([(int) $zd['id']]);   /* správce povolil přímo – žádost už netřeba */
    $db->prepare("INSERT INTO kk_dochazka_zarizeni (token, nazev, vytvoril, created_at, posledni) VALUES (?, ?, ?, ?, ?)")
       ->execute([hash('sha256', $t), $naz, $ja['jmeno'], kk_doch_ted(), kk_doch_ted()]);
    setcookie(KK_DOCH_COOKIE, $t, ['expires' => time() + 10 * 365 * 86400, 'path' => kk_sess_cesta(), 'secure' => kk_doch_https(), 'httponly' => true, 'samesite' => 'Lax']);
    kk_out(['ok' => true]);

  /* ---------- žádost o povolení zařízení (bez přihlášení, z obrazovky „Píchačka na tomto zařízení“) ---------- */
  case 'doch_zar_zadost':
    if (!$POST) kk_chyba('POST', 405);
    if (kk_doch_zarizeni()) kk_chyba('Toto zařízení už je povolené.', 409);
    $naz = mb_substr(trim(preg_replace('/\s+/u', ' ', (string) ($V['nazev'] ?? ''))), 0, 60);   /* správce ji uvidí v Docházka → Ke schválení */
    $kdo = mb_substr(trim(preg_replace('/\s+/u', ' ', (string) ($V['kdo'] ?? ''))), 0, 60);
    if ($naz === '') kk_chyba('Napište název zařízení, ať ho správce pozná (např. Recepce, mobil Jany).');
    if ($zd = kk_doch_zar_zadost()) {
      if ($zd['stav'] === 'ceka') kk_chyba('Žádost už čeká na správce.', 409);
      $db->prepare("DELETE FROM kk_dochazka_zar_zadosti WHERE id = ?")->execute([(int) $zd['id']]);   /* zamítnutou jde poslat znovu */
    }
    kk_limit('dochzarzad:' . kk_ip(), 3, 3600);
    if ((int) $db->query("SELECT COUNT(*) FROM kk_dochazka_zar_zadosti WHERE stav = 'ceka'")->fetchColumn() >= 20) kk_chyba('Čeká už moc žádostí. Požádejte správce osobně.', 429);
    $t = bin2hex(random_bytes(32));
    $db->prepare("INSERT INTO kk_dochazka_zar_zadosti (token, nazev, kdo, zarizeni, stav, created_at) VALUES (?, ?, ?, ?, 'ceka', ?)")
       ->execute([hash('sha256', $t), $naz, $kdo ?: null, kk_doch_ua_popis(), kk_doch_ted()]);
    setcookie(KK_DOCH_COOKIE, $t, ['expires' => time() + 10 * 365 * 86400, 'path' => kk_sess_cesta(), 'secure' => kk_doch_https(), 'httponly' => true, 'samesite' => 'Lax']);
    kk_out(['ok' => true]);

  /* správce: povolit / zamítnout žádost o zařízení */
  case 'doch_zar_vyrid':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_spravce();
    $s = $db->prepare("SELECT * FROM kk_dochazka_zar_zadosti WHERE id = ? AND stav = 'ceka'"); $s->execute([(int) ($V['id'] ?? 0)]); $zd = $s->fetch();
    if (!$zd) kk_chyba('Žádost už je vyřízená.', 404);
    if (!empty($V['povolit'])) {
      $db->prepare("INSERT IGNORE INTO kk_dochazka_zarizeni (token, nazev, vytvoril, created_at, posledni) VALUES (?, ?, ?, ?, NULL)")
         ->execute([$zd['token'], $zd['nazev'] ?: 'Zařízení', $ja['jmeno'] . ' (na žádost)', kk_doch_ted()]);
      $db->prepare("DELETE FROM kk_dochazka_zar_zadosti WHERE id = ?")->execute([(int) $zd['id']]);
    } else {
      $db->prepare("UPDATE kk_dochazka_zar_zadosti SET stav = 'zamitnuto', vyridil = ?, vyrizeno_at = ? WHERE id = ?")->execute([$ja['jmeno'], kk_doch_ted(), (int) $zd['id']]);
    }
    kk_out(['ok' => true]);

  case 'doch_pichni':
    if (!$POST) kk_chyba('POST', 405);
    $z = kk_doch_zarizeni();
    if (!$z) kk_chyba('Toto zařízení není povolené pro píchačku.', 403);
    kk_limit('dochzar:' . $z['id'], 80, 600);
    $uid = (string) ($V['uid'] ?? '');
    $lide = kk_doch_lide_zarizeni($z);
    if (!isset($lide[$uid])) kk_chyba('Neznámý člověk.', 404);
    kk_doch_pin_over($uid, (string) ($V['pin'] ?? ''));
    kk_doch_pichni($uid, $V, 'recepce');

  /* ---------- píchání z vlastního profilu (jen komu to správce povolil) ---------- */
  /* ---------- úprava vlastního příchodu / odchodu z profilu → žádost ke schválení (jako na píchačce po PINu) ---------- */
  case 'doch_moje_zadost':
  case 'doch_moje_zadost_zrus':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_musi();
    $s = $db->prepare("SELECT eviduje_dochazku, pichani_profil FROM kk_users WHERE id = ?"); $s->execute([$ja['id']]); $x = $s->fetch();
    if (!$x || !(int) $x['eviduje_dochazku'] || (!(int) $x['pichani_profil'] && $ja['role'] !== 'admin')) kk_chyba('Upravovat docházku ze svého účtu vám správce nepovolil. Opravu podejte na píchačce.', 403);
    kk_limit('dochprofil:' . $ja['id'], 30, 600);
    if ($A === 'doch_moje_zadost_zrus') { kk_doch_zadost_zrus($ja['id'], (int) ($V['id'] ?? 0)); kk_out(['ok' => true]); }
    kk_out(['ok' => true, 'id' => kk_doch_zadost_podej($ja['id'], $V, 'profil')]);

  case 'doch_moje_pichni':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_musi();
    $s = $db->prepare("SELECT eviduje_dochazku, pichani_profil FROM kk_users WHERE id = ?"); $s->execute([$ja['id']]); $x = $s->fetch();
    /* správce nepotřebuje povolení – smí ze svého účtu vždy, když eviduje docházku */
    if (!$x || !(int) $x['eviduje_dochazku'] || (!(int) $x['pichani_profil'] && $ja['role'] !== 'admin')) kk_chyba('Píchat ze svého profilu vám správce nepovolil. Píchejte na recepci.', 403);
    kk_limit('dochprofil:' . $ja['id'], 30, 600);
    kk_doch_pichni($ja['id'], $V, 'profil');

  /* ---------- ŽÁDOSTI O ÚPRAVU z píchačky: každé volání znovu ověří zařízení i PIN ---------- */
  case 'doch_kiosk_moje':
  case 'doch_kiosk_zadost':
  case 'doch_kiosk_zadost_zrus':
  case 'doch_kiosk_volno':
  case 'doch_kiosk_volno_zrus':
  case 'doch_kiosk_pin':
  case 'doch_kiosk_vymena':
    if (!$POST) kk_chyba('POST', 405);
    $z = kk_doch_zarizeni();
    if (!$z) kk_chyba('Toto zařízení není povolené pro píchačku.', 403);
    kk_limit('dochzar:' . $z['id'], 80, 600);
    $uid = (string) ($V['uid'] ?? '');
    if (!isset(kk_doch_lide_zarizeni($z)[$uid])) kk_chyba('Neznámý člověk.', 404);
    kk_doch_pin_over($uid, (string) ($V['pin'] ?? ''));
    $nova = null;
    if ($A === 'doch_kiosk_zadost') $nova = kk_doch_zadost_podej($uid, $V, 'recepce');
    if ($A === 'doch_kiosk_zadost_zrus') kk_doch_zadost_zrus($uid, (int) ($V['id'] ?? 0));
    if ($A === 'doch_kiosk_volno') $nova = kk_doch_volno_pridej($uid, $V, 'recepce', $uid, false);
    if ($A === 'doch_kiosk_volno_zrus') kk_doch_volno_zrus((int) ($V['id'] ?? 0), $uid, $uid, false);
    if ($A === 'doch_kiosk_vymena') $nova = kk_doch_vymena_akce($uid, $V, 'recepce', $nast);
    if ($A === 'doch_kiosk_pin') {
      /* nový PIN: 4 číslice, ne příliš jednoduchý, jiný než dosavadní a než mají ostatní */
      $pn = trim((string) ($V['novy'] ?? ''));
      if (!preg_match('/^\d{4}$/', $pn)) kk_chyba('Nový PIN musí mít přesně 4 číslice.');
      if ($pn === (string) ($V['pin'] ?? '')) kk_chyba('Nový PIN je stejný jako dosavadní.');
      if (kk_doch_pin_slaby($pn)) kk_chyba('Tento PIN je moc jednoduchý (stejné číslice, řada nebo rok). Zvolte jiný.');
      if (kk_doch_pin_obsazeny($pn, $uid)) kk_chyba('Tento PIN už má někdo jiný. Zvolte jiný.');
      $db->prepare("UPDATE kk_users SET pin_hash = ?, pin_sifra = ? WHERE id = ?")->execute([password_hash($pn, PASSWORD_DEFAULT), kk_doch_pin_zasifruj($pn), $uid]);
      $db->prepare("DELETE FROM kk_limity WHERE klic IN (?, ?, ?)")->execute(['dochpin:' . $uid, 'dochpin-den:' . $uid, 'dochpin-zamek:' . $uid]);
      $jmP = kk_doch_jmena()[$uid] ?? $uid;
      kk_doch_zaznam($jmP . ' – změnil(a) si PIN na píchačce', $jmP);
      kk_out(['ok' => true]);
    }
    $o = kk_doch_otevrena($uid);
    kk_out(kk_doch_moje_zadosti($uid, $nast) + ['nova' => $nova, 'ted' => $o ? ['od' => kk_doch_hm($o['prichod'])] + kk_doch_beh_pruh($o, $uid) : null]);

  /* ---------- APLIKACE OBSLUHY: moje směny ---------- */
  /* ---------- APLIKACE OBSLUHY: běžící čas v horní liště ---------- */
  /* ---------- APLIKACE OBSLUHY: rozpis směn jen ke čtení (kdo neeviduje docházku) – kdo kdy slouží, bez poznámek, PINů a mezd ---------- */
  case 'doch_rozpis_tym':
    kk_musi();
    /* ?od=RRRR-MM-DD&dny=7|42 – týden nebo kalendář (jako na píchačce), nejvýš 70 dní od dneška */
    $dnes = date('Y-m-d'); $od = $dnes;
    if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $_GET['od'] ?? '') && strtotime($_GET['od']) && abs(strtotime($_GET['od'] . ' 12:00') - strtotime($dnes . ' 12:00')) <= 70 * 86400) $od = date('Y-m-d', strtotime($_GET['od'] . ' 12:00'));
    $dny = max(1, min(42, (int) ($_GET['dny'] ?? 7)));
    $do = date('Y-m-d', strtotime('+' . $dny . ' days', strtotime($od . ' 12:00')));
    $L = kk_doch_lide(false); $P = []; $pouzite = [];
    foreach (kk_doch_plan($od, $do) as $p) {
      if (!isset($L[$p['uid']]) || !$L[$p['uid']]['aktivni']) continue;
      $P[] = ['uid' => $p['uid'], 'den' => $p['den'], 'od' => $p['od'], 'do' => $p['do'], 'profese' => $p['profese']]; $pouzite[$p['uid']] = 1;
    }
    $lide = [];
    foreach ($L as $u) if (isset($pouzite[$u['id']])) $lide[] = ['id' => $u['id'], 'jmeno' => trim($u['jmeno']), 'foto' => $u['foto']];
    kk_out(['od' => $od, 'dny' => $dny, 'dnes' => $dnes, 'lide' => $lide, 'plan' => $P,
            'profese' => array_map(function ($x) { return ['id' => $x['id'], 'nazev' => $x['nazev'], 'barva' => $x['barva']]; }, array_values(kk_doch_profese()))]);

  case 'doch_ted':
    $ja = kk_musi();
    $o = kk_doch_otevrena($ja['id']);
    kk_out(['ted' => $o ? ['od' => kk_doch_hm($o['prichod']), 'sek' => max(0, time() - strtotime($o['prichod']))] : null, 'nove' => count(kk_doch_vyrizeno($ja['id'], (string) ($_GET['videno'] ?? '')))]);

  case 'doch_moje':
    $ja = kk_musi();
    list($m, $od, $do) = kk_doch_mesic_rozsah($_GET['mesic'] ?? '');
    $smeny = []; $mes = 0;
    foreach (kk_doch_radky($od, $do, $ja['id']) as $r) { $x = kk_doch_ven($r, $nast, true); $smeny[] = $x; if ($x['pocita']) $mes += $x['min']; }
    $po = date('Y-m-d 00:00:00', strtotime('monday this week')); $tyd = 0;
    foreach (kk_doch_radky($po, date('Y-m-d H:i:s', strtotime('+7 days', strtotime($po))), $ja['id']) as $r) if (kk_doch_pocita($r)) $tyd += kk_doch_minuty($r, $nast);
    $o = kk_doch_otevrena($ja['id']);
    $pp = $db->prepare("SELECT pichani_profil OR (? AND eviduje_dochazku) FROM kk_users WHERE id = ?"); $pp->execute([$ja['role'] === 'admin' ? 1 : 0, $ja['id']]);
    $zap = kk_doch_zapomenuta($ja['id']);
    $plan = kk_doch_plan(date('Y-m-d'), date('Y-m-d', strtotime('+15 days')), $ja['id']);
    $MZ = kk_doch_moje_zadosti($ja['id'], $nast);
    /* uzavřené měsíce (výplaty) v okně, kde jde žádat o úpravu – v nich se Upravit čas neukazuje */
    $UZ = []; foreach (array_unique([$m, date('Y-m'), date('Y-m', strtotime('-' . KK_DOCH_ZADOST_DNY . ' days'))]) as $mm) if (kk_doch_uzavreno($mm . '-01')) $UZ[] = $mm;
    kk_out(['vyrizeno' => kk_doch_vyrizeno($ja['id'], (string) ($_GET['videno'] ?? '')), 'uzavreno' => $UZ, 'zadosti' => $MZ['zadosti'], 'zadostDny' => KK_DOCH_ZADOST_DNY, 'vymeny' => kk_doch_moje_vymeny($ja['id'], $nast), 'volno' => kk_doch_moje_volno($ja['id']), 'volnoTypy' => KK_DOCH_VOLNO_TYP, 'volnoHned' => KK_DOCH_VOLNO_HNED, 'mesic' => $m, 'plan' => $plan, 'smeny' => array_reverse($smeny), 'profil' => (bool) (int) $pp->fetchColumn(), 'pauzy' => (bool) $nast['pauzy'],
      'zapomenuto' => $zap && !kk_doch_otevrena($ja['id']) ? ['den' => substr($zap['prichod'], 0, 10), 'prichod' => kk_doch_hm($zap['prichod']), 'navrh' => ($pk = kk_doch_plan_k($ja['id'], $zap['prichod'])) ? substr($pk['do'], 11, 5) : null] : null, 'tyden' => $tyd, 'mesicMin' => $mes,
      'ted' => $o ? ['od' => kk_doch_hm($o['prichod']), 'min' => kk_doch_minuty($o, $nast, true), 'pauza' => $o['_pauza_od'] ? kk_doch_hm($o['_pauza_od']) : null] + kk_doch_beh_pruh($o, $ja['id']) : null]);

  /* volno z vlastního profilu (aplikace obsluhy) – jen kdo eviduje docházku */
  case 'doch_moje_volno':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_musi();
    $s = $db->prepare("SELECT eviduje_dochazku FROM kk_users WHERE id = ?"); $s->execute([$ja['id']]);
    if (!(int) $s->fetchColumn()) kk_chyba('Docházku nemáte zapnutou.', 403);
    kk_limit('dochvolno:' . $ja['id'], 30, 600);
    if (($V['akce'] ?? '') === 'zrus') kk_doch_volno_zrus((int) ($V['id'] ?? 0), $ja['id'], $ja['id'], false);
    else kk_doch_volno_pridej($ja['id'], $V, 'profil', $ja['id'], false);
    kk_out(['ok' => true, 'volno' => kk_doch_moje_volno($ja['id'])]);

  /* výměna směn z vlastního profilu (aplikace obsluhy) */
  case 'doch_moje_vymena':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_musi();
    $s = $db->prepare("SELECT eviduje_dochazku FROM kk_users WHERE id = ?"); $s->execute([$ja['id']]);
    if (!(int) $s->fetchColumn()) kk_chyba('Docházku nemáte zapnutou.', 403);
    kk_limit('dochvym:' . $ja['id'], 30, 600);
    $hl = kk_doch_vymena_akce($ja['id'], $V, 'profil', $nast);
    kk_out(['ok' => true, 'hlaska' => $hl, 'vymeny' => kk_doch_moje_vymeny($ja['id'], $nast)]);

  /* správce: výměny směn – přehled, schválit / zamítnout */
  case 'doch_vymeny':
    $ja = kk_doch_admin();
    if ($POST) {
      if ($ja['role'] !== 'admin') kk_chyba('Výměny schvaluje jen správce.', 403);
      $odp = mb_substr(trim(preg_replace('/\s+/u', ' ', (string) ($V['odpoved'] ?? ''))), 0, 300);
      $v = kk_doch_vymena_vyrid((int) ($V['id'] ?? 0), !empty($V['schvalit']), $odp, $ja);
      kk_out(['ok' => true, 'vymena' => $v, 'pocet' => kk_doch_pocet_kontrol()]);
    }
    kk_doch_vymeny_uklid();
    $jm = kk_doch_jmena();
    $s = $db->prepare("SELECT v.*, p.profese FROM kk_dochazka_vymeny v LEFT JOIN kk_dochazka_plan p ON p.id = v.plan_id WHERE v.stav IN " . KK_DOCH_VYMENA_AKTIVNI . " OR v.vyrizeno_at >= ? ORDER BY v.den, v.od");
    $s->execute([date('Y-m-d H:i:s', strtotime('-14 days'))]);
    kk_out(['vymeny' => array_map(function ($r) use ($jm) { return kk_doch_vymena_ven($r, $jm); }, $s->fetchAll())]);

  /* správce: upozornění na změny rozpisu – náhled, poslat, označit jako oznámené */
  case 'doch_oznameni':
    $ja = kk_doch_admin();
    if ($POST) {
      $uids = isset($V['uids']) && is_array($V['uids']) ? array_values(array_map('strval', $V['uids'])) : null;
      $vys = kk_doch_oznam_posli($uids, ($V['akce'] ?? 'poslat') === 'poslat', $ja['jmeno']);
      kk_out(['ok' => true, 'vysledek' => $vys, 'zmeny' => kk_doch_oznam_ven(kk_doch_oznam_zmeny())]);
    }
    kk_out(['zmeny' => kk_doch_oznam_ven(kk_doch_oznam_zmeny()), 'auto' => ($nast['oznamovat'] ?? 'rucne') === 'auto']);

  /* správce: přehled volna, zadání za někoho, schválení / zamítnutí, zrušení */
  case 'doch_volno':
    $ja = kk_doch_admin();
    if ($POST) {
      $akce = (string) ($V['akce'] ?? '');
      if ($akce === 'pridat') {
        $uid = (string) ($V['uid'] ?? ''); $L = kk_doch_lide(false);
        if (!isset($L[$uid])) kk_chyba('Vyberte, o koho jde.');
        $id = kk_doch_volno_pridej($uid, $V, 'admin', $ja['id'], !kk_doch_vlastni($ja, $uid));
        kk_out(['ok' => true, 'id' => $id]);
      }
      if ($akce === 'zrus') kk_out(['ok' => true, 'volno' => kk_doch_volno_zrus((int) ($V['id'] ?? 0), '', $ja['id'], true)]);
      if ($akce === 'vyridit') {
        if ($ja['role'] !== 'admin') kk_chyba('Volno schvaluje jen správce.', 403);
        $s = $db->prepare("SELECT * FROM kk_dochazka_volno WHERE id = ?"); $s->execute([(int) ($V['id'] ?? 0)]); $r = $s->fetch();
        if (!$r) kk_chyba('Volno neexistuje.', 404);
        if ($r['stav'] !== 'ceka') kk_chyba('Už je vyřízené.', 409);
        $odp = mb_substr(trim(preg_replace('/\s+/u', ' ', (string) ($V['odpoved'] ?? ''))), 0, 300);
        $db->prepare("UPDATE kk_dochazka_volno SET stav = ?, vyridil = ?, odpoved = ?, vyrizeno_at = ? WHERE id = ?")->execute([!empty($V['schvalit']) ? 'schvaleno' : 'zamitnuto', $ja['id'], $odp ?: null, kk_doch_ted(), (int) $r['id']]);
        $s->execute([(int) $r['id']]);
        kk_out(['ok' => true, 'volno' => kk_doch_volno_ven($s->fetch(), kk_doch_jmena()), 'pocet' => kk_doch_pocet_kontrol()]);
      }
      kk_chyba('Neznámá akce.');
    }
    $od = kk_doch_d($_GET['od'] ?? '') ?: date('Y-m-d'); $do = kk_doch_d($_GET['do'] ?? '') ?: date('Y-m-d', strtotime('+60 days'));
    kk_out(['volno' => kk_doch_volno($od, $do), 'typy' => KK_DOCH_VOLNO_TYP]);

  /* ---------- PLNÁ ADMINISTRACE ---------- */
  case 'doch_dnes':
    kk_doch_admin();
    $lide = kk_doch_lide(true); $o = [];
    foreach ($lide as $u) {
      $r = kk_doch_otevrena($u['id']);
      $x = ['id' => $u['id'], 'jmeno' => $u['jmeno'], 'foto' => $u['foto'], 'uvazek' => $u['uvazek'], 'stav' => 'mimo'];
      if ($r) { $x['stav'] = $r['_pauza_od'] ? 'pauza' : 'prace'; $x['od'] = kk_doch_hm($r['prichod']); $x['min'] = kk_doch_minuty($r, $nast, true); $x['zaznam'] = (int) $r['id'];
                if ($r['_pauza_od']) $x['pauzaOd'] = kk_doch_hm($r['_pauza_od']); }
      else {
        $s = $db->prepare("SELECT * FROM kk_dochazka WHERE user_id = ? AND stav <> 'smazano' ORDER BY prichod DESC LIMIT 1"); $s->execute([$u['id']]); $p = $s->fetch();
        if ($p) { $x['posledni'] = ['prichod' => $p['prichod'], 'odchod' => $p['odchod'], 'stav' => $p['stav'], 'id' => (int) $p['id']]; if ($p['stav'] === 'ke_kontrole') $x['stav'] = 'kontrola'; }
      }
      /* dnešní směny člověka (i ukončené) – pro „dnes už odešli“ */
      $x['dnes'] = [];
      foreach (kk_doch_radky(date('Y-m-d 00:00:00'), date('Y-m-d 00:00:00', strtotime('+1 day')), $u['id']) as $q)
        $x['dnes'][] = ['id' => (int) $q['id'], 'od' => kk_doch_hm($q['prichod']), 'do' => $q['odchod'] ? kk_doch_hm($q['odchod']) : null, 'min' => kk_doch_minuty($q, $nast, true), 'stav' => $q['stav']];
      $o[] = $x;
    }
    $dnesMin = 0;
    foreach (kk_doch_radky(date('Y-m-d 00:00:00'), date('Y-m-d 00:00:00', strtotime('+1 day'))) as $r) if ($r['stav'] === 'ok' || $r['stav'] === 'schvaleno') {
      $p = $r['odchod'] ? null : kk_doch_otevrena($r['user_id']); $dnesMin += kk_doch_minuty($p && (int) $p['id'] === (int) $r['id'] ? $p : $r, $nast, true); }
    $dpp = kk_doch_dpp((int) date('Y'), $nast); $dpm = kk_doch_dpp((int) date('Y'), $nast, (int) date('n')); $D = [];
    foreach ($lide as $u) if ($u['uvazek'] === 'DPP') $D[] = ['id' => $u['id'], 'jmeno' => $u['jmeno'], 'min' => $dpp[$u['id']] ?? 0, 'mes' => $dpm[$u['id']] ?? 0];
    usort($D, function ($a, $b) { return $b['min'] - $a['min']; });
    $kk = kk_doch_pocet_kontrol();
    $plan = kk_doch_plan(date('Y-m-d'), date('Y-m-d', strtotime('+1 day')));
    kk_out(['lide' => $o, 'plan' => $plan, 'profese' => kk_doch_profese(), 'tedMin' => (int) date('G') * 60 + (int) date('i'), 'dnesMin' => $dnesMin, 'dpp' => $D, 'kontrola' => $kk, 'zadosti' => kk_doch_zadosti_cekaji(), 'nast' => $nast, 'rok' => (int) date('Y'), 'mes' => (int) date('n'), 'zapomenute' => kk_doch_zapomenute($nast), 'volno' => kk_doch_volno(date('Y-m-d'), date('Y-m-d'))]);

  case 'doch_mesic':
    kk_doch_admin();
    list($m, $od, $do) = kk_doch_mesic_rozsah($_GET['mesic'] ?? '');
    $uid = (string) ($_GET['uid'] ?? '') ?: null;
    $lide = kk_doch_lide(false);
    $R = [];
    foreach (kk_doch_radky($od, $do, $uid) as $r) $R[] = kk_doch_ven($r, $nast);
    $pouzite = array_flip(array_column($R, 'uid'));
    $L = [];
    foreach ($lide as $u) if (($u['eviduje'] && $u['aktivni'] && (!$uid || $u['id'] === $uid)) || isset($pouzite[$u['id']])) { unset($u['maPin']); $L[] = $u; }
    $dpp = kk_doch_dpp((int) substr($m, 0, 4), $nast);
    foreach ($L as &$u) $u['dppRok'] = $dpp[$u['id']] ?? 0; unset($u);
    $kk = kk_doch_pocet_kontrol();
    kk_out(['mesic' => $m, 'lide' => $L, 'zaznamy' => $R, 'nast' => $nast, 'kontrola' => $kk, 'uzaverka' => kk_doch_uzaverka_ven($m), 'konec' => strtotime($do) <= time()]);

  /* ---------- UZÁVĚRKA MĚSÍCE ---------- */
  case 'doch_uzaverka':
    if (!$POST) {
      kk_doch_admin();
      list($m, $od, $do) = kk_doch_mesic_rozsah($_GET['mesic'] ?? '');
      kk_out(['mesic' => $m, 'uzaverka' => kk_doch_uzaverka_ven($m), 'prekazky' => kk_doch_uzaverka_prekazky($m), 'souhrn' => kk_doch_mesic_souhrn($m, $nast), 'konec' => strtotime($do) <= time()]);
    }
    $ja = kk_spravce();
    $m = (string) ($V['mesic'] ?? '');
    if (!preg_match('/^\d{4}-\d{2}$/', $m)) kk_chyba('Neplatný měsíc.');
    list($m, $od, $do) = kk_doch_mesic_rozsah($m);
    $akce = (string) ($V['akce'] ?? ''); $ted = kk_doch_ted(); $u = kk_doch_uzaverka($m);
    if ($akce === 'uzavrit') {
      if (strtotime($do) > time()) kk_chyba('Uzavřít jde až skončený měsíc.');
      if ($u && $u['stav'] === 'uzavreno') kk_chyba('Měsíc už je uzavřený.', 409);
      $P = kk_doch_uzaverka_prekazky($m);
      if ($P) kk_out(['chyba' => 'Nejdřív vyřiďte, co čeká na schválení (' . count($P) . ').', 'prekazky' => $P], 409);
      $sh = kk_doch_mesic_souhrn($m, $nast);
      $db->prepare("INSERT INTO kk_dochazka_uzaverky (mesic, stav, uzavrel, uzavreno_at, souhrn) VALUES (?, 'uzavreno', ?, ?, ?) ON DUPLICATE KEY UPDATE stav = 'uzavreno', uzavrel = VALUES(uzavrel), uzavreno_at = VALUES(uzavreno_at), souhrn = VALUES(souhrn), opravy = 0")
         ->execute([$m, $ja['id'], $ted, json_encode($sh, JSON_UNESCAPED_UNICODE)]);
    } elseif ($akce === 'otevrit') {
      if (!$u || $u['stav'] !== 'uzavreno') kk_chyba('Měsíc není uzavřený.', 409);
      $duvod = mb_substr(trim(preg_replace('/\s+/u', ' ', (string) ($V['duvod'] ?? ''))), 0, 500);
      if ($duvod === '') kk_chyba('Napište, proč měsíc otevíráte.');
      $db->prepare("UPDATE kk_dochazka_uzaverky SET stav = 'otevreno', otevrel = ?, otevreno_at = ?, duvod = ? WHERE mesic = ?")->execute([$ja['id'], $ted, $duvod, $m]);
    } else kk_chyba('Neznámá akce.');
    kk_doch_uzaverka($m, true);
    kk_out(['ok' => true, 'uzaverka' => kk_doch_uzaverka_ven($m)]);

  /* zapomenutý odchod: správce doplní odchod (návrh = konec směny z rozpisu); ke kontrole → rovnou schváleno */
  case 'doch_ukoncit':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_doch_admin();
    $r = kk_doch_radek((int) ($V['id'] ?? 0));
    if (!$r || $r['stav'] === 'smazano') kk_chyba('Záznam neexistuje.', 404);
    if ($r['odchod']) kk_chyba('Směna už má odchod.', 409);
    $odc = kk_doch_dt($V['odchod'] ?? '');
    if (!$odc) kk_chyba('Zadejte čas odchodu.');
    if (strtotime($odc) <= strtotime($r['prichod'])) kk_chyba('Odchod musí být po příchodu.');
    if (strtotime($odc) > time()) kk_chyba('Odchod nemůže být v budoucnosti.');
    if (strtotime($odc) - strtotime($r['prichod']) > 20 * 3600) kk_chyba('Směna nemůže být delší než 20 hodin.');
    if ($opr = kk_doch_hlidej_uzaverku([$r['prichod']], $V, $ja)) kk_doch_hist($r['id'], $ja['id'], null, ['uzaverka' => $opr]);
    $pozn = trim(($r['poznamka'] ? $r['poznamka'] . "\n" : '') . 'Zapomenutý odchod – doplnil(a) ' . $ja['jmeno'] . ' ' . date('j. n. G:i') . (!empty($V['podlePlanu']) ? ' podle rozpisu' : ''));
    $vl = kk_doch_vlastni($ja, $r['user_id']);
    kk_doch_zmen($r['id'], ['odchod' => $odc, 'stav' => $r['stav'] === 'ke_kontrole' && !$vl ? 'schvaleno' : 'ok', 'ke_schvaleni' => $vl ? 1 : 0, 'poznamka' => $pozn], $ja['id']);
    kk_out(['ok' => true, 'min' => kk_doch_minuty(kk_doch_radek($r['id']), $nast)]);

  case 'doch_plan_vs':
    kk_doch_admin();
    list($m, $od, $do) = kk_doch_mesic_rozsah($_GET['mesic'] ?? '');
    /* ?od=RRRR-MM-DD&do=RRRR-MM-DD = libovolné období (týden ve Výkazech), nejvýš 62 dní */
    $tyd = preg_match('/^\d{4}-\d{2}-\d{2}$/', $_GET['od'] ?? '') && preg_match('/^\d{4}-\d{2}-\d{2}$/', $_GET['do'] ?? '') && strtotime($_GET['od']) && strtotime($_GET['do']) && strtotime($_GET['do']) >= strtotime($_GET['od']) && strtotime($_GET['do']) - strtotime($_GET['od']) <= 62 * 86400;
    if ($tyd) { $od = date('Y-m-d', strtotime($_GET['od'])) . ' 00:00:00'; $do = date('Y-m-d', strtotime('+1 day', strtotime($_GET['do']))) . ' 00:00:00'; }
    $L = kk_doch_lide(false); $o = [];
    foreach (kk_doch_plan_vs(substr($od, 0, 10), date('Y-m-d', strtotime('-1 day', strtotime($do))), $nast) as $x) {
      $u = $L[$x['uid']] ?? null; if (!$u) continue;
      $x['jmeno'] = $u['jmeno']; $x['uvazek'] = $u['uvazek']; $x['foto'] = $u['foto']; $o[] = $x;
    }
    kk_out(['mesic' => $m, 'od' => substr($od, 0, 10), 'do' => date('Y-m-d', strtotime('-1 day', strtotime($do))), 'lide' => $o, 'tolerance' => (int) $nast['tolerance']]);

  case 'doch_kontrola':
    kk_doch_admin();
    $lide = kk_doch_lide(false); $o = [];
    foreach ($db->query("SELECT * FROM kk_dochazka WHERE " . KK_DOCH_KE_SCHV . " ORDER BY prichod DESC")->fetchAll() as $r) {
      $x = kk_doch_ven($r, $nast); $x['jmeno'] = $lide[$r['user_id']]['jmeno'] ?? $r['user_id']; $x['doplneno'] = (bool) $r['odchod'] && $r['stav'] === 'ke_kontrole'; $x['probiha'] = !$r['odchod'] && $r['stav'] === 'ok';
      if (!$r['odchod'] && $r['stav'] === 'ke_kontrole' && ($pk = kk_doch_plan_k($r['user_id'], $r['prichod'])) && strtotime($pk['do']) > strtotime($r['prichod'])) $x['navrh'] = $pk['do'];
      $o[] = $x; }
    /* žádosti obsluhy o úpravu: čekající (nejstarší nahoře) + vyřízené za posledních 30 dní */
    $jm = kk_doch_jmena(); $ZC = []; $ZV = [];
    foreach ($db->query("SELECT * FROM kk_dochazka_zadosti WHERE stav = 'ceka' ORDER BY created_at, id")->fetchAll() as $z) $ZC[] = kk_doch_zadost_ven($z, $jm, $nast);
    $s = $db->prepare("SELECT * FROM kk_dochazka_zadosti WHERE stav <> 'ceka' AND vyrizeno_at >= ? ORDER BY vyrizeno_at DESC, id DESC LIMIT 50"); $s->execute([date('Y-m-d H:i:s', strtotime('-30 days'))]);
    foreach ($s->fetchAll() as $z) $ZV[] = kk_doch_zadost_ven($z, $jm, $nast);
    $ja = kk_ja();
    $VC = []; foreach ($db->query("SELECT * FROM kk_dochazka_volno WHERE stav = 'ceka' ORDER BY od, id")->fetchAll() as $r) { $x = kk_doch_volno_ven($r, $jm); $x['smeny'] = array_map(function ($p) { return ['den' => $p['den'], 'od' => $p['od'], 'do' => $p['do']]; }, kk_doch_plan($r['od'], date('Y-m-d', strtotime('+1 day', strtotime($r['do_']))), $r['user_id'])); $VC[] = $x; }
    kk_doch_vymeny_uklid();
    $s = $db->query("SELECT v.*, p.profese FROM kk_dochazka_vymeny v LEFT JOIN kk_dochazka_plan p ON p.id = v.plan_id WHERE v.stav IN " . KK_DOCH_VYMENA_AKTIVNI . " ORDER BY v.stav = 'prevzato' DESC, v.den, v.od");
    $VY = array_map(function ($r) use ($jm) { return kk_doch_vymena_ven($r, $jm); }, $s->fetchAll());
    $ZZ = $db->query("SELECT id, nazev, kdo, zarizeni, created_at FROM kk_dochazka_zar_zadosti WHERE stav = 'ceka' ORDER BY id")->fetchAll();
    kk_out(['zarZadosti' => $ZZ, 'vymeny' => $VY, 'zaznamy' => $o, 'zadosti' => $ZC, 'vyrizene' => $ZV, 'smiSchvalit' => $ja && $ja['role'] === 'admin', 'volno' => $VC, 'volnoDal' => kk_doch_volno(date('Y-m-d'), date('Y-m-d', strtotime('+60 days')), null, ['schvaleno'])]);

  /* počet čekajících věcí pro odznak v menu administrace */
  case 'doch_pocet':
    kk_doch_admin();
    kk_out(['pocet' => kk_doch_pocet_kontrol(), 'zadosti' => kk_doch_zadosti_cekaji()]);

  /* schválit / zamítnout žádost o úpravu – JEN SPRÁVCE */
  case 'doch_zadost_vyrid':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_spravce();
    $z = kk_doch_zadost_vyrid((int) ($V['id'] ?? 0), !empty($V['schvalit']), $ja, (string) ($V['odpoved'] ?? ''));
    kk_out(['ok' => true, 'zadost' => $z, 'pocet' => kk_doch_pocet_kontrol()]);

  case 'doch_zaznam':
    kk_doch_admin();
    $r = kk_doch_radek((int) ($_GET['id'] ?? 0));
    if (!$r) kk_chyba('Záznam neexistuje.', 404);
    $jm = []; foreach ($db->query("SELECT id, jmeno FROM kk_users")->fetchAll() as $u) $jm[$u['id']] = $u['jmeno'];
    $s = $db->prepare("SELECT * FROM kk_dochazka_historie WHERE dochazka_id = ? ORDER BY cas, id"); $s->execute([(int) $r['id']]);
    $h = [];
    foreach ($s->fetchAll() as $x) $h[] = ['cas' => $x['cas'], 'kdo' => $x['user_id'] === 'system' ? 'Systém' : ($jm[$x['user_id']] ?? (string) $x['user_id']),
      'puvodni' => json_decode((string) $x['puvodni'], true), 'nove' => json_decode((string) $x['nove'], true)];
    $o = kk_doch_ven($r, $nast); $o['pauzy'] = $r['pauzy']; $o['jmeno'] = $jm[$r['user_id']] ?? $r['user_id']; $o['historie'] = $h;
    $s = $db->prepare("SELECT * FROM kk_dochazka_zadosti WHERE dochazka_id = ? AND stav = 'ceka' ORDER BY id DESC LIMIT 1"); $s->execute([(int) $r['id']]);
    $zc = $s->fetch(); $o['zadost'] = $zc ? kk_doch_zadost_ven($zc, $jm, $nast) : null;
    $uz = kk_doch_uzavreno($r['prichod']); $o['uzavreno'] = $uz ? kk_doch_mesic_txt($uz['mesic']) : null;
    kk_out(['zaznam' => $o]);

  case 'doch_uloz':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_doch_admin();
    $id = (int) ($V['id'] ?? 0);
    $pri = kk_doch_dt($V['prichod'] ?? ''); $odc = ($V['odchod'] ?? '') === '' || ($V['odchod'] ?? null) === null ? null : kk_doch_dt($V['odchod']);
    if (!$pri) kk_chyba('Zadejte příchod.');
    if (($V['odchod'] ?? '') !== '' && ($V['odchod'] ?? null) !== null && !$odc) kk_chyba('Neplatný odchod.');
    if ($odc && strtotime($odc) <= strtotime($pri)) kk_chyba('Odchod musí být po příchodu.');
    $pauzy = [];
    foreach ((array) ($V['pauzy'] ?? []) as $p) {
      $a = kk_doch_dt($p['zacatek'] ?? ''); $b = kk_doch_dt($p['konec'] ?? '');
      if (!$a || !$b) continue;
      if (strtotime($b) <= strtotime($a)) kk_chyba('Konec pauzy musí být po začátku.');
      if (strtotime($a) < strtotime($pri) || ($odc && strtotime($b) > strtotime($odc))) kk_chyba('Pauza musí být uvnitř směny.');
      $pauzy[] = [$a, $b];
    }
    $pozn = mb_substr(trim((string) ($V['poznamka'] ?? '')), 0, 2000);
    $stav = !empty($V['schvalit']) ? ($odc ? 'schvaleno' : null) : null;
    if (!empty($V['schvalit']) && !$odc) kk_chyba('Bez odchodu nejde schválit.');
    /* ručně zapsaný čas, který se liší od aktuálního → ke schválení */
    $keSchv = !empty($V['keSchvaleni']) && empty($V['schvalit']) ? 1 : 0;
    $r0 = $id ? kk_doch_radek($id) : null;
    $vlastni = kk_doch_vlastni($ja, $r0 ? $r0['user_id'] : ($V['uid'] ?? ''));
    if ($vlastni && !empty($V['schvalit'])) kk_chyba('Vlastní docházku schvaluje správce.', 403);
    if ($vlastni) $keSchv = 1;
    $opr = kk_doch_hlidej_uzaverku([$pri, $r0 ? $r0['prichod'] : null], $V, $ja);
    $db->beginTransaction();
    if (!$id) {
      $uid = (string) ($V['uid'] ?? '');
      if (!isset(kk_doch_lide(false)[$uid])) { $db->rollBack(); kk_chyba('Vyberte člověka.'); }
      $ted = kk_doch_ted();
      $db->prepare("INSERT INTO kk_dochazka (user_id, prichod, odchod, stav, zdroj, poznamka, ke_schvaleni, created_at, updated_at) VALUES (?, ?, ?, ?, 'admin', ?, ?, ?, ?)")
         ->execute([$uid, $pri, $odc, $stav ?: 'ok', $pozn ?: null, $keSchv, $ted, $ted]);
      $id = (int) $db->lastInsertId();
      $ins = $db->prepare("INSERT INTO kk_dochazka_pauzy (dochazka_id, zacatek, konec) VALUES (?, ?, ?)");
      foreach ($pauzy as $p) $ins->execute([$id, $p[0], $p[1]]);
      $db->prepare("UPDATE kk_dochazka SET pauza_min = ? WHERE id = ?")->execute([kk_doch_prepocti_pauzy($id), $id]);
      kk_doch_hist($id, $ja['id'], null, kk_doch_snimek(kk_doch_radek($id)));
    } else {
      $r = kk_doch_radek($id);
      if (!$r) { $db->rollBack(); kk_chyba('Záznam neexistuje.', 404); }
      $pred = kk_doch_snimek($r);
      $db->prepare("DELETE FROM kk_dochazka_pauzy WHERE dochazka_id = ?")->execute([$id]);
      $ins = $db->prepare("INSERT INTO kk_dochazka_pauzy (dochazka_id, zacatek, konec) VALUES (?, ?, ?)");
      foreach ($pauzy as $p) $ins->execute([$id, $p[0], $p[1]]);
      /* otevřená směna zůstane otevřená; ručně opravená směna ke kontrole s odchodem se uloží jako ok, „Uložit a schválit“ = schváleno */
      $novyStav = $stav ?: ($r['stav'] === 'ke_kontrole' && !$odc ? 'ke_kontrole' : ($r['stav'] === 'schvaleno' ? ($vlastni ? 'ok' : 'schvaleno') : ($r['stav'] === 'ke_kontrole' ? 'ke_kontrole' : 'ok')));
      $ks = $stav ? 0 : ($keSchv ? 1 : (int) $r['ke_schvaleni']);
      $db->prepare("UPDATE kk_dochazka SET prichod = ?, odchod = ?, pauza_min = ?, stav = ?, poznamka = ?, ke_schvaleni = ?, updated_at = ? WHERE id = ?")
         ->execute([$pri, $odc, kk_doch_prepocti_pauzy($id), $novyStav, $pozn ?: null, $ks, kk_doch_ted(), $id]);
      kk_doch_hist($id, $ja['id'], $pred, kk_doch_snimek(kk_doch_radek($id)));
    }
    if ($opr) kk_doch_hist($id, $ja['id'], null, ['uzaverka' => $opr]);
    $db->commit();
    kk_out(['ok' => true, 'id' => $id]);

  case 'doch_schval':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_doch_admin();
    $r = kk_doch_radek((int) ($V['id'] ?? 0));
    if (!$r) kk_chyba('Záznam neexistuje.', 404);
    if (kk_doch_vlastni($ja, $r['user_id'])) kk_chyba('Vlastní docházku schvaluje správce.', 403);
    if ($opr = kk_doch_hlidej_uzaverku([$r['prichod']], $V, $ja)) kk_doch_hist($r['id'], $ja['id'], null, ['uzaverka' => $opr]);
    /* ručně zapsaný příchod probíhající směny: jen potvrdit čas, směna běží dál */
    if (!$r['odchod'] && $r['stav'] === 'ok' && (int) $r['ke_schvaleni']) { kk_doch_zmen($r['id'], ['ke_schvaleni' => 0], $ja['id']); kk_out(['ok' => true]); }
    if (!$r['odchod']) kk_chyba('Směna nemá odchod – doplňte ho přes Upravit.');
    kk_doch_zmen($r['id'], ['stav' => 'schvaleno', 'ke_schvaleni' => 0], $ja['id']);
    kk_out(['ok' => true]);

  case 'doch_smaz':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_doch_admin();
    $r = kk_doch_radek((int) ($V['id'] ?? 0));
    if (!$r) kk_chyba('Záznam neexistuje.', 404);
    /* záznam se nemaže úplně: zůstane v historii jako smazaný (stav „smazano“ se do hodin nepočítá a nezobrazuje) */
    if ($opr = kk_doch_hlidej_uzaverku([$r['prichod']], $V, $ja)) kk_doch_hist($r['id'], $ja['id'], null, ['uzaverka' => $opr]);
    kk_doch_zmen($r['id'], ['stav' => 'smazano'], $ja['id']);
    kk_out(['ok' => true]);

  case 'doch_nast':
    if ($POST) {
      kk_spravce();
      $n = $nast;
      foreach (['penize'] as $k) if (isset($V[$k])) $n[$k] = (bool) $V[$k];
      if (isset($V['uzavreni'])) { if (!preg_match('/^([01]?\d|2[0-3]):[0-5]\d$/', (string) $V['uzavreni'])) kk_chyba('Neplatný čas uzavření.'); $n['uzavreni'] = (string) $V['uzavreni']; }
      if (isset($V['tolerance'])) { $x = $V['tolerance']; if (!is_numeric($x) || (int) $x != $x || $x < 0 || $x > 120) kk_chyba('Tolerance pozdního příchodu: celé číslo minut od 0 do 120.'); $n['tolerance'] = (int) $x; }
      /* hlídání rozpisu */
      $cel = function ($k, $max, $txt) use ($V) { $x = $V[$k]; if (!is_numeric($x) || (int) $x != $x || $x < 0 || $x > $max) kk_chyba($txt . ': celé číslo od 0 do ' . $max . '.'); return (int) $x; };
      foreach (['hlidatDpp', 'hlidatPrekryv', 'zapomenutyMail'] as $k) if (isset($V[$k])) $n[$k] = (bool) $V[$k];
      if (isset($V['oznamovat'])) $n['oznamovat'] = $V['oznamovat'] === 'auto' ? 'auto' : 'rucne';
      if (isset($V['zapomenutyPo'])) $n['zapomenutyPo'] = $cel('zapomenutyPo', 600, 'Zapomenutý odchod – minut po konci směny');
      if (isset($V['odpocinek'])) $n['odpocinek'] = $cel('odpocinek', 24, 'Odpočinek mezi směnami');
      if (isset($V['rusnyPrijezdy'])) $n['rusnyPrijezdy'] = $cel('rusnyPrijezdy', 999, 'Velký provoz – příjezdy a odjezdy');
      if (isset($V['rusnyLode'])) $n['rusnyLode'] = $cel('rusnyLode', 999, 'Velký provoz – lodě');
      if (isset($V['obsazeni'])) { $M = kk_doch_profese_mapa(); $o = [];
        foreach ((array) $V['obsazeni'] as $k => $x) { if (!isset($M[$k])) continue; if (!is_numeric($x) || (int) $x != $x || $x < 0 || $x > 99) kk_chyba('Minimum lidí: celé číslo od 0 do 99.'); if ((int) $x) $o[$k] = (int) $x; }
        $n['obsazeni'] = $o; }
      if (isset($V['narokDovolene'])) $n['narokDovolene'] = $cel('narokDovolene', 60, 'Nárok na dovolenou – dnů za rok');
      if (isset($V['ucetniEmail'])) { $em = trim((string) $V['ucetniEmail']); if ($em !== '' && !filter_var($em, FILTER_VALIDATE_EMAIL)) kk_chyba('E-mail účetní nevypadá správně.'); $n['ucetniEmail'] = mb_substr($em, 0, 120); }
      if (isset($V['zaokrouhleni'])) $n['zaokrouhleni'] = in_array((int) $V['zaokrouhleni'], [0, 5, 15], true) ? (int) $V['zaokrouhleni'] : 0;
      /* limit DPP: roční hodiny, varování od (h), měsíční limit (h, 0 = bez) */
      if (isset($V['dppLimit']) || isset($V['dppVarovani']) || isset($V['dppMesic'])) {
        $cis = function ($k, $max) use ($V, $n) { if (!isset($V[$k])) return (int) $n[$k]; $x = $V[$k];
          if (!is_numeric($x) || (int) $x != $x || $x < 0 || $x > $max) kk_chyba('Limit DPP: zadejte celé číslo hodin od 0 do ' . $max . '.'); return (int) $x; };
        $lim = $cis('dppLimit', 2000); $var = $cis('dppVarovani', 2000); $mes = $cis('dppMesic', 744);
        if ($lim < 1) kk_chyba('Roční limit DPP musí být aspoň 1 hodina.');
        if ($var > $lim) kk_chyba('Varování musí přijít dřív než limit (nejvýš ' . $lim . ' h).');
        if ($mes > $lim) kk_chyba('Měsíční limit nemůže být vyšší než roční (' . $lim . ' h).');
        $n['dppLimit'] = $lim; $n['dppVarovani'] = $var; $n['dppMesic'] = $mes;
      }
      $db->prepare("REPLACE INTO kk_meta (k, v) VALUES ('dochazka_nast', ?)")->execute([json_encode($n)]);
      $nast = $n;
    } else kk_doch_admin();
    $z = [];
    foreach ($db->query("SELECT id, nazev, vytvoril, user_id, created_at, posledni FROM kk_dochazka_zarizeni ORDER BY id")->fetchAll() as $x) $z[] = $x;
    $tento = kk_doch_zarizeni();
    kk_out(['nast' => $nast, 'zarizeni' => $z, 'tentoId' => $tento ? (int) $tento['id'] : null, 'profese' => kk_doch_profese(), 'profesePouziti' => kk_doch_profese_pouziti(), 'sablony' => kk_doch_sablony()]);

  case 'doch_zarizeni_smaz':
    if (!$POST) kk_chyba('POST', 405);
    kk_spravce();
    $db->prepare("DELETE FROM kk_dochazka_zarizeni WHERE id = ?")->execute([(int) ($V['id'] ?? 0)]);
    kk_out(['ok' => true]);

  /* ---------- profese u směn (seznam spravuje jen správce) ---------- */
  case 'doch_profese':
    if (!$POST) { kk_doch_admin(); kk_out(['profese' => kk_doch_profese(), 'pouziti' => kk_doch_profese_pouziti()]); }
    kk_spravce();
    $stare = kk_doch_profese_mapa(); $nove = []; $ids = [];
    foreach ((array) ($V['profese'] ?? []) as $x) {
      $nazev = mb_substr(trim((string) ($x['nazev'] ?? '')), 0, 40);
      if ($nazev === '') kk_chyba('Každá profese musí mít název.');
      $barva = preg_match('/^#[0-9A-Fa-f]{6}$/', (string) ($x['barva'] ?? '')) ? strtoupper($x['barva']) : '#33475B';
      $id = (string) ($x['id'] ?? '');
      if (!isset($stare[$id])) {   /* nová: id z názvu bez diakritiky */
        $z = strtolower(trim(preg_replace('/[^a-z0-9]+/i', '-', iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $nazev) ?: ''), '-')) ?: 'profese';
        $z = substr($z, 0, 30); $id = $z; for ($i = 2; isset($ids[$id]) || isset($stare[$id]); $i++) $id = $z . '-' . $i;
      }
      if (isset($ids[$id])) continue;
      $ids[$id] = 1; $nove[] = ['id' => $id, 'nazev' => $nazev, 'barva' => $barva];
    }
    if (!$nove) kk_chyba('Nechte aspoň jednu profesi.');
    if (count($nove) > 40) kk_chyba('Nejvýš 40 profesí.');
    /* odebraná profese: u směn zůstane její název jako poznámka */
    $u = $db->prepare("UPDATE kk_dochazka_plan SET poznamka = COALESCE(NULLIF(poznamka, ''), ?), profese = NULL WHERE profese = ?");
    foreach ($stare as $id => $p) if (!isset($ids[$id])) $u->execute([$p['nazev'], $id]);
    $db->prepare("REPLACE INTO kk_meta (k, v) VALUES ('dochazka_profese', ?)")->execute([json_encode($nove, JSON_UNESCAPED_UNICODE)]);
    kk_out(['ok' => true, 'profese' => $nove, 'pouziti' => kk_doch_profese_pouziti()]);

  /* ---------- šablony směn (rozpis je používá, mění jen správce) ---------- */
  case 'doch_sablony':
    if (!$POST) { kk_doch_admin(); kk_out(['sablony' => kk_doch_sablony()]); }
    kk_spravce();
    $M = kk_doch_profese_mapa(); $nove = []; $ids = [];
    foreach ((array) ($V['sablony'] ?? []) as $x) {
      $nazev = mb_substr(trim((string) ($x['nazev'] ?? '')), 0, 40);
      if ($nazev === '') kk_chyba('Každá šablona musí mít název.');
      $od = kk_doch_hm_ok((string) ($x['od'] ?? '')); $do = kk_doch_hm_ok((string) ($x['do'] ?? ''));
      if (!$od || !$do) kk_chyba('Šablona „' . $nazev . '“: zadejte začátek a konec.');
      if ($od === $do) kk_chyba('Šablona „' . $nazev . '“: začátek a konec nesmí být stejné.');
      $pr = (string) ($x['profese'] ?? ''); if ($pr !== '' && !isset($M[$pr])) kk_chyba('Šablona „' . $nazev . '“: neznámá profese.');
      $barva = preg_match('/^#[0-9A-Fa-f]{6}$/', (string) ($x['barva'] ?? '')) ? strtoupper($x['barva']) : '#33475B';
      $id = preg_replace('/[^a-z0-9-]/', '', (string) ($x['id'] ?? ''));
      if ($id === '' || isset($ids[$id])) { $z = strtolower(trim(preg_replace('/[^a-z0-9]+/i', '-', iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $nazev) ?: ''), '-')) ?: 'sablona';
        $z = substr($z, 0, 30); $id = $z; for ($i = 2; isset($ids[$id]); $i++) $id = $z . '-' . $i; }
      $ids[$id] = 1;
      $nove[] = ['id' => $id, 'nazev' => $nazev, 'od' => date('G:i', strtotime($od)), 'do' => date('G:i', strtotime($do)), 'profese' => $pr !== '' ? $pr : null, 'barva' => $barva];
    }
    if (count($nove) > 30) kk_chyba('Nejvýš 30 šablon.');
    $db->prepare("REPLACE INTO kk_meta (k, v) VALUES ('dochazka_sablony', ?)")->execute([json_encode($nove, JSON_UNESCAPED_UNICODE)]);
    kk_out(['ok' => true, 'sablony' => kk_doch_sablony()]);

  /* ---------- ROZPIS SMĚN ---------- */
  case 'doch_plan':
    kk_doch_admin();
    $od = preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) ($_GET['od'] ?? '')) ? $_GET['od'] : date('Y-m-d', strtotime('monday this week'));
    $dny = max(1, min(42, (int) ($_GET['dny'] ?? 7)));
    $do = date('Y-m-d', strtotime("+$dny days", strtotime($od)));
    $P = kk_doch_plan($od, $do);
    $R = []; foreach (kk_doch_radky("$od 00:00:00", "$do 00:00:00") as $r) $R[] = kk_doch_ven($r, $nast, true);
    $pouzite = array_flip(array_merge(array_column($P, 'uid'), array_column($R, 'uid')));
    $L = [];
    foreach (kk_doch_lide(false) as $u) if (($u['eviduje'] && $u['aktivni']) || isset($pouzite[$u['id']])) { unset($u['maPin']); $L[] = $u; }
    $stred = strtotime('+' . intdiv($dny - 1, 2) . ' days', strtotime($od));
    $rok = (int) date('Y', $stred); $mes = (int) date('n', $stred); $dp = kk_doch_dpp($rok, $nast); $dm = kk_doch_dpp($rok, $nast, $mes); $D = [];
    foreach (kk_doch_lide(true) as $u) if ($u['uvazek'] === 'DPP') $D[] = ['id' => $u['id'], 'jmeno' => $u['jmeno'], 'min' => $dp[$u['id']] ?? 0, 'mes' => $dm[$u['id']] ?? 0];
    usort($D, function ($a, $b) { return $b['min'] - $a['min']; });
    kk_out(['od' => $od, 'dny' => $dny, 'lide' => $L, 'plan' => $P, 'zaznamy' => $R, 'nast' => $nast, 'dpp' => $D, 'rok' => $rok, 'mes' => $mes, 'profese' => kk_doch_profese(), 'sablony' => kk_doch_sablony(), 'konflikty' => kk_doch_konflikty($od, $do, $nast), 'volno' => kk_doch_volno($od, date('Y-m-d', strtotime('-1 day', strtotime($do)))), 'volnoTypy' => KK_DOCH_VOLNO_TYP,
      'vymeny' => kk_doch_plan_vymeny(), 'oznamit' => count(kk_doch_oznam_zmeny())]);

  case 'doch_plan_uloz':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_doch_admin();
    $id = (int) ($V['id'] ?? 0);
    $pozn = mb_substr(trim((string) ($V['poznamka'] ?? '')), 0, 190) ?: null;
    $prof = kk_doch_profese_ok($V['profese'] ?? '');
    $ted = kk_doch_ted();
    /* jednotlivé směny: [{den, od, do}] – každý den může mít jiný čas (starší tvar: dny + společné od/do) */
    $S = [];
    if (!$id && isset($V['smeny']) && is_array($V['smeny'])) {
      /* každá směna může mít i vlastní profesi (z šablony vybrané při přidání dne) */
      foreach ($V['smeny'] as $x) $S[] = [(string) ($x['den'] ?? ''), (string) ($x['od'] ?? ''), (string) ($x['do'] ?? ''), array_key_exists('profese', (array) $x) ? kk_doch_profese_ok($x['profese']) : $prof];
    } else {
      foreach ($id ? [''] : (array) ($V['dny'] ?? []) as $d) $S[] = [(string) $d, (string) ($V['od'] ?? ''), (string) ($V['do'] ?? ''), $prof];
    }
    foreach ($S as &$x) {
      $x[1] = kk_doch_hm_ok($x[1]); $x[2] = kk_doch_hm_ok($x[2]);
      if (!$x[1] || !$x[2]) kk_chyba('Zadejte začátek a konec směny' . ($x[0] ? ' (' . date('j. n.', strtotime($x[0])) . ')' : '') . '.');
      if ($x[1] === $x[2]) kk_chyba('Začátek a konec směny nesmí být stejné.');
      if (!$id && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $x[0])) kk_chyba('Neplatný den.');
    } unset($x);
    if ($id) {
      $db->prepare("UPDATE kk_dochazka_plan SET od = ?, do_ = ?, poznamka = ?, profese = ?, updated_at = ? WHERE id = ?")->execute([$S[0][1], $S[0][2], $pozn, $prof, $ted, $id]);
      kk_out(['ok' => true]);
    }
    $uid = (string) ($V['uid'] ?? '');
    if (!kk_uzivatel($uid)) kk_chyba('Vyberte, o koho jde.');
    if (!$S) kk_chyba('Vyberte aspoň jeden den.');
    if (count($S) > 62) kk_chyba('Najednou nejvýš 62 dní.');
    $ins = $db->prepare("INSERT INTO kk_dochazka_plan (user_id, den, od, do_, poznamka, profese, vytvoril, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
    $je = $db->prepare("SELECT COUNT(*) FROM kk_dochazka_plan WHERE user_id = ? AND den = ? AND od = ?");
    $n = 0; $pres = 0;
    foreach ($S as $x) { $je->execute([$uid, $x[0], $x[1]]); if ((int) $je->fetchColumn()) { $pres++; continue; } $ins->execute([$uid, $x[0], $x[1], $x[2], $pozn, $x[3], $ja['id'], $ted, $ted]); $n++; }
    if (!$n) kk_chyba(count($S) > 1 ? 'Tyto směny už v rozpisu jsou.' : 'Tuto směnu už v rozpisu má.');
    kk_out(['ok' => true, 'pocet' => $n, 'preskoceno' => $pres]);

  case 'doch_plan_smaz':
    if (!$POST) kk_chyba('POST', 405);
    kk_doch_admin();
    /* hromadně: směny vybraných lidí v rozsahu dnů od–do (rozpis; odpracovaná docházka se nemění) */
    if (isset($V['lide'])) {
      $od = kk_doch_d($V['od'] ?? ''); $do = kk_doch_d($V['do'] ?? '');
      if (!$od || !$do || $do < $od || strtotime($do) - strtotime($od) > 62 * 86400) kk_chyba('Neplatné období.');
      $ids = array_values(array_unique(array_filter(array_map('strval', (array) $V['lide']))));
      if (!$ids) kk_chyba('Vyberte aspoň jednoho člověka.');
      $in = implode(',', array_fill(0, count($ids), '?'));
      $dnyQ = ''; $par = [$od, $do];
      if (isset($V['dny'])) {   /* jen vybrané dny (data v rozsahu od–do) */
        $dd = array_values(array_unique(array_filter(array_map('kk_doch_d', (array) $V['dny']), function ($x) use ($od, $do) { return $x && $x >= $od && $x <= $do; })));
        if (!$dd) kk_chyba('Vyberte aspoň jeden den.');
        $dnyQ = ' AND den IN (' . implode(',', array_fill(0, count($dd), '?')) . ')'; $par = array_merge($par, $dd);
      }
      $st = $db->prepare("DELETE FROM kk_dochazka_plan WHERE den >= ? AND den <= ? AND user_id IN ($in)$dnyQ"); $st->execute(array_merge($par, $ids));
      kk_out(['ok' => true, 'pocet' => $st->rowCount()]);
    }
    $db->prepare("DELETE FROM kk_dochazka_plan WHERE id = ?")->execute([(int) ($V['id'] ?? 0)]);
    kk_out(['ok' => true]);

  /* ---------- sdílení rozpisu: odkazy bez přihlášení ----------
     user_id = jeden člověk (jen jeho směny), NULL = celý tým (jména, časy a profese – bez PINů, mezd, úvazků, poznámek a docházky) */
  case 'doch_sdileni':
    $ja = kk_doch_admin();
    if ($POST) {
      $akce = (string) ($V['akce'] ?? '');
      if ($akce === 'zrus') { $db->prepare("UPDATE kk_dochazka_sdileni SET zruseno_at = ? WHERE id = ? AND zruseno_at IS NULL")->execute([kk_doch_ted(), (int) ($V['id'] ?? 0)]); }
      elseif ($akce === 'novy') {
        $uid = (string) ($V['uid'] ?? '');
        if ($uid !== '') { $L = kk_doch_lide(false); if (!isset($L[$uid]) || !$L[$uid]['aktivni']) kk_chyba('Neznámý člověk.'); }
        $s = $db->prepare("SELECT id FROM kk_dochazka_sdileni WHERE zruseno_at IS NULL AND " . ($uid !== '' ? "user_id = ?" : "user_id IS NULL")); $s->execute($uid !== '' ? [$uid] : []);
        if (!$s->fetchColumn()) $db->prepare("INSERT INTO kk_dochazka_sdileni (token, user_id, vytvoril, created_at) VALUES (?, ?, ?, ?)")->execute([bin2hex(random_bytes(32)), $uid !== '' ? $uid : null, $ja['id'], kk_doch_ted()]);
      } elseif ($akce === 'poslat') {
        /* pošle vybraným lidem e-mailem odkaz na rozpis (osobní = jen jejich směny, tym = rozpis celého týmu); chybějící osobní odkaz se vytvoří */
        $base = (string) ($V['base'] ?? ''); if (!preg_match('~^https?://[^\s"<>]+/dochazka/rozpis\.html$~', $base)) kk_chyba('Neplatná adresa rozpisu.');
        $tym = ($V['typ'] ?? 'osobni') === 'tym'; $uids = is_array($V['uids'] ?? null) ? array_values(array_unique(array_map('strval', $V['uids']))) : [];
        if (!$uids) kk_chyba('Vyberte, komu rozpis poslat.');
        $L = kk_doch_lide(false); $K = []; foreach ($db->query("SELECT id, email FROM kk_users")->fetchAll() as $r) $K[$r['id']] = $r['email'];
        $tok = function ($uid) use ($db, $ja) {
          $s = $db->prepare("SELECT token FROM kk_dochazka_sdileni WHERE zruseno_at IS NULL AND " . ($uid !== '' ? "user_id = ?" : "user_id IS NULL")); $s->execute($uid !== '' ? [$uid] : []);
          $t = $s->fetchColumn();
          if (!$t) { $t = bin2hex(random_bytes(32)); $db->prepare("INSERT INTO kk_dochazka_sdileni (token, user_id, vytvoril, created_at) VALUES (?, ?, ?, ?)")->execute([$t, $uid !== '' ? $uid : null, $ja['id'], kk_doch_ted()]); }
          return $t; };
        $vys = ['email' => 0, 'bez' => [], 'chyby' => []]; $kom = [];
        foreach ($uids as $uid) {
          if (!isset($L[$uid]) || !$L[$uid]['aktivni']) continue;
          $jmn = $L[$uid]['jmeno']; $em = filter_var((string) ($K[$uid] ?? ''), FILTER_VALIDATE_EMAIL) ? $K[$uid] : '';
          if (!$em) { $vys['bez'][] = $jmn; continue; }
          $url = $base . '?t=' . $tok($tym ? '' : $uid);
          $txt = 'Dobrý den, ' . $jmn . ",\n\n" . ($tym ? 'tady je rozpis směn celého týmu' : 'tady je váš rozpis směn') . ":\n" . $url . "\n\nOdkaz funguje bez přihlášení, stačí ho otevřít v telefonu. Rozpis se v něm sám aktualizuje.\nKemp Krumlov";
          $html = '<p>Dobrý den, ' . htmlspecialchars($jmn) . ',</p><p>' . ($tym ? 'tady je rozpis směn celého týmu' : 'tady je váš rozpis směn') . ':</p><p><a href="' . htmlspecialchars($url) . '">' . htmlspecialchars($url) . '</a></p><p>Odkaz funguje bez přihlášení, stačí ho otevřít v telefonu. Rozpis se v něm sám aktualizuje.<br>Kemp Krumlov</p>';
          try { kk_mail($em, 'Rozpis směn', $html, $txt); $vys['email']++; $kom[] = $jmn; } catch (Throwable $e) { $vys['chyby'][] = $jmn . ': e-mail se nepodařilo poslat'; }
        }
        if ($kom) kk_doch_zaznam('Rozpis směn – odkaz poslán e-mailem (' . ($tym ? 'celý tým' : 'osobní') . '): ' . implode(', ', $kom), $ja['jmeno'] ?? '');
        $posl = $vys;
      } else kk_chyba('Neznámá akce.');
    }
    $jm = kk_doch_jmena(); $o = [];
    foreach ($db->query("SELECT * FROM kk_dochazka_sdileni WHERE zruseno_at IS NULL ORDER BY user_id IS NOT NULL, id")->fetchAll() as $r)
      $o[] = ['id' => (int) $r['id'], 'token' => $r['token'], 'uid' => $r['user_id'], 'jmeno' => $r['user_id'] ? ($jm[$r['user_id']] ?? $r['user_id']) : null,
              'vytvoril' => $jm[$r['vytvoril']] ?? '', 'vytvoreno' => $r['created_at'], 'posledni' => $r['posledni']];
    $kont = []; foreach ($db->query("SELECT id, email FROM kk_users")->fetchAll() as $r) if (filter_var((string) $r['email'], FILTER_VALIDATE_EMAIL)) $kont[$r['id']] = $r['email'];
    kk_out(['odkazy' => $o, 'kontakty' => $kont] + (isset($posl) ? ['vysledek' => $posl] : []));

  case 'doch_rozpis_sdil':
    /* veřejné: rozpis podle odkazu (bez přihlášení) – jen čtení */
    kk_limit('dochsdil:' . kk_ip(), 120, 600);
    $tok = (string) ($_GET['t'] ?? '');
    if (!preg_match('/^[a-f0-9]{64}$/', $tok)) kk_chyba('Odkaz není platný.', 404);
    $s = $db->prepare("SELECT * FROM kk_dochazka_sdileni WHERE token = ? AND zruseno_at IS NULL"); $s->execute([$tok]); $sd = $s->fetch();
    if (!$sd) kk_chyba('Odkaz už neplatí. Požádejte vedoucího o nový.', 404);
    $L = kk_doch_lide(false);
    if ($sd['user_id'] && (!isset($L[$sd['user_id']]) || !$L[$sd['user_id']]['aktivni'])) kk_chyba('Odkaz už neplatí. Požádejte vedoucího o nový.', 404);
    $db->prepare("UPDATE kk_dochazka_sdileni SET posledni = ? WHERE id = ?")->execute([kk_doch_ted(), (int) $sd['id']]);
    $tyd = max(-4, min(8, (int) ($_GET['tyden'] ?? 0)));
    $od = date('Y-m-d', strtotime(($tyd >= 0 ? '+' : '') . (7 * $tyd) . ' days', strtotime('monday this week')));
    $do = date('Y-m-d', strtotime('+14 days', strtotime($od)));
    $sm = [];
    foreach (kk_doch_plan($od, $do, $sd['user_id'] ?: null) as $p) {
      if (!isset($L[$p['uid']])) continue;
      $x = ['den' => $p['den'], 'od' => $p['od'], 'do' => $p['do'], 'min' => $p['min'], 'profese' => $p['profeseNazev'], 'barva' => $p['barva']];
      if ($sd['user_id']) $x['pozn'] = $p['pozn'];   /* poznámku vidí jen ten, komu směna patří */
      else $x['kdo'] = trim($L[$p['uid']]['jmeno']);
      $sm[] = $x;
    }
    kk_out(['typ' => $sd['user_id'] ? 'osoba' : 'tym', 'jmeno' => $sd['user_id'] ? trim($L[$sd['user_id']]['jmeno']) : null,
            'od' => $od, 'do' => $do, 'tyden' => $tyd, 'smeny' => $sm, 'dnes' => date('Y-m-d')]);

  case 'doch_plan_presun':
    /* přetažení směny myší: přesun (nebo kopie) na jiného člověka / jiný den, čas a profese zůstávají */
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_doch_admin();
    $s = $db->prepare("SELECT * FROM kk_dochazka_plan WHERE id = ?"); $s->execute([(int) ($V['id'] ?? 0)]); $r = $s->fetch();
    if (!$r) kk_chyba('Směna v rozpisu už neexistuje.', 404);
    $uid = (string) ($V['uid'] ?? ''); $den = (string) ($V['den'] ?? '');
    if (!kk_uzivatel($uid)) kk_chyba('Neznámý člověk.');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $den) || !strtotime($den)) kk_chyba('Neplatný den.');
    $kopie = !empty($V['kopie']);
    if (!$kopie && $uid === $r['user_id'] && $den === $r['den']) kk_out(['ok' => true, 'id' => (int) $r['id']]);
    $je = $db->prepare("SELECT COUNT(*) FROM kk_dochazka_plan WHERE user_id = ? AND den = ? AND od = ? AND id <> ?"); $je->execute([$uid, $den, $r['od'], (int) $r['id']]);
    if ((int) $je->fetchColumn()) kk_chyba('Tento den už má směnu se stejným začátkem.');
    $ted = kk_doch_ted();
    if ($kopie) {
      $db->prepare("INSERT INTO kk_dochazka_plan (user_id, den, od, do_, poznamka, profese, vytvoril, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
         ->execute([$uid, $den, $r['od'], $r['do_'], $r['poznamka'], $r['profese'] ?? null, $ja['id'], $ted, $ted]);
      kk_out(['ok' => true, 'id' => (int) $db->lastInsertId()]);
    }
    $db->prepare("UPDATE kk_dochazka_plan SET user_id = ?, den = ?, updated_at = ? WHERE id = ?")->execute([$uid, $den, $ted, (int) $r['id']]);
    kk_out(['ok' => true, 'id' => (int) $r['id']]);

  case 'doch_plan_kopie':
    /* zkopíruje rozpis jednoho týdne do jiného; co už v cílovém týdnu stejně je, se nezdvojí */
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_doch_admin();
    $z = (string) ($V['z'] ?? ''); $na = (string) ($V['na'] ?? '');
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $z) || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $na)) kk_chyba('Neplatný týden.');
    /* tydnu: do kolika týdnů za sebou kopírovat (1 = jen cílový týden) */
    $tydnu = max(1, min(8, (int) ($V['tydnu'] ?? 1)));
    $ins = $db->prepare("INSERT INTO kk_dochazka_plan (user_id, den, od, do_, poznamka, profese, vytvoril, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
    $n = 0; $uz = 0; $vo = 0; $ted = kk_doch_ted();
    $s = $db->prepare("SELECT * FROM kk_dochazka_plan WHERE den >= ? AND den < ?"); $s->execute([$z, date('Y-m-d', strtotime('+7 days', strtotime($z)))]);
    $zdroj = $s->fetchAll();
    /* volitelně jen vybraní lidé */
    if (array_key_exists('lide', $V)) {
      $vyb = array_flip(array_filter(array_map('strval', (array) $V['lide'])));
      if (!$vyb) kk_chyba('Vyberte aspoň jednoho člověka.');
      $zdroj = array_values(array_filter($zdroj, function ($r) use ($vyb) { return isset($vyb[$r['user_id']]); }));
    }
    /* volitelně jen vybrané dny zdrojového týdne (0 = den, kterým týden začíná … 6) */
    if (isset($V['dnyTydne'])) {
      $dt = array_flip(array_filter(array_map('intval', (array) $V['dnyTydne']), function ($x) { return $x >= 0 && $x <= 6; }));
      if (!$dt) kk_chyba('Vyberte aspoň jeden den.');
      $zdroj = array_values(array_filter($zdroj, function ($r) use ($dt, $z) { return isset($dt[(int) round((strtotime($r['den']) - strtotime($z)) / 86400)]); }));
    }
    for ($w = 0; $w < $tydnu; $w++) {
      $na1 = date('Y-m-d', strtotime('+' . (7 * $w) . ' days', strtotime($na)));
      if ($na1 === $z) continue;
      $posun = (int) round((strtotime($na1) - strtotime($z)) / 86400);
      $cil = []; foreach (kk_doch_plan($na1, date('Y-m-d', strtotime('+7 days', strtotime($na1)))) as $p) $cil[$p['uid'] . '|' . $p['den'] . '|' . $p['od']] = 1;
      /* schválené volno v cílovém týdnu: na takový den se směna nekopíruje */
      $vol = []; foreach (kk_doch_volno($na1, date('Y-m-d', strtotime('+6 days', strtotime($na1))), null, ['schvaleno']) as $v)
        for ($x = strtotime($v['od']); $x <= strtotime($v['do']); $x += 86400) $vol[$v['uid'] . '|' . date('Y-m-d', $x)] = 1;
      foreach ($zdroj as $r) {
        $d = date('Y-m-d', strtotime("$posun days", strtotime($r['den'])));
        if (isset($cil[$r['user_id'] . '|' . $d . '|' . date('G:i', strtotime($r['od']))])) { $uz++; continue; }
        if (isset($vol[$r['user_id'] . '|' . $d])) { $vo++; continue; }
        $ins->execute([$r['user_id'], $d, $r['od'], $r['do_'], $r['poznamka'], $r['profese'] ?? null, $ja['id'], $ted, $ted]); $n++;
      }
    }
    kk_out(['ok' => true, 'pocet' => $n, 'uzBylo' => $uz, 'volno' => $vo]);

  /* ---------- uživatelé: docházková pole (jen správce) ---------- */
  /* výplatní podklady e-mailem účetní (adresa je jen v nastavení, ne z požadavku; text tabulky skládá server z čísel) */
  case 'doch_ucetni':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_spravce();
    $em = trim((string) ($nast['ucetniEmail'] ?? ''));
    if ($em === '' || !filter_var($em, FILTER_VALIDATE_EMAIL)) kk_chyba('Nejdřív v Nastavení zadejte e-mail účetní.');
    $mes = (string) ($V['mesic'] ?? ''); if (!preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $mes)) kk_chyba('Neplatný měsíc.');
    $radky = array_slice((array) ($V['radky'] ?? []), 0, 300); if (!$radky) kk_chyba('Není co poslat.');
    $pen = !empty($V['penize']); $h = function ($x) { return htmlspecialchars((string) $x, ENT_QUOTES, 'UTF-8'); };
    $tr = ''; $txt = ''; $cm = 0; $ck = 0;
    foreach ($radky as $r) { if (!is_array($r)) continue;
      $min = max(0, (int) ($r['min'] ?? 0)); $kc = isset($r['kc']) && $r['kc'] !== null ? (int) $r['kc'] : null; $cm += $min; $ck += (int) $kc;
      $hod = sprintf('%d:%02d', intdiv($min, 60), $min % 60); $jm = mb_substr((string) ($r['jmeno'] ?? ''), 0, 80);
      $tr .= '<tr><td style="padding:4px 10px;border-bottom:1px solid #ddd">' . $h($jm) . '</td><td style="padding:4px 10px;border-bottom:1px solid #ddd">' . $h(mb_substr((string) ($r['uvazek'] ?? ''), 0, 20)) . '</td><td style="padding:4px 10px;border-bottom:1px solid #ddd;text-align:right">' . $hod . '</td>' . ($pen ? '<td style="padding:4px 10px;border-bottom:1px solid #ddd;text-align:right">' . ($kc !== null ? number_format($kc, 0, ',', ' ') . ' Kč' : '—') . '</td>' : '') . '</tr>';
      $txt .= $jm . ' – ' . $hod . ' h' . ($pen && $kc !== null ? ' – ' . $kc . ' Kč' : '') . "\n"; }
    $hodC = sprintf('%d:%02d', intdiv($cm, 60), $cm % 60); $pr = 'Výplatní podklady ' . $mes . ' – Kemp Krumlov';
    $html = '<p>Dobrý den,<br>posíláme výplatní podklady za ' . $h($mes) . ($V['uzavreno'] ?? false ? ' (měsíc je uzavřený).' : ' (měsíc zatím není uzavřený, čísla se ještě mohou změnit).') . '</p><table style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px"><tr><th align="left" style="padding:4px 10px">Jméno</th><th align="left" style="padding:4px 10px">Úvazek</th><th style="padding:4px 10px">Hodin</th>' . ($pen ? '<th style="padding:4px 10px">Částka</th>' : '') . '</tr>' . $tr . '<tr><td style="padding:4px 10px"><b>Celkem</b></td><td></td><td style="padding:4px 10px;text-align:right"><b>' . $hodC . '</b></td>' . ($pen ? '<td style="padding:4px 10px;text-align:right"><b>' . number_format($ck, 0, ',', ' ') . ' Kč</b></td>' : '') . '</tr></table><p>Kemp Krumlov</p>';
    kk_mail($em, $pr, $html, "Dobrý den,\nposíláme výplatní podklady za $mes.\n\n" . $txt . "\nCelkem: $hodC h" . ($pen ? ", $ck Kč" : '') . "\n");
    kk_doch_zaznam('Výplatní podklady ' . $mes . ' odeslány e-mailem účetní (' . count($radky) . ' lidí, ' . $hodC . ' h)', $ja['jmeno'] ?? ($ja['id'] ?? ''));
    kk_out(['ok' => true, 'komu' => $em]);

  case 'doch_uziv':
    kk_spravce();
    kk_out(['lide' => array_values(kk_doch_lide(false))]);

  case 'doch_uziv_uloz':
    if (!$POST) kk_chyba('POST', 405);
    kk_spravce();
    $uid = (string) ($V['id'] ?? '');
    if (!kk_uzivatel($uid)) kk_chyba('Uživatel neexistuje.', 404);
    $uv = in_array($V['uvazek'] ?? '', KK_DOCH_UVAZKY, true) ? $V['uvazek'] : null;
    $sz = ($V['sazba'] ?? '') === '' || ($V['sazba'] ?? null) === null ? null : round((float) str_replace(',', '.', (string) $V['sazba']), 2);
    if ($sz !== null && ($sz < 0 || $sz > 100000)) kk_chyba('Neplatná sazba.');
    $upo = isset(KK_DOCH_KANALY[$V['upozorneni'] ?? '']) ? $V['upozorneni'] : 'email';
    $db->prepare("UPDATE kk_users SET uvazek = ?, sazba = ?, eviduje_dochazku = ?, pichani_profil = ?, upozorneni = ?, rev = ?, updated_at = NOW() WHERE id = ?")
       ->execute([$uv, $sz, !empty($V['eviduje']) ? 1 : 0, !empty($V['profil']) ? 1 : 0, $upo, kk_rev(), $uid]);
    kk_out(['lide' => array_values(kk_doch_lide(false))]);

  /* oprávnění z dialogu Uživatelé: eviduje docházku / smí píchat ze svého účtu (to zapne i evidenci) */
  case 'doch_uziv_prava':
    if (!$POST) kk_chyba('POST', 405);
    kk_spravce();
    $uid = (string) ($V['id'] ?? '');
    if (!kk_uzivatel($uid)) kk_chyba('Uživatel neexistuje.', 404);
    $pf = !empty($V['profil']) ? 1 : 0; $ev = (!empty($V['eviduje']) || $pf) ? 1 : 0;
    $db->prepare("UPDATE kk_users SET eviduje_dochazku = ?, pichani_profil = ?, rev = ?, updated_at = NOW() WHERE id = ?")->execute([$ev, $pf, kk_rev(), $uid]);
    kk_out(['ok' => true, 'uzivatele' => kk_uzivatele_ven()]);

  case 'doch_pin':
    if (!$POST) kk_chyba('POST', 405);
    kk_spravce();
    $uid = (string) ($V['id'] ?? '');
    if (!kk_uzivatel($uid)) kk_chyba('Uživatel neexistuje.', 404);
    /* vlastní PIN od správce (4 číslice), jinak se vygeneruje; PIN nesmí mít nikdo jiný */
    $vlastni = isset($V['pin']) && $V['pin'] !== '' && $V['pin'] !== null;
    if ($vlastni) {
      $pin = trim((string) $V['pin']);
      if (!preg_match('/^\d{4}$/', $pin)) kk_chyba('PIN musí mít přesně 4 číslice.');
      if (kk_doch_pin_obsazeny($pin, $uid)) kk_chyba('Tento PIN už má někdo jiný. Zvolte jiný.');
    } else {
      do { $pin = kk_doch_novy_pin(); } while (kk_doch_pin_obsazeny($pin, $uid));
    }
    $db->prepare("UPDATE kk_users SET pin_hash = ?, pin_sifra = ? WHERE id = ?")->execute([password_hash($pin, PASSWORD_DEFAULT), kk_doch_pin_zasifruj($pin), $uid]);
    $db->prepare("DELETE FROM kk_limity WHERE klic IN (?, ?, ?)")->execute(['dochpin:' . $uid, 'dochpin-den:' . $uid, 'dochpin-zamek:' . $uid]);
    $db->prepare("DELETE FROM kk_limity WHERE klic = ?")->execute(['dochpin:' . $uid]);
    kk_out(['pin' => $pin]);

  case 'doch_pin_ukaz':
    if (!$POST) kk_chyba('POST', 405);
    kk_spravce();
    $s = $db->prepare("SELECT pin_hash, pin_sifra FROM kk_users WHERE id = ?"); $s->execute([(string) ($V['id'] ?? '')]); $x = $s->fetch();
    if (!$x || !$x['pin_hash']) kk_chyba('PIN zatím není nastavený.');
    $pin = kk_doch_pin_desifruj($x['pin_sifra']);
    if (!$pin || !password_verify($pin, $x['pin_hash'])) kk_chyba('Tento PIN vznikl dřív, než šel zobrazovat. Vygenerujte nový – ten už půjde zobrazit kdykoli.');
    kk_out(['pin' => $pin]);

  case 'doch_foto':
    if (!$POST) kk_chyba('POST', 405);
    kk_spravce();
    $uid = (string) ($_POST['id'] ?? '');
    $u = kk_uzivatel($uid);
    if (!$u) kk_chyba('Uživatel neexistuje.', 404);
    $s = $db->prepare("SELECT foto FROM kk_users WHERE id = ?"); $s->execute([$uid]); $stara = (string) $s->fetchColumn();
    $cesta = null;
    if (empty($_POST['smazat'])) {
      $v = kk_obrazek('soubor', 8388608); if (!$v) kk_chyba('Chybí fotka.');
      $dir = kk_data_dir('lide'); $jm = bin2hex(random_bytes(10));
      $ok = false;
      if (function_exists('imagecreatetruecolor') && function_exists('imagewebp')) {
        $src = $v['ext'] === 'png' ? @imagecreatefrompng($v['tmp']) : ($v['ext'] === 'webp' ? @imagecreatefromwebp($v['tmp']) : @imagecreatefromjpeg($v['tmp']));
        if ($src) {
          $w = imagesx($src); $h = imagesy($src); $k = min($w, $h); $c = imagecreatetruecolor(320, 320);
          imagecopyresampled($c, $src, 0, 0, (int) (($w - $k) / 2), (int) (($h - $k) / 2), 320, 320, $k, $k);
          $ok = imagewebp($c, "$dir/$jm.webp", 82); $cesta = "data/lide/$jm.webp";
        }
      }
      if (!$ok) { move_uploaded_file($v['tmp'], "$dir/$jm.{$v['ext']}"); $cesta = "data/lide/$jm.{$v['ext']}"; }
    }
    $db->prepare("UPDATE kk_users SET foto = ? WHERE id = ?")->execute([$cesta, $uid]);
    if ($stara && preg_match('#^data/lide/[a-f0-9]+\.(webp|jpg|png)$#', $stara)) @unlink(dirname(kk_data_dir('lide'), 2) . '/' . $stara);
    kk_out(['foto' => $cesta, 'lide' => array_values(kk_doch_lide(false))]);

  default:
    kk_chyba('Neznámá akce.', 404);
  }
}

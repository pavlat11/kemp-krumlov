<?php
/* =====================================================================
   Kemp Krumlov – serverová část (PHP 7.4+ / 8.x, MariaDB)
   Pomocné funkce: nastavení z .env, databáze, tabulky, přihlášení.
   .env leží MIMO web: <kořen FTP>/private/.env (vedle složky www/).
   ===================================================================== */

if (!defined('KK_API')) { http_response_code(403); exit; }

const KK_SCHEMA = 1;

/* ---------------- nastavení (.env) ---------------- */
function kk_env_cesty() {
  $c = [];
  if (getenv('KK_ENV')) $c[] = getenv('KK_ENV');
  $www = dirname(__DIR__);                 // www/
  $c[] = dirname($www) . '/private/.env';  // <kořen>/private/.env (WEDOS)
  $c[] = $www . '/../private/.env';
  return $c;
}
function kk_env($klic = null, $vychozi = null) {
  static $E = null;
  if ($E === null) {
    $E = [];
    foreach (kk_env_cesty() as $p) {
      if (!is_file($p) || !is_readable($p)) continue;
      foreach (file($p, FILE_IGNORE_NEW_LINES) as $r) {
        $r = trim($r);
        if ($r === '' || $r[0] === '#' || strpos($r, '=') === false) continue;
        list($k, $v) = explode('=', $r, 2);
        $k = trim($k); $v = trim($v);
        if (strlen($v) >= 2 && ($v[0] === '"' || $v[0] === "'") && substr($v, -1) === $v[0]) $v = substr($v, 1, -1);
        else if (($h = strpos($v, ' #')) !== false) $v = rtrim(substr($v, 0, $h));
        $E[$k] = $v;
      }
      break;
    }
  }
  if ($klic === null) return $E;
  return array_key_exists($klic, $E) && $E[$klic] !== '' ? $E[$klic] : $vychozi;
}

/* ---------------- odpovědi ---------------- */
function kk_out($data, $kod = 200) {
  http_response_code($kod);
  header('Content-Type: application/json; charset=utf-8');
  header('Cache-Control: no-store');
  echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  exit;
}
function kk_chyba($zprava, $kod = 400) { kk_out(['chyba' => $zprava], $kod); }
function kk_vstup() {
  static $V = null;
  if ($V === null) {
    $t = file_get_contents('php://input');
    $V = $t !== '' && $t !== false ? json_decode($t, true) : [];
    if (!is_array($V)) $V = [];
  }
  return $V;
}
function kk_ms() { return (int) round(microtime(true) * 1000); }
/* návštěvník; u požadavků přes web PE-LA (rez.php) jeho adresa z X-Forwarded-For */
/* požadavek přes web PE-LA (rez.php) – věří se mu jen se sdíleným klíčem PELA_PROXY_KEY (stejný v .env kempu a v secretu repa pela),
   jinak by si kdokoli hlavičkou X-Forwarded-For vymyslel adresu a obešel limity (audit V3) */
function kk_proxy() {
  if (($_SERVER['HTTP_X_KK_PROXY'] ?? '') !== 'pela') return false;
  $k = (string) kk_env('PELA_PROXY_KEY', '');
  return strlen($k) >= 16 && hash_equals($k, (string) ($_SERVER['HTTP_X_KK_PROXY_KLIC'] ?? ''));
}
function kk_ip() {
  $ip = (string) ($_SERVER['REMOTE_ADDR'] ?? '');
  if (kk_proxy() && !empty($_SERVER['HTTP_X_FORWARDED_FOR'])) $ip = 'pela:' . trim(explode(',', $_SERVER['HTTP_X_FORWARDED_FOR'])[0]);
  return substr($ip, 0, 60);
}

/* ---------------- databáze ---------------- */
function kk_pdo($admin = false) {
  $host = kk_env('DB_HOST', 'localhost');
  $port = kk_env('DB_PORT', '3306');
  $dbn  = kk_env('DB_DATABASE', '');
  $u = $admin && kk_env('DB_ADMIN_USERNAME') ? kk_env('DB_ADMIN_USERNAME') : kk_env('DB_USERNAME', '');
  $p = $admin && kk_env('DB_ADMIN_USERNAME') ? kk_env('DB_ADMIN_PASSWORD', '') : kk_env('DB_PASSWORD', '');
  $pdo = new PDO("mysql:host=$host;port=$port;dbname=$dbn;charset=utf8mb4", $u, $p, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES => false,
  ]);
  $pdo->exec("SET time_zone = '+00:00'");
  return $pdo;
}
function kk_db() {
  static $db = null;
  if ($db) return $db;
  $db = kk_pdo(false);
  $verze = null;
  try { $verze = (int) $db->query("SELECT v FROM kk_meta WHERE k='schema'")->fetchColumn(); }
  catch (PDOException $e) { $verze = 0; }
  if ($verze < KK_SCHEMA) { kk_instaluj(); }
  return $db;
}

/* tabulky se vytvoří samy při prvním spuštění (uživatelem admin z .env, jinak web) */
function kk_instaluj() {
  try { $a = kk_pdo(true); } catch (PDOException $e) { $a = kk_pdo(false); }
  $T = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_czech_ci';
  $sql = [
    "CREATE TABLE IF NOT EXISTS kk_meta (k VARCHAR(40) NOT NULL PRIMARY KEY, v TEXT NULL) $T",
    "CREATE TABLE IF NOT EXISTS kk_rev (id TINYINT UNSIGNED NOT NULL PRIMARY KEY, r BIGINT UNSIGNED NOT NULL DEFAULT 0) $T",
    // obsah webů a nastavení: klíč → JSON (texty, překlady, ikony, fotky na webu, SEO, ceník, nastavení rezervací …)
    "CREATE TABLE IF NOT EXISTS kk_kv (
       klic VARCHAR(120) NOT NULL PRIMARY KEY,
       hodnota LONGTEXT NULL,
       rev BIGINT UNSIGNED NOT NULL DEFAULT 0,
       upravil VARCHAR(120) NULL,
       updated_at DATETIME NULL,
       KEY kk_kv_rev (rev)) $T",
    // rezervace (ubytování, lodě, doprava) – celý záznam v data, hlavní údaje ve sloupcích kvůli hledání a kontrole obsazenosti
    "CREATE TABLE IF NOT EXISTS kk_rezervace (
       id VARCHAR(40) NOT NULL PRIMARY KEY,
       cislo VARCHAR(30) NULL,
       stav VARCHAR(5) NOT NULL DEFAULT 'pop',
       od DATE NULL,
       `do` DATE NULL,
       jmeno VARCHAR(160) NULL,
       email VARCHAR(190) NULL,
       stok VARCHAR(64) NULL,
       data LONGTEXT NOT NULL,
       smazano TINYINT(1) NOT NULL DEFAULT 0,
       rev BIGINT UNSIGNED NOT NULL DEFAULT 0,
       created_at DATETIME NULL,
       updated_at DATETIME NULL,
       KEY kk_rez_termin (od, `do`),
       KEY kk_rez_cislo (cislo),
       KEY kk_rez_rev (rev)) $T",
    "CREATE TABLE IF NOT EXISTS kk_users (
       id VARCHAR(40) NOT NULL PRIMARY KEY,
       login VARCHAR(60) NOT NULL,
       email VARCHAR(190) NULL,
       jmeno VARCHAR(120) NOT NULL,
       role VARCHAR(10) NOT NULL DEFAULT 'obsluha',
       heslo VARCHAR(255) NOT NULL,
       data LONGTEXT NULL,
       rev BIGINT UNSIGNED NOT NULL DEFAULT 0,
       updated_at DATETIME NULL,
       UNIQUE KEY kk_users_login (login)) $T",
    "CREATE TABLE IF NOT EXISTS kk_historie (
       id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
       kdy BIGINT NOT NULL,
       data LONGTEXT NOT NULL,
       KEY kk_hist_kdy (kdy)) $T",
    "CREATE TABLE IF NOT EXISTS kk_fotky (
       id VARCHAR(40) NOT NULL PRIMARY KEY,
       web VARCHAR(5) NOT NULL DEFAULT 'kemp',
       poradi INT NOT NULL DEFAULT 0,
       data LONGTEXT NOT NULL,
       updated_at DATETIME NULL,
       KEY kk_fotky_web (web, poradi)) $T",
    "CREATE TABLE IF NOT EXISTS kk_limity (
       klic VARCHAR(120) NOT NULL PRIMARY KEY,
       pocet INT UNSIGNED NOT NULL DEFAULT 0,
       do_kdy INT UNSIGNED NOT NULL) $T",
    "INSERT IGNORE INTO kk_rev (id, r) VALUES (1, 0)",
  ];
  foreach ($sql as $s) $a->exec($s);
  $a->prepare("REPLACE INTO kk_meta (k, v) VALUES ('schema', ?)")->execute([(string) KK_SCHEMA]);
}

/* doplňkové tabulky: jen přidávají, verze pod vlastním klíčem v kk_meta (hlavní 'schema' se nemění) */
function kk_migrace($klic, $verze, $sql) {
  static $hotovo = [];
  if (isset($hotovo[$klic])) return; $hotovo[$klic] = 1;
  $db = kk_db();
  $s = $db->prepare("SELECT v FROM kk_meta WHERE k = ?"); $s->execute([$klic]);
  if ((int) $s->fetchColumn() >= $verze) return;
  try { $a = kk_pdo(true); } catch (PDOException $e) { $a = $db; }
  foreach ($sql as $q) $a->exec($q);
  $a->prepare("REPLACE INTO kk_meta (k, v) VALUES (?, ?)")->execute([$klic, (string) $verze]);
}

function kk_rev() {
  static $obnov = false;
  if (!$obnov) { $obnov = true; register_shutdown_function(function () { try { kk_verejna_cache_obnov(true); } catch (Throwable $e) { error_log('KK cache: ' . $e->getMessage()); } }); }
  $db = kk_db();
  $db->exec("UPDATE kk_rev SET r = LAST_INSERT_ID(r + 1) WHERE id = 1");
  return (int) $db->lastInsertId();
}
function kk_rev_ted() { return (int) kk_db()->query("SELECT r FROM kk_rev WHERE id = 1")->fetchColumn(); }

/* ---------------- veřejná data webu (texty, ceník, obsazenost) ----------------
   Návštěvník webu je dřív načítal z PHP a databáze při každém otevření stránky, ještě než se stránka ukázala.
   Teď leží i jako statický soubor data/cache/verejne.json (obnoví se po každé změně a nejpozději po 10 minutách),
   který Apache pošle hned. Přihlášení (značka kkp v cookie) dál načítají vše přes API. */
function kk_verejna_data() {
  $db = kk_db(); $o = [];
  foreach ($db->query("SELECT klic, hodnota FROM kk_kv WHERE hodnota IS NOT NULL")->fetchAll() as $r) {
    if (kk_klic_soukromy($r['klic'])) continue;
    $o[$r['klic']] = $r['klic'] === 'rez.nast' ? kk_nast_verejne($r['hodnota']) : kk_kv_cisti($r['klic'], $r['hodnota']);
  }
  $rez = [];
  $s = $db->prepare("SELECT data FROM kk_rezervace WHERE smazano = 0 AND stav <> 'zru' AND (`do` IS NULL OR `do` >= ?)");
  $s->execute([date('Y-m-d', strtotime('-40 days'))]);
  foreach ($s->fetchAll() as $r) { $d = json_decode($r['data'], true) ?: []; if (empty($d['ukazka'])) $rez[] = kk_rez_verejna($d); } /* zkušební data host na webu nevidí */
  $o['rezervace'] = json_encode($rez, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  return $o;
}
function kk_verejna_cache_soubor() {
  $d = kk_data_dir('cache');
  if (!is_file("$d/.htaccess")) @file_put_contents("$d/.htaccess", "<IfModule mod_headers.c>\n  Header set Cache-Control \"no-cache\"\n  Header set X-Robots-Tag \"noindex\"\n</IfModule>\n<IfModule mod_expires.c>\n  ExpiresActive Off\n</IfModule>\n");
  return $d . '/verejne.json';
}
/* $vzdy = po změně dat; jinak jen když soubor chybí nebo je starší než 10 minut */
function kk_verejna_cache_obnov($vzdy) {
  $f = kk_verejna_cache_soubor();
  if (!$vzdy && is_file($f) && filemtime($f) > time() - 540) return;
  $c = kk_kv('cron', []);
  $t = json_encode(['ok' => true, 'staticky' => true, 'gen' => time(), 'rev' => kk_rev_ted(), 'cronKdy' => (int) ($c['kdy'] ?? 0), 'cronWeb' => !kk_env('CRON_KEY'), 'data' => kk_verejna_data()], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  $tmp = $f . '.' . getmypid() . '.tmp';
  if (@file_put_contents($tmp, $t) !== false) @rename($tmp, $f); else @unlink($tmp);
}
/* značka pro prohlížeč, že je přihlášený (session cookie je httponly a JS ji nevidí) */
function kk_znacka_prihlaseni($ano) {
  $jm = 'kkp'; $cesta = '/';
  if ($ano === !empty($_COOKIE[$jm])) return;
  setcookie($jm, $ano ? '1' : '', ['expires' => $ano ? 0 : time() - 3600, 'path' => $cesta, 'samesite' => 'Lax']);
}

/* ---------------- ochrana proti zkoušení (počet pokusů za okno) ---------------- */
/* limit jen na úspěšné akce: nejdřív kk_limit_plno() (nic nepřičte), po úspěchu kk_limit_pricti() */
function kk_limit_plno($klic, $max) {
  if (kk_proxy() && strpos($klic, 'pela-celkem:') !== 0) kk_limit_plno('pela-celkem:' . explode(':', $klic)[0], $max * 15);
  $s = kk_db()->prepare("SELECT pocet FROM kk_limity WHERE klic = ? AND do_kdy >= ?"); $s->execute([$klic, time()]);
  if ((int) $s->fetchColumn() >= $max) kk_chyba('Příliš mnoho pokusů. Zkuste to prosím za chvíli znovu.', 429);
}
function kk_limit_pricti($klic, $okno) {
  if (kk_proxy() && strpos($klic, 'pela-celkem:') !== 0) kk_limit_pricti('pela-celkem:' . explode(':', $klic)[0], $okno);
  $t = time();
  kk_db()->prepare("DELETE FROM kk_limity WHERE klic = ? AND do_kdy < ?")->execute([$klic, $t]);
  kk_db()->prepare("INSERT INTO kk_limity (klic, pocet, do_kdy) VALUES (?, 1, ?) ON DUPLICATE KEY UPDATE pocet = pocet + 1")->execute([$klic, $t + $okno]);
}
function kk_limit($klic, $max, $okno) {
  /* přes web PE-LA navíc společný strop, ať ho nejde obejít podvrženou adresou */
  if (kk_proxy() && strpos($klic, 'pela-celkem:') !== 0) kk_limit('pela-celkem:' . explode(':', $klic)[0], $max * 15, $okno);
  $db = kk_db(); $t = time();
  $db->prepare("DELETE FROM kk_limity WHERE do_kdy < ?")->execute([$t]);
  $db->prepare("INSERT INTO kk_limity (klic, pocet, do_kdy) VALUES (?, 1, ?) ON DUPLICATE KEY UPDATE pocet = pocet + 1")
     ->execute([$klic, $t + $okno]);
  $n = (int) $db->query("SELECT pocet FROM kk_limity WHERE klic = " . $db->quote($klic))->fetchColumn();
  if ($n > $max) kk_chyba('Příliš mnoho pokusů. Zkuste to prosím za chvíli znovu.', 429);
}

/* ---------------- přihlášení (PHP session) ---------------- */
const KK_SESS_JMENO = 'kksess';
function kk_sess_cesta() { return '/'; }
function kk_session($zalozit = false) {
  if (session_status() === PHP_SESSION_ACTIVE) return true;
  $jm = KK_SESS_JMENO;
  if (!$zalozit && empty($_COOKIE[$jm])) return false;
  $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
  session_name($jm);
  session_set_cookie_params(['lifetime' => 0, 'path' => kk_sess_cesta(), 'secure' => $https, 'httponly' => true, 'samesite' => 'Lax']);
  session_start();
  return true;
}
const KK_SESSION_HODIN = 12;
function kk_ja() {
  static $ja = false;
  if ($ja !== false) return $ja;
  $ja = null;
  if (!kk_session(false) || empty($_SESSION['uid'])) return null;
  if (($_SESSION['od'] ?? 0) < time() - KK_SESSION_HODIN * 3600) { kk_odhlas(); return null; }
  $u = kk_uzivatel($_SESSION['uid']);
  if (!$u || (isset($u['data']['aktivni']) && $u['data']['aktivni'] === false)) { kk_odhlas(); return null; }
  /* po změně hesla platí jen přihlášení, kde se heslo měnilo (audit N2); starší přihlášení bez otisku ho dostanou teď */
  if (!isset($_SESSION['hv'])) $_SESSION['hv'] = kk_heslo_otisk($u);
  elseif (!hash_equals($_SESSION['hv'], kk_heslo_otisk($u))) { kk_odhlas(); return null; }
  $ja = $u;
  return $ja;
}
function kk_heslo_otisk($u) { return substr(hash_hmac('sha256', (string) ($u['heslo'] ?? ''), (string) kk_env('APP_KEY', 'kk')), 0, 20); }
function kk_odhlas() {
  if (session_status() !== PHP_SESSION_ACTIVE) kk_session(false);
  if (session_status() === PHP_SESSION_ACTIVE) {
    $_SESSION = [];
    setcookie(session_name(), '', ['expires' => time() - 3600, 'path' => kk_sess_cesta()]);
    session_destroy();
  }
}
/* dokončení přihlášení (po heslu, případně po kódu dvoufázového ověření) */
function kk_prihlas($u) {
  $u['data']['posledni'] = kk_ms();
  kk_uloz_uzivatele($u);
  kk_session(true);
  session_regenerate_id(true);
  $_SESSION = ['uid' => $u['id'], 'od' => time(), 'hv' => kk_heslo_otisk($u)];
  kk_znacka_prihlaseni(true);
}
function kk_musi() { $j = kk_ja(); if (!$j) kk_chyba('Nejste přihlášen.', 401); return $j; }
/* ruční změna ceny rezervace: správce vždy, ostatní jen se zapnutým právem (Uživatelé → Upravit → Smí měnit cenu rezervace) */
function kk_smi_cenu($ja) { return $ja && ($ja['role'] === 'admin' || !empty($ja['data']['cena'])); }
/* porovnání dvou verzí rezervace bez údajů, které doplňuje server (e-maily, historie) */
function kk_rez_otisk($r) {
  if (!is_array($r)) return '';
  unset($r['maily'], $r['_mt'], $r['hist']);
  $srt = function (&$a) use (&$srt) { if (!is_array($a)) return; if (array_keys($a) !== range(0, count($a) - 1)) ksort($a); foreach ($a as &$v) $srt($v); };
  $srt($r);
  return json_encode($r, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRESERVE_ZERO_FRACTION);
}
function kk_spravce() { $j = kk_musi(); if ($j['role'] !== 'admin') kk_chyba('Jen pro správce.', 403); return $j; }

/* ---------------- práva (stejná pravidla jako KK.auth.muze v js/kk-data.js) ----------------
   Prohlížeč podle nich jen schovává menu – tady je skutečná kontrola u každého zápisu. */
const KK_PRAVA0 = ['obsluha' => ['prehled' => 1, 'upravit' => 1, 'galerie' => 1, 'rezervace' => 1, 'seo' => 0, 'pela_upravit' => 1, 'pela_galerie' => 1, 'pela_seo' => 0,
  'ubytovani' => 1, 'pujcovna' => 1, 'doprava' => 1, 'rez_nastaveni' => 0, 'cenik' => 0, 'nastaveni' => 0, 'dochazka' => 0]];
const KK_APP_SEKCE = ['ubytovani', 'pujcovna', 'doprava'];
const KK_PROVOZ = ['rezervace', 'ubytovani', 'pujcovna', 'doprava'];
function kk_prava_uz($u) {
  $g = kk_kv('prava', []); $role = $u['role'] ?? 'obsluha';
  $o = array_merge(KK_PRAVA0[$role] ?? [], is_array($g[$role] ?? null) ? $g[$role] : []);
  $vl = $u['data']['prava'] ?? null;
  if (is_array($vl)) {
    $o = array_merge($o, $vl);
    /* starší účty: jedno právo Rezervace pro Ubytování, Půjčovnu i Dopravu */
    if (isset($vl['rezervace'])) foreach (KK_APP_SEKCE as $k) if (!isset($vl[$k])) $o[$k] = $vl['rezervace'];
  }
  $o['prehled'] = 1;
  return $o;
}
function kk_smi($ja, $sekce) {
  if (!$ja) return false;
  if ($ja['role'] === 'admin') return true;
  if ($sekce === 'uzivatele') return false;
  if ($sekce === 'ucet') return true;
  if (($ja['data']['vzhled'] ?? 'plna') === 'aplikace' && !in_array($sekce, KK_APP_SEKCE, true)) return false;
  return !empty(kk_prava_uz($ja)[$sekce]);
}
function kk_smi_nekde($ja, $sekce) { foreach ((array) $sekce as $s) if (kk_smi($ja, $s)) return true; return false; }
function kk_musi_pravo($ja, $sekce, $text = 'Na tuto změnu nemáte oprávnění.') { if (!kk_smi_nekde($ja, $sekce)) kk_chyba($text, 403); }
/* zrušit platbu (pohyb na účtu) smí správce a ten, komu to správce zapne v Uživatelé → Upravit; mazat platby nesmí nikdo */
function kk_smi_zrusit_platbu($ja) { return $ja && ($ja['role'] === 'admin' || !empty($ja['data']['zrusPlatbu'])); }
/* klíč obsahu → sekce, která ho smí měnit */
function kk_klic_sekce($k) {
  $pela = strpos($k, 'pela.') === 0; $b = $pela ? substr($k, 5) : $k; $p = $pela ? 'pela_' : '';
  if (preg_match('/^((texty|dtexty)(\.(en|de))?|ikony|obrazky)$/', $b)) return [$p . 'upravit'];
  if ($b === 'seo') return [$p . 'seo'];
  if ($b === 'galerie' || $b === 'galerie.kat') return [$p . 'galerie'];
  if ($b === 'upozorneni') return [$p . 'upravit', 'rez_nastaveni']; /* upozornění na webu (Nastavení → Upozornění na webu) */
  if ($k === 'cenik') return ['cenik'];
  if ($k === 'rez.nast') return ['rez_nastaveni'];
  if ($k === 'rez.cislo') return KK_PROVOZ;
  return ['uzivatele']; /* prava, rez.archiv (uzavření sezóny) – jen správce */
}
/* nastavení rezervací, která mění i obsluha při běžné práci (poškozené vybavení, pořadí v plánku) */
const KK_NAST_OBSLUHA = ['poskozeno', 'poradi', 'poradi2'];

/* ---------------- uživatelé ---------------- */
function kk_uzivatel($id) {
  $s = kk_db()->prepare("SELECT * FROM kk_users WHERE id = ?");
  $s->execute([$id]);
  $r = $s->fetch();
  if (!$r) return null;
  $r['data'] = json_decode($r['data'] ?: '{}', true) ?: [];
  return $r;
}
/* tvar jako v prohlížeči (kkt.uzivatele) – bez hesla */
function kk_uzivatel_ven($r) {
  $d = $r['data'];
  $o = ['id' => $r['id'], 'jmeno' => $r['jmeno'], 'login' => $r['login'], 'email' => (string) $r['email'], 'role' => $r['role'],
        'aktivni' => !isset($d['aktivni']) || $d['aktivni'] !== false,
        'vzhled' => ($d['vzhled'] ?? 'plna') === 'aplikace' ? 'aplikace' : 'plna',
        'platby' => !isset($d['platby']) || $d['platby'] !== false,
        'souhrny' => !isset($d['souhrny']) || $d['souhrny'] !== false,
        'cena' => $r['role'] === 'admin' || !empty($d['cena']),
        'zrusPlatbu' => $r['role'] === 'admin' || !empty($d['zrusPlatbu']),
        'posledni' => $d['posledni'] ?? null, 'vytvoren' => $d['vytvoren'] ?? null];
  if (!empty($d['vychozi'])) $o['vychozi'] = true;
  if (kk_mfa_povinne($r)) $o['mfaZap'] = true;
  if (kk_mfa_zap($r)) { $o['mfa'] = true; $o['mfaOd'] = $d['mfa']['od'] ?? null; $o['mfaKody'] = count((array) ($d['mfa']['z'] ?? [])); }
  if (!empty($r['eviduje_dochazku'])) $o['dochazka'] = true;   /* docházka: dlaždice v aplikaci obsluhy */
  /* smí zaznamenat docházku ze svého účtu; správce vždy, když eviduje docházku */
  if (!empty($r['pichani_profil']) || ($r['role'] === 'admin' && !empty($r['eviduje_dochazku']))) $o['dochazkaProfil'] = true;
  if (isset($d['prava']) && is_array($d['prava'])) $o['prava'] = $d['prava'];
  return $o;
}
function kk_uzivatele_ven() {
  $o = [];
  foreach (kk_db()->query("SELECT * FROM kk_users ORDER BY jmeno")->fetchAll() as $r) {
    $r['data'] = json_decode($r['data'] ?: '{}', true) ?: [];
    $o[] = kk_uzivatel_ven($r);
  }
  return $o;
}
/* ---------------- co smí přihlášený vidět (audit S1) ----------------
   Údaje hostů (jména, telefony, e-maily, poznámky) jen účty s prací na rezervacích; ostatní vidí obsazenost jako web.
   Seznam uživatelů s e-maily a nastavením jen správce; ostatní vlastní záznam a u kolegů jméno a roli. */
const KK_REZ_SEKCE = ['rezervace', 'ubytovani', 'pujcovna', 'doprava', 'platby', 'rez_nastaveni'];
function kk_smi_hosty($ja) { return kk_smi_nekde($ja, KK_REZ_SEKCE); }
function kk_rez_pro($ja, $r) { return kk_smi_hosty($ja) ? $r : kk_rez_verejna($r); }
/* hodnota klíče pro přihlášeného (null = neposílat) */
function kk_kv_pro($ja, $klic, $hodnota) {
  if ($hodnota === null) return null;
  if (!kk_smi_hosty($ja)) {
    if ($klic === 'rez.archiv') return null;
    if ($klic === 'rez.nast') return kk_nast_verejne($hodnota);
  }
  return kk_kv_cisti($klic, $hodnota);
}
function kk_uzivatele_pro($ja) {
  $v = kk_uzivatele_ven();
  if (kk_smi($ja, 'uzivatele')) return $v;
  return array_map(function ($u) use ($ja) {
    return $u['id'] === $ja['id'] ? $u : ['id' => $u['id'], 'jmeno' => $u['jmeno'], 'role' => $u['role'], 'aktivni' => $u['aktivni'], 'vzhled' => $u['vzhled']];
  }, $v);
}
/* e-mail všem aktivním správcům (citlivé změny – účet pro platby, e-mail kempu …); chyba odeslání změnu nezastaví */
function kk_upozorni_spravce($predmet, $text) {
  $adr = [];
  foreach (kk_db()->query("SELECT email, data FROM kk_users WHERE role = 'admin'")->fetchAll() as $u) {
    $d = json_decode($u['data'] ?: '{}', true) ?: [];
    if (($d['aktivni'] ?? true) !== false && filter_var($u['email'], FILTER_VALIDATE_EMAIL)) $adr[strtolower($u['email'])] = $u['email'];
  }
  if (!$adr && filter_var(kk_env('ADMIN_EMAIL'), FILTER_VALIDATE_EMAIL)) $adr[] = kk_env('ADMIN_EMAIL');
  foreach ($adr as $a) try { kk_mail($a, 'Kemp Krumlov – ' . $predmet, nl2br(htmlspecialchars($text, ENT_QUOTES, 'UTF-8')), $text); } catch (Throwable $e) { error_log('KK upozornění: ' . $e->getMessage()); }
}
/* první spuštění: správce „admin“ s heslem ADMIN_PASSWORD z .env (bez něj se účet nezaloží – web je veřejný) */
function kk_prvni_spravce() {
  $db = kk_db();
  if ((int) $db->query("SELECT COUNT(*) FROM kk_users")->fetchColumn() > 0) return true;
  $heslo = kk_env('ADMIN_PASSWORD');
  if (!$heslo || strlen($heslo) < 8) return false;
  $d = ['aktivni' => true, 'vytvoren' => kk_ms()];
  $db->prepare("INSERT INTO kk_users (id, login, email, jmeno, role, heslo, data, rev, updated_at) VALUES ('u1', 'admin', ?, 'Správce', 'admin', ?, ?, ?, NOW())")
     ->execute([kk_env('ADMIN_EMAIL', ''), password_hash($heslo, PASSWORD_DEFAULT), json_encode($d), kk_rev()]);
  return true;
}
function kk_uloz_uzivatele($u) {
  kk_db()->prepare("UPDATE kk_users SET login = ?, email = ?, jmeno = ?, role = ?, heslo = ?, data = ?, rev = ?, updated_at = NOW() WHERE id = ?")
    ->execute([$u['login'], $u['email'], $u['jmeno'], $u['role'], $u['heslo'], json_encode($u['data'], JSON_UNESCAPED_UNICODE), kk_rev(), $u['id']]);
}
function kk_aktivnich_spravcu() {
  $n = 0;
  foreach (kk_db()->query("SELECT role, data FROM kk_users")->fetchAll() as $r) {
    $d = json_decode($r['data'] ?: '{}', true) ?: [];
    if ($r['role'] === 'admin' && (!isset($d['aktivni']) || $d['aktivni'] !== false)) $n++;
  }
  return $n;
}

/* ---------------- dvoufázové ověření (volitelné, každý uživatel zvlášť) ----------------
   Kód z autentikační aplikace (Google / Microsoft Authenticator…) podle RFC 6238: 6 číslic, 30 s.
   Zapíná a vypíná ho jen správce (data.mfaPovinne), telefon si uživatel nastaví při dalším přihlášení.
   Uloženo v kk_users.data.mfa = {t: šifrovaný klíč, z: [otisky záložních kódů], od: ms, krok: poslední použitý krok}.
   Klíč je zašifrovaný klíčem odvozeným z .env (jako PINy), takže ho samotná záloha DB neprozradí. */
const KK_B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function kk_b32($bin) {
  $bity = ''; foreach (str_split($bin) as $c) $bity .= str_pad(decbin(ord($c)), 8, '0', STR_PAD_LEFT);
  $o = ''; foreach (str_split($bity, 5) as $k) $o .= KK_B32[bindec(str_pad($k, 5, '0'))];
  return $o;
}
function kk_b32_zpet($t) {
  $t = strtoupper(preg_replace('/[\s=-]/', '', (string) $t)); $bity = '';
  foreach (str_split($t) as $c) { $i = strpos(KK_B32, $c); if ($i === false) return ''; $bity .= str_pad(decbin($i), 5, '0', STR_PAD_LEFT); }
  $o = ''; foreach (str_split($bity, 8) as $k) if (strlen($k) === 8) $o .= chr(bindec($k));
  return $o;
}
function kk_mfa_klic() { return hash('sha256', 'kk-mfa|' . kk_env('APP_KEY', '') . '|' . kk_env('DB_PASSWORD', '') . '|' . kk_env('DB_DATABASE', ''), true); }
function kk_mfa_zasifruj($b32) {
  if (!function_exists('openssl_encrypt')) return 'p:' . $b32;
  $iv = random_bytes(12); $tag = '';
  $c = openssl_encrypt($b32, 'aes-256-gcm', kk_mfa_klic(), OPENSSL_RAW_DATA, $iv, $tag);
  return $c === false ? 'p:' . $b32 : 's:' . base64_encode($iv . $tag . $c);
}
function kk_mfa_desifruj($s) {
  $s = (string) $s;
  if (strpos($s, 'p:') === 0) return substr($s, 2);
  if (strpos($s, 's:') !== 0 || !function_exists('openssl_decrypt')) return '';
  $b = base64_decode(substr($s, 2), true); if ($b === false || strlen($b) < 29) return '';
  $p = openssl_decrypt(substr($b, 28), 'aes-256-gcm', kk_mfa_klic(), OPENSSL_RAW_DATA, substr($b, 0, 12), substr($b, 12, 16));
  return $p === false ? '' : $p;
}
/* 6místný kód pro daný 30s krok */
function kk_totp($b32, $krok) {
  $h = hash_hmac('sha1', pack('J', $krok), kk_b32_zpet($b32), true);
  $o = ord($h[19]) & 0x0f;
  $n = ((ord($h[$o]) & 0x7f) << 24) | (ord($h[$o + 1]) << 16) | (ord($h[$o + 2]) << 8) | ord($h[$o + 3]);
  return str_pad((string) ($n % 1000000), 6, '0', STR_PAD_LEFT);
}
/* kód z aplikace: tolerance ±1 krok (hodiny v telefonu), stejný kód nejde použít dvakrát; vrací krok nebo null */
function kk_totp_over($b32, $kod, $posledni = -1) {
  $kod = preg_replace('/\D/', '', (string) $kod);
  if (strlen($kod) !== 6 || $b32 === '') return null;
  $t = intdiv(time(), 30);
  foreach ([0, -1, 1] as $d) if ($t + $d > $posledni && hash_equals(kk_totp($b32, $t + $d), $kod)) return $t + $d;
  return null;
}
function kk_mfa_zap($u) { return !empty($u['data']['mfa']['t']); }            /* nastavené (telefon spárovaný) */
/* zapnul správce; pro roli správce je povinné vždy (audit N1) – vypnout jde jen v .env (MFA_SPRAVCE=0, např. pro automatické testy) */
/* povinné: zapnuté u uživatele, nebo správce (výchozí; vypne se v Uživatelé → Upravit = data.mfaVypnuto, pro všechny MFA_SPRAVCE=0) */
function kk_mfa_povinne($u) { return !empty($u['data']['mfaPovinne']) || kk_mfa_zap($u) || (($u['role'] ?? '') === 'admin' && empty($u['data']['mfaVypnuto']) && (string) kk_env('MFA_SPRAVCE', '1') !== '0'); }
/* 10 záložních kódů ve tvaru abcd-efgh; vrací [kódy k zobrazení, otisky k uložení] */
function kk_mfa_zalozni() {
  $a = 'abcdefghjkmnpqrstuvwxyz23456789'; $k = []; $h = [];
  for ($i = 0; $i < 10; $i++) {
    $x = ''; for ($j = 0; $j < 8; $j++) $x .= $a[random_int(0, strlen($a) - 1)];
    $k[] = substr($x, 0, 4) . '-' . substr($x, 4); $h[] = password_hash($x, PASSWORD_DEFAULT);
  }
  return [$k, $h];
}
/* ověří kód z aplikace nebo záložní kód a upraví $u (poslední krok / spotřebovaný kód) – uložit musí volající.
   Vrací 'kod', 'zalozni' nebo false. */
function kk_mfa_over(&$u, $kod) {
  $m = $u['data']['mfa'] ?? null; if (!$m || empty($m['t'])) return false;
  $kod = trim((string) $kod);
  if (preg_match('/^\d{6}$/', preg_replace('/\s/', '', $kod))) {
    $k = kk_totp_over(kk_mfa_desifruj($m['t']), $kod, (int) ($m['krok'] ?? -1));
    if ($k === null) return false;
    $u['data']['mfa']['krok'] = $k; return 'kod';
  }
  $z = strtolower(preg_replace('/[^a-z0-9]/i', '', $kod));
  if (strlen($z) !== 8) return false;
  foreach ((array) ($m['z'] ?? []) as $i => $h) if (password_verify($z, $h)) {
    array_splice($u['data']['mfa']['z'], $i, 1); return 'zalozni';
  }
  return false;
}

/* ---------------- čištění obsahu webu (bezpečnostní audit K1) ----------------
   Texty webu se na stránce vkládají jako HTML. Server proto uloží (i vydá) jen základní formátování
   – stejné jako editor (KK.cisti v js/kk-data.js) – a ikony jen jako čisté tvary SVG. Skript, obsluha
   událostí (onerror …) ani odkaz javascript: se tak na web nedostane, ani když ho někdo pošle přímo do API. */
const KK_HTML_TAGY = ['em', 'strong', 'b', 'i', 'br', 'sup', 'small', 'u'];
function kk_html_cisty($h) {
  if (!is_string($h)) return is_scalar($h) ? (string) $h : '';
  $h = preg_replace('#<(script|style|iframe|object|embed|template|svg|math)\b.*?</\1\s*>#is', '', $h);
  $h = strip_tags($h, '<' . implode('><', KK_HTML_TAGY) . '>');
  /* povolené značky bez atributů */
  return preg_replace('#<(/?)(' . implode('|', KK_HTML_TAGY) . ')\b[^>]*?(/?)>#i', '<$1$2$3>', $h);
}
/* ikona = jen tvary (path, circle …) s geometrickými atributy */
function kk_svg_cisty($s) {
  if (!is_string($s)) return '';
  $atr = 'd|cx|cy|r|rx|ry|x|y|x1|y1|x2|y2|width|height|points|transform|stroke-width|fill|stroke|opacity';
  $ok = preg_match_all('#<(path|circle|ellipse|line|polyline|polygon|rect)((?:\s+(?:' . $atr . ')="[0-9a-zA-Z .,\-\#%()]*")*)\s*/?>(?:</\1>)?#', $s, $m);
  return $ok ? implode('', $m[0]) : '';
}
/* adresa fotky: jen vlastní soubor (relativní cesta) nebo https */
function kk_url_cista($u) {
  $u = trim((string) $u);
  if ($u === '') return '';
  if (preg_match('#^https://[^\s"\'<>\\\\]+$#i', $u)) return $u;
  if (preg_match('#^/?[a-z0-9_\-./]+(\?[a-z0-9=&_\-.]*)?$#i', $u) && strpos($u, '//') === false && strpos($u, '..') === false) return $u;
  return '';
}
function kk_kv_cisti($klic, $json) {
  if ($json === null || $json === 'null') return $json;
  $b = strpos($klic, 'pela.') === 0 ? substr($klic, 5) : $klic;
  $html = (bool) preg_match('/^texty(\.(en|de))?$/', $b);
  if (!$html && $b !== 'ikony' && $b !== 'obrazky') return $json;
  $v = json_decode($json, true);
  if (!is_array($v)) return '{}';
  foreach ($v as $k => $x) {
    if ($html) $v[$k] = kk_html_cisty($x);
    elseif ($b === 'ikony') { if (!is_array($x)) { unset($v[$k]); continue; } $v[$k] = ['n' => preg_replace('/[^a-z0-9\-]/i', '', (string) ($x['n'] ?? '')), 's' => kk_svg_cisty($x['s'] ?? '')]; }
    else { if (!is_array($x)) { unset($v[$k]); continue; } if (isset($x['url'])) $v[$k]['url'] = kk_url_cista($x['url']); }
  }
  return json_encode((object) $v, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}

/* ---------------- klíče obsahu (stejné jako kkt.* v prohlížeči) ---------------- */
function kk_klic_ok($k) {
  return (bool) preg_match('/^(pela\.)?((texty|dtexty)(\.(en|de))?|ikony|obrazky|seo|galerie|galerie\.kat)$/', $k)
      || in_array($k, ['cenik', 'rez.nast', 'rez.archiv', 'rez.cislo', 'prava', 'upozorneni', 'pela.upozorneni'], true);
}
/* klíče, které návštěvník webu nedostane */
function kk_klic_soukromy($k) { return in_array($k, ['rez.archiv', 'rez.cislo', 'prava', 'cron', 'voda.dny'], true); }
function kk_kv($klic, $vychozi = null) {
  $s = kk_db()->prepare("SELECT hodnota FROM kk_kv WHERE klic = ?");
  $s->execute([$klic]);
  $v = $s->fetchColumn();
  if ($v === false || $v === null) return $vychozi;
  $d = json_decode($v, true);
  return $d === null ? $vychozi : $d;
}
function kk_kv_uloz($klic, $hodnotaJson, $kdo = null) {
  kk_db()->prepare("INSERT INTO kk_kv (klic, hodnota, rev, upravil, updated_at) VALUES (?, ?, ?, ?, NOW())
                    ON DUPLICATE KEY UPDATE hodnota = VALUES(hodnota), rev = VALUES(rev), upravil = VALUES(upravil), updated_at = NOW()")
    ->execute([$klic, $hodnotaJson, kk_rev(), $kdo]);
}
/* nastavení rezervací pro návštěvníky – poškozené vybavení bez jmen a popisů */
function kk_nast_verejne($json) {
  $n = json_decode($json, true);
  if (!is_array($n)) return $json;
  if (isset($n['poskozeno']) && is_array($n['poskozeno'])) {
    $n['poskozeno'] = array_values(array_map(function ($x) {
      return ['id' => $x['id'] ?? '', 'k' => $x['k'] ?? '', 'ks' => $x['ks'] ?? 0, 'typ' => $x['typ'] ?? 'poskozeno'];
    }, $n['poskozeno']));
  }
  return json_encode($n, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}

/* ---------------- rezervace ---------------- */
function kk_datum($s) { return is_string($s) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $s) ? $s : null; }
/* číslo rezervace = variabilní symbol (jen číslice, např. 260231). Starý tvar R26-0231 se při čtení i zápisu převede. */
function kk_cislo_vs($c) { $c = (string) $c; return preg_match('/^R(\d+)-(\d+)$/', $c, $m) ? $m[1] . $m[2] : $c; }
function kk_rez_cis($r) { if (is_array($r) && isset($r['cislo'])) $r['cislo'] = kk_cislo_vs($r['cislo']); return $r; }
function kk_cislo_nove($rada, $c) { $rada = preg_replace('/\D/', '', (string) $rada); if ($rada === '') $rada = date('y'); return $rada . str_pad((string) $c, 4, '0', STR_PAD_LEFT); }
function kk_rez_uloz($r, $rev = null) {
  $r = kk_rez_cis($r);
  if (!is_array($r) || empty($r['id']) || !preg_match('/^[A-Za-z0-9_-]{1,40}$/', (string) $r['id'])) return false;
  $rev = $rev ?: kk_rev();
  kk_db()->prepare("INSERT INTO kk_rezervace (id, cislo, stav, od, `do`, jmeno, email, stok, data, smazano, rev, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, NOW(), NOW())
                    ON DUPLICATE KEY UPDATE cislo = VALUES(cislo), stav = VALUES(stav), od = VALUES(od), `do` = VALUES(`do`), jmeno = VALUES(jmeno),
                      email = VALUES(email), stok = VALUES(stok), data = VALUES(data), smazano = 0, rev = VALUES(rev), updated_at = NOW()")
    ->execute([$r['id'], substr((string) ($r['cislo'] ?? ''), 0, 30), substr((string) ($r['stav'] ?? 'pop'), 0, 5),
               kk_datum($r['od'] ?? null), kk_datum($r['do'] ?? null), mb_substr((string) ($r['jmeno'] ?? ''), 0, 160),
               mb_substr((string) ($r['email'] ?? ''), 0, 190), ($r['stok'] ?? '') !== '' ? substr((string) $r['stok'], 0, 64) : null,
               json_encode($r, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $rev]);
  return true;
}
/* jen to, co web potřebuje ke kontrole obsazenosti míst a vybavení – žádné osobní údaje */
/* veřejné id rezervace: bez času vytvoření a pořadového čísla (audit N7), pro stejnou rezervaci vždy stejné */
function kk_verejne_id($id) { return 'v' . substr(hash_hmac('sha256', (string) $id, 'verejne-id:' . kk_env('APP_KEY', 'kk')), 0, 12); }
function kk_rez_verejna($r) {
  $o = ['id' => kk_verejne_id($r['id'] ?? ''), 'stav' => $r['stav'] ?? '', 'od' => $r['od'] ?? '', 'do' => $r['do'] ?? '', 'mista' => $r['mista'] ?? []];
  if (!empty($r['lode']) && is_array($r['lode'])) {
    $l = $r['lode'];
    $o['lode'] = ['den' => $l['den'] ?? null, 'dni' => $l['dni'] ?? 1, 'kusy' => $l['kusy'] ?? new stdClass()];
    if (!empty($l['vydano'])) $o['lode']['vydano'] = ['kusy' => $l['vydano']['kusy'] ?? new stdClass()];
    if (!empty($l['vraceno']) && is_array($l['vraceno'])) $o['lode']['vraceno'] = array_map(function ($v) { return ['kusy' => $v['kusy'] ?? new stdClass()]; }, $l['vraceno']);
  }
  return $o;
}
/* noci od ≤ noc < do → [od, do) se překrývá */
function kk_kolize($mista, $od, $do, $krome = null) {
  if (!$mista || !$od || !$do || $od >= $do) return [];
  $s = kk_db()->prepare("SELECT id, data FROM kk_rezervace WHERE smazano = 0 AND stav <> 'zru' AND od < ? AND `do` > ?");
  $s->execute([$do, $od]);
  $ch = [];
  foreach ($s->fetchAll() as $x) {
    if ($krome && $x['id'] === $krome) continue;
    $d = json_decode($x['data'], true) ?: [];
    if (!empty($d['ukazka'])) continue; /* zkušební data skutečné rezervaci nebrání */
    foreach (array_intersect($mista, $d['mista'] ?? []) as $m) $ch[$m] = 1;
  }
  return array_keys($ch);
}
function kk_m_datum($d) { $p = explode('-', (string) $d); return count($p) === 3 ? ((int) $p[2]) . '. ' . ((int) $p[1]) . '. ' . $p[0] : (string) $d; }
function kk_misto_nazev($m) { $p = explode('-', (string) $m); return ['chatka' => 'chatka ', 'podsad' => 'podsadový stan ', 'teepee' => 'teepee'][$p[0]] . ($p[0] === 'teepee' ? '' : ($p[1] ?? '')); }
function kk_misto_ok($m) {
  if (!preg_match('/^(chatka|podsad|teepee)-(\d{1,2})$/', $m, $x)) return false;
  $n = (int) $x[2];
  return ($x[1] === 'chatka' && $n >= 1 && $n <= 20) || ($x[1] === 'podsad' && $n >= 1 && $n <= 11) || ($x[1] === 'teepee' && $n === 1);
}

/* ---------------- soubory (fotky) ---------------- */
function kk_data_dir($pod) {
  $d = dirname(__DIR__) . '/data';
  if (!is_dir($d)) { @mkdir($d, 0755, true); }
  if (!is_file("$d/.htaccess")) @file_put_contents("$d/.htaccess", "# jen obrázky – žádné skripty\n<FilesMatch \"\\.(php|phtml|phar|pl|py|cgi|sh)$\">\n  Require all denied\n</FilesMatch>\nOptions -Indexes\n");
  $p = "$d/$pod";
  if (!is_dir($p)) @mkdir($p, 0755, true);
  return $p;
}
function kk_obrazek($pole, $max = 10485760) {
  if (empty($_FILES[$pole]) || $_FILES[$pole]['error'] !== UPLOAD_ERR_OK) return null;
  $f = $_FILES[$pole];
  if ($f['size'] > $max) kk_chyba('Soubor je moc velký.', 413);
  $i = @getimagesize($f['tmp_name']);
  $typy = ['image/webp' => 'webp', 'image/jpeg' => 'jpg', 'image/png' => 'png'];
  if (!$i || !isset($typy[$i['mime']])) kk_chyba('Soubor není obrázek (WebP, JPG, PNG).', 415);
  return ['tmp' => $f['tmp_name'], 'ext' => $typy[$i['mime']], 'w' => $i[0], 'h' => $i[1], 'size' => $f['size']];
}
function kk_id($p) { return $p . base_convert((string) kk_ms(), 10, 36) . bin2hex(random_bytes(3)); }

/* ---------------- e-maily (SMTP z .env, bez dalších knihoven) ---------------- */
function kk_hlavicka($t) { return '=?UTF-8?B?' . base64_encode($t) . '?='; }
function kk_adresa($email, $jmeno = '') {
  $email = trim(str_replace(["\r", "\n", '<', '>'], '', (string) $email));
  return $jmeno !== '' ? kk_hlavicka($jmeno) . " <$email>" : "<$email>";
}
function kk_mail($komu, $predmet, $html, $text, $odpovedet = '', $obrazky = [], $odJmeno = '', $prilohy = []) {
  $komu = trim((string) $komu);
  if (!filter_var($komu, FILTER_VALIDATE_EMAIL)) throw new Exception('Neplatná adresa příjemce.');
  $od = kk_env('MAIL_FROM_ADDRESS', kk_env('MAIL_USERNAME', ''));
  if (!filter_var($od, FILTER_VALIDATE_EMAIL)) throw new Exception('Chybí MAIL_FROM_ADDRESS v .env.');
  $predmet = trim(preg_replace('/[\r\n]+/', ' ', (string) $predmet));
  $hr = 'kk' . bin2hex(random_bytes(8));
  $dom = substr(strrchr($od, '@'), 1);
  $h = [
    'Date: ' . date('r'),
    'From: ' . kk_adresa($od, $odJmeno !== '' ? $odJmeno : kk_env('MAIL_FROM_NAME', 'Kemp Krumlov')),
    'To: ' . kk_adresa($komu),
    'Subject: ' . kk_hlavicka($predmet),
    'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . $dom . '>',
    'MIME-Version: 1.0',
    'Content-Type: multipart/alternative; boundary="' . $hr . '"',
  ];
  if ($odpovedet && filter_var($odpovedet, FILTER_VALIDATE_EMAIL)) $h[] = 'Reply-To: ' . kk_adresa($odpovedet);
  $alt = "--$hr\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode((string) $text))
        . "--$hr\r\nContent-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode((string) $html))
        . "--$hr--\r\n";
  if ($obrazky) {
    /* obrázky vložené do e-mailu (QR platba): multipart/related, v HTML jako cid:<id> */
    $hrR = 'kr' . bin2hex(random_bytes(8));
    foreach ($h as $i => $x) if (strpos($x, 'Content-Type:') === 0) $h[$i] = 'Content-Type: multipart/related; boundary="' . $hrR . '"';
    $telo = "--$hrR\r\nContent-Type: multipart/alternative; boundary=\"$hr\"\r\n\r\n" . $alt;
    foreach ($obrazky as $cid => $o) $telo .= "--$hrR\r\nContent-Type: {$o['typ']}; name=\"$cid.{$o['ext']}\"\r\nContent-Transfer-Encoding: base64\r\nContent-ID: <$cid>\r\nContent-Disposition: inline; filename=\"$cid.{$o['ext']}\"\r\n\r\n" . chunk_split(base64_encode($o['data']));
    $telo .= "--$hrR--\r\n";
  } else $telo = $alt;
  if ($prilohy) {
    /* přílohy (PDF faktury): multipart/mixed – nejdřív text e-mailu, pak soubory */
    $hrM = 'km' . bin2hex(random_bytes(8)); $ct = '';
    foreach ($h as $i => $x) if (strpos($x, 'Content-Type:') === 0) { $ct = substr($x, 14); $h[$i] = 'Content-Type: multipart/mixed; boundary="' . $hrM . '"'; }
    $mix = "--$hrM\r\nContent-Type: $ct\r\n\r\n" . $telo;
    foreach ($prilohy as $o) { $jm = preg_replace('/[^A-Za-z0-9._-]/', '_', (string) $o['jmeno']);
      $mix .= "--$hrM\r\nContent-Type: {$o['typ']}; name=\"$jm\"\r\nContent-Transfer-Encoding: base64\r\nContent-Disposition: attachment; filename=\"$jm\"\r\n\r\n" . chunk_split(base64_encode($o['data'])); }
    $telo = $mix . "--$hrM--\r\n";
  }
  if (kk_env('MAIL_MAILER', 'smtp') === 'mail' || !kk_env('MAIL_HOST')) {
    $hh = array_values(array_filter($h, function ($x) { return strpos($x, 'To: ') !== 0 && strpos($x, 'Subject: ') !== 0; }));
    if (!mail($komu, kk_hlavicka($predmet), $telo, implode("\r\n", $hh), '-f' . $od)) throw new Exception('Odeslání přes mail() selhalo.');
    return true;
  }
  kk_smtp($od, $komu, implode("\r\n", $h) . "\r\n\r\n" . $telo);
  return true;
}
function kk_smtp($od, $komu, $zprava) {
  $host = kk_env('MAIL_HOST'); $port = (int) kk_env('MAIL_PORT', '587');
  $sif = strtolower(kk_env('MAIL_ENCRYPTION', $port === 465 ? 'ssl' : 'tls'));
  $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'SNI_enabled' => true, 'peer_name' => $host]]);
  $s = @stream_socket_client(($sif === 'ssl' ? 'ssl://' : 'tcp://') . "$host:$port", $en, $es, 20, STREAM_CLIENT_CONNECT, $ctx);
  if (!$s) throw new Exception("SMTP: nelze se připojit k $host:$port ($es)");
  stream_set_timeout($s, 20);
  $cti = function () use ($s) { $o = ''; while (($r = fgets($s, 1024)) !== false) { $o .= $r; if (strlen($r) < 4 || $r[3] !== '-') break; } return $o; };
  $pis = function ($c, $ok) use ($s, $cti) { if ($c !== null) fwrite($s, $c . "\r\n"); $r = $cti(); if (!in_array(substr($r, 0, 3), (array) $ok, true)) throw new Exception('SMTP: ' . trim($r)); return $r; };
  try {
    $pis(null, '220');
    $ja = 'kemp-krumlov.cz';
    $pis("EHLO $ja", '250');
    if ($sif === 'tls') {
      $pis('STARTTLS', '220');
      if (!stream_socket_enable_crypto($s, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | (defined('STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT') ? STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT : 0))) throw new Exception('SMTP: TLS se nepodařilo zapnout.');
      $pis("EHLO $ja", '250');
    }
    if (kk_env('MAIL_USERNAME')) {
      $pis('AUTH LOGIN', '334');
      $pis(base64_encode(kk_env('MAIL_USERNAME')), '334');
      $pis(base64_encode(kk_env('MAIL_PASSWORD', '')), '235');
    }
    $pis("MAIL FROM:<$od>", '250');
    $pis("RCPT TO:<$komu>", ['250', '251']);
    $pis('DATA', '354');
    $z = preg_replace('/^\./m', '..', preg_replace("/\r\n|\r|\n/", "\r\n", $zprava));
    $pis($z . "\r\n.", '250');
    $pis('QUIT', ['221', '250']);
  } finally { fclose($s); }
}
/* adresa kempu pro upozornění: Nastavení rezervací → e-mail kempu, jinak KEMP_NOTIFY_EMAIL z .env */
function kk_email_kemp() {
  $n = kk_kv('rez.nast', []);
  $e = trim((string) ($n['emailKemp'] ?? ''));
  return filter_var($e, FILTER_VALIDATE_EMAIL) ? $e : kk_env('KEMP_NOTIFY_EMAIL', kk_env('MAIL_FROM_ADDRESS', ''));
}

/* ---------------- záznam odeslaných e-mailů (v rezervaci, r.maily) ---------------- */
function kk_maily($r) { return (array) ($r['maily'] ?? []); }
/* zapíše odeslání; vrací true, když se má rezervace uložit */
function kk_maily_zapis(&$r, $druh, $kdy) {
  $r['maily'] = (array) ($r['maily'] ?? []); $r['maily'][$druh] = $kdy;
  return true;
}

/* ---------------- záloha databáze ----------------
   Všechny tabulky kk_* jako SQL (gzip) do <kořen FTP>/private/zalohy/ – mimo web.
   Cron ji dělá jednou denně (ostrý web), správce ji může spustit a stáhnout v Nastavení → Záloha dat. */
const KK_ZALOHY_DRZET = 30;
/* veřejný klíč pro šifrování záloh (ZALOHA_VEREJNY_KLIC v .env, PEM; \n smí být napsané jako text) */
function kk_zaloha_klic() {
  $k = trim(str_replace('\\n', "\n", (string) kk_env('ZALOHA_VEREJNY_KLIC', '')), " \t\n\r\"'");
  if ($k === '') return null;
  $p = openssl_pkey_get_public($k);
  if (!$p) throw new Exception('ZALOHA_VEREJNY_KLIC v .env není platný veřejný klíč – záloha se nešifrovaná neuloží.');
  return $p;
}
function kk_zalohy_dir() {
  $www = dirname(__DIR__);
  $d = dirname($www) . '/private/zalohy';
  if (!is_dir($d)) @mkdir($d, 0700, true);
  if (is_dir($d) && !is_file("$d/.htaccess")) @file_put_contents("$d/.htaccess", "Require all denied\nDeny from all\n");
  return $d;
}
function kk_meta($k, $v = null) {
  $db = kk_db();
  if ($v === null) { $s = $db->prepare("SELECT v FROM kk_meta WHERE k = ?"); $s->execute([$k]); $x = $s->fetchColumn(); return $x === false ? null : $x; }
  $db->prepare("REPLACE INTO kk_meta (k, v) VALUES (?, ?)")->execute([$k, (string) $v]);
  return $v;
}
/* jednorázové doplnění fotek přidaných přímo na web (api/galerie-doplnit.json, 12/2026: 23 fotek ze staré fotogalerie)
   na konec galerie kempu. Když galerie v databázi ještě není, nic se nevkládá – převezme je z index.html sama při prvním otevření. */
function kk_galerie_doplnit($db) {
  $klic = 'galerie_doplneno_2026_12';
  try {
    if (kk_meta($klic)) return;
    $max = $db->query("SELECT COUNT(*) AS n, MAX(poradi) AS m FROM kk_fotky WHERE web = 'kemp'")->fetch();
    $L = json_decode((string) @file_get_contents(__DIR__ . '/galerie-doplnit.json'), true);
    if ((int) $max['n'] > 0 && is_array($L)) {
      $s = $db->prepare("INSERT IGNORE INTO kk_fotky (id, web, poradi, data, updated_at) VALUES (?, 'kemp', ?, ?, NOW())");
      $po = (int) $max['m'] + 1;
      foreach ($L as $p) {
        $f = ['id' => (string) $p['id'], 'popis' => (string) $p['popis'], 'kat' => (string) $p['kat'], 'poradi' => $po, 'viditelna' => true,
              'src' => (string) $p['src'], 'full' => '', 'w' => (int) $p['w'], 'h' => (int) $p['h'], 'velikost' => 0, 'pridano' => kk_ms(), 'zdroj' => 'web'];
        $s->execute([$f['id'], $po++, json_encode($f, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
      }
    }
    kk_meta($klic, (string) time());
  } catch (Throwable $e) {}
}
function kk_zaloha_db($kdo = 'Systém') {
  @set_time_limit(300);
  $dir = kk_zalohy_dir();
  if (!is_dir($dir) || !is_writable($dir)) throw new Exception('Složka pro zálohy není zapisovatelná: ' . $dir);
  $jm = 'kk-' . date('Y-m-d-Hi') . '.sql.gz'; $cesta = "$dir/$jm"; $tmp = "$cesta.part";
  $db = kk_pdo(false);
  $db->setAttribute(PDO::MYSQL_ATTR_USE_BUFFERED_QUERY, false);
  $tab = []; foreach (kk_db()->query("SHOW TABLES LIKE 'kk\\_%'")->fetchAll(PDO::FETCH_NUM) as $x) $tab[] = $x[0];
  $gz = gzopen($tmp, 'wb6'); if (!$gz) throw new Exception('Nelze zapsat zálohu.');
  $radku = 0;
  try {
    gzwrite($gz, "-- Kemp Krumlov – záloha databáze " . date('Y-m-d H:i:s') . " ($kdo)\nSET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n\n");
    foreach ($tab as $t) {
      $c = kk_db()->query("SHOW CREATE TABLE `$t`")->fetch(PDO::FETCH_NUM);
      gzwrite($gz, "DROP TABLE IF EXISTS `$t`;\n" . $c[1] . ";\n");
      $q = $db->query("SELECT * FROM `$t`"); $buf = []; 
      while ($r = $q->fetch(PDO::FETCH_NUM)) {
        $buf[] = '(' . implode(',', array_map(function ($v) { return $v === null ? 'NULL' : kk_db()->quote((string) $v); }, $r)) . ')';
        $radku++;
        if (count($buf) >= 100) { gzwrite($gz, "INSERT INTO `$t` VALUES\n" . implode(",\n", $buf) . ";\n"); $buf = []; }
      }
      $q->closeCursor();
      if ($buf) gzwrite($gz, "INSERT INTO `$t` VALUES\n" . implode(",\n", $buf) . ";\n");
      gzwrite($gz, "\n");
    }
    gzwrite($gz, "SET FOREIGN_KEY_CHECKS=1;\n-- konec zálohy\n");
  } catch (Throwable $e) { gzclose($gz); @unlink($tmp); throw $e; }
  gzclose($gz);
  /* audit N11: s veřejným klíčem v .env se záloha zašifruje (RSA + AES-256) a nešifrovaná nezůstane; soukromý klíč na serveru není */
  if (($pk = kk_zaloha_klic())) {
    $data = file_get_contents($tmp); @unlink($tmp);
    $iv = random_bytes(16);
    if (!openssl_seal($data, $sif, $ek, [$pk], 'aes-256-cbc', $iv)) throw new Exception('Zálohu se nepodařilo zašifrovat (zkontrolujte ZALOHA_VEREJNY_KLIC).');
    $jm .= '.enc'; $cesta .= '.enc';
    file_put_contents($tmp, 'KKZ1' . pack('n', strlen($ek[0])) . $ek[0] . $iv . $sif);
    unset($data, $sif);
  }
  rename($tmp, $cesta);
  /* staré automatické zálohy pryč – drží se posledních KK_ZALOHY_DRZET */
  $vse = array_merge(glob("$dir/kk-*.sql.gz") ?: [], glob("$dir/kk-*.sql.gz.enc") ?: []); rsort($vse);
  foreach (array_slice($vse, KK_ZALOHY_DRZET) as $f) @unlink($f);
  kk_meta('zaloha_posledni', json_encode(['kdy' => time(), 'soubor' => $jm, 'tabulek' => count($tab), 'radku' => $radku, 'kdo' => $kdo], JSON_UNESCAPED_UNICODE));
  kk_meta('zaloha_chyba', '');
  return ['soubor' => $jm, 'velikost' => filesize($cesta), 'tabulek' => count($tab), 'radku' => $radku];
}
function kk_zalohy_seznam() {
  $o = [];
  foreach (array_merge(glob(kk_zalohy_dir() . '/kk-*.sql.gz') ?: [], glob(kk_zalohy_dir() . '/kk-*.sql.gz.enc') ?: []) as $f) $o[] = ['soubor' => basename($f), 'velikost' => filesize($f), 'kdy' => filemtime($f) * 1000];
  usort($o, function ($a, $b) { return strcmp($b['soubor'], $a['soubor']); });
  return $o;
}
/* cron: jednou denně po 2. hodině ráno (nebo když poslední záloha je starší než 26 h) */
function kk_zaloha_cron() {
  $p = json_decode((string) kk_meta('zaloha_posledni'), true) ?: [];
  $kdy = (int) ($p['kdy'] ?? 0);
  if ($kdy && date('Y-m-d', $kdy) === date('Y-m-d')) return 'dnes hotovo';
  if ((int) date('G') < 2 && $kdy > time() - 26 * 3600) return 'počká na noc';
  try { $z = kk_zaloha_db(); return 'ok ' . $z['soubor']; }
  catch (Throwable $e) { kk_meta('zaloha_chyba', date('Y-m-d H:i') . ' ' . $e->getMessage()); error_log('KK zaloha: ' . $e->getMessage()); return 'chyba'; }
}

/* ---------------- pravidelné úlohy (stav vody, propadlé zálohy) ----------------
   Spouští je samy stránky webu (nejvýš jednou za hodinu, na pozadí),
   případně cron na hostingu: /api/?a=cron&klic=<CRON_KEY z .env> */
function kk_cron_due() { $c = kk_kv('cron', []); return (time() - (int) ($c['kdy'] ?? 0)) > 3000; }
function kk_cron() {
  $db = kk_db();
  if (!(int) $db->query("SELECT GET_LOCK('kk_cron', 0)")->fetchColumn()) return ['bezi' => true];
  if (!kk_cron_due() && empty($GLOBALS['KK_CRON_VZDY'])) return ['brzy' => true];
  @set_time_limit(240); ignore_user_abort(true);
  require_once __DIR__ . '/maily.php';
  $o = [];
  kk_kv_uloz('cron', json_encode(['kdy' => time()]), 'Systém');
  try { $o['voda'] = kk_voda(); } catch (Throwable $e) { $o['voda'] = 'chyba: ' . $e->getMessage(); error_log('KK voda: ' . $e->getMessage()); }
  /* nejdřív platby z banky, až potom rušení – záloha zaplacená v den splatnosti se tak stihne spárovat */
  try { require_once __DIR__ . '/platby.php'; if (function_exists('kk_platby_cron')) $o['platby'] = kk_platby_cron(); }
  catch (Throwable $e) { $o['platby'] = 'chyba'; error_log('KK platby cron: ' . $e->getMessage()); }
  try { $o['propadle'] = kk_propadle(); } catch (Throwable $e) { $o['propadle'] = 'chyba'; error_log('KK propadle: ' . $e->getMessage()); }
  try { $o['maily'] = kk_auto_maily(20); } catch (Throwable $e) { $o['maily'] = 'chyba'; error_log('KK auto maily: ' . $e->getMessage()); }
  $o['zaloha'] = kk_zaloha_cron();
  kk_meta('cron_posledni', json_encode(['kdy' => time(), 'vysledek' => $o], JSON_UNESCAPED_UNICODE));
  return $o;
}
/* rezervace se zálohou, která nepřišla do splatnosti → zrušit a poslat e-mail „Rezervace propadla“.
   Když už přišla aspoň část zálohy (spárovaná platba z banky), rezervace se neruší –
   do historie se zapíše upozornění a e-mail dostane kemp, ať se domluví s hostem. */
function kk_propadle($nanecisto = false) {
  $db = kk_db(); $dnes = date('Y-m-d'); $n = 0; $seznam = []; $castecne = [];
  if (!function_exists('kk_platby_prijato')) { try { require_once __DIR__ . '/platby.php'; } catch (Throwable $e) {} }
  foreach ($db->query("SELECT data FROM kk_rezervace WHERE smazano = 0 AND stav = 'pop'")->fetchAll() as $x) {
    $r = kk_rez_cis(json_decode($x['data'], true));
    if (!empty($r['ukazka'])) continue; /* zkušební data se samy neruší */
    $p = $r['platba'] ?? [];
    if (($p['stav'] ?? '') !== 'ceka' || empty($p['splatnost']) || $p['splatnost'] >= $dnes) continue;
    $prijato = 0.0;
    if (function_exists('kk_platby_prijato')) { try { $prijato = (float) kk_platby_prijato($r['id']); } catch (Throwable $e) { $prijato = 0.0; } }
    if ($prijato > 0) {
      $castecne[] = ($r['cislo'] ?? $r['id']) . ' (přišlo ' . round($prijato) . ' z ' . round(kk_n($p['zaloha'] ?? 0)) . ' Kč)';
      if ($nanecisto || !empty($p['castecneHlaseno'])) continue;
      $r['platba']['castecneHlaseno'] = kk_ms();
      $r['hist'] = array_slice(array_merge((array) ($r['hist'] ?? []), [['t' => kk_ms(), 'kdo' => 'Systém', 'co' => 'Po splatnosti přišlo jen ' . round($prijato) . ' Kč ze zálohy ' . round(kk_n($p['zaloha'] ?? 0)) . ' Kč – rezervace se nezrušila, domluvte se s hostem.']]), -200);
      kk_rez_uloz($r);
      try { require_once __DIR__ . '/maily.php'; kk_mail(kk_email_kemp(), 'Částečná záloha po splatnosti: ' . ($r['cislo'] ?? '') . ' ' . ($r['jmeno'] ?? ''),
        '<p>Rezervace <b>' . htmlspecialchars((string) ($r['cislo'] ?? '')) . '</b> (' . htmlspecialchars((string) ($r['jmeno'] ?? '')) . ') má po splatnosti zaplaceno jen ' . round($prijato) . ' Kč ze zálohy ' . round(kk_n($p['zaloha'] ?? 0)) . ' Kč.</p><p>Systém ji nezrušil. Domluvte se prosím s hostem a v administraci rezervaci potvrďte nebo zrušte.</p>',
        'Rezervace ' . ($r['cislo'] ?? '') . ' má po splatnosti zaplaceno jen ' . round($prijato) . ' Kč ze zálohy. Systém ji nezrušil – domluvte se s hostem.'); } catch (Throwable $e) { error_log('KK castecna: ' . $e->getMessage()); }
      continue;
    }
    if ($nanecisto) { $seznam[] = ($r['cislo'] ?? $r['id']) . ' (splatnost ' . $p['splatnost'] . ')'; continue; }
    $r['stav'] = 'zru';
    $r['hist'] = array_slice(array_merge((array) ($r['hist'] ?? []), [['t' => kk_ms(), 'kdo' => 'Systém', 'co' => 'Propadla – záloha nepřišla do ' . $p['splatnost']]]), -200);
    kk_rez_uloz($r); $n++;
    try { require_once __DIR__ . '/maily.php'; kk_posli_maily_rez($r['id'], ['propadla']); } catch (Throwable $e) { error_log('KK propadla mail: ' . $e->getMessage()); }
  }
  return $nanecisto ? ['zrusilo_by_se' => $seznam, 'castecne_zaplaceno' => $castecne] : ['zruseno' => $n, 'castecne' => $castecne];
}
/* ČHMÚ – operativní data (opendata.chmi.cz/hydrology/now/data/), uloží se jako kkt.voda.data pro web */
const KK_VODA_STANICE = [['0-203-1-109000', 'Vyšší Brod'], ['0-203-1-CB110100', 'Český Krumlov']];
function kk_stahni($url) {
  if (function_exists('curl_init')) {
    $c = curl_init($url);
    curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_CONNECTTIMEOUT => 5, CURLOPT_FOLLOWLOCATION => true, CURLOPT_USERAGENT => 'kemp-krumlov.cz']);
    $t = curl_exec($c); $k = curl_getinfo($c, CURLINFO_HTTP_CODE); curl_close($c);
    return $k === 200 ? $t : false;
  }
  return @file_get_contents($url, false, stream_context_create(['http' => ['timeout' => 10, 'header' => "User-Agent: kemp-krumlov.cz\r\n"]]));
}
function kk_voda() {
  $st = []; $dny = kk_kv('voda.dny', []); $cas = '';
  foreach (KK_VODA_STANICE as $i => $s) {
    $t = kk_stahni((getenv('KK_VODA_URL') ?: 'https://opendata.chmi.cz/hydrology/now/data/') . $s[0] . '.json');
    if (!$t) continue;
    $j = json_decode($t, true);
    $ts = [];
    foreach ((array) ($j['objList'][0]['tsList'] ?? []) as $x) $ts[$x['tsConID'] ?? ''] = (array) ($x['tsData'] ?? []);
    $Q = $ts['Q'] ?? []; $H = $ts['H'] ?? []; $T = $ts['TH'] ?? [];
    $posl = function ($a) { for ($k = count($a) - 1; $k >= 0; $k--) if (isset($a[$k]['value']) && $a[$k]['value'] !== null) return $a[$k]; return null; };
    $q = $posl($Q); $h = $posl($H); $tt = $posl($T);
    if (!$q && !$h) continue;
    $tr = 0;
    if ($q && count($Q) > 18) { $pred = $Q[count($Q) - 19]['value'] ?? null; if ($pred) { $d = ($q['value'] - $pred) / max(0.1, $pred); $tr = $d > 0.03 ? 1 : ($d < -0.03 ? -1 : 0); } }
    $st[] = ['n' => $s[1], 'q' => $q ? round($q['value'], 1) : null, 'h' => $h ? (int) round($h['value']) : null, 't' => $tt ? round($tt['value'], 1) : null, 'tr' => $tr];
    if ($i === 0 && $q) {
      $cas = date('H:i', strtotime($q['dt']));
      $sum = 0; $n = 0; foreach ($Q as $x) if (isset($x['value'])) { $sum += $x['value']; $n++; }
      if ($n) $dny[date('Y-m-d', strtotime($q['dt']))] = round($sum / $n, 1);
    }
  }
  if (!$st || $st[0]['q'] === null) return 'bez dat';
  ksort($dny); $dny = array_slice($dny, -7, 7, true);
  kk_kv_uloz('voda.dny', json_encode($dny), 'ČHMÚ');
  $hist = [];
  foreach ($dny as $d => $q) { $t = strtotime($d); $hist[] = ['d' => date('j', $t) . '. ' . date('n', $t) . '.', 'q' => $q]; }
  if (count($hist) < 2) array_unshift($hist, $hist[0]);
  kk_kv_uloz('voda.data', json_encode(['cas' => $cas, 'st' => $st, 'hist' => $hist, 'zdroj' => 'ČHMÚ'], JSON_UNESCAPED_UNICODE), 'ČHMÚ');
  return 'ok';
}

/* ---------------- lodě a vybavení: stejná pravidla jako KKR.lodeChybi v js/cenik.js ---------------- */
const KK_SKLAD0 = ['lode' => ['kanoe' => ['ks' => 30, 'padla' => 2, 'vesty' => 3, 'barely' => 1], 'raft4' => ['ks' => 10, 'padla' => 4, 'vesty' => 4, 'barely' => 1],
  'raft6' => ['ks' => 8, 'padla' => 6, 'vesty' => 6, 'barely' => 2], 'raft8' => ['ks' => 4, 'padla' => 8, 'vesty' => 8, 'barely' => 2], 'baraka' => ['ks' => 6, 'padla' => 2, 'vesty' => 2, 'barely' => 1]],
  'vyb' => ['padla' => 200, 'vesty' => 230, 'barely' => 70]];
const KK_LODE0 = ['kanoe' => 3, 'raft4' => 4, 'raft6' => 6, 'raft8' => 8, 'baraka' => 2];
function kk_sklad($nast) {
  $s = (array) ($nast['sklad'] ?? []);
  $typy = KK_LODE0;
  $c = kk_kv('cenik', null);
  if (is_array($c) && !empty($c['polozky'])) {
    $t = [];
    foreach ($c['polozky'] as $p) if (($p['kat'] ?? '') === 'lode' && ($p['skryt'] ?? 0) !== 1) $t[$p['k']] = (int) ($p['osob'] ?? 2) ?: 2;
    if ($t) $typy = $t;
  }
  $o = ['lode' => [], 'vyb' => array_merge(KK_SKLAD0['vyb'], (array) ($s['vyb'] ?? []))];
  foreach ($typy as $k => $os) $o['lode'][$k] = array_merge(['ks' => 0, 'padla' => $os, 'vesty' => $os, 'barely' => 1], KK_SKLAD0['lode'][$k] ?? [], (array) ($s['lode'][$k] ?? []));
  return $o;
}
function kk_lode_dny($l) {
  $r = []; if (empty($l['den'])) return $r;
  $t = strtotime($l['den']); $n = max(1, (int) ($l['dni'] ?? 1));
  for ($i = 0; $i < $n && $i < 60; $i++) $r[] = date('Y-m-d', strtotime("+$i day", $t));
  return $r;
}
function kk_lode_pocet($l) { $n = 0; foreach ((array) ($l['kusy'] ?? []) as $v) $n += (int) $v; return $n; }
function kk_lode_potreba($l, $S) {
  $o = ['padla' => 0, 'vesty' => 0, 'barely' => 0];
  foreach ((array) ($l['kusy'] ?? []) as $k => $n) { $n = (int) $n; if (!$n) continue; $o[$k] = ($o[$k] ?? 0) + $n;
    if (isset($S['lode'][$k])) { $t = $S['lode'][$k]; $o['padla'] += $n * (int) $t['padla']; $o['vesty'] += $n * (int) $t['vesty']; $o['barely'] += $n * (int) $t['barely']; } }
  return $o;
}
function kk_lode_ven($r) {
  $l = $r['lode'] ?? []; $o = []; if (empty($l['vydano'])) return $o;
  foreach ((array) ($l['vydano']['kusy'] ?? []) as $k => $v) $o[$k] = (int) $v;
  foreach ((array) ($l['vraceno'] ?? []) as $v) foreach ((array) ($v['kusy'] ?? []) as $k => $x) $o[$k] = ($o[$k] ?? 0) - (int) $x;
  return array_filter($o, function ($x) { return $x > 0; });
}
/* vrací seznam toho, co chybí (prázdné = je dost) */
function kk_lode_chybi($l) {
  if (!is_array($l) || !kk_lode_pocet($l) || empty($l['den'])) return [];
  $nast = kk_kv('rez.nast', []); $S = kk_sklad($nast);
  $cel = $S['vyb']; foreach ($S['lode'] as $k => $t) $cel[$k] = (int) $t['ks'];
  foreach ((array) ($nast['poskozeno'] ?? []) as $x) if (!empty($x['k']) && (int) ($x['ks'] ?? 0) > 0 && isset($cel[$x['k']])) $cel[$x['k']] = max(0, $cel[$x['k']] - (int) $x['ks']);
  $dny = kk_lode_dny($l); $dnes = date('Y-m-d');
  $rez = [];
  $s = kk_db()->prepare("SELECT data FROM kk_rezervace WHERE smazano = 0 AND stav <> 'zru' AND (`do` IS NULL OR `do` >= ?)");
  $s->execute([date('Y-m-d', strtotime(min($dny[0], $dnes) . ' -70 days'))]);
  foreach ($s->fetchAll() as $x) { $r = json_decode($x['data'], true); if (!empty($r['lode']) && kk_lode_pocet($r['lode']) && empty($r['ukazka'])) $rez[] = $r; }
  $volno = $cel;
  foreach ($dny as $d) {
    $obs = [];
    foreach ($rez as $r) {
      $dn = kk_lode_dny($r['lode']); if (!$dn) continue; $v = !empty($r['lode']['vydano']); $p = null;
      if ($v && $d === $dnes && $d >= $dn[0]) $p = kk_lode_ven($r);
      else if (in_array($d, $dn, true)) $p = kk_lode_potreba($r['lode'], $S);
      else if ($v && $d > end($dn) && $d <= $dnes) $p = kk_lode_ven($r);
      if ($p) foreach ($p as $k => $n) $obs[$k] = ($obs[$k] ?? 0) + (int) $n;
    }
    foreach ($cel as $k => $c) $volno[$k] = min($volno[$k], $c - ($obs[$k] ?? 0));
  }
  $ch = [];
  foreach (kk_lode_potreba($l, $S) as $k => $n) if ($n > ($volno[$k] ?? 0)) $ch[] = $k;
  return $ch;
}

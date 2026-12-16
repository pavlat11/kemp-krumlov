<?php
/* =====================================================================
   Kemp Krumlov – KONTROLA SYSTÉMU (Nastavení → Kontrola systému, jen správce)
   /api/?a=kontrola (POST)          projde vše a vrátí výsledek; uloží ho do kk_meta 'kontrola_posledni'
   /api/?a=kontrola_posledni (GET)  poslední uložený výsledek

   Kontroly JEN ČTOU: žádná změna rezervací, plateb, docházky ani nastavení.
   Jediný zápis je uložení výsledku (kk_meta). Spojení s poštovním serverem
   se jen přihlásí a odpojí (QUIT) – e-mail neodejde. Zkušební e-mail je
   samostatná akce a=mail_test na výslovné kliknutí.
   Stav: ok (zelená) · warn (oranžová) · err (červená) · info (šedá, jen pro informaci).
   ===================================================================== */
if (!defined('KK_API')) { http_response_code(403); exit; }

function kk_kt_cas($s) { /* sekundy → „před 5 minutami“ */
  $s = max(0, (int) $s);
  if ($s < 90) return 'před chvílí';
  if ($s < 3600) { $m = (int) round($s / 60); return 'před ' . $m . ' ' . ($m < 5 ? 'minutami' : 'minutami'); }
  if ($s < 172800) { $h = (int) round($s / 3600); return 'před ' . $h . ' ' . ($h === 1 ? 'hodinou' : 'hodinami'); }
  return 'před ' . (int) round($s / 86400) . ' dny';
}
function kk_kt_dt($t) { return date('j. n. Y G:i', (int) $t); }
function kk_kt_n($n, $a) { $n = (int) $n; return $n . ' ' . ($n === 1 ? $a[0] : ($n >= 2 && $n <= 4 ? $a[1] : $a[2])); }
function kk_kt_gb($b) { return $b >= 1073741824 ? str_replace('.', ',', (string) round($b / 1073741824, 1)) . ' GB' : (int) round($b / 1048576) . ' MB'; }

/* přihlásí se k SMTP serveru a hned odpojí – nic neposílá */
function kk_kt_smtp() {
  $host = kk_env('MAIL_HOST'); $port = (int) kk_env('MAIL_PORT', '587');
  $sif = strtolower(kk_env('MAIL_ENCRYPTION', $port === 465 ? 'ssl' : 'tls'));
  $ctx = stream_context_create(['ssl' => ['verify_peer' => true, 'verify_peer_name' => true, 'SNI_enabled' => true, 'peer_name' => $host]]);
  $s = @stream_socket_client(($sif === 'ssl' ? 'ssl://' : 'tcp://') . "$host:$port", $en, $es, 10, STREAM_CLIENT_CONNECT, $ctx);
  if (!$s) throw new Exception("nelze se připojit k $host:$port" . ($es ? " ($es)" : ''));
  stream_set_timeout($s, 10);
  $cti = function () use ($s) { $o = ''; while (($r = fgets($s, 1024)) !== false) { $o .= $r; if (strlen($r) < 4 || $r[3] !== '-') break; } return $o; };
  $pis = function ($c, $ok) use ($s, $cti) { if ($c !== null) fwrite($s, $c . "\r\n"); $r = $cti(); if (!in_array(substr($r, 0, 3), (array) $ok, true)) throw new Exception(trim($r) ?: 'server neodpověděl'); return $r; };
  try {
    $pis(null, '220'); $pis('EHLO kemp-krumlov.cz', '250');
    if ($sif === 'tls') {
      $pis('STARTTLS', '220');
      if (!stream_socket_enable_crypto($s, true, STREAM_CRYPTO_METHOD_TLSv1_2_CLIENT | (defined('STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT') ? STREAM_CRYPTO_METHOD_TLSv1_3_CLIENT : 0))) throw new Exception('šifrované spojení (TLS) se nepodařilo zapnout');
      $pis('EHLO kemp-krumlov.cz', '250');
    }
    if (kk_env('MAIL_USERNAME')) {
      $pis('AUTH LOGIN', '334'); $pis(base64_encode(kk_env('MAIL_USERNAME')), '334');
      try { $pis(base64_encode(kk_env('MAIL_PASSWORD', '')), '235'); } catch (Exception $e) { throw new Exception('server odmítl jméno nebo heslo (' . $e->getMessage() . ')'); }
    }
    @fwrite($s, "QUIT\r\n");
  } finally { fclose($s); }
}

function kk_kontrola($ja, $P) {
  $db = kk_db(); $G = []; $g = null;
  $sk = function ($nazev) use (&$G, &$g) { $G[] = ['nazev' => $nazev, 'polozky' => []]; $g = count($G) - 1; };
  $k = function ($n, $s, $t, $r = '', $jdi = '', $akce = '') use (&$G, &$g) {
    $x = ['n' => $n, 's' => $s, 't' => $t]; if ($r !== '') $x['r'] = $r; if ($jdi !== '') $x['jdi'] = $jdi; if ($akce !== '') $x['akce'] = $akce;
    $G[$g]['polozky'][] = $x; };
  /* každá kontrola zvlášť – když jedna spadne, ostatní doběhnou */
  $zkus = function ($n, $f) use ($k) { try { $f(); } catch (Throwable $e) { $k($n, 'err', 'Kontrolu se nepodařilo provést: ' . $e->getMessage(), 'Pošlete tento výsledek správci webu.'); } };
  $tabulky = []; foreach ($db->query("SHOW TABLES LIKE 'kk\\_%'")->fetchAll(PDO::FETCH_NUM) as $x) $tabulky[$x[0]] = 1;
  $meta = function ($kl) use ($db) { $s = $db->prepare("SELECT v FROM kk_meta WHERE k = ?"); $s->execute([$kl]); $v = $s->fetchColumn(); return $v === false ? null : $v; };
  $www = dirname(__DIR__); $web = dirname(__DIR__);

  /* ================= SERVER ================= */
  $sk('Server a hosting');
  $zkus('Verze PHP', function () use ($k) {
    $v = PHP_MAJOR_VERSION . '.' . PHP_MINOR_VERSION;
    if (version_compare(PHP_VERSION, '7.4', '<')) $k('Verze PHP', 'err', "PHP $v je příliš staré – systém potřebuje aspoň 7.4", 'V administraci hostingu WEDOS (Webhosting → PHP) přepněte verzi na 8.2 nebo novější.');
    elseif (version_compare(PHP_VERSION, '8.1', '<')) $k('Verze PHP', 'warn', "PHP $v funguje, ale už nedostává bezpečnostní opravy", 'V administraci hostingu WEDOS přepněte PHP na 8.2 nebo novější.');
    else $k('Verze PHP', 'ok', "PHP $v – podporovaná verze");
  });
  $zkus('Rozšíření PHP', function () use ($k) {
    $E = ['pdo_mysql' => 'databáze', 'mbstring' => 'čeština v textech', 'json' => 'data', 'openssl' => 'šifrování a e-maily', 'zlib' => 'komprese záloh'];
    $chybi = []; foreach ($E as $x => $p) if (!extension_loaded($x)) $chybi[] = "$x ($p)";
    $stah = function_exists('curl_init') || ini_get('allow_url_fopen');
    if ($chybi) $k('Rozšíření PHP', 'err', 'Chybí: ' . implode(', ', $chybi), 'Zapněte chybějící rozšíření v administraci hostingu, nebo požádejte podporu WEDOS.');
    elseif (!$stah) $k('Rozšíření PHP', 'warn', 'Server nemůže stahovat data z internetu (chybí curl i allow_url_fopen) – nepůjde stav řeky', 'Požádejte podporu hostingu o zapnutí rozšíření curl.');
    else $k('Rozšíření PHP', 'ok', 'Vše potřebné je zapnuté (databáze, šifrování, komprese záloh, stahování dat, e-maily)');
  });
  $zkus('Zabezpečené spojení (HTTPS)', function () use ($k) {
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https' || (int) ($_SERVER['SERVER_PORT'] ?? 0) === 443;
    $u = kk_env('APP_URL', '');
    if (!$https) $k('Zabezpečené spojení (HTTPS)', 'err', 'Administrace teď běží přes nezabezpečené http://', 'Otevírejte administraci přes https://. Pokud to nejde, zapněte certifikát Let\'s Encrypt v administraci hostingu.');
    elseif ($u && stripos($u, 'https://') !== 0) $k('Zabezpečené spojení (HTTPS)', 'warn', 'Spojení je zabezpečené, ale adresa webu v nastavení serveru (APP_URL) začíná http://', 'V souboru .env změňte APP_URL na https://… – odkazy v e-mailech pak povedou na zabezpečenou adresu.');
    else $k('Zabezpečené spojení (HTTPS)', 'ok', 'Administrace běží přes https://');
  });
  $zkus('Čas serveru', function () use ($k, $db) {
    $tz = date_default_timezone_get();
    $dbUtc = strtotime($db->query("SELECT DATE_FORMAT(UTC_TIMESTAMP(), '%Y-%m-%d %H:%i:%s')")->fetchColumn() . ' UTC');
    $rozdil = abs($dbUtc - time());
    if ($tz !== 'Europe/Prague') $k('Čas serveru', 'warn', "Časové pásmo je $tz, ne Europe/Prague", 'V souboru .env nastavte APP_TIMEZONE=Europe/Prague, jinak budou nesedět časy e-mailů a docházky.');
    elseif ($rozdil > 120) $k('Čas serveru', 'warn', 'Hodiny serveru a databáze se rozcházejí o ' . round($rozdil / 60) . ' min', 'Ozvěte se podpoře hostingu – nesedící čas může posunout docházku a automatické e-maily.');
    else $k('Čas serveru', 'ok', 'Europe/Prague, ' . kk_kt_dt(time()) . ' – sedí s databází');
  });
  $zkus('Volné místo na disku', function () use ($k, $www) {
    $v = @disk_free_space($www);
    if ($v === false || $v === null) { $k('Volné místo na disku', 'info', 'Hosting velikost volného místa neprozrazuje'); return; }
    if ($v < 200 * 1048576) $k('Volné místo na disku', 'err', 'Zbývá jen ' . kk_kt_gb($v), 'Uvolněte místo (staré fotky, zálohy) nebo navyšte prostor u hostingu – jinak se nepovede záloha ani nahrání fotek.');
    elseif ($v < 1073741824) $k('Volné místo na disku', 'warn', 'Zbývá ' . kk_kt_gb($v), 'Místa ubývá – hlídejte velikost fotek a záloh.');
    else $k('Volné místo na disku', 'ok', 'Volných ' . kk_kt_gb($v));
  });

  /* ================= NASTAVENÍ SERVERU (.env) – hodnoty se nikdy neukazují ================= */
  $sk('Nastavení serveru (.env)');
  $zkus('Soubor .env', function () use ($k) {
    $f = null; foreach (kk_env_cesty() as $p) if (is_file($p) && is_readable($p)) { $f = $p; break; }
    $www = dirname(__DIR__);
    if (!$f) $k('Soubor .env', 'err', 'Soubor s nastavením serveru nebyl nalezen', 'Nahrajte private/.env (vedle složky www) – Deploy na FTP to dělá sám ze secretu ENV_FILE.');
    elseif (strpos(realpath($f), realpath($www) . DIRECTORY_SEPARATOR) === 0) $k('Soubor .env', 'warn', 'Soubor leží uvnitř webu (www/) – mohl by být vidět z internetu', 'Přesuňte ho do složky private vedle www.');
    else $k('Soubor .env', 'ok', 'Nalezen mimo web (private/.env)');
  });
  $env = function ($n, $kl, $popis, $rada, $s0 = 'err', $min = 0) use ($k) {
    $v = (string) kk_env($kl, '');
    if ($v === '') $k($n, $s0, "$kl chybí – $popis", $rada);
    elseif ($min && strlen($v) < $min) $k($n, 'warn', "$kl je krátký (méně než $min znaků)", 'Použijte delší náhodný text.');
    else $k($n, 'ok', "$kl je nastavený – $popis");
  };
  $env('Databáze – název', 'DB_DATABASE', 'jméno databáze', 'Doplňte do private/.env údaje k databázi z administrace WEDOS.');
  $env('Databáze – uživatel', 'DB_USERNAME', 'přihlášení k databázi', 'Doplňte DB_USERNAME a DB_PASSWORD do private/.env.');
  $env('Databáze – heslo', 'DB_PASSWORD', 'heslo k databázi', 'Doplňte DB_PASSWORD do private/.env.');
  $env('Klíč aplikace', 'APP_KEY', 'chrání PINy a dvoufázové ověření', 'Doplňte do private/.env APP_KEY = dlouhý náhodný text. Pozor: po změně si lidé musí znovu nastavit PIN a 2FA.', 'err', 32);
  $zkus('Adresa webu', function () use ($k) {
    $u = (string) kk_env('APP_URL', '');
    if ($u === '') $k('Adresa webu', 'warn', 'APP_URL chybí – odkazy v e-mailech vedou na výchozí www.kemp-krumlov.cz', 'Doplňte APP_URL=https://www.kemp-krumlov.cz do private/.env.');
    elseif (!filter_var($u, FILTER_VALIDATE_URL)) $k('Adresa webu', 'err', 'APP_URL není platná adresa', 'Opravte APP_URL v private/.env (např. https://www.kemp-krumlov.cz).');
    else $k('Adresa webu', 'ok', "APP_URL = $u");
  });
  $k('Časové pásmo', kk_env('APP_TIMEZONE') && kk_env('APP_TIMEZONE') !== 'Europe/Prague' ? 'warn' : 'ok', kk_env('APP_TIMEZONE') ? 'APP_TIMEZONE = ' . kk_env('APP_TIMEZONE') : 'APP_TIMEZONE není nastavené – použije se Europe/Prague (správně)', 'Nastavte APP_TIMEZONE=Europe/Prague, jinak nebudou sedět časy e-mailů a docházky.');
  $env('Odesílatel e-mailů', 'MAIL_FROM_ADDRESS', 'adresa, ze které chodí e-maily', 'Doplňte MAIL_FROM_ADDRESS do private/.env.');
  $env('Poštovní server', 'MAIL_HOST', 'SMTP server pro odesílání', 'Doplňte MAIL_HOST, MAIL_PORT, MAIL_USERNAME a MAIL_PASSWORD (u WEDOSu smtp.wedos.net, 587).', 'warn');
  if (kk_env('MAIL_HOST')) { $env('Poštovní server – jméno', 'MAIL_USERNAME', 'přihlášení ke schránce', 'Doplňte MAIL_USERNAME a MAIL_PASSWORD.', 'warn'); $env('Poštovní server – heslo', 'MAIL_PASSWORD', 'heslo ke schránce', 'Doplňte MAIL_PASSWORD.', 'warn'); }
  $env('Klíč pro cron', 'CRON_KEY', 'hosting jím spouští automatické úlohy', 'Doplňte CRON_KEY=<dlouhý náhodný text> a stejný klíč dejte do adresy cronu na WEDOSu.', 'warn', 16);
  $env('Klíč pro web PE-LA', 'PELA_PROXY_KEY', 'rezervace přes PE-LA mají správnou adresu hosta pro limity', 'Doplňte PELA_PROXY_KEY=<aspoň 16 náhodných znaků> do private/.env a stejnou hodnotu jako secret PELA_PROXY_KEY v repozitáři pela (pak nasadit oba weby).', 'warn', 16);
  $zkus('Šifrování záloh', function () use ($k) {
    if (!kk_env('ZALOHA_VEREJNY_KLIC')) { $k('Šifrování záloh', 'warn', 'Zálohy databáze se ukládají nešifrované', 'Na svém počítači spusťte bash nastroje/zaloha-klic.sh, řádek ZALOHA_VEREJNY_KLIC=… dejte do private/.env a soubor zaloha-soukromy.pem si bezpečně uložte (na server ne).'); return; }
    try { kk_zaloha_klic(); $k('Šifrování záloh', 'ok', 'Zálohy se šifrují veřejným klíčem (soukromý klíč na serveru není)'); }
    catch (Throwable $e) { $k('Šifrování záloh', 'err', $e->getMessage(), 'Vložte do ZALOHA_VEREJNY_KLIC celý veřejný klíč z nastroje/zaloha-klic.sh.'); }
  });
  $zkus('Heslo prvního správce', function () use ($k) {
    if (kk_env('ADMIN_PASSWORD')) $k('Heslo prvního správce', 'warn', 'ADMIN_PASSWORD je pořád v .env, i když už účty existují', 'Je potřeba jen při úplně prvním spuštění. Smažte ho z private/.env (i ze secretu ENV_FILE na GitHubu).');
    else $k('Heslo prvního správce', 'ok', 'ADMIN_PASSWORD v .env není (správně – účty už existují)');
  });
  $zkus('Komerční banka', function () use ($k) {
    $K = ['KB_CLIENT_ID', 'KB_CLIENT_SECRET', 'KB_API_KEY', 'KB_REFRESH_TOKEN', 'KB_IBAN']; $ma = array_values(array_filter($K, function ($x) { return (bool) kk_env($x); }));
    if (!$ma) $k('Komerční banka', 'info', 'Údaje KB API nejsou vyplněné (platby se zadávají ručně)');
    elseif (count($ma) < count($K)) $k('Komerční banka', 'warn', 'Vyplněno jen ' . count($ma) . ' z ' . count($K) . ' údajů KB API (chybí ' . implode(', ', array_diff($K, $ma)) . ')', 'Doplňte zbývající údaje z portálu KB API do private/.env.');
    else $k('Komerční banka', 'ok', 'Všech 5 údajů KB API je vyplněných' . (kk_env('KB_SANDBOX') ? ' (zkušební prostředí banky)' : ''));
  });

  /* ================= DATABÁZE ================= */
  $sk('Databáze');
  $zkus('Připojení k databázi', function () use ($k, $db) {
    $t0 = microtime(true); $v = (string) $db->query("SELECT VERSION()")->fetchColumn(); $ms = (int) round((microtime(true) - $t0) * 1000);
    $jm = stripos($v, 'mariadb') !== false ? 'MariaDB' : 'MySQL';
    $k('Připojení k databázi', $ms > 500 ? 'warn' : 'ok', "$jm " . preg_replace('/^(\d+\.\d+).*/', '$1', $v) . " – odpověď za $ms ms", $ms > 500 ? 'Databáze odpovídá pomalu. Když to trvá, ozvěte se podpoře hostingu.' : '');
  });
  $zkus('Tabulky', function () use ($k, $tabulky, $meta) {
    $sady = [
      ['Tabulky rezervací a webu', ['kk_meta', 'kk_rev', 'kk_kv', 'kk_rezervace', 'kk_users', 'kk_historie', 'kk_fotky', 'kk_limity'], 'schema', KK_SCHEMA],
      ['Tabulky plateb a faktur', ['kk_platby', 'kk_faktury'], 'schema_platby', 1],
      ['Tabulky docházky', ['kk_dochazka', 'kk_dochazka_pauzy', 'kk_dochazka_historie', 'kk_dochazka_zarizeni', 'kk_dochazka_plan', 'kk_dochazka_zadosti', 'kk_dochazka_sdileni', 'kk_dochazka_uzaverky', 'kk_dochazka_volno', 'kk_dochazka_vymeny', 'kk_dochazka_oznameni'], 'schema_dochazka', defined('KK_DOCH_SCHEMA') ? KK_DOCH_SCHEMA : 0],
    ];
    foreach ($sady as $x) {
      $chybi = array_values(array_filter($x[1], function ($t) use ($tabulky) { return !isset($tabulky[$t]); }));
      $ver = (int) $meta($x[2]);
      if (count($chybi) === count($x[1])) $k($x[0], 'warn', 'Tabulky zatím nevznikly', 'Vzniknou samy při prvním otevření dané části administrace (Platby, Docházka). Když ani pak ne, pošlete výsledek správci webu.');
      elseif ($chybi) $k($x[0], 'err', 'Chybí: ' . implode(', ', $chybi), 'Otevřete danou část administrace (vytvoří se samy). Když chyba trvá, pošlete výsledek správci webu.');
      elseif ($x[3] && $ver < $x[3]) $k($x[0], 'warn', "Tabulky jsou ve verzi $ver, systém očekává {$x[3]}", 'Otevřete danou část administrace – tabulky se doplní samy.');
      else $k($x[0], 'ok', kk_kt_n(count($x[1]), ['tabulka je', 'tabulky jsou', 'tabulek je']) . " na místě, verze $ver");
    }
  });
  $zkus('Obsah', function () use ($k, $db, $tabulky) {
    $c = function ($q) use ($db) { return (int) $db->query($q)->fetchColumn(); };
    $t = [kk_kt_n($c("SELECT COUNT(*) FROM kk_rezervace WHERE smazano = 0"), ['rezervace', 'rezervace', 'rezervací']), kk_kt_n($c("SELECT COUNT(*) FROM kk_users"), ['uživatel', 'uživatelé', 'uživatelů'])];
    if (isset($tabulky['kk_platby'])) $t[] = kk_kt_n($c("SELECT COUNT(*) FROM kk_platby"), ['platba', 'platby', 'plateb']);
    if (isset($tabulky['kk_dochazka'])) $t[] = kk_kt_n($c("SELECT COUNT(*) FROM kk_users WHERE eviduje_dochazku = 1"), ['člověk', 'lidé', 'lidí']) . ' v docházce';
    $k('Obsah', 'info', implode(', ', $t));
  });

  /* ================= SLOŽKY ================= */
  $sk('Složky a soubory');
  $zkus('Složka pro data webu', function () use ($k, $www) {
    $d = "$www/data";
    if (!is_dir($d)) $k('Složka pro data webu', 'err', 'Složka data/ neexistuje', 'Vytvořte na FTP ve složce www složku data s právem zápisu (755).');
    elseif (!is_writable($d)) $k('Složka pro data webu', 'err', 'Do složky data/ nejde zapisovat', 'Na FTP nastavte složce www/data práva 755 (zápis pro web).');
    elseif (!is_file("$d/.htaccess")) $k('Složka pro data webu', 'warn', 'Lze zapisovat, ale chybí ochrana proti spouštění skriptů (.htaccess)', 'Ochrana se doplní sama při nahrání první fotky. Když ne, pošlete výsledek správci webu.');
    else $k('Složka pro data webu', 'ok', 'data/ – lze zapisovat, skripty v ní jsou zakázané');
  });
  $zkus('Nahrané fotky', function () use ($k, $db, $www) {
    $d = "$www/data/fotky"; $n = 0; $chybi = 0;
    foreach ($db->query("SELECT data FROM kk_fotky")->fetchAll() as $x) {
      $f = json_decode($x['data'], true) ?: []; if (($f['zdroj'] ?? '') !== 'nahrano') continue; $n++;
      $p = (string) ($f['full'] ?? ''); if (preg_match('#^data/fotky/[A-Za-z0-9.-]+$#', $p) && !is_file("$www/$p")) $chybi++;
    }
    if (is_dir($d) && !is_writable($d)) $k('Nahrané fotky', 'err', 'Do složky data/fotky/ nejde zapisovat – nové fotky se nenahrají', 'Na FTP nastavte složce www/data/fotky práva 755.');
    elseif ($chybi) $k('Nahrané fotky', 'warn', kk_kt_n($chybi, ['fotka chybí', 'fotky chybí', 'fotek chybí']) . ' na disku (v galerii se ukáže prázdné místo)', 'V Galerii je najděte a nahrajte znovu, nebo smažte.', '#galerie');
    else $k('Nahrané fotky', 'ok', 'data/fotky/ – ' . ($n ? kk_kt_n($n, ['nahraná fotka', 'nahrané fotky', 'nahraných fotek']) . ', žádná nechybí' : 'zatím žádné nahrané fotky'));
  });
  $zkus('Složka pro zálohy', function () use ($k, $www) {
    $d = dirname($www) . '/private/zalohy';
    if (!is_dir($d) && is_writable(dirname($www) . '/private')) { $k('Složka pro zálohy', 'ok', 'private/zalohy/ vznikne sama při první záloze'); return; }
    if (!is_dir($d) || !is_writable($d)) $k('Složka pro zálohy', 'err', 'Do složky private/zalohy/ nejde zapisovat – noční záloha se nepovede', 'Na FTP vytvořte vedle složky www složku private/zalohy s právem zápisu.', '#rez_nastaveni|zal');
    else $k('Složka pro zálohy', 'ok', 'private/zalohy/ mimo web – lze zapisovat');
  });
  $zkus('Rychlá kopie dat pro web', function () use ($k) {
    $f = kk_verejna_cache_soubor();
    if (!is_file($f)) { $k('Rychlá kopie dat pro web', 'warn', 'Kopie zatím neexistuje – web se načítá pomaleji', 'Vznikne sama po první návštěvě webu. Otevřete web a spusťte kontrolu znovu.'); return; }
    $s = time() - filemtime($f);
    if ($s > 3 * 3600) $k('Rychlá kopie dat pro web', 'warn', 'Kopie je stará (obnovena ' . kk_kt_cas($s) . ') – host může vidět starou obsazenost', 'Zkontrolujte, že jde zapisovat do složky data/cache. Kopie se obnoví sama při další návštěvě webu.');
    else $k('Rychlá kopie dat pro web', 'ok', 'Obnovena ' . kk_kt_cas($s));
  });

  /* ================= ÚLOHY A ZÁLOHY ================= */
  $sk('Automatické úlohy a zálohy');
  $zkus('Pravidelné úlohy (cron)', function () use ($k, $meta) {
    $c = json_decode((string) $meta('cron_posledni'), true) ?: []; $kdy = (int) ($c['kdy'] ?? 0); $v = (array) ($c['vysledek'] ?? []);
    if (!$kdy) { $k('Pravidelné úlohy (cron)', 'err', 'Úlohy zatím nikdy neběžely', 'Nastavte na hostingu WEDOS plánovanou úlohu (cron) každou hodinu – návod je v Nápovědě. Hned je pustíte tlačítkem Spustit teď.', '#rez_nastaveni|zal'); return; }
    $chyby = []; foreach (['voda' => 'stav řeky', 'platby' => 'platby z banky', 'propadle' => 'propadlé rezervace', 'maily' => 'e-maily', 'zaloha' => 'záloha'] as $x => $n) if (isset($v[$x]) && is_string($v[$x]) && strpos($v[$x], 'chyba') === 0) $chyby[] = $n;
    $s = time() - $kdy;
    if ($s > 6 * 3600) $k('Pravidelné úlohy (cron)', 'err', 'Naposledy ' . kk_kt_cas($s) . ' (' . kk_kt_dt($kdy) . ') – měly běžet každou hodinu', 'Zkontrolujte plánovanou úlohu (cron) v administraci WEDOS. Mezitím je pusťte tlačítkem Spustit teď.', '#rez_nastaveni|zal');
    elseif ($s > 2 * 3600) $k('Pravidelné úlohy (cron)', 'warn', 'Naposledy ' . kk_kt_cas($s) . ' – měly běžet každou hodinu', 'Zkontrolujte plánovanou úlohu (cron) na hostingu WEDOS.', '#rez_nastaveni|zal');
    elseif ($chyby) $k('Pravidelné úlohy (cron)', 'warn', 'Naposledy ' . kk_kt_cas($s) . ', ale s chybou: ' . implode(', ', $chyby), 'Spusťte úlohy znovu (Spustit teď). Když chyba zůstane, pošlete výsledek správci webu.', '#rez_nastaveni|zal');
    else $k('Pravidelné úlohy (cron)', 'ok', 'Naposledy ' . kk_kt_cas($s) . ', bez chyb');
  });
  $zkus('Noční záloha databáze', function () use ($k, $meta) {
    $p = json_decode((string) $meta('zaloha_posledni'), true) ?: []; $ch = (string) $meta('zaloha_chyba'); $kdy = (int) ($p['kdy'] ?? 0);
    $poc = count(array_merge(glob(kk_zalohy_dir() . '/kk-*.sql.gz') ?: [], glob(kk_zalohy_dir() . '/kk-*.sql.gz.enc') ?: []));
    if ($ch !== '') $k('Noční záloha databáze', 'err', 'Poslední pokus selhal: ' . $ch, 'Zkuste Zálohovat teď. Když se to nepovede, zkontrolujte místo na disku a složku private/zalohy.', '#rez_nastaveni|zal');
    elseif (!$kdy) $k('Noční záloha databáze', 'err', 'Zatím neproběhla žádná záloha', 'Klikněte v Záloha a úlohy na Zálohovat teď a zkontrolujte, že běží cron.', '#rez_nastaveni|zal');
    elseif (time() - $kdy > 30 * 3600) $k('Noční záloha databáze', 'warn', 'Poslední záloha je ' . kk_kt_cas(time() - $kdy) . ' (' . kk_kt_dt($kdy) . ')', 'Záloha má proběhnout každou noc. Zkontrolujte cron a zálohujte ručně.', '#rez_nastaveni|zal');
    else $k('Noční záloha databáze', 'ok', kk_kt_dt($kdy) . ' · ' . kk_kt_n((int) ($p['tabulek'] ?? 0), ['tabulka', 'tabulky', 'tabulek']) . ' · ' . number_format((int) ($p['radku'] ?? 0), 0, ',', ' ') . ' řádků · uloženo ' . kk_kt_n($poc, ['záloha', 'zálohy', 'záloh']));
  });
  $zkus('Propadlé rezervace', function () use ($k) {
    $x = kk_propadle(true); $n = count($x['zrusilo_by_se'] ?? []);
    if ($n) $k('Propadlé rezervace', 'warn', kk_kt_n($n, ['rezervace je', 'rezervace jsou', 'rezervací je']) . ' po splatnosti zálohy a čeká na zrušení: ' . implode(', ', array_slice($x['zrusilo_by_se'], 0, 5)), 'Zruší je nejbližší běh úloh. Když tu zůstávají, cron neběží – pusťte úlohy ručně.', '#rez_nastaveni|zal');
    else $k('Propadlé rezervace', 'ok', 'Žádná rezervace po splatnosti nečeká na zrušení');
  });

  /* ================= E-MAILY ================= */
  $sk('E-maily');
  $smtpOk = false;
  $zkus('Nastavení odesílání', function () use ($k, &$smtpOk) {
    $od = kk_env('MAIL_FROM_ADDRESS', kk_env('MAIL_USERNAME', ''));
    if (!filter_var($od, FILTER_VALIDATE_EMAIL)) { $k('Nastavení odesílání', 'err', 'Chybí adresa odesílatele (MAIL_FROM_ADDRESS)', 'Doplňte do private/.env MAIL_FROM_ADDRESS a údaje k poštovnímu serveru (MAIL_HOST, MAIL_PORT, MAIL_USERNAME, MAIL_PASSWORD).'); return; }
    if (kk_env('MAIL_MAILER', 'smtp') === 'mail' || !kk_env('MAIL_HOST')) { $k('Nastavení odesílání', 'warn', "Odesílá se přes PHP mail() hostingu, odesílatel $od", 'Spolehlivější je SMTP – e-maily méně padají do spamu. Doplňte do .env MAIL_HOST, MAIL_PORT, MAIL_USERNAME a MAIL_PASSWORD.'); return; }
    $smtpOk = true; $port = (int) kk_env('MAIL_PORT', '587');
    $k('Nastavení odesílání', 'ok', 'SMTP ' . kk_env('MAIL_HOST') . ":$port (" . strtoupper(kk_env('MAIL_ENCRYPTION', $port === 465 ? 'ssl' : 'tls')) . "), odesílatel $od");
  });
  if ($smtpOk) $zkus('Spojení s poštovním serverem', function () use ($k) {
    try { kk_kt_smtp(); $k('Spojení s poštovním serverem', 'ok', 'Přihlášení proběhlo, server přijímá poštu (nic se neodeslalo)', '', '', 'mail'); }
    catch (Throwable $e) { $k('Spojení s poštovním serverem', 'err', 'Nepodařilo se: ' . $e->getMessage(), 'Zkontrolujte v private/.env adresu serveru, port, jméno a heslo k e-mailové schránce (u WEDOSu smtp.wedos.net, port 587, TLS).', '', 'mail'); }
  });
  else $k('Spojení s poštovním serverem', 'info', 'Bez SMTP se spojení předem ověřit nedá – zkuste zkušební e-mail', '', '', 'mail');
  $zkus('E-mail kempu pro upozornění', function () use ($k) {
    $e = kk_email_kemp();
    if (!filter_var($e, FILTER_VALIDATE_EMAIL)) $k('E-mail kempu pro upozornění', 'err', 'Není vyplněný – o nových rezervacích z webu se nedozvíte', 'Vyplňte e-mail kempu v Nastavení → E-maily.', '#rez_nastaveni|mail');
    else $k('E-mail kempu pro upozornění', 'ok', $e);
  });
  $zkus('Automatické e-maily', function () use ($k, $meta) {
    $c = json_decode((string) $meta('cron_posledni'), true) ?: []; $m = $c['vysledek']['maily'] ?? null;
    if (!$c) { $k('Automatické e-maily', 'info', 'Zatím neběžely'); return; }
    if (is_string($m)) { $k('Automatické e-maily', 'err', 'Při posledním běhu úloh selhalo odesílání', 'Zkontrolujte spojení s poštovním serverem výše a pusťte úlohy znovu.', '#rez_nastaveni|zal'); return; }
    $ch = (int) ($m['chyby'] ?? 0); $od = (int) ($m['odeslano'] ?? 0);
    if ($ch) $k('Automatické e-maily', 'warn', 'Při posledním běhu se ' . kk_kt_n($ch, ['e-mail nepodařilo', 'e-maily nepodařilo', 'e-mailů nepodařilo']) . ' odeslat', 'V historii rezervace uvidíte, který e-mail neodešel (často překlep v adrese hosta). Při dalším běhu se to zkusí znovu.', '#rezervace');
    else $k('Automatické e-maily', 'ok', 'Při posledním běhu bez chyb' . ($od ? ', odesláno ' . $od : ''));
  });

  /* ================= PLATBY ================= */
  $sk('Platby');
  $zkus('Zdroj plateb', function () use ($k, $tabulky) {
    if (!isset($tabulky['kk_platby'])) { $k('Zdroj plateb', 'info', 'Platby se zatím nepoužívají'); return; }
    require_once __DIR__ . '/platby.php';
    $v = kk_db()->query("SELECT v FROM kk_meta WHERE k = 'platby_nast'")->fetchColumn(); $n = $v ? (json_decode($v, true) ?: []) : [];
    if (($n['rezim'] ?? 'rucne') !== 'kb') { $k('Zdroj plateb', 'info', 'Platby se zadávají ručně (napojení na banku je vypnuté)'); return; }
    if (!kk_banka_kb_pripravena()) { $k('Zdroj plateb', 'err', 'Je zapnutá Komerční banka, ale v .env chybí přístupové údaje – platby se nestahují', 'Doplňte údaje KB do private/.env, nebo v Nastavení → Platby přepněte na ruční zadávání.', '#rez_nastaveni|plat'); return; }
    try { kk_banka_kb_pohyby(date('Y-m-d')); } catch (Throwable $e) { if (strpos($e->getMessage(), 'dokončené') !== false) { $k('Zdroj plateb', 'err', 'Je zapnutá Komerční banka, ale stahování z KB API zatím není dokončené – platby se ze banky nestahují', 'Než bude napojení hotové, přepněte v Nastavení → Platby na ruční zadávání.', '#rez_nastaveni|plat'); return; } }
    $t = (int) ($n['posledniSync'] ?? 0);
    if (!$t || time() - $t > 6 * 3600) $k('Zdroj plateb', 'warn', 'Komerční banka – naposledy staženo ' . ($t ? kk_kt_cas(time() - $t) : 'nikdy'), 'Stahování běží s úlohami každou hodinu. Zkontrolujte cron; když trvá, souhlas v bance mohl vypršet (obnovuje se jednou za 180 dní).', '#platby');
    else $k('Zdroj plateb', 'ok', 'Komerční banka – naposledy staženo ' . kk_kt_cas(time() - $t));
  });
  $zkus('Účet pro zálohy', function () use ($k) {
    require_once __DIR__ . '/maily.php';
    $z = kk_kv('rez.nast', [])['zaloha'] ?? []; $zap = !empty($z['zap']); $u = trim((string) ($z['ucet'] ?? ''));
    if ($u === '') $k('Účet pro zálohy', $zap ? 'err' : 'info', $zap ? 'Zálohy jsou zapnuté, ale číslo účtu není vyplněné – host neví, kam platit' : 'Číslo účtu není vyplněné (zálohy jsou vypnuté)', $zap ? 'Vyplňte číslo účtu v Nastavení → Půjčovna a zálohy.' : '', $zap ? '#rez_nastaveni|pujc' : '');
    elseif (!kk_iban_cz($u)) $k('Účet pro zálohy', 'warn', "Účet „$u“ nejde převést na IBAN – QR platba v e-mailu nebude", 'Zkontrolujte číslo účtu (tvar 123456789/0100) v Nastavení → Půjčovna a zálohy.', '#rez_nastaveni|pujc');
    else $k('Účet pro zálohy', 'ok', 'Vyplněný, IBAN je platný – QR platba v e-mailu bude fungovat');
  });
  $zkus('Nespárované platby', function () use ($k, $db, $tabulky) {
    if (!isset($tabulky['kk_platby'])) return;
    $s = $db->prepare("SELECT COUNT(*) FROM kk_platby WHERE stav = 'nova' AND castka > 0 AND datum < ?"); $s->execute([date('Y-m-d', strtotime('-7 days'))]); $n = (int) $s->fetchColumn();
    if ($n) $k('Nespárované platby', 'warn', kk_kt_n($n, ['příchozí platba starší než 7 dní není přiřazená', 'příchozí platby starší než 7 dní nejsou přiřazené', 'příchozích plateb starších než 7 dní není přiřazených']) . ' k rezervaci', 'Otevřete Platby a přiřaďte je k rezervaci, nebo je označte jako vyřízené.', '#platby');
    else $k('Nespárované platby', 'ok', 'Žádná starší příchozí platba nečeká na přiřazení');
  });
  $zkus('Údaje na fakturách', function () use ($k, $tabulky) {
    if (!isset($tabulky['kk_platby'])) return;
    require_once __DIR__ . '/platby.php'; $d = kk_platby_nast()['dodavatel'] ?? []; $chybi = [];
    foreach (['nazev' => 'název', 'adresa' => 'adresa', 'ico' => 'IČO'] as $x => $n) if (trim((string) ($d[$x] ?? '')) === '') $chybi[] = $n;
    if ($chybi) $k('Údaje na fakturách', 'warn', 'Chybí: ' . implode(', ', $chybi), 'Doplňte údaje dodavatele v Nastavení → Platby.', '#rez_nastaveni|plat');
    else $k('Údaje na fakturách', 'ok', 'Dodavatel, IČO a adresa jsou vyplněné');
  });

  /* ================= ŘEKA ================= */
  $sk('Stav řeky (ČHMÚ)');
  $zkus('Data na webu', function () use ($k, $db) {
    $s = $db->prepare("SELECT hodnota, updated_at FROM kk_kv WHERE klic = 'voda.data'"); $s->execute(); $x = $s->fetch();
    if (!$x) { $k('Data na webu', 'err', 'Stav řeky ještě nikdy nebyl stažený', 'Stahuje se s automatickými úlohami. Pusťte úlohy ručně v Záloha a úlohy.', '#rez_nastaveni|zal'); return; }
    $v = json_decode($x['hodnota'], true) ?: []; $st = $v['st'][0] ?? []; $t = $x['updated_at'] ? strtotime($x['updated_at'] . ' UTC') : 0; $s2 = time() - $t;
    $txt = ($st ? ($st['n'] ?? '') . ' ' . str_replace('.', ',', (string) ($st['q'] ?? '?')) . ' m³/s – změřeno ' . ($v['cas'] ?? '?') . ', ' : '') . 'staženo ' . kk_kt_cas($s2);
    if ($s2 > 12 * 3600) $k('Data na webu', 'err', $txt, 'Na webu je starý stav řeky. Zkontrolujte, že běží cron, a spojení s ČHMÚ níže.', '#rez_nastaveni|zal');
    elseif ($s2 > 3 * 3600) $k('Data na webu', 'warn', $txt, 'Stav řeky se má stahovat každou hodinu – zkontrolujte cron.', '#rez_nastaveni|zal');
    else $k('Data na webu', 'ok', $txt);
  });
  $zkus('Spojení s ČHMÚ', function () use ($k) {
    $t0 = microtime(true); $t = kk_stahni((getenv('KK_VODA_URL') ?: 'https://opendata.chmi.cz/hydrology/now/data/') . KK_VODA_STANICE[0][0] . '.json'); $ms = (int) round((microtime(true) - $t0) * 1000);
    if (!$t) $k('Spojení s ČHMÚ', 'warn', 'Server ČHMÚ teď neodpovídá', 'Většinou jde o krátký výpadek u ČHMÚ. Když to trvá déle než den, pošlete výsledek správci webu (mohla se změnit adresa dat).');
    elseif (!is_array(json_decode($t, true))) $k('Spojení s ČHMÚ', 'warn', 'ČHMÚ odpovídá, ale v neznámém tvaru', 'ČHMÚ mohlo změnit formát dat – pošlete výsledek správci webu.');
    else $k('Spojení s ČHMÚ', 'ok', "Server ČHMÚ odpovídá ($ms ms)");
  });

  /* ================= NASTAVENÍ REZERVACÍ A E-MAILŮ ================= */
  $sk('Nastavení rezervací a e-mailů');
  require_once __DIR__ . '/maily.php';
  $N = kk_kv('rez.nast', []) ?: [];
  $zkus('Zálohy', function () use ($k, $N) {
    $z = array_merge(['zap' => true, 'typ' => 'proc', 'hodnota' => 30, 'lhuta' => 5], (array) ($N['zaloha'] ?? []));
    if (empty($z['zap'])) { $k('Zálohy', 'info', 'Zálohy jsou vypnuté – host platí celou částku'); return; }
    $h = (float) $z['hodnota']; $l = (int) $z['lhuta'];
    if ($h <= 0 || ($z['typ'] === 'proc' && $h > 100)) $k('Zálohy', 'err', 'Výše zálohy je nastavená špatně (' . $h . ($z['typ'] === 'proc' ? ' %' : ' Kč') . ')', 'Opravte výši zálohy v Nastavení → Půjčovna a zálohy.', '#rez_nastaveni|pujc');
    elseif ($l < 1) $k('Zálohy', 'warn', 'Lhůta na zaplacení zálohy je 0 dní – rezervace propadne hned', 'Nastavte lhůtu aspoň na pár dní v Nastavení → Půjčovna a zálohy.', '#rez_nastaveni|pujc');
    else $k('Zálohy', 'ok', 'Záloha ' . str_replace('.', ',', (string) $h) . ($z['typ'] === 'proc' ? ' %' : ' Kč') . ', splatnost ' . kk_kt_n($l, ['den', 'dny', 'dní']));
  });
  $zkus('QR platba', function () use ($k) {
    $png = kk_qr_platba(['cislo' => '260001', 'platba' => ['zaloha' => 1000, 'splatnost' => date('Y-m-d')]]);
    if (!kk_m_zaloha_ucet()) $k('QR platba', 'info', 'Bez čísla účtu se QR platba do e-mailu nepřidá');
    elseif (!$png || substr($png, 0, 8) !== "\x89PNG\r\n\x1a\n") $k('QR platba', 'err', 'Zkušební QR kód se nepodařilo vytvořit', 'Zkontrolujte číslo účtu v Nastavení → Půjčovna a zálohy. Když je správně, pošlete výsledek správci webu.', '#rez_nastaveni|pujc');
    else $k('QR platba', 'ok', 'Zkušební QR kód se vytvořil (' . (int) round(strlen($png) / 1024) . ' kB) – jen v paměti, nikam se neposlal');
  });
  $zkus('Zrušení rezervace hostem', function () use ($k) {
    $s = kk_storno_nast();
    $k('Zrušení rezervace hostem', 'info', $s['zap'] ? 'Zapnuté – host může zrušit nejpozději ' . kk_kt_n($s['dni'], ['den', 'dny', 'dní']) . ' před příjezdem' : 'Vypnuté – tlačítko Zrušit rezervaci v e-mailech není');
  });
  $zkus('Odkaz na recenze', function () use ($k, $N) {
    $am = (array) ($N['autoMail'] ?? []); $u = trim((string) ($N['recenzeUrl'] ?? ''));
    if (($am['recenze'] ?? true) === false) $k('Odkaz na recenze', 'info', 'E-mail s prosbou o recenzi je vypnutý');
    elseif ($u === '') $k('Odkaz na recenze', 'warn', 'Odkaz na hodnocení na Googlu není vyplněný – e-mail s prosbou o recenzi neodejde', 'Vyplňte odkaz v Nastavení → E-maily (šablona Recenze).', '#rez_nastaveni|mail');
    elseif (!filter_var($u, FILTER_VALIDATE_URL)) $k('Odkaz na recenze', 'err', 'Odkaz na hodnocení není platná adresa', 'Opravte odkaz v Nastavení → E-maily.', '#rez_nastaveni|mail');
    else $k('Odkaz na recenze', 'ok', 'Vyplněný');
  });
  $zkus('Šablony e-mailů', function () use ($k) {
    $V = kk_sabl_vych()['sablony'] ?? []; $chybi = []; $nz = kk_mail_nazvy();
    foreach (KK_MAIL_DRUHY as $t) foreach (in_array($t, ['kemp', 'stornoKemp'], true) ? ['cs'] : ['cs', 'en', 'de'] as $j) {
      $s = kk_sablona($t, $j); if (trim($s['predmet']) === '' || trim($s['text']) === '') $chybi[] = ($nz[$t] ?? $t) . ' (' . strtoupper($j) . ')'; }
    if (!$V) $k('Šablony e-mailů', 'err', 'Výchozí šablony e-mailů se nenačetly (api/sablony-vychozi.json)', 'Nahrajte web znovu.');
    elseif ($chybi) $k('Šablony e-mailů', 'warn', 'Prázdný předmět nebo text: ' . implode(', ', array_slice($chybi, 0, 6)) . (count($chybi) > 6 ? '…' : ''), 'Doplňte text v Nastavení → E-maily, nebo šablonu vraťte na výchozí.', '#rez_nastaveni|mail');
    else $k('Šablony e-mailů', 'ok', 'Všech ' . count(KK_MAIL_DRUHY) . ' druhů e-mailů má předmět i text ve všech jazycích');
  });
  $zkus('Kontakt na správce', function () use ($k, $N) {
    $s = (array) ($N['spravce'] ?? []);
    if (trim((string) ($s['tel'] ?? '')) === '') $k('Kontakt na správce', 'warn', 'Telefon správce není vyplněný – obsluha v aplikaci neuvidí, komu volat', 'Vyplňte ho v Nastavení → Rezervování.', '#rez_nastaveni|rez');
    else $k('Kontakt na správce', 'ok', trim(($s['jmeno'] ?? '') . ' ' . $s['tel']));
  });
  $zkus('Sklad půjčovny', function () use ($k, $N) {
    $S = kk_sklad($N); $bez = [];
    foreach ((array) ($S['lode'] ?? []) as $x => $v) if (!((int) ($v['ks'] ?? 0) > 0)) $bez[] = $x;
    if ($bez) $k('Sklad půjčovny', 'warn', 'Bez počtu kusů: ' . implode(', ', $bez) . ' – nepůjdou rezervovat', 'Nastavte počty v Nastavení → Půjčovna a zálohy.', '#rez_nastaveni|pujc');
    else { $n = 0; foreach ((array) ($S['lode'] ?? []) as $v) $n += (int) ($v['ks'] ?? 0); $k('Sklad půjčovny', 'ok', kk_kt_n($n, ['loď', 'lodě', 'lodí']) . ' na skladě'); }
  });

  /* ================= REZERVACE A CENÍK ================= */
  $sk('Rezervace a ceník');
  $C = kk_kv('cenik', null);
  $zkus('Sezóna', function () use ($k, $C) {
    if (!is_array($C)) { $k('Sezóna', 'info', 'Ceník zatím nebyl upraven – platí výchozí hodnoty'); return; }
    $z = (array) ($C['sezona'] ?? []); $md = function ($x) { $p = explode('-', (string) $x); return count($p) === 2 ? ((int) $p[1]) . '. ' . ((int) $p[0]) . '.' : ''; };
    $M = ['', 'leden', 'únor', 'březen', 'duben', 'květen', 'červen', 'červenec', 'srpen', 'září', 'říjen', 'listopad', 'prosinec'];
    if (!empty($z['celorocne'])) $t = 'Otevřeno celý rok'; elseif (!$md($z['otevrenoOd'] ?? '') || !$md($z['otevrenoDo'] ?? '')) { $k('Sezóna', 'warn', 'Není vyplněné, odkdy dokdy je otevřeno', 'Doplňte sezónu v Ceník a kapacity → Obecné nastavení.', '#cenik'); return; }
    else $t = 'Otevřeno ' . $md($z['otevrenoOd']) . ' – ' . $md($z['otevrenoDo']);
    if (($z['hlavniZap'] ?? true) !== false) { $a = (int) ($z['hlavniOd'] ?? 0); $b = (int) ($z['hlavniDo'] ?? 0);
      if ($a < 1 || $b < 1 || $a > 12 || $b > 12 || $a > $b) { $k('Sezóna', 'warn', $t . ', hlavní sezóna je nastavená špatně', 'Zkontrolujte měsíce hlavní sezóny v Ceník a kapacity.', '#cenik'); return; }
      $t .= ', hlavní sezóna ' . $M[$a] . '–' . $M[$b]; } else $t .= ', jedna cena po celý rok';
    $k('Sezóna', 'ok', $t);
  });
  $zkus('Ceník', function () use ($k, $C) {
    if (!is_array($C)) return;
    $P = (array) ($C['polozky'] ?? []); $ub = []; $bez = []; $luz = []; $lod = 0; $dop = 0;
    foreach ($P as $p) { if (!empty($p['skryt'])) continue; $kat = $p['kat'] ?? '';
      if ($kat === 'ubytovani') { $ub[] = $p['n'] ?? $p['k']; if (!((float) ($p['a'] ?? 0) > 0)) $bez[] = $p['n'] ?? $p['k']; if (in_array($p['k'] ?? '', ['chatka', 'teepee', 'podsad'], true) && !((int) ($p['luzka'] ?? 0) > 0)) $luz[] = $p['n'] ?? $p['k']; }
      if ($kat === 'lode') { $lod++; if (!((float) ($p['a'] ?? 0) > 0)) $bez[] = $p['n'] ?? $p['k']; }
      if ($kat === 'doprava') $dop++; }
    if ($bez) $k('Ceník ubytování a lodí', 'err', 'Bez ceny: ' . implode(', ', $bez), 'Doplňte ceny v Ceník a kapacity – jinak se rezervace spočítá za 0 Kč.', '#cenik');
    elseif ($luz) $k('Ceník ubytování a lodí', 'warn', 'Bez počtu lůžek: ' . implode(', ', $luz), 'Doplňte lůžka v Ceník a kapacity – podle nich se hlídá, kolik osob se vejde.', '#cenik');
    elseif (!$ub) $k('Ceník ubytování a lodí', 'err', 'V ceníku není žádné ubytování', 'Zkontrolujte Ceník a kapacity.', '#cenik');
    else $k('Ceník ubytování a lodí', 'ok', kk_kt_n(count($ub), ['druh ubytování', 'druhy ubytování', 'druhů ubytování']) . ' a ' . kk_kt_n($lod, ['druh lodí', 'druhy lodí', 'druhů lodí']) . ' – vše má cenu' . ($dop ? ', ' . kk_kt_n($dop, ['zastávka', 'zastávky', 'zastávek']) . ' dopravy' : ''));
  });
  $zkus('Dvojí obsazení', function () use ($k, $db) {
    $s = $db->prepare("SELECT id, cislo, od, `do`, data FROM kk_rezervace WHERE smazano = 0 AND stav <> 'zru' AND `do` > ? ORDER BY od"); $s->execute([date('Y-m-d')]);
    $M = []; $kol = [];
    foreach ($s->fetchAll() as $x) { $d = json_decode($x['data'], true) ?: []; if (!empty($d['ukazka']) || !$x['od'] || !$x['do']) continue;
      foreach ((array) ($d['mista'] ?? []) as $m) { foreach ($M[$m] ?? [] as $y) if ($x['od'] < $y[2] && $y[1] < $x['do']) $kol[] = kk_misto_nazev($m) . ' ' . kk_m_datum(max($x['od'], $y[1])) . ' (' . kk_cislo_vs($y[0]) . ' a ' . kk_cislo_vs($x['cislo']) . ')';
        $M[$m][] = [$x['cislo'], $x['od'], $x['do']]; } }
    if ($kol) $k('Dvojí obsazení', 'err', 'Stejné místo je obsazené dvakrát: ' . implode('; ', array_slice($kol, 0, 4)) . (count($kol) > 4 ? ' a další' : ''), 'Otevřete Ubytování → Kalendář a jednu z rezervací přesuňte na jiné místo.', '#ubytovani');
    else $k('Dvojí obsazení', 'ok', 'Žádné místo není v budoucnu obsazené dvakrát');
  });
  $zkus('Zkušební data', function () use ($k, $db, $tabulky) {
    $n = 0; foreach ($db->query("SELECT data FROM kk_rezervace WHERE smazano = 0 AND data LIKE '%\"ukazka\"%'")->fetchAll() as $x) { $d = json_decode($x['data'], true); if (!empty($d['ukazka'])) $n++; }
    $l = (int) $db->query("SELECT COUNT(*) FROM kk_users WHERE id LIKE 'dhdemo%'")->fetchColumn();
    if ($n || $l) $k('Zkušební data', 'warn', 'V systému je ' . ($n ? kk_kt_n($n, ['zkušební rezervace', 'zkušební rezervace', 'zkušebních rezervací']) : '') . ($n && $l ? ' a ' : '') . ($l ? kk_kt_n($l, ['zkušební člověk', 'zkušební lidé', 'zkušebních lidí']) . ' v docházce' : ''), 'Před ostrým provozem je smažte v Nastavení → Zkušební data. Host je na webu nevidí, ale míchají se do přehledů.', '#rez_nastaveni|data');
    else $k('Zkušební data', 'ok', 'V systému nejsou žádná zkušební data');
  });

  /* ================= DOCHÁZKA ================= */
  $sk('Docházka');
  if (!isset($tabulky['kk_dochazka'])) $k('Docházka', 'info', 'Docházka se zatím nepoužívá');
  else {
    $zkus('Profese a šablony směn', function () use ($k) {
      $p = kk_doch_profese(); $s = kk_doch_sablony();
      if (!$p) $k('Profese a šablony směn', 'warn', 'Není nastavená žádná profese', 'Přidejte profese v Nastavení → Docházka.', '#rez_nastaveni|doch');
      else $k('Profese a šablony směn', 'ok', kk_kt_n(count($p), ['profese', 'profese', 'profesí']) . ', ' . kk_kt_n(count($s), ['šablona', 'šablony', 'šablon']) . ' směn');
    });
    $zkus('Nastavení docházky', function () use ($k, $meta) {
      $v = json_decode((string) $meta('dochazka_nast'), true); $n = array_merge(KK_DOCH_NAST0, is_array($v) ? $v : []); $ch = [];
      if (!preg_match('/^([01]?\d|2[0-3]):[0-5]\d$/', (string) $n['uzavreni'])) $ch[] = 'čas automatického ukončení směn';
      if ((int) $n['tolerance'] < 0 || (int) $n['tolerance'] > 120) $ch[] = 'tolerance příchodu';
      if ((int) $n['odpocinek'] < 0 || (int) $n['odpocinek'] > 24) $ch[] = 'odpočinek mezi směnami';
      if ((string) $n['ucetniEmail'] !== '' && !filter_var($n['ucetniEmail'], FILTER_VALIDATE_EMAIL)) $ch[] = 'e-mail účetní';
      if ($ch) $k('Nastavení docházky', 'warn', 'Nesprávně vyplněno: ' . implode(', ', $ch), 'Opravte to v Nastavení → Docházka.', '#rez_nastaveni|doch');
      else $k('Nastavení docházky', 'ok', 'Směny se samy ukončí v ' . $n['uzavreni'] . ', tolerance ' . (int) $n['tolerance'] . ' min, zapomenutý odchod hlídat ' . ((int) $n['zapomenutyPo'] ? 'po ' . (int) $n['zapomenutyPo'] . ' min' : 'ne') . ', nárok na dovolenou ' . (int) $n['narokDovolene'] . ' dní');
    });
    $zkus('Limit DPP', function () use ($k, $meta) {
      $v = json_decode((string) $meta('dochazka_nast'), true); $n = array_merge(KK_DOCH_NAST0, is_array($v) ? $v : []);
      $l = (int) $n['dppLimit']; $w = (int) $n['dppVarovani'];
      if ($l <= 0) $k('Limit DPP', 'warn', 'Roční limit DPP není nastavený', 'Nastavte limit (zákon: 300 h u jednoho zaměstnavatele za rok) v Nastavení → Docházka.', '#rez_nastaveni|doch');
      elseif ($l > 300) $k('Limit DPP', 'warn', "Limit je $l h za rok – zákon dovoluje nejvýš 300 h", 'Opravte limit v Nastavení → Docházka.', '#rez_nastaveni|doch');
      elseif ($w <= 0 || $w >= $l) $k('Limit DPP', 'warn', "Limit $l h, ale varování je nastavené špatně ($w h)", 'Nastavte varování o něco níž než limit (např. 270 h).', '#rez_nastaveni|doch');
      else $k('Limit DPP', 'ok', "$l h za rok, varování od $w h, hlídání " . (!empty($n['hlidatDpp']) ? 'zapnuté' : 'vypnuté'));
    });
    $zkus('Lidé bez PINu', function () use ($k, $db) {
      $n = 0; $j = [];
      foreach ($db->query("SELECT jmeno, data FROM kk_users WHERE eviduje_dochazku = 1 AND (pin_hash IS NULL OR pin_hash = '')")->fetchAll() as $u) { $d = json_decode($u['data'] ?: '{}', true) ?: []; if (isset($d['aktivni']) && $d['aktivni'] === false) continue; $n++; $j[] = $u['jmeno']; }
      if ($n) $k('Lidé bez PINu', 'warn', kk_kt_n($n, ['člověk v docházce nemá', 'lidé v docházce nemají', 'lidí v docházce nemá']) . ' PIN: ' . implode(', ', array_slice($j, 0, 5)) . ($n > 5 ? '…' : ''), 'Na píchačce se bez PINu nepřihlásí. Nastavte jim PIN v Docházka → Lidé.', '#dochazka');
      else $k('Lidé bez PINu', 'ok', 'Všichni v docházce mají PIN');
    });
    $zkus('Píchačka', function () use ($k, $db) {
      $x = $db->query("SELECT COUNT(*) n, MAX(posledni) p FROM kk_dochazka_zarizeni")->fetch();
      if (!(int) $x['n']) $k('Píchačka', 'warn', 'Žádné zařízení není povolené pro píchačku', 'Na počítači nebo tabletu na recepci otevřete /dochazka/ přihlášení jako správce a povolte ho.', '#rez_nastaveni|doch');
      else $k('Píchačka', 'ok', kk_kt_n((int) $x['n'], ['povolené zařízení', 'povolená zařízení', 'povolených zařízení']) . ($x['p'] ? ', naposledy použito ' . kk_kt_dt(strtotime($x['p'])) : ''));
    });
    $zkus('Zapomenuté odchody', function () use ($k, $db) {
      $s = $db->prepare("SELECT COUNT(*) FROM kk_dochazka WHERE odchod IS NULL AND stav <> 'smazano' AND prichod < ?"); $s->execute([date('Y-m-d H:i:s', time() - 16 * 3600)]); $n = (int) $s->fetchColumn();
      if ($n) $k('Zapomenuté odchody', 'warn', kk_kt_n($n, ['směna je otevřená', 'směny jsou otevřené', 'směn je otevřených']) . ' déle než 16 hodin (zapomenutý odchod)', 'Doplňte odchod v Docházka → Dnes (pruh Zapomenuté odchody).', '#dochazka');
      else $k('Zapomenuté odchody', 'ok', 'Nikdo nemá otevřenou směnu déle než 16 hodin');
    });
  }

  /* ================= UŽIVATELÉ ================= */
  $sk('Uživatelé a zabezpečení');
  $U = []; foreach ($db->query("SELECT * FROM kk_users")->fetchAll() as $r) { $r['data'] = json_decode($r['data'] ?: '{}', true) ?: []; if (isset($r['data']['aktivni']) && $r['data']['aktivni'] === false) continue; if (strpos($r['id'], 'dhdemo') === 0) continue; $U[] = $r; }
  $S = array_values(array_filter($U, function ($u) { return $u['role'] === 'admin'; }));
  $zkus('Správce', function () use ($k, $S) {
    if (!$S) $k('Správce', 'err', 'Není žádný aktivní správce', 'Bez správce nejde měnit uživatele ani nastavení. Ozvěte se správci webu.');
    elseif (count($S) === 1) $k('Správce', 'warn', 'Jen 1 aktivní správce (' . $S[0]['jmeno'] . ')', 'Doporučujeme druhého správce pro případ zapomenutého hesla nebo ztraceného telefonu.', '#uzivatele');
    else $k('Správce', 'ok', count($S) . ' aktivní správci');
  });
  $zkus('Výchozí heslo', function () use ($k, $U) {
    $v = array_values(array_filter($U, function ($u) { return !empty($u['data']['vychozi']); }));
    if ($v) $k('Výchozí heslo', 'err', (count($v) === 1 ? 'Účet' : 'Účty') . ' ' . implode(', ', array_map(function ($u) { return '„' . $u['login'] . '“'; }, $v)) . ' ' . (count($v) === 1 ? 'má' : 'mají') . ' pořád výchozí heslo', 'V Uživatelé → Upravit nastavte nové heslo, nebo účet vypněte, pokud se nepoužívá.', '#uzivatele');
    else $k('Výchozí heslo', 'ok', 'Nikdo nemá výchozí heslo');
  });
  $zkus('Dvoufázové ověření', function () use ($k, $S) {
    $bez = array_values(array_filter($S, function ($u) { return !kk_mfa_povinne($u); }));
    if (!$S) return;
    if ($bez) $k('Dvoufázové ověření', 'warn', count($bez) . ' z ' . count($S) . ' správců nemá dvoufázové ověření (' . implode(', ', array_map(function ($u) { return $u['jmeno']; }, $bez)) . ')', 'Doporučujeme ho zapnout všem správcům v Uživatelé → Upravit → Dvoufázové ověření.', '#uzivatele');
    else $k('Dvoufázové ověření', 'ok', 'Všichni správci mají dvoufázové ověření');
  });
  $zkus('Zablokovaná přihlášení', function () use ($k, $db) {
    $s = $db->prepare("SELECT COUNT(*) FROM kk_limity WHERE (klic LIKE 'login:%' OR klic LIKE 'mfa:%') AND pocet >= 8 AND do_kdy >= ?"); $s->execute([time()]); $n = (int) $s->fetchColumn();
    if ($n) $k('Zablokovaná přihlášení', 'warn', kk_kt_n($n, ['přihlašování je', 'přihlašování jsou', 'přihlašování je']) . ' teď dočasně zablokované kvůli opakovanému špatnému heslu', 'Blokace sama zmizí do 15 minut. Když se to opakuje u neznámé adresy, někdo zkouší hesla – zapněte dvoufázové ověření.');
    else $k('Zablokovaná přihlášení', 'ok', 'Teď není nikdo zablokovaný kvůli špatnému heslu');
  });

  /* ================= API A STRÁNKY (skutečné dotazy přes internet, jen čtení, bez přihlášení) ================= */
  $sk('API a stránky webu');
  $zkus('API a stránky', function () use ($k) {
    if (!function_exists('curl_init')) { $k('API a stránky', 'info', 'Server nemá curl – API se zvenku ověřit nedá'); return; }
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https';
    $host = preg_replace('/[^A-Za-z0-9.:\-\[\]]/', '', (string) ($_SERVER['HTTP_HOST'] ?? 'localhost'));
    $koren = ($https ? 'https://' : 'http://') . $host . rtrim(str_replace('\\', '/', dirname(dirname((string) $_SERVER['SCRIPT_NAME']))), '/') . '/';
    $q = function ($cesta, $post = false, $hl = [], $zaklad = null) use ($koren) {
      $c = curl_init(($zaklad ?: $koren) . $cesta);
      curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_FOLLOWLOCATION => false, CURLOPT_USERAGENT => 'kemp-krumlov.cz kontrola', CURLOPT_HTTPHEADER => $hl]);
      if ($post) { curl_setopt($c, CURLOPT_POST, true); curl_setopt($c, CURLOPT_POSTFIELDS, '{}'); }
      $t0 = microtime(true); $b = curl_exec($c); $kod = (int) curl_getinfo($c, CURLINFO_HTTP_CODE); $er = curl_error($c); curl_close($c);
      return [$kod, $b === false ? '' : $b, (int) round((microtime(true) - $t0) * 1000), $er];
    };
    $stav = $q('api/?a=stav');
    if (!$stav[0]) { $k('Spojení serveru sám se sebou', 'warn', 'Server se nedokázal připojit sám na sebe (' . $stav[3] . ') – API se tak zvenku ověřit nedá', 'Nic to nemění na chodu webu. Funkčnost API ověříte tak, že web i administrace normálně fungují.'); return; }
    $J = function ($b) { $j = json_decode($b, true); return is_array($j) ? $j : null; };
    $T = [
      /* [název, cesta, POST?, hlavičky, očekávaný kód, kontrola tvaru, text OK, rada] */
      ['API – stav serveru', 'api/?a=stav', false, [], 200, function ($j) { return !empty($j['ok']) && isset($j['schema']); }, 'Odpovídá, verze dat ' . KK_SCHEMA, 'API neodpovídá – web ani administrace nebudou fungovat. Zkontrolujte nahrání webu a .env.'],
      ['API – data pro web', 'api/?a=data', false, [], 200, function ($j) { $d = $j['data'] ?? null; return $j && empty($j['prihlasen']) && is_array($d) && isset($d['rezervace']) && !isset($d['uzivatele']) && !isset($d['historie']) && !isset($d['prava']) && !isset($d['rez.archiv']); }, 'Odpovídá, vrací ceník, texty a obsazenost – bez osobních údajů', 'Web nedostane data, nebo by návštěvník viděl neveřejné údaje. Pošlete výsledek správci webu.'],
      ['API – data pro web PE-LA', 'api/?a=pela', false, [], 200, function ($j) { return !empty($j['ok']) && isset($j['kv']) && isset($j['fotky']); }, 'Odpovídá, vrací ceník a fotky PE-LA', 'Web PE-LA nedostane aktuální ceník. Pošlete výsledek správci webu.'],
      ['API – galerie', 'api/?a=fotky', false, [], 200, function ($j) { return is_array($j) && array_values($j) === $j; }, 'Odpovídá, vrací seznam fotek', 'Galerie na webu se nenačte.'],
      ['API – neznámý požadavek', 'api/?a=neexistuje', false, [], 404, function ($j) { return isset($j['chyba']); }, 'Správně odmítne (404)', 'API neodmítá neznámé požadavky – pošlete výsledek správci webu.'],
      ['Ochrana – administrace bez přihlášení', 'api/?a=zmeny', false, [], 401, function ($j) { return isset($j['chyba']); }, 'Data administrace bez přihlášení nevydá (401)', 'POZOR: data administrace jsou dostupná bez přihlášení! Ihned kontaktujte správce webu.'],
      ['Ochrana – platby bez přihlášení', 'api/?a=platby', false, [], 401, function ($j) { return isset($j['chyba']); }, 'Platby bez přihlášení nevydá (401)', 'POZOR: platby jsou dostupné bez přihlášení! Ihned kontaktujte správce webu.'],
      ['Ochrana – zálohy bez přihlášení', 'api/?a=zalohy', false, [], 401, function ($j) { return isset($j['chyba']); }, 'Seznam záloh bez přihlášení nevydá (401)', 'POZOR: zálohy jsou dostupné bez přihlášení! Ihned kontaktujte správce webu.'],
      ['Ochrana – cron se špatným klíčem', 'api/?a=cron&klic=kontrola-spatny-klic', false, [], 403, function ($j) { return isset($j['chyba']); }, 'Úlohy se špatným klíčem nespustí (403)', 'Úlohy jde spustit bez správného klíče. Doplňte CRON_KEY do .env.'],
      ['Ochrana – zápis z cizího webu', 'api/?a=login', true, ['Content-Type: application/json'], 403, function ($j) { return isset($j['chyba']); }, 'Požadavek bez podpisu administrace odmítne (403)', 'API přijímá zápisy z cizích stránek – pošlete výsledek správci webu.'],
      ['Ochrana – skryté soubory', '.env', false, [], [403, 404], null, 'Soubory začínající tečkou (.env) server nevydá', 'Soubor .env jde stáhnout! Zkontrolujte, že je nahraný nový .htaccess, a .env z webu smažte.'],
      ['Ochrana – soubory serveru', 'api/lib.php', false, [], [403, 404], null, 'Přímé otevření souborů serveru je zakázané (403)', 'Soubory serveru jdou otevřít přímo – pošlete výsledek správci webu.'],
    ];
    foreach ($T as $t) {
      $r = $q($t[1], $t[2], $t[3]); $j = $J($r[1]);
      $ok = in_array($r[0], (array) $t[4], true) && (!$t[5] || ($j !== null && $t[5]($j)));
      if ($ok) $k($t[0], $r[2] > 3000 ? 'warn' : 'ok', $t[6] . ' · ' . $r[2] . ' ms', $r[2] > 3000 ? 'Odpověď trvá dlouho – web může být pomalý.' : '');
      else $k($t[0], 'err', 'Neočekávaná odpověď (kód ' . ($r[0] ?: 'žádný') . ($j === null && $t[5] ? ', ne JSON' : '') . ')', $t[7]);
    }
    /* veřejné stránky */
    $chybi = []; $ms = 0;
    foreach (['' => 'úvod', 'rezervace.html' => 'rezervace', 'storno.html' => 'storno', 'en/' => 'EN', 'de/' => 'DE', 'admin/' => 'administrace', 'dochazka/' => 'píchačka', 'dochazka/rozpis.html' => 'rozpis směn', 'sw.js' => 'service worker'] as $c => $n) {
      $r = $q($c); $ms = max($ms, $r[2]); if ($r[0] !== 200 || strlen($r[1]) < 50) $chybi[] = "$n ({$r[0]})"; }
    if ($chybi) $k('Stránky webu', 'err', 'Neotevře se: ' . implode(', ', $chybi), 'Nahrajte web znovu (Deploy na FTP). Když chyba trvá, pošlete výsledek správci webu.');
    else $k('Stránky webu', $ms > 3000 ? 'warn' : 'ok', 'Úvod, rezervace, storno, EN, DE, administrace, píchačka, rozpis směn i service worker se otevřou (nejpomalejší ' . $ms . ' ms)');
    $f = basename(kk_verejna_cache_soubor()); $r = $q('data/cache/' . $f); $j = $J($r[1]);
    if ($r[0] === 200 && $j && !empty($j['staticky']) && isset($j['data']['rezervace'])) $k('Rychlá kopie dat přes web', 'ok', 'Je dostupná a ve správném tvaru · ' . $r[2] . ' ms');
    else $k('Rychlá kopie dat přes web', 'warn', 'Nedostupná nebo poškozená (kód ' . $r[0] . ') – web se načte přes API pomaleji', 'Kopie se obnoví sama při další návštěvě webu. Když to trvá, zkontrolujte složku data/cache.');
  });

  /* ================= WEB PE-LA (jiný hosting – server kempu se na něj zeptá přes internet jako návštěvník; jen čtení) ================= */
  $sk('Web PE-LA');
  kk_kt_pela($k, $zkus, $db);

  /* ================= APLIKACE A PROHLÍŽEČ ================= */
  $sk('Aplikace a prohlížeč');
  $zkus('Instalace jako aplikace', function () use ($k, $web) {
    $chybi = [];
    foreach (['admin/manifest.webmanifest', 'dochazka/manifest.webmanifest'] as $f) {
      $j = is_file("$web/$f") ? json_decode((string) file_get_contents("$web/$f"), true) : null;
      if (!$j) { $chybi[] = $f; continue; }
      foreach ((array) ($j['icons'] ?? []) as $i) { $p = realpath(dirname("$web/$f") . '/' . ($i['src'] ?? '')); if (!$p || !is_file($p)) $chybi[] = $i['src'] ?? '?'; }
    }
    if (!is_file("$web/sw.js")) $chybi[] = 'sw.js';
    if ($chybi) $k('Instalace jako aplikace', 'warn', 'Chybí: ' . implode(', ', array_unique($chybi)), 'Instalace jako aplikace nemusí fungovat. Nahrajte web znovu, nebo pošlete výsledek správci webu.');
    else $k('Instalace jako aplikace', 'ok', 'Manifest, ikony a service worker jsou na místě');
  });
  $zkus('Části administrace', function () use ($k, $P) {
    $ch = array_values(array_filter(array_map('strval', (array) ($P['chybi'] ?? []))));
    if ($ch) $k('Části administrace', 'err', 'V tomto prohlížeči se nenačetlo: ' . implode(', ', array_slice($ch, 0, 8)), 'Obnovte stránku (Ctrl+F5). Když to nepomůže, vymažte mezipaměť prohlížeče.');
    else $k('Části administrace', 'ok', 'Všechny části se v tomto prohlížeči načetly');
  });

  return ['kdy' => time(), 'kdo' => (string) $ja['jmeno'], 'skupiny' => $G];
}

/* ================= WEB PE-LA =================
   Web PE-LA (repozitář pavlat11/pela) běží na vlastním hostingu:
   • texty, ceník, SEO a fotky si stahuje z api/?a=pela (mezipaměť 2 min, ?obnovit = hned),
   • rezervační formulář kempu a jeho API vkládá přes svou adresu /rez/… (rez.php → web kempu, hlavička X-KK-Proxy: pela),
   • rezervace z něj mají r.web = 'pela', e-maily jdou i do schránky PELA_EMAIL.
   Adresa webu: PELA_URL v .env, jinak web z kontaktů PE-LA v šablonách, jinak https://www.pe-la.cz/.
   Vše jen čte: stránky PE-LA, průchod /rez/ (jen a=stav a ověření, že neveřejné věci nepustí),
   kontaktní formulář jen GET (nic se neodešle). */
function kk_kt_pela_url() {
  require_once __DIR__ . '/maily.php';
  $u = trim((string) kk_env('PELA_URL', ''));
  if ($u === '') $u = trim((string) (kk_sabl_vych()['kontaktPela']['web'] ?? ''));
  if ($u === '' || !filter_var($u, FILTER_VALIDATE_URL) || !preg_match('#^https?://#i', $u)) $u = 'https://www.pe-la.cz/';
  return rtrim($u, '/') . '/';
}
function kk_kt_http($url, $hl = [], $sled = false) {
  $c = curl_init($url);
  curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_FOLLOWLOCATION => $sled, CURLOPT_MAXREDIRS => 3,
    CURLOPT_USERAGENT => 'kemp-krumlov.cz kontrola', CURLOPT_HTTPHEADER => $hl]);
  $t0 = microtime(true); $b = curl_exec($c); $kod = (int) curl_getinfo($c, CURLINFO_HTTP_CODE); $er = curl_error($c); curl_close($c);
  return [$kod, $b === false ? '' : (string) $b, (int) round((microtime(true) - $t0) * 1000), $er];
}
/* platnost certifikátu (jen se připojí a přečte ho) */
function kk_kt_cert($host, $port = 443, $ssl = []) {
  $ctx = stream_context_create(['ssl' => $ssl + ['capture_peer_cert' => true, 'verify_peer' => true, 'verify_peer_name' => true, 'SNI_enabled' => true, 'peer_name' => $host]]);
  $m = ''; set_error_handler(function ($n, $t) use (&$m) { $m .= ' ' . $t; return true; });
  try { $s = stream_socket_client("ssl://$host:$port", $en, $es, 8, STREAM_CLIENT_CONNECT, $ctx); } finally { restore_error_handler(); }
  if (!$s) { $m .= ' ' . $es;
    if (stripos($m, 'match') !== false || stripos($m, 'peer_name') !== false) throw new Exception('certifikát patří jiné doméně');
    if (stripos($m, 'verify failed') !== false || stripos($m, 'certificate') !== false) throw new Exception('certifikát vypršel nebo není důvěryhodný');
    throw new Exception('nepodařilo se připojit' . ($es !== '' ? ' (' . $es . ')' : '')); }
  $p = stream_context_get_params($s); fclose($s);
  $c = @openssl_x509_parse($p['options']['ssl']['peer_certificate'] ?? '');
  if (!$c) throw new Exception('certifikát se nepodařilo přečíst');
  return [(int) ($c['validTo_time_t'] ?? 0), (string) ($c['issuer']['O'] ?? ($c['issuer']['CN'] ?? ''))];
}
function kk_kt_pela($k, $zkus, $db) {
  $pu = kk_kt_pela_url(); $host = (string) parse_url($pu, PHP_URL_HOST); $https = stripos($pu, 'https://') === 0;

  /* --- rezervace a e-maily PE-LA (jen databáze a nastavení) --- */
  $zkus('Rezervace z webu PE-LA', function () use ($k, $db) {
    $n = 0; $n30 = 0; $posl = null; $hr = date('Y-m-d H:i:s', strtotime('-30 days'));
    foreach ($db->query("SELECT cislo, created_at, data FROM kk_rezervace WHERE smazano = 0 AND data LIKE '%\"web\"%' ORDER BY created_at DESC")->fetchAll() as $x) {
      $d = json_decode($x['data'], true); if (($d['web'] ?? '') !== 'pela' || !empty($d['ukazka'])) continue;
      $n++; if ((string) $x['created_at'] >= $hr) $n30++; if (!$posl) $posl = $x; }
    if (!$n) { $k('Rezervace z webu PE-LA', 'info', 'Zatím žádná rezervace přes web PE-LA'); return; }
    $t = $posl['created_at'] ? strtotime($posl['created_at']) : 0;
    $k('Rezervace z webu PE-LA', 'ok', kk_kt_n($n, ['rezervace', 'rezervace', 'rezervací']) . ' celkem, ' . $n30 . ' za posledních 30 dní · poslední ' . kk_cislo_vs($posl['cislo']) . ($t ? ' (' . kk_kt_dt($t) . ')' : ''), '', '#rezervace');
  });
  $zkus('E-maily PE-LA', function () use ($k) {
    $e = (string) kk_env('PELA_EMAIL', 'pelalode@seznam.cz'); $K = (array) (kk_sabl_vych()['kontaktPela'] ?? []); $ch = [];
    if (trim((string) ($K['email'] ?? '')) === '') $ch[] = 'e-mail';
    if (!array_filter((array) ($K['tel'] ?? []))) $ch[] = 'telefon';
    if (!filter_var($e, FILTER_VALIDATE_EMAIL)) $k('E-maily PE-LA', 'err', 'Adresa schránky PE-LA (PELA_EMAIL) není platná – upozornění na rezervace z PE-LA nedojdou', 'Opravte PELA_EMAIL v private/.env, nebo ho smažte (použije se pelalode@seznam.cz).');
    elseif ($ch) $k('E-maily PE-LA', 'warn', 'V e-mailech PE-LA chybí kontakt: ' . implode(', ', $ch), 'Pošlete výsledek správci webu (kontakty PE-LA jsou v api/sablony-vychozi.json).');
    else $k('E-maily PE-LA', 'ok', 'Upozornění na rezervace a odpovědi hostů jdou na ' . $e . ' · e-maily v grafice PE-LA mají kontakty');
  });
  $zkus('Blokace rezervací přes PE-LA', function () use ($k, $db) {
    /* společný strop všech návštěvníků PE-LA (lib.php kk_limit: max × 15) */
    $M = ['rezpokus' => 1800, 'storno' => 450, 'mail' => 450, 'login' => 150]; $plne = [];
    $s = $db->prepare("SELECT klic, pocet FROM kk_limity WHERE klic LIKE 'pela-celkem:%' AND do_kdy >= ?"); $s->execute([time()]);
    foreach ($s->fetchAll() as $x) { $d = substr($x['klic'], 12); if (isset($M[$d]) && (int) $x['pocet'] >= $M[$d] * 0.8) $plne[] = ['rezpokus' => 'odesílání rezervací', 'storno' => 'storno', 'mail' => 'e-maily', 'login' => 'přihlášení'][$d]; }
    if ($plne) $k('Blokace rezervací přes PE-LA', 'warn', 'Přes web PE-LA přichází neobvykle mnoho požadavků (' . implode(', ', $plne) . ') – může se brzy na hodinu zablokovat', 'Blokace sama zmizí do hodiny. Když se to opakuje, někdo web PE-LA zahlcuje – pošlete výsledek správci webu.');
    else $k('Blokace rezervací přes PE-LA', 'ok', 'Rezervace přes PE-LA nejsou blokované kvůli přetížení');
  });

  /* --- dotazy na web PE-LA přes internet --- */
  if (!function_exists('curl_init')) { $k('Web PE-LA', 'info', 'Server nemá curl – web PE-LA se odsud ověřit nedá'); return; }
  $uvod = null; $spojeno = true;
  $zkus('Stránky webu PE-LA', function () use ($k, $pu, &$uvod, &$spojeno) {
    $chybi = []; $ms = 0; $prvni = null;
    foreach (['' => 'úvod', 'kanoe' => 'kanoe', 'rafty' => 'rafty', 'vybaveni' => 'vybavení', 'en/' => 'EN', 'de/' => 'DE'] as $c => $n) {
      $r = kk_kt_http($pu . $c, [], true); $ms = max($ms, $r[2]);
      if ($c === '') { $prvni = $r; if ($r[0] === 200) $uvod = $r[1]; }
      if ($r[0] !== 200 || stripos($r[1], 'pe-la') === false) $chybi[] = $n . ' (' . ($r[0] ?: 'nespojeno') . ')';
    }
    if ($prvni && !$prvni[0]) $spojeno = false;
    if ($prvni && !$prvni[0]) $k('Stránky webu PE-LA', 'err', 'Web PE-LA (' . $pu . ') se nepodařilo otevřít: ' . ($prvni[3] ?: 'neodpovídá'), 'Zkontrolujte, že běží hosting PE-LA a že doména pe-la.cz nevypršela. Když web jde otevřít v prohlížeči, pošlete výsledek správci webu.');
    elseif ($chybi) $k('Stránky webu PE-LA', 'err', 'Neotevře se: ' . implode(', ', $chybi), 'Nahrajte web PE-LA znovu (v repozitáři pela: Actions → Deploy na FTP → Run workflow). Když chyba trvá, pošlete výsledek správci webu.');
    else $k('Stránky webu PE-LA', $ms > 4000 ? 'warn' : 'ok', 'Úvod, kanoe, rafty, vybavení, EN i DE se otevřou na ' . $pu . ' (nejpomalejší ' . $ms . ' ms)', $ms > 4000 ? 'Web PE-LA odpovídá pomalu.' : '');
  });
  $zkus('Zabezpečené spojení PE-LA (HTTPS)', function () use ($k, $host, $https) {
    if (!$https) { $k('Zabezpečené spojení PE-LA (HTTPS)', 'warn', 'Web PE-LA se kontroluje na http:// – bez zabezpečeného spojení', 'Zapněte na hostingu PE-LA certifikát Let\'s Encrypt a v .env nastavte PELA_URL=https://www.pe-la.cz/.'); return; }
    try { list($do, $vyd) = kk_kt_cert($host); }
    catch (Throwable $e) { $k('Zabezpečené spojení PE-LA (HTTPS)', 'err', 'Certifikát webu PE-LA není platný: ' . $e->getMessage(), 'Návštěvníkům se ukáže varování „Nezabezpečený web“. V administraci hostingu PE-LA obnovte certifikát (Let\'s Encrypt).'); return; }
    $dni = (int) floor(($do - time()) / 86400);
    if ($dni < 0) $k('Zabezpečené spojení PE-LA (HTTPS)', 'err', 'Certifikát vypršel ' . kk_kt_dt($do), 'V administraci hostingu PE-LA obnovte certifikát (Let\'s Encrypt).');
    elseif ($dni < 14) $k('Zabezpečené spojení PE-LA (HTTPS)', 'warn', 'Certifikát vyprší za ' . kk_kt_n($dni, ['den', 'dny', 'dní']) . ' (' . kk_kt_dt($do) . ')', 'Let\'s Encrypt se obnovuje sám asi 30 dní předem – když se to nestalo, obnovte ho v administraci hostingu PE-LA.');
    else $k('Zabezpečené spojení PE-LA (HTTPS)', 'ok', 'Certifikát platný do ' . date('j. n. Y', $do) . ($vyd ? ' (' . $vyd . ')' : ''));
  });
  if (!$spojeno) { $k('Další kontroly webu PE-LA', 'info', 'Napojení na administraci, rezervační formulář, průchod rezervací, ochrana a kontaktní formulář se ověří, až web PE-LA zase odpoví'); return; }
  $zkus('Napojení na administraci', function () use ($k, $pu) {
    /* ?obnovit = web PE-LA si hned stáhne api/?a=pela (stejně jako po uložení v administraci); api zapíše čas do kk_meta 'pela_stazeno' */
    $t0 = time(); $r = kk_kt_http($pu . '?obnovit=' . $t0, [], true);
    $t = (int) kk_meta('pela_stazeno');
    if ($t >= $t0 - 2) $k('Napojení na administraci', 'ok', 'Web PE-LA si právě stáhl texty, ceník, SEO a fotky z administrace – změny se na něm projeví do 2 minut');
    elseif (!$r[0]) $k('Napojení na administraci', 'warn', 'Nedá se ověřit – web PE-LA neodpovídá', 'Viz Stránky webu PE-LA výše.');
    else $k('Napojení na administraci', $t && time() - $t < 86400 ? 'warn' : 'err', 'Web PE-LA si data z administrace nestáhl' . ($t ? ' (naposledy ' . kk_kt_cas(time() - $t) . ')' : ' – zatím nikdy') . ' – ukazuje staré texty a ceny', 'Na webu PE-LA je asi špatná adresa kempu. V repozitáři pela zkontrolujte secret KEMP_URL (má být https://www.kemp-krumlov.cz) a pusťte Deploy na FTP znovu.');
  });
  $zkus('Rezervační formulář na webu PE-LA', function () use ($k, $pu, &$uvod) {
    if ($uvod === null) { $k('Rezervační formulář na webu PE-LA', 'warn', 'Nedá se ověřit – úvodní stránka PE-LA se neotevřela'); return; }
    if (strpos($uvod, 'rezervace.html?web=pela') === false) { $k('Rezervační formulář na webu PE-LA', 'err', 'Na úvodní stránce PE-LA chybí rezervační formulář kempu', 'Nahrajte web PE-LA znovu (Deploy na FTP). Když chyba trvá, pošlete výsledek správci webu.'); return; }
    $r = kk_kt_http($pu . 'rez/rezervace.html?web=pela');
    if ($r[0] !== 200 || strlen($r[1]) < 500) $k('Rezervační formulář na webu PE-LA', 'err', 'Formulář je na stránce, ale neotevře se (kód ' . ($r[0] ?: 'žádný') . ')', 'Hosté přes PE-LA nemůžou rezervovat. Zkontrolujte na hostingu PE-LA soubor rez.php a secret KEMP_URL.');
    else $k('Rezervační formulář na webu PE-LA', 'ok', 'Je na úvodní stránce a načte se přes adresu PE-LA · ' . $r[2] . ' ms');
  });
  $zkus('Průchod rezervací PE-LA → kemp', function () use ($k, $pu) {
    $r = kk_kt_http($pu . 'rez/api/?a=stav'); $j = json_decode($r[1], true);
    if ($r[0] === 502) $k('Průchod rezervací PE-LA → kemp', 'err', 'Web PE-LA se nedovolá na server kempu („Rezervační systém je teď nedostupný“)', 'Hosté přes PE-LA nemůžou rezervovat. V repozitáři pela zkontrolujte secret KEMP_URL a pusťte Deploy na FTP znovu.');
    elseif ($r[0] !== 200 || !is_array($j) || empty($j['ok'])) $k('Průchod rezervací PE-LA → kemp', 'err', 'Neočekávaná odpověď (kód ' . ($r[0] ?: 'žádný') . ')', 'Hosté přes PE-LA asi nemůžou rezervovat. Pošlete výsledek správci webu.');
    elseif ((int) ($j['schema'] ?? 0) !== KK_SCHEMA) $k('Průchod rezervací PE-LA → kemp', 'warn', 'Web PE-LA posílá rezervace na jiný server nebo jinou verzi systému (verze dat ' . (int) ($j['schema'] ?? 0) . ', tady ' . KK_SCHEMA . ')', 'V repozitáři pela zkontrolujte secret KEMP_URL – má vést na tento web.');
    else $k('Průchod rezervací PE-LA → kemp', 'ok', 'Rezervace z PE-LA dojdou na tento server · ' . $r[2] . ' ms');
  });
  $zkus('Ochrana webu PE-LA', function () use ($k, $pu) {
    /* [cesta, povolené kódy, co by uniklo] – nic z toho nesmí jít otevřít (prázdná odpověď = PHP soubor se jen spustil, nic neprozradil) */
    $T = [['rez/api/?a=zmeny', [401], 'data administrace přes průchod'], ['rez/admin/', [403, 404], 'administrace přes průchod'], ['rez/api/lib.php', [403, 404], 'soubory serveru kempu přes průchod'],
      ['forms/config.php', [403, 404], 'heslo ke schránce PE-LA'], ['forms/form-errors.log', [403, 404], 'záznam chyb formuláře'], ['data/kemp-cache.json', [403, 404], 'mezipaměť dat']];
    $spat = [];
    foreach ($T as $t) { $r = kk_kt_http($pu . $t[0]); if ($r[0] >= 200 && $r[0] < 300 && trim($r[1]) !== '' && !in_array($r[0], $t[1], true)) $spat[] = $t[2] . ' (' . $r[0] . ')'; }
    if ($spat) $k('Ochrana webu PE-LA', 'err', 'POZOR – jde otevřít: ' . implode(', ', $spat), 'Ihned pošlete výsledek správci webu. Na hostingu PE-LA chybí nebo nefunguje soubor .htaccess.');
    else $k('Ochrana webu PE-LA', 'ok', 'Přes web PE-LA nejde otevřít administrace, data, soubory serveru ani heslo ke schránce');
  });
  $zkus('Kontaktní formulář PE-LA', function () use ($k, $pu) {
    /* jen GET – formulář ho odmítne („Neplatný požadavek“), nic se neodešle; ověří, že je na serveru nastavení schránky */
    $r = kk_kt_http($pu . 'forms/contact.php', ['X-Requested-With: XMLHttpRequest']);
    if ($r[0] === 200 && strpos($r[1], 'MSG:') === 0) $k('Kontaktní formulář PE-LA', 'ok', 'Je nahraný i s nastavením schránky (nic se neodeslalo)');
    elseif ($r[0] >= 500 || ($r[0] === 200 && trim($r[1]) === '')) $k('Kontaktní formulář PE-LA', 'err', 'Formulář na serveru spadne (kód ' . $r[0] . ') – asi chybí forms/config.php', 'Dotazy z formuláře „Napište nám“ nedojdou. Na hosting PE-LA nahrajte forms/config.php podle forms/config.example.php (heslo ke schránce).');
    else $k('Kontaktní formulář PE-LA', 'warn', 'Neočekávaná odpověď (kód ' . ($r[0] ?: 'žádný') . ')', 'Vyzkoušejte formulář „Napište nám“ na webu PE-LA sami. Když nedojde, pošlete výsledek správci webu.');
  });
}

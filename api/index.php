<?php
/* =====================================================================
   Kemp Krumlov – API   (adresa: /api/?a=<akce>)
   Web i administrace ukládají data přes js/server.js do této databáze.
   ===================================================================== */
define('KK_API', 1);
ini_set('display_errors', '0');
require __DIR__ . '/lib.php';
require __DIR__ . '/cena.php';

date_default_timezone_set(kk_env('APP_TIMEZONE', 'Europe/Prague'));
header('X-Content-Type-Options: nosniff');
header('X-Robots-Tag: noindex');
header_remove('X-Powered-By');

$A = preg_replace('/[^a-z_]/', '', (string) ($_GET['a'] ?? ''));
$POST = $_SERVER['REQUEST_METHOD'] === 'POST';
/* zápisy jen z vlastních stránek (vlastní hlavička = prohlížeč ji z cizího webu bez povolení nepošle) */
if ($POST && ($_SERVER['HTTP_X_KK'] ?? '') !== '1') kk_chyba('Neplatný požadavek.', 403);

try {
  if (!kk_env('DB_DATABASE')) kk_chyba('Server není nastavený (chybí private/.env).', 503);
  $db = kk_db();
  /* docházka obsluhy (api/dochazka.php) */
  if (strpos($A, 'doch_') === 0) { require __DIR__ . '/dochazka.php'; kk_doch($A, $POST); }

  switch ($A) {

  /* ---------- stav serveru ---------- */
  case 'stav':
    kk_out(['ok' => true, 'schema' => KK_SCHEMA, 'rev' => kk_rev_ted()]);

  /* ---------- načtení všech dat při otevření stránky ---------- */
  case 'data':
    kk_prvni_spravce();
    $ja = kk_ja();
    kk_znacka_prihlaseni((bool) $ja);
    if (!$ja) {
      $o = kk_verejna_data();
      /* stránka storno.html: host otevřel odkaz z e-mailu → jeho rezervace celá */
      $rid = (string) ($_GET['r'] ?? ''); $rk = (string) ($_GET['k'] ?? '');
      if ($rid !== '' && $rk !== '') {
        kk_limit('storno:' . kk_ip(), 60, 3600);
        $s = $db->prepare("SELECT data, stok FROM kk_rezervace WHERE id = ? AND smazano = 0");
        $s->execute([$rid]);
        $x = $s->fetch();
        if ($x && $x['stok'] && hash_equals($x['stok'], $rk)) {
          $vl = kk_rez_cis(json_decode($x['data'], true));
          unset($vl['hist'], $vl['telefon'], $vl['zprava'], $vl['maily'], $vl['_mt']);
          $rez = array_values(array_filter(json_decode($o['rezervace'], true), function ($y) use ($rid) { return $y['id'] !== kk_verejne_id($rid); }));
          $rez[] = $vl;
          $o['rezervace'] = json_encode($rez, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        } 
      } else kk_verejna_cache_obnov(false); /* statická kopie pro rychlé načtení webu – obnoví se, když je stará */
      kk_out(['ok' => true, 'rev' => kk_rev_ted(), 'prihlasen' => false, 'cron' => !kk_env('CRON_KEY') && kk_cron_due(), 'autoMaily' => 'server', 'data' => $o]);
    }
    $o = [];
    foreach ($db->query("SELECT klic, hodnota FROM kk_kv WHERE hodnota IS NOT NULL")->fetchAll() as $r) if (($x = kk_kv_pro($ja, $r['klic'], $r['hodnota'])) !== null) $o[$r['klic']] = $x;
    $rez = [];
    foreach ($db->query("SELECT data FROM kk_rezervace WHERE smazano = 0 ORDER BY od, id")->fetchAll() as $r) $rez[] = kk_rez_pro($ja, kk_rez_cis(json_decode($r['data'], true)));
    $o['uzivatele'] = json_encode(kk_uzivatele_pro($ja), JSON_UNESCAPED_UNICODE);
    $o['session'] = json_encode(['id' => $ja['id'], 'jmeno' => $ja['jmeno'], 'role' => $ja['role'], 'od' => ($_SESSION['od'] ?? time()) * 1000, 'do' => (($_SESSION['od'] ?? time()) + KK_SESSION_HODIN * 3600) * 1000], JSON_UNESCAPED_UNICODE);
    $h = [];
    /* celý záznam akcí jen pro toho, kdo ho smí vidět (Systém → Záznam) */
    if (kk_smi($ja, 'zaznam')) foreach ($db->query("SELECT data FROM kk_historie ORDER BY kdy DESC, id DESC LIMIT 2000")->fetchAll() as $r) $h[] = json_decode($r['data'], true);
    $o['historie'] = json_encode($h, JSON_UNESCAPED_UNICODE);
    $o['rezervace'] = json_encode($rez, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    kk_out(['ok' => true, 'rev' => kk_rev_ted(), 'prihlasen' => true, 'cron' => kk_cron_due(), 'autoMaily' => 'server', 'data' => $o]);

  /* ---------- data pro web PE-LA (jiný hosting si je stáhne a uloží do mezipaměti) ---------- */
  case 'pela':
    header('Access-Control-Allow-Origin: *');
    /* čas posledního stažení webem PE-LA (jeho server se představí „pe-la.cz“) – ukazuje Kontrola systému */
    if (stripos((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 'pe-la.cz') !== false) try { kk_meta('pela_stazeno', (string) time()); } catch (Throwable $e) {}
    $kv = [];
    foreach ($db->query("SELECT klic, hodnota FROM kk_kv WHERE hodnota IS NOT NULL AND (klic LIKE 'pela.%' OR klic = 'cenik')")->fetchAll() as $r) {
      $v = json_decode(kk_kv_cisti($r['klic'], $r['hodnota']), true); if ($v !== null) $kv[$r['klic']] = $v;
    }
    $f = [];
    foreach ($db->query("SELECT data FROM kk_fotky WHERE web = 'pela' ORDER BY poradi, id")->fetchAll() as $r) { $x = json_decode($r['data'], true); if ($x && ($x['viditelna'] ?? true) !== false) $f[] = $x; }
    kk_out(['ok' => true, 'rev' => kk_rev_ted(), 'kv' => (object) $kv, 'fotky' => $f]);

  /* ---------- pravidelné úlohy ---------- */
  case 'cron':
    if (isset($_GET['klic'])) { if (!kk_env('CRON_KEY') || !hash_equals(kk_env('CRON_KEY'), (string) $_GET['klic'])) kk_chyba('Špatný klíč.', 403); $GLOBALS['KK_CRON_VZDY'] = !empty($_GET['hned']); }
    /* audit N10: je-li nastavený CRON_KEY, cizí návštěvník bez klíče úlohy nespustí (přihlášená administrace ano, nejvýš jednou za 50 min) */
    elseif (kk_env('CRON_KEY') && !kk_ja()) kk_chyba('Chybí klíč.', 403);
    kk_out(kk_cron());

  /* ---------- změny od posledního načtení (administrace se sama obnovuje) ---------- */
  case 'zmeny':
    $ja = kk_musi();
    $rev = (int) ($_GET['rev'] ?? 0);
    $kv = []; $rez = []; $smaz = [];
    $s = $db->prepare("SELECT klic, hodnota FROM kk_kv WHERE rev > ?"); $s->execute([$rev]);
    foreach ($s->fetchAll() as $r) if (($x = kk_kv_pro($ja, $r['klic'], $r['hodnota'])) !== null || $r['hodnota'] === null) $kv[$r['klic']] = $x;
    $s = $db->prepare("SELECT id, smazano, data FROM kk_rezervace WHERE rev > ?"); $s->execute([$rev]);
    foreach ($s->fetchAll() as $r) { if ($r['smazano']) $smaz[] = kk_smi_hosty($ja) ? $r['id'] : kk_verejne_id($r['id']); else $rez[] = kk_rez_pro($ja, kk_rez_cis(json_decode($r['data'], true))); }
    $s = $db->prepare("SELECT COUNT(*) FROM kk_users WHERE rev > ?"); $s->execute([$rev]);
    if ((int) $s->fetchColumn()) $kv['uzivatele'] = json_encode(kk_uzivatele_pro($ja), JSON_UNESCAPED_UNICODE);
    kk_out(['rev' => kk_rev_ted(), 'kv' => (object) $kv, 'rez' => $rez, 'smaz' => $smaz]);

  /* ---------- přihlášení ---------- */
  case 'login':
    if (!$POST) kk_chyba('POST', 405);
    if (!kk_prvni_spravce()) kk_chyba('Na serveru zatím není žádný účet. Doplňte ADMIN_PASSWORD (aspoň 8 znaků) do .env a nasaďte web znovu.', 503);
    $V = kk_vstup();
    $q = mb_strtolower(trim((string) ($V['login'] ?? '')));
    $h = (string) ($V['heslo'] ?? '');
    /* počítají se jen nepovedené pokusy: z jedné adresy i na jeden účet (audit N1) – víc lidí na recepci se tak nezablokuje */
    $lk = ['login:' . kk_ip(), 'login-u:' . substr(hash('sha256', $q), 0, 32)];
    foreach ($lk as $k) kk_limit_plno($k, 10);
    $s = $db->prepare("SELECT id, heslo FROM kk_users WHERE LOWER(login) = ? OR (email <> '' AND LOWER(email) = ?) LIMIT 1");
    $s->execute([$q, $q]);
    $x = $s->fetch();
    if (!$x || $h === '' || !password_verify($h, $x['heslo'])) { foreach ($lk as $k) kk_limit_pricti($k, 900); usleep(300000); kk_chyba('Špatné přihlašovací jméno nebo heslo.', 401); }
    $u = kk_uzivatel($x['id']);
    if (isset($u['data']['aktivni']) && $u['data']['aktivni'] === false) kk_chyba('Účet je vypnutý. Obraťte se na správce.', 403);
    if (password_needs_rehash($u['heslo'], PASSWORD_DEFAULT)) $u['heslo'] = password_hash($h, PASSWORD_DEFAULT);
    /* dvoufázové ověření (zapíná správce): heslo sedí, ale přihlášený bude až po kódu (a=login_kod, do 5 minut).
       Zapnuté, ale ještě nenastavené → nastavení telefonu hned teď (a=login_nastav), bez toho se nepřihlásí. */
    if (kk_mfa_zap($u) || kk_mfa_povinne($u)) {
      kk_uloz_uzivatele($u);
      kk_session(true);
      session_regenerate_id(true);
      $_SESSION = ['mfa_uid' => $u['id'], 'mfa_od' => time()];
      kk_out(['ok' => true, 'mfa' => true, 'nastavit' => !kk_mfa_zap($u)]);
    }
    kk_prihlas($u);
    kk_out(['ok' => true]);

  case 'login_kod':
    if (!$POST) kk_chyba('POST', 405);
    kk_session(false);
    $uid = (string) ($_SESSION['mfa_uid'] ?? '');
    if ($uid === '' || ($_SESSION['mfa_od'] ?? 0) < time() - 300) { kk_odhlas(); kk_chyba('Čas na zadání kódu vypršel. Zadejte prosím znovu jméno a heslo.', 401); }
    kk_limit('mfa:' . $uid, 8, 900);
    $u = kk_uzivatel($uid);
    if (!$u || (isset($u['data']['aktivni']) && $u['data']['aktivni'] === false)) { kk_odhlas(); kk_chyba('Účet je vypnutý. Obraťte se na správce.', 403); }
    if (!kk_mfa_zap($u)) { if (kk_mfa_povinne($u)) kk_chyba('Ověření je potřeba nejdřív nastavit. Zadejte prosím znovu jméno a heslo.', 401); kk_prihlas($u); kk_out(['ok' => true]); }   /* správce mezitím ověření vypnul */
    $jak = kk_mfa_over($u, (string) (kk_vstup()['kod'] ?? ''));
    if (!$jak) { usleep(300000); kk_chyba('Kód nesouhlasí. Opište ho prosím znovu – kód v aplikaci platí jen 30 sekund.', 400); }
    kk_prihlas($u);
    kk_out(['ok' => true, 'zalozni' => $jak === 'zalozni', 'zbyva' => count((array) ($u['data']['mfa']['z'] ?? []))]);

  case 'logout':
    kk_odhlas(); kk_znacka_prihlaseni(false);
    kk_out(['ok' => true]);

  case 'me_over':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_musi();
    kk_limit('over:' . $ja['id'], 10, 900);
    if (!password_verify((string) (kk_vstup()['heslo'] ?? ''), $ja['heslo'])) kk_chyba('Špatné heslo.', 403);
    kk_out(['ok' => true]);

  case 'me_heslo':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_musi(); $V = kk_vstup();
    kk_limit('over:' . $ja['id'], 10, 900);
    if (!password_verify((string) ($V['stare'] ?? ''), $ja['heslo'])) kk_chyba('Současné heslo nesouhlasí.');
    if (mb_strlen((string) ($V['nove'] ?? '')) < 8) kk_chyba('Heslo musí mít aspoň 8 znaků.');
    $ja['heslo'] = password_hash((string) $V['nove'], PASSWORD_DEFAULT);
    unset($ja['data']['vychozi']);
    kk_uloz_uzivatele($ja);
    $_SESSION['hv'] = kk_heslo_otisk($ja); /* toto přihlášení zůstane, ostatní se odhlásí */
    kk_out(['uzivatele' => kk_uzivatele_pro($ja)]);

  /* ---------- první nastavení dvoufázového ověření při přihlášení (zapnul ho správce) ----------
     krok 1 (bez kódu): nový klíč pro QR kód; krok 2 (s kódem): uloží, přihlásí a vrátí záložní kódy */
  case 'login_nastav':
    if (!$POST) kk_chyba('POST', 405);
    kk_session(false);
    $uid = (string) ($_SESSION['mfa_uid'] ?? '');
    if ($uid === '' || ($_SESSION['mfa_od'] ?? 0) < time() - 900) { kk_odhlas(); kk_chyba('Čas na nastavení vypršel. Zadejte prosím znovu jméno a heslo.', 401); }
    kk_limit('mfa:' . $uid, 10, 900);
    $u = kk_uzivatel($uid);
    if (!$u || (isset($u['data']['aktivni']) && $u['data']['aktivni'] === false)) { kk_odhlas(); kk_chyba('Účet je vypnutý. Obraťte se na správce.', 403); }
    if (kk_mfa_zap($u) || !kk_mfa_povinne($u)) { kk_odhlas(); kk_chyba('Zadejte prosím znovu jméno a heslo.', 401); }
    $V = kk_vstup();
    /* audit N9: telefon smí spárovat jen majitel účtu – kromě hesla opíše i kód z e-mailu účtu (bez e-mailu jako dřív) */
    $em = (string) ($u['email'] ?? '');
    $emKod = filter_var($em, FILTER_VALIDATE_EMAIL) && (string) kk_env('MFA_EMAIL_KOD', '1') !== '0';
    if (!isset($V['kod'])) {
      $t = kk_b32(random_bytes(20));
      $_SESSION['mfa_nove'] = $t;
      $ucet = rawurlencode('Kemp Krumlov:' . $u['login']);
      $o = ['spravce' => ($u['role'] ?? '') === 'admin' && empty($u['data']['mfaPovinne']), 'tajne' => $t, 'uri' => "otpauth://totp/$ucet?secret=$t&issuer=" . rawurlencode('Kemp Krumlov') . '&algorithm=SHA1&digits=6&period=30'];
      if ($emKod) {
        $ek = (string) random_int(100000, 999999);
        $_SESSION['mfa_ek'] = password_hash($ek, PASSWORD_DEFAULT);
        $tx = "Dobrý den,\n\nkód pro nastavení dvoufázového ověření v administraci Kempu Krumlov: $ek\n\nKód platí 15 minut. Pokud jste se právě nepřihlašovali, změňte si prosím heslo a dejte vědět správci.";
        try { kk_mail($em, 'Kód pro nastavení ověření: ' . $ek, nl2br(htmlspecialchars($tx, ENT_QUOTES, 'UTF-8')), $tx); }
        catch (Exception $e) { error_log('KK mail: ' . $e->getMessage()); kk_chyba('Kód na e-mail se nepodařilo odeslat. Zkuste to prosím za chvíli.', 502); }
        $o['email'] = preg_replace('/^(.).*(@.*)$/u', '$1…$2', $em);
      }
      kk_out($o);
    }
    if ($emKod && (empty($_SESSION['mfa_ek']) || !password_verify(preg_replace('/\D/', '', (string) ($V['ekod'] ?? '')), $_SESSION['mfa_ek'])))
      kk_chyba('Kód z e-mailu nesouhlasí. Opište prosím 6místný kód, který vám přišel e-mailem.');
    $t = (string) ($_SESSION['mfa_nove'] ?? '');
    $k = $t === '' ? null : kk_totp_over($t, (string) $V['kod']);
    if ($k === null) kk_chyba('Kód nesouhlasí. Zkontrolujte, že jste naskenovali správný QR kód, a opište aktuální kód z aplikace.');
    [$kody, $otisky] = kk_mfa_zalozni();
    $u['data']['mfa'] = ['t' => kk_mfa_zasifruj($t), 'z' => $otisky, 'od' => kk_ms(), 'krok' => $k];
    kk_prihlas($u);
    kk_out(['ok' => true, 'kody' => $kody]);

  /* ---------- nové záložní kódy vlastního účtu ---------- */
  case 'me_mfa_kody':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_musi(); $V = kk_vstup();
    kk_limit('over:' . $ja['id'], 10, 900);
    if (!kk_mfa_zap($ja)) kk_chyba('Dvoufázové ověření nemáte zapnuté.');
    if (!password_verify((string) ($V['heslo'] ?? ''), $ja['heslo'])) kk_chyba('Heslo nesouhlasí.', 403);
    [$kody, $otisky] = kk_mfa_zalozni();
    $ja['data']['mfa']['z'] = $otisky;
    kk_uloz_uzivatele($ja);
    kk_out(['kody' => $kody, 'uzivatele' => kk_uzivatele_pro($ja)]);

  case 'me_uprav':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_musi(); $V = kk_vstup();
    if (isset($V['jmeno'])) { if (trim($V['jmeno']) === '') kk_chyba('Jméno nesmí být prázdné.'); $ja['jmeno'] = mb_substr(trim($V['jmeno']), 0, 120); }
    if (isset($V['email'])) $ja['email'] = mb_substr(trim($V['email']), 0, 190);
    if (isset($V['email']) && ($ja['role'] ?? '') === 'admin' && !filter_var($ja['email'], FILTER_VALIDATE_EMAIL)) kk_chyba('Správce musí mít vyplněný platný e-mail (posílá se na něj kód při nastavení ověření a upozornění).');
    kk_uloz_uzivatele($ja);
    kk_out(['uzivatele' => kk_uzivatele_pro($ja)]);

  /* ---------- správa uživatelů (jen správce) ---------- */
  case 'uziv_pridej':
  case 'uziv_uprav':
  case 'uziv_heslo':
  case 'uziv_smaz':
  case 'uziv_mfa_zrus':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_spravce(); $V = kk_vstup();
    $sekce = ['prehled','upravit','galerie','seo','pela_upravit','pela_galerie','pela_seo','ubytovani','pujcovna','doprava','rez_nastaveni','rezervace','cenik','nastaveni','zaznam','kalkulace','dochazka','platby'];
    $prava = function ($p) use ($sekce) { $o = []; foreach ($sekce as $k) if ($k !== 'prehled') $o[$k] = !empty($p[$k]) ? 1 : 0; return $o; };
    if ($A === 'uziv_pridej') {
      $login = trim((string) ($V['login'] ?? ''));
      if (trim((string) ($V['jmeno'] ?? '')) === '') kk_chyba('Vyplňte jméno.');
      if (!preg_match('/^[a-z0-9._@-]{3,60}$/i', $login)) kk_chyba('Přihlašovací jméno: aspoň 3 znaky, bez mezer a diakritiky.');
      $s = $db->prepare("SELECT COUNT(*) FROM kk_users WHERE LOWER(login) = ?"); $s->execute([mb_strtolower($login)]);
      if ((int) $s->fetchColumn()) kk_chyba('Toto přihlašovací jméno už existuje.');
      if (mb_strlen((string) ($V['heslo'] ?? '')) < 8) kk_chyba('Heslo musí mít aspoň 8 znaků.');
      if (($V['role'] ?? '') === 'admin' && !filter_var(trim((string) ($V['email'] ?? '')), FILTER_VALIDATE_EMAIL)) kk_chyba('Správce musí mít vyplněný platný e-mail (posílá se na něj kód při nastavení ověření a upozornění).');
      $d = ['aktivni' => true, 'vzhled' => ($V['vzhled'] ?? '') === 'aplikace' ? 'aplikace' : 'plna', 'platby' => ($V['platby'] ?? true) !== false,
            'souhrny' => ($V['souhrny'] ?? true) !== false, 'cena' => !empty($V['cena']), 'zrusPlatbu' => !empty($V['zrusPlatbu']), 'vytvoren' => kk_ms()];
      if (!empty($V['mfa'])) $d['mfaPovinne'] = true;
      if (isset($V['prava']) && is_array($V['prava'])) $d['prava'] = $prava($V['prava']);
      $id = kk_id('u');
      $db->prepare("INSERT INTO kk_users (id, login, email, jmeno, role, heslo, data, rev, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())")
         ->execute([$id, $login, mb_substr(trim((string) ($V['email'] ?? '')), 0, 190), mb_substr(trim($V['jmeno']), 0, 120),
                    ($V['role'] ?? '') === 'admin' ? 'admin' : 'obsluha', password_hash((string) $V['heslo'], PASSWORD_DEFAULT), json_encode($d), kk_rev()]);
      kk_out(['id' => $id, 'uzivatele' => kk_uzivatele_ven()]);
    }
    $u = kk_uzivatel((string) ($V['id'] ?? ''));
    if (!$u) kk_chyba('Uživatel neexistuje.', 404);
    if ($A === 'uziv_heslo') {
      if (mb_strlen((string) ($V['heslo'] ?? '')) < 8) kk_chyba('Heslo musí mít aspoň 8 znaků.');
      $u['heslo'] = password_hash((string) $V['heslo'], PASSWORD_DEFAULT); unset($u['data']['vychozi']);
      kk_uloz_uzivatele($u);
      kk_out(['uzivatele' => kk_uzivatele_ven()]);
    }
    /* nový telefon: zapnuté zůstane, při dalším přihlášení si ho uživatel nastaví znovu */
    if ($A === 'uziv_mfa_zrus') {
      unset($u['data']['mfa']); $u['data']['mfaPovinne'] = true;
      kk_uloz_uzivatele($u);
      kk_out(['uzivatele' => kk_uzivatele_ven()]);
    }
    if ($A === 'uziv_smaz') {
      if ($u['id'] === $ja['id']) kk_chyba('Sami sebe smazat nemůžete.');
      $db->beginTransaction();
      $db->prepare("DELETE FROM kk_users WHERE id = ?")->execute([$u['id']]);
      if (kk_aktivnich_spravcu() < 1) { $db->rollBack(); kk_chyba('Musí zůstat aspoň jeden aktivní správce.'); }
      $db->commit(); kk_rev();
      kk_out(['uzivatele' => kk_uzivatele_ven()]);
    }
    /* uziv_uprav */
    $z = is_array($V['zmena'] ?? null) ? $V['zmena'] : [];
    if (isset($z['jmeno'])) { if (trim($z['jmeno']) === '') kk_chyba('Jméno nesmí být prázdné.'); $u['jmeno'] = mb_substr(trim($z['jmeno']), 0, 120); }
    if (isset($z['email'])) $u['email'] = mb_substr(trim($z['email']), 0, 190);
    if (isset($z['role']) && in_array($z['role'], ['admin', 'obsluha'], true)) $u['role'] = $z['role'];
    if (isset($z['aktivni'])) $u['data']['aktivni'] = (bool) $z['aktivni'];
    if (isset($z['vzhled'])) $u['data']['vzhled'] = $z['vzhled'] === 'aplikace' ? 'aplikace' : 'plna';
    if (isset($z['platby'])) $u['data']['platby'] = (bool) $z['platby'];
    if (isset($z['souhrny'])) $u['data']['souhrny'] = (bool) $z['souhrny'];
    if (isset($z['cena'])) $u['data']['cena'] = (bool) $z['cena'];
    if (isset($z['zrusPlatbu'])) $u['data']['zrusPlatbu'] = (bool) $z['zrusPlatbu'];
    /* dvoufázové ověření zapíná a vypíná jen správce; vypnutím se smaže i nastavený telefon a záložní kódy */
    $mfaVyp = false;
    if (isset($z['mfa'])) {
      if ($z['mfa']) { $u['data']['mfaPovinne'] = true; unset($u['data']['mfaVypnuto']); }
      else { $mfaVyp = kk_mfa_povinne($u); unset($u['data']['mfaPovinne'], $u['data']['mfa']); $u['data']['mfaVypnuto'] = true; }
    }
    if (isset($z['prava']) && is_array($z['prava'])) $u['data']['prava'] = $prava($z['prava']);
    /* e-mail je u správců povinný – kontroluje se, když se mění e-mail nebo role (staré účty bez e-mailu jdou upravit jinak dál) */
    if ((isset($z['email']) || isset($z['role'])) && ($u['role'] ?? '') === 'admin' && !filter_var((string) $u['email'], FILTER_VALIDATE_EMAIL)) kk_chyba('Správce musí mít vyplněný platný e-mail (posílá se na něj kód při nastavení ověření a upozornění).');
    if ($u['id'] === $ja['id'] && ($u['role'] !== 'admin' || ($u['data']['aktivni'] ?? true) === false)) kk_chyba('Sami sobě nemůžete vzít roli správce ani vypnout účet.');
    $db->beginTransaction();
    kk_uloz_uzivatele($u);
    if (kk_aktivnich_spravcu() < 1) { $db->rollBack(); kk_chyba('Musí zůstat aspoň jeden aktivní správce.'); }
    $db->commit();
    /* vypnuté ověření u účtu dá vědět všem správcům (kdyby ho vypnul někdo cizí s ukradeným heslem) */
    if ($mfaVyp) kk_upozorni_spravce('Vypnuto dvoufázové ověření: ' . $u['jmeno'], $ja['jmeno'] . ' vypnul(a) dvoufázové ověření u účtu ' . $u['jmeno'] . ' (' . $u['login'] . '). Pokud o tom nevíte, zapněte ho znovu v Uživatelé → Upravit a změňte heslo.');
    kk_out(['uzivatele' => kk_uzivatele_ven()]);

  /* ---------- obsah a nastavení (klíč → JSON) ---------- */
  case 'kv':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_musi(); $V = kk_vstup();
    $k = (string) ($V['klic'] ?? '');
    if (!kk_klic_ok($k)) kk_chyba('Neznámý klíč.');
    if ($k === 'prava' && $ja['role'] !== 'admin') kk_chyba('Práva mění jen správce.', 403);
    $h = $V['hodnota'] ?? null;
    if ($h !== null) { if (!is_string($h) || json_decode($h) === null && $h !== 'null') kk_chyba('Neplatná data.'); }
    if (!kk_smi_nekde($ja, kk_klic_sekce($k))) {
      /* nastavení rezervací: obsluha smí jen běžné provozní položky (poškozené vybavení, pořadí) */
      $povoleno = false;
      if ($k === 'rez.nast' && $h !== null && kk_smi_nekde($ja, KK_PROVOZ)) {
        $stare = kk_kv('rez.nast', []); $nove = json_decode($h, true);
        if (is_array($nove)) { $povoleno = true;
          foreach (array_unique(array_merge(array_keys((array) $stare), array_keys($nove))) as $x)
            if (!in_array($x, KK_NAST_OBSLUHA, true) && json_encode($stare[$x] ?? null) !== json_encode($nove[$x] ?? null)) { $povoleno = false; break; } }
      }
      if (!$povoleno) kk_chyba('Tuto část smí měnit jen ten, kdo na ni má oprávnění (Uživatelé → Upravit).', 403);
    }
    /* audit S6: číslo účtu pro zálohy a e-mail kempu (kam chodí údaje hostů) mění jen správce; každá změna se ohlásí správcům e-mailem */
    $citlive = [];
    if ($k === 'rez.nast') {
      $st = kk_kv('rez.nast', []) ?: []; $nv = $h !== null ? (json_decode($h, true) ?: []) : [];
      $uc = function ($n) { $z = is_array($n['zaloha'] ?? null) ? $n['zaloha'] : []; return (string) ($z['ucet'] ?? ''); };
      $ucS = $uc($st); $ucN = $uc($nv);
      if (trim($ucS) !== trim($ucN)) $citlive[] = 'číslo účtu pro zálohy: „' . $ucS . '“ → „' . $ucN . '“';
      if (trim((string) ($st['emailKemp'] ?? '')) !== trim((string) ($nv['emailKemp'] ?? ''))) $citlive[] = 'e-mail kempu: „' . ($st['emailKemp'] ?? '') . '“ → „' . ($nv['emailKemp'] ?? '') . '“';
      if ($citlive && $ja['role'] !== 'admin') kk_chyba('Číslo účtu pro zálohy a e-mail kempu smí měnit jen správce.', 403);
    }
    kk_kv_uloz($k, kk_kv_cisti($k, $h), $ja['jmeno']);
    if ($citlive) kk_upozorni_spravce('Změna platebních údajů', 'V Nastavení rezervací se změnilo: ' . implode('; ', $citlive) . '. Změnil(a): ' . $ja['jmeno'] . ' (' . date('j. n. Y H:i') . '). Pokud o změně nevíte, hned ji vraťte a změňte hesla.');
    kk_out(['rev' => kk_rev_ted()]);

  /* ---------- rezervace z administrace: změněné a smazané ---------- */
  case 'rez':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_musi(); $V = kk_vstup();
    kk_musi_pravo($ja, KK_PROVOZ, 'Rezervace smí měnit jen účty s oprávněním k Rezervacím, Ubytování, Půjčovně nebo Dopravě.');
    if (!empty($V['smaz']) && $ja['role'] !== 'admin') kk_chyba('Rezervace smí mazat jen správce.', 403);
    $stop = function ($zprava, $kod, $navic = []) use ($db) { if ($db->inTransaction()) $db->rollBack(); kk_out(['chyba' => $zprava] + $navic, $kod); };
    $zaklad = is_array($V['zaklad'] ?? null) ? $V['zaklad'] : [];   /* verze, ze které prohlížeč vycházel (id → rezervace) */
    $smiCenu = kk_smi_cenu($ja);
    $db->beginTransaction();
    $rev = kk_rev();
    $st = $db->prepare("SELECT data FROM kk_rezervace WHERE id = ? AND smazano = 0");
    $hlidat = []; $oznaceno = [];
    foreach ((array) ($V['upsert'] ?? []) as $r) {
      if (!is_array($r) || empty($r['id'])) continue;
      $id = (string) $r['id'];
      $st->execute([$id]); $byl = $st->fetchColumn();
      $byl = $byl ? kk_rez_cis(json_decode($byl, true) ?: []) : null;
      /* mezitím ji změnil někdo jiný (jiný počítač, telefon obsluhy) – neuložit, ať se jeho změna nepřepíše */
      if ($byl && array_key_exists($id, $zaklad) && kk_rez_otisk($zaklad[$id]) !== kk_rez_otisk($byl))
        $stop('Rezervaci ' . ($byl['cislo'] ?? '') . ' ' . ($byl['jmeno'] ?? '') . ' mezitím změnil někdo jiný. Vaše změna se neuložila – obnovte stránku a zkuste to znovu.', 409, ['konflikt' => $id]);
      /* ruční cena jen s oprávněním; přepočet podle ceníku a zrušení části rezervace smí každý */
      if (!$smiCenu && ($r['stav'] ?? '') !== 'blk') {
        $cn = kk_n($r['cena'] ?? 0);
        /* blokace (blk) cenu nemá – kdo z ní dělá rezervaci, musí mít cenu podle ceníku (audit S2) */
        $zmena = $byl ? (abs($cn - kk_n($byl['cena'] ?? 0)) >= 1 || ($byl['stav'] ?? '') === 'blk') : true;
        $cast = $byl && count((array) ($r['zrusCast'] ?? [])) !== count((array) ($byl['zrusCast'] ?? []));
        if ($zmena && !$cast && abs($cn - kk_cena_rez($r)) >= 1) $stop('Cenu rezervace smí ručně měnit jen správce nebo účet s právem „Smí měnit cenu rezervace“.', 403);
      }
      if ($byl) {
        /* záznam odeslaných e-mailů a historii drží server – ze starší kopie v prohlížeči se nesmažou */
        if (!empty($byl['maily'])) $r['maily'] = array_merge((array) $byl['maily'], (array) ($r['maily'] ?? []));
        if (!empty($byl['_mt'])) $r['_mt'] = $byl['_mt'];
        if (!empty($byl['hist'])) { $zn = []; foreach ((array) ($r['hist'] ?? []) as $h) $zn[($h['t'] ?? '') . '|' . ($h['co'] ?? '')] = 1;
          foreach ($byl['hist'] as $h) if (!isset($zn[($h['t'] ?? '') . '|' . ($h['co'] ?? '')])) $r['hist'][] = $h;
          if (!empty($r['hist'])) usort($r['hist'], function ($a, $b) { return ($a['t'] ?? 0) <=> ($b['t'] ?? 0); }); }
      }
      /* obsazenost hlídá server: jen když se mění místa nebo termín (staré souběhy nebrání v jiných úpravách) */
      $mi = array_values(array_filter(array_map('strval', (array) ($r['mista'] ?? []))));
      if ($mi && ($r['stav'] ?? '') !== 'zru' && (!$byl || ($byl['stav'] ?? '') === 'zru' || ($byl['od'] ?? '') !== ($r['od'] ?? '') || ($byl['do'] ?? '') !== ($r['do'] ?? '')
          || array_diff($mi, (array) ($byl['mista'] ?? [])))) $hlidat[] = $r;
      kk_rez_uloz($r, $rev);
      /* platba označená ručně (Záloha zaplacena / Zaplaceno celé – obsluha, administrace) = peníze přijaté na místě → zapíše se jako platba */
      $s0 = $byl ? (string) (($byl['platba'] ?? [])['stav'] ?? '') : ''; $s1 = (string) (($r['platba'] ?? [])['stav'] ?? '');
      $k0 = $byl ? (string) (($byl['platba'] ?? [])['kdy'] ?? '') : ''; $k1 = (string) (($r['platba'] ?? [])['kdy'] ?? '');
      if (in_array($s1, ['zal', 'vse'], true) && ($s1 !== $s0 || $k1 !== $k0) && ($r['stav'] ?? '') !== 'zru') $oznaceno[] = $r;
    }
    foreach ($hlidat as $r) {
      $k = kk_kolize((array) $r['mista'], kk_datum($r['od'] ?? null), kk_datum($r['do'] ?? null), (string) $r['id']);
      if ($k) $stop('V termínu ' . kk_m_datum($r['od'] ?? '') . ' – ' . kk_m_datum($r['do'] ?? '') . ' je už obsazeno: ' . implode(', ', array_map('kk_misto_nazev', $k)) . '. Změna se neuložila.', 409, ['obsazeno' => $k]);
    }
    $s = $db->prepare("UPDATE kk_rezervace SET smazano = 1, rev = ?, updated_at = NOW() WHERE id = ?");
    foreach ((array) ($V['smaz'] ?? []) as $id) $s->execute([$rev, (string) $id]);
    $db->commit();
    if ($oznaceno) { try { require_once __DIR__ . '/platby.php'; foreach ($oznaceno as $r) kk_platby_z_oznaceni($r, $ja['jmeno']); } catch (Throwable $e) { error_log('KK platby z označení: ' . $e->getMessage()); } }
    kk_out(['rev' => kk_rev_ted()]);

  /* ---------- nová rezervace (web i administrace) – číslo přidělí server, obsazenost se ověří znovu ---------- */
  case 'rez_nova':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_ja(); $V = kk_vstup(); $r = $V['r'] ?? null;
    if (!is_array($r)) kk_chyba('Chybí rezervace.');
    if (!$ja) {
      /* 20 rezervací za hodinu z jedné adresy – počítají se jen úspěšné; pokusy (i chybné) mají volnější strop proti zneužití */
      kk_limit('rezpokus:' . kk_ip(), 120, 3600);
      kk_limit_plno('rez:' . kk_ip(), 20);
      $povol = ['od','do','mista','dalsi','osoby','doplnky','lode','doprava','vyzved','platba','jmeno','telefon','email','zprava','prijezd','cena','jazyk','stav','spoj','casti','web'];
      $r = array_intersect_key($r, array_flip($povol));
      $r['stav'] = in_array($r['stav'] ?? '', ['pop', 'pot'], true) ? $r['stav'] : 'pop';
      $r['zdroj'] = 'web';
      if (($r['web'] ?? '') !== 'pela') unset($r['web']);
      if (isset($r['lode']) && is_array($r['lode'])) $r['lode'] = array_intersect_key($r['lode'], array_flip(['den','dni','kusy','odkud','kam','od']));
      if (isset($r['platba']) && is_array($r['platba'])) { $r['platba'] = array_intersect_key($r['platba'], array_flip(['zaloha','splatnost'])); $r['platba']['stav'] = 'ceka'; }
      foreach (['jmeno' => 160, 'telefon' => 40, 'email' => 190, 'zprava' => 2000, 'prijezd' => 40] as $p => $max) if (isset($r[$p])) $r[$p] = mb_substr(trim((string) $r[$p]), 0, $max);
      if (($r['jmeno'] ?? '') === '' || ($r['telefon'] ?? '') === '') kk_chyba('Vyplňte jméno a telefon.');
    }
    $r['mista'] = array_values(array_unique(array_map('strval', is_array($r['mista'] ?? null) ? $r['mista'] : [])));
    foreach ($r['mista'] as $m) if (!kk_misto_ok($m)) kk_chyba('Neznámé místo: ' . $m);
    $od = kk_datum($r['od'] ?? null); $do = kk_datum($r['do'] ?? null);
    if (!$od || !$do || $do < $od) kk_chyba('Neplatný termín.');
    if (!$ja && $od < date('Y-m-d')) kk_chyba('Termín už začal.');
    if (!$ja) {
      /* web: jen rozumné hodnoty – záporné nebo nulové počty by stlačily cenu, prázdná rezervace nic neblokuje */
      $nn = function ($v) { return max(0, min(999, (int) kk_n($v))); };
      $r['osoby'] = array_map($nn, array_filter((array) ($r['osoby'] ?? []), function ($v, $k) { return is_scalar($v) && preg_match('/^[A-Za-z0-9_-]{1,30}$/', (string) $k); }, ARRAY_FILTER_USE_BOTH));
      foreach (['dalsi', 'doplnky'] as $p) if (isset($r[$p])) $r[$p] = array_map($nn, array_filter((array) $r[$p], 'is_scalar'));
      if (isset($r['lode']['kusy'])) $r['lode']['kusy'] = array_map($nn, array_filter((array) $r['lode']['kusy'], 'is_scalar'));
      if (array_sum($r['osoby']) < 1) kk_chyba('Zadejte počet osob.');
      $nic = !$r['mista'] && !array_sum((array) ($r['dalsi'] ?? [])) && !(isset($r['lode']) && kk_lode_pocet($r['lode'])) && empty($r['doprava']) && empty($r['vyzved']);
      if ($nic) kk_chyba('Vyberte ubytování nebo lodě.');
      if ((strtotime($do) - strtotime($od)) / 86400 > 60) kk_chyba('Na víc než 60 nocí nás prosím kontaktujte telefonem nebo e-mailem.');
      if ($od > date('Y-m-d', strtotime('+2 years'))) kk_chyba('Tak daleko dopředu zatím nerezervujeme.');
      if (($r['email'] ?? '') !== '' && !filter_var($r['email'], FILTER_VALIDATE_EMAIL)) kk_chyba('Zkontrolujte prosím e-mail.');
    }
    $nast = kk_kv('rez.nast', []);
    if (!$ja && $r['mista'] && array_intersect($r['mista'], (array) ($nast['vyp'] ?? []))) kk_chyba('obsazeno', 409);
    if (!$ja) {
      /* minimální počet kusů a období rezervace podle nastavení – pod limitem / mimo období se nerezervuje, stačí přijet */
      $poc = [];
      foreach ($r['mista'] as $m) { $t = explode('-', $m)[0]; $poc[$t] = ($poc[$t] ?? 0) + 1; }
      foreach ((array) ($r['dalsi'] ?? []) as $t => $n) if ((int) $n > 0) $poc[(string) $t] = ($poc[(string) $t] ?? 0) + (int) $n;
      $cpol = []; foreach ((array) (kk_cenik()['polozky'] ?? []) as $p) if (isset($p['k'])) $cpol[$p['k']] = $p;
      $noci = []; for ($d = $od; $d < $do; $d = date('Y-m-d', strtotime($d . ' +1 day'))) $noci[] = substr($d, 5); if (!$noci) $noci = [substr($od, 5)];
      $luzka = 0; $vlastni = false; $ubyt = false;
      foreach ($poc as $t => $n) {
        $p = $cpol[$t] ?? [];
        if (($p['kat'] ?? '') === 'ubytovani') $ubyt = true;
        if (($p['kat'] ?? '') !== 'ubytovani') continue;
        if (isset($p['rez']) && (int) $p['rez'] === 0) kk_chyba(($p['n'] ?? $t) . ': bez rezervace – stačí přijet.');
        $min = (int) ($p['minKs'] ?? 0);
        if ($min > 1 && $n < $min) kk_chyba(($p['n'] ?? $t) . ': rezervace až od ' . $min . ' ks, při menším počtu stačí přijet.');
        $o = $nast['rezObd'][$t] ?? null;
        if (!empty($p['luzka'])) $luzka += (int) $p['luzka'] * $n; else $vlastni = true;
        if (is_array($o) && preg_match('/^\d\d-\d\d$/', $o['od'] ?? '') && preg_match('/^\d\d-\d\d$/', $o['do'] ?? '')) {
          $v = false; foreach ($noci as $md) if ($o['od'] <= $o['do'] ? ($md >= $o['od'] && $md <= $o['do']) : ($md >= $o['od'] || $md <= $o['do'])) { $v = true; break; }
          if (!$v) kk_chyba(($p['n'] ?? $t) . ': v tomto termínu není potřeba rezervace – stačí přijet.');
        }
      }
      /* otevírací doba kempu (Ceník → sezóna) – mimo ni ubytování nejde rezervovat */
      $dm = function ($x) { return ((int) substr($x, 3)) . '. ' . ((int) substr($x, 0, 2)) . '.'; };
      $sz = (array) (kk_cenik()['sezona'] ?? []);
      if ($ubyt && empty($sz['celorocne']) && preg_match('/^\d\d-\d\d$/', $sz['otevrenoOd'] ?? '') && preg_match('/^\d\d-\d\d$/', $sz['otevrenoDo'] ?? ''))
        foreach ($noci as $md) if ($md < $sz['otevrenoOd'] || $md >= $sz['otevrenoDo']) kk_chyba('Kemp je otevřený od ' . $dm($sz['otevrenoOd']) . ' do ' . $dm($sz['otevrenoDo']) . ' – vybraný termín je mimo sezónu.');
      /* kapacita lůžek: bez vlastního stanu / karavanu se všichni musí vejít do chatek, teepee a podsadových stanů */
      $osob = array_sum($r['osoby']);
      if ($ubyt && !$vlastni && $luzka > 0 && $osob > $luzka) kk_chyba('Pro ' . $osob . ' osob je ve vybraném ubytování jen ' . $luzka . ' lůžek – přidejte další chatku nebo stan.');
    }
    if (!$ja) {
      /* cenu, zálohu a stav počítá server podle ceníku a nastavení – z webu se jen převezme, co host vybral */
      if (isset($r['casti'])) { $cc = []; foreach ((array) $r['casti'] as $u) if (is_array($u) && count($u) === 2 && kk_datum($u[0]) && kk_datum($u[1]) && $u[0] < $u[1]) $cc[] = [$u[0], $u[1]];
        if ($cc && in_array([$od, $do], $cc, true)) $r['casti'] = $cc; else unset($r['casti']); }
      $druha = false;
      if (!empty($r['spoj'])) {
        /* druhá část noclehu kolem plavby: cena je u první části, ta musí být právě vytvořená a tuto část obsahovat */
        $s1 = $db->prepare("SELECT data FROM kk_rezervace WHERE id = ? AND smazano = 0"); $s1->execute([(string) $r['spoj']]);
        $p1 = kk_rez_cis(json_decode((string) $s1->fetchColumn(), true));
        $druha = is_array($p1) && ($p1['zdroj'] ?? '') === 'web' && (kk_ms() - (int) ($p1['vytvoreno'] ?? 0)) < 900000 && in_array([$od, $do], (array) ($p1['casti'] ?? []), true);
        /* audit V2: druhá část musí mít stejná místa, osoby, stany a doplňky jako první (cena je spočítaná jen za ně), bez lodí a dopravy */
        if ($druha) {
          $norm = function ($a) { $a = array_filter(array_map(function ($v) { return (int) kk_n($v); }, (array) $a)); ksort($a); return $a; };
          $m1 = array_map('strval', (array) ($p1['mista'] ?? [])); $m2 = $r['mista']; sort($m1); sort($m2);
          $druha = $m1 === $m2 && $norm($p1['osoby'] ?? []) === $norm($r['osoby'] ?? []) && $norm($p1['dalsi'] ?? []) === $norm($r['dalsi'] ?? [])
            && $norm($p1['doplnky'] ?? []) === $norm($r['doplnky'] ?? []) && empty($r['lode']) && empty($r['doprava']) && empty($r['vyzved']);
        }
        /* každá část jen jednou */
        if ($druha) { $s2 = $db->prepare("SELECT COUNT(*) FROM kk_rezervace WHERE smazano = 0 AND od = ? AND JSON_UNQUOTE(JSON_EXTRACT(data, '$.spoj')) = ?"); $s2->execute([$od, (string) $r['spoj']]); if ((int) $s2->fetchColumn() > 0) $druha = false; }
        if (!$druha) unset($r['spoj']);
      }
      $web = (int) round(kk_n($r['cena'] ?? 0));
      $cena = $druha ? 0 : kk_cena_rez($r);
      $r['cena'] = $cena;
      if (abs($web - $cena) >= 1) {
        $r['cenaWeb'] = $web;
        $r['hist'] = [['t' => kk_ms(), 'kdo' => 'Systém', 'co' => 'Cena z webu ' . $web . ' Kč nesouhlasila s ceníkem – uložena cena podle ceníku ' . $cena . ' Kč.']];
      }
      $lo = !empty($r['lode']['den']) ? $r['lode']['den'] : '';
      $pb = $druha ? null : kk_nova_platba($cena, $lo && $lo < $od ? $lo : $od);
      if ($pb) { $r['platba'] = $pb; $r['stav'] = 'pop'; } else { unset($r['platba']); $r['stav'] = kk_stav_web($r); }
    }
    if ($ja && !kk_smi_cenu($ja) && ($r['stav'] ?? '') !== 'blk' && abs(kk_n($r['cena'] ?? 0) - kk_cena_rez($r)) >= 1)
      kk_chyba('Cenu rezervace smí ručně měnit jen správce nebo účet s právem „Smí měnit cenu rezervace“.', 403);
    $zamek = (int) $db->query("SELECT GET_LOCK('kk_rez', 15)")->fetchColumn();
    if (!$zamek) kk_chyba('Server je zaneprázdněný, zkuste to prosím znovu.', 503);
    try {
      $k = kk_kolize($r['mista'], $od, $do);
      if ($k) kk_chyba('obsazeno', 409);
      if (!$ja && !empty($r['lode']) && kk_lode_chybi($r['lode'])) kk_chyba('vybavení', 409);
      /* import ze starého systému (jen přihlášený správce): zachová původní číslo VO/2026/…, pokud ho už jiná rezervace nemá */
      $pc = ($ja && ($ja['role'] ?? '') === 'admin' && !empty($r['puvodni']) && is_string($r['puvodni']) && preg_match('~^VO/\d{4}/\d{1,8}$~', $r['puvodni'])) ? $r['puvodni'] : '';
      if ($pc !== '') { $s0 = $db->prepare("SELECT COUNT(*) FROM kk_rezervace WHERE cislo = ? AND smazano = 0"); $s0->execute([$pc]); if ((int) $s0->fetchColumn() > 0) $pc = ''; }
      $rada = (string) ($nast['rada'] ?? '') !== '' ? (string) $nast['rada'] : date('y');
      $c = (int) kk_kv('rez.cislo', 0);
      /* číslo rezervace je zároveň variabilní symbol – jen číslice; kontrola i proti starému tvaru R26-0231 */
      $s = $db->prepare("SELECT COUNT(*) FROM kk_rezervace WHERE cislo = ? OR cislo = ?");
      if ($pc !== '') $cislo = $pc;
      else {
        do { $c++; $cislo = kk_cislo_nove($rada, $c); $s->execute([$cislo, 'R' . substr($cislo, 0, -4) . '-' . substr($cislo, -4)]); } while ((int) $s->fetchColumn() > 0);
        kk_kv_uloz('rez.cislo', (string) $c, $ja ? $ja['jmeno'] : 'Web');
      }
      $r['id'] = 'r' . base_convert((string) kk_ms(), 10, 36) . ($pc !== '' ? substr(md5($pc), 0, 6) : $c);
      $r['cislo'] = $cislo;
      $r['vytvoreno'] = kk_ms();
      if (empty($r['stok'])) $r['stok'] = bin2hex(random_bytes(8));
      $mt = bin2hex(random_bytes(12));
      $r['_mt'] = ['t' => $mt, 'do' => time() + 900, 'druhy' => $ja ? [] : ['poptavka', 'rezervace', 'zaloha', 'kemp']];
      kk_rez_uloz($r);
      unset($r['_mt']);
      if (!$ja) kk_limit_pricti('rez:' . kk_ip(), 3600);
      /* záznam akcí: nová rezervace z webu (ze správy ji zapisuje prohlížeč sám) */
      if (!$ja) $db->prepare("INSERT INTO kk_historie (kdy, data) VALUES (?, ?)")->execute([kk_ms(), json_encode(['kdy' => kk_ms(), 'co' => 'Rezervace', 'popis' => 'nová z webu ' . $cislo . ' ' . ($r['jmeno'] ?? '') . (($r['web'] ?? '') === 'pela' ? ' (PE-LA)' : ''), 'kdo' => 'Web'], JSON_UNESCAPED_UNICODE)]);
    } finally { $db->query("SELECT RELEASE_LOCK('kk_rez')"); }
    if (!$ja && empty($r['spoj'])) {
      /* potvrzení hostovi a upozornění kempu pošle server sám – až po odpovědi, host nečeká */
      require_once __DIR__ . '/maily.php';
      $prvni = kk_n($r['platba']['zaloha'] ?? 0) > 0 ? 'zaloha' : (($r['stav'] ?? '') === 'pot' ? 'rezervace' : 'poptavka');
      $rid = $r['id'];
      kk_out_a_pak(['r' => $r, 'mt' => $mt, 'rev' => kk_rev_ted(), 'maily' => 'server'], function () use ($rid, $prvni) { kk_posli_maily_rez($rid, [$prvni, 'kemp']); });
    }
    kk_out(['r' => $r, 'mt' => $mt, 'rev' => kk_rev_ted()]);

  /* ---------- kontrola ceny podle ceníku (administrace) ---------- */
  case 'cena':
    if (!$POST) kk_chyba('POST', 405);
    kk_musi(); $V = kk_vstup();
    $o = [];
    foreach ((array) ($V['rez'] ?? []) as $r) $o[] = is_array($r) ? kk_cena_rez($r) : null;
    kk_out(['ceny' => $o]);

  /* ---------- faktura pro hosta (faktura.html, odkaz z e-mailu): jen se správným klíčem, PDF složí jeho prohlížeč ---------- */
  case 'faktura_host':
    kk_limit('faktura:' . kk_ip(), 120, 3600);
    require_once __DIR__ . '/platby.php';
    $f = kk_faktura_host((string) ($_GET['f'] ?? ''), (string) ($_GET['k'] ?? ''));
    if (!$f) kk_chyba('Faktura nenalezena.', 404);
    kk_out(['ok' => true, 'faktura' => $f]);

  /* ---------- zrušení rezervace hostem (storno.html) ---------- */
  case 'storno':
    if (!$POST) kk_chyba('POST', 405);
    kk_limit('storno:' . kk_ip(), 30, 3600);
    $V = kk_vstup();
    $s = $db->prepare("SELECT data, stok FROM kk_rezervace WHERE id = ? AND smazano = 0");
    $s->execute([(string) ($V['r'] ?? '')]);
    $x = $s->fetch();
    if (!$x || !$x['stok'] || !hash_equals($x['stok'], (string) ($V['k'] ?? ''))) kk_chyba('nenalezeno', 404);
    $r = kk_rez_cis(json_decode($x['data'], true));
    $N = kk_kv('rez.nast', [])['storno'] ?? [];
    $zap = !isset($N['zap']) || $N['zap'] !== 0;
    $dni = isset($N['dni']) && $N['dni'] !== '' ? max(0, (int) $N['dni']) : 2;
    $st = 'ok';
    if (!$zap) $st = 'vypnuto';
    else if ($r['stav'] === 'zru') $st = 'zrusena';
    else if ($r['stav'] === 'uby' || $r['stav'] === 'odj') $st = 'odjel';
    else if ($r['stav'] !== 'pot' && $r['stav'] !== 'pop') $st = 'zrusena';
    else if (!empty($r['lode']['vydano'])) $st = 'vydano';
    else { $od = $r['od'] ?? ($r['lode']['od'] ?? ''); if ($od && $od < date('Y-m-d', strtotime("+$dni days"))) $st = 'pozde'; }
    if ($st !== 'ok') kk_chyba($st, 409);
    $t = kk_ms(); $duv = mb_substr(trim((string) ($V['duvod'] ?? '')), 0, 300);
    $r['stav'] = 'zru'; $r['stornoHost'] = $t; $r['stornoDuvod'] = $duv; $r['stok'] = '';
    $r['hist'] = array_merge((array) ($r['hist'] ?? []), [['t' => $t, 'kdo' => 'Host', 'co' => 'Zrušeno hostem přes odkaz v e-mailu' . ($duv !== '' ? ' – ' . mb_substr($duv, 0, 120) : '')]]);
    $mt = bin2hex(random_bytes(12));
    $r['_mt'] = ['t' => $mt, 'do' => time() + 900, 'druhy' => ['zruseno', 'stornoKemp']];
    kk_rez_uloz($r);
    $tel = $r['telefon'] ?? '';
    unset($r['hist'], $r['zprava'], $r['maily'], $r['_mt']);
    require_once __DIR__ . '/maily.php';
    $rid = $r['id'];
    kk_out_a_pak(['r' => $r, 'mt' => $mt, 'maily' => 'server'], function () use ($rid) { kk_posli_maily_rez($rid, ['zruseno', 'stornoKemp'], 'Host'); });

  /* ---------- záznam akcí ---------- */
  case 'hist':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_musi(); $V = kk_vstup();
    $s = $db->prepare("INSERT INTO kk_historie (kdy, data) VALUES (?, ?)");
    /* kdo a kdy určuje server – záznam nejde podepsat cizím jménem ani přesunout do minulosti (audit S3) */
    $ted = kk_ms();
    foreach (array_slice((array) ($V['polozky'] ?? []), 0, 100) as $p) if (is_array($p)) {
      $kdy = (int) ($p['kdy'] ?? $ted);
      $p = array_intersect_key($p, array_flip(['co', 'popis']));
      foreach ($p as $k => $v) $p[$k] = is_scalar($v) ? mb_substr((string) $v, 0, 2000) : null;
      $p['kdo'] = $ja['jmeno'];
      $p['kdy'] = min($ted, max($ted - 3600000, $kdy));
      $s->execute([$p['kdy'], json_encode($p, JSON_UNESCAPED_UNICODE)]);
    }
    if (mt_rand(1, 50) === 1) $db->exec("DELETE FROM kk_historie WHERE id < (SELECT id FROM (SELECT id FROM kk_historie ORDER BY id DESC LIMIT 1 OFFSET 5000) t)");
    kk_out(['ok' => true]);

  /* ---------- e-mail k rezervaci: text a vzhled připraví prohlížeč ze šablon, příjemce určí server ---------- */
  case 'mail':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_ja(); $V = kk_vstup();
    $druh = (string) ($V['druh'] ?? '');
    require_once __DIR__ . '/maily.php';
    $DRUHY = KK_MAIL_DRUHY;
    $AUTO = ['predPrijezdem','plavba','recenze','poptavka','rezervace','zaloha','kemp','stornoKemp','propadla','zaplaceno','pripominka','pripFaktura'];
    if (!in_array($druh, $DRUHY, true)) kk_chyba('Neznámý druh e-mailu.');
    if (!$ja) kk_limit('mail:' . kk_ip(), 30, 3600);
    /* e-mail hostovi z administrace jen s oprávněním k rezervacím (audit V1) a s rozumným stropem na účet */
    else { kk_musi_pravo($ja, KK_PROVOZ, 'E-maily hostům smí posílat jen účty s oprávněním k Rezervacím, Ubytování, Půjčovně nebo Dopravě.'); kk_limit('mail-u:' . $ja['id'], 120, 3600); }
    $zamek = (int) $db->query("SELECT GET_LOCK('kk_mail', 20)")->fetchColumn();
    $s = $db->prepare("SELECT data FROM kk_rezervace WHERE id = ? AND smazano = 0");
    $s->execute([(string) ($V['id'] ?? '')]);
    $r = $s->fetchColumn(); if (!$r) kk_chyba('Rezervace nenalezena.', 404);
    $r = kk_rez_cis(json_decode($r, true));
    if (!empty($r['ukazka'])) kk_out(['ok' => true, 'uz' => true]); /* zkušební data: e-maily se neposílají */
    if (!$ja) {
      $m = $r['_mt'] ?? [];
      if (empty($m['t']) || !hash_equals($m['t'], (string) ($V['mt'] ?? '')) || ($m['do'] ?? 0) < time() || !in_array($druh, (array) ($m['druhy'] ?? []), true)) kk_chyba('E-mail už nejde poslat.', 403);
      $r['_mt']['druhy'] = array_values(array_diff($m['druhy'], [$druh]));
    }
    /* každý druh se k jedné rezervaci pošle jen jednou (zrušení může přijít znovu po obnovení) */
    if (in_array($druh, $AUTO, true) && !empty(kk_maily($r)[$druh]) && empty($V['znovu'])) { if (!$ja) kk_rez_uloz($r); kk_out(['ok' => true, 'uz' => true]); }
    /* host (stránka po rezervaci / zrušení) a požadavky bez textu: e-mail složí server ze šablony – obsah od hosta se nikdy neposílá */
    if (!$ja || (string) ($V['html'] ?? '') === '') {
      try { $x = kk_posli_mail_rez($r, $druh, !empty($V['znovu'])); }
      catch (Exception $e) { error_log('KK mail: ' . $e->getMessage()); if (!$ja) kk_rez_uloz($r); kk_chyba('E-mail se nepodařilo odeslat: ' . $e->getMessage(), 502); }
      if (!empty($x['ulozit']) || !$ja) kk_rez_uloz($r);
      unset($x['ulozit']);
      kk_out($x);
    }
    $kemp = $druh === 'kemp' || $druh === 'stornoKemp';
    $komu = $kemp ? kk_email_kemp() : (string) ($r['email'] ?? '');
    if (!filter_var($komu, FILTER_VALIDATE_EMAIL)) kk_out(['ok' => false, 'bez' => true]);
    $html = (string) ($V['html'] ?? ''); $text = (string) ($V['text'] ?? ''); $pr = mb_substr((string) ($V['predmet'] ?? ''), 0, 250);
    if (strlen($html) > 300000 || strlen($text) > 100000) kk_chyba('E-mail je moc dlouhý.', 413);
    if (!$ja && ($r['cislo'] ?? '') !== '' && strpos($pr . $text, (string) $r['cislo']) === false) kk_chyba('E-mail neodpovídá rezervaci.', 400);
    $obr = [];
    if (!empty($V['qr']) && is_string($V['qr']) && strlen($V['qr']) < 200000) {
      $b = base64_decode($V['qr'], true);
      if ($b !== false && (strncmp($b, 'GIF8', 4) === 0 || strncmp($b, "\x89PNG", 4) === 0)) $obr['qrplatba'] = ['data' => $b, 'typ' => $b[0] === 'G' ? 'image/gif' : 'image/png', 'ext' => $b[0] === 'G' ? 'gif' : 'png'];
    }
    /* rezervace z webu PE-LA: odpovědi na půjčovnu, upozornění i do schránky PE-LA */
    $pela = ($r['web'] ?? '') === 'pela';
    $pelaMail = kk_env('PELA_EMAIL', 'pelalode@seznam.cz');
    $jm = $pela ? 'PE-LA půjčovna lodí' : '';
    try {
      kk_mail($komu, $pr, $html, $text, $kemp ? (string) ($r['email'] ?? '') : ($pela ? $pelaMail : kk_email_kemp()), $obr, $jm);
      if ($kemp && $pela && filter_var($pelaMail, FILTER_VALIDATE_EMAIL) && strcasecmp($pelaMail, $komu) !== 0) kk_mail($pelaMail, $pr, $html, $text, (string) ($r['email'] ?? ''), $obr, $jm);
    }
    catch (Exception $e) { error_log('KK mail: ' . $e->getMessage()); kk_chyba('E-mail se nepodařilo odeslat: ' . $e->getMessage(), 502); }
    $kdy = kk_ms();
    if (kk_maily_zapis($r, $druh, $kdy) || !$ja) kk_rez_uloz($r); /* host: uložit i spotřebovaný token */
    kk_out(['ok' => true, 'komu' => $kemp ? 'kemp' : $komu, 'kdy' => $kdy]);

  /* ---------- automatické úlohy ručně (jen správce) a náhled e-mailu ze serveru ---------- */
  case 'cron_ted':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_spravce(); kk_limit('cron:' . $ja['id'], 20, 3600);
    $GLOBALS['KK_CRON_VZDY'] = true;
    kk_out(kk_cron());
  case 'cron_stav':
    kk_spravce();
    kk_out(['posledni' => json_decode((string) kk_meta('cron_posledni'), true)]);
  case 'mail_nahled':
    if (!$POST) kk_chyba('POST', 405);
    kk_musi_pravo(kk_musi(), KK_PROVOZ); $V = kk_vstup();
    require_once __DIR__ . '/maily.php';
    $s = $db->prepare("SELECT data FROM kk_rezervace WHERE id = ? AND smazano = 0"); $s->execute([(string) ($V['id'] ?? '')]);
    $r = kk_rez_cis(json_decode((string) $s->fetchColumn(), true)); if (!$r) kk_chyba('Rezervace nenalezena.', 404);
    $druh = (string) ($V['druh'] ?? ''); if (!in_array($druh, KK_MAIL_DRUHY, true)) kk_chyba('Neznámý druh e-mailu.');
    if (isset($V['faktura']) && is_array($V['faktura'])) $r['_faktura'] = $V['faktura'];
    $j = isset($V['jazyk']) && in_array($V['jazyk'], ['cs', 'en', 'de'], true) ? $V['jazyk'] : kk_mail_jazyk($r, $druh); $sb = kk_sablona($druh, $j);
    kk_out(['predmet' => kk_dosad($sb['predmet'], $r, $j), 'text' => kk_dosad($sb['text'], $r, $j), 'html' => kk_email_html($druh, $j, $sb['predmet'], $sb['text'], $r, '')]);

  /* ---------- záloha databáze (jen správce) ---------- */
  case 'zalohy':
    kk_spravce();
    kk_out(['zalohy' => kk_zalohy_seznam(), 'posledni' => json_decode((string) kk_meta('zaloha_posledni'), true), 'chyba' => (string) kk_meta('zaloha_chyba'),
            'cron' => json_decode((string) json_encode(kk_kv('cron', [])), true)]);
  case 'zaloha_ted':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_spravce();
    kk_limit('zaloha:' . $ja['id'], 10, 3600);
    try { $z = kk_zaloha_db($ja['jmeno']); }
    catch (Throwable $e) { kk_meta('zaloha_chyba', date('Y-m-d H:i') . ' ' . $e->getMessage()); kk_chyba('Zálohu se nepodařilo vytvořit: ' . $e->getMessage(), 500); }
    kk_out(['ok' => true, 'zaloha' => $z, 'zalohy' => kk_zalohy_seznam()]);
  case 'zaloha_stahni':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_spravce(); $V = kk_vstup();
    kk_limit('over:' . $ja['id'], 10, 900);
    if (!password_verify((string) ($V['heslo'] ?? ''), $ja['heslo'])) kk_chyba('Heslo nesouhlasí.', 403);
    $f = (string) ($V['soubor'] ?? '');
    if (!preg_match('/^kk-\d{4}-\d{2}-\d{2}-\d{4}\.sql\.gz(\.enc)?$/', $f) || !is_file(kk_zalohy_dir() . "/$f")) kk_chyba('Záloha nenalezena.', 404);
    header('Content-Type: ' . (substr($f, -4) === '.enc' ? 'application/octet-stream' : 'application/gzip'));
    header('Content-Disposition: attachment; filename="kemp-krumlov-' . $f . '"');
    header('Content-Length: ' . filesize(kk_zalohy_dir() . "/$f"));
    header('Cache-Control: no-store');
    readfile(kk_zalohy_dir() . "/$f");
    exit;

  /* ---------- kontrola systému (Nastavení → Kontrola systému) – jen čte, výsledek se uloží ---------- */
  case 'kontrola':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_spravce(); kk_limit('kontrola:' . $ja['id'], 30, 3600);
    @set_time_limit(120);
    require_once __DIR__ . '/kontrola.php'; require_once __DIR__ . '/platby.php'; require_once __DIR__ . '/dochazka.php'; require_once __DIR__ . '/maily.php';
    $V = kk_vstup(); $v = kk_kontrola($ja, (array) ($V['prohlizec'] ?? []));
    kk_meta('kontrola_posledni', json_encode($v, JSON_UNESCAPED_UNICODE));
    kk_out(['ok' => true, 'vysledek' => $v]);
  case 'kontrola_posledni':
    kk_spravce();
    kk_out(['vysledek' => json_decode((string) kk_meta('kontrola_posledni'), true)]);

  /* ---------- zkušební e-mail (Nastavení, Kontrola systému) – na zadanou adresu, jinak na e-mail správce, jinak kempu ---------- */
  case 'mail_test':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_spravce(); kk_limit('mailtest:' . $ja['id'], 10, 3600);
    $komu = (string) (kk_vstup()['komu'] ?? '') ?: (filter_var((string) $ja['email'], FILTER_VALIDATE_EMAIL) ? (string) $ja['email'] : kk_email_kemp());
    try { kk_mail($komu, 'Zkušební e-mail – Kemp Krumlov', '<p>Odesílání e-mailů z webu funguje.</p>', 'Odesílání e-mailů z webu funguje.'); }
    catch (Exception $e) { kk_chyba('Nepodařilo se: ' . $e->getMessage(), 502); }
    kk_out(['ok' => true, 'komu' => $komu]);

  /* ---------- galerie ---------- */
  case 'fotky':
    $web = ($_GET['web'] ?? '') === 'pela' ? 'pela' : 'kemp';
    $ja = kk_ja();
    if ($web === 'kemp') kk_galerie_doplnit($db);
    $s = $db->prepare("SELECT data FROM kk_fotky WHERE web = ? ORDER BY poradi, id"); $s->execute([$web]);
    $o = [];
    foreach ($s->fetchAll() as $r) { $f = json_decode($r['data'], true); if ($ja || !isset($f['viditelna']) || $f['viditelna'] !== false) $o[] = $f; }
    kk_out($o);

  case 'fotka':
    if (!$POST) kk_chyba('POST', 405);
    kk_musi_pravo(kk_musi(), ['galerie', 'pela_galerie']);
    $web = ($_POST['web'] ?? '') === 'pela' ? 'pela' : 'kemp';
    $v = kk_obrazek('velka'); $m = kk_obrazek('mala');
    if (!$v) kk_chyba('Chybí fotka.');
    $id = kk_id('f'); $dir = kk_data_dir('fotky');
    move_uploaded_file($v['tmp'], "$dir/$id.{$v['ext']}");
    if ($m) move_uploaded_file($m['tmp'], "$dir/$id-n.{$m['ext']}");
    $f = ['id' => $id, 'popis' => mb_substr((string) ($_POST['popis'] ?? ''), 0, 500), 'kat' => substr((string) ($_POST['kat'] ?? ''), 0, 40),
          'poradi' => (int) ($_POST['poradi'] ?? 0), 'viditelna' => true, 'w' => $v['w'], 'h' => $v['h'], 'velikost' => $v['size'],
          'puvodni' => (int) ($_POST['puvodni'] ?? 0), 'pridano' => kk_ms(), 'zdroj' => 'nahrano',
          'src' => "data/fotky/$id" . ($m ? "-n.{$m['ext']}" : ".{$v['ext']}"), 'full' => "data/fotky/$id.{$v['ext']}"];
    $db->prepare("INSERT INTO kk_fotky (id, web, poradi, data, updated_at) VALUES (?, ?, ?, ?, NOW())")->execute([$id, $web, $f['poradi'], json_encode($f, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
    kk_out($f);

  case 'fotky_web':
    if (!$POST) kk_chyba('POST', 405);
    kk_musi_pravo(kk_musi(), ['galerie', 'pela_galerie']); $V = kk_vstup();
    $web = ($V['web'] ?? '') === 'pela' ? 'pela' : 'kemp';
    $s = $db->prepare("INSERT IGNORE INTO kk_fotky (id, web, poradi, data, updated_at) VALUES (?, ?, ?, ?, NOW())");
    foreach (array_values((array) ($V['polozky'] ?? [])) as $i => $p) {
      $fid = ($web === 'pela' ? 'pela-web-' : 'web-') . $i;
      $f = ['id' => $fid, 'popis' => (string) ($p['popis'] ?? ''), 'kat' => (string) ($p['kat'] ?? ''), 'poradi' => $i, 'viditelna' => true,
            'src' => (string) ($p['src'] ?? ''), 'full' => (string) ($p['full'] ?? ''), 'w' => (int) ($p['w'] ?? 1536), 'h' => (int) ($p['h'] ?? 1024),
            'velikost' => 0, 'pridano' => kk_ms(), 'zdroj' => 'web'];
      $s->execute([$fid, $web, $i, json_encode($f, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
    }
    kk_out(['ok' => true]);

  case 'fotka_uprav':
    if (!$POST) kk_chyba('POST', 405);
    kk_musi_pravo(kk_musi(), ['galerie', 'pela_galerie']); $V = kk_vstup();
    $s = $db->prepare("SELECT data FROM kk_fotky WHERE id = ?"); $s->execute([(string) ($V['id'] ?? '')]);
    $f = $s->fetchColumn(); if (!$f) kk_chyba('Fotka nenalezena.', 404);
    $f = json_decode($f, true);
    foreach (array_intersect_key((array) ($V['zmena'] ?? []), array_flip(['popis', 'kat', 'viditelna', 'popis_en', 'popis_de', 'popisy'])) as $k => $v) $f[$k] = $v;
    $db->prepare("UPDATE kk_fotky SET data = ?, updated_at = NOW() WHERE id = ?")->execute([json_encode($f, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $f['id']]);
    kk_out($f);

  case 'fotka_smaz':
    if (!$POST) kk_chyba('POST', 405);
    kk_musi_pravo(kk_musi(), ['galerie', 'pela_galerie']); $V = kk_vstup();
    $s = $db->prepare("SELECT data FROM kk_fotky WHERE id = ?"); $d = $db->prepare("DELETE FROM kk_fotky WHERE id = ?");
    foreach ((array) ($V['ids'] ?? []) as $id) {
      $s->execute([(string) $id]); $f = $s->fetchColumn(); if (!$f) continue;
      $f = json_decode($f, true);
      if (($f['zdroj'] ?? '') === 'nahrano') foreach ([$f['src'] ?? '', $f['full'] ?? ''] as $p) if (preg_match('#^data/fotky/[A-Za-z0-9-]+\.(webp|jpg|png)$#', $p)) @unlink(dirname(__DIR__) . "/" . $p);
      $d->execute([(string) $id]);
    }
    kk_out(['ok' => true]);

  case 'fotka_poradi':
    if (!$POST) kk_chyba('POST', 405);
    kk_musi_pravo(kk_musi(), ['galerie', 'pela_galerie']); $V = kk_vstup();
    $s = $db->prepare("SELECT data FROM kk_fotky WHERE id = ?"); $u = $db->prepare("UPDATE kk_fotky SET poradi = ?, data = ? WHERE id = ?");
    foreach (array_values((array) ($V['ids'] ?? [])) as $i => $id) {
      $s->execute([(string) $id]); $f = $s->fetchColumn(); if (!$f) continue;
      $f = json_decode($f, true); $f['poradi'] = $i;
      $u->execute([$i, json_encode($f, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), (string) $id]);
    }
    kk_out(['ok' => true]);

  /* ---------- nahrazená fotka v sekci webu ---------- */
  case 'obrazek':
    if (!$POST) kk_chyba('POST', 405);
    kk_musi_pravo(kk_musi(), ['upravit', 'pela_upravit']);
    $v = kk_obrazek('soubor'); if (!$v) kk_chyba('Chybí fotka.');
    $id = kk_id('o'); $dir = kk_data_dir('obrazky');
    move_uploaded_file($v['tmp'], "$dir/$id.{$v['ext']}");
    kk_out(['id' => $id, 'v' => kk_ms(), 'url' => "data/obrazky/$id.{$v['ext']}"]);

  /* ---------- zkušební data (Nastavení → Zkušební data) – jen správce ----------
     Rezervace (s ukazka = 1) vkládá prohlížeč přes a=rez, tady se k nim doplní platby a faktury a docházka
     (lidé dhdemo…, směny, rozpis, žádosti, volno, výměny). Smazat = pryč všechno zkušební, skutečná data zůstanou. */
  case 'zkusebni':
    if (!$POST) kk_chyba('POST', 405);
    $ja = kk_spravce(); $V = kk_vstup(); $akce = (string) ($V['akce'] ?? '');
    require_once __DIR__ . '/platby.php'; require_once __DIR__ . '/dochazka.php';
    $pocet = function () use ($db) { $n = 0; foreach ($db->query("SELECT data FROM kk_rezervace WHERE smazano = 0")->fetchAll() as $x) { $d = json_decode($x['data'], true); if (!empty($d['ukazka'])) $n++; } return $n; };
    if ($akce === 'stav') kk_out(['ok' => true, 'rezervaci' => $pocet(), 'dochazka' => kk_doch_demo_je()]);
    if ($akce === 'smaz') {
      kk_platby_zkusebni_smaz(); $lidi = kk_doch_demo_je() ? count(KK_DOCH_DEMO) : 0; kk_doch_demo_smaz();
      $rev = kk_rev(); $u = $db->prepare("UPDATE kk_rezervace SET smazano = 1, rev = ?, updated_at = NOW() WHERE id = ?"); $n = 0;
      foreach ($db->query("SELECT id, data FROM kk_rezervace WHERE smazano = 0")->fetchAll() as $x) { $d = json_decode($x['data'], true); if (!empty($d['ukazka'])) { $u->execute([$rev, $x['id']]); $n++; } }
      kk_verejna_cache_obnov(true);
      kk_out(['ok' => true, 'rezervaci' => $n, 'lidi' => $lidi]);
    }
    /* jen docházka (Nastavení → Import → Zkušební data jen pro docházku): rezervace, platby a faktury zůstanou */
    if ($akce === 'doch_vloz') { $smen = kk_doch_demo_vloz($ja); kk_out(['ok' => true, 'lidi' => count(KK_DOCH_DEMO), 'smen' => $smen]); }
    if ($akce === 'doch_smaz') { $lidi = kk_doch_demo_je() ? count(KK_DOCH_DEMO) : 0; kk_doch_demo_smaz(); kk_out(['ok' => true, 'lidi' => $lidi]); }
    if ($akce !== 'vloz') kk_chyba('Neznámá akce.');
    $pl = kk_platby_zkusebni_vloz($ja['jmeno']);
    $smen = kk_doch_demo_vloz($ja);
    kk_out(['ok' => true, 'rezervaci' => $pocet(), 'platby' => $pl, 'lidi' => count(KK_DOCH_DEMO), 'smen' => $smen]);

  /* ---------- platby z účtu, párování s rezervacemi, faktury (api/platby.php) ---------- */
  case 'platby':
    require_once __DIR__ . '/platby.php'; kk_platby($db);

  default:
    kk_chyba('Neznámá akce.', 404);
  }
} catch (PDOException $e) {
  error_log('KK API DB: ' . $e->getMessage());
  kk_chyba('Databáze není dostupná.', 503);
} catch (Throwable $e) {
  error_log('KK API: ' . $e->getMessage() . ' @' . $e->getFile() . ':' . $e->getLine());
  kk_chyba('Chyba serveru.', 500);
}

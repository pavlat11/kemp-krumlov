<?php
/* =====================================================================
   Kemp Krumlov – e-maily k rezervacím skládané na serveru
   Port KKR.sablona / KKR.dosad / KKR.emailHtml z js/cenik.js (výchozí texty
   v api/sablony-vychozi.json, vlastní úpravy z Nastavení → E-maily v rez.nast.sablony).
   Server tak pošle potvrzení hostovi i upozornění kempu hned po uložení rezervace,
   i když host zavře stránku, a host nemůže poslat vlastní obsah z adresy kempu.
   ===================================================================== */
if (!defined('KK_API')) { http_response_code(403); exit; }
require_once __DIR__ . '/cena.php';
require_once __DIR__ . '/qr.php';

const KK_MAIL_DRUHY = ['poptavka','rezervace','zaloha','zaplaceno','propadla','zruseno','predPrijezdem','plavba','recenze','pripominka','pripFaktura','kemp','stornoKemp'];
const KK_STORNO_TYPY = ['poptavka','rezervace','zaloha','zaplaceno','predPrijezdem'];

function kk_sabl_vych() { static $S = null; if ($S === null) $S = json_decode((string) @file_get_contents(__DIR__ . '/sablony-vychozi.json'), true) ?: ['sablony' => []]; return $S; }
function kk_rnast() { static $N = null; if ($N === null) $N = kk_kv('rez.nast', []) ?: []; return $N; }
function kk_sablona($t, $j) {
  $v = kk_sabl_vych()['sablony'][$t] ?? []; $d = $v[$j] ?? ($v['cs'] ?? ['predmet' => '', 'text' => '']);
  $s = kk_rnast()['sablony'][$t][$j] ?? [];
  return ['predmet' => is_string($s['predmet'] ?? null) ? $s['predmet'] : $d['predmet'], 'text' => is_string($s['text'] ?? null) ? $s['text'] : $d['text']];
}
function kk_mail_jazyk($r, $druh) { if ($druh === 'kemp' || $druh === 'stornoKemp') return 'cs'; $j = $r['jazyk'] ?? 'cs'; return in_array($j, ['cs', 'en', 'de'], true) ? $j : 'cs'; }

/* ---- pomocné texty (stejné jako v prohlížeči) ---- */
function kk_m_p($n, $a) { return $n === 1 ? $a[0] : ($n >= 2 && $n <= 4 ? $a[1] : $a[2]); }
function kk_m_f($s) { if (!$s || !is_string($s)) return ''; $p = explode('-', $s); return count($p) === 3 ? ((int) $p[2]) . '. ' . ((int) $p[1]) . '. ' . $p[0] : ''; }
function kk_m_kc($n) { $n = (float) $n; return $n ? number_format(round($n), 0, ',', ' ') . ' Kč' : ''; }
function kk_m_misto_n($k) { if (!$k) return ''; if ($k === 'kemp') return 'Kemp Krumlov'; $p = kk_c_p($k); return $p ? ($p['n'] ?? $k) : $k; }
function kk_m_lode_pocet($l) { $n = 0; foreach ((array) ($l['kusy'] ?? []) as $v) $n += (int) kk_n($v); return $n; }
function kk_m_lode_dny($l) { $r = []; if (empty($l['den'])) return $r; $t = strtotime($l['den']); $n = max(1, (int) kk_n($l['dni'] ?? 1)); for ($i = 0; $i < $n && $i < 60; $i++) $r[] = date('Y-m-d', strtotime("+$i day", $t)); return $r; }
function kk_m_lode_obdobi($l, $j, $bezRoku) {
  if (empty($l['den'])) return ''; $D = kk_m_lode_dny($l); $a = explode('-', $D[0]); $b = explode('-', end($D)); $n = count($D);
  $W = ['cs' => ['den', 'dny', 'dní'], 'en' => ['day', 'days', 'days'], 'de' => ['Tag', 'Tage', 'Tage']][$j] ?? ['den', 'dny', 'dní'];
  $f = function ($x) { return ((int) $x[2]) . '. ' . ((int) $x[1]) . '.'; };
  return $f($a) . ($a[0] !== $b[0] && !$bezRoku ? ' ' . $a[0] : '') . ' → ' . $f($b) . ($bezRoku ? '' : ' ' . $b[0]) . ' (' . $n . ' ' . ($n === 1 ? $W[0] : ($n < 5 ? $W[1] : $W[2])) . ')';
}
function kk_m_lode_txt($l, $j) {
  if (!is_array($l) || !kk_m_lode_pocet($l)) return '';
  $a = [];
  foreach ((array) $l['kusy'] as $k => $v) { if (kk_n($v) <= 0) continue; $p = kk_c_p($k); $a[] = $v . '× ' . ($p ? (($j && $j !== 'cs' && !empty($p['n_' . $j])) ? $p['n_' . $j] : ($p['n'] ?? $k)) : $k); }
  return implode(', ', $a) . ' · ' . kk_m_lode_obdobi($l, $j, true) . (!empty($l['odkud']) || !empty($l['kam']) ? ' · ' . kk_m_misto_n($l['odkud'] ?? '') . ' → ' . kk_m_misto_n($l['kam'] ?? '') : '');
}
function kk_m_doprava_txt($d, $j) {
  if (!is_array($d) || empty($d['misto'])) return '';
  $W = ['cs' => ['osob', 'auto', 'auta'], 'en' => ['people', 'van', 'vans'], 'de' => ['Personen', 'Wagen', 'Wagen']][$j ?: 'cs'] ?? ['osob', 'auto', 'auta'];
  $a = kk_aut($d['osob'] ?? 0); $o = (int) kk_n($d['osob'] ?? 0);
  return kk_m_misto_n($d['misto']) . ' · ' . $o . ' ' . (($j ?: 'cs') === 'cs' ? ($o === 1 ? 'osoba' : ($o >= 2 && $o <= 4 ? 'osoby' : 'osob')) : $W[0]) . ' · ' . $a . ' ' . ($a === 1 ? $W[1] : $W[2]) . (!empty($d['cas']) ? ' · ' . $d['cas'] : '');
}
function kk_m_doprava_vse($r, $j) {
  $a = [];
  if (!empty($r['doprava']['misto'])) $a[] = kk_m_doprava_txt($r['doprava'], $j);
  if (!empty($r['vyzved']['misto'])) $a[] = (['cs' => 'vyzvednutí v cíli', 'en' => 'pick-up at the finish', 'de' => 'Abholung am Ziel'][$j ?: 'cs'] ?? 'vyzvednutí v cíli') . ': ' . kk_m_doprava_txt($r['vyzved'], $j);
  return implode(' + ', $a);
}
/* návoz lodí (platí se na místě) – port KKR.cenaLodi(...).navoz */
function kk_m_navoz($l, $dop) {
  if (!is_array($l)) return 0; $dni = max(1, (int) kk_n($l['dni'] ?? 1)); $n = kk_m_lode_pocet($l); if (!$n) return 0;
  $nk = $dni > 1 ? ($n >= 10 ? 'nav4' : 'nav3') : ($n >= 10 ? 'nav2' : 'nav1');
  $np = kk_c_p($nk); $pa = !empty($l['odkud']) ? kk_c_p($l['odkud']) : null; $pb = !empty($l['kam']) ? kk_c_p($l['kam']) : null;
  $daleko = (!empty($pa['vzd'])) || (!empty($pb['vzd']));
  $navoz = $np ? ($daleko && array_key_exists('b', $np) && $np['b'] !== null ? kk_n($np['b']) : kk_n($np['a'] ?? 0)) : 0;
  $pk = $dni > 1 ? ($n >= 10 ? 'd10' : 'd1') : ($n >= 10 ? 'n10' : 'n1'); $zast = '';
  foreach ([$pa, $pb] as $p) if ($p && ($p['kat'] ?? '') === 'doprava' && isset($p[$pk]) && ($zast === '' || kk_n($p[$pk]) > $navoz)) { $navoz = kk_n($p[$pk]); $zast = $p['k']; }
  if ($dop) $navoz = 0;
  return $navoz;
}
function kk_m_osoby_cs($o) {
  $V = ['dosp' => ['Osoba', ['dospělý', 'dospělí', 'dospělých']], 'dite' => ['Dítě', ['dítě', 'děti', 'dětí']], 'zak' => ['Žák ve stanu', ['žák', 'žáci', 'žáků']]];
  $ut = []; $out = [];
  foreach (kk_c_kat('osoby') as $p) {
    $rk = ($p['k'] ?? '') === 'os' ? 'dosp' : ($p['k'] ?? ''); $ut[$rk] = 1; $n = (int) kk_n($o[$rk] ?? 0); if (!$n) continue;
    $v = $V[$rk] ?? null; $nn = (string) ($p['n'] ?? $rk);
    $out[] = $v && $nn === $v[0] ? $n . ' ' . kk_m_p($n, $v[1]) : $n . '× ' . mb_strtolower($nn);
  }
  foreach ((array) $o as $k => $v) if (empty($ut[$k]) && kk_n($v)) $out[] = $v . '× ' . $k;
  return $out ? implode(', ', $out) : '–';
}
function kk_storno_nast() { $n = kk_rnast()['storno'] ?? []; return ['zap' => ($n['zap'] ?? 1) !== 0, 'dni' => isset($n['dni']) && $n['dni'] !== '' ? max(0, (int) $n['dni']) : 2]; }
function kk_storno_muze($r) {
  $N = kk_storno_nast(); if (!$N['zap']) return false; $st = $r['stav'] ?? '';
  if ($st !== 'pot' && $st !== 'pop') return false; if (!empty($r['lode']['vydano'])) return false;
  $od = $r['od'] ?? ($r['lode']['od'] ?? ''); return !($od && $od < date('Y-m-d', strtotime('+' . $N['dni'] . ' days')));
}
function kk_web_url() { return rtrim(kk_env('APP_URL', 'https://www.kemp-krumlov.cz'), '/') . '/'; }
function kk_storno_odkaz($r, $j) { return kk_web_url() . 'storno.html?r=' . rawurlencode($r['id']) . '&k=' . rawurlencode((string) ($r['stok'] ?? '')) . ($j && $j !== 'cs' ? '&lang=' . $j : ''); }
function kk_m_zaloha_ucet() { $z = kk_rnast()['zaloha'] ?? []; return (string) ($z['ucet'] ?? ''); }

/* dosadí údaje rezervace do šablony (port KKR.dosad) */
function kk_dosad($txt, $r, $j) {
  $W = ['cs' => ['ch' => 'Chatka', 'ps' => 'Podsadový stan', 'st' => 'vlastní stan', 'kr' => 'karavan', 'n' => ['noc', 'noci', 'nocí'], 'd' => ['dosp.', 'dosp.', 'dosp.'], 'k' => ['dítě', 'děti', 'dětí'], 'pop' => 'poptávka', 'pot' => 'rezervace'],
        'en' => ['ch' => 'Cabin', 'ps' => 'Tent on platform', 'st' => 'own tent', 'kr' => 'caravan', 'n' => ['night', 'nights', 'nights'], 'd' => ['adult', 'adults', 'adults'], 'k' => ['child', 'children', 'children'], 'pop' => 'inquiry', 'pot' => 'booking'],
        'de' => ['ch' => 'Hütte', 'ps' => 'Zelt auf Podest', 'st' => 'eigenes Zelt', 'kr' => 'Wohnwagen', 'n' => ['Nacht', 'Nächte', 'Nächte'], 'd' => ['Erw.', 'Erw.', 'Erw.'], 'k' => ['Kind', 'Kinder', 'Kinder'], 'pop' => 'Anfrage', 'pot' => 'Reservierung']][$j] ?? [];
  $nc = !empty($r['od']) && !empty($r['do']) ? count(kk_noci($r['od'], $r['do'])) : 0; $o = (array) ($r['osoby'] ?? []);
  $dt = (int) kk_n($o['dite'] ?? 0) + (int) kk_n($o['zak'] ?? 0);
  $mi = [];
  foreach ((array) ($r['mista'] ?? []) as $m) { $p = explode('-', $m); $mi[] = $p[0] === 'chatka' ? $W['ch'] . ' ' . ($p[1] ?? '') : ($p[0] === 'podsad' ? $W['ps'] . ' ' . ($p[1] ?? '') : 'Teepee'); }
  $dl = (array) ($r['dalsi'] ?? []);
  if (kk_n($dl['stan'] ?? 0)) $mi[] = $dl['stan'] . '× ' . $W['st'];
  if (kk_n($dl['karavan'] ?? 0)) $mi[] = $dl['karavan'] . '× ' . $W['kr'];
  $pl = (array) ($r['platba'] ?? []); $fa = (array) ($r['_faktura'] ?? []); $cena = kk_n($r['cena'] ?? 0); $zal = kk_n($pl['zaloha'] ?? 0);
  $dop = [];
  foreach ((array) ($r['doplnky'] ?? []) as $k => $q) { $q = (int) kk_n($q); if (!$q) continue; $p = kk_c_p($k); $n = $p['n'] ?? $k;
    if ($j !== 'cs') $n = (['en' => ['auto' => 'Car', 'moto' => 'Motorcycle', 'elek' => 'Electricity', 'pes' => 'Dog'], 'de' => ['auto' => 'Auto', 'moto' => 'Motorrad', 'elek' => 'Strom', 'pes' => 'Hund']][$j] ?? [])[$k] ?? $n;
    $dop[] = ($q > 1 ? $q . '× ' : '') . $n; }
  $h = [
    'chatky' => empty($r['mista']) ? '' : (['cs' => 'rezervaci je nutné vyzvednout (nahlásit se na recepci) v den příjezdu do 17:00, jinak se ruší.', 'en' => 'please check in at reception on the day of arrival by 5 pm, otherwise the booking is cancelled.', 'de' => 'bitte melden Sie sich am Anreisetag bis 17:00 Uhr an der Rezeption, sonst wird die Buchung storniert.'][$j] ?? ''),
    'duvod' => ($r['stornoDuvod'] ?? '') !== '' ? $r['stornoDuvod'] : '–',
    'storno' => !empty($r['id']) && kk_storno_muze($r) ? kk_storno_odkaz($r, $j) : '',
    'jmeno' => (string) ($r['jmeno'] ?? ''), 'cislo' => (string) ($r['cislo'] ?? ''), 'od' => kk_m_f($r['od'] ?? ''), 'do' => kk_m_f($r['do'] ?? ''),
    'noci' => $nc ? $nc . ' ' . kk_m_p($nc, $W['n']) : (['cs' => 'bez noclehu', 'en' => 'no overnight stay', 'de' => 'ohne Übernachtung'][$j] ?? 'bez noclehu'),
    'mista' => implode(', ', $mi),
    'osoby' => $j === 'cs' ? kk_m_osoby_cs($o) : ((int) kk_n($o['dosp'] ?? 0)) . ' ' . kk_m_p((int) kk_n($o['dosp'] ?? 0), $W['d']) . ($dt ? ', ' . $dt . ' ' . kk_m_p($dt, $W['k']) : ''),
    'cena' => kk_m_kc($cena), 'lode' => kk_m_lode_txt($r['lode'] ?? null, $j), 'doprava' => kk_m_doprava_vse($r, $j),
    'zaloha' => kk_m_kc($zal), 'splatnost' => kk_m_f($pl['splatnost'] ?? ''), 'doplatek' => $zal && $cena > $zal ? kk_m_kc($cena - $zal) : '',
    'ucet' => kk_m_ucet_txt($j), 'vs' => preg_replace('/\D/', '', (string) ($r['cislo'] ?? '')), 'telefon' => (string) ($r['telefon'] ?? ''), 'email' => (string) ($r['email'] ?? ''),
    'zprava' => ($r['zprava'] ?? '') !== '' ? $r['zprava'] : '–', 'stav' => ($r['stav'] ?? '') === 'pop' ? $W['pop'] : $W['pot'], 'prijezd' => (string) ($r['prijezd'] ?? ''),
    'odvoz' => !empty($r['doprava']['misto']) && $r['doprava']['misto'] !== 'kemp' ? ($r['doprava']['cas'] ?? '') . ' · ' . kk_m_misto_n($r['doprava']['misto']) : '',
    'navoz' => !empty($r['lode']) && kk_m_lode_pocet($r['lode']) ? kk_m_kc(kk_m_navoz($r['lode'], !empty($r['doprava']))) : '',
    'recenze' => (string) (kk_rnast()['recenzeUrl'] ?? ''),
    'faktura' => (string) ($fa['cislo'] ?? ''), 'fakturaCastka' => kk_m_kc($fa['castka'] ?? 0), 'fakturaSplatnost' => kk_m_f($fa['splatnost'] ?? ''),
    'doplnky' => implode(', ', $dop),
  ];
  $radky = array_filter(explode("\n", (string) $txt), function ($ln) use ($h) {
    return !(preg_match('/^[^:{}\n]{1,40}:\s*\{(\w+)\}\s*$/u', $ln, $m) && array_key_exists($m[1], $h) && $h[$m[1]] === '');
  });
  return preg_replace_callback('/\{(\w+)\}/', function ($m) use ($h) { return array_key_exists($m[1], $h) ? (string) $h[$m[1]] : $m[0]; }, implode("\n", $radky));
}

/* grafická podoba (port KKR.emailHtml) */
function kk_email_html($t, $j, $predmet, $text, $r, $extra = '') {
  $e = function ($x) { return str_replace(['&', '<', '>', '"'], ['&amp;', '&lt;', '&gt;', '&quot;'], (string) $x); };
  $PL = ($r['web'] ?? '') === 'pela'; $S = kk_sabl_vych(); $K = $PL ? ($S['kontaktPela'] ?? []) : ($S['kontakt'] ?? []);
  $TIT = ['poptavka' => ['cs' => 'Poptávka přijata', 'en' => 'Inquiry received', 'de' => 'Anfrage erhalten'], 'rezervace' => ['cs' => 'Rezervace potvrzena', 'en' => 'Booking confirmed', 'de' => 'Reservierung bestätigt'],
    'zruseno' => ['cs' => 'Rezervace zrušena', 'en' => 'Booking cancelled', 'de' => 'Reservierung storniert'], 'zaloha' => ['cs' => 'Zaplaťte prosím zálohu', 'en' => 'Please pay the deposit', 'de' => 'Bitte Anzahlung leisten'],
    'zaplaceno' => ['cs' => 'Záloha přijata', 'en' => 'Deposit received', 'de' => 'Anzahlung erhalten'], 'propadla' => ['cs' => 'Rezervace propadla', 'en' => 'Booking expired', 'de' => 'Reservierung verfallen'],
    'pripominka' => ['cs' => 'Připomínka zálohy', 'en' => 'Deposit reminder', 'de' => 'Erinnerung an die Anzahlung'], 'pripFaktura' => ['cs' => 'Připomínka splatnosti faktury', 'en' => 'Invoice due reminder', 'de' => 'Zahlungserinnerung'],
    'kemp' => ['cs' => ($r['stav'] ?? '') === 'pop' ? 'Nová poptávka' : 'Nová rezervace'], 'stornoKemp' => ['cs' => 'Host zrušil rezervaci'],
    'fakturaZal' => ['cs' => 'Zálohová faktura', 'en' => 'Advance invoice', 'de' => 'Vorschussrechnung'], 'faktura' => ['cs' => 'Faktura', 'en' => 'Invoice', 'de' => 'Rechnung']][$t] ?? [];
  $oranz = ['#fdf0de', '#9a5a0c', '#e08a1e']; $modra = ['#e3f1f2', '#1f6d77', '#1f6d77']; $seda = ['#efece6', '#6b665c', '#9a9384'];
  $BAR = ['poptavka' => $oranz, 'rezervace' => $modra, 'zruseno' => $seda, 'propadla' => $seda, 'zaloha' => $oranz, 'zaplaceno' => $modra, 'pripominka' => $oranz, 'pripFaktura' => $oranz, 'kemp' => $modra, 'stornoKemp' => $seda, 'fakturaZal' => $oranz, 'faktura' => $modra][$t] ?? $modra;
  if ($PL) $BAR = array_map(function ($c) { return $c === '#e08a1e' ? '#ffb81c' : ($c === '#fdf0de' ? '#fff4d6' : ($c === '#9a5a0c' ? '#8a6200' : $c)); }, $BAR);
  $IKO = ['poptavka' => '&#9203;', 'rezervace' => '&#10003;', 'zruseno' => '&#10005;', 'propadla' => '&#10005;', 'zaloha' => '&#9203;', 'zaplaceno' => '&#10003;', 'pripominka' => '&#9203;', 'pripFaktura' => '&#9203;', 'kemp' => '&#9993;', 'stornoKemp' => '&#10005;', 'fakturaZal' => '&#9993;', 'faktura' => '&#9993;'][$t] ?? '';
  $L = ['cs' => ['Kontakt', 'Odpovědět můžete přímo na tento e-mail.'], 'en' => ['Contact', 'You can reply directly to this e-mail.'], 'de' => ['Kontakt', 'Sie können direkt auf diese E-Mail antworten.']][$j] ?? ['Kontakt', ''];
  $body = '';
  foreach (preg_split('/\n\s*\n/', str_replace("\r", '', kk_dosad($text, $r, $j))) as $bl) {
    $ls = array_values(array_filter(explode("\n", $bl), function ($x) { return trim($x) !== ''; })); if (!$ls) continue;
    $tab = count($ls) >= 2; foreach ($ls as $x) if (!preg_match('/^[^:\n]{1,40}:\s*\S/u', $x)) { $tab = false; break; }
    if ($tab) {
      $body .= '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;background:#f7f4ec;border:1px solid #e6e0d2;border-radius:12px;margin:0 0 20px">';
      foreach ($ls as $i => $x) { $k = strpos($x, ':'); $a = substr($x, 0, $k); $b = trim(substr($x, $k + 1)); $c = preg_match('/cena|price|preis|záloha|deposit|anzahlung/iu', $a);
        $body .= '<tr><td style="padding:10px 16px;' . ($i ? 'border-top:1px solid #e6e0d2;' : '') . 'color:#6b665c;font-size:14px;width:42%;vertical-align:top">' . $e($a) . '</td><td style="padding:10px 16px;' . ($i ? 'border-top:1px solid #e6e0d2;' : '') . 'color:#0f2219;font-size:' . ($c ? '17' : '15') . 'px;font-weight:' . ($c ? '800' : '700') . ';vertical-align:top">' . $e($b) . '</td></tr>'; }
      $body .= '</table>';
    } else $body .= '<p style="margin:0 0 16px;font-size:15.5px;line-height:1.6;color:#1d2b24">' . implode('<br>', array_map($e, $ls)) . '</p>';
  }
  $F = "font-family:'Plus Jakarta Sans',Segoe UI,Helvetica,Arial,sans-serif";
  $bg = $PL ? '#e6eeee' : '#efe9dc';
  $h = '<!DOCTYPE html><html lang="' . $j . '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' . $e(kk_dosad($predmet, $r, $j)) . '</title></head>'
    . '<body style="margin:0;padding:0;background:' . $bg . ';' . $F . '"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' . $bg . '"><tr><td align="center" style="padding:28px 12px">'
    . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:18px;overflow:hidden;box-shadow:0 2px 10px rgba(15,34,25,.08)">'
    . '<tr><td style="background:' . ($PL ? '#0a2229' : '#0f2219') . ';padding:22px 28px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="vertical-align:middle;padding-right:12px"><div style="width:38px;height:38px;border-radius:50%;background:' . ($PL ? '#ffb81c' : '#173a29') . ';text-align:center;line-height:38px;font-size:20px;color:' . ($PL ? '#0a2229' : '#ffc978') . '">' . ($PL ? '&#9875;' : '&#9650;') . '</div></td><td style="vertical-align:middle"><div style="color:#ffffff;font-size:20px;font-weight:800;letter-spacing:-.01em">' . ($PL ? 'PE-LA' : 'Kemp Krumlov') . '</div><div style="color:' . ($PL ? '#8fc6c8' : '#9fc2ad') . ';font-size:13px">' . ($PL ? (['cs' => 'Půjčovna lodí a raftů · Vltava', 'en' => 'Canoe &amp; raft rental · Vltava', 'de' => 'Boots- &amp; Raftverleih · Moldau'][$j] ?? 'Půjčovna lodí a raftů · Vltava') : 'Český Krumlov · Vltava') . '</div></td></tr></table></td></tr>'
    . '<tr><td style="height:5px;background:' . $BAR[2] . ';line-height:5px;font-size:0">&nbsp;</td></tr>'
    . '<tr><td style="padding:28px 28px 8px"><div style="display:inline-block;background:' . $BAR[0] . ';color:' . $BAR[1] . ';font-size:13px;font-weight:800;border-radius:999px;padding:6px 14px;margin-bottom:14px">' . $IKO . '&nbsp; ' . $e(!empty($r['cislo']) ? $r['cislo'] : ($PL ? 'PE-LA' : 'Kemp Krumlov')) . '</div>'
    . '<h1 style="margin:0 0 18px;font-size:25px;line-height:1.25;color:#0f2219;font-weight:800">' . $e($TIT[$j] ?? ($TIT['cs'] ?? '')) . '</h1>' . $body . $extra . '</td></tr>';
  if (!empty($r['id']) && in_array($t, KK_STORNO_TYPY, true) && kk_storno_muze($r)) {
    $dni = kk_storno_nast()['dni'];
    $SX = ['cs' => ['Změnily se vám plány?', 'Rezervaci můžete sami zrušit ' . ($dni ? 'nejpozději ' . $dni . ' ' . ($dni === 1 ? 'den' : ($dni < 5 ? 'dny' : 'dní')) . ' před příjezdem' : 'do dne příjezdu') . '.', 'Zrušit rezervaci'],
           'en' => ['Change of plans?', 'You can cancel the booking yourself ' . ($dni ? 'up to ' . $dni . ' day' . ($dni === 1 ? '' : 's') . ' before arrival' : 'until the day of arrival') . '.', 'Cancel booking'],
           'de' => ['Pläne geändert?', 'Sie können die Reservierung selbst stornieren – ' . ($dni ? 'spätestens ' . $dni . ' Tag' . ($dni === 1 ? '' : 'e') . ' vor der Anreise' : 'bis zum Anreisetag') . '.', 'Reservierung stornieren']][$j] ?? ['', '', ''];
    $h .= '<tr><td style="padding:0 28px 22px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f4ec;border-radius:12px"><tr><td style="padding:14px 16px;font-size:13.5px;line-height:1.55;color:#6b665c"><b style="color:#0f2219">' . $e($SX[0]) . '</b> ' . $e($SX[1]) . '</td><td align="right" style="padding:14px 16px 14px 0;white-space:nowrap"><a href="' . $e(kk_storno_odkaz($r, $j)) . '" style="display:inline-block;border:1.5px solid #c9c2b2;border-radius:999px;padding:8px 14px;color:#6b665c;font-size:13px;font-weight:700;text-decoration:none">' . $e($SX[2]) . '</a></td></tr></table></td></tr>';
  }
  if ($t !== 'kemp' && $t !== 'stornoKemp') {
    $tel = implode(' · ', array_map(function ($x) use ($e) { return '<a href="tel:' . preg_replace('/\s/', '', $x) . '" style="color:#1f6d77;text-decoration:none">' . $e($x) . '</a>'; }, (array) ($K['tel'] ?? [])));
    $h .= '<tr><td style="padding:4px 28px 26px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #e6e0d2"><tr><td style="padding-top:18px;font-size:13.5px;line-height:1.7;color:#6b665c"><b style="color:#0f2219">' . $L[0] . '</b><br>' . $e($K['adresa'] ?? '') . '<br>' . $tel . '<br><a href="mailto:' . $e($K['email'] ?? '') . '" style="color:#1f6d77;text-decoration:none">' . $e($K['email'] ?? '') . '</a> · <a href="' . $e($K['web'] ?? '') . '" style="color:#1f6d77;text-decoration:none">' . $e($K['webTxt'] ?? 'kemp-krumlov.cz') . '</a></td></tr></table></td></tr>';
  }
  return $h . '</table><div style="max-width:600px;padding:14px 8px;font-size:12px;color:#8a8473;text-align:center">' . $e($L[1]) . '</div></td></tr></table></body></html>';
}

/* QR platba (SPAYD) – stejná jako v prohlížeči (S.qrPlatba) */
/* BIC (SWIFT) podle kódu banky – pro platby ze zahraničí */
function kk_bic_cz($iban) {
  $B = ['0100' => 'KOMBCZPP', '0300' => 'CEKOCZPP', '0600' => 'AGBACZPP', '0710' => 'CNBACZPP', '0800' => 'GIBACZPX', '2010' => 'FIOBCZPP', '2700' => 'BACXCZPP',
        '3030' => 'AIRACZPP', '5500' => 'RZBCCZPP', '6210' => 'BREXCZPP', '6100' => 'EQBKCZPP', '2060' => 'CITFCZPP', '5800' => 'JTBPCZPP', '6800' => 'VBOECZ2X'];
  return $B[substr((string) $iban, 4, 4)] ?? '';
}
/* účet pro e-mail: česky jen číslo účtu, pro cizince i IBAN, BIC a upozornění, že se platí v Kč */
function kk_m_ucet_txt($j) {
  $u = kk_m_zaloha_ucet(); if ($u === '' || $j === 'cs') return $u;
  $ib = kk_iban_cz($u); $bic = $ib ? kk_bic_cz($ib) : '';
  $T = ['en' => ['in Czech crowns (CZK)', 'please pay in CZK – any bank fees are paid by the sender'], 'de' => ['in tschechischen Kronen (CZK)', 'bitte in CZK zahlen – eventuelle Bankgebühren trägt der Absender']][$j] ?? ['CZK', 'CZK'];
  return $u . ($ib ? ' · IBAN ' . trim(chunk_split($ib, 4, ' ')) . ($bic ? ' · BIC/SWIFT ' . $bic : '') : '') . ' (' . $T[1] . ')';
}
function kk_iban_cz($u) {
  $u = strtoupper(preg_replace('/\s/', '', (string) $u)); if (preg_match('/^CZ\d{22}$/', $u)) return $u;
  if (!preg_match('/^(?:(\d{1,6})-)?(\d{2,10})\/(\d{4})$/', $u, $m)) return '';
  $bban = $m[3] . str_pad($m[1], 6, '0', STR_PAD_LEFT) . str_pad($m[2], 10, '0', STR_PAD_LEFT); $z = $bban . '123500'; $r = 0;
  for ($i = 0; $i < strlen($z); $i++) $r = ($r * 10 + (int) $z[$i]) % 97;
  return 'CZ' . str_pad((string) (98 - $r), 2, '0', STR_PAD_LEFT) . $bban;
}
function kk_qr_blok($j) {
  $T = ['cs' => ['QR platba', 'Naskenujte kód v aplikaci své banky – částka, účet i variabilní symbol se vyplní samy.'], 'en' => ['QR payment', 'Scan the code in your Czech banking app – amount, account and reference are filled in automatically.'], 'de' => ['QR-Zahlung', 'Scannen Sie den Code in Ihrer tschechischen Banking-App – Betrag, Konto und Verwendungszweck werden automatisch ausgefüllt.']][$j] ?? ['', ''];
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f4ec;border:1px solid #e6e0d2;border-radius:12px;margin:0 0 20px"><tr><td width="196" style="padding:14px"><img src="cid:qrplatba" width="180" height="180" alt="QR" style="display:block;border:0;background:#fff;border-radius:8px"></td><td style="padding:14px 16px 14px 0;font-size:14px;line-height:1.55;color:#1d2b24"><b style="font-size:16px;color:#0f2219">' . $T[0] . '</b><br>' . $T[1] . '</td></tr></table>';
}
/* PNG s QR platbou, nebo null (bez účtu / částky) */
function kk_qr_platba($r, $castka = null, $splatnost = null) {
  $ib = kk_iban_cz(kk_m_zaloha_ucet()); $pl = (array) ($r['platba'] ?? []);
  $am = $castka !== null ? (float) $castka : (float) kk_n($pl['zaloha'] ?? 0); if (!$ib || $am <= 0) return null;
  $vs = substr(preg_replace('/\D/', '', (string) ($r['cislo'] ?? '')), -10); $dt = str_replace('-', '', (string) ($splatnost ?? ($pl['splatnost'] ?? '')));
  $msg = (($r['web'] ?? '') === 'pela' ? 'PE-LA ' : 'KEMP KRUMLOV ') . ($r['cislo'] ?? '');
  if (function_exists('iconv')) { $x = @iconv('UTF-8', 'ASCII//TRANSLIT', $msg); if ($x !== false) $msg = $x; }
  $msg = substr(str_replace('*', '', $msg), 0, 60);
  $spd = 'SPD*1.0*ACC:' . $ib . '*AM:' . number_format($am, 2, '.', '') . '*CC:CZK' . ($vs !== '' ? '*X-VS:' . $vs : '') . ($dt !== '' ? '*DT:' . $dt : '') . '*MSG:' . $msg;
  try { return kk_qr_png($spd, 6, 3); } catch (Throwable $e) { error_log('KK QR: ' . $e->getMessage()); return null; }
}

/* ---- faktura v e-mailu: blok s číslem, částkou a odkazem ke stažení PDF (faktura.html) ---- */
function kk_faktura_je_zal($row) { $d = json_decode($row['data'], true) ?: []; return ($d['typ'] ?? '') === 'zal'; }
function kk_faktura_blok($row, $j) {
  $e = function ($x) { return str_replace(['&', '<', '>', '"'], ['&amp;', '&lt;', '&gt;', '&quot;'], (string) $x); };
  $d = json_decode($row['data'], true) ?: []; $zal = ($d['typ'] ?? '') === 'zal'; $url = kk_faktura_odkaz($row); $c = kk_m_kc($d['celkem'] ?? 0);
  $T = ['cs' => [$zal ? 'Zálohová faktura' : 'Faktura', 'č. ' . $row['cislo'] . ($c ? ' na ' . $c : ''), 'Stáhnout PDF'],
        'en' => [$zal ? 'Advance invoice' : 'Invoice', 'no. ' . $row['cislo'] . ($c ? ' for ' . $c : ''), 'Download PDF'],
        'de' => [$zal ? 'Vorschussrechnung' : 'Rechnung', 'Nr. ' . $row['cislo'] . ($c ? ' über ' . $c : ''), 'PDF herunterladen']][$j] ?? null;
  if (!$T) $T = ['Faktura', $row['cislo'], 'PDF'];
  $h = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f4ec;border:1px solid #e6e0d2;border-radius:12px;margin:0 0 20px"><tr>'
     . '<td style="padding:14px 16px;font-size:14px;line-height:1.55;color:#1d2b24"><b style="font-size:16px;color:#0f2219">' . $e($T[0]) . '</b><br>' . $e($T[1]) . '</td>'
     . '<td align="right" style="padding:14px 16px 14px 0;white-space:nowrap"><a href="' . $e($url) . '" style="display:inline-block;background:#173a29;border-radius:999px;padding:10px 16px;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none">' . $e($T[2]) . '</a></td></tr></table>';
  return [$h, $T[0] . ' ' . $T[1] . ': ' . $url];
}
/* faktura hostovi jako příloha (Platby / detail rezervace → Odeslat znovu); vrací ['kdy' => …] */
function kk_posli_fakturu($r, $row, $komu, $pdf) {
  $d = json_decode($row['data'], true) ?: []; $zal = ($d['typ'] ?? '') === 'zal'; $op = !empty($d['opravuje']);
  $j = kk_mail_jazyk($r, 'faktura'); $pela = ($r['web'] ?? '') === 'pela'; $firma = $pela ? 'PE-LA' : 'Kemp Krumlov';
  $zap = function_exists('kk_platby_prijato') ? kk_platby_prijato($r['id']) : 0; $zb = max(0, round((float) ($d['celkem'] ?? 0) - $zap, 2));
  $c = $row['cislo']; $kc = kk_m_kc($zb); $sp = kk_m_f($d['splatnost'] ?? ''); $ucet = (string) ($d['ucet'] ?? ''); $vs = (string) ($d['vs'] ?? '');
  $N = ['cs' => [$op ? 'Opravný doklad' : ($zal ? 'Zálohová faktura' : 'Faktura'), 'Dobrý den, {jmeno},', 'v příloze posíláme ' . ($op ? 'opravný doklad' : ($zal ? 'zálohovou fakturu' : 'fakturu')) . ' č. ' . $c . ' k rezervaci {cislo}.' . ($op ? ' Nahrazuje doklad ' . $d['opravuje'] . '.' : ''),
          ['Částka k úhradě', 'Číslo účtu', 'Variabilní symbol', 'Splatnost'], 'Doklad je už zaplacený – děkujeme.', 'S pozdravem'],
        'en' => [$op ? 'Corrective invoice' : ($zal ? 'Advance invoice' : 'Invoice'), 'Hello {jmeno},', 'please find attached ' . ($op ? 'the corrective invoice' : ($zal ? 'the advance invoice' : 'the invoice')) . ' no. ' . $c . ' for booking {cislo}.' . ($op ? ' It replaces ' . $d['opravuje'] . '.' : ''),
          ['Amount due', 'Account number', 'Payment reference', 'Due date'], 'The invoice has already been paid – thank you.', 'Best regards'],
        'de' => [$op ? 'Korrekturrechnung' : ($zal ? 'Vorschussrechnung' : 'Rechnung'), 'Guten Tag {jmeno},', 'im Anhang senden wir Ihnen ' . ($op ? 'die Korrekturrechnung' : ($zal ? 'die Vorschussrechnung' : 'die Rechnung')) . ' Nr. ' . $c . ' zur Reservierung {cislo}.' . ($op ? ' Sie ersetzt ' . $d['opravuje'] . '.' : ''),
          ['Offener Betrag', 'Kontonummer', 'Verwendungszweck', 'Fällig am'], 'Die Rechnung ist bereits bezahlt – vielen Dank.', 'Mit freundlichen Grüßen']][$j];
  $text = $N[1] . "\n\n" . $N[2] . "\n\n" . ($zb >= 1 ? implode("\n", array_filter([$N[3][0] . ': ' . $kc, $ucet !== '' ? $N[3][1] . ': ' . kk_m_ucet_txt($j) : '', $vs !== '' ? $N[3][2] . ': ' . $vs : '', $sp !== '' ? $N[3][3] . ': ' . $sp : ''])) : $N[4]) . "\n\n" . $N[5] . "\n" . $firma;
  $pred = $N[0] . ' ' . $c . ' – ' . $firma;
  $b = kk_faktura_blok($row, $j);
  /* zbývá-li zaplatit, přidá se QR platba na zbývající částku (host může zaplatit rovnou z e-mailu) */
  $obr = []; $qrb = '';
  if ($zb >= 1) { $q = kk_qr_platba($r, $zb, (string) ($d['splatnost'] ?? '')); if ($q) { $obr['qrplatba'] = ['data' => $q, 'typ' => 'image/png', 'ext' => 'png']; $qrb = kk_qr_blok($j); } }
  $html = kk_email_html($zal ? 'fakturaZal' : 'faktura', $j, $pred, $text, $r, $b[0] . $qrb);
  $t = kk_dosad($text, $r, $j) . "\n\n" . $b[1];
  $jmeno = ($op ? 'Opravny-doklad-' : ($zal ? 'Zalohova-faktura-' : 'Faktura-')) . $c . '.pdf';
  kk_mail($komu, $pred, $html, $t, $pela ? kk_env('PELA_EMAIL', 'pelalode@seznam.cz') : kk_email_kemp(), $obr, $pela ? 'PE-LA půjčovna lodí' : '', [['jmeno' => $jmeno, 'typ' => 'application/pdf', 'data' => $pdf]]);
  return ['kdy' => kk_ms()];
}

/* složí a pošle e-mail k rezervaci; vrací ['ok'=>…] nebo ['ok'=>false,'bez'=>true] (host bez e-mailu).
   Záznam o odeslání (r.maily) zapíše do $r – uložení je na volajícím (kk_maily_zapis). */
function kk_posli_mail_rez(&$r, $druh, $znovu = false, $znacka = null) {
  if (!in_array($druh, KK_MAIL_DRUHY, true)) throw new Exception('Neznámý druh e-mailu.');
  $znacka = $znacka ?: $druh;
  if (!$znovu && !empty(kk_maily($r)[$znacka])) return ['ok' => true, 'uz' => true];
  if (!empty($r['ukazka'])) return ['ok' => false, 'bez' => true]; /* zkušební data (Nastavení → Zkušební data): nikomu nic nechodí */
  $kemp = $druh === 'kemp' || $druh === 'stornoKemp';
  $komu = $kemp ? kk_email_kemp() : (string) ($r['email'] ?? '');
  if (!filter_var($komu, FILTER_VALIDATE_EMAIL)) return ['ok' => false, 'bez' => true];
  $j = kk_mail_jazyk($r, $druh); $s = kk_sablona($druh, $j);
  $pred = $s['predmet']; $text = $s['text'];
  $pela = ($r['web'] ?? '') === 'pela';
  if ($pela) { $pred = preg_replace('/\s*[–-]\s*Kemp Krumlov\s*$/u', ' – PE-LA', $pred); $text = preg_replace('/^Kemp Krumlov\s*$/mu', 'PE-LA – ' . (['en' => 'canoe & raft rental', 'de' => 'Boots- & Raftverleih'][$j] ?? 'půjčovna lodí'), $text); }
  $obr = []; $extra = '';
  if ($druh === 'zaloha' || $druh === 'pripominka' || $druh === 'pripFaktura') {
    $fa = (array) ($r['_faktura'] ?? []);
    $q = $druh === 'pripFaktura' ? kk_qr_platba($r, $fa['castka'] ?? 0, $fa['splatnost'] ?? '') : kk_qr_platba($r);
    if ($q) { $obr['qrplatba'] = ['data' => $q, 'typ' => 'image/png', 'ext' => 'png']; $extra = kk_qr_blok($j); }
  }
  /* výzva k zaplacení zálohy a připomínky: k e-mailu patří faktura – zálohovou server vystaví sám (jen se zálohou),
     host dostane její číslo a odkaz ke stažení PDF; odeslání se zapíše k faktuře */
  $fa = null;
  if ($druh === 'zaloha' || $druh === 'pripominka' || $druh === 'pripFaktura') {
    try {
      require_once __DIR__ . '/platby.php';
      if ($druh === 'pripFaktura') { kk_platby_instaluj(); $s = kk_db()->prepare("SELECT * FROM kk_faktury WHERE cislo = ? AND rez_id = ?"); $s->execute([(string) (($r['_faktura'] ?? [])['cislo'] ?? ''), $r['id'] ?? '']); $fa = $s->fetch() ?: null; }
      else $fa = kk_faktura_zal_zajisti($r);
      if ($fa) { $b = kk_faktura_blok($fa, $j); $extra .= $b[0]; }
    } catch (Throwable $e) { $fa = null; error_log('KK faktura k e-mailu: ' . $e->getMessage()); }
  }
  $html = kk_email_html($druh, $j, $pred, $text, $r, $extra);
  $pelaMail = kk_env('PELA_EMAIL', 'pelalode@seznam.cz'); $jm = $pela ? 'PE-LA půjčovna lodí' : '';
  $p = kk_dosad($pred, $r, $j); $t = kk_dosad($text, $r, $j);
  if ($fa) $t .= "\n\n" . $b[1];
  kk_mail($komu, $p, $html, $t, $kemp ? (string) ($r['email'] ?? '') : ($pela ? $pelaMail : kk_email_kemp()), $obr, $jm);
  if ($kemp && $pela && filter_var($pelaMail, FILTER_VALIDATE_EMAIL) && strcasecmp($pelaMail, $komu) !== 0) kk_mail($pelaMail, $p, $html, $t, (string) ($r['email'] ?? ''), $obr, $jm);
  $kdy = kk_ms();
  if ($fa) { try { kk_faktura_odeslano($fa['id'], $komu, 'Systém', kk_mail_nazvy()[$druh] ?? $druh); } catch (Throwable $e) { error_log('KK faktura odesláno: ' . $e->getMessage()); } }
  return ['ok' => true, 'komu' => $kemp ? 'kemp' : $komu, 'kdy' => $kdy, 'ulozit' => kk_maily_zapis($r, $znacka, $kdy)] + ($fa ? ['faktura' => $fa['cislo'], 'fakturaZal' => kk_faktura_je_zal($fa)] : []);
}
/* několik e-mailů po sobě, chyby se zapíšou do historie rezervace (cron je zkusí znovu) */
function kk_posli_maily_rez($id, $druhy, $kdo = 'Systém', $extra = []) {
  $s = kk_db()->prepare("SELECT data FROM kk_rezervace WHERE id = ? AND smazano = 0"); $s->execute([$id]);
  $r = kk_rez_cis(json_decode((string) $s->fetchColumn(), true)); if (!$r) return [];
  $o = []; $ulozit = false; $NAZ = kk_mail_nazvy();
  foreach ($druhy as $d) {
    $zn = null; if (strpos($d, ':') !== false) list($d, $zn) = explode(':', $d, 2); /* druh:značka (např. připomínka konkrétní faktury) */
    if (isset($extra['_faktura'])) $r['_faktura'] = $extra['_faktura'];
    try { $x = kk_posli_mail_rez($r, $d, false, $zn ? $d . ':' . $zn : null); unset($r['_faktura']); $o[$d] = $x;
      if (!empty($x['ok']) && empty($x['uz'])) { if ($x['ulozit']) $ulozit = true;
        { $r['hist'] = array_slice(array_merge((array) ($r['hist'] ?? []), [['t' => $x['kdy'], 'kdo' => $kdo, 'co' => 'Odeslán e-mail: ' . ($NAZ[$d] ?? $d) . ($x['komu'] !== 'kemp' ? ' (' . $x['komu'] . ')' : ' (kemp)') . (!empty($x['faktura']) ? ' – ' . (!empty($x['fakturaZal']) ? 'zálohová faktura ' : 'faktura ') . $x['faktura'] : '')]]), -200); $ulozit = true; } } }
    catch (Throwable $e) { unset($r['_faktura']); $o[$d] = ['ok' => false, 'chyba' => $e->getMessage()]; error_log('KK mail ' . $d . ': ' . $e->getMessage());
      { $r['hist'] = array_slice(array_merge((array) ($r['hist'] ?? []), [['t' => kk_ms(), 'kdo' => 'Systém', 'co' => 'E-mail „' . ($NAZ[$d] ?? $d) . '“ se nepodařilo odeslat – zkusí se znovu.']]), -200); $ulozit = true; } }
  }
  if ($ulozit) kk_rez_uloz($r);
  return $o;
}
function kk_mail_nazvy() { return ['poptavka' => 'Poptávka přijata', 'rezervace' => 'Rezervace potvrzena', 'zaloha' => 'Výzva k zaplacení zálohy', 'zaplaceno' => 'Záloha přijata', 'propadla' => 'Rezervace propadla', 'zruseno' => 'Rezervace zrušena',
  'predPrijezdem' => 'Den před příjezdem', 'plavba' => 'Ráno v den plavby', 'recenze' => 'Prosba o recenzi', 'pripominka' => 'Připomínka zálohy', 'pripFaktura' => 'Připomínka splatnosti faktury', 'kemp' => 'Upozornění pro kemp', 'stornoKemp' => 'Host zrušil rezervaci']; }

/* odpověď prohlížeči hned, e-maily až potom (host nečeká na SMTP a zavření stránky odeslání nezastaví) */
function kk_out_a_pak($data, $pak) {
  ignore_user_abort(true);
  if (function_exists('fastcgi_finish_request')) {
    http_response_code(200); header('Content-Type: application/json; charset=utf-8'); header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if (session_status() === PHP_SESSION_ACTIVE) session_write_close();
    fastcgi_finish_request();
    try { $pak(); } catch (Throwable $e) { error_log('KK po odpovědi: ' . $e->getMessage()); }
    exit;
  }
  try { $pak(); } catch (Throwable $e) { error_log('KK po odpovědi: ' . $e->getMessage()); }
  kk_out($data);
}

/* ---------------- automatické e-maily (cron) ----------------
   Dřív je posílala jen otevřená administrace (S.autoMaily v js/server.js). Stejná pravidla:
   den před příjezdem (od 10:00), ráno v den plavby (7–15 h), recenze po odjezdu (od 11:00),
   propadlá rezervace, nově připomínka zálohy a splatnosti faktury (od 9:00)
   a dohnání e-mailů k webovým rezervacím, které se napoprvé nepodařilo odeslat. */
function kk_auto_maily($limit = 20) {
  $db = kk_db(); $n = kk_rnast(); $am = (array) ($n['autoMail'] ?? []); $zap = function ($k) use ($am) { return ($am[$k] ?? true) !== false; };
  $h = (int) date('G'); $dnes = date('Y-m-d'); $zitra = date('Y-m-d', strtotime('+1 day')); $pred4 = date('Y-m-d', strtotime('-4 days'));
  $fronta = []; $pripZal = [];
  $s = $db->prepare("SELECT data FROM kk_rezervace WHERE smazano = 0 AND (`do` IS NULL OR `do` >= ?) "); $s->execute([date('Y-m-d', strtotime('-5 days'))]);
  $prijato = function_exists('kk_platby_prijato') ? 'kk_platby_prijato' : null;
  foreach ($s->fetchAll() as $x) {
    $r = kk_rez_cis(json_decode($x['data'], true)); if (!$r || empty($r['id'])) continue;
    $m = kk_maily($r); $st = $r['stav'] ?? ''; $dl = (array) ($r['dalsi'] ?? []);
    $ub = !empty($r['mista']) || kk_n($dl['stan'] ?? 0) || kk_n($dl['karavan'] ?? 0); $pl = (array) ($r['platba'] ?? []); $chci = [];
    if (!empty($r['email']) && empty($r['spoj'])) {
      if ($zap('predPrijezdem') && empty($m['predPrijezdem']) && $st === 'pot' && $ub && ($r['od'] ?? '') === $zitra && $h >= 10) $chci[] = 'predPrijezdem';
      if ($zap('plavba') && empty($m['plavba']) && ($st === 'pot' || $st === 'uby') && !empty($r['lode']) && kk_m_lode_pocet($r['lode']) && ($r['lode']['den'] ?? '') === $dnes && $h >= 7 && $h < 15) $chci[] = 'plavba';
      $ph = (array) (array_slice((array) ($r['hist'] ?? []), -1)[0] ?? []);
      if ($st === 'zru' && empty($m['propadla']) && strpos((string) ($ph['co'] ?? ''), 'Propadla') === 0 && kk_ms() - (int) ($ph['t'] ?? 0) < 3 * 864e5) $chci[] = 'propadla';
      if ($zap('recenze') && empty($m['recenze']) && !empty($n['recenzeUrl']) && !empty($r['do']) && $r['do'] < $dnes && $r['do'] > $pred4 && $h >= 11 && in_array($st, ['odj', 'uby', 'pot'], true)) $chci[] = 'recenze';
      if ($zap('pripominka') && empty($m['pripominka']) && $st === 'pop' && ($pl['stav'] ?? '') === 'ceka' && kk_n($pl['zaloha'] ?? 0) > 0 && ($pl['splatnost'] ?? '') === $zitra && $h >= 9
          && kk_ms() - (int) ($r['vytvoreno'] ?? 0) > 864e5 && (!$prijato || $prijato($r['id']) < kk_n($pl['zaloha']))) $chci[] = 'pripominka';
      /* webová rezervace bez potvrzení (odeslání napoprvé selhalo) – dohnat do 2 dnů */
      if (($r['zdroj'] ?? '') === 'web' && kk_ms() - (int) ($r['vytvoreno'] ?? 0) < 2 * 864e5 && kk_ms() - (int) ($r['vytvoreno'] ?? 0) > 120000 && in_array($st, ['pop', 'pot'], true)
          && empty($m['poptavka']) && empty($m['rezervace']) && empty($m['zaloha'])) $chci[] = kk_n($pl['zaloha'] ?? 0) > 0 ? 'zaloha' : ($st === 'pot' ? 'rezervace' : 'poptavka');
    }
    if (($r['zdroj'] ?? '') === 'web' && empty($r['spoj']) && empty($m['kemp']) && in_array($st, ['pop', 'pot'], true) && kk_ms() - (int) ($r['vytvoreno'] ?? 0) < 2 * 864e5 && kk_ms() - (int) ($r['vytvoreno'] ?? 0) > 120000) $chci[] = 'kemp';
    if ($chci) $fronta[] = [$r['id'], $chci, []];
    if (!empty($m['pripominka']) || in_array('pripominka', $chci, true)) $pripZal[$r['id']] = true; /* záloha už připomenuta (nebo se teď připomíná) */
  }
  /* faktury: den před splatností, když ještě nejsou zaplacené (ne zkušební) */
  if ($zap('pripFaktura') && $h >= 9) {
    try {
      $F = $db->query("SELECT cislo, rez_id, data FROM kk_faktury WHERE demo = 0")->fetchAll(); $opravene = [];
      foreach ($F as $f) { $d = json_decode($f['data'], true) ?: []; if (!empty($d['opravuje'])) $opravene[$d['opravuje']] = 1; }
      foreach ($F as $f) {
        $d = json_decode($f['data'], true) ?: []; if (($d['splatnost'] ?? '') !== $zitra || isset($opravene[$f['cislo']]) || !empty($d['storno'])) continue;
        /* zálohová faktura = totéž co záloha: když se připomíná (nebo už byla připomenutá) záloha, druhý e-mail hostovi neposílat */
        if (($d['typ'] ?? '') === 'zal' && isset($pripZal[$f['rez_id']])) continue;
        $cel = kk_n($d['celkem'] ?? 0); if ($cel <= 0) continue;
        if ($prijato && $prijato($f['rez_id']) >= $cel) continue;
        $fronta[] = [$f['rez_id'], ['pripFaktura:' . $f['cislo']], ['_faktura' => ['cislo' => $f['cislo'], 'castka' => $cel, 'splatnost' => $d['splatnost']]]];
      }
    } catch (PDOException $e) { /* tabulka faktur ještě neexistuje */ }
  }
  $o = ['odeslano' => 0, 'chyby' => 0]; $poslano = 0;
  foreach ($fronta as $q) {
    if ($poslano >= $limit) { $o['zbyva'] = true; break; }
    foreach (kk_posli_maily_rez($q[0], $q[1], 'Systém', $q[2]) as $d => $x) {
      if (!empty($x['ok']) && empty($x['uz'])) { $o['odeslano']++; $poslano++; $o['druhy'][] = $d; } elseif (isset($x['chyba'])) $o['chyby']++;
    }
  }
  return $o;
}

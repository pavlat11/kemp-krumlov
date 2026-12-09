<?php
/* =====================================================================
   Kemp Krumlov – QR kód (QR platba SPAYD v e-mailech) bez dalších knihoven.
   Bajtový režim, oprava chyb M, verze 1–15 (do ~410 bajtů), výstup PNG.
   Stejný druh kódu, jaký dřív kreslil prohlížeč (js/vendor/qrcode.js).
   ===================================================================== */
if (!defined('KK_API')) { http_response_code(403); exit; }

/* verze => [EC kódových slov na blok, [[počet bloků, datových slov v bloku], …]] – úroveň M */
const KK_QR_M = [
  1 => [10, [[1, 16]]], 2 => [16, [[1, 28]]], 3 => [26, [[1, 44]]], 4 => [18, [[2, 32]]], 5 => [24, [[2, 43]]],
  6 => [16, [[4, 27]]], 7 => [18, [[4, 31]]], 8 => [22, [[2, 38], [2, 39]]], 9 => [22, [[3, 36], [2, 37]]],
  10 => [26, [[4, 43], [1, 44]]], 11 => [30, [[1, 50], [4, 51]]], 12 => [22, [[6, 36], [2, 37]]],
  13 => [22, [[8, 37], [1, 38]]], 14 => [24, [[4, 40], [5, 41]]], 15 => [24, [[5, 41], [5, 42]]]];
const KK_QR_ALIGN = [2 => [6, 18], 3 => [6, 22], 4 => [6, 26], 5 => [6, 30], 6 => [6, 34], 7 => [6, 22, 38], 8 => [6, 24, 42],
  9 => [6, 26, 46], 10 => [6, 28, 50], 11 => [6, 30, 54], 12 => [6, 32, 58], 13 => [6, 34, 62], 14 => [6, 26, 46, 66], 15 => [6, 26, 48, 70]];

function kk_qr_gf() {
  static $T = null; if ($T) return $T;
  $exp = array_fill(0, 512, 0); $log = array_fill(0, 256, 0); $x = 1;
  for ($i = 0; $i < 255; $i++) { $exp[$i] = $x; $log[$x] = $i; $x <<= 1; if ($x & 0x100) $x ^= 0x11D; }
  for ($i = 255; $i < 512; $i++) $exp[$i] = $exp[$i - 255];
  return $T = [$exp, $log];
}
function kk_qr_ec($data, $n) {
  list($exp, $log) = kk_qr_gf();
  $g = [1];
  for ($i = 0; $i < $n; $i++) { /* g *= (x - α^i) */
    $ng = array_fill(0, count($g) + 1, 0);
    foreach ($g as $j => $c) { $ng[$j] ^= $c; if ($c) $ng[$j + 1] ^= $exp[$log[$c] + $i]; }
    $g = $ng;
  }
  $r = array_merge($data, array_fill(0, $n, 0));
  for ($i = 0; $i < count($data); $i++) {
    $c = $r[$i]; if (!$c) continue;
    for ($j = 1; $j <= $n; $j++) if ($g[$j]) $r[$i + $j] ^= $exp[$log[$g[$j]] + $log[$c]];
  }
  return array_slice($r, count($data));
}
function kk_qr_bch($v, $g) { $d = 0; for ($t = $g; $t; $t >>= 1) $d++; $v <<= $d - 1; $x = $v;
  while (true) { $l = 0; for ($t = $x; $t; $t >>= 1) $l++; if ($l < $d) break; $x ^= $g << ($l - $d); } return $v | $x; }
function kk_qr_maska($m, $r, $c) {
  switch ($m) {
    case 0: return ($r + $c) % 2 === 0; case 1: return $r % 2 === 0; case 2: return $c % 3 === 0; case 3: return ($r + $c) % 3 === 0;
    case 4: return (intdiv($r, 2) + intdiv($c, 3)) % 2 === 0; case 5: return ($r * $c) % 2 + ($r * $c) % 3 === 0;
    case 6: return (($r * $c) % 2 + ($r * $c) % 3) % 2 === 0; default: return (($r + $c) % 2 + ($r * $c) % 3) % 2 === 0;
  }
}
/* matice modulů (true = tmavý) */
function kk_qr_matice($text) {
  $b = array_values(unpack('C*', $text) ?: []); $len = count($b);
  $ver = 0;
  foreach (KK_QR_M as $v => $x) { $cap = 0; foreach ($x[1] as $g) $cap += $g[0] * $g[1]; if (4 + ($v < 10 ? 8 : 16) + 8 * $len <= 8 * $cap) { $ver = $v; break; } }
  if (!$ver) throw new Exception('Text je pro QR kód moc dlouhý.');
  list($ecn, $sk) = KK_QR_M[$ver]; $cap = 0; foreach ($sk as $g) $cap += $g[0] * $g[1];
  /* bity: režim 0100, délka, data, ukončení, výplň */
  $bits = '0100' . str_pad(decbin($len), $ver < 10 ? 8 : 16, '0', STR_PAD_LEFT);
  foreach ($b as $x) $bits .= str_pad(decbin($x), 8, '0', STR_PAD_LEFT);
  $bits .= str_repeat('0', min(4, 8 * $cap - strlen($bits)));
  if (strlen($bits) % 8) $bits .= str_repeat('0', 8 - strlen($bits) % 8);
  $cw = []; foreach (str_split($bits, 8) as $x) $cw[] = bindec($x);
  for ($i = 0; count($cw) < $cap; $i++) $cw[] = $i % 2 ? 0x11 : 0xEC;
  /* bloky a prokládání */
  $bl = []; $p = 0;
  foreach ($sk as $g) for ($i = 0; $i < $g[0]; $i++) { $d = array_slice($cw, $p, $g[1]); $p += $g[1]; $bl[] = [$d, kk_qr_ec($d, $ecn)]; }
  $fin = []; $maxd = 0; foreach ($bl as $x) $maxd = max($maxd, count($x[0]));
  for ($i = 0; $i < $maxd; $i++) foreach ($bl as $x) if (isset($x[0][$i])) $fin[] = $x[0][$i];
  for ($i = 0; $i < $ecn; $i++) foreach ($bl as $x) $fin[] = $x[1][$i];
  $n = 4 * $ver + 17;
  $best = null; $bestP = PHP_INT_MAX;
  for ($m = 0; $m < 8; $m++) {
    $M = kk_qr_kostra($ver, $n, $m);
    /* data cikcak zdola zprava, sloupec 6 (časování) se přeskočí */
    $inc = -1; $row = $n - 1; $bit = 7; $bi = 0;
    for ($col = $n - 1; $col > 0; $col -= 2) {
      if ($col === 6) $col--;
      while (true) {
        for ($c = 0; $c < 2; $c++) if ($M[$row][$col - $c] === null) {
          $dark = $bi < count($fin) && (($fin[$bi] >> $bit) & 1) === 1;
          if (kk_qr_maska($m, $row, $col - $c)) $dark = !$dark;
          $M[$row][$col - $c] = $dark; if (--$bit < 0) { $bi++; $bit = 7; }
        }
        $row += $inc;
        if ($row < 0 || $row >= $n) { $row -= $inc; $inc = -$inc; break; }
      }
    }
    $pen = kk_qr_penale($M, $n);
    if ($pen < $bestP) { $bestP = $pen; $best = $M; }
  }
  return $best;
}
function kk_qr_kostra($ver, $n, $mask) {
  $M = array_fill(0, $n, array_fill(0, $n, null));
  foreach ([[0, 0], [$n - 7, 0], [0, $n - 7]] as $f) for ($r = -1; $r <= 7; $r++) for ($c = -1; $c <= 7; $c++) {
    $y = $f[0] + $r; $x = $f[1] + $c; if ($y < 0 || $y >= $n || $x < 0 || $x >= $n) continue;
    $M[$y][$x] = ($r >= 0 && $r <= 6 && ($c === 0 || $c === 6)) || ($c >= 0 && $c <= 6 && ($r === 0 || $r === 6)) || ($r >= 2 && $r <= 4 && $c >= 2 && $c <= 4);
  }
  foreach (KK_QR_ALIGN[$ver] ?? [] as $ay) foreach (KK_QR_ALIGN[$ver] as $ax) {
    if ($M[$ay][$ax] !== null) continue;
    for ($r = -2; $r <= 2; $r++) for ($c = -2; $c <= 2; $c++) $M[$ay + $r][$ax + $c] = abs($r) === 2 || abs($c) === 2 || ($r === 0 && $c === 0);
  }
  for ($i = 8; $i < $n - 8; $i++) { if ($M[$i][6] === null) $M[$i][6] = $i % 2 === 0; if ($M[6][$i] === null) $M[6][$i] = $i % 2 === 0; }
  /* formát: úroveň M = 00 */
  $f = kk_qr_bch((0 << 3) | $mask, 0x537) ^ 0x5412;
  for ($i = 0; $i < 15; $i++) {
    $v = (($f >> $i) & 1) === 1;
    if ($i < 6) $M[$i][8] = $v; elseif ($i < 8) $M[$i + 1][8] = $v; else $M[$n - 15 + $i][8] = $v;
    if ($i < 8) $M[8][$n - $i - 1] = $v; elseif ($i < 9) $M[8][15 - $i] = $v; else $M[8][15 - $i - 1] = $v;
  }
  $M[$n - 8][8] = true;
  if ($ver >= 7) {
    $vb = kk_qr_bch($ver, 0x1F25);
    for ($i = 0; $i < 18; $i++) { $v = (($vb >> $i) & 1) === 1; $M[intdiv($i, 3)][$i % 3 + $n - 11] = $v; $M[$i % 3 + $n - 11][intdiv($i, 3)] = $v; }
  }
  return $M;
}
function kk_qr_penale($M, $n) {
  $p = 0; $tm = 0;
  for ($r = 0; $r < $n; $r++) for ($c = 0; $c < $n; $c++) {
    if ($M[$r][$c]) $tm++;
    if ($r < $n - 1 && $c < $n - 1) { $s = $M[$r][$c]; if ($M[$r + 1][$c] === $s && $M[$r][$c + 1] === $s && $M[$r + 1][$c + 1] === $s) $p += 3; }
  }
  for ($d = 0; $d < 2; $d++) for ($a = 0; $a < $n; $a++) {
    $run = 1; $line = '';
    for ($b = 0; $b < $n; $b++) { $v = $d ? $M[$b][$a] : $M[$a][$b]; $line .= $v ? '1' : '0';
      if ($b && $v === ($d ? $M[$b - 1][$a] : $M[$a][$b - 1])) $run++; else { if ($run >= 5) $p += $run - 2; $run = 1; } }
    if ($run >= 5) $p += $run - 2;
    $p += 40 * (substr_count($line, '10111010000') + substr_count($line, '00001011101'));
  }
  $p += 10 * intdiv(abs(intdiv(100 * $tm, $n * $n) - 50), 5);
  return $p;
}
/* PNG (šedá 8 bit) – $mod px na modul, $okraj modulů kolem */
function kk_qr_png($text, $mod = 6, $okraj = 3) {
  $M = kk_qr_matice($text); $n = count($M); $w = ($n + 2 * $okraj) * $mod;
  $raw = '';
  for ($y = 0; $y < $w; $y++) {
    $r = intdiv($y, $mod) - $okraj; $line = "\0";
    for ($x = 0; $x < $w; $x++) { $c = intdiv($x, $mod) - $okraj; $line .= ($r >= 0 && $r < $n && $c >= 0 && $c < $n && $M[$r][$c]) ? "\0" : "\xFF"; }
    $raw .= $line;
  }
  $ch = function ($t, $d) { return pack('N', strlen($d)) . $t . $d . pack('N', crc32($t . $d)); };
  return "\x89PNG\r\n\x1a\n" . $ch('IHDR', pack('NNCCCCC', $w, $w, 8, 0, 0, 0, 0)) . $ch('IDAT', gzcompress($raw, 9)) . $ch('IEND', '');
}

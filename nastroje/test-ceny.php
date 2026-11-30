<?php
/* pomocník pro nastroje/test-ceny.js: spočítá ceny rezervací přes api/cena.php bez databáze (ceník výchozí) */
define('KK_API', 1);
$NAST = [];
function kk_kv($k, $v = null) { global $NAST; return $k === 'rez.nast' ? $NAST : $v; }
function kk_datum($s) { return is_string($s) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $s) ? $s : null; }
require $argv[1] . '/cena.php';
$in = json_decode(file_get_contents($argv[2]), true); $NAST = $in['nast'];
echo json_encode(array_map('kk_cena_rez', $in['rez']));

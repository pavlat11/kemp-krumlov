<?php
/* Kemp Krumlov – rozšifrování zálohy databáze (soubor kk-….sql.gz.enc z Nastavení → Záloha).
   php nastroje/zaloha-rozsifruj.php kemp-krumlov-kk-2026-12-20-0300.sql.gz.enc zaloha-soukromy.pem
   Vznikne stejnojmenný soubor bez .enc (běžná záloha .sql.gz). */
if ($argc < 3) { fwrite(STDERR, "Použití: php zaloha-rozsifruj.php <záloha.sql.gz.enc> <zaloha-soukromy.pem>\n"); exit(1); }
$d = file_get_contents($argv[1]);
if ($d === false || substr($d, 0, 4) !== 'KKZ1') { fwrite(STDERR, "Soubor není šifrovaná záloha Kempu Krumlov.\n"); exit(1); }
$n = unpack('n', substr($d, 4, 2))[1];
$ek = substr($d, 6, $n); $iv = substr($d, 6 + $n, 16); $sif = substr($d, 22 + $n);
$pk = openssl_pkey_get_private(file_get_contents($argv[2]));
if (!$pk || !openssl_open($sif, $ven, $ek, $pk, 'aes-256-cbc', $iv)) { fwrite(STDERR, "Rozšifrování selhalo (jiný klíč?).\n"); exit(1); }
$cil = preg_replace('/\.enc$/', '', $argv[1]);
file_put_contents($cil, $ven);
echo "Hotovo: $cil\n";

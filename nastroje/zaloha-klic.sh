#!/bin/bash
# Kemp Krumlov – klíče pro šifrování záloh databáze (audit N11). Spustit jednou na vlastním počítači:
#   bash nastroje/zaloha-klic.sh
# Vytvoří zaloha-soukromy.pem (NIKAM nenahrávat, uložit bezpečně – bez něj zálohu nikdo neotevře)
# a vypíše řádek ZALOHA_VEREJNY_KLIC=… pro .env na serveru (secret ENV_FILE).
set -e
[ -f zaloha-soukromy.pem ] && { echo "zaloha-soukromy.pem už existuje – nepřepisuji."; exit 1; }
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out zaloha-soukromy.pem
chmod 600 zaloha-soukromy.pem
echo "ZALOHA_VEREJNY_KLIC=\"$(openssl pkey -in zaloha-soukromy.pem -pubout | awk '{printf "%s\\n", $0}')\""

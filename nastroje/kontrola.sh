#!/bin/bash
# Kontrola před nasazením (GitHub Actions, dá se spustit i doma): bash nastroje/kontrola.sh
# Když něco selže, web se nenahraje – rozbitý PHP nebo JavaScript se tak nedostane na server.
set -u; chyb=0
echo "== PHP: kontrola syntaxe"
for f in $(git ls-files '*.php'); do php -l "$f" >/dev/null 2>/tmp/kk-lint || { cat /tmp/kk-lint; chyb=1; }; done
echo "== JavaScript: kontrola syntaxe"
for f in $(git ls-files '*.js' | grep -v -E 'vendor/|\.min\.js$'); do
  if head -c 4000 "$f" | grep -q -E '^\s*(import|export) '; then node --check --input-type=module < "$f" 2>/tmp/kk-lint || { echo "$f"; cat /tmp/kk-lint; chyb=1; }
  else node --check "$f" 2>/tmp/kk-lint || { cat /tmp/kk-lint; chyb=1; }; fi
done
echo "== Cena rezervace: prohlížeč = server"
node nastroje/test-ceny.js || chyb=1
[ -f test/js/cenik.js ] && { node nastroje/test-ceny.js test || chyb=1; }
echo "== Šablony e-mailů pro server"
[ -f api/sablony-vychozi.json ] && { node nastroje/sablony-export.js --kontrola || chyb=1; }
[ -f test/api/sablony-vychozi.json ] && { node nastroje/sablony-export.js test --kontrola || chyb=1; }
echo "== Docházka: časy v polích <input type=time> musí být HH:MM"
for f in test/admin/dochazka.js admin/dochazka.js; do
  [ -f "$f" ] || continue
  if grep -nE "type=\"time\"[^>]*value=\"'\+[^']*[^a-zA-Z]cas\(" "$f"; then echo "$f: do pole s časem patří casIn() (7:05 → 07:05), ne cas()"; chyb=1; fi
done
[ $chyb = 0 ] && echo "Vše v pořádku." || echo "KONTROLA SELHALA – web se nenahraje."
exit $chyb

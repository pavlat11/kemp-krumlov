# Kemp Krumlov – web, rezervace a administrace

Web kempu (CZ/EN/DE), rezervace, administrace (rezervace, ubytování, půjčovna lodí, doprava, platby a faktury, docházka obsluhy) a píchačka na recepci.
Serverová část je PHP 8 + MariaDB (`api/`), hesla a přístupy leží mimo web v `private/.env` (vzor `.env.example`).

## Nasazení na ostrý web

Každý push do větve `main` se sám nahraje na hosting (GitHub Actions → *Deploy na FTP*):

1. **Testy** (`.github/workflows/testy.yml`): kontrola syntaxe PHP/JS, shoda ceny prohlížeč = server, šablony e-mailů a test API proti prázdné databázi (`nastroje/test-api.js`). Když neprojdou, nic se nenahraje.
2. **EN/DE stránky** `/en/` a `/de/` se vytvoří z `index.html` (`nastroje/jazykove-stranky.js`).
3. **FTP** nahraje změněné soubory do `www/` na WEDOSu. Soubory, které z repozitáře zmizely, smaže i na serveru (např. dřívější složku `www/test/`).
4. **`.env`** se ze secretu `ENV_FILE` uloží mimo web do `private/.env`.

Potřebné secrets (GitHub → Settings → Secrets and variables → Actions): `FTP_SERVER`, `FTP_USERNAME`, `FTP_PASSWORD`, nepovinně `FTP_SERVER_DIR` (výchozí `www/`) a `ENV_FILE` (celý obsah `.env` – musí obsahovat `APP_URL=https://www.kemp-krumlov.cz`, přístupy k databázi a e-mailu a `CRON_KEY`).

### Jednou po prvním nasazení

- **Cron na WEDOSu** (doporučeno): každou hodinu `https://www.kemp-krumlov.cz/api/?a=cron&klic=<CRON_KEY>` – stav vody, rušení propadlých záloh, automatické e-maily, noční záloha databáze. Bez cronu úlohy spouští web sám při návštěvě (nejvýš jednou za hodinu).
- **Databáze se nemění ručně**: nové tabulky (platby, faktury, docházka) se vytvoří samy při prvním použití, nic stávajícího se nemaže.
- **Platby** při prvním otevření převezmou stav z rezervací: u každé rezervace označené „Záloha zaplacena“ / „Zaplaceno celé“ se zapíše platba ve stejné výši. Pohyby a faktury z dřívějšího zkoušení se při tom smažou.
- V administraci zkontrolujte: Nastavení → E-maily → *Poslat zkušební e-mail*, Platby → Nastavení a banka → údaje na faktuře a číselná řada.
- Kdo byl přihlášený do zkušební verze na `/test/`, přihlásí se znovu na `/admin/`.

### Zkušební data

Nastavení → **Zkušební data** → *Nahrát zkušební data* nahraje najednou ukázkový provoz: rezervace kolem dnešního dne, platby a faktury, docházku (lidé, směny, rozpis, žádosti, volno, výměny). Hosté na webu je nevidí, nebrání skutečným rezervacím a nechodí k nim e-maily. *Smazat zkušební data* odstraní všechno zkušební najednou, skutečná data zůstanou.

## Vývoj a testy doma

```
KK_ENV=/cesta/k/.env php -S 127.0.0.1:8080 -t .
bash nastroje/kontrola.sh
node nastroje/test-api.js http://127.0.0.1:8080/api/ admin <heslo správce>
```
Test API zakládá a maže data – spouštět jen proti lokální databázi (jinak odmítne běžet).

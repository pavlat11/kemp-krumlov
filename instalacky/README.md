# Instalačky aplikací Kemp Krumlov (Windows .exe, Android .apk)

Dvě aplikace, obě jen **načítají živý web** (dočasně http://408445.w45.wedos.ws/, než se doména kemp-krumlov.cz přepne z WordPressu – pak změnit adresy v android/app/build.gradle a windows/builder.config.js a vydat novou verzi) – úpravy webu se v nich projeví hned, bez nové instalace:

| Aplikace | Adresa | Windows | Android |
|---|---|---|---|
| Kemp Krumlov (celý systém) | www.kemp-krumlov.cz/admin/ | KempKrumlov-Windows.exe | KempKrumlov-Android.apk |
| Docházka (píchačka) | www.kemp-krumlov.cz/dochazka/ | Dochazka-Windows.exe | Dochazka-Android.apk |

Ke stažení vždy poslední verze: `https://github.com/pavlat11/kemp-krumlov/releases/latest/download/<soubor>`
(odkazy jsou v administraci v Nastavení → Aplikace).

- `windows/` – Electron (main.js), instalačka NSIS přes electron-builder (`KK_APP=system|dochazka npm run build`).
- `android/` – nativní WebView (MainActivity.java), dvě varianty `system` a `dochazka`.
- Sestavuje workflow `.github/workflows/instalacky.yml`: u pull requestu jen artefakty, po sloučení do main vydá GitHub Release.
- Web pozná aplikaci podle `KempKrumlovApp/` v User-Agent (js/aplikace.js → `KKA.vlastni`).
- Podpis Androidu: secrets `ANDROID_KEYSTORE_B64` a `ANDROID_KEYSTORE_HESLO`. Klíč se nesmí ztratit ani změnit,
  jinak novou verzi nepůjde nainstalovat přes starou.
- Windows instalačka není podepsaná certifikátem → při prvním spuštění „Systém Windows ochránil váš počítač“ → Další informace → Přesto spustit.
- Složka `instalacky/` se na FTP nenahrává.

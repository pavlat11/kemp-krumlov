// Nastavení instalačky pro Windows (electron-builder).
// KK_APP=system (výchozí) → „Kemp Krumlov“ (celý systém, admin/), KK_APP=dochazka → „Docházka“ (píchačka).
'use strict';
// Dočasně (než se doména kemp-krumlov.cz přepne z WordPressu) míří na dočasnou adresu WEDOS.
const APP = {
  system: { id: 'cz.kempkrumlov.system', nazev: 'Kemp Krumlov', soubor: 'KempKrumlov-Windows', url: 'http://408445.w45.wedos.ws/admin/', ikona: 'ikona-system.png' },
  dochazka: { id: 'cz.kempkrumlov.dochazka', nazev: 'Docházka Kemp Krumlov', soubor: 'Dochazka-Windows', url: 'http://408445.w45.wedos.ws/dochazka/', ikona: 'ikona-dochazka.png' }
};
const a = APP[process.env.KK_APP || 'system'];
if (!a) throw new Error('Neznámá aplikace KK_APP=' + process.env.KK_APP);

module.exports = {
  appId: a.id,
  productName: a.nazev,
  copyright: 'Kemp Krumlov',
  // údaje pro main.js (adresa, název) se zapíšou do package.json uvnitř aplikace
  extraMetadata: {
    name: a.id.replace(/\./g, '-'),
    productName: a.nazev,
    kk: { url: a.url, nazev: a.nazev }
  },
  directories: { output: 'dist' },
  files: ['main.js', 'package.json', a.ikona],
  extraResources: [],
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    icon: a.ikona,
    artifactName: a.soubor + '.${ext}'
  },
  nsis: {
    oneClick: false,
    perMachine: false,
    allowToChangeInstallationDirectory: false,
    createDesktopShortcut: 'always',
    createStartMenuShortcut: true,
    shortcutName: a.nazev,
    uninstallDisplayName: a.nazev,
    runAfterFinish: true,
    deleteAppDataOnUninstall: false,
    installerLanguages: ['cs_CZ'],
    language: '1029'
  },
  publish: null
};

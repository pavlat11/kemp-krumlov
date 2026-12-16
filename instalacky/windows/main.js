/* =====================================================================
   Kemp Krumlov – aplikace pro Windows (Electron).
   Jen obal kolem živého webu: vše, co se změní na webu, se v aplikaci
   projeví hned, bez nové instalace. Adresu a název bere z package.json
   (pole „kk“, zapisuje ho builder.config.js podle KK_APP).
   - odkazy mimo kemp-krumlov.cz otevře ve výchozím prohlížeči,
   - nová okna (window.open, target=_blank) z kempu otevře jako další okno aplikace,
   - tisk a stahování jako v Chrome (okno tisku, okno Uložit jako),
   - pravé tlačítko myši: Kopírovat / Vložit…,
   - F5 / Ctrl+R obnovit, Ctrl + / − / 0 velikost, Alt+← zpět, F11 celá obrazovka,
   - bez internetu srozumitelná stránka s tlačítkem Zkusit znovu,
   - pamatuje si velikost a polohu okna.
   Web aplikaci pozná podle „KempKrumlovApp“ v User-Agent.
   ===================================================================== */
'use strict';
const { app, BrowserWindow, Menu, shell, session } = require('electron');
const path = require('path');
const fs = require('fs');
const pkg = require('./package.json');

const KK = pkg.kk || { url: 'https://www.kemp-krumlov.cz/admin/', nazev: 'Kemp Krumlov' };
const DOMENA = 'kemp-krumlov.cz';
const DOCASNA = '408445.w45.wedos.ws';  // dočasná adresa WEDOS (než se přepne doména)
// vlastní složka dat podle ASCII názvu (s diakritikou v názvu Electron složku neurčí správně);
// každá aplikace (celý systém / Docházka) má svou, takže se navzájem nepřepisují
// dočasná adresa je jen http – ať se v ní chová jako zabezpečená (service worker, schránka…)
app.commandLine.appendSwitch('unsafely-treat-insecure-origin-as-secure', 'http://' + DOCASNA);
app.setPath('userData', path.join(app.getPath('appData'), pkg.name || 'kemp-krumlov-aplikace'));
const IKONA = path.join(__dirname, fs.existsSync(path.join(__dirname, 'ikona-dochazka.png')) ? 'ikona-dochazka.png' : 'ikona-system.png');

function nasDomena(u) {
  try {
    const x = new URL(u);
    return (x.protocol === 'https:' || x.protocol === 'http:') && (x.hostname === DOMENA || x.hostname.endsWith('.' + DOMENA) || x.hostname === DOCASNA);
  } catch (e) { return false; }
}
function venku(u) {
  try {
    const p = new URL(u).protocol;
    if (['http:', 'https:', 'mailto:', 'tel:'].includes(p)) shell.openExternal(u);
  } catch (e) { /* neplatný odkaz */ }
}

/* poloha a velikost okna */
const STAV = path.join(app.getPath('userData'), 'okno.json');
function nactiStav() { try { return JSON.parse(fs.readFileSync(STAV, 'utf8')); } catch (e) { return { width: 1280, height: 860 }; } }
function ulozStav(w) {
  try {
    if (w.isDestroyed()) return;
    const b = w.getNormalBounds();
    fs.writeFileSync(STAV, JSON.stringify({ x: b.x, y: b.y, width: b.width, height: b.height, max: w.isMaximized() }));
  } catch (e) { /* nevadí */ }
}

function offline(url) {
  const h = '<!doctype html><html lang="cs"><meta charset="utf-8"><title>Bez připojení</title>' +
    '<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0f2219;color:#fff;font:16px/1.5 Segoe UI,system-ui,sans-serif;text-align:center">' +
    '<div style="padding:24px;max-width:460px"><div style="font-size:48px">📶</div><h1 style="font-size:24px;margin:12px 0">Nejste připojeni k internetu</h1>' +
    '<p style="opacity:.8;margin:0 0 20px">Aplikace potřebuje internet. Zkontrolujte připojení a zkuste to znovu.</p>' +
    '<a href="' + String(url).replace(/[<>"']/g, '') + '" style="display:inline-block;padding:12px 26px;border-radius:12px;background:#f4a64a;color:#0f2219;font-weight:700;text-decoration:none">Zkusit znovu</a></div></body></html>';
  return 'data:text/html;charset=utf-8,' + encodeURIComponent(h);
}

/* společné chování pro hlavní i další okna */
function pripoj(w) {
  const wc = w.webContents;

  wc.setWindowOpenHandler(({ url }) => {
    if (url === 'about:blank' || url === '' || nasDomena(url) || url.startsWith('blob:')) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: { autoHideMenuBar: true, icon: IKONA, backgroundColor: '#ffffff', width: 1000, height: 800, webPreferences: { plugins: true, spellcheck: true } }
      };
    }
    venku(url);
    return { action: 'deny' };
  });
  wc.on('did-create-window', (nove) => pripoj(nove));

  wc.on('will-navigate', (e, url) => {
    if (nasDomena(url) || url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('about:')) return;
    e.preventDefault();
    venku(url);
  });

  wc.on('did-fail-load', (e, kod, popis, url, hlavni) => {
    if (!hlavni || kod === -3) return;  // -3 = přerušeno (např. novým načtením)
    wc.loadURL(offline(url || KK.url));
  });

  wc.on('before-input-event', (e, v) => {
    if (v.type !== 'keyDown') return;
    const ctrl = v.control || v.meta;
    const k = (v.key || '').toLowerCase();
    let hotovo = true;
    if (k === 'f5' || (ctrl && k === 'r')) { if (v.shift) wc.reloadIgnoringCache(); else wc.reload(); }
    else if (ctrl && (k === '+' || k === '=')) wc.setZoomLevel(Math.min(wc.getZoomLevel() + 0.5, 5));
    else if (ctrl && k === '-') wc.setZoomLevel(Math.max(wc.getZoomLevel() - 0.5, -3));
    else if (ctrl && k === '0') wc.setZoomLevel(0);
    else if (v.alt && k === 'arrowleft') { if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); }
    else if (v.alt && k === 'arrowright') { if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward(); }
    else if (k === 'f11') w.setFullScreen(!w.isFullScreen());
    else if (ctrl && k === 'p') wc.print();
    else if (ctrl && k === 'w' && w !== hlavni) w.close();
    else hotovo = false;
    if (hotovo) e.preventDefault();
  });

  /* pravé tlačítko myši */
  wc.on('context-menu', (e, p) => {
    const f = p.editFlags || {};
    const m = [];
    if (p.misspelledWord && p.dictionarySuggestions && p.dictionarySuggestions.length) {
      p.dictionarySuggestions.slice(0, 4).forEach((s) => m.push({ label: s, click: () => wc.replaceMisspelling(s) }));
      m.push({ type: 'separator' });
    }
    if (p.isEditable) {
      m.push({ label: 'Zpět', role: 'undo', enabled: f.canUndo }, { type: 'separator' },
        { label: 'Vyjmout', role: 'cut', enabled: f.canCut },
        { label: 'Kopírovat', role: 'copy', enabled: f.canCopy },
        { label: 'Vložit', role: 'paste', enabled: f.canPaste },
        { type: 'separator' }, { label: 'Vybrat vše', role: 'selectAll' });
    } else if (p.selectionText && p.selectionText.trim()) {
      m.push({ label: 'Kopírovat', role: 'copy' });
    }
    if (p.linkURL && !p.linkURL.startsWith('javascript:')) {
      if (m.length) m.push({ type: 'separator' });
      m.push({ label: 'Otevřít odkaz v prohlížeči', click: () => venku(p.linkURL) });
    }
    if (!p.isEditable) {
      if (m.length) m.push({ type: 'separator' });
      m.push({ label: 'Zpět', enabled: wc.navigationHistory.canGoBack(), click: () => wc.navigationHistory.goBack() },
        { label: 'Obnovit stránku', click: () => wc.reload() },
        { label: 'Tisk…', click: () => wc.print() });
    }
    Menu.buildFromTemplate(m).popup({ window: w });
  });
}

let hlavni = null;

function otevri() {
  const s = nactiStav();
  hlavni = new BrowserWindow({
    x: s.x, y: s.y, width: s.width || 1280, height: s.height || 860,
    minWidth: 360, minHeight: 480,
    title: KK.nazev,
    icon: IKONA,
    backgroundColor: '#0f2219',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, sandbox: true, plugins: true, spellcheck: true }
  });
  if (s.max) hlavni.maximize();
  hlavni.once('ready-to-show', () => hlavni.show());
  ['resize', 'move', 'close'].forEach((u) => hlavni.on(u, () => ulozStav(hlavni)));
  pripoj(hlavni);
  hlavni.loadURL(KK.url);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!hlavni) return;
    if (hlavni.isMinimized()) hlavni.restore();
    hlavni.focus();
  });

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    const ses = session.defaultSession;
    ses.setUserAgent(ses.getUserAgent() + ' KempKrumlovApp/' + app.getVersion() + ' (Windows; ' + (/dochazka/.test(KK.url) ? 'dochazka' : 'system') + ')');
    try { ses.setSpellCheckerLanguages(['cs']); } catch (e) { /* jazyk není k dispozici */ }
    /* oprávnění jen pro web kempu: oznámení, schránka, celá obrazovka */
    ses.setPermissionRequestHandler((wc, opr, hotovo, d) => {
      const ok = ['notifications', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen'].includes(opr);
      hotovo(ok && nasDomena((d && d.requestingUrl) || wc.getURL()));
    });
    otevri();
  });

  app.on('window-all-closed', () => app.quit());
}

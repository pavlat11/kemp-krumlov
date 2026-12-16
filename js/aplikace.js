/* =====================================================================
   Kemp Krumlov – INSTALACE JAKO APLIKACE (PWA)
   Dvě samostatné aplikace, které jdou nainstalovat vedle sebe:
   - „Kemp Krumlov“ = celý systém (admin/): po přihlášení se sama otevře jako
     administrace, nebo jako aplikace pro obsluhu (podle vzhledu uživatele),
   - „Docházka“ = píchačka (dochazka/).
   Každá má vlastní manifest s jiným id a scope, jinou ikonou a názvem.
   Instalovat jde vždy jen aplikaci té stránky, na které se stojí – proto
   Nastavení → Aplikace otevře píchačku s ?instalovat=1 a ta hned ukáže okno
   s tlačítkem instalace (vyzva()).
   - manifest.webmanifest + ikony v img/app/ (každá část má vlastní)
   - ../sw.js = service worker BEZ offline dat: nic neukládá, jen při výpadku
     internetu ukáže místo chyby prohlížeče srozumitelnou stránku
   - KKA.karta(el, {po}) vykreslí stav a tlačítko „Nainstalovat aplikaci“;
     Chrome / Edge / Android → instalační okno prohlížeče, iPhone / iPad
     (instalační okno nemají) → vlastní okno s návodem „Přidat na plochu“.
   Žádné confirm/alert – jen vlastní <dialog>.
   ===================================================================== */
(function(){
'use strict';
var esc=function(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var odlozeny=null,posl=[];
var ua=navigator.userAgent||'';
var ios=/iPad|iPhone|iPod/.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
var iosSafari=ios&&!/CriOS|FxiOS|EdgiOS|OPiOS|YaBrowser|GSA\//.test(ua);
var macSafari=!ios&&/Macintosh/.test(ua)&&/Version\/[\d.]+.*Safari/.test(ua)&&!/Chrome|Chromium|Edg\//.test(ua);
var firefox=/Firefox\//.test(ua)&&!ios;
var android=/Android/.test(ua),edge=/Edg[A]?\//.test(ua),samsung=/SamsungBrowser/.test(ua);
/* vlastní instalovaná aplikace (instalacky/ – Windows .exe, Android .apk) se hlásí v User-Agent */
var vlastni=/KempKrumlovApp\//.test(ua);
var windows=/Windows NT/.test(ua);
function spusteno(){if(vlastni)return true;try{return matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: window-controls-overlay)').matches||navigator.standalone===true}catch(e){return false}}

/* service worker – jen pro tuto část (admin/ nebo dochazka/) */
if('serviceWorker' in navigator&&location.protocol!=='file:'){
  addEventListener('load',function(){navigator.serviceWorker.register('../sw.js',{scope:'./'}).catch(function(){})});
}
addEventListener('beforeinstallprompt',function(e){e.preventDefault();odlozeny=e;oznam()});
addEventListener('appinstalled',function(){odlozeny=null;try{localStorage.setItem('kk_app_inst','1')}catch(e){}oznam('nainstalovano')});

/* stav: spusteno | lze | ios | mac | firefox | rucne */
function stav(){if(spusteno())return 'spusteno';if(odlozeny)return 'lze';if(ios)return 'ios';if(macSafari)return 'mac';if(firefox)return 'firefox';return 'rucne'}
function oznam(ud){posl=posl.filter(function(x){return document.contains(x.el)});posl.forEach(function(x){vykresli(x);if(ud&&x.o.po)x.o.po(ud)})}

var CSS='.kka{font:inherit}.kka a[data-kkst]{display:inline-flex;align-items:center;justify-content:center;text-decoration:none}.kka p{margin:0 0 12px}.kka .kka-st{font-size:13px;opacity:.8;margin:12px 0 0}'+
 '.kka-ok{display:inline-flex;align-items:center;gap:6px;font-weight:700;color:#2f6b4f}'+
 'dialog.kka-dlg{border:0;border-radius:18px;padding:22px;width:min(460px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;box-shadow:0 30px 80px -20px rgba(0,0,0,.5);color:#10241b;background:#fff;font-family:inherit}'+
 'dialog.kka-dlg::backdrop{background:rgba(10,25,18,.55)}dialog.kka-dlg h2{margin:0 0 12px;font-size:20px}'+
 '.kka-kr{list-style:none;margin:0 0 16px;padding:0;display:grid;gap:10px;counter-reset:k}'+
 '.kka-kr li{display:flex;gap:12px;align-items:flex-start;line-height:1.45;counter-increment:k}'+
 '.kka-kr li:before{content:counter(k);flex:0 0 28px;height:28px;border-radius:50%;background:#f4a64a;color:#0f2219;font-weight:800;display:grid;place-items:center}'+
 '.kka-ic{display:inline-block;vertical-align:-4px;width:20px;height:20px}'+
 '.kka-pz{font-size:13.5px;opacity:.8;margin:0 0 16px}.kka-b{display:flex;justify-content:flex-end}'+
 'dialog.kka-dlg.kka-ios{margin:16px auto auto}dialog.kka-dlg.kka-ipad{margin:96px 16px auto auto}'+
 '.kka-sip{position:fixed;left:50%;bottom:10px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:4px;color:#fff;font-weight:700;font-size:15px;text-shadow:0 1px 4px rgba(0,0,0,.6);pointer-events:none;animation:kkaSk 1s ease-in-out infinite alternate}'+
 '.kka-sip svg{width:44px;height:44px;filter:drop-shadow(0 2px 6px rgba(0,0,0,.5))}.kka-ipad .kka-sip{left:auto;right:70px;bottom:auto;top:4px;transform:none;flex-direction:column-reverse}'+
 '@keyframes kkaSk{to{margin-bottom:-8px;margin-top:8px}}@media (prefers-reduced-motion:reduce){.kka-sip{animation:none}}'+
 '.kka-hl{min-height:48px;padding:10px 22px;border-radius:12px;border:0;background:#f4a64a;color:#0f2219;font:inherit;font-weight:700;font-size:16px;cursor:pointer}'+
 '.kka-b button{min-height:44px;padding:10px 20px;border-radius:12px;border:0;background:#f4a64a;color:#0f2219;font:inherit;font-weight:700;cursor:pointer}';
function styl(){if(document.getElementById('kka-css'))return;var s=document.createElement('style');s.id='kka-css';s.textContent=CSS;document.head.appendChild(s)}

var SDILET='<svg class="kka-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
var PLUS='<svg class="kka-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';

/* vlastní okno s návodem (iPhone/iPad, Safari na Macu, ostatní) */
var ipad=ios&&!/iPhone|iPod/.test(ua);
function navod(s,nazev){styl();var d=document.createElement('dialog');d.className='kka-dlg'+(s==='ios'&&iosSafari?(ipad?' kka-ipad':' kka-ios'):'');d.setAttribute('aria-labelledby','kkah');
  var K=s==='ios'?(iosSafari?
      [(ipad?'Nahoře vpravo ťukněte na <b>Sdílet</b> '+SDILET+' (ukazuje na něj šipka).':'Dole v liště Safari ťukněte na <b>Sdílet</b> '+SDILET+' (ukazuje na něj šipka). Když tam není, ťukněte nejdřív na <b>•••</b> vpravo dole.'),'V nabídce sjeďte níž a ťukněte na <b>Přidat na plochu</b> '+PLUS+'.','Vpravo nahoře ťukněte na <b>Přidat</b>. Ikona se objeví na ploše.']:
      ['Ťukněte na <b>Sdílet</b> '+SDILET+' (v Chromu vpravo v adresním řádku).','Zvolte <b>Přidat na plochu</b> '+PLUS+'. Když tam není, otevřete tuto stránku v <b>Safari</b> a zkuste to tam.','Potvrďte <b>Přidat</b>. Ikona se objeví na ploše.'])
    :s==='mac'?['V horní liště Safari klikněte na <b>Soubor</b>.','Zvolte <b>Přidat do Docku…</b>','Potvrďte <b>Přidat</b>. Aplikace se objeví v Docku a v Launchpadu.']
    :s==='firefox'?['Firefox instalaci aplikací na počítači neumí.','Otevřete tuto stránku v <b>Chrome</b> nebo <b>Edge</b>.','Tam klikněte na <b>Nainstalovat aplikaci</b> znovu.']
    :android?(samsung?['Dole ťukněte na nabídku <b>≡</b>.','Zvolte <b>Přidat stránku do</b> → <b>Domovská obrazovka</b>.','Potvrďte <b>Přidat</b>. Ikona se objeví na ploše.']
      :['Vpravo nahoře ťukněte na <b>⋮</b>.','Zvolte <b>Přidat na plochu</b> (nebo <b>Nainstalovat aplikaci</b>) a pak <b>Nainstalovat</b>.','Potvrďte. Ikona se objeví na ploše.'])
    :edge?['Vpravo nahoře klikněte na <b>⋯</b> (Nastavení a další).','Zvolte <b>Aplikace</b> → <b>Nainstalovat tento web jako aplikaci</b>.','Klikněte na <b>Nainstalovat</b>. Aplikace se otevře v samostatném okně a přidá se do nabídky Start.']
    :['Vpravo nahoře klikněte na <b>⋮</b> (tři tečky).','Zvolte <b>Odeslat, uložit a sdílet</b> → <b>Nainstalovat stránku jako aplikaci…</b> (ve starším Chromu přímo <b>Nainstalovat aplikaci</b>).','Klikněte na <b>Nainstalovat</b>. Aplikace se otevře v samostatném okně a přidá se na plochu a do nabídky Start.'];
  d.innerHTML='<form method="dialog"><h2 id="kkah">'+(s==='ios'?(ipad?'Přidat na plochu iPadu':'Přidat na plochu iPhonu'):s==='mac'?'Přidat do Docku na Macu':'Nainstalovat aplikaci')+'</h2>'+
    (nazev?'<p class="kka-pz" style="opacity:1">Instalujete aplikaci <b>'+esc(nazev)+'</b>.</p>':'')+
    '<ol class="kka-kr">'+K.map(function(x){return '<li><span>'+x+'</span></li>'}).join('')+'</ol>'+
    (s==='rucne'?'<p class="kka-pz"><b>Už nainstalováno?</b> Když v nabídce místo instalace vidíte <b>Otevřít v aplikaci '+esc(nazev||'Kemp Krumlov')+'</b>, aplikace už v počítači je – stačí na to kliknout. Instalaci prohlížeč nabízí jen jednou.</p>':'')+
    (s==='ios'?'<p class="kka-pz">Aplikace se pak otevírá z ikony na ploše přes celou obrazovku, bez adresního řádku. Může se stát, že se v ní budete muset jednou přihlásit znovu.</p>':'')+
    '<div class="kka-b"><button value="ok">Rozumím</button></div></form>'+
    (s==='ios'&&iosSafari?'<div class="kka-sip" aria-hidden="true"><span>Sdílet je tady</span><svg viewBox="0 0 24 24" fill="none" stroke="#f4a64a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">'+(ipad?'<path d="M12 20V4M5 11l7-7 7 7"/>':'<path d="M12 4v16M5 13l7 7 7-7"/>')+'</svg></div>':'');
  document.body.appendChild(d);d.addEventListener('close',function(){d.remove()});d.showModal()}

/* instalačky (.exe / .apk) – sestavuje je GitHub (instalacky/, workflow Instalačky), vždy poslední verze */
var STAH='https://github.com/pavlat11/kemp-krumlov/releases/latest/download/';
var SOUB={system:{win:'KempKrumlov-Windows.exe',and:'KempKrumlov-Android.apk'},dochazka:{win:'Dochazka-Windows.exe',and:'Dochazka-Android.apk'}};
/* vse=true → vždy obě tlačítka (Nastavení → Aplikace, odkud se posílá i do telefonů) */
function instalacky(app,tl,vse,sam){var f=SOUB[app]||SOUB.system;tl=tl||'btn';var an=android&&!vse,wi=windows&&!vse;
  var w='<a class="'+esc(tl)+'" href="'+STAH+f.win+'" data-kkst="Windows" rel="noopener">Stáhnout pro Windows</a>',
      a='<a class="'+esc(tl)+'" href="'+STAH+f.and+'" data-kkst="Android" rel="noopener">Stáhnout pro Android</a>';
  return (sam?'':'<div class="kka-st" style="opacity:1"><b>Nebo jako instalačka</b> – samostatná aplikace, nainstaluje se jako každý jiný program:</div>')+
    '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:'+(sam?'0':'8px 0 0')+'">'+(an?a:wi?w:w+a)+'</div>'+
    '<p class="kka-st">'+(an?'Po stažení soubor otevřete a potvrďte <b>Instalovat</b>. Když se telefon zeptá, povolte instalaci z tohoto zdroje.'
      :wi?'Po stažení soubor spusťte. Když se objeví „Systém Windows ochránil váš počítač“, klikněte na <b>Další informace</b> → <b>Přesto spustit</b>.'
      :'Windows: když se objeví „Systém Windows ochránil váš počítač“, klikněte na <b>Další informace</b> → <b>Přesto spustit</b>. Android: povolte instalaci z tohoto zdroje.')+
    ' Úpravy systému se v aplikaci projeví samy, bez nové instalace.'+(ios||vse?' Pro iPhone a iPad instalačka není – tam se aplikace přidává přes Safari (Sdílet → Přidat na plochu).':'')+'</p>'}

/* karta se stavem a tlačítkem; o.tl = třídy tlačítka, o.text = úvodní věta, o.po(udalost) */
function vykresli(x){var el=x.el,o=x.o,s=stav();
  var tl=o.tl||'btn pri';
  el.classList.add('kka');
  el.innerHTML=(o.text?'<p>'+o.text+'</p>':'')+
    (s==='spusteno'?'<p class="kka-ok">✓ Právě ji používáte jako nainstalovanou aplikaci.</p>'+(o.app&&o.vse?instalacky(o.app,o.tlStah,true):'')
     :o.app&&!ios?instalacky(o.app,o.tlStah||(o.tl==='pk-b'?'pk-b':'btn pri'),o.vse,true)
     :'<div><button type="button" class="'+esc(tl)+'" data-kka>'+esc(o.tlText||'Nainstalovat aplikaci')+'</button></div>'+
      '<p class="kka-st">'+(s==='lze'?'Po kliknutí se otevře okno instalace – stačí potvrdit.':s==='ios'?'Na iPhonu a iPadu se aplikace přidává ručně – ukážeme jak.':'Ukážeme přesně, kde v tomto prohlížeči instalaci najdete.')+
      (o.pozn?' '+o.pozn:'')+'</p>'+(o.app&&(o.vse||!ios)?instalacky(o.app,o.tlStah,o.vse):''));
  Array.prototype.forEach.call(el.querySelectorAll('[data-kkst]'),function(a){a.addEventListener('click',function(){if(o.stazeno)o.stazeno(a.getAttribute('data-kkst'))})});
  var b=el.querySelector('[data-kka]');if(b)b.onclick=function(){
    if(odlozeny){var e=odlozeny;odlozeny=null;e.prompt();(e.userChoice||Promise.resolve({})).then(function(){vykresli(x)});return}
    navod(s,o.nazev||nazevStranky())};
}
function nazevStranky(){var m=document.querySelector('meta[name=apple-mobile-web-app-title]');return m?m.content:''}

/* stránka otevřená s ?instalovat=1 (z Nastavení → Aplikace): parametr se hned smaže
   (aby se na iPhonu nepřidal do ikony) a ukáže se okno s tlačítkem instalace */
var chceInst=/[?&]instalovat=1(&|$)/.test(location.search);
if(chceInst){try{history.replaceState(null,'',location.pathname+location.search.replace(/([?&])instalovat=1(&|$)/,function(a,b,c){return c?b:''}).replace(/[?&]$/,'')+location.hash)}catch(e){}}
function vyzva(){if(!chceInst||spusteno())return;chceInst=false;styl();var n=nazevStranky()||'aplikace';
  /* iPhone / iPad: rovnou postup se šipkou na Sdílet (instalační okno tam neexistuje) */
  if(ios){navod('ios',n);return}
  var d=document.createElement('dialog');d.className='kka-dlg';d.setAttribute('aria-labelledby','kkav');
  d.innerHTML='<h2 id="kkav">Nainstalovat aplikaci '+esc(n)+'</h2><div data-k></div><form method="dialog" class="kka-b" style="margin-top:14px"><button value="ne" style="background:#e8eee9">Teď ne</button></form>';
  document.body.appendChild(d);d.addEventListener('close',function(){d.remove()});
  karta(d.querySelector('[data-k]'),{tl:'kka-hl',text:'Aplikace se pak otevírá z vlastní ikony <b>'+esc(n)+'</b> přes celou obrazovku, bez adresního řádku.',pozn:'Aplikace potřebuje internet.',po:function(){try{d.close()}catch(e){}}});
  d.showModal()}
if(chceInst){if(document.readyState==='complete')setTimeout(vyzva,0);else addEventListener('load',function(){setTimeout(vyzva,300)})}
function karta(el,o){if(!el)return;styl();var x={el:el,o:o||{}};posl.push(x);vykresli(x)}

window.KKA={karta:karta,instalacky:instalacky,vlastni:vlastni,ios:ios,stav:stav,navod:navod,spusteno:spusteno,vyzva:vyzva};
})();

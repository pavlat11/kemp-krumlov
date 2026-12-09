/* =====================================================================
   Kemp Krumlov – INSTALACE JAKO APLIKACE (PWA)
   Administrace (admin/, včetně aplikace pro obsluhu) a píchačka (dochazka/)
   se dají nainstalovat na plochu počítače, telefonu nebo tabletu.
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
function spusteno(){try{return matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: window-controls-overlay)').matches||navigator.standalone===true}catch(e){return false}}

/* service worker – jen pro tuto část (admin/ nebo dochazka/) */
if('serviceWorker' in navigator&&location.protocol!=='file:'){
  addEventListener('load',function(){navigator.serviceWorker.register('../sw.js',{scope:'./'}).catch(function(){})});
}
addEventListener('beforeinstallprompt',function(e){e.preventDefault();odlozeny=e;oznam()});
addEventListener('appinstalled',function(){odlozeny=null;try{localStorage.setItem('kk_app_inst','1')}catch(e){}oznam('nainstalovano')});

/* stav: spusteno | lze | ios | mac | firefox | rucne */
function stav(){if(spusteno())return 'spusteno';if(odlozeny)return 'lze';if(ios)return 'ios';if(macSafari)return 'mac';if(firefox)return 'firefox';return 'rucne'}
function oznam(ud){posl=posl.filter(function(x){return document.contains(x.el)});posl.forEach(function(x){vykresli(x);if(ud&&x.o.po)x.o.po(ud)})}

var CSS='.kka{font:inherit}.kka p{margin:0 0 12px}.kka .kka-st{font-size:13px;opacity:.8;margin:12px 0 0}'+
 '.kka-ok{display:inline-flex;align-items:center;gap:6px;font-weight:700;color:#2f6b4f}'+
 'dialog.kka-dlg{border:0;border-radius:18px;padding:22px;width:min(460px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;box-shadow:0 30px 80px -20px rgba(0,0,0,.5);color:#10241b;background:#fff;font-family:inherit}'+
 'dialog.kka-dlg::backdrop{background:rgba(10,25,18,.55)}dialog.kka-dlg h2{margin:0 0 12px;font-size:20px}'+
 '.kka-kr{list-style:none;margin:0 0 16px;padding:0;display:grid;gap:10px;counter-reset:k}'+
 '.kka-kr li{display:flex;gap:12px;align-items:flex-start;line-height:1.45;counter-increment:k}'+
 '.kka-kr li:before{content:counter(k);flex:0 0 28px;height:28px;border-radius:50%;background:#f4a64a;color:#0f2219;font-weight:800;display:grid;place-items:center}'+
 '.kka-ic{display:inline-block;vertical-align:-4px;width:20px;height:20px}'+
 '.kka-pz{font-size:13.5px;opacity:.8;margin:0 0 16px}.kka-b{display:flex;justify-content:flex-end}'+
 '.kka-b button{min-height:44px;padding:10px 20px;border-radius:12px;border:0;background:#f4a64a;color:#0f2219;font:inherit;font-weight:700;cursor:pointer}';
function styl(){if(document.getElementById('kka-css'))return;var s=document.createElement('style');s.id='kka-css';s.textContent=CSS;document.head.appendChild(s)}

var SDILET='<svg class="kka-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>';
var PLUS='<svg class="kka-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 8v8M8 12h8"/></svg>';

/* vlastní okno s návodem (iPhone/iPad, Safari na Macu, ostatní) */
function navod(s){styl();var d=document.createElement('dialog');d.className='kka-dlg';d.setAttribute('aria-labelledby','kkah');
  var K=s==='ios'?(iosSafari?
      ['Dole (na iPadu nahoře) ťukněte na <b>Sdílet</b> '+SDILET+'.','V nabídce sjeďte níž a ťukněte na <b>Přidat na plochu</b> '+PLUS+'.','Vpravo nahoře ťukněte na <b>Přidat</b>. Ikona se objeví na ploše.']:
      ['Ťukněte na <b>Sdílet</b> '+SDILET+' (v Chromu vpravo v adresním řádku).','Zvolte <b>Přidat na plochu</b> '+PLUS+'. Když tam není, otevřete tuto stránku v <b>Safari</b> a zkuste to tam.','Potvrďte <b>Přidat</b>. Ikona se objeví na ploše.'])
    :s==='mac'?['V horní liště Safari klikněte na <b>Soubor</b>.','Zvolte <b>Přidat do Docku…</b>','Potvrďte <b>Přidat</b>. Aplikace se objeví v Docku a v Launchpadu.']
    :s==='firefox'?['Firefox instalaci aplikací na počítači neumí.','Otevřete tuto stránku v <b>Chrome</b> nebo <b>Edge</b>.','Tam klikněte na <b>Nainstalovat aplikaci</b> znovu.']
    :['V prohlížeči otevřete nabídku <b>⋮</b> (vpravo nahoře).','Zvolte <b>Nainstalovat aplikaci</b> nebo <b>Přidat na plochu</b>.','Potvrďte instalaci. Pokud tam položka není, prohlížeč instalaci nepodporuje – zkuste Chrome, Edge nebo Safari.'];
  d.innerHTML='<form method="dialog"><h2 id="kkah">'+(s==='ios'?'Přidat na plochu iPhonu nebo iPadu':s==='mac'?'Přidat do Docku na Macu':'Nainstalovat aplikaci')+'</h2>'+
    '<ol class="kka-kr">'+K.map(function(x){return '<li><span>'+x+'</span></li>'}).join('')+'</ol>'+
    (s==='ios'?'<p class="kka-pz">Aplikace se pak otevírá z ikony na ploše přes celou obrazovku, bez adresního řádku. Může se stát, že se v ní budete muset jednou přihlásit znovu.</p>':'')+
    '<div class="kka-b"><button value="ok">Rozumím</button></div></form>';
  document.body.appendChild(d);d.addEventListener('close',function(){d.remove()});d.showModal()}

/* karta se stavem a tlačítkem; o.tl = třídy tlačítka, o.text = úvodní věta, o.po(udalost) */
function vykresli(x){var el=x.el,o=x.o,s=stav();
  var tl=o.tl||'btn pri';
  el.classList.add('kka');
  el.innerHTML=(o.text?'<p>'+o.text+'</p>':'')+
    (s==='spusteno'?'<p class="kka-ok">✓ Právě ji používáte jako nainstalovanou aplikaci.</p>'
     :'<div><button type="button" class="'+esc(tl)+'" data-kka>Nainstalovat aplikaci</button></div>'+
      '<p class="kka-st">'+(s==='lze'?'Prohlížeč nabídne instalaci – stačí potvrdit.':s==='ios'?'Na iPhonu a iPadu se aplikace přidává ručně – ukážeme jak.':'Ukážeme, jak aplikaci přidat v tomto prohlížeči.')+
      (o.pozn?' '+o.pozn:'')+'</p>');
  var b=el.querySelector('[data-kka]');if(b)b.onclick=function(){
    if(odlozeny){var e=odlozeny;odlozeny=null;e.prompt();(e.userChoice||Promise.resolve({})).then(function(){vykresli(x)});return}
    navod(s)};
}
function karta(el,o){if(!el)return;styl();var x={el:el,o:o||{}};posl.push(x);vykresli(x)}

window.KKA={karta:karta,stav:stav,navod:navod,spusteno:spusteno};
})();

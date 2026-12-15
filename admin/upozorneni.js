/* =====================================================================
   Kemp Krumlov – UPOZORNĚNÍ NA WEBU (Nastavení → Upozornění na webu)
   Krátká zpráva pro návštěvníky webu (např. „Sháníme brigádníky na léto“),
   ukáže se v okénku vlevo dole na webu kempu nebo PE-LA (js/start.js).
   Uloženo v kk_kv pod klíčem „upozorneni“ (kemp) a „pela.upozorneni“ (PE-LA):
   {zap, text, textEn, textDe, odkaz, tlacitko, tlacitkoEn, tlacitkoDe, od, do, id}
   id se změní při změně textu – kdo upozornění zavřel, uvidí nové znovu.
   Každé uložení jde do Záznamu akcí.
   ===================================================================== */
(function(){
'use strict';
var esc=function(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var WEBY=[['upozorneni','Web Kemp Krumlov'],['pela.upozorneni','Web PE-LA']];
var POLE=['text','textEn','textDe','odkaz','tlacitko','tlacitkoEn','tlacitkoDe','od','do'];
var CSS='.up-web{display:inline-flex;gap:4px;background:var(--bg);border-radius:12px;padding:4px;margin:0 0 16px}.up-web button{border:0;background:none;font:inherit;font-weight:700;font-size:14px;padding:8px 14px;border-radius:9px;cursor:pointer;color:var(--mut)}.up-web button[aria-pressed=true]{background:#fff;color:inherit;box-shadow:0 1px 3px rgba(0,0,0,.12)}'+
 '.up-g{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,380px);gap:22px;align-items:start}.up-f{display:grid;gap:14px}.up-f textarea{min-height:92px;resize:vertical}.up-r{display:flex;gap:12px;flex-wrap:wrap}.up-r>label{flex:1 1 180px}'+
 '.up-f details{border:1px solid var(--line);border-radius:12px;padding:10px 14px}.up-f summary{cursor:pointer;font-weight:700}.up-f details .up-r{margin-top:12px}'+
 '.up-stav{display:inline-flex;align-items:center;gap:8px;font-weight:700;font-size:13.5px;border-radius:999px;padding:5px 12px;background:var(--bg);color:var(--mut)}.up-stav.on{background:var(--okBg);color:var(--ok)}.up-stav.warn{background:var(--warnBg);color:var(--warn)}'+
 '.up-nh{background:linear-gradient(160deg,#2c4a3b,#16291f);border-radius:16px;padding:60px 16px 16px;min-height:160px;display:flex;align-items:flex-end;position:sticky;top:12px}.up-nh.pela{background:linear-gradient(160deg,#1b5a62,#0a2229)}.up-nh>small{position:absolute;top:12px;left:16px;color:rgba(255,255,255,.7);font-weight:700;font-size:12px;letter-spacing:.04em;text-transform:uppercase}'+
 '.up-k{display:flex;gap:12px;align-items:flex-start;background:#0f2219;color:#fff;border-radius:16px;padding:14px 12px 14px 16px;box-shadow:0 18px 40px -18px rgba(0,0,0,.7),0 0 0 1px rgba(255,255,255,.08);font-size:14.5px;line-height:1.45;width:100%}.up-nh.pela .up-k{background:#0c3640}'+
 '.up-k i{flex:0 0 auto;width:32px;height:32px;border-radius:50%;background:#f4a64a;color:#0f2219;display:grid;place-items:center}.up-nh.pela .up-k i{background:#ffb81c}.up-k div{flex:1;min-width:0;white-space:pre-line;overflow-wrap:anywhere;padding-top:4px}.up-k b{display:inline-block;margin-top:9px;background:#f4a64a;color:#0f2219;font-size:13.5px;padding:7px 14px;border-radius:999px}.up-nh.pela .up-k b{background:#ffb81c}.up-k u{flex:0 0 auto;text-decoration:none;width:28px;height:28px;border-radius:50%;background:rgba(255,255,255,.12);display:grid;place-items:center;font-size:18px}'+
 '.up-prazdne{color:rgba(255,255,255,.75);font-size:14px;width:100%;text-align:center;padding:20px 0}.up-bar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;margin-top:4px}.up-bar .sp{flex:1}'+
 '@media(max-width:860px){.up-g{grid-template-columns:1fr}.up-nh{position:static}}';
function styl(){if(document.getElementById('up-css'))return;var s=document.createElement('style');s.id='up-css';s.textContent=CSS;document.head.appendChild(s)}
function dnes(){var d=new Date();return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2)}
function cz(s){if(!s)return '';var p=s.split('-');return (+p[2])+'. '+(+p[1])+'. '+p[0]}
function nacti(k){var v=null;try{v=JSON.parse(localStorage.getItem('kkt.'+k)||'null')}catch(e){}return v&&typeof v==='object'?v:{}}
/* stav: co teď návštěvník uvidí */
function stav(U){
  if(!U.zap)return ['','Vypnuto – na webu se neukazuje'];
  if(!String(U.text||'').trim())return ['warn','Zapnuto, ale chybí text'];
  var t=dnes();
  if(U.do&&U.do<t)return ['warn','Platnost skončila '+cz(U.do)+' – na webu se už neukazuje'];
  if(U.od&&U.od>t)return ['warn','Ukáže se od '+cz(U.od)];
  return ['on','Zobrazuje se na webu'+(U.do?' do '+cz(U.do):'')]}
var IK='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';

window.KKU={nastaveni:function(box,H){
  styl();H=H||{};var toast=H.toast||function(){};
  var kl=WEBY[0][0],F={},ulozeno={};
  WEBY.forEach(function(w){ulozeno[w[0]]=nacti(w[0]);F[w[0]]=JSON.parse(JSON.stringify(ulozeno[w[0]]))});
  var muze=!window.KK||!KK.auth||KK.auth.muze('rez_nastaveni')||KK.auth.muze('upravit');
  var dis=muze?'':' disabled';
  function zmeneno(k){var a=F[k],b=ulozeno[k];if(!!a.zap!==!!b.zap)return true;return POLE.some(function(p){return String(a[p]||'')!==String(b[p]||'')})}
  function nahled(){var U=F[kl],t=String(U.text||'').trim(),n=box.querySelector('.up-nh');if(!n)return;
    n.innerHTML='<small>Náhled na webu</small>'+(t?'<div class="up-k"><i>'+IK+'</i><div>'+esc(t)+(U.odkaz?'<br><b>'+esc(String(U.tlacitko||'').trim()||'Více informací')+'</b>':'')+'</div><u aria-hidden="true">×</u></div>':'<div class="up-prazdne">Napište text upozornění a tady uvidíte, jak bude vypadat.</div>');
    var s=stav(U),e=box.querySelector('.up-stav');if(e){e.className='up-stav '+s[0];e.textContent=s[1]}
    var b=box.querySelector('[data-ua=ulozit]');if(b)b.disabled=!muze||!zmeneno(kl)}
  function kresli(){var U=F[kl],s=stav(U);
    box.innerHTML='<section class="card"><h2>Upozornění na webu</h2><p class="mut" style="margin:0 0 14px;max-width:680px">Krátká zpráva pro návštěvníky webu, třeba „Sháníme brigádníky na léto“ nebo „Kvůli vysoké vodě je půjčovna zavřená“. Ukáže se v okénku vlevo dole na každé stránce webu. Návštěvník ho může zavřít – když text změníte, uvidí ho znovu.</p>'+
      '<div class="up-web" role="group" aria-label="Který web">'+WEBY.map(function(w){return '<button type="button" data-uweb="'+w[0]+'" aria-pressed="'+(w[0]===kl)+'">'+w[1]+(F[w[0]].zap?' ●':'')+'</button>'}).join('')+'</div>'+
      '<div class="up-g"><div class="up-f">'+
      '<div class="up-bar"><label class="sw"><input type="checkbox" data-uf="zap"'+(U.zap?' checked':'')+dis+'><span aria-hidden="true"></span>Zobrazit upozornění na webu</label><span class="sp"></span><span class="up-stav '+s[0]+'">'+esc(s[1])+'</span></div>'+
      '<label class="sb-l">Text upozornění<textarea class="inp" data-uf="text" maxlength="400" placeholder="např. Sháníme brigádníky na léto 2027 – recepce, půjčovna lodí, bufet."'+dis+'>'+esc(U.text||'')+'</textarea></label>'+
      '<div class="up-r"><label class="sb-l">Odkaz (nepovinné)<input class="inp" data-uf="odkaz" maxlength="300" placeholder="např. mailto:kempkrumlov2017@gmail.com nebo https://…" value="'+esc(U.odkaz||'')+'"'+dis+'></label>'+
      '<label class="sb-l">Text tlačítka<input class="inp" data-uf="tlacitko" maxlength="40" placeholder="Více informací" value="'+esc(U.tlacitko||'')+'"'+dis+'></label></div>'+
      '<div class="up-r"><label class="sb-l">Zobrazovat od (nepovinné)<input class="inp" type="date" data-uf="od" value="'+esc(U.od||'')+'"'+dis+'></label>'+
      '<label class="sb-l">Zobrazovat do (nepovinné)<input class="inp" type="date" data-uf="do" value="'+esc(U.do||'')+'"'+dis+'></label></div>'+
      '<details'+(U.textEn||U.textDe?' open':'')+'><summary>Anglicky a německy</summary><p class="mut" style="margin:8px 0 0;font-size:13.5px">Na anglické a německé verzi webu se upozornění ukáže, jen když tady vyplníte překlad. Bez překladu ho uvidí jen čeští návštěvníci.</p>'+
      '<div class="up-r"><label class="sb-l">Text anglicky<textarea class="inp" data-uf="textEn" maxlength="400"'+dis+'>'+esc(U.textEn||'')+'</textarea></label><label class="sb-l">Text německy<textarea class="inp" data-uf="textDe" maxlength="400"'+dis+'>'+esc(U.textDe||'')+'</textarea></label></div>'+
      '<div class="up-r"><label class="sb-l">Tlačítko anglicky<input class="inp" data-uf="tlacitkoEn" maxlength="40" placeholder="More info" value="'+esc(U.tlacitkoEn||'')+'"'+dis+'></label><label class="sb-l">Tlačítko německy<input class="inp" data-uf="tlacitkoDe" maxlength="40" placeholder="Mehr erfahren" value="'+esc(U.tlacitkoDe||'')+'"'+dis+'></label></div></details>'+
      '<div class="up-bar"><button type="button" class="btn pri" data-ua="ulozit"'+(muze&&zmeneno(kl)?'':' disabled')+'>Uložit</button>'+(zmeneno(kl)?'<button type="button" class="btn gh" data-ua="zpet">Zahodit změny</button>':'')+'</div>'+
      '</div><div class="up-nh'+(kl==='pela.upozorneni'?' pela':'')+'"></div></div></section>';
    nahled()}
  function uloz(){
    var U=F[kl],S=ulozeno[kl],t=String(U.text||'').trim();
    if(U.zap&&!t){toast('Napište text upozornění, nebo ho vypněte.',1);return}
    if(U.od&&U.do&&U.do<U.od){toast('Datum „do“ je dřív než „od“.',1);return}
    var o={zap:!!U.zap};POLE.forEach(function(p){var v=String(U[p]||'').trim();if(v)o[p]=v});
    o.id=(o.text!==(S.text||'')||o.odkaz!==S.odkaz||o.textEn!==S.textEn||o.textDe!==S.textDe||!S.id)?Date.now().toString(36):S.id;
    var hodnota=JSON.stringify(o),jm=kl==='pela.upozorneni'?'PE-LA':'Kemp Krumlov';
    var hotovo=function(){
      try{localStorage.setItem('kkt.'+kl,hodnota)}catch(e){}
      var popis=!o.zap?(S.zap?'vypnuto':'uloženo (vypnuté)'):(S.zap?'upraveno':'zapnuto')+': „'+(t.length>80?t.slice(0,79)+'…':t)+'“'+(o.do?' do '+cz(o.do):'');
      try{KK.zaznam('Nastavení','upozornění na webu '+jm+' – '+popis)}catch(e){}
      ulozeno[kl]=JSON.parse(hodnota);F[kl]=JSON.parse(hodnota);kresli();
      toast(o.zap?'Uloženo. Upozornění se na webu ukáže do pár minut.':'Uloženo.')};
    var b=box.querySelector('[data-ua=ulozit]');if(b){b.disabled=true;b.textContent='Ukládám…'}
    if(window.KKS&&KKS.on&&KKS.prihlasen){KKS.post('kv',{klic:kl,hodnota:hodnota}).then(function(){if(KKS.uloz)KKS.uloz(kl,o);hotovo()},function(e){toast(e.message||'Uložení se nepovedlo.',1);nahled();if(b)b.textContent='Uložit'})}
    else hotovo()}
  box.addEventListener('click',function(e){var w=e.target.closest('[data-uweb]');
    if(w){kl=w.dataset.uweb;kresli();return}
    var a=e.target.closest('[data-ua]');if(!a)return;
    if(a.dataset.ua==='ulozit')uloz();
    if(a.dataset.ua==='zpet'){F[kl]=JSON.parse(JSON.stringify(ulozeno[kl]));kresli()}});
  var zmena=function(e){var f=e.target.dataset&&e.target.dataset.uf;if(!f)return;
    F[kl][f]=e.target.type==='checkbox'?e.target.checked:e.target.value;
    var z=box.querySelector('[data-ua=zpet]'),bar=box.querySelector('[data-ua=ulozit]');
    if(!z&&zmeneno(kl)&&bar){bar.insertAdjacentHTML('afterend','<button type="button" class="btn gh" data-ua="zpet">Zahodit změny</button>')}
    if(f==='zap')box.querySelector('[data-uweb="'+kl+'"]').textContent=WEBY.filter(function(x){return x[0]===kl})[0][1]+(F[kl].zap?' ●':'');
    nahled()};
  box.addEventListener('input',zmena);box.addEventListener('change',zmena);
  kresli()}};
})();

/* =====================================================================
   Kemp Krumlov – administrace: PLATBY (Provoz → Platby)
   - přehled rezervací podle plateb: čeká na platbu / nezaplaceno / záloha / zaplaceno
   - pohyby na účtu (ručně zadané platby, Komerční banka – api/platby.php)
   - automatické párování podle VS (server) + návrhy podle částky a jména (tady)
   - ruční párování, historie každé platby, faktura v PDF a odeslání hostovi e-mailem (Odeslat znovu)
   Volá ho admin.js (sekce #platby a blok „Přijaté platby“ v detailu rezervace).
   ===================================================================== */
(function(){
'use strict';
var $=function(s,r){return(r||document).querySelector(s)},$$=function(s,r){return[].slice.call((r||document).querySelectorAll(s))};
var esc=function(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})};
var pl=function(n,a,b,c){n=Math.abs(n);return n===1?a:n>=2&&n<=4?b:c};
var kc=function(n){n=Math.round((+n||0)*100)/100;var s=Math.abs(n).toFixed(n%1?2:0).replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,' ');return (n<0?'− ':'')+s+' Kč'};
var KR=function(iso){if(!iso)return '';var p=String(iso).slice(0,10).split('-');return (+p[2])+'. '+(+p[1])+'.'};
var KRR=function(iso){if(!iso)return '';var p=String(iso).slice(0,10).split('-');return (+p[2])+'. '+(+p[1])+'. '+p[0]};
var cas=function(t){var d=new Date(t);return d.getDate()+'. '+(d.getMonth()+1)+'. '+d.getFullYear()+' '+('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2)};
var I=function(d){return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2)};
var DNES=function(){return I(new Date())};
var bezD=function(s){return String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase()};
var SV=function(p,s){return '<svg viewBox="0 0 24 24" width="'+(s||18)+'" height="'+(s||18)+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>'};
var IK={
  banka:'<path d="M3 10 12 4l9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
  sync:'<path d="M21 12a9 9 0 0 1-15.4 6.4L3 16M3 12a9 9 0 0 1 15.4-6.4L21 8"/><path d="M21 3v5h-5M3 21v-5h5"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',pdf:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M12 12v6M9.5 15.5 12 18l2.5-2.5"/>',
  link:'<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  ok:'<path d="M20 6 9 17l-5-5"/>',mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',x:'<path d="M6 6l12 12M18 6L6 18"/>',ven:'<path d="M15 3h6v6M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  hled:'<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',info:'<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v5h1"/>',
  hvezda:'<path d="m12 3 2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.5 6.7 19.4l1.2-6-4.5-4.1 6-.7z"/>'
};
var P=window.KKP={};
var D={platby:[],faktury:[],nast:null,banka:false,kb:false,nacteno:false,chyba:''};
var A={ptej:function(t,o){return window.KKUI&&KKUI.ptej?KKUI.ptej(t,o):potvrd(t,o)},toast:function(m,e){return window.KKUI&&KKUI.toast?KKUI.toast(m,e):alertless(m)}};
/* záložní potvrzovací okno (kdyby admin.js nedal svoje) */
function potvrd(txt,o){o=o||{};var hod=null;return okno(function(d,konec){var p=String(txt).split('\n\n');
  d.innerHTML='<form class="kp-dlg"><header><h2>'+esc(p[0])+'</h2></header>'+p.slice(1).map(function(x){return '<p>'+esc(x).replace(/\n/g,'<br>')+'</p>'}).join('')+(o.pole!=null?'<input class="inp" value="'+esc(o.pole)+'">':'')+
    '<div class="kp-dlg-b"><span class="sp"></span><button type="button" class="btn gh" data-n>'+esc(o.ne||'Zrušit')+'</button><button type="submit" class="btn pri">'+esc(o.ok||'Ano')+'</button></div></form>';
  $('form',d).addEventListener('submit',function(e){e.preventDefault();var i=$('input',d);hod=o.pole!=null?i.value:true;konec(true)})}).then(function(ok){return ok?hod:(o.pole!=null?null:false)})}
function alertless(m){var t=$('#toast');if(!t)return;t.textContent=m;t.className='toast on';setTimeout(function(){t.className='toast'},3500)}
var R=function(){return window.KKR};
var ja=function(){return (window.KK&&KK.auth.meSync())||{}};
var zaznam=function(co){try{KK.zaznam('Platby',co)}catch(e){}};

/* ---------------- server ---------------- */
function server(){return window.KKS&&KKS.on}
function prijmi(d){D.t=Date.now();D.ef=d.ef||{};D.platby=d.platby||[];D.faktury=d.faktury||[];D.nast=d.nast||null;D.banka=!!d.banka;D.kb=!!d.kb;D.nacteno=true;D.chyba='';prepocti();return d}
P.nacti=function(){if(!server())return Promise.reject(new Error('Platby fungují jen na serveru.'));return KKS.get('platby','&co=vse').then(prijmi)};
function akce(co,body){return KKS.post('platby&co='+co,body||{}).then(prijmi)}
P.data=D;
/* stav platby rezervace z JEDINÉHO zdroje – spárovaných plateb. Stejné pravidlo jako na serveru (kk_platby_ef_rez):
   se zálohou se čeká jen na zálohu, bez zálohy na celou částku. Po spárování, zrušení spárování, zrušení platby, změně ceny
   nebo zálohy se vše přepočítá samo a server výsledek propíše do rezervace (kk_platby_propis).
   Čerstvé ruční označení (Záloha zaplacena / Zaplaceno celé) server zapíše jako platbu hotově; než se načte, počítá se dočasně s ním. */
var ref=null;function znovuNacti(){if(ref)return;ref=setTimeout(function(){ref=null;P.nacti().then(rerender,function(){})},1500)}
P.ef=function(r){if(!r||!D.nacteno||r._kkpUk||r.stav==='zru'||r.stav==='blk')return r;
  var L=platbyRez(r),p=r.platba,ce=+r.cena||0,zal=p?Math.min(ce,+p.zaloha||0):0,zap=Math.round(L.reduce(function(s,x){return s+x.castka},0)*100)/100;
  if(p&&+p.kdy>D.t&&(p.stav==='vse'||p.stav==='zal')){var oz=p.stav==='vse'?ce:zal;if(oz>zap+0.5){zap=oz;znovuNacti()}}
  if(!p&&!(zap>0))return Object.assign({},r,{_kkpUk:1});
  var st=ce&&zap>=ce-0.5?'vse':zal&&zap>=zal-0.5?'zal':'ceka',kdy=L.length?new Date(L[L.length-1].datum+'T12:00:00').getTime():st==='ceka'?null:(p&&p.kdy)||null;
  return Object.assign({},r,{platba:Object.assign({splatnost:''},p||{},{stav:st,zaloha:zal,kdy:kdy,zaplaceno:zap}),_kkpUk:1})};

/* ---------------- rezervace a jejich platby ---------------- */
var VS=function(r){return String((r&&r.cislo)||'').replace(/\D/g,'').slice(-10)};
var IX={};/* rez_id → [platby] */
function prepocti(){IX={};D.platby.forEach(function(p){if(p.rez&&p.stav==='sparovana')(IX[p.rez]=IX[p.rez]||[]).push(p)})}
var najdiR=function(id){return (R().vse()||[]).filter(function(x){return x.id===id})[0]};
var platbyRez=function(r){var zl=r.platba&&+r.platba.zaloha||0,jeZ=function(p){return zl&&Math.abs(p.castka-zl)<0.5?1:0};
  return (IX[r.id]||[]).slice().sort(function(a,b){return a.datum<b.datum?-1:a.datum>b.datum?1:(b.vs?1:0)-(a.vs?1:0)||jeZ(b)-jeZ(a)||String(a.pridano||'').localeCompare(String(b.pridano||''))})};
/* stejný den: nejdřív převod s VS (záloha), pak platba přesně ve výši zálohy, pak podle času zápisu – ať je Záloha vždy první a zbytek Doplatek */
/* rozpad ceny stejně jako v detailu rezervace a v Kalkulaci */
function rozpad(r){var c=+r.cena||0,K=R(),l=r.lode&&K.cenaLodi?K.cenaLodi(r.lode).celkem:0,d=(r.doprava&&K.cenaDopravy?K.cenaDopravy(r.doprava):0)+(r.vyzved&&K.cenaDopravy?K.cenaDopravy(r.vyzved):0);
  if(l+d>c){var k=c/((l+d)||1);l=Math.round(l*k);d=c-l;return {uby:0,lode:l,dop:d}}return {uby:c-l-d,lode:l,dop:d}}
/* stav platby rezervace: zaplaceno = vyšší z „označeno v rezervaci“ a „přijato na účet“ */
function stav(r){
  var uk=D.nacteno;if(uk)r=P.ef(r);/* jediný zdroj = spárované platby (viz P.ef) */
  var ce=+r.cena||0,p=r.platba,ozn=uk?Math.max(0,(p&&+p.zaplaceno||0)-platbyRez(r).reduce(function(s,x){return s+x.castka},0)):!p?0:p.stav==='vse'?ce:p.stav==='zal'?Math.min(ce,+p.zaloha||0):0,
    L=platbyRez(r),banka=L.reduce(function(s,x){return s+x.castka},0),zap=Math.max(ozn,banka),zb=Math.round((ce-zap)*100)/100,dn=DNES(),
    zal=p&&+p.zaloha||0,spl=p&&p.splatnost||'',g;
  if(zb<=0)g='zap';
  else if(r.stav==='odj')g='po';
  else if(zal&&zap<zal-0.5)g=spl&&spl<dn?'po':'ceka';/* se zálohou: dokud nepřijde celá záloha, čeká se */
  else if(zap>0)g='cast';
  else if(p&&p.stav==='ceka'&&spl&&spl<dn)g='po';
  else if(!zal&&!(p&&p.stav==='ceka'&&spl))g='mist';/* bez zálohy a bez výzvy k platbě – zaplatí při příjezdu */
  else g='ceka';
  var chZ=zal&&zap<zal-0.5?Math.round((zal-zap)*100)/100:0;
  var pozn=g==='mist'?'zaplatí na místě '+kc(ce):g==='zap'?(zb<0?'přeplatek '+kc(-zb):'zaplaceno celé'):g==='cast'?(zal?'záloha přijata, ':'zaplaceno '+kc(zap)+', ')+'zbývá '+kc(zb)+(r.stav==='odj'?'':' – na místě'):
    g==='po'?(r.stav==='odj'?'odjeli, dluží '+kc(zb):chZ&&zap?'záloha: chybí '+kc(chZ)+' (přišlo '+kc(zap)+'), splatnost '+KR(spl):'záloha '+kc(zal)+' měla přijít do '+KR(spl)):
    chZ&&zap?'záloha: chybí '+kc(chZ)+' (přišlo '+kc(zap)+')'+(spl?' do '+KR(spl):''):p&&p.stav==='ceka'?(zal?'záloha '+kc(zal):'celá částka '+kc(ce))+(spl?' do '+KR(spl):''):zal?'záloha '+kc(zal):'čeká se celá částka '+kc(ce);
  return {g:g,cena:ce,ozn:ozn,banka:banka,zap:zap,zb:zb,zal:zal,spl:spl,L:L,pozn:pozn,pre:zb<0}}
var SKUP=[['ceka','Čeká na platbu','záloha nebo platba převodem, která má přijít předem','c-ceka'],['mist','Platí na místě','bez zálohy – celou částku zaplatí při příjezdu','c-mist'],['po','Nezaplaceno','po splatnosti nebo odjeli a dluží','c-po'],['cast','Zaplacena záloha','v pořádku – zbytek se doplácí na místě','c-cast'],['zap','Zaplaceno','vše uhrazeno','c-zap']];
var aktivni=function(r){return r.stav!=='zru'&&r.stav!=='blk'&&(+r.cena||0)>0};

/* ---------------- návrhy: komu platba nejspíš patří ---------------- */
function lev1(a,b){if(a===b)return 0;if(Math.abs(a.length-b.length)>1)return 2;var i=0,j=0,e=0;while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;continue}if(++e>1)return 2;if(a.length>b.length)i++;else if(b.length>a.length)j++;else{i++;j++}}return e+(a.length-i)+(b.length-j)}
function skore(p,r,s){
  s=s||stav(r);var b=0,duv=[],vp=String(p.vs||'').replace(/^0+/,''),vr=VS(r).replace(/^0+/,''),
    txt=bezD((p.nazev||'')+' '+(p.zprava||'')),jm=bezD(r.jmeno).split(/[\s,.-]+/).filter(function(x){return x.length>2&&x!=='rodina'}),c=Math.abs(p.castka);
  if(vp&&vr&&vp===vr){b+=90;duv.push('VS sedí')}else if(vp&&vr&&lev1(vp,vr)===1){b+=35;duv.push('VS se liší o 1 číslici')}
  if(r.cislo&&txt.indexOf(bezD(r.cislo))>=0){b+=50;duv.push('číslo rezervace ve zprávě')}
  if(jm.some(function(x){x=x.replace(/ovi$/,'');return x.length>2&&txt.indexOf(x)>=0})){b+=35;duv.push('jméno')}
  if(s.zal&&Math.abs(c-s.zal)<1){b+=40;duv.push('částka = záloha')}else if(Math.abs(c-s.cena)<1){b+=38;duv.push('částka = celá cena')}else if(s.zb>0&&Math.abs(c-s.zb)<1){b+=36;duv.push('částka = zbývá doplatit')}
  if(s.g==='ceka'||s.g==='po')b+=8;
  return {b:b,duv:duv}}
function navrhy(p,max){if(!(p.castka>0)||p.stav!=='nova')return [];
  return R().vse().filter(aktivni).map(function(r){var s=stav(r),x=skore(p,r,s);return {r:r,s:s,b:x.b,duv:x.duv}}).filter(function(x){return x.b>=60}).sort(function(a,b){return b.b-a.b}).slice(0,max||3)}
P.navrh=function(p){return (D.nast&&D.nast.navrhy===false)?null:navrhy(p,1)[0]||null};

/* ---------------- malé kousky HTML ---------------- */
var chip=function(g,t){return '<span class="kp-chip '+g+'">'+t+'</span>'};
var SKN={ceka:'Čeká na platbu',mist:'Platí na místě',po:'Nezaplaceno',cast:'Záloha zaplacena',zap:'Zaplaceno'};
var stavChip=function(s){return chip('c-'+s.g,SKN[s.g]+(s.pre?' · přeplatek':''))};
var bar=function(s){var pr=s.cena?Math.max(0,Math.min(100,Math.round(s.zap/s.cena*100))):0;return '<span class="kp-bar '+s.g+'" role="img" aria-label="Zaplaceno '+pr+' %"><i style="width:'+pr+'%"></i></span>'};
var platbaStav=function(p){
  if(p.stav==='zrus')return '<span class="kp-nav">'+chip('c-zrus','✕ Zrušena')+'<small>'+esc(zrusPTxt(p))+'</small></span>';
  if(p.castka<0)return chip('c-out','Odchozí');
  if(p.stav==='sparovana'){var r=najdiR(p.rez);return '<span class="kp-par">'+SV(IK.link,14)+'<b>'+esc(r?(r.cislo||'')+' '+r.jmeno:'rezervace smazána')+'</b>'+naCoChip(naCo(p))+'<small>'+(p.parovani==='auto'?'automaticky podle VS':'ručně')+'</small></span>'}
  if(p.stav==='ignor')return chip('c-ign','Nepatří k rezervaci');
  var n=P.navrh(p);return n?'<span class="kp-nav">'+chip('c-nav','Návrh')+'<b>'+esc((n.r.cislo||'')+' '+n.r.jmeno)+'</b><small>'+esc(n.duv.join(' · '))+'</small></span>':chip('c-nesp','Nespárováno')};
/* zrušená platba: kdo, kdy, proč (platby se nemažou, jen ruší) */
var zrusPTxt=function(p){var z=p.zruseno;return z?'zrušena '+cas(z.t)+(z.kdo?' · '+z.kdo:'')+(z.duvod?' · '+z.duvod:''):'zrušena'};
var smiZrusit=function(){var j=ja();return j.role==='admin'||!!j.zrusPlatbu};
var zdrojTxt=function(p){return p.zdroj==='rucne'?'zadáno ručně':'převod na účet'};

/* ---------------- sekce Platby ---------------- */
var TAB='prehled',FIL={q:'',pf:'nesp'};
P.view=function(m,api){if(api&&api.ptej)A=api;
  var tab=(location.hash.split('/')[1]||'');if(tab==='nastaveni'){location.hash='#rez_nastaveni/plat';return}if(['prehled','pohyby','faktury'].indexOf(tab)>=0)TAB=tab;
  if(!server()){m.innerHTML='<div class="ph"><div><h1>Platby</h1><p>Platby fungují jen na serveru (otevřete administraci na adrese webu).</p></div></div>';return}
  m.innerHTML='<div class="ph"><div><h1>Platby</h1><p>Načítám…</p></div></div>';
  return P.nacti().then(function(){kresli(m)},function(e){m.innerHTML='<div class="ph"><div><h1>Platby</h1><p class="zle">'+esc(e.message)+'</p></div></div>'})};

function kresli(m){
  var nesp=D.platby.filter(function(p){return p.stav==='nova'&&p.castka>0}).length,
    nast=D.nast||{},sync=nast.posledniSync?cas(nast.posledniSync*1000):'zatím nikdy';
  var TABS=[['prehled','Přehled'],['pohyby','Pohyby na účtu',nesp],['faktury','Faktury',D.faktury.length]];
  m.innerHTML='<div class="ph kp-ph"><div><h1>Platby</h1><p>'+(D.banka?'Komerční banka · poslední načtení z banky: '+esc(sync):'Platby zadané ručně a označené v rezervacích')+'</p></div>'+
    '<div class="kp-top"><button type="button" class="btn gh" data-k="pridej">'+SV(IK.plus,17)+'Zadat platbu ručně</button>'+(D.banka?'<button type="button" class="btn pri" data-k="sync">'+SV(IK.sync,17)+'Načíst z banky</button>':'')+'</div></div>'+
    '<div class="kp-tabs" role="tablist">'+TABS.map(function(t){return '<button type="button" role="tab" aria-selected="'+(t[0]===TAB)+'" data-tab="'+t[0]+'">'+t[1]+(t[2]?'<span class="kp-n'+(t[0]==='pohyby'?' hot':'')+'">'+t[2]+'</span>':'')+'</button>'}).join('')+'</div>'+
    '<div class="kp-body"></div>';
  var body=$('.kp-body',m);
  ({prehled:prehled,pohyby:pohyby,faktury:faktury}[TAB]||prehled)(body,m);
  m.onclick=function(e){var b=e.target.closest('[data-tab],[data-k]');if(!b||!m.contains(b))return;
    if(b.dataset.tab){if(b.dataset.tab!==TAB)FIL.q='';if(b.dataset.pf){FIL.pf=b.dataset.pf;OBD.pohyby.o='vse'/* dlaždice počítá všechny nespárované */}TAB=b.dataset.tab;history.replaceState(null,'','#platby/'+TAB);kresli(m);if(b.dataset.pf)scrollTo(0,0);return}
    var k=b.dataset.k;
    if(k==='sync'){b.disabled=true;akce('sync').then(function(d){kresli(m);var t=d.nove?'Načteno '+d.nove+' '+pl(d.nove,'nový pohyb','nové pohyby','nových pohybů')+(d.sparovano?', '+d.sparovano+' automaticky '+pl(d.sparovano,'spárován','spárovány','spárováno'):'')+'.':'Žádné nové pohyby na účtu.';A.toast(t);if(d.nove)zaznam('načteno z banky: '+d.nove+' nových, spárováno '+d.sparovano)},function(e){b.disabled=false;A.toast(e.message,1)});return}
    if(k==='pridej'){pridej().then(function(ok){if(ok)kresli(m)});return}
  };
}

/* ---- časové období: stejný výběr ve všech záložkách, každá si pamatuje svoje ----
   Přehled = kdy je host v kempu, Pohyby = datum platby, Faktury = datum vystavení. Co se do období nevejde, se vždy ohlásí (obdInfo). */
var OBD={prehled:{o:'akt',od:'',do:''},pohyby:{o:'d30',od:'',do:''},faktury:{o:'d30',od:'',do:''}};
function obdRoz(k){var o=OBD[k],t=new Date(),y=t.getFullYear(),m=t.getMonth(),d=t.getDate(),dn=I(t),po=d-((t.getDay()+6)%7);
  switch(o.o){case 'den':return [dn,dn];case 'd30':return [I(new Date(y,m,d-29)),dn];case 'tyd':return [I(new Date(y,m,po)),I(new Date(y,m,po+6))];
    case 'mes':return [I(new Date(y,m,1)),I(new Date(y,m+1,0))];case 'mmes':return [I(new Date(y,m-1,1)),I(new Date(y,m,0))];
    case 'rok':return [y+'-01-01',y+'-12-31'];case 'loni':return [(y-1)+'-01-01',(y-1)+'-12-31'];
    case 'vl':return o.od&&o.do&&o.od>o.do?[o.do,o.od]:[o.od,o.do]}
  return ['','']}
var vObd=function(dat,z){dat=String(dat||'').slice(0,10);return (!z[0]||dat>=z[0])&&(!z[1]||(!!dat&&dat<=z[1]))};
var OBDT={prehled:'Období pobytu',pohyby:'Období podle data platby',faktury:'Období podle data vystavení'};
function obdHtml(k){var o=OBD[k],y=new Date().getFullYear(),V=[['den','Dnes'],['tyd','Tento týden'],['mes','Tento měsíc'],['mmes','Minulý měsíc']]
    .concat(k==='prehled'?[['akt','Aktuální a budoucí + dluhy']]:[['d30','Posledních 30 dní']],[['rok','Letos ('+y+')'],['loni','Loni ('+(y-1)+')'],['vl','Vlastní období…'],['vse','Vše']]);
  return '<div class="kp-obd"><select class="inp" data-obd aria-label="'+OBDT[k]+'" title="'+OBDT[k]+'">'+V.map(function(v){return '<option value="'+v[0]+'"'+(v[0]===o.o?' selected':'')+'>'+v[1]+'</option>'}).join('')+'</select>'+
    (o.o==='vl'?'<label><span>Od</span><input class="inp" type="date" data-od value="'+esc(o.od)+'"></label><label><span>Do</span><input class="inp" type="date" data-do value="'+esc(o.do)+'"></label>':'')+'</div>'}
/* řádek pod filtrem: jaké dny jsou vidět a kolik dalších záznamů je mimo období */
function obdInfo(k,mimo,co){var z=obdRoz(k);if(!z[0]&&!z[1])return '';
  return '<p class="kp-oi"><span>'+(z[0]===z[1]?KRR(z[0]):!z[1]?'Od '+KRR(z[0]):!z[0]?'Do '+KRR(z[1]):KRR(z[0])+' – '+KRR(z[1]))+'</span>'+
    (mimo?'<span>Mimo období: <b>'+mimo+' '+pl(mimo,co[0],co[1],co[2])+'</b></span><button type="button" data-ovse>Zobrazit vše</button>':'')+'</p>'}
function obdBind(body,k,znovu){var o=OBD[k],s=$('[data-obd]',body),v=$('[data-ovse]',body),t;
  if(s)s.addEventListener('change',function(){if(s.value==='vl'){var z=obdRoz(k),dn=DNES();o.od=z[0]||dn.slice(0,8)+'01';o.do=z[1]||dn}o.o=s.value;znovu();var s2=$('[data-obd]',body);if(s2)s2.focus()});
  if(v)v.addEventListener('click',function(e){e.stopPropagation();o.o='vse';znovu()});
  /* datum se může psát i z klávesnice: počkat, až je dopsaný rok, a vrátit kurzor do pole */
  [['[data-od]','od'],['[data-do]','do']].forEach(function(x){var i=$(x[0],body);if(!i)return;
    i.addEventListener('change',function(){clearTimeout(t);if(i.value&&i.value<'2000')return;t=setTimeout(function(){if(!i.isConnected)return;var a=document.activeElement,ak=a&&body.contains(a)?(a.hasAttribute('data-od')?'[data-od]':a.hasAttribute('data-do')?'[data-do]':''):'';
      ['od','do'].forEach(function(n){var y=$('[data-'+n+']',body).value;if(!y||y>='2000')o[n]=y});znovu();if(ak){var n=$(ak,body);if(n)n.focus()}},700)})})}

/* ---- Přehled: rezervace rozdělené podle plateb ---- */
function prehled(body,m){
  var dn=DNES(),mes=dn.slice(0,7),q=bezD(FIL.q).trim(),ob=OBD.prehled.o,z=obdRoz('prehled');
  var V=R().vse().filter(aktivni).map(function(r){return {r:r,s:stav(r)}}).filter(function(x){var r=x.r,dk=r.do||r.od||'';
    if(ob==='akt'&&!(dk>=dn||x.s.g==='po'))return false;
    if((ob==='rok'||ob==='loni')&&!vObd(r.od,z))return false;/* rok podle příjezdu, kratší období = kdo je v něm v kempu */
    if(['den','tyd','mes','mmes','vl'].indexOf(ob)>=0&&((z[1]&&!((r.od||dk)<=z[1]))||(z[0]&&!(dk>=z[0]))))return false;
    if(q&&bezD([r.jmeno,r.cislo,VS(r),r.email,r.telefon].join(' ')).indexOf(q)<0)return false;return true});
  var G={};SKUP.forEach(function(g){G[g[0]]=[]});V.forEach(function(x){G[x.s.g].push(x)});
  var sum=function(L,k){return L.reduce(function(s,x){return s+Math.max(0,x.s[k])},0)};
  var prijMes=D.platby.filter(function(p){return p.castka>0&&p.datum.slice(0,7)===mes}).reduce(function(s,p){return s+p.castka},0),
    nesp=D.platby.filter(function(p){return p.stav==='nova'&&p.castka>0});
  G.ceka.sort(function(a,b){return (a.s.spl||a.r.od||'')<(b.s.spl||b.r.od||'')?-1:1});G.mist.sort(function(a,b){return (a.r.od||'')<(b.r.od||'')?-1:1});G.po.sort(function(a,b){return (a.s.spl||a.r.do||'')<(b.s.spl||b.r.do||'')?-1:1});
  G.cast.sort(function(a,b){return (a.r.od||'')<(b.r.od||'')?-1:1});G.zap.sort(function(a,b){return (a.r.od||'')>(b.r.od||'')?-1:1});
  body.innerHTML='<div class="kp-kpi">'+
    '<div class="kp-k k-ceka"><b>'+G.ceka.length+'</b><span>Čeká na platbu<small>'+kc(sum(G.ceka,'zb'))+(G.mist.length?' · '+G.mist.length+' platí na místě ('+kc(sum(G.mist,'zb'))+')':'')+'</small></span></div>'+
    '<div class="kp-k k-po"><b>'+G.po.length+'</b><span>Nezaplaceno<small>'+kc(sum(G.po,'zb'))+' po splatnosti</small></span></div>'+
    '<div class="kp-k k-zap"><b>'+(G.zap.length+G.cast.length)+'</b><span>Zaplaceno<small>'+G.zap.length+' celé · '+G.cast.length+' záloha</small></span></div>'+
    '<button type="button" class="kp-k k-nesp" data-tab="pohyby" data-pf="nesp" title="Zobrazit nespárované platby"><b>'+nesp.length+'</b><span>Nespárované platby<small>přijato tento měsíc '+kc(prijMes)+'</small></span></button>'+
  '</div>'+
  '<div class="card kp-fil"><label class="kp-q">'+SV(IK.hled,17)+'<input class="inp" type="search" placeholder="Hledat jméno, číslo rezervace, VS…" value="'+esc(FIL.q)+'" aria-label="Hledat"></label>'+
    obdHtml('prehled')+'</div>'+
  '<div class="kp-cols">'+SKUP.map(function(g){var L=G[g[0]];return '<section class="kp-col '+g[3]+'"><header><h2>'+g[1]+' <span>'+L.length+'</span></h2><small>'+g[2]+'</small></header>'+
    (L.length?'<ul>'+L.slice(0,60).map(function(x){return radekR(x.r,x.s)}).join('')+'</ul>'+(L.length>60?'<p class="mut kp-vic">a dalších '+(L.length-60)+' – zužte hledání nebo období</p>':''):'<p class="mut kp-0">Nic tu není.</p>')+'</section>'}).join('')+'</div>';
  var inp=$('.kp-q input',body),t;inp.addEventListener('input',function(){clearTimeout(t);t=setTimeout(function(){FIL.q=inp.value;var pos=inp.selectionStart;prehled(body,m);var i2=$('.kp-q input',body);i2.focus();try{i2.setSelectionRange(pos,pos)}catch(e){}},200)});
  obdBind(body,'prehled',function(){prehled(body,m)});
  body.onclick=function(e){var b=e.target.closest('[data-rz]');if(!b)return;var r=najdiR(b.dataset.rz);if(!r)return;
    if(b.dataset.ak==='par')vyberPlatbu(r).then(function(ok){if(ok)kresli(m)});else if(b.dataset.ak==='fak')faktura(r).then(function(){kresli(m)});else rezDetail(r).then(function(z){if(z)kresli(m)})};
}
function radekR(r,s){
  var L=s.L;return '<li class="kp-r"><button type="button" class="kp-rb" data-rz="'+r.id+'"><span class="kp-rt"><b>'+esc(r.jmeno)+'</b><small>'+esc(r.cislo||'')+' · '+(r.od?KR(r.od)+' – '+KRR(r.do):'')+'</small></span>'+
    '<span class="kp-rc"><b>'+kc(s.zap)+'</b><small>z '+kc(s.cena)+'</small></span>'+bar(s)+'<span class="kp-rp">'+esc(s.pozn)+(L.length?' · '+SV(IK.banka,12)+' '+L.length+'× z účtu':'')+'</span></button></li>'}

/* ---- detail platebního stavu rezervace (z přehledu) ---- */
function rezDetail(r){return okno(function(d,konec){var s=stav(r);
  d.innerHTML='<form method="dialog" class="kp-dlg"><header><small>Rezervace '+esc(r.cislo||'')+' · VS '+esc(VS(r))+'</small><h2>'+esc(r.jmeno)+'</h2>'+stavChip(s)+'<button type="button" class="kp-x" data-n aria-label="Zavřít">'+SV(IK.x,18)+'</button></header>'+
    souhrn(r,s)+seznamPlateb(s.L,true)+seznamFaktur(r)+
    '<div class="kp-dlg-b"><a class="btn gh" href="#rezervace/'+encodeURIComponent(r.id)+'" data-n>'+SV(IK.ven,16)+'Otevřít rezervaci</a><span class="sp"></span><button type="button" class="btn gh" data-a="fak">'+SV(IK.pdf,16)+'Faktura PDF</button><button type="button" class="btn pri" data-a="par">'+SV(IK.link,16)+'Spárovat platbu</button></div></form>';
  d.addEventListener('click',function(e){var b=e.target.closest('[data-a],[data-pl],[data-kf],[data-kfs],[data-kfn],[data-kfz]');if(!b)return;
    if(b.dataset.kf){stahniF(b.dataset.kf);return}
    if(b.dataset.kfz){var f2=najdiF(b.dataset.kfz);if(f2){konec(false);zrusF(f2).then(function(){rezDetail(r)})}return}
    if(b.dataset.kfn){konec(false);vystavPosli(r).then(function(){rezDetail(r)});return}
    if(b.dataset.kfs){var f0=najdiF(b.dataset.kfs);if(f0){konec(false);posliF(f0).then(function(){rezDetail(r)})}return}
    if(b.dataset.pl){var p=D.platby.filter(function(x){return x.id===b.dataset.pl})[0];konec(true);if(p)detailPlatby(p);return}
    if(b.dataset.a==='par'){konec(false);vyberPlatbu(r).then(function(ok){if(ok)rezDetail(r)})}
    if(b.dataset.a==='fak'){konec(false);faktura(r)}})})}
function souhrn(r,s){return '<dl class="kp-sum"><div><dt>Cena celkem</dt><dd>'+kc(s.cena)+'</dd></div>'+(s.zal?'<div><dt>Záloha</dt><dd>'+kc(s.zal)+'<small>'+(s.spl?'splatnost '+KRR(s.spl):'')+'</small></dd></div>':'')+
  '<div><dt>Přijato na účet</dt><dd>'+kc(s.banka)+'<small>'+s.L.length+' '+pl(s.L.length,'platba','platby','plateb')+'</small></dd></div>'+(s.ozn>s.banka?'<div><dt>Označeno v rezervaci</dt><dd>'+kc(s.ozn)+'<small>ručně (hotově / mimo účet)</small></dd></div>':'')+
  '<div class="kp-sum-z '+s.g+'"><dt>'+(s.zb>0?'Zbývá zaplatit':s.zb<0?'Přeplatek':'Zaplaceno')+'</dt><dd>'+(s.zb?kc(Math.abs(s.zb)):'✓')+'</dd></div></dl>'+bar(s)}
function seznamFaktur(r){var L=fakturyRez(r);if(!L.length&&!chybiF(r))return '';
  return '<ul class="kp-pl kp-fl">'+(chybiF(r)?chybiRadek(r):'')+L.map(function(f){var fs=fStav(f),nh=nahrF(f),zr=zrus(f);if(nh)return '<li class="kp-fli nah1'+(zr?' kp-zr':'')+'"><button type="button" data-kf="'+f.id+'" title="Stáhnout PDF"><span><b>'+SV(IK.pdf,14)+' '+(f.data&&f.data.opravuje?'Opravný doklad':TYPF[fs.typ])+' '+esc(f.cislo)+'</b><small>nahrazena dokladem '+esc(nh)+'</small></span>'+(zr?fChip(fs):'')+'</button>'+(zr?'<p class="kp-fo"><span class="kp-zrt">'+esc(zrusTxt(f))+'</span></p>':f.demo||fs.zap?'':'<p class="kp-fo"><span></span><button type="button" class="kp-fs kp-fz" data-kfz="'+f.id+'">Zrušit fakturu</button></p>')+'</li>';return '<li class="kp-fli'+(zr?' kp-zr':'')+'"><button type="button" data-kf="'+f.id+'" title="Stáhnout PDF"><span><b>'+SV(IK.pdf,14)+' '+(f.data&&f.data.opravuje?'Opravný doklad':TYPF[fs.typ])+' '+esc(f.cislo)+'</b><small>na '+kc(fs.cil)+' · vystaveno '+KRR(f.vystaveno)+(f.data&&f.data.opravuje?' · opravuje '+esc(f.data.opravuje):'')+(nh?' · nahrazena dokladem '+esc(nh):'')+'</small></span>'+(nh?'':fChip(fs))+'</button>'+
    '<p class="kp-fo'+(odesl(f)&&!zr?' ok':'')+'">'+SV(IK.mail,12)+'<span'+(zr?' class="kp-zrt"':'')+'>'+esc(zr?zrusTxt(f):odeslTxt(f))+'</span>'+(f.demo||nh||zr?'':'<button type="button" class="kp-fs" data-kfs="'+f.id+'">'+(odesl(f)?'Odeslat znovu':'Odeslat e-mailem')+'</button>')+(f.demo||nh||zr||fs.zap?'':'<button type="button" class="kp-fs kp-fz" data-kfz="'+f.id+'">Zrušit fakturu</button>')+'</p></li>'}).join('')+'</ul>'}
function stahniF(id){var f=D.faktury.filter(function(x){return String(x.id)===String(id)})[0];if(f)pdf(f).catch(function(x){A.toast(x.message,1)})}
/* na co platba šla: nejdřív se plní záloha, zbytek je doplatek (podle data přijetí) */
function rozdel(r){var s=stav(r),zbZ=s.zal,zbC=s.cena-s.zal,o={};
  s.L.forEach(function(p){var c=p.castka,naZ=Math.min(Math.max(zbZ,0),c),naD=Math.min(Math.max(zbC,0),c-naZ),pre=c-naZ-naD;zbZ-=naZ;zbC-=naD;
    var cele=naD>0&&zbC<0.5&&zbZ<0.5&&naZ+naD>=s.cena-0.5;/* jedna platba na celou částku */
    o[p.id]=naZ>0&&naD<=0&&pre<=0?['zal','Záloha']:naZ<=0&&naD>0&&pre<=0?['dop',cele?'Zaplaceno celé':s.zal||zbC<0.5?'Doplatek':'Část platby']:naZ>0&&naD>0&&pre<=0&&cele?['zd','Zaplaceno celé']:naZ>0&&naD>0?['zd','Záloha + doplatek']:naZ<=0&&naD<=0?['pre','Přeplatek']:['zd','Záloha + přeplatek']});return o}
/* datum přijetí zálohy a doplatku z účtu (pro kartu Platba v detailu rezervace) */
P.datyPlateb=function(r){var o=rozdel(r),x={};platbyRez(r).forEach(function(p){var k=(o[p.id]||[])[0];if((k==='zal'||k==='zd')&&!x.zal)x.zal=p.datum;if(k==='dop'||k==='zd'){x.dop=p.datum;x.dopHot=(x.dopHot!==false)&&hotove(p)}});return x};
var naCo=function(p){var r=p.rez&&p.stav==='sparovana'&&najdiR(p.rez);if(!r)return null;return rozdel(r)[p.id]||null};
var naCoChip=function(x){return x?'<span class="kp-na '+x[0]+'">'+x[1]+'</span>':''};
var hotove=function(p){return p.hotove!=null?!!p.hotove:/^Hotov/i.test(p.nazev||'')};/* zaplaceno na místě (server: kk_platba_hotove) *//* zaplaceno na místě */
/* ručně spárovaná platba s jiným / žádným VS: je spárovaná, jen to upozorní */
function vsPozn(p){var r=p.rez&&p.stav==='sparovana'&&najdiR(p.rez);if(!r)return '';var vp=String(p.vs||'').replace(/^0+/,''),vr=VS(r).replace(/^0+/,'');
  if(vp&&vr&&vp!==vr)return '<small class="kp-vsx">'+SV(IK.info,13)+'Spárováno ručně – VS nesedí (platba '+esc(p.vs)+', rezervace '+esc(VS(r))+')</small>';
  if(!vp&&vr&&!hotove(p))return '<small class="kp-vsx ok">'+SV(IK.info,13)+'Spárováno ručně – platba přišla bez VS</small>';return ''}
function seznamPlateb(L,klik){if(!L.length)return '<p class="mut kp-0">Zatím žádná platba z účtu.</p>';
  return '<ul class="kp-pl">'+L.map(function(p){return '<li>'+(klik?'<button type="button" data-pl="'+p.id+'">':'<div>')+'<span><b>'+naCoChip(naCo(p))+kc(p.castka)+'</b><small>'+KRR(p.datum)+' · '+esc(p.nazev||zdrojTxt(p))+(p.vs?' · VS '+esc(p.vs):'')+'</small>'+vsPozn(p)+'</span><em>'+(p.parovani==='auto'?'automaticky':'spárováno ručně')+'</em>'+(klik?'</button>':'</div>')+'</li>'}).join('')+'</ul>'}

/* ---- Pohyby na účtu ---- */
function pohyby(body,m){
  var q=bezD(FIL.q).trim(),F=[['nesp','Nespárované'],['sp','Spárované'],['ign','Nepatří k rezervaci'],['out','Odchozí'],['zr','Zrušené'],['vse','Vše']];
  var druh=function(p){return p.stav==='zrus'?'zr':p.castka<0?'out':p.stav==='sparovana'?'sp':p.stav==='ignor'?'ign':'nesp'};
  var cnt={nesp:0,sp:0,ign:0,out:0,zr:0,vse:0},z=obdRoz('pohyby'),nespV=0;D.platby.forEach(function(p){if(druh(p)==='nesp')nespV++;if(vObd(p.datum,z)){cnt[druh(p)]++;cnt.vse++}});
  var LV=D.platby.filter(function(p){var k=druh(p);if(FIL.pf!=='vse'&&k!==FIL.pf)return false;
    if(q){var r=p.rez&&najdiR(p.rez);if(bezD([p.nazev,p.zprava,p.vs,p.protiucet,String(p.castka),r&&r.jmeno,r&&r.cislo,p.stav==='zrus'?'zrušena '+((p.zruseno||{}).duvod||''):''].join(' ')).indexOf(q)<0)return false}return true}),L=LV.filter(function(p){return vObd(p.datum,z)}),mimo=LV.length-L.length;
  body.innerHTML='<div class="card kp-fil"><div class="kp-pf" role="group" aria-label="Filtr">'+F.map(function(f){return '<button type="button" data-pf="'+f[0]+'" aria-pressed="'+(FIL.pf===f[0])+'">'+f[1]+' <span>'+cnt[f[0]]+'</span></button>'}).join('')+'</div>'+
    '<label class="kp-q">'+SV(IK.hled,17)+'<input class="inp" type="search" placeholder="Hledat jméno, VS, účet, částku…" value="'+esc(FIL.q)+'" aria-label="Hledat"></label>'+obdHtml('pohyby')+
    (nespV?'<button type="button" class="btn sm gh" data-auto>'+SV(IK.sync,15)+'Spárovat podle VS</button>':'')+'</div>'+obdInfo('pohyby',mimo,FIL.pf==='nesp'?['nespárovaná platba','nespárované platby','nespárovaných plateb']:['další platba','další platby','dalších plateb'])+
    (L.length?'<div class="card kp-tw"><table class="kp-t"><thead><tr><th>Datum</th><th>Od koho</th><th>VS · zpráva</th><th class="r">Částka</th><th>Rezervace</th><th></th></tr></thead><tbody>'+L.map(function(p){
      var n=p.stav==='nova'&&p.castka>0?P.navrh(p):null;
      return '<tr data-pl="'+p.id+'" class="'+(p.stav==='zrus'?'kp-zr':p.stav==='nova'&&p.castka>0?'nesp':'')+'"><td>'+KRR(p.datum)+'</td><td><b>'+esc(p.nazev||'—')+'</b><small>'+esc(p.protiucet||zdrojTxt(p))+'</small></td>'+
        '<td>'+(p.vs?'<b class="kp-vs">'+esc(p.vs)+'</b>':'<span class="mut">bez VS</span>')+'<small>'+esc(p.zprava||'')+'</small></td><td class="r kp-c'+(p.castka<0?' out':'')+'">'+(p.castka>0?'+ ':'')+kc(p.castka)+'</td>'+
        '<td>'+platbaStav(p)+'</td><td class="r">'+(n?'<button type="button" class="btn sm pri" data-ok="'+n.r.id+'">Potvrdit</button>':p.stav==='nova'&&p.castka>0?'<button type="button" class="btn sm" data-par>Spárovat</button>':'')+'</td></tr>'}).join('')+'</tbody></table></div>':
      '<div class="card empty"><p>'+(q||mimo?'V tomto období'+(q?' hledání nic neodpovídá.':' nic není.'):FIL.pf==='nesp'?'Všechny příchozí platby jsou spárované. 👍':'Nic tu není.')+'</p>'+'</div>');
  var inp=$('.kp-q input',body),t;inp.addEventListener('input',function(){clearTimeout(t);t=setTimeout(function(){FIL.q=inp.value;var pos=inp.selectionStart;pohyby(body,m);var i2=$('.kp-q input',body);i2.focus();try{i2.setSelectionRange(pos,pos)}catch(e){}},200)});
  obdBind(body,'pohyby',function(){pohyby(body,m)});
  body.onclick=function(e){var b=e.target.closest('[data-pf],[data-pl],[data-auto]');if(!b)return;
    if(b.dataset.pf){FIL.pf=b.dataset.pf;pohyby(body,m);return}
    if(b.hasAttribute('data-auto')){akce('auto').then(function(d){A.toast(d.sparovano?'Spárováno '+d.sparovano+' '+pl(d.sparovano,'platba','platby','plateb')+' podle VS.':'Podle VS se nic dalšího spárovat nedalo. Zkuste návrhy nebo ruční spárování.');if(d.sparovano)zaznam('automatické párování podle VS: '+d.sparovano);kresli(m)},function(x){A.toast(x.message,1)});return}
    var p=D.platby.filter(function(x){return x.id===b.dataset.pl})[0];if(!p)return;
    var t2=e.target.closest('[data-ok],[data-par]');
    if(t2&&t2.dataset.ok){var r=najdiR(t2.dataset.ok);paruj(p,r).then(function(ok){if(ok)kresli(m)});return}
    if(t2&&t2.hasAttribute('data-par')){vyberRez(p).then(function(ok){if(ok)kresli(m)});return}
    detailPlatby(p).then(function(z){if(z)kresli(m)})};
}

/* ---- detail jedné platby: údaje, spárování, poznámka, historie ---- */
function detailPlatby(p){return okno(function(d,konec){
  var zr=p.stav==='zrus',r=!zr&&p.rez&&najdiR(p.rez),n=!r&&p.stav==='nova'&&p.castka>0?navrhy(p,3):[],s=r?stav(r):null,rz=zr&&p.rez&&najdiR(p.rez);
  var kv=function(a,b){return b?'<div><dt>'+a+'</dt><dd>'+b+'</dd></div>':''};
  d.innerHTML='<form method="dialog" class="kp-dlg"><header><small>'+(p.castka<0?'Odchozí platba':'Příchozí platba')+' · '+KRR(p.datum)+' · '+esc(zdrojTxt(p))+'</small><h2 class="kp-c'+(p.castka<0?' out':'')+(zr?' kp-zrc':'')+'">'+(p.castka>0?'+ ':'')+kc(p.castka)+'</h2>'+platbaStav(p).replace(/<small>.*?<\/small>/,'')+'<button type="button" class="kp-x" data-n aria-label="Zavřít">'+SV(IK.x,18)+'</button></header>'+
    '<dl class="kp-kv">'+kv('Od koho',esc(p.nazev))+kv('Účet',esc(p.protiucet))+kv('Variabilní symbol',p.vs?'<b>'+esc(p.vs)+'</b>':'<span class="mut">bez VS</span>')+kv('Zpráva',esc(p.zprava))+kv('Konst. / spec. symbol',esc([p.ks,p.ss].filter(Boolean).join(' / ')))+'</dl>'+
    (zr?'<div class="kp-zrb">'+SV(IK.x,16)+'<div><b>Platba je zrušená</b><small>'+esc(zrusPTxt(p))+'</small><small>Nepočítá se do zaplaceného'+(rz?' u rezervace '+esc((rz.cislo||'')+' '+rz.jmeno):'')+'. Zůstává tu kvůli historii'+(smiZrusit()?', jde obnovit':'')+'.</small></div></div>':'')+
    (r?'<div class="kp-rez"><div><small>Spárováno '+(p.parovani==='auto'?'automaticky podle VS':'ručně')+'</small><b>'+esc(r.jmeno)+'</b><span>'+esc(r.cislo||'')+' · '+KR(r.od)+' – '+KRR(r.do)+' · '+esc(R().STAVY[r.stav]||'')+'</span></div><div class="kp-rez-s">'+stavChip(s)+'<small>'+esc(s.pozn)+'</small></div>'+
      (s.zal&&Math.abs(p.castka-s.zal)>=1&&Math.abs(p.castka-s.cena)>=1&&Math.abs(s.zb)>=1?'<p class="kp-war">'+SV(IK.info,15)+'Částka nesedí se zálohou ('+kc(s.zal)+') ani s celou cenou ('+kc(s.cena)+').</p>':'')+
      '<a class="btn sm gh" href="#rezervace/'+encodeURIComponent(r.id)+'" data-n>'+SV(IK.ven,15)+'Otevřít rezervaci</a></div>':
     n.length?'<div class="kp-nvh"><h3>'+SV(IK.hvezda,16)+'Nejspíš patří k</h3><ul>'+n.map(function(x){return '<li><button type="button" data-ok="'+x.r.id+'"><span><b>'+esc(x.r.jmeno)+'</b><small>'+esc(x.r.cislo||'')+' · '+KR(x.r.od)+' – '+KRR(x.r.do)+' · '+esc(x.s.pozn)+'</small><em>'+esc(x.duv.join(' · '))+'</em></span><i>Spárovat</i></button></li>'}).join('')+'</ul></div>':'')+
    '<label class="f kp-pz">Poznámka<textarea class="inp" rows="2" maxlength="500" placeholder="např. platil za kamaráda, vráceno zpět…">'+esc(p.pozn)+'</textarea></label>'+
    '<details class="kp-h"><summary>Historie platby ('+p.hist.length+')</summary><ol>'+p.hist.slice().reverse().map(function(h){return '<li><b>'+esc(h.co)+'</b><small>'+cas(h.t)+(h.kdo?' · '+esc(h.kdo):'')+'</small></li>'}).join('')+'</ol></details>'+
    '<div class="kp-dlg-b">'+
      (!zr&&smiZrusit()?'<button type="button" class="btn gh dan" data-a="zrus">Zrušit platbu</button>':'')+
      (zr&&smiZrusit()?'<button type="button" class="btn gh" data-a="obnov">Obnovit platbu</button>':'')+
      (zr?'':r?'<button type="button" class="btn gh" data-a="odp">Zrušit spárování</button>':p.castka>0&&p.stav==='nova'?'<button type="button" class="btn gh" data-a="ign">Nepatří k rezervaci</button>':p.stav==='ignor'?'<button type="button" class="btn gh" data-a="neign">Vrátit mezi nespárované</button>':'')+
      '<span class="sp"></span>'+(p.castka>0&&p.stav!=='ignor'&&!zr?'<button type="button" class="btn'+(r?' gh':' pri')+'" data-a="par">'+SV(IK.link,16)+(r?'Přesunout k jiné rezervaci':'Vybrat rezervaci')+'</button>':'')+
      '<button type="button" class="btn'+(r||p.stav!=='nova'?' pri':' gh')+'" data-a="ulozit">Hotovo</button></div></form>';
  var ta=$('textarea',d),zmena=false;
  var ulozPozn=function(){return ta.value.trim()!==(p.pozn||'')?akce('pozn',{id:p.id,pozn:ta.value}).then(function(){zmena=true;zaznam('poznámka k platbě '+kc(p.castka)+' ('+KRR(p.datum)+')')}):Promise.resolve()};
  d.addEventListener('click',function(e){var b=e.target.closest('[data-a],[data-ok]');if(!b)return;
    var hot=function(){konec(true)},chyba=function(x){A.toast(x.message,1)};
    if(b.dataset.ok){var rr=najdiR(b.dataset.ok);ulozPozn().then(function(){konec(true);paruj(p,rr)});return}
    var a=b.dataset.a;
    if(a==='ulozit')ulozPozn().then(function(){konec(zmena)},chyba);
    if(a==='par')ulozPozn().then(function(){konec(true);vyberRez(p)});
    if(a==='odp')ulozPozn().then(function(){konec(true);return A.ptej('Zrušit spárování?\n\nPlatba '+kc(p.castka)+' se vrátí mezi nespárované. Důvod se zapíše do historie platby (nepovinné).',{pole:'',ok:'Zrušit spárování'})}).then(function(du){if(du==null)return;return akce('odparuj',{id:p.id,duvod:du}).then(function(){zaznam('zrušeno spárování platby '+kc(p.castka)+(r?' s '+(r.cislo||'')+' '+r.jmeno:''));A.toast('Spárování zrušeno.');rerender()})}).catch(chyba);
    if(a==='ign')ulozPozn().then(function(){konec(true);return A.ptej('Platba nepatří k žádné rezervaci?\n\nNapř. platba od školy za lodě, vratka, převod mezi účty. Přesune se mezi „Nepatří k rezervaci“ a nebude strašit v nespárovaných. Můžete napsat proč (nepovinné).',{pole:'',ok:'Označit'})}).then(function(du){if(du==null)return;return akce('ignoruj',{id:p.id,ignor:1,duvod:du}).then(function(){zaznam('platba '+kc(p.castka)+' ('+KRR(p.datum)+') označena: nepatří k rezervaci');A.toast('Označeno.');rerender()})}).catch(chyba);
    if(a==='neign')akce('ignoruj',{id:p.id,ignor:0}).then(function(){zaznam('platba '+kc(p.castka)+' vrácena mezi nespárované');hot()},chyba);
    if(a==='zrus')ulozPozn().then(function(){konec(true);return zrusP(p,r)}).catch(chyba);
    if(a==='obnov')ulozPozn().then(function(){konec(true);return obnovP(p)}).catch(chyba);
  })})}
/* zrušení platby (pohybu na účtu): nic se nemaže, platba zůstane v seznamu jako zrušená a nepočítá se do zaplaceného.
   Vlastní okno s povinným důvodem; historii platby i rezervace zapíše server, do Záznamu akcí prohlížeč. */
function zrusP(p,r,pred){
  return A.ptej('Zrušit platbu '+kc(p.castka)+'?\n\n'+KRR(p.datum)+' · '+(p.nazev||zdrojTxt(p))+(p.vs?' · VS '+p.vs:'')+'. Platba se nesmaže – zůstane v Pohybech na účtu označená jako zrušená, ale nebude se počítat do zaplaceného'+(r?' a stav platby rezervace '+(r.cislo||'')+' '+r.jmeno+' se přepočítá':'')+'. Kdo a kdy ji zrušil, se zapíše do historie.\n\nNapište důvod zrušení:',{pole:pred||'',ok:'Zrušit platbu',ne:'Zpět',nebezp:1}).then(function(du){if(du==null||du===false)return false;du=String(du).trim();
    if(!du){A.toast('Napište důvod zrušení platby.',1);return zrusP(p,r)}
    return akce('zrus',{id:p.id,duvod:du}).then(function(){
      zaznam('zrušena platba '+kc(p.castka)+' ('+KRR(p.datum)+(p.nazev?', '+p.nazev:'')+')'+(r?' u '+(r.cislo||'')+' '+r.jmeno:'')+' – '+du);A.toast('Platba zrušena.');rerender();return true})})}
/* obnovení zrušené platby (stejné právo jako zrušení): vrátí se, jak byla před zrušením, a znovu se počítá do zaplaceného */
function obnovP(p){var z=p.zruseno||{},rz=z.stav==='sparovana'&&p.rez&&najdiR(p.rez);
  return A.ptej('Obnovit platbu '+kc(p.castka)+'?\n\n'+KRR(p.datum)+' · '+(p.nazev||zdrojTxt(p))+'. '+(rz?'Platba se znovu spáruje s rezervací '+(rz.cislo||'')+' '+rz.jmeno+' a stav platby se přepočítá.':z.stav==='ignor'?'Vrátí se mezi „Nepatří k rezervaci“.':'Vrátí se mezi nespárované a zkusí se spárovat podle VS.')+' Obnovení se zapíše do historie.\n\nDůvod (nepovinné):',{pole:'',ok:'Obnovit platbu',ne:'Zpět'}).then(function(du){if(du==null||du===false)return false;du=String(du).trim();
    return akce('obnov',{id:p.id,duvod:du}).then(function(){
      zaznam('obnovena zrušená platba '+kc(p.castka)+' ('+KRR(p.datum)+(p.nazev?', '+p.nazev:'')+')'+(rz?' u '+(rz.cislo||'')+' '+rz.jmeno:'')+(du?' – '+du:''));A.toast('Platba obnovena.');rerender();return true})})}
/* po akci z okna překreslit to, co je zrovna otevřené (sekce Platby nebo detail rezervace) */
function rerender(){var m=$('#main');if(/^#platby/.test(location.hash)&&m&&$('.kp-body',m))kresli(m);
  $$('[data-kkp-box]').forEach(function(x){var r=najdiR(x.dataset.kkpBox);if(!r)return;if(m&&m.otevri&&!document.querySelector('dialog[open]')){var y=window.scrollY;m.otevri(r.id);scrollTo(0,y)}else x.outerHTML=P.detailBox(r)})}
P.rerender=rerender;

/* ---- spárovat platbu s rezervací (potvrzení vlastním oknem) ---- */
function paruj(p,r){if(!r||!p)return Promise.resolve(false);var s=stav(r),W=[],
    vp=String(p.vs||'').replace(/^0+/,''),vr=VS(r).replace(/^0+/,''),txt=bezD((p.nazev||'')+' '+(p.zprava||'')),
    jm=bezD(r.jmeno||'').split(/[\s,.-]+/).filter(function(x){return x.length>2&&x!=='rodina'}),
    jmOk=jm.some(function(x){x=x.replace(/ovi$/,'');return x.length>2&&txt.indexOf(x)>=0})||(r.cislo&&txt.indexOf(bezD(r.cislo))>=0),
    cOk=s.zal&&Math.abs(p.castka-s.zal)<1||Math.abs(p.castka-s.cena)<1||s.zb>0&&Math.abs(p.castka-s.zb)<1||s.zal&&s.zap<s.zal&&Math.abs(p.castka-(s.zal-s.zap))<1,
    po=Math.round((s.cena-Math.max(s.ozn,s.banka+p.castka))*100)/100,jina=p.rez&&p.rez!==r.id?najdiR(p.rez):null;
  /* párovat jde vždy – jen upozorníme, když to vypadá na chybu */
  if(vp&&vr&&vp!==vr)W.push('Variabilní symbol platby ('+p.vs+') není VS této rezervace ('+VS(r)+').');
  if(!jmOk&&(p.nazev||p.zprava))W.push('Plátce „'+(p.nazev||'—')+'“ se nejmenuje jako host ('+r.jmeno+').');
  if(!cOk)W.push('Částka '+kc(p.castka)+' neodpovídá '+(s.zal?'záloze ('+kc(s.zal)+'), ':'')+'ceně ('+kc(s.cena)+')'+(s.zb>0&&s.zb!==s.cena?' ani doplatku ('+kc(s.zb)+')':'')+'.');
  if(s.zb<=0)W.push('Rezervace už je celá zaplacená – vznikne přeplatek.');
  if(r.stav==='zru')W.push('Rezervace je zrušená.');
  if(jina)W.push('Platba je teď spárovaná s '+(jina.cislo||'')+' '+jina.jmeno+' – přesune se sem.');
  var roz=W.length?'':s.zal&&Math.abs(p.castka-s.zal)<1?'Odpovídá záloze.':Math.abs(p.castka-s.cena)<1?'Odpovídá celé ceně.':'Odpovídá doplatku.';
  return A.ptej((W.length?'Vypadá to na chybu – opravdu spárovat?':'Spárovat platbu '+kc(p.castka)+' s rezervací '+(r.cislo||'')+'?')+'\n\n'+
    (W.length?'Platba '+kc(p.castka)+' · '+(p.nazev||'bez jména')+' · '+KRR(p.datum)+'\nRezervace '+(r.cislo||'')+' · '+r.jmeno+' · '+KR(r.od)+' – '+KRR(r.do)+'\n\n'+W.map(function(x){return '⚠ '+x}).join('\n')+'\n\nPokud víte, že platba patří sem (např. platil někdo jiný), klidně spárujte.':r.jmeno+' · '+KR(r.od)+' – '+KRR(r.do)+'\n'+roz)+
    '\n\nPo spárování: '+(po<=0?(po<0?'přeplatek '+kc(-po):'zaplaceno celé'):'zbývá zaplatit '+kc(po))+'.',{ok:W.length?'Přesto spárovat':'Spárovat',nebezp:W.length?1:0}).then(function(ok){if(!ok)return false;
    return akce('paruj',{id:p.id,rez:r.id}).then(function(){zaznam('platba '+kc(p.castka)+' ('+KRR(p.datum)+') spárována s '+(r.cislo||'')+' '+r.jmeno+(W.length?' (přes upozornění: '+W.join(' ')+')':''));A.toast('Spárováno s '+(r.cislo||'')+' '+r.jmeno+'.');rerender();return true},function(x){A.toast('Spárování se nepovedlo: '+(x&&x.message||'neznámá chyba'),1);return false})}).catch(function(x){A.toast('Spárování se nepovedlo: '+(x&&x.message||x),1);return false})}

/* výběr rezervace k platbě: nahoře návrhy, pak hledání ve všech */
function vyberRez(p){var vybrano=null;return okno(function(d,konec){
  var Lall=R().vse().filter(aktivni).map(function(r){var s=stav(r),x=skore(p,r,s);return {r:r,s:s,b:x.b,duv:x.duv}});
  d.innerHTML='<form method="dialog" class="kp-dlg kp-vyb"><header><small>Ke které rezervaci patří platba?</small><h2>'+kc(p.castka)+' <span class="mut">· '+esc(p.nazev||'')+'</span></h2><p class="mut">'+KRR(p.datum)+(p.vs?' · VS '+esc(p.vs):' · bez VS')+(p.zprava?' · „'+esc(p.zprava)+'“':'')+'</p><button type="button" class="kp-x" data-n aria-label="Zavřít">'+SV(IK.x,18)+'</button></header>'+
    '<label class="kp-q">'+SV(IK.hled,17)+'<input class="inp" type="search" placeholder="Jméno, číslo rezervace, datum…" aria-label="Hledat rezervaci"></label><ul class="kp-vl"></ul></form>';
  var ul=$('.kp-vl',d),inp=$('input',d);
  var vypis=function(){var q=bezD(inp.value).trim(),L=Lall.filter(function(x){return !q||bezD([x.r.jmeno,x.r.cislo,VS(x.r),KR(x.r.od),x.r.email,x.r.telefon].join(' ')).indexOf(q)>=0})
      .sort(function(a,b){return b.b-a.b||((a.s.g==='ceka'||a.s.g==='po')===(b.s.g==='ceka'||b.s.g==='po')?((a.r.od||'')<(b.r.od||'')?1:-1):(a.s.g==='ceka'||a.s.g==='po')?-1:1)}).slice(0,40);
    ul.innerHTML=L.length?L.map(function(x){return '<li><button type="button" data-r="'+x.r.id+'"'+(x.b>=60?' class="top"':'')+'><span><b>'+esc(x.r.jmeno)+'</b><small>'+esc(x.r.cislo||'')+' · '+KR(x.r.od)+' – '+KRR(x.r.do)+'</small>'+(x.b>=60?'<em>'+SV(IK.hvezda,12)+esc(x.duv.join(' · '))+'</em>':'')+'</span><span class="kp-vr">'+stavChip(x.s)+'<small>'+esc(x.s.pozn)+'</small></span></button></li>'}).join(''):'<li class="mut kp-0">Nic nenalezeno.</li>'};
  vypis();inp.addEventListener('input',vypis);setTimeout(function(){inp.focus()},30);
  ul.addEventListener('click',function(e){var b=e.target.closest('[data-r]');if(!b)return;vybrano=najdiR(b.dataset.r);konec(true)})}).then(function(ok){return ok&&vybrano?paruj(p,vybrano):false}).catch(function(x){A.toast('Chyba: '+(x&&x.message||x),1);return false})}

/* výběr platby k rezervaci (z detailu rezervace) */
function vyberPlatbu(r){var vyb=null;return okno(function(d,konec){var s=stav(r);
  var L=D.platby.filter(function(p){return p.castka>0&&p.stav==='nova'}).map(function(p){var x=skore(p,r,s);return {p:p,b:x.b,duv:x.duv}}).sort(function(a,b){return b.b-a.b||(a.p.datum<b.p.datum?1:-1)});
  d.innerHTML='<form method="dialog" class="kp-dlg kp-vyb"><header><small>Spárovat platbu s rezervací '+esc(r.cislo||'')+'</small><h2>'+esc(r.jmeno)+'</h2><p class="mut">'+esc(s.pozn)+' · VS '+esc(VS(r))+'</p><button type="button" class="kp-x" data-n aria-label="Zavřít">'+SV(IK.x,18)+'</button></header>'+
    (L.length?'<ul class="kp-vl">'+L.slice(0,40).map(function(x){var p=x.p;return '<li><button type="button" data-p="'+p.id+'"'+(x.b>=60?' class="top"':'')+'><span><b>'+kc(p.castka)+' · '+esc(p.nazev||'—')+'</b><small>'+KRR(p.datum)+(p.vs?' · VS '+esc(p.vs):' · bez VS')+(p.zprava?' · '+esc(p.zprava):'')+'</small>'+(x.b>=60?'<em>'+SV(IK.hvezda,12)+esc(x.duv.join(' · '))+'</em>':'')+'</span></button></li>'}).join('')+'</ul>':'<p class="mut kp-0">Na účtu není žádná nespárovaná příchozí platba.</p>')+
    '<div class="kp-dlg-b"><span class="sp"></span><button type="button" class="btn gh" data-a="ruc">'+SV(IK.plus,16)+'Zaplatil jinak – zadat ručně</button></div></form>';
  d.addEventListener('click',function(e){var b=e.target.closest('[data-p],[data-a]');if(!b)return;if(b.dataset.a==='ruc'){vyb='ruc';konec(true);return}vyb=D.platby.filter(function(p){return p.id===b.dataset.p})[0];konec(true)})})
  .then(function(ok){if(!ok)return false;if(vyb==='ruc')return pridej(r);if(!vyb){A.toast('Platba se nenašla, zkuste to znovu.',1);return false}return paruj(vyb,r)}).catch(function(x){A.toast('Chyba: '+(x&&x.message||x),1);return false})}

/* ruční zadání platby (hotovost, karta, platba mimo účet) */
function pridej(r0){var ok=false;return okno(function(d,konec){var vyb=null;
  d.innerHTML='<form class="kp-dlg kp-frm" novalidate autocomplete="off"><header><small>Platba mimo výpis z banky (hotově, kartou…)</small><h2>Zadat platbu ručně</h2><button type="button" class="kp-x" data-n aria-label="Zavřít">'+SV(IK.x,18)+'</button></header>'+
    '<div class="kp-acw"><label class="f">Od koho<input class="inp" name="nazev" maxlength="160" placeholder="Začněte psát jméno nebo číslo rezervace…" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="kpac"></label><ul class="kp-ac" id="kpac" role="listbox" hidden></ul></div>'+
    '<div class="kp-vyr" hidden></div>'+
    '<div class="kp-g2"><label class="f">Částka (Kč)<input class="inp" name="castka" inputmode="decimal" required></label><label class="f">Datum<input class="inp" type="date" name="datum" value="'+DNES()+'"></label></div>'+
    '<div class="kp-g2"><label class="f">Způsob<select class="inp" name="zp"><option>Hotově na recepci</option><option>Kartou na recepci</option><option>Převodem</option><option>Jinak</option></select></label><label class="f">Variabilní symbol<input class="inp" name="vs" inputmode="numeric" maxlength="10" placeholder="doplní se samo"></label></div>'+
    '<label class="f">Poznámka<input class="inp" name="pozn" maxlength="300"></label><p class="err-msg" role="alert" hidden></p>'+
    '<div class="kp-dlg-b"><span class="sp"></span><button type="button" class="btn gh" data-n>Zrušit</button><button type="submit" class="btn pri">Uložit</button></div></form>';
  var f=$('form',d),er=$('.err-msg',d),ac=$('.kp-ac',d),vr=$('.kp-vyr',d),ok0=$('[type=submit]',d),L=[],ak=-1;
  /* kolik asi platí: se zálohou nejdřív záloha, jinak zbytek */
  var navrhC=function(s){return s.zal&&s.zap<s.zal?Math.round((s.zal-s.zap)*100)/100:Math.max(0,s.zb)};
  var vyber=function(r,odkud){vyb=r;ac.hidden=true;f.nazev.setAttribute('aria-expanded','false');
    if(!r){vr.hidden=true;vr.innerHTML='';ok0.textContent='Uložit';return}
    var s=stav(r),c=navrhC(s),co=s.zal&&s.zap<s.zal?'záloha':s.zal?'doplatek':'celá částka';
    if(odkud!=='jmeno')f.nazev.value=r.jmeno;if(odkud!=='vs')f.vs.value=VS(r);if(c&&!+String(f.castka.value).replace(',','.'))f.castka.value=String(c).replace('.',',');
    vr.hidden=false;vr.innerHTML='<div><small>Spáruje se s rezervací</small><b>'+esc(r.jmeno)+'</b><span>'+esc(r.cislo||'')+' · '+KR(r.od)+' – '+KRR(r.do)+' · VS '+esc(VS(r))+'</span></div><div class="kp-vyr-s">'+stavChip(s)+'<small>'+(c?'čeká se: '+co+' '+kc(c):esc(s.pozn))+'</small></div><button type="button" class="btn sm gh" data-x>Odebrat</button>';
    ok0.textContent='Uložit a spárovat'};
  var hledej=function(){var q=bezD(f.nazev.value).trim();if(vyb&&q!==bezD(vyb.jmeno))vyber(null);
    if(q.length<2){ac.hidden=true;return}
    L=R().vse().filter(aktivni).filter(function(r){return bezD([r.jmeno,r.cislo,VS(r),r.email,r.telefon].join(' ')).indexOf(q)>=0}).map(function(r){return {r:r,s:stav(r)}})
      .sort(function(a,b){var z=function(x){return (' '+bezD(x.r.jmeno+' '+(x.r.cislo||''))).indexOf(' '+q)>=0?0:1},o=function(x){return x.s.g==='ceka'||x.s.g==='po'?0:x.s.g==='cast'?1:2};return z(a)-z(b)||o(a)-o(b)||((a.r.od||'')<(b.r.od||'')?1:-1)}).slice(0,7);ak=L.length?0:-1;
    ac.innerHTML=L.length?L.map(function(x,i){var c=navrhC(x.s);return '<li role="option" data-i="'+i+'"'+(i===ak?' aria-selected="true"':'')+'><span><b>'+esc(x.r.jmeno)+'</b><small>'+esc(x.r.cislo||'')+' · '+KR(x.r.od)+' – '+KRR(x.r.do)+'</small></span><span class="kp-acr">'+stavChip(x.s)+'<small>'+(c?'čeká '+kc(c):'')+'</small></span></li>'}).join(''):'<li class="kp-0 mut">Žádná rezervace – uloží se jen jako platba.</li>';
    ac.hidden=false;f.nazev.setAttribute('aria-expanded','true')};
  f.nazev.addEventListener('input',hledej);
  f.nazev.addEventListener('keydown',function(e){if(ac.hidden||!L.length)return;
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();ak=(ak+(e.key==='ArrowDown'?1:-1)+L.length)%L.length;$$('li',ac).forEach(function(li,i){li.setAttribute('aria-selected',i===ak)})}
    else if(e.key==='Enter'&&ak>=0){e.preventDefault();vyber(L[ak].r,'');f.castka.focus();f.castka.select()}
    else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();ac.hidden=true}});
  ac.addEventListener('mousedown',function(e){var li=e.target.closest('[data-i]');if(!li)return;e.preventDefault();vyber(L[+li.dataset.i].r,'');f.castka.focus();f.castka.select()});
  f.nazev.addEventListener('blur',function(){setTimeout(function(){ac.hidden=true},150)});
  /* VS: když sedí na rezervaci, doplní se zbytek */
  f.vs.addEventListener('input',function(){var v=f.vs.value.replace(/\D/g,'').replace(/^0+/,'');if(vyb&&VS(vyb).replace(/^0+/,'')!==v)vyber(null);if(!v)return;
    var M=R().vse().filter(function(r){return r.stav!=='blk'&&VS(r).replace(/^0+/,'')===v});if(M.length===1)vyber(M[0],'vs')});
  vr.addEventListener('click',function(e){if(e.target.closest('[data-x]')){vyber(null);f.nazev.focus()}});
  if(r0)vyber(r0,'');
  setTimeout(function(){(r0?f.castka:f.nazev).focus();if(r0)f.castka.select()},30);
  f.addEventListener('submit',function(e){e.preventDefault();if(!ac.hidden)return;var c=+String(f.castka.value).replace(/\s/g,'').replace(',','.');if(!c){er.textContent='Zadejte částku.';er.hidden=false;f.castka.focus();return}
    var r=vyb;akce('pridej',{castka:c,datum:f.datum.value,nazev:f.nazev.value,vs:f.vs.value,zprava:f.zp.value,pozn:f.pozn.value,rez:r?r.id:''}).then(function(){ok=true;zaznam('ručně zadaná platba '+kc(c)+(r?' k '+(r.cislo||'')+' '+r.jmeno:''));A.toast('Platba uložena'+(r?' a spárována s '+(r.cislo||'')+' '+r.jmeno:'')+'.');konec(true);rerender()},function(x){er.textContent=x.message;er.hidden=false})})}).then(function(){return ok})}

/* ---- Faktury ---- */
/* stav faktury: zálohová je zaplacená, když přišla záloha; faktura na celou částku, když přišlo všechno */
function fStav(f){var r=najdiR(f.rez),x=f.data||{},typ=x.typ==='zal'?'zal':'cela',cil=+x.celkem||0;if(!r)return {typ:typ,cil:cil,zb:0,zap:false,r:null,st:!!x.storno};
  var s=stav(r),zb=Math.max(0,Math.round((cil-s.zap)*100)/100);return {typ:typ,cil:cil,zb:zb,zap:zb<1,r:r,st:!!x.storno}}
var TYPF={zal:'Zálohová faktura',cela:'Faktura'};
var fChip=function(fs){return fs.st?chip('c-zrus','✕ Zrušena'):fs.zap?chip('c-zap','Zaplaceno'):chip('c-ceka','Čeká na platbu '+kc(fs.zb))};
var FF='vse',FQ='';
/* hledání ve fakturách: číslo (i opravuje/nahrazena), odběratel, e-mail, IČO, rezervace, VS, částka; zrušené a nahrazené se najdou taky */
var fHled=function(f,q){if(!q)return true;var x=f.data||{},o=x.odberatel||{},r=najdiR(f.rez),c=+x.celkem||0,
    t=bezD([f.cislo,x.opravuje,nahrF(f),o.jmeno,o.email,o.ico,o.dic,o.adresa,r&&r.jmeno,r&&r.email,r&&r.cislo,r&&VS(r),zrus(f)?'zrusena':'',nahrF(f)?'nahrazena':''].join(' ')),
    qd=q.replace(/\s|kc$|,-$/g,'').replace(',','.');
  return q.split(/\s+/).every(function(w){return t.indexOf(w)>=0})||(/^\d+(\.\d+)?$/.test(qd)&&(String(c)===qd||String(Math.round(c))===qd||String(c).indexOf(qd)===0))};
function faktury(body){var q=bezD(FQ).trim(),z=obdRoz('faktury'),FV=D.faktury.filter(function(f){return (FF==='vse'||fStav(f).typ===FF)&&fHled(f,q)}),FL=FV.filter(function(f){return vObd(f.vystaveno,z)}),mimo=FV.length-FL.length,
    cn=function(t){return D.faktury.filter(function(f){return vObd(f.vystaveno,z)&&(t==='vse'||fStav(f).typ===t)}).length};
  body.innerHTML=(D.faktury.length?'<div class="card kp-fil"><div class="kp-pf" role="group" aria-label="Druh faktury">'+[['vse','Všechny'],['zal','Zálohové'],['cela','Na celou částku']].map(function(t){return '<button type="button" data-ff="'+t[0]+'" aria-pressed="'+(FF===t[0])+'">'+t[1]+' <span>'+cn(t[0])+'</span></button>'}).join('')+'</div>'+
    '<label class="kp-q">'+SV(IK.hled,17)+'<input class="inp" type="search" placeholder="Hledat číslo faktury, odběratele, rezervaci, VS, částku, e-mail…" value="'+esc(FQ)+'" aria-label="Hledat fakturu"></label>'+obdHtml('faktury')+'</div>'+obdInfo('faktury',mimo,['další faktura','další faktury','dalších faktur']):'')+(FL.length?'<div class="card kp-tw"><table class="kp-t"><thead><tr><th>Číslo</th><th>Druh</th><th>Vystaveno</th><th>Odběratel</th><th>Rezervace</th><th class="r">Na částku</th><th>Stav</th><th>Odesláno</th><th></th></tr></thead><tbody>'+FL.map(function(f){var x=f.data||{},fs=fStav(f),r=fs.r,zr=zrus(f),nh=nahrF(f),nR=D.faktury.filter(function(y){return y.rez===f.rez}).length;
      return '<tr'+(zr?' class="kp-zr"':nh?' class="kp-nh"':'')+'><td><b>'+esc(f.cislo)+'</b>'+(x.opravuje?'<small>opravuje '+esc(x.opravuje)+'</small>':'')+(nh?'<small>nahrazena '+esc(nh)+'</small>':'')+'</td><td><span class="kp-na '+(fs.typ==='zal'?'zal':'dop')+'">'+(fs.typ==='zal'?'Zálohová':'Na celou částku')+'</span></td><td>'+KRR(f.vystaveno)+'</td><td>'+esc((x.odberatel||{}).jmeno||'')+'</td><td>'+(r?'<a href="#rezervace/'+encodeURIComponent(r.id)+'">'+esc(r.cislo||'')+'</a>':'<span class="mut">smazána</span>')+(nR>1?'<small title="K této rezervaci je víc dokladů">'+nR+' '+pl(nR,'doklad','doklady','dokladů')+' k rezervaci</small>':'')+'</td><td class="r kp-fc">'+kc(fs.cil)+'</td><td>'+(zr?chip('c-zrus','✕ Zrušena'):nh?chip('c-nah','Nahrazena '+esc(nh)):r?fChip(fs):'')+'</td><td class="kp-fod">'+(zr?'<span class="kp-zrt">'+esc(zrusTxt(f))+'</span>'+(odesl(f)?'<small>předtím '+esc(odeslTxt(f))+'</small>':''):odesl(f)?esc(odeslTxt(f).replace(/^odesláno /,''))+((f.data.odeslano||[]).length>1?' <small>('+f.data.odeslano.length+'×)</small>':''):'<span class="mut">—</span>')+'</td>'+
        '<td class="r kp-fak"><button type="button" class="btn sm" data-f="'+f.id+'">'+SV(IK.pdf,15)+'PDF</button>'+(r&&!f.demo&&!zr&&!nh?' <button type="button" class="btn sm gh" data-fs="'+f.id+'" title="Poslat hostovi e-mailem s PDF v příloze">'+SV(IK.mail,15)+(odesl(f)?'Odeslat znovu':'Odeslat')+'</button>':'')+(r&&!zr?' <button type="button" class="btn sm gh" data-fr="'+r.id+'" data-ft="'+fs.typ+'">Upravit</button>':'')+(!f.demo&&!zr&&!fs.zap?' <button type="button" class="btn sm gh kp-fzb" data-fz="'+f.id+'">Zrušit</button>':'')+'</td></tr>'}).join('')+'</tbody></table></div>':
    '<div class="card empty"><p>'+(mimo?'V tomto období '+(q?'hledání neodpovídá žádná faktura':'žádná faktura není')+'.</p></div>':q?'Hledání „'+esc(FQ.trim())+'“ neodpovídá žádná faktura'+(FF!=='vse'?' tohoto druhu':'')+'.</p></div>':(D.faktury.length?'Žádná faktura tohoto druhu.':'Zatím žádná faktura.')+' Fakturu vystavíte u rezervace (v Přehledu nebo v detailu rezervace tlačítkem <b>Faktura PDF</b>) – u rezervace se zálohou zálohová, bez zálohy na celou částku.</p></div>'));
  var inp=$('.kp-q input',body),t;if(inp)inp.addEventListener('input',function(){clearTimeout(t);t=setTimeout(function(){FQ=inp.value;var pos=inp.selectionStart;faktury(body);var i2=$('.kp-q input',body);i2.focus();try{i2.setSelectionRange(pos,pos)}catch(e){}},200)});
  obdBind(body,'faktury',function(){faktury(body)});
  body.onclick=function(e){var b=e.target.closest('[data-f],[data-fr],[data-ff],[data-fs],[data-fz]');if(!b)return;if(b.dataset.ff){FF=b.dataset.ff;faktury(body);return}
    if(b.dataset.fz){var f3=najdiF(b.dataset.fz);if(f3)zrusF(f3).then(function(ok){if(ok)faktury(body)});return}
    if(b.dataset.fs){var f1=najdiF(b.dataset.fs);if(f1)posliF(f1).then(function(ok){if(ok)faktury(body)});return}if(b.dataset.fr){var r=najdiR(b.dataset.fr);if(r)faktura(r,b.dataset.ft);return}var f=D.faktury.filter(function(x){return String(x.id)===b.dataset.f})[0];if(f)pdf(f).catch(function(x){A.toast(x.message,1)})}}
var fakturaRez=function(r,typ){return D.faktury.filter(function(f){return f.rez===r.id&&!(f.data&&f.data.storno)&&(!typ||((f.data||{}).typ==='zal'?'zal':'cela')===typ)})[0]||null};
var fakturyRez=function(r){return D.faktury.filter(function(f){return f.rez===r.id})};
/* faktura k rezervaci ještě nevystavená (se zálohou zálohová, jinak na celou částku): nabídnout vystavení a odeslání */
var chybiF=function(r){return !!(r&&D.nacteno&&!r.ukazka&&r.stav!=='zru'&&r.stav!=='blk'&&+r.cena>0&&!fakturaRez(r,stav(r).zal?'zal':'cela'))};
var chybiRadek=function(r){var z=stav(r).zal;return '<li class="kp-fli kp-fne"><div class="kp-fnt"><b>'+SV(IK.pdf,14)+' '+(z?'Zálohová faktura':'Faktura')+' zatím nevystavena</b><small>'+(z?'Vystaví se na zálohu ':'Vystaví se na ')+kc(z?stav(r).zal:r.cena)+'. Pošle se na e-mail z rezervace, který můžete před odesláním opravit.</small></div><p class="kp-fo"><span></span><button type="button" class="kp-fs" data-kfn="'+esc(r.id)+'">Vystavit a odeslat</button></p></li>'};
/* vystaví fakturu (server přidělí číslo) a rovnou otevře okno odeslání */
function vystavPosli(r){var s=stav(r),typ=s.zal?'zal':'cela',o={jmeno:r.jmeno,adresa:'',ico:'',dic:'',email:r.email||'',telefon:r.telefon||''};
  return KKS.post('platby&co=faktura',{rez:r.id,typ:typ,obnov:0,data:podklady(r,o,typ)}).then(function(x){var fa=x.faktura;
    D.faktury=[fa].concat(D.faktury.filter(function(y){return y.id!==fa.id}));
    if(!x.existovala)zaznam('vystavena faktura '+fa.cislo+' k '+(r.cislo||'')+' '+r.jmeno);
    return posliF(fa)}).catch(function(x){A.toast(x.message,1);return false})}
var zrus=function(f){return f.data&&f.data.storno};
/* číslo opravného dokladu, který fakturu nahradil ('' = nenahrazena) */
var nahrF=function(f){var n=D.faktury.filter(function(x){return x.data&&x.data.opravuje===f.cislo})[0];return n?n.cislo:''};
var zrusTxt=function(f){var z=zrus(f);return z?'zrušena '+cas(z.t)+(z.kdo?' · '+z.kdo:'')+(z.duvod?' · '+z.duvod:''):''};
/* zrušení nezaplacené faktury (i odeslané nebo nahrazené opravným dokladem); číslo zůstane v řadě jako zrušené; vlastní okno s volitelným důvodem */
function zrusF(f){var r=najdiR(f.rez),fs=fStav(f),nazM=(f.data&&f.data.opravuje)?'opravný doklad':fs.typ==='zal'?'zálohovou fakturu':'fakturu',nh=nahrF(f),o=odesl(f);
  return A.ptej('Zrušit '+nazM+' '+f.cislo+'?\n\nFaktura na '+kc(fs.cil)+' se označí jako zrušená, číslo zůstane v řadě.'+(o?' Hostovi už byla odeslána ('+cas(o.t)+') – na odkazu z e-mailu teď uvidí, že je zrušená.':' Host na odkazu z e-mailu uvidí, že je zrušená.')+' Připomínka splatnosti se nepošle. '+(nh?'Platný zůstane opravný doklad '+nh+'.':'K rezervaci pak půjde vystavit novou.')+' Důvod zrušení se zapíše do historie (nepovinné).',{pole:'',ok:'Zrušit fakturu',nebezp:1}).then(function(du){if(du==null||du===false)return false;
    return akce('storno_faktury',{id:f.id,duvod:du}).then(function(){var co='Zrušen'+(nazM==='opravný doklad'?' opravný doklad ':nazM==='zálohovou fakturu'?'a zálohová faktura ':'a faktura ')+f.cislo+(o?' (byla odeslána hostovi '+cas(o.t)+')':'')+(du?' – '+du:'');
      try{var rr=r&&najdiR(r.id);if(rr&&R().uprav)R().uprav(rr.id,{hist:(rr.hist||[]).concat([{t:Date.now(),kdo:ja().jmeno||'',co:co}]).slice(-30)})}catch(x2){}
      zaznam(co.charAt(0).toLowerCase()+co.slice(1)+(r?' k '+(r.cislo||'')+' '+(r.jmeno||''):''));A.toast('Faktura '+f.cislo+' zrušena.');rerender();return true}).catch(function(x){A.toast(x.message,1);return false})})}
var najdiF=function(id){return D.faktury.filter(function(x){return String(x.id)===String(id)})[0]||null};
/* odeslání faktury hostovi: záznamy v f.data.odeslano (automaticky s výzvou k záloze i ručně odsud) */
var odesl=function(f){var L=(f.data&&f.data.odeslano)||[];return L[L.length-1]||null};
var odeslTxt=function(f){var o=odesl(f);return o?'odesláno '+cas(o.t)+(o.komu?' · '+o.komu:''):'zatím neodesláno'};
function posliF(f){var r=najdiR(f.rez);if(!r){A.toast('Rezervace k faktuře už neexistuje.',1);return Promise.resolve(false)}
  var x=f.data||{},fs=fStav(f),L=(x.odeslano||[]).slice().reverse(),zal=fs.typ==='zal',
    naz=x.opravuje?'Opravný doklad':TYPF[fs.typ],nazM=x.opravuje?'opravný doklad':zal?'zálohová faktura':'faktura';
  return okno(function(d,konec){
    d.innerHTML='<form class="kp-dlg kp-frm" novalidate><header><small>Rezervace '+esc(r.cislo||'')+' · '+esc(r.jmeno||'')+'</small><h2>'+(L.length?'Odeslat znovu':'Odeslat e-mailem')+'</h2><button type="button" class="kp-x" data-n aria-label="Zavřít">'+SV(IK.x,18)+'</button></header>'+
      '<div class="kp-druh t-'+fs.typ+'"><span>'+esc(naz)+' '+esc(f.cislo)+'</span><b>na '+kc(fs.cil)+'</b><small>'+(fs.zap?'✓ zaplaceno':'čeká na platbu '+kc(fs.zb))+' · vystaveno '+KRR(f.vystaveno)+'</small></div>'+
      '<p class="mut">Host dostane e-mail s fakturou v PDF v příloze a s odkazem ke stažení. Zbývá-li něco zaplatit, jsou v něm i platební údaje.</p>'+
      '<label class="f">Komu<input class="inp" name="komu" type="email" value="'+esc(r.email||(x.odberatel||{}).email||'')+'" required maxlength="190" autocomplete="off"></label>'+
      '<details class="kp-nah"'+(window.matchMedia&&matchMedia('(max-width:700px)').matches?'':' open')+'><summary>'+SV(IK.pdf,14)+' Náhled přílohy (PDF)</summary><div class="kp-nahb"><p class="mut kp-nahz">Načítám náhled…</p></div></details>'+
      (L.length?'<div class="kp-odl"><b>Už odesláno</b><ul>'+L.slice(0,8).map(function(o){return '<li><span>'+cas(o.t)+'</span> '+esc(o.komu||'')+' <small>'+esc(o.jak==='ručně'?(o.kdo||'ručně'):'automaticky – '+(o.jak||'e-mail'))+'</small></li>'}).join('')+'</ul></div>':'')+
      '<p class="err-msg" role="alert" hidden></p><div class="kp-dlg-b"><span class="sp"></span><button type="button" class="btn gh" data-n>Zrušit</button><button type="submit" class="btn pri">'+SV(IK.mail,16)+'<span>Odeslat</span></button></div></form>';
    var fm=$('form',d),er=$('.err-msg',d),sb=$('[type=submit]',fm);
    /* náhled přílohy: stejný generátor jako pro e-mail (KKFA.pdf), PDF se vytvoří až při otevření; na mobilu je sbalený */
    var nh=$('.kp-nah',fm),nb=$('.kp-nahb',nh),nUrl='',nHot=false,nahled=function(){if(nHot||!nh.open)return;nHot=true;
      dokument(f).then(function(doc){nUrl=URL.createObjectURL(doc.output('blob'));nb.innerHTML='<iframe title="Náhled faktury" src="'+nUrl+'#toolbar=0&navpanes=0&view=FitH"></iframe><p class="mut kp-nahz"><a href="'+nUrl+'" target="_blank" rel="noopener">Otevřít v novém okně</a></p>'},function(x3){nHot=false;nb.innerHTML='<p class="err-msg">'+esc(x3.message||'Náhled se nepodařilo vytvořit.')+'</p>'})};
    nh.addEventListener('toggle',nahled);d.addEventListener('close',function(){if(nUrl)URL.revokeObjectURL(nUrl)});nahled();
    fm.addEventListener('submit',function(e){e.preventDefault();var komu=fm.komu.value.trim();
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(komu)){er.textContent='Zadejte platnou e-mailovou adresu.';er.hidden=false;fm.komu.focus();return}
      er.hidden=true;$$('button',fm).forEach(function(b){b.disabled=true});$('span',sb).textContent='Odesílám…';
      pdfB64(f).then(function(b64){return KKS.post('platby&co=posli',{id:f.id,komu:komu,pdf:b64})}).then(prijmi).then(function(){
        var co=(x.opravuje?'Odeslán ':'Odeslána ')+nazM+' '+f.cislo+' e-mailem ('+komu+')';
        try{var rr=najdiR(r.id);if(rr&&R().uprav)R().uprav(rr.id,{hist:(rr.hist||[]).concat([{t:Date.now(),kdo:ja().jmeno||'',co:co}]).slice(-30)})}catch(x2){}
        zaznam(co.charAt(0).toLowerCase()+co.slice(1)+' k '+(r.cislo||'')+' '+(r.jmeno||''));
        konec(true);A.toast(naz+' '+f.cislo+' odeslána na '+komu+'.');rerender()}).catch(function(x1){$$('button',fm).forEach(function(b){b.disabled=false});$('span',sb).textContent='Odeslat';er.textContent=x1.message;er.hidden=false})})})}
P.posliF=posliF;
var typVychozi=function(r){var s=stav(r);return s.zal&&s.zap<s.zal-0.5&&!fakturaRez(r,'zal')?'zal':'cela'};
/* údaje odběratele → server přidělí číslo → PDF v prohlížeči */
function faktura(r,typ){if(!D.nacteno)return P.nacti().then(function(){return faktura(r,typ)});
  var s=stav(r);typ=s.zal?'zal':'cela';/* druh faktury určuje rezervace: se zálohou → zálohová, bez zálohy → celá částka */
  var f0=fakturaRez(r,typ),o0=(f0&&f0.data&&f0.data.odberatel)||((fakturyRez(r)[0]||{}).data||{}).odberatel||{},hot=null,jiny=null;
  return okno(function(d,konec){
    d.innerHTML='<form class="kp-dlg kp-frm" novalidate><header><small>Rezervace '+esc(r.cislo||'')+' · '+kc(r.cena)+'</small><h2>'+(f0?(f0.data&&f0.data.opravuje?'Opravný doklad':TYPF[typ])+' '+esc(f0.cislo):'Vystavit fakturu')+'</h2><button type="button" class="kp-x" data-n aria-label="Zavřít">'+SV(IK.x,18)+'</button></header>'+
      '<div class="kp-druh t-'+typ+'"><span>'+(typ==='zal'?'Rezervace se zálohou':'Rezervace bez zálohy')+'</span><b>'+(typ==='zal'?'Zálohová faktura na '+kc(s.zal):'Faktura na celou částku '+kc(s.cena))+'</b><small>'+
        (typ==='zal'?'Čeká se jen na zálohu – zbytek '+kc(Math.max(0,s.cena-s.zal))+' se doplácí na místě. Po přijetí zálohy je faktura zaplacená.':'Po přijetí celé částky je faktura zaplacená.')+(f0?' · '+(fStav(f0).zap?'✓ zaplaceno':'čeká na platbu '+kc(fStav(f0).zb)):'')+'</small></div>'+
      (f0?'<p class="kp-info">'+SV(IK.info,15)+'Faktura je vystavená '+KRR(f0.vystaveno)+' a už se nemění. Stáhnete ji znovu beze změny. Když je potřeba opravit údaje, vystaví se opravný doklad s novým číslem a původní faktura zůstane.</p>':'<p class="mut">Odběratel je předvyplněný z rezervace. Firma? Doplňte název, adresu a IČO.</p>')+
      '<label class="f">Odběratel (jméno nebo firma)<input class="inp" name="jmeno" value="'+esc(o0.jmeno||r.jmeno)+'" required maxlength="160"></label>'+
      '<label class="f">Adresa<textarea class="inp" name="adresa" rows="2" maxlength="300" placeholder="Ulice a číslo, PSČ Město">'+esc(o0.adresa||'')+'</textarea></label>'+
      '<div class="kp-g2"><label class="f">IČO<input class="inp" name="ico" value="'+esc(o0.ico||'')+'" maxlength="12"></label><label class="f">DIČ<input class="inp" name="dic" value="'+esc(o0.dic||'')+'" maxlength="14"></label></div>'+
      '<div class="kp-g2"><label class="f">E-mail<input class="inp" name="email" value="'+esc(o0.email||r.email||'')+'" maxlength="190"></label><label class="f">Telefon<input class="inp" name="telefon" value="'+esc(o0.telefon||r.telefon||'')+'" maxlength="40"></label></div>'+
      '<p class="err-msg" role="alert" hidden></p><div class="kp-dlg-b"><span class="sp"></span>'+(f0?'<button type="button" class="btn gh" data-a="znovu">'+SV(IK.pdf,16)+'Stáhnout beze změny</button><button type="submit" class="btn pri">Vystavit opravný doklad</button>':'<button type="button" class="btn gh" data-n>Zrušit</button><button type="submit" class="btn pri">'+SV(IK.pdf,16)+'Vystavit a stáhnout PDF</button>')+'</div></form>';
    var f=$('form',d),er=$('.err-msg',d);
    var posli=function(obnov){var o={jmeno:f.jmeno.value.trim(),adresa:f.adresa.value.trim(),ico:f.ico.value.trim(),dic:f.dic.value.trim(),email:f.email.value.trim(),telefon:f.telefon.value.trim()};
      if(!o.jmeno){er.textContent='Vyplňte odběratele.';er.hidden=false;return}
      var data=podklady(r,o,typ);$$('button',f).forEach(function(b){b.disabled=true});
      KKS.post('platby&co=faktura',{rez:r.id,typ:typ,obnov:obnov?1:0,data:data}).then(function(x){var fa=x.faktura;
        D.faktury=[fa].concat(D.faktury.filter(function(y){return y.id!==fa.id}));
        if(!x.existovala)zaznam((obnov?'vystaven opravný doklad '+fa.cislo+' (opravuje '+f0.cislo+')':'vystavena faktura '+fa.cislo)+' k '+(r.cislo||'')+' '+r.jmeno);
        return pdf(fa).then(function(){hot=fa;konec(true);A.toast('Faktura '+fa.cislo+' stažena.');rerender()})}).catch(function(x){$$('button',f).forEach(function(b){b.disabled=false});er.textContent=x.message;er.hidden=false})};
    f.addEventListener('submit',function(e){e.preventDefault();posli(!!f0)});
    d.addEventListener('click',function(e){var t=e.target.closest('[data-typ]');if(t){if(t.dataset.typ!==typ){jiny=t.dataset.typ;konec(false)}return}
      var b=e.target.closest('[data-a=znovu]');if(!b)return;b.disabled=true;pdf(f0).then(function(){konec(true)},function(x){b.disabled=false;er.textContent=x.message;er.hidden=false})})}).then(function(){return jiny?faktura(r,jiny):hot})}
/* položky faktury z rezervace + co už je zaplacené */
function podklady(r,o,typ){var x=rozpad(r),s=stav(r),K=R(),n=r.od&&r.do&&K.noci?K.noci(r.od,r.do).length:0,P0=[];
  var mista=(r.mista||[]).map(function(k){return K.nazev?K.nazev(k):k}).concat(r.dalsi&&r.dalsi.stan?[r.dalsi.stan+'× vlastní stan']:[]).concat(r.dalsi&&r.dalsi.karavan?[r.dalsi.karavan+'× karavan']:[]);
  if(x.uby)P0.push({t:'Ubytování '+KRR(r.od)+' – '+KRR(r.do)+(n?' ('+n+' '+pl(n,'noc','noci','nocí')+')':''),pod:[mista.join(', '),window.KKC&&KKC.osobyTxt?KKC.osobyTxt(r.osoby||{}):''].filter(Boolean).join(' · '),c:x.uby});
  if(x.lode){var l=r.lode,ks=Object.keys(l.kusy||{}).filter(function(k){return +l.kusy[k]>0}).map(function(k){return l.kusy[k]+'× '+((window.KKC&&KKC.p(k)||{}).n||k)}).join(', ');P0.push({t:'Půjčovné lodí',pod:ks+(K.lodeObdobi?' · '+K.lodeObdobi(l):''),c:x.lode})}
  if(x.dop)P0.push({t:'Doprava',pod:r.doprava&&r.doprava.misto&&K.mistoN?K.mistoN(r.doprava.misto):'',c:x.dop});
  var U=s.L.map(function(p){return {t:'Přijatá platba '+KRR(p.datum)+(p.vs?' (VS '+p.vs+')':''),castka:p.castka}});
  if(s.ozn>s.banka)U.push({t:r.platba&&r.platba.stav==='vse'?'Uhrazeno':'Uhrazená záloha',castka:Math.round((s.ozn-s.banka)*100)/100});
  var Z=K.zaloha?K.zaloha():{};
  if(typ==='zal'){/* zálohová: jedna položka = záloha; uhrazeno nejvýš do výše zálohy */
    var dn=DNES(),sp=r.platba&&r.platba.splatnost&&r.platba.splatnost>=dn?r.platba.splatnost:'',uz=Math.min(s.zap,s.zal);
    return {typ:'zal',odberatel:o,polozky:[{t:'Záloha na pobyt '+KRR(r.od)+' – '+KRR(r.do),pod:'Rezervace '+(r.cislo||'')+' · celková cena '+kc(s.cena)+' · zbytek se doplácí na místě',c:s.zal}],
      uhrazeno:uz>0?[{t:s.L.length?'Přijatá platba '+s.L.map(function(p){return KRR(p.datum)}).join(', '):'Uhrazeno',castka:Math.round(uz*100)/100}]:[],celkem:s.zal,ucet:Z.ucet||'',splatnost:sp,duzp:''}}
  return {typ:'cela',odberatel:o,polozky:P0,uhrazeno:U,celkem:+r.cena||0,ucet:Z.ucet||'',duzp:r.do||DNES()}}

/* ---------------- PDF (jsPDF + písmo s češtinou, načte se až při prvním stažení) ---------------- */
var ROOT=(window.KKS&&KKS.root)||'../';
var nactiJs=function(src,test){return test()?Promise.resolve():new Promise(function(ok,no){var s=document.createElement('script');s.src=ROOT+src;s.onload=ok;s.onerror=function(){no(new Error('Nepodařilo se načíst '+src))};document.head.appendChild(s)})};
/* kreslení faktury je společné s odkazem pro hosta (js/faktura-pdf.js) */
function dokument(fa){return nactiJs('js/faktura-pdf.js?v=1',function(){return window.KKFA}).then(function(){
  var x=fa.data||{},rz=najdiR(fa.rez);if(rz)x=Object.assign({},x,{uhrazeno:podklady(rz,x.odberatel||{},x.typ).uhrazeno});/* platby vždy aktuální */
  return KKFA.pdf(Object.assign({},fa,{data:x}),ROOT)})}
function pdf(fa){return dokument(fa).then(function(doc){doc.save(KKFA.nazev(fa))})}
function pdfB64(fa){return dokument(fa).then(function(doc){return String(doc.output('datauristring')).split(',')[1]})}
P.pdf=pdf;

/* ---- Nastavení → Platby (hlavní Nastavení administrace): banka, párování, fakturace ---- */
P.nastaveni=function(el,api){if(api&&api.ptej)A=api;el.classList.add('kp-body');
  if(!server()){el.innerHTML='<div class="card"><p class="mut" style="margin:0">Platby fungují jen na serveru (otevřete administraci na adrese webu).</p></div>';return}
  el.innerHTML='<div class="card"><p class="mut" style="margin:0">Načítám…</p></div>';
  return P.nacti().then(function(){nastaveni(el)},function(e){el.innerHTML='<div class="card"><p class="zle" style="margin:0">'+esc(e.message)+'</p></div>'})};
function nastaveni(body){var n=D.nast||{},d0=n.dodavatel||{},f0=n.faktura||{},sp=(ja().role==='admin');
  var KR_=['KB_CLIENT_ID','KB_CLIENT_SECRET','KB_API_KEY','KB_REFRESH_TOKEN','KB_IBAN'];
  body.innerHTML='<section class="card kp-bank"><header><span class="kp-bi">'+SV(IK.banka,22)+'</span><div><h2>Komerční banka</h2><p>'+(D.banka?'Pohyby se stahují z účtu automaticky každou hodinu a párují se podle VS.':D.kb?'Přístupové údaje k API jsou nastavené – stačí přepnout zdroj plateb.':'Platby se zadávají ručně (tlačítko Zadat platbu ručně) nebo označením v rezervaci.')+'</p></div>'+chip(D.banka?'c-zap':'c-mist',D.banka?'Napojeno':'Ručně')+'</header>'+
    (D.banka?'':'<ol class="kp-kroky"><li class="'+(D.kb?'ok':'dal')+'"><b>Přístup ke KB API</b><small>Registrace aplikace na portálu KB API a souhlas majitele účtu v internetovém bankovnictví. Údaje se uloží do souboru <code>private/.env</code> na serveru (ne do databáze): '+KR_.map(function(k){return '<code>'+k+'</code>'}).join(', ')+'.</small></li>'+
      '<li class="dal"><b>Přepnout zdroj na Komerční banku</b><small>Pak „Načíst z banky“ stáhne pohyby z účtu, spárují se podle VS a spárované platby se propíší do rezervací. Stahování pak běží samo každou hodinu.</small></li></ol>')+
    '<div class="kp-row"><label class="f">Zdroj plateb<select class="inp" data-n="rezim"'+(sp?'':' disabled')+'><option value="rucne">Ručně zadané platby</option><option value="kb"'+(n.rezim==='kb'?' selected':'')+(D.kb?'':' disabled')+'>Komerční banka (KB API)'+(D.kb?'':' – chybí údaje')+'</option></select></label></div></section>'+
   '<section class="card"><h2>Párování</h2>'+
    '<label class="sw"><input type="checkbox" data-n="autoVs"'+(n.autoVs!==false?' checked':'')+(sp?'':' disabled')+'><span aria-hidden="true"></span>Automaticky spárovat podle variabilního symbolu<small>VS = číslice z čísla rezervace (stejný jako v e-mailu s výzvou k platbě a v QR kódu).</small></label>'+
    '<label class="sw"><input type="checkbox" data-n="navrhy"'+(n.navrhy!==false?' checked':'')+(sp?'':' disabled')+'><span aria-hidden="true"></span>Navrhovat rezervaci podle částky a jména<small>Když host zapomene VS nebo se v něm splete. Návrh jen potvrdíte jedním kliknutím.</small></label>'+
    '<p class="mut" style="margin:10px 0 0">Spárovaná platba se sama propíše do rezervace (záloha zaplacena / zaplaceno celé) a host dostane e-mail „Záloha přijata“, stejně jako po tlačítku v rezervaci.</p></section>'+
   '<section class="card"><h2>Fakturace</h2><form class="kp-frm" novalidate>'+
    '<div class="kp-g2"><label class="f">Dodavatel<input class="inp" name="nazev" value="'+esc(d0.nazev)+'"></label><label class="f">E-mail na faktuře<input class="inp" name="email" value="'+esc(d0.email)+'"></label></div>'+
    '<div class="kp-g2"><label class="f">Adresa<textarea class="inp" name="adresa" rows="2">'+esc(d0.adresa)+'</textarea></label><label class="f">Zápis v rejstříku<textarea class="inp" name="rejstrik" rows="2">'+esc(d0.rejstrik)+'</textarea></label></div>'+
    '<div class="kp-g4"><label class="f">IČO<input class="inp" name="ico" value="'+esc(d0.ico)+'"></label><label class="f">DIČ<input class="inp" name="dic" value="'+esc(d0.dic)+'"></label><label class="f">Telefon<input class="inp" name="telefon" value="'+esc(d0.telefon)+'"></label>'+
      '<label class="f">Plátce DPH<select class="inp" name="platceDph"><option value="">Ne</option><option value="1"'+(d0.platceDph?' selected':'')+'>Ano</option></select></label></div>'+
    '<div class="kp-g4"><label class="f">Číselná řada (předčíslí)<input class="inp" name="rada" value="'+esc(f0.rada)+'" maxlength="6"><small class="mut">'+esc((f0.rada||'')+new Date().getFullYear())+'0001, 0002 …</small></label><label class="f">Splatnost (dní)<input class="inp" name="splatnostDni" type="number" min="0" max="60" value="'+esc(f0.splatnostDni)+'"></label>'+
      '<label class="f s2">Poznámka na faktuře<input class="inp" name="poznamka" value="'+esc(f0.poznamka)+'"></label></div>'+
    '<p class="mut">Číslo účtu na faktuře se bere z Nastavení → Půjčovna a zálohy → Zálohy ('+esc((R().zaloha&&R().zaloha().ucet)||'nevyplněno')+').</p>'+
    (sp?'<div class="kp-dlg-b"><span class="sp"></span><button type="submit" class="btn pri">Uložit fakturaci</button></div>':'<p class="mut">Nastavení smí měnit jen správce.</p>')+'</form></section>';
  var ulozN=function(x,txt){return KKS.post('platby&co=nast',{nast:x}).then(function(d){prijmi(d);zaznam('nastavení: '+txt);A.toast('Uloženo.');nastaveni(body)},function(e){A.toast(e.message,1);nastaveni(body)})};
  body.onchange=function(e){var t=e.target;if(!t.dataset.n)return;var x={};x[t.dataset.n]=t.type==='checkbox'?t.checked:t.value;
    ulozN(x,{rezim:'zdroj plateb '+(t.value==='kb'?'Komerční banka':'ručně zadané platby'),autoVs:'párování podle VS '+(t.checked?'zapnuto':'vypnuto'),navrhy:'návrhy '+(t.checked?'zapnuty':'vypnuty')}[t.dataset.n])};
  var fm=$('form',body);fm.addEventListener('submit',function(e){e.preventDefault();var g=function(k){return fm[k].value};
    ulozN({dodavatel:{nazev:g('nazev'),email:g('email'),adresa:g('adresa'),rejstrik:g('rejstrik'),ico:g('ico'),dic:g('dic'),telefon:g('telefon'),platceDph:!!g('platceDph')},faktura:{rada:g('rada'),splatnostDni:+g('splatnostDni')||0,poznamka:g('poznamka')}},'údaje na faktuře')});
}

/* ---------------- blok v detailu rezervace ---------------- */
P.detailBox=function(r){
  if(!server()||r.stav==='blk'||!(window.KK&&KK.auth.muze('platby')))return '';
  if(!D.nacteno){P.nacti().then(rerender,function(){});return '<section class="rdx-b kp-box" data-kkp-box="'+esc(r.id)+'"><header><span class="rdx-i">'+SV(IK.banka,16)+'</span><h3>Přijaté platby</h3></header><p class="mut">Načítám…</p></section>'}
  var s=stav(r),nv=D.platby.filter(function(p){return p.stav==='nova'&&p.castka>0&&skore(p,r,s).b>=60})[0],FL=fakturyRez(r);
  /* kompaktně: jeden řádek na platbu, jeden na fakturu; podrobnosti po kliknutí na řádek, vedlejší akce jako odkazy dole */
  var rP=s.L.map(function(p){var x=naCo(p),ru=p.parovani!=='auto';
      return '<li><button type="button" data-pl="'+p.id+'" title="'+(ru?'Spárováno ručně':'Spárováno automaticky podle VS')+' – podrobnosti platby"><i class="kp-ri ok">'+SV(IK.ok,14)+'</i><span><b>'+(x?x[1]+' ':'')+kc(p.castka)+'</b> přijato '+KR(p.datum)+(p.vs?' · VS '+esc(p.vs):hotove(p)?' · hotově':'')+(ru&&!hotove(p)?' · ručně':'')+'</span></button>'+vsPozn(p)+'</li>'}).join(''),
    rZ=D.platby.filter(function(p){return p.rez===r.id&&p.stav==='zrus'}).map(function(p){return '<li class="kp-zr"><button type="button" data-pl="'+p.id+'" title="'+esc(zrusPTxt(p))+' – podrobnosti platby"><i class="kp-ri">'+SV(IK.x,14)+'</i><span><b>'+kc(p.castka)+'</b> '+KR(p.datum)+(p.vs?' · VS '+esc(p.vs):'')+'</span><em class="zr">✕ zrušena</em></button></li>'}).join(''),
    rF=(chybiF(r)?'<li class="kp-fne"><p class="kp-fo">'+SV(IK.pdf,12)+'<span>'+(s.zal?'Zálohová faktura':'Faktura')+' zatím nevystavena</span><button type="button" data-kfn="'+esc(r.id)+'">Vystavit a odeslat</button></p></li>':'')+FL.map(function(f){var fs=fStav(f),op=f.data&&f.data.opravuje,nh=nahrF(f),zr=zrus(f);
      if(nh)return '<li class="nah1 kp-fr'+(zr?' kp-zr':'')+'"><button type="button" data-kf="'+f.id+'" title="Stáhnout PDF"><i class="kp-ri">'+SV(IK.pdf,14)+'</i><span>'+(op?'Opravný doklad':fs.typ==='zal'?'Zálohová faktura':'Faktura')+' '+esc(f.cislo)+' · nahrazena '+esc(nh)+'</span>'+(zr?'<em class="zr" title="'+esc(zrusTxt(f))+'">✕ zrušena</em>':'')+'</button>'+(zr||f.demo||fs.zap?'':'<span class="kp-ia"><button type="button" class="kp-ib kp-ibx" data-kfz="'+f.id+'" title="Zrušit fakturu" aria-label="Zrušit fakturu">'+SV(IK.x,14)+'</button></span>')+'</li>';
      var od=odesl(f),mt=zr?zrusTxt(f):odeslTxt(f);
      return '<li class="kp-fr'+(zr?' kp-zr':'')+'"><button type="button" data-kf="'+f.id+'" title="Stáhnout PDF"><i class="kp-ri'+(fs.zap?' ok':'')+'">'+SV(IK.pdf,14)+'</i><span><b>'+(op?'Opravný doklad':fs.typ==='zal'?'Zálohová faktura':'Faktura')+' '+esc(f.cislo)+'</b>'+(op?' · opravuje '+esc(op):'')+'</span>'+(zr?'<em class="zr" title="'+esc(mt)+'">✕ zrušena</em>':'<em class="'+(fs.zap?'ok':'ceka')+'">'+(fs.zap?'zaplacena':'čeká '+kc(fs.zb))+'</em>')+'</button>'+
        (zr||f.demo?'':'<span class="kp-ia"><button type="button" class="kp-ib'+(od?' ok':'')+'" data-kfs="'+f.id+'" title="'+esc(mt)+' – kliknutím '+(od?'odeslat znovu':'odeslat e-mailem')+'" aria-label="'+esc(mt)+'. '+(od?'Odeslat znovu':'Odeslat e-mailem')+'">'+SV(IK.mail,14)+'</button>'+(fs.zap?'':'<button type="button" class="kp-ib kp-ibx" data-kfz="'+f.id+'" title="Zrušit fakturu" aria-label="Zrušit fakturu">'+SV(IK.x,14)+'</button>')+'</span>')+'</li>'}).join('');
  return '<section class="rdx-b kp-box" data-kkp-box="'+esc(r.id)+'"><header><span class="rdx-i">'+SV(IK.banka,16)+'</span><h3>Přijaté platby</h3>'+stavChip(s)+'</header>'+
    (s.L.length?'':s.ozn>0?'<p class="kp-war">'+SV(IK.info,14)+'Označeno ručně ('+kc(s.ozn)+'), platba se ještě nenačetla'+(VS(r)?' s VS '+esc(VS(r)):'')+'.</p>':'<p class="mut kp-0">Nic nepřišlo'+(VS(r)?' (VS '+esc(VS(r))+')':'')+'.</p>')+
    (rP||rZ||rF?'<ul class="kp-ln">'+rP+rZ+rF+'</ul>':'')+
    (nv?'<button type="button" class="kp-nvb" data-kkp="ok" data-p="'+nv.id+'">'+SV(IK.hvezda,14)+'<span>Na účtu je platba <b>'+kc(nv.castka)+'</b> od '+esc(nv.nazev||'—')+' z '+KR(nv.datum)+', nejspíš k této rezervaci.</span><i>Spárovat</i></button>':'')+
    '<p class="kp-lk"><button type="button" data-kkp="par">'+SV(IK.link,13)+(s.L.length?'Spárovat další platbu':'Spárovat platbu')+'</button><button type="button" data-kkp="fak">'+SV(IK.pdf,13)+(FL.length?'Opravit fakturu':'Vystavit fakturu')+'</button></p></section>'};
document.addEventListener('click',function(e){var b=e.target.closest('[data-kkp],[data-kkp-box] [data-pl],[data-kkp-box] [data-kf],[data-kkp-box] [data-kfs],[data-kkp-box] [data-kfn],[data-kkp-box] [data-kfz]');if(!b)return;var box=b.closest('[data-kkp-box]');if(!box)return;var r=najdiR(box.dataset.kkpBox);if(!r)return;
  if(b.dataset.kf){stahniF(b.dataset.kf);return}
  if(b.dataset.kfz){var fz=najdiF(b.dataset.kfz);if(fz)zrusF(fz);return}
  if(b.dataset.kfn){vystavPosli(r).then(function(){rerender()});return}
  if(b.dataset.kfs){var f=najdiF(b.dataset.kfs);if(f)posliF(f).then(function(){rerender()});return}
  if(b.dataset.pl){var p0=D.platby.filter(function(x){return x.id===b.dataset.pl})[0];if(p0)detailPlatby(p0);return}
  var k=b.dataset.kkp;
  if(k==='par')vyberPlatbu(r);
  else if(k==='fak')faktura(r);
  else if(k==='ok'){var p=D.platby.filter(function(x){return x.id===b.dataset.p})[0];if(p)paruj(p,r)}});

/* po přihlášení načíst platby hned (karty a detail rezervací ukážou spárovaný stav) */
(function(){var t=0,zkus=function(){if(D.nacteno||t++>40)return;if(server()&&window.KKS.prihlasen&&window.KK&&KK.auth.muze&&KK.auth.meSync()&&KK.auth.muze('platby'))P.nacti().then(function(){var m=$('#main');if(m&&!/^#platby/.test(location.hash)&&!document.querySelector('dialog[open]')&&!$('[data-kkp-box]')&&window.onhashchange)onhashchange();else rerender()},function(){});else setTimeout(zkus,1500)};setTimeout(zkus,800)})();

/* ---------------- vlastní modální okno (žádné confirm/alert) ---------------- */
function okno(stavba){return new Promise(function(res){
  var d=document.createElement('dialog'),hot=false;d.className='dlg kp-d';d.setAttribute('aria-label','Platby');document.body.appendChild(d);
  var konec=function(v){if(hot)return;hot=true;try{d.close()}catch(e){}d.remove();res(v)};
  stavba(d,konec);
  d.addEventListener('click',function(e){if(e.target===d||e.target.closest('[data-n]'))konec(false)});
  d.addEventListener('cancel',function(e){e.preventDefault();konec(false)});
  d.showModal();var h=$('h2',d);if(h){h.tabIndex=-1;h.focus({preventScroll:true})}})}
})();

/* =====================================================================
   Kemp Krumlov – DOCHÁZKA OBSLUHY (administrace + aplikace obsluhy)
   Data: api/dochazka.php (akce doch_*), přes KKS.get / KKS.post z js/server.js.
   - KKD.admin(main, api)     Provoz → Docházka: Dnes · Výkazy · Směny (rozpis) · Lidé · Ke schválení
   - KKD.nastaveni(el, api)   Nastavení → Docházka (jen správce): pravidla, zařízení, profese, šablony, hlídání, lidé
   - KKD.uzivatel(u, api)      docházka u uživatele: fotka, úvazek, sazba, PIN, eviduje
   - KKD.app(el)               aplikace obsluhy: moje hodiny, plán směn, píchání z profilu (když ho správce povolí)
   Eviduje se jen příchod a odchod (bez pauz).
   Píchačka na recepci je samostatná stránka ../dochazka/.
   Žádná systémová okna (alert/confirm) – jen vlastní dialogy (api.ptej).
   ===================================================================== */
(function(){
'use strict';
var $=function(s,r){return (r||document).querySelector(s)},$$=function(s,r){return [].slice.call((r||document).querySelectorAll(s))};
var esc=function(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var MES=['leden','únor','březen','duben','květen','červen','červenec','srpen','září','říjen','listopad','prosinec'];
var DNK=['ne','po','út','st','čt','pá','so'];
var pad=function(n){return ('0'+n).slice(-2)};
var get=function(a,q){return KKS.get(a,q)},post=function(a,b){return KKS.post(a,b)};
/* 482 → „8 h 02“ ; hodiny desetinně „8,0“ */
var hm=function(m){m=Math.max(0,Math.round(m||0));return Math.floor(m/60)+' h '+pad(m%60)};
var hd=function(m){return (Math.round((m||0)/6)/10).toLocaleString('cs-CZ',{minimumFractionDigits:1,maximumFractionDigits:1})};
var kc=function(n){return Math.round(n||0).toLocaleString('cs-CZ')+' Kč'};
var cas=function(dt){return dt?String(+dt.slice(11,13))+':'+dt.slice(14,16):''};
var casIn=function(dt){return dt?dt.slice(11,16):''};   /* pro <input type="time">: vždy HH:MM (7:05 by prohlížeč nevzal a pole zůstalo prázdné) */
var den=function(dt){var d=new Date(+dt.slice(0,4),+dt.slice(5,7)-1,+dt.slice(8,10));return DNK[d.getDay()]+' '+d.getDate()+'. '+(d.getMonth()+1)+'.'};
var dnesS=function(){var d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
var mesicS=function(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)};
var ini=function(j){return String(j||'').split(/\s+/).map(function(x){return x.charAt(0)}).join('').slice(0,2).toUpperCase()};
var BARVY=['#2f6b4f','#1d5a85','#a3501a','#6b4f8a','#4d6b2f','#85421d'];
var barva=function(id){var h=0;String(id).split('').forEach(function(c){h=(h*31+c.charCodeAt(0))>>>0});return BARVY[h%BARVY.length]};
var avatar=function(u,cls){return u.foto?'<img class="'+(cls||'dh-av')+'" src="../'+esc(u.foto)+'" alt="">':'<span class="'+(cls||'dh-av')+'" style="background:'+barva(u.id||u.uid)+'" aria-hidden="true">'+esc(ini(u.jmeno))+'</span>'};
var STAV={ok:['ok','v pořádku'],ke_kontrole:['warn','ke kontrole'],schvaleno:['ok','schváleno']};
var nahraj=function(el){el.innerHTML='<div class="dh-skel" role="status" aria-busy="true"><i></i><i></i><i></i><span class="dh-sr">Načítám…</span></div>'};
var chyba=function(el,x){el.innerHTML='<div class="card"><p class="err-msg" style="margin:0">'+esc(x&&x.message||'Nepodařilo se načíst.')+'</p></div>'};
var ja=function(){return (window.KK&&KK.auth.meSync())||{}};

/* ---------------- PROVOZ → DOCHÁZKA ---------------- */
/* „kříž“ v Měsíci a Směnách: najetí myší (na dotyku klepnutí) zvýrazní celý řádek i sloupec a jejich záhlaví */
function kriz(m){if(m._kriz)return;m._kriz=1;
  var T=null,zrus=function(){if(!T)return;Array.prototype.forEach.call(T.querySelectorAll('.kx-r,.kx-c'),function(x){x.classList.remove('kx-r','kx-c')});T=null};
  m.addEventListener('pointerover',function(e){var c=e.target.closest&&e.target.closest('table.dh-t td,table.dh-t tbody th');
    if(!c){if(T&&!T.contains(e.target))zrus();return}
    var t=c.closest('table'),r=c.parentNode,i=c.cellIndex,h=t.rows[0].cells[i];if(r.classList.contains('dh-grp')){zrus();return}
    if(t===T&&r.classList.contains('kx-r')&&(i===0||(h&&h.classList.contains('kx-c'))))return;
    zrus();T=t;r.classList.add('kx-r');
    if(i>0)for(var j=0;j<t.rows.length;j++){var x=t.rows[j].cells[i];if(x)x.classList.add('kx-c')}});
  m.addEventListener('pointerleave',zrus)}
var A=null,M=null,stav={tab:'dnes',mesic:mesicS(new Date()),uid:''};
/* Nastavení docházky je v hlavním Nastavení administrace (záložka Docházka); kotva = kam po otevření posunout (např. #dhsab) */
var NKOTVA='';
function jdiNast(kotva){NKOTVA=kotva||'';location.hash='#rez_nastaveni/doch'}
function tabGo(t){if(t==='nastaveni')return jdiNast();var tb=$('[data-tab="'+t+'"]',M);if(tb)tb.click()}
function admin(m,api){A=api;M=m;kriz(m);
  var t=(location.hash.split('/')[1]||'');if(t==='nastaveni'&&ja().role==='admin'){jdiNast();return}if(/^(dnes|mesic|smeny|lide|kontrola)$/.test(t))stav.tab=t;
  m.innerHTML='<div class="ph"><div><h1>Docházka</h1><p>Píchačka na recepci: <a href="../dochazka/" target="_blank" rel="noopener"><b>'+esc(location.host+location.pathname.replace(/admin\/.*$/,'dochazka/'))+'</b></a></p></div>'+
    '<label class="dh-fq dh-hq"'+(/^(dnes|mesic|smeny|lide)$/.test(stav.tab)?'':' hidden')+'><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 20l-4-4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><input class="inp" type="search" data-hq value="'+esc(F.q)+'" placeholder="Hledat člověka" aria-label="Hledat člověka podle jména" autocomplete="off"></label>'+'<div class="seg dh-tabs" role="group" aria-label="Docházka">'+[['dnes','Dnes'],['mesic','Výkazy'],['smeny','Směny'],['lide','Lidé'],['kontrola','Ke schválení']].map(function(x){return '<button type="button" data-tab="'+x[0]+'" aria-pressed="'+(x[0]===stav.tab)+'">'+x[1]+(x[0]==='kontrola'?' <span class="dh-cnt" id="dhkk" hidden></span>':'')+'</button>'}).join('')+'</div></div><div id="dhb"></div>';
  uzPripomen(m);
  m.addEventListener('click',function(e){if(e.defaultPrevented)return;var g=e.target.closest&&e.target.closest('.dh-dppc [data-tab-go]');if(!g)return;e.preventDefault();tabGo(g.dataset.tabGo);scrollTo(0,0)});
  $('.dh-tabs',m).addEventListener('click',function(e){var b=e.target.closest('[data-tab]');if(!b)return;stav.tab=b.dataset.tab;history.replaceState(null,'','#dochazka/'+stav.tab);$$('[data-tab]',m).forEach(function(x){x.setAttribute('aria-pressed',x===b)});var hq2=$('.dh-hq',m);if(hq2)hq2.hidden=!/^(dnes|mesic|smeny|lide)$/.test(stav.tab);kresli()});
  filtrNapoj($('#dhb',m),function(b){if(FK)FK(b)});
  var hq=$('[data-hq]',m),hqT=null;
  hq.addEventListener('input',function(){F.q=hq.value;clearTimeout(hqT);hqT=setTimeout(function(){if(FK)FK($('#dhb',m))},180)});
  hq.addEventListener('keydown',function(e){if(e.key==='Escape'&&hq.value){hq.value='';F.q='';if(FK)FK($('#dhb',m))}});
  return kresli()}
/* připomínka správci: minulý měsíc už skončil a není uzavřený pro výplaty (jen když v něm někdo pracoval) */
function uzPripomen(m){m=m||M;if(!m||ja().role!=='admin')return;
  var d0=new Date(),pm=mesicS(new Date(d0.getFullYear(),d0.getMonth()-1,1));
  get('doch_uzaverka','&mesic='+pm).then(function(d){var el=$('#dhuzp',m),tb=$('.dh-tabs',m);if(!tb)return;
    var zav=d.uzaverka&&d.uzaverka.stav==='uzavreno';
    if(zav||!d.konec||!(d.souhrn||[]).length){if(el)el.remove();return}
    var P=(d.prekazky||[]).length,nz=MES[+pm.slice(5,7)-1]+' '+pm.slice(0,4);
    if(!el){el=document.createElement('div');el.id='dhuzp';tb.parentNode.insertBefore(el,tb)}
    el.className='dh-uzpr'+(P?' w':'');
    el.innerHTML='<span><b>'+esc(nz.replace(/^./,function(c){return c.toUpperCase()}))+(P?' čeká na uzavření':' je připravený k uzavření')+'</b><small>'+(P?'Ještě '+P+' '+skl(P,'věc','věci','věcí')+' k vyřízení, pak jde měsíc uzavřít pro výplaty.':'Vše je schválené. Uzavřením se hodiny zamknou pro výplaty.')+'</small></span><button type="button" class="btn'+(P?' gh':' pri')+'">'+(P?'Co zbývá':'Uzavřít měsíc…')+'</button>';
    $('button',el).onclick=function(){uzaverka(pm)}}).catch(function(){})}
function pocetKontrol(n){var c=$('#dhkk');if(c){c.hidden=!n;c.textContent=n||''}odznakNastav(n)}
/* odznak u položky Docházka v menu administrace: kolik věcí čeká na schválení (záznamy + žádosti obsluhy) */
var ODZ=null;
function odznakNastav(n){if(!ODZ||!document.body.contains(ODZ))ODZ=$('a.nv[href="#dochazka"]');if(!ODZ)return;var b=$('.dh-nvc',ODZ);
  if(!b){b=document.createElement('span');b.className='dh-nvc';ODZ.appendChild(b)}b.hidden=!n;b.textContent=n||'';b.title=n?n+' čeká na schválení':''}
function odznak(el){ODZ=el||null;if(!ODZ)return;get('doch_pocet').then(function(d){odznakNastav(d.pocet)}).catch(function(){})}
function kresli(){var b=$('#dhb',M);if(!b)return;
  /* stejná záložka (uložení, úprava, posun týdne): obsah se nemaže, po překreslení zůstane stránka i tabulka na stejném místě */
  var stejna=b.dataset.tab===stav.tab&&b.children.length,y=window.scrollY,tw=$('.tw-wrap',b),sl=tw?tw.scrollLeft:0,stp=tw?tw.scrollTop:0;
  b.dataset.tab=stav.tab;FK=null;   /* data-tab: Měsíc a Směny jdou přes celou šířku okna (dochazka.css) */
  if(stejna)b.style.minHeight=b.offsetHeight+'px';else nahraj(b);
  var r=({dnes:dnes,mesic:mesic,smeny:smeny,lide:lide,kontrola:kontrola,nastaveni:nastaveni}[stav.tab]||dnes)(b);
  if(stejna)Promise.resolve(r).then(function(){var t2=$('.tw-wrap',b);if(t2){t2.scrollLeft=sl;t2.scrollTop=stp}b.style.minHeight='';window.scrollTo(window.scrollX,y)});
  return r}

/* ---- stav směny podle docházky (barvy v Dnes i ve Směnách) ----
   ok = zelená (přišel včas / v práci / odpracováno) · pozde = oranžová (pozdní příchod, chybí odchod, ke kontrole)
   ne = červená (nedorazil) · plan = šedá (naplánovaná, ještě nezačala) */
var TOL=5;   /* tolerance pozdního příchodu v minutách (Nastavení docházky) */
var mn=function(t){var a=String(t||'0:0').split(':');return +a[0]*60+(+a[1]||0)};
var dobaTxt=function(m){m=Math.max(0,Math.round(m));return m>=60?Math.floor(m/60)+' h'+(m%60?' '+pad(m%60):''):m+' min'};
var stLeg='<span class="dh-stleg" aria-label="Barvy směn"><span><i class="st-ok"></i>v pořádku</span><span><i class="st-pozde"></i>pozdě / bez odchodu</span><span><i class="st-ne"></i>nedorazil(a)</span><span><i class="st-plan"></i>plán</span></span>';
/* p {od,do} jako 'G:i'; Z = záznamy toho dne [{od,do,kon,id}] v minutách od půlnoci dne směny; ted = minuty od půlnoci dne směny */
function stavSm(p,Z,ted){var a=mn(p.od),b=mn(p.do);if(b<=a)b+=1440;
  var z=null;(Z||[]).forEach(function(r){if(!z&&r.od>=a-180&&r.od<b)z=r});
  if(!z){if(ted<a+TOL)return {k:'plan',t:ted<a?(ted>-1440?'za '+dobaTxt(a-ted):'naplánováno'):'má začít teď'};
    return {k:'ne',t:ted>=b?'nedorazil(a)':'nedorazil(a), '+dobaTxt(ted-a)+' po začátku'}}
  if(z.kon)return {k:'pozde',z:z,t:z.do==null?'chybí odchod':'ke kontrole'};
  if(z.do==null&&ted>b+30)return {k:'pozde',z:z,t:'chybí odchod'};
  if(z.od-a>TOL)return {k:'pozde',z:z,t:'pozdě o '+dobaTxt(z.od-a)};
  return {k:'ok',z:z,t:z.do==null?'v práci':'odpracováno'}}
/* záznam docházky → minuty od půlnoci dne s */
var zMin=function(z,s){var d0=new Date(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10)),f=function(dt){var x=new Date(+dt.slice(0,4),+dt.slice(5,7)-1,+dt.slice(8,10),+dt.slice(11,13),+dt.slice(14,16));return Math.round((x-d0)/6e4)};
  return {id:z.id,od:f(z.prichod),do:z.odchod?f(z.odchod):null,kon:z.stav==='ke_kontrole'||!!z.rucne}};
var tedDen=function(s){var d0=new Date(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10));return Math.round((Date.now()-d0)/6e4)};

/* ---- filtry nahoře (profese, úvazek, jen problémy, hledání jména) – platí pro Dnes, Směny i Měsíc, pamatují se do zavření stránky ---- */
var F={prf:'',uv:'',jp:false,q:''},FK=null;   /* FK = překreslení aktuálního pohledu z uložených dat */
var norm=function(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'')};
var fJmeno=function(u){return (!F.uv||(u.uvazek||'')===F.uv)&&(!F.q||norm(u.jmeno).indexOf(norm(F.q))>=0)};
var fAktivni=function(){return !!(F.prf||F.uv||F.jp||F.q)};
/* o: {prf:[profese], lide:[...], bezPrf, bezJp} */
var FOPEN=false;
function filtrHtml(o){var U={};(o.lide||[]).forEach(function(u){if(u.uvazek)U[u.uvazek]=1});var uv=Object.keys(U).sort();
  return '<button type="button" class="btn sm gh dh-ftg" data-ftg aria-expanded="'+FOPEN+'">Filtry'+(fAktivni()?' <b class="dh-knb">•</b>':'')+'</button><div class="dh-flt'+(FOPEN?' open':'')+'" role="search" aria-label="Filtry">'+
    
    (o.bezPrf?'':'<select class="inp" data-f="prf" aria-label="Profese"><option value="">Všechny profese</option>'+(o.prf||[]).map(function(x){return '<option value="'+esc(x.id)+'"'+(x.id===F.prf?' selected':'')+'>'+esc(x.nazev)+'</option>'}).join('')+'<option value="-"'+(F.prf==='-'?' selected':'')+'>Bez profese</option></select>')+
    '<select class="inp" data-f="uv" aria-label="Úvazek"><option value="">Všechny úvazky</option>'+uv.map(function(x){return '<option'+(x===F.uv?' selected':'')+'>'+esc(x)+'</option>'}).join('')+'</select>'+
    (o.bezJp?'':'<label class="dh-fjp"><input type="checkbox" data-f="jp"'+(F.jp?' checked':'')+'> Jen problémy</label>')+
    (fAktivni()?'<button type="button" class="lnk" data-f0>Zrušit filtry</button>':'')+'</div>'}
/* napojí filtry v b: změna → kresli(b) z uložených dat (bez načítání); hledání drží kurzor */
function filtrNapoj(b,kresli){var t0=null;
  var ok=function(){var a=document.activeElement,q=a&&a.dataset&&a.dataset.f==='q',pos=q?a.selectionStart:0;kresli(b);
    if(q){var n=$('[data-f="q"]',b);if(n){n.focus();try{n.setSelectionRange(pos,pos)}catch(e){}}}};
  b.addEventListener('input',function(e){var t=e.target;if(!t.dataset||t.dataset.f!=='q')return;F.q=t.value;clearTimeout(t0);t0=setTimeout(ok,180)});
  b.addEventListener('change',function(e){var t=e.target;if(!t.dataset||!t.dataset.f||t.dataset.f==='q')return;if(t.dataset.f==='jp')F.jp=t.checked;else F[t.dataset.f]=t.value;ok()});
  b.addEventListener('click',function(e){var g=e.target.closest&&e.target.closest('[data-ftg]');if(g){FOPEN=!FOPEN;g.setAttribute('aria-expanded',FOPEN);var fl=$('.dh-flt',g.parentNode);if(fl)fl.classList.toggle('open',FOPEN);e.stopPropagation();return}var t=e.target.closest&&e.target.closest('[data-f0]');if(!t)return;e.stopPropagation();F={prf:'',uv:'',jp:false,q:''};var hq3=$('[data-hq]');if(hq3)hq3.value='';ok()},true)}
var bezVysl='<div class="card dh-empty"><b>Filtru nic neodpovídá.</b><span>Zkuste jiné jméno nebo profesi.</span><button type="button" class="btn sm" data-f0>Zrušit filtry</button></div>';

/* ---------------- DNES ---------------- */
var DN=null,DNF='',DNESV=(function(){try{return localStorage.getItem('kk_doch_dnes')==='stav'?'stav':'profese'}catch(e){return 'profese'}})();
function dnes(b){return get('doch_dnes').then(function(d){DN=d;d._t=Date.now();FK=dnesKresli;pocetKontrol(d.kontrola);TOL=d.nast&&d.nast.tolerance!=null?+d.nast.tolerance:TOL;
  dnesKresli(b)}).catch(function(x){chyba(b,x)})}
function dnesKresli(b){DNB=b;var d=DN,L=d.lide,PL={},tedM=d.tedMin!=null?d.tedMin+Math.round((Date.now()-(d._t||Date.now()))/60000):(function(t){return t.getHours()*60+t.getMinutes()})(new Date()),dn=dnesS();
  var PRF=d.profese||[],PM={};PRF.forEach(function(x){PM[x.id]=x});
  (d.plan||[]).forEach(function(p){(PL[p.uid]=PL[p.uid]||[]).push(p)});
  /* každá dnešní směna z rozpisu dostane stav; lidé v práci / s odpracovanou směnou bez rozpisu zvlášť */
  var S=[],U={},bezPl=[],ostatni=[];
  L.forEach(function(x){U[x.id]=x;var Z=(x.dnes||[]).map(function(q){var a=mn(q.od),c=q.do?mn(q.do):null;if(c!=null&&c<a)c+=1440;return {id:q.id,od:a,do:c,kon:q.stav==='ke_kontrole'}});
    x._Z=Z;var pl=PL[x.id]||[],pou={};
    pl.forEach(function(p){var s=stavSm(p,Z,tedM);if(s.z)pou[s.z.id]=1;S.push({u:x,p:p,s:s})});
    var zbyle=Z.filter(function(z){return !pou[z.id]});
    if(zbyle.length)bezPl.push({u:x,Z:zbyle});
    else if(!pl.length)ostatni.push(x)});
  /* čísla nahoře */
  var lidi=function(A){var o={};A.forEach(function(x){o[x.u.id]=1});return Object.keys(o).length};
  var vPraci=L.filter(function(x){return x.stav==='prace'||x.stav==='pauza'});
  var prijde=S.filter(function(x){return x.s.k==='plan'}),ne=S.filter(function(x){return x.s.k==='ne'}),pozde=S.filter(function(x){return x.s.k==='pozde'});
  var odesli=L.filter(function(x){return x.stav!=='prace'&&x.stav!=='pauza'&&(x.dnes||[]).length});
  /* filtry */
  var fRadek=function(x){if(!fJmeno(x.u))return false;
    if(F.prf){if(F.prf==='-'?x.p&&x.p.profese:!x.p||x.p.profese!==F.prf)return false}
    if(F.jp&&!(x.s&&(x.s.k==='ne'||x.s.k==='pozde')))return false;
    if(DNF==='prace'&&!(x.u.stav==='prace'||x.u.stav==='pauza'))return false;
    if(DNF==='prijde'&&!(x.s&&x.s.k==='plan'))return false;
    if(DNF==='ne'&&!(x.s&&x.s.k==='ne'))return false;
    if(DNF==='odesli'&&!(x.u.stav!=='prace'&&x.u.stav!=='pauza'&&(x.u.dnes||[]).length))return false;
    return true};
  var zazTxt=function(Z){return Z.map(function(z){var c=function(m){m=((m%1440)+1440)%1440;return Math.floor(m/60)+':'+pad(m%60)};return c(z.od)+'–'+(z.do!=null?c(z.do):'…')}).join(', ')};
  var radek=function(x){var u=x.u,p=x.p,s=x.s,zid=s&&s.z?s.z.id:(x.Z&&x.Z.length?x.Z[x.Z.length-1].id:''),k=s?s.k:'ok';
    var stv=DNESV==='stav',det=[],pfc=stv&&p&&p.profese&&PM[p.profese]?'<i class="dh-kpf" style="--pc:'+esc(PM[p.profese].barva||'#8a948e')+'">'+esc(PM[p.profese].nazev)+'</i> ':'';if(p)det.push(p.od+'–'+p.do);var Z=s?(s.z?[s.z]:[]):x.Z;if(Z&&Z.length)det.push((p?'přišel(a) ':'')+zazTxt(Z));if(p&&p.pozn)det.push(p.pozn);
    var pill=s?s.t:(x.Z.some(function(z){return z.do==null})?'v práci bez směny':'odpracováno bez směny');
    /* ve sloupcích Podle stavu je stav v nadpisu sloupce – štítek jen když říká něco navíc */
    if(stv&&s){if(k==='ne')pill=pill.replace(/^nedorazil\(a\),\s*/,'');else if(k!=='pozde')pill=''}
    return '<li class="dh-kc st-'+k+'"'+(zid?' data-zaz="'+zid+'"':' data-pich="'+esc(u.id)+'"')+' tabindex="0" role="button" title="'+esc(u.jmeno+(det.length?' · '+det.join(' · '):'')+(pill?' · '+pill:''))+'">'+avatar(u)+'<span class="dh-kt"><span class="dh-kn"><b>'+esc(u.jmeno)+'</b></span><small class="dh-km">'+pfc+esc(det.join(' · '))+'</small></span>'+(pill?'<span class="dh-st st-'+k+'">'+esc(pill)+'</span>':'')+((u.stav==='prace'||u.stav==='pauza')?'<button type="button" class="dh-qa" data-qa="'+esc(u.id)+'" title="Zapsat odchod s aktuálním časem">Odchod teď</button>':(s&&s.k==='ne'?'<button type="button" class="dh-qa pri" data-qa="'+esc(u.id)+'" title="Zapsat příchod s aktuálním časem">Příchod teď</button>':''))+'</li>'};
  /* sloupec V práci (Podle stavu): podle provozu, pruh průběhu směny, malé „Odchod“ s potvrzením přímo v řádku */
  var fm=function(m){m=((m%1440)+1440)%1440;return Math.floor(m/60)+':'+pad(m%60)};
  var radekVP=function(x){var u=x.u,p=x.p,s=x.s,z=s&&s.z?s.z:(x.Z&&x.Z.length?x.Z[x.Z.length-1]:null),k=s?s.k:'ok',zid=z?z.id:'',pr='',dole='';
    if(p&&z){var a=mn(p.od),c=mn(p.do);if(c<=a)c+=1440;var t=tedM;if(t<a-180)t+=1440;var po=Math.max(0,Math.min(100,Math.round((t-z.od)/Math.max(1,c-z.od)*100)));
      var zb=c-t;dole=zb<0?'přes čas '+dobaTxt(-zb):zb<=60?'končí za '+dobaTxt(zb):'do '+esc(p.do);
      pr='<span class="dh-vpb'+(zb<0||k==='pozde'?' w':'')+'"><i style="width:'+po+'%"></i></span>'}
    else dole=p?'do '+esc(p.do):'bez směny v rozpisu';
    var od=z?fm(z.od):'';
    return '<li class="dh-vp st-'+k+'"'+(zid?' data-zaz="'+zid+'"':' data-pich="'+esc(u.id)+'"')+' tabindex="0" role="button" title="'+esc(u.jmeno+(s&&s.t?' · '+s.t:'')+(p&&p.pozn?' · '+p.pozn:''))+'">'+avatar(u)+
      '<span class="dh-vpt"><span class="dh-vpn"><b>'+esc(u.jmeno)+'</b>'+'</span>'+pr+
      '<span class="dh-vpc"><span>od <b>'+esc(od)+'</b></span><span>'+dole+'</span></span></span>'+
      akce(u.id,'Odchod')+'</li>'};
  /* malé tlačítko v řádku; po klepnutí „Potvrdit HH:MM · Zrušit“ */
  var akce=function(uid,lb){return '<span class="dh-vpa" data-vpa="'+esc(uid)+'" data-lb="'+lb+'"><button type="button" class="dh-vpo'+(lb==='Příchod'?' prch':'')+'" data-vpo title="Zapsat '+lb.toLowerCase()+' s aktuálním časem">'+lb+'</button></span>'};
  /* stejný řádek pro ostatní sloupce: jméno, pod ním plán; vpravo velké číslo a případně akce */
  var radekX=function(typ){return function(x){var u=x.u,p=x.p,s=x.s,z=s&&s.z?s.z:(x.Z&&x.Z.length?x.Z[x.Z.length-1]:null),k=s?s.k:'ok',zid=z?z.id:(x.Z&&x.Z.length?x.Z[x.Z.length-1].id:''),dole='',vel='',vc='',btn='';
    var a=p?mn(p.od):0,t=tedM;if(p&&t<a-180)t+=1440;
    if(typ==='ne'){var po=Math.max(0,t-a);dole=(p?'měl(a) přijít <b>'+esc(p.od)+'</b> · do '+esc(p.do):'');vel='+'+(po>=60?Math.floor(po/60)+' h '+pad(po%60):po+' min');vc='ne';btn=akce(u.id,'Příchod')}
    else if(typ==='plan'){var za=a-t;dole=p?'přijde <b>'+esc(p.od)+'</b> · do '+esc(p.do):'';vel=za>0?'za '+dobaTxt(za):'teď';vc='plan'}
    else{var Z2=z?[z]:(x.Z||[]),m=0;Z2.forEach(function(q){if(q.do!=null)m+=q.do-q.od});
      dole=Z2.map(function(q){return fm(q.od)+'–'+(q.do!=null?fm(q.do):'…')}).join(', ')+(p?' · směna '+esc(p.od)+'–'+esc(p.do):' · bez směny');
      if(k==='pozde'&&s&&s.t)dole+=' · <span class="dh-vpw">'+esc(s.t)+'</span>';vel=m?hm(m):'';vc='od'}
    return '<li class="dh-vp dh-vx st-'+k+'"'+(zid?' data-zaz="'+zid+'"':' data-pich="'+esc(u.id)+'"')+' tabindex="0" role="button" title="'+esc(u.jmeno+(s&&s.t?' · '+s.t:'')+(p&&p.pozn?' · '+p.pozn:''))+'">'+avatar(u)+
      '<span class="dh-vpt"><span class="dh-vpn"><b>'+esc(u.jmeno)+'</b></span><span class="dh-vxm">'+dole+'</span></span>'+
      '<span class="dh-vxr">'+(vel?'<b class="dh-vxv '+vc+'">'+esc(vel)+'</b>':'')+btn+'</span></li>'}};
  var vpHtml=function(X,typ){var rf=typ&&typ!=='ok'?radekX(typ):radekVP;var G=[],gi={};X.forEach(function(x){var g=x.p&&x.p.profese||(x.p?'':'-');if(gi[g]==null){gi[g]=G.length;G.push({k:g,L:[]})}G[gi[g]].L.push(x)});
    var ip=function(k){if(k==='-')return 1e4;for(var i=0;i<PRF.length;i++)if(PRF[i].id===k)return i;return 999};
    G.sort(function(a,c){return ip(a.k)-ip(c.k)});
    return G.map(function(g){g.L.sort(function(a,c){var f=function(x){return x.p?mn(typ&&typ!=='ok'?x.p.od:x.p.do):1e4};return f(a)-f(c)||a.u.jmeno.localeCompare(c.u.jmeno,'cs')});var x=PM[g.k];
      return '<div class="dh-vpg"'+(x&&x.barva?' style="--pc:'+esc(x.barva)+'"':'')+'><span>'+esc(g.k==='-'?'Bez směny v rozpisu':x?x.nazev:'Bez profese')+'</span><span>'+g.L.length+'</span></div><ul class="dh-lid dh-vpl">'+g.L.map(rf).join('')+'</ul>'}).join('')};
  var R=S.filter(fRadek),B=bezPl.map(function(x){return {u:x.u,Z:x.Z,s:null,p:null}}).filter(function(x){return !F.prf&&!F.jp&&fRadek(x)});
  var dl=function(t,cls,n,k,pop){return '<button type="button" class="dh-tile '+cls+'" data-dtf="'+k+'" aria-pressed="'+(DNF===k)+'"><b>'+n+'</b><span>'+t+'</span>'+(pop?'<small>'+pop+'</small>':'')+'</button>'};
  var upo=zapomHtml(d.zapomenute)+(d.kontrola?'<button type="button" class="dh-ban" data-tab-go="kontrola" title="'+d.kontrola+' ke schválení'+(d.zadosti?', z toho '+d.zadosti+' '+(d.zadosti===1?'žádost':d.zadosti<5?'žádosti':'žádostí')+' obsluhy o úpravu':'')+'"><b>'+d.kontrola+'</b> ke schválení <span>›</span></button>':'');
  var h=(upo?'<div class="dh-upo">'+upo+'</div>':'')+((d.volno||[]).length?'<p class="dh-vdn"><b>Dnes volno:</b> '+d.volno.map(function(v){return '<button type="button" class="dh-vol t-'+esc(v.typ)+(v.stav==='ceka'?' ceka':'')+'" data-vol2="'+v.id+'">'+esc(v.jmeno)+' · '+esc(VTYP[v.typ].toLowerCase())+(v.stav==='ceka'?' ?':'')+'</button>'}).join(' ')+'</p>':'')+
    '<div class="dh-tiles">'+dl('v práci','ok',vPraci.length,'prace','')+dl('ještě přijde','plan',lidi(prijde),'prijde',prijde.length?'nejdřív '+prijde.map(function(x){return x.p.od}).sort(function(a,c){return mn(a)-mn(c)})[0]:'')+dl('nedorazil(a)','ne',lidi(ne),'ne','')+dl('odešli','',odesli.length,'odesli','odpracováno '+hm(d.dnesMin))+'</div>';
  h+='<div class="dh-bar">'+filtrHtml({prf:PRF,lide:L})+'<span style="flex:1"></span><div class="seg" role="group" aria-label="Zobrazení"><button type="button" data-dv="profese" aria-pressed="'+(DNESV==='profese')+'">Podle profese</button><button type="button" data-dv="stav" aria-pressed="'+(DNESV==='stav')+'">Podle stavu</button></div><button type="button" class="btn sm pri" data-novy>+ Přidat záznam</button></div>';
  if(DNF)h+='<p class="dh-dnf">Zobrazeno jen: <b>'+{prace:'v práci',prijde:'ještě přijde',ne:'nedorazil(a)',odesli:'odešli'}[DNF]+'</b> <button type="button" class="lnk" data-dtf="'+DNF+'">Zobrazit všechny</button></p>';
  if(!L.length)h='<div class="card dh-empty"><b>Docházku zatím nikdo neeviduje.</b><span>Zapněte ji u lidí v Nastavení → Docházka nebo v Uživatelích (tlačítko Docházka). Pak se tu ukáže, kdo je v práci a kdo má přijít.</span><span class="row">'+(ja().role==='admin'?'<a href="#rez_nastaveni/doch" class="btn sm" data-tab-go="nastaveni">Nastavení docházky</a>':'')+'</span></div>';
  else if(DNESV==='stav')h+=dnesSloupce(d,S,bezPl,ostatni,fRadek,radek,vpHtml);
  else{
    var G=[],gi={};
    R.forEach(function(x){var k=x.p.profese||'';if(gi[k]==null){gi[k]=G.length;G.push({k:k,L:[]})}G[gi[k]].L.push(x)});
    var ip=function(k){for(var i=0;i<PRF.length;i++)if(PRF[i].id===k)return i;return 999};
    G.sort(function(a,c){return ip(a.k)-ip(c.k)});
    G.forEach(function(g){g.L.sort(function(a,c){return mn(a.p.od)-mn(c.p.od)||a.u.jmeno.localeCompare(c.u.jmeno,'cs')})});
    var px=function(k){var x=PM[k];return x?'<i class="dh-prf" style="--pc:'+esc(x.barva)+'">'+esc(x.nazev)+'</i>':'<i class="dh-prf">Bez profese</i>'};
    var sk=function(L2){var o={ok:0,pozde:0,ne:0,plan:0};L2.forEach(function(x){o[x.s.k]++});return (o.ok?'<span class="dh-gs st-ok">'+o.ok+' v pořádku</span>':'')+(o.plan?'<span class="dh-gs st-plan">'+o.plan+' přijde</span>':'')+(o.pozde?'<span class="dh-gs st-pozde">'+o.pozde+' k řešení</span>':'')+(o.ne?'<span class="dh-gs st-ne">'+o.ne+' nedorazil(a)</span>':'')};
    h+=G.length||B.length?'<div class="dh-grid">'+G.map(function(g){return '<section class="card dh-pg"><div class="dh-pgh">'+px(g.k)+'<span>'+g.L.length+' '+skl(g.L.length,'směna','směny','směn')+'</span><span class="dh-pgs">'+sk(g.L)+'</span></div><ul class="dh-lid dh-kl">'+g.L.map(radek).join('')+'</ul></section>'}).join('')+
      (B.length?'<section class="card dh-pg"><div class="dh-pgh"><i class="dh-prf">Bez směny v rozpisu</i><span>'+B.length+'</span></div><ul class="dh-lid dh-kl">'+B.map(radek).join('')+'</ul></section>':'')+'</div>':
      (fAktivni()||DNF?bezVysl:'<div class="card dh-empty"><b>Na dnešek nemá nikdo směnu v rozpisu.</b><span>Naplánujte směny ve Směnách, nebo rovnou zapište příchod, když někdo přišel.</span><span class="row"><button type="button" class="btn sm" data-tab-go="smeny">Otevřít rozpis směn</button><button type="button" class="btn sm pri" data-novy>+ Přidat záznam</button></span></div>');
    var O=ostatni.filter(function(u){return fJmeno(u)});
    if(O.length&&!F.prf&&!F.jp&&!DNF)h+='<details class="card dh-ost"><summary><h3 class="dh-gh">Dnes bez směny <span>'+O.length+'</span></h3></summary><ul class="dh-lid">'+O.map(function(x){var p=x.posledni;return '<li'+(p?' data-zaz="'+p.id+'"':' data-pich="'+esc(x.id)+'"')+' tabindex="0" role="button">'+avatar(x)+'<span><b>'+esc(x.jmeno)+'</b><small>'+esc(p?'naposledy '+den(p.prichod)+' '+cas(p.prichod)+(p.odchod?'–'+cas(p.odchod):', neukončeno'):'zatím žádná směna')+'</small></span>'+(x.stav==='kontrola'?'<span class="dh-st st-pozde">ke kontrole</span>':'')+'</li>'}).join('')+'</ul></details>'}
  b.innerHTML=h;
  var zd=$('[data-zapd]',b);if(zd)zd.addEventListener('toggle',function(){ZAPO=zd.open;try{localStorage.setItem('kk_doch_zap',ZAPO?'1':'0')}catch(e){}});
  var klik=function(e){var t=e.target.closest('button,a,[data-zaz],[data-pich]');if(!t)return;
    if(t.dataset.vol2){e.preventDefault();var v2=(d.volno||[]).filter(function(x){return x.id===+t.dataset.vol2})[0];if(v2)return volnoOkno(v2)}
    if(t.dataset.zuk){e.preventDefault();return ukoncit(t,(d.zapomenute||[]).filter(function(x){return x.id===+t.dataset.zuk})[0])}
    if(t.dataset.tabGo){e.preventDefault();tabGo(t.dataset.tabGo);return}
    if(t.dataset.dtf!=null){DNF=DNF===t.dataset.dtf?'':t.dataset.dtf;return dnesKresli(b)}
    if(t.dataset.dv){DNESV=t.dataset.dv;try{localStorage.setItem('kk_doch_dnes',DNESV)}catch(x){}return dnesKresli(b)}
    if(t.hasAttribute('data-vpo')){e.preventDefault();e.stopPropagation();var w=t.parentNode,nt=new Date();
      w.innerHTML='<button type="button" class="dh-vpo pri" data-vpk="'+esc(w.dataset.vpa)+'">Potvrdit '+nt.getHours()+':'+pad(nt.getMinutes())+'</button><button type="button" class="dh-vpz" data-vpz>Zrušit</button>';w.firstChild.focus();return}
    if(t.hasAttribute('data-vpz')){e.preventDefault();e.stopPropagation();var w2=t.parentNode,lb=w2.dataset.lb||'Odchod';w2.innerHTML='<button type="button" class="dh-vpo'+(lb==='Příchod'?' prch':'')+'" data-vpo title="Zapsat '+lb.toLowerCase()+' s aktuálním časem">'+lb+'</button>';return}
    if(t.dataset.vpk){e.preventDefault();e.stopPropagation();t.disabled=true;return pridat({uid:t.dataset.vpk,hned:true})}
    if(t.dataset.qa){e.preventDefault();e.stopPropagation();t.disabled=true;return pridat({uid:t.dataset.qa,hned:true})}
    if(t.hasAttribute('data-novy'))return pridat({});
    if(t.dataset.zaz)return editor(+t.dataset.zaz);
    if(t.dataset.pich)return pridat({uid:t.dataset.pich})};
  b.onclick=klik;b.onkeydown=function(e){if((e.key==='Enter'||e.key===' ')&&e.target.dataset&&(e.target.dataset.zaz||e.target.dataset.pich)){e.preventDefault();klik(e)}}}
/* Dnes se každou minutu sám překreslí (pruh směny, „končí za“, stavy) – ne když je otevřené okno, potvrzuje se odchod nebo se píše do pole */
var DNB=null;setInterval(function(){var b=DNB;if(!b||!b.isConnected||FK!==dnesKresli||!DN||document.hidden)return;if(document.querySelector('dialog[open]')||b.querySelector('[data-vpk]'))return;
  var a=document.activeElement;if(a&&b.contains(a)&&/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName))return;var y=window.scrollY;dnesKresli(b);if(window.scrollY!==y)window.scrollTo(0,y)},60000);
/* Dnes „Podle stavu“: sloupce V práci · Ještě přijde · Nedorazil(a) · Odešli */
function dnesSloupce(d,S,bezPl,ostatni,fRadek,radek,vpHtml){
  var vp=[],pr=[],ne=[],od=[];
  S.filter(fRadek).forEach(function(x){var k=x.s.k,v=x.u.stav==='prace'||x.u.stav==='pauza';
    if(k==='ne')ne.push(x);else if(k==='plan')pr.push(x);else if(v&&x.s.z&&x.s.z.do==null)vp.push(x);else od.push(x)});
  bezPl.forEach(function(x){var y={u:x.u,Z:x.Z,s:null,p:null};if(!fRadek(y)||F.prf||F.jp)return;if(x.Z.some(function(z){return z.do==null}))vp.push(y);else od.push(y)});
  pr.sort(function(a,c){return mn(a.p.od)-mn(c.p.od)});
  var sl=function(t,cls,X,prazdne){return '<section class="card dh-col '+cls+(X.length?'':' dh-col0')+'"><div class="dh-colh"><b>'+X.length+'</b><h2>'+t+'</h2></div>'+(X.length?(vpHtml?vpHtml(X,cls||'od'):'<ul class="dh-lid dh-kl">'+X.map(radek).join('')+'</ul>'):'<p class="mut dh-g0">'+prazdne+'</p>')+'</section>'};
  return '<div class="dh-3 dh-4">'+sl('V práci','ok',vp,'Zatím nikdo nepíchl příchod.')+sl('Ještě přijde','plan',pr,'Podle rozpisu dnes už nikdo nepřijde.')+sl('Nedorazil(a)','ne',ne,'Všichni, kdo měli začít, dorazili.')+sl('Odešli','',od,'Dnes ještě nikdo neodešel.')+'</div>'}
/* limit DPP (zobrazuje se pod rozpisem směn) */
var DPPO=false;
var PROB={},PROBS={};   /* id směny → co je s ní za problém (stav docházky, hlídání) – ukazuje editor směny */
var probStav=function(s){return s&&(s.k==='ne'||s.k==='pozde')?s.t.charAt(0).toUpperCase()+s.t.slice(1):''};   /* panel Limit DPP ve Směnách rozbalený */
function dppProbl(dpp,nast){if(!dpp||!dpp.length||nast.hlidatDpp===false)return -1;var var0=nast.dppVarovani*60,ml=(+nast.dppMesic||0)*60;
  return dpp.filter(function(x){return x.min>=var0||(ml&&x.mes!=null&&x.mes>=ml)}).length}
function dppOdznak(d){var n=dppProbl(d.dpp,d.nast||{});if(n<0)return '';
  return '<button type="button" class="dh-dppo'+(n?' w':'')+'" data-dppo aria-expanded="'+DPPO+'" title="Odpracováno na DPP za rok a měsíc">Limit DPP'+(n?' <b>'+n+'</b> '+skl(n,'blízko limitu','blízko limitu','blízko limitu'):' v pořádku')+'<i aria-hidden="true">'+(DPPO?'▴':'▾')+'</i></button>'}
var MESICE1=['leden','únor','březen','duben','květen','červen','červenec','srpen','září','říjen','listopad','prosinec'];
function dppHtml(dpp,nast,rok,mes){if(!dpp||!dpp.length||nast.hlidatDpp===false)return '';var lim=nast.dppLimit*60,var0=nast.dppVarovani*60,ml=(+nast.dppMesic||0)*60;
  return '<section class="card dh-dppc"><div class="dh-dpph"><h2>Limit DPP '+rok+'</h2>'+(ja().role==='admin'?'<a href="#rez_nastaveni/doch" class="btn sm gh" data-tab-go="nastaveni">Upravit limit</a>':'')+'</div><p class="mut" style="margin:0 0 12px">Odpracováno za kalendářní rok z '+nast.dppLimit+' h. Od '+nast.dppVarovani+' h varování.'+(ml&&mes?' Měsíční limit '+nast.dppMesic+' h (za '+MESICE1[mes-1]+').':'')+'</p>'+
    dpp.map(function(x){var w=x.min>=var0,wm=ml&&x.mes!=null&&x.mes>=ml;return '<div class="dh-dpp'+(w||wm?' w':'')+'"><div><b>'+esc(x.jmeno)+'</b><span>'+hd(x.min)+' / '+nast.dppLimit+' h'+(w?' · zbývá '+hd(Math.max(0,lim-x.min))+' h':'')+(ml&&x.mes!=null?' · měsíc '+hd(x.mes)+' / '+nast.dppMesic+' h':'')+'</span></div><i><u style="width:'+Math.min(100,x.min/lim*100)+'%"></u></i></div>'}).join('')+'</section>'}

/* ----- měsíc: lidé × dny ----- */
var POSL=null;
function mesic(b){return get('doch_mesic','&mesic='+stav.mesic+(stav.uid?'&uid='+encodeURIComponent(stav.uid):'')).then(function(d){POSL=d;pocetKontrol(d.kontrola);FK=function(b){mesicKresli(b,POSL)};mesicKresli(b,d)}).catch(function(x){chyba(b,x)})}
function mesicKresli(b,d){
  var y=+d.mesic.slice(0,4),mo=+d.mesic.slice(5,7),N=new Date(y,mo,0).getDate(),pen=!!d.nast.penize,dn=dnesS();
  var L0=d.lide.filter(function(u){return !stav.uid||u.id===stav.uid}),L=L0.filter(fJmeno);
  var C={};d.zaznamy.forEach(function(z){var k=z.uid+'|'+(+z.prichod.slice(8,10));(C[k]=C[k]||[]).push(z)});
  var sumD={},cel=0,celKc=0;
  var dny=[];for(var i=1;i<=N;i++){var w=new Date(y,mo-1,i).getDay();dny.push({i:i,w:w,we:w===0||w===6,dnes:d.mesic+'-'+pad(i)===dn})}
  var rows=L.map(function(u){var s=0;var td=dny.map(function(x){var Z=C[u.id+'|'+x.i]||[],m=0,kon=false;Z.forEach(function(z){if(z.pocita)m+=z.min;else if(z.stav==='ke_kontrole'||(z.rucne&&z.odchod))kon=true});s+=m;sumD[x.i]=(sumD[x.i]||0)+m;
      var bezi=Z.some(function(z){return !z.odchod&&z.stav==='ok'});
      var t=m?hd(m):kon?'?':bezi?'<i class="dh-bezi" title="Právě v práci – hodiny se započítají po odchodu">v práci</i>':'';var cls=(x.we?'we ':'')+(x.dnes?'dn ':'')+(kon?'kon ':'')+(Z.length?'ma':'');
      return '<td class="'+cls+'"><button type="button" data-u="'+esc(u.id)+'" data-d="'+x.i+'" aria-label="'+esc(u.jmeno)+', '+x.i+'. '+mo+'.'+(Z.length?' – '+(m?hd(m)+' h':bezi?'v práci':'ke kontrole'):' – přidat')+'">'+t+'</button></td>'}).join('');
    cel+=s;var castka=pen&&u.sazba?s/60*u.sazba:0;celKc+=castka;
    return '<tr><th class="dh-jm" scope="row">'+avatar(u,'dh-av sm')+'<span><b>'+esc(u.jmeno)+'</b><small>'+esc(u.uvazek||'')+(u.uvazek==='DPP'?' · rok '+hd(u.dppRok)+' h':'')+'</small></span></th>'+td+'<td class="dh-s">'+hd(s)+'</td>'+(pen?'<td class="dh-s mut">'+(u.sazba?esc(String(u.sazba).replace('.',','))+' Kč/h':'—')+'</td><td class="dh-s">'+(castka?kc(castka):'—')+'</td>':'')+'</tr>'}).join('');
  var mx=new Date(y,mo-1,1),uz0=d.uzaverka&&d.uzaverka.stav==='uzavreno';
  var h='<div class="dh-bar"><button type="button" class="btn ic gh" data-mes="-1" aria-label="Předchozí měsíc">‹</button><strong class="dh-mes">'+MES[mo-1]+' '+y+'</strong><button type="button" class="btn ic gh" data-mes="1" aria-label="Další měsíc">›</button>'+
    '<label class="dh-os">Osoba <select class="inp" id="dhuid"><option value="">Všichni</option>'+d.lide.map(function(u){return '<option value="'+esc(u.id)+'"'+(u.id===stav.uid?' selected':'')+'>'+esc(u.jmeno)+'</option>'}).join('')+'</select></label><span style="flex:1"></span>'+
    (uz0?'<button type="button" class="dh-uzb on" data-uzav title="'+esc(uzStav(d.uzaverka))+'">'+ZAMEK+'Uzavřeno</button>':d.konec&&ja().role==='admin'?'<button type="button" class="dh-uzb" data-uzav title="Po vyřízení všeho ke schválení měsíc zamknete pro výplaty">'+ZAMEK+'Uzavřít měsíc</button>':'')+
    '<button type="button" class="btn sm" data-novy>+ Přidat záznam</button><button type="button" class="btn sm pri" data-vypl title="Hodiny a peníze po lidech – Excel, CSV, tisk">Výplatní podklady</button>'+KKTisk.btn({kde:'mes'})+'</div>'+
    (d.uzaverka&&d.uzaverka.stav==='otevreno'?'<p class="dh-uzi w">Měsíc byl znovu otevřen: '+esc(uzStav(d.uzaverka))+'</p>':'')+
    (uz0?'<p class="dh-uzi">'+ZAMEK+'<span><b>Měsíc je uzavřený</b> – '+esc(uzStav(d.uzaverka))+'. Změna směny jde jen s důvodem, který se zapíše do historie.</span></p>':'')+
    (stav.uid?'':'<div class="dh-bar dh-bar2">'+filtrHtml({lide:d.lide,bezPrf:1,bezJp:1})+'</div>');
  h=h.replace('<span style="flex:1"></span>','<div class="seg" role="group" aria-label="Zobrazení měsíce"><button type="button" data-mpoh="hod" aria-pressed="'+(MPOH==='hod')+'">Hodiny po dnech</button><button type="button" data-mpoh="pvs" aria-pressed="'+(MPOH==='pvs')+'">Plán vs. skutečnost</button></div>'+(MPOH==='pvs'?'<div class="seg" role="group" aria-label="Období"><button type="button" data-pvt="mes" aria-pressed="'+(PVT==='mes')+'">Měsíc</button><button type="button" data-pvt="tyd" aria-pressed="'+(PVT==='tyd')+'">Týden</button></div>':'')+'<span style="flex:1"></span>');
  if(MPOH==='pvs'&&PVT==='tyd'){
    /* týdenní pohled: místo měsíce šipky po týdnech (po–ne), uzávěrka měsíce se tu nenabízí */
    if(!stav.tyden)stav.tyden=dS(pondeli(new Date()));
    var t0=new Date(stav.tyden+'T12:00:00'),t1=new Date(t0);t1.setDate(t1.getDate()+6);
    var tt=t0.getMonth()===t1.getMonth()?t0.getDate()+'.–'+t1.getDate()+'. '+(t1.getMonth()+1)+'. '+t1.getFullYear():t0.getDate()+'. '+(t0.getMonth()+1)+'.–'+t1.getDate()+'. '+(t1.getMonth()+1)+'. '+t1.getFullYear();
    h=h.replace(/<button type="button" class="btn ic gh" data-mes="-1"[^>]*>‹<\/button><strong class="dh-mes">[^<]*<\/strong><button type="button" class="btn ic gh" data-mes="1"[^>]*>›<\/button>/,'<button type="button" class="btn ic gh" data-tyd="-7" aria-label="Předchozí týden">‹</button><strong class="dh-mes">'+tt+'</strong><button type="button" class="btn ic gh" data-tyd="7" aria-label="Další týden">›</button>')
      .replace(/<button type="button" class="dh-uzb[^>]*>[\s\S]*?<\/button>/,'').replace(/<p class="dh-uzi[^"]*">[\s\S]*?<\/p>/g,'')}
  if(MPOH==='pvs'){b.innerHTML=h+'<div id="dhpvs"><div class="dh-skel" role="status" aria-busy="true"><i></i><i></i><i></i><span class="dh-sr">Načítám…</span></div></div>';$('#dhuid',b).onchange=function(){stav.uid=this.value;kresli()};
    b.onclick=function(e){var t=e.target.closest('button');if(!t)return;if(t.dataset.mpoh){MPOH=t.dataset.mpoh;try{localStorage.setItem('kk_doch_mpoh',MPOH)}catch(x){}return mesicKresli(b,d)}
      if(t.dataset.pvt){PVT=t.dataset.pvt;try{localStorage.setItem('kk_doch_pvt',PVT)}catch(x){}return mesicKresli(b,d)}
      if(t.dataset.tyd){var q=new Date(stav.tyden+'T12:00:00');q.setDate(q.getDate()+(+t.dataset.tyd));stav.tyden=dS(q);return mesicKresli(b,d)}
      if(t.dataset.mes){mx.setMonth(mx.getMonth()+(+t.dataset.mes));stav.mesic=mesicS(mx);return kresli()}
      if(t.hasAttribute('data-novy'))return pridat({uid:stav.uid});if(t.dataset.tiskmenu!=null)return tiskMenuMes(t,d,L);if(t.hasAttribute('data-vypl'))return vyplaty(d,L);if(t.hasAttribute('data-uzav'))return uzaverka(d.mesic)};
    return planVs(b,{mesic:d.mesic})}
  h+=L0.length&&!L.length?bezVysl:L.length?'<section class="card dh-tw"><div class="tw-wrap"><table class="dh-t"><thead><tr><th class="dh-jm" scope="col">Osoba</th>'+dny.map(function(x){return '<th scope="col" class="'+(x.we?'we':'')+(x.dnes?' dn':'')+'">'+x.i+'<small>'+DNK[x.w]+'</small></th>'}).join('')+'<th class="dh-s" scope="col">Hodin</th>'+(pen?'<th class="dh-s" scope="col">Sazba</th><th class="dh-s" scope="col">Částka</th>':'')+'</tr></thead><tbody>'+rows+
    '<tr class="dh-cel"><th class="dh-jm" scope="row">Celkem</th>'+dny.map(function(x){return '<td>'+(sumD[x.i]?hd(sumD[x.i]):'')+'</td>'}).join('')+'<td class="dh-s">'+hd(cel)+'</td>'+(pen?'<td class="dh-s"></td><td class="dh-s">'+kc(celKc)+'</td>':'')+'</tr></tbody></table></div></section>'+
    '<p class="mut dh-leg"><span><b>7,5</b> = odpracované hodiny'+(d.nast.zaokrouhleni?', zaokrouhleno na '+d.nast.zaokrouhleni+' min':'')+'</span><span><i class="kon">?</i> ke kontrole – nepočítá se, dokud není schváleno</span><span><i class="dh-bezi">v práci</i> směna právě běží</span><span>Kliknutím na den otevřete směnu nebo přidáte novou.</span></p>':'<div class="card dh-empty"><b>V tomto měsíci nikdo neeviduje docházku.</b><span>Docházku zapnete u lidí v Nastavení → Docházka nebo v Uživatelích.</span>'+(ja().role==='admin'?'<span class="row"><button type="button" class="btn sm" data-tab-go="nastaveni">Nastavení docházky</button></span>':'')+'</div>';
  if(stav.uid){var Z=d.zaznamy.filter(function(z){return z.uid===stav.uid});h+='<section class="card" style="margin-top:16px"><h2>Směny – '+esc((L[0]||{}).jmeno||'')+'</h2>'+(Z.length?'<div class="tw-wrap"><table class="ct dh-sm"><thead><tr><th>Den</th><th>Příchod</th><th>Odchod</th><th class="n">Odpracováno</th><th>Stav</th><th></th></tr></thead><tbody>'+Z.map(function(z){var s=STAV[z.stav]||['','?'];return '<tr><td>'+den(z.prichod)+'</td><td>'+cas(z.prichod)+'</td><td>'+(z.odchod?cas(z.odchod):'—')+'</td><td class="n"><b>'+(z.odchod?hm(z.min):'')+'</b></td><td><span class="badge '+s[0]+'">'+s[1]+'</span></td><td class="c"><button type="button" class="btn sm gh" data-zaz="'+z.id+'">Upravit</button></td></tr>'}).join('')+'</tbody></table></div>':'<p class="mut">Žádné směny.</p>')+'</section>'}
  b.innerHTML=h;
  $('#dhuid',b).onchange=function(){stav.uid=this.value;kresli()};
  b.onclick=function(e){var t=e.target.closest('button');if(!t)return;
    if(t.dataset.mpoh){MPOH=t.dataset.mpoh;try{localStorage.setItem('kk_doch_mpoh',MPOH)}catch(x){}return mesicKresli(b,d)}
    if(t.dataset.mes){mx.setMonth(mx.getMonth()+(+t.dataset.mes));stav.mesic=mesicS(mx);return kresli()}
    if(t.hasAttribute('data-novy'))return pridat({uid:stav.uid});
    if(t.dataset.tiskmenu!=null)return tiskMenuMes(t,d,L);
    if(t.hasAttribute('data-vypl'))return vyplaty(d,L);
    if(t.hasAttribute('data-uzav'))return uzaverka(d.mesic);
    if(t.dataset.tabGo){tabGo(t.dataset.tabGo);return}
    if(t.dataset.zaz)return editor(+t.dataset.zaz);
    if(t.dataset.u){var Z=C[t.dataset.u+'|'+t.dataset.d]||[];var ds=d.mesic+'-'+pad(+t.dataset.d);
      if(!Z.length)return editor(null,{uid:t.dataset.u,den:ds});if(Z.length===1)return editor(Z[0].id);
      return vyber(Z).then(function(id){if(id)editor(id)})}};
}
/* víc směn v jednom dni → vybrat */
function vyber(Z){return new Promise(function(res){var dl=document.createElement('dialog');dl.className='dlg';dl.setAttribute('aria-labelledby','dhvy');
  dl.innerHTML='<form method="dialog"><h2 id="dhvy">Směny '+den(Z[0].prichod)+'</h2><div class="sw-l">'+Z.map(function(z){return '<button type="button" class="btn gh" data-id="'+z.id+'">'+cas(z.prichod)+' – '+(z.odchod?cas(z.odchod):'?')+' · '+hm(z.min)+'</button>'}).join('')+'</div><div class="row" style="justify-content:flex-end"><button type="button" class="btn gh" data-n>Zavřít</button></div></form>';
  document.body.appendChild(dl);var k=function(v){try{dl.close()}catch(e){}dl.remove();res(v)};
  dl.addEventListener('click',function(e){var t=e.target.closest('button');if(e.target===dl)return k(null);if(!t)return;if(t.dataset.id)k(+t.dataset.id);if(t.hasAttribute('data-n'))k(null)});
  dl.addEventListener('cancel',function(e){e.preventDefault();k(null)});dl.showModal()})}

/* ----- zapomenutý odchod: upozornění v Dnes a doplnění odchodu jedním klikem (návrh = konec směny z rozpisu) ----- */
var casDt=function(dt){return String(+dt.slice(11,13))+':'+dt.slice(14,16)+(dt.slice(0,10)!==dnesS()?' ('+den(dt)+')':'')};
var ZAPO=(function(){try{return localStorage.getItem('kk_doch_zap')==='1'}catch(e){return false}})();
function zapomHtml(Z){if(!Z||!Z.length)return '';
  return '<details class="dh-zap" data-zapd'+(ZAPO?' open':'')+'><summary><b>'+Z.length+'</b><span>'+(Z.length===1?'zapomenutý odchod':Z.length<5?'zapomenuté odchody':'zapomenutých odchodů')+'</span><i aria-hidden="true">▾</i></summary><p class="dh-zapp">Směna podle rozpisu skončila, ale odchod nikdo nepíchl.</p><ul>'+
    Z.map(function(x){return '<li><span><b>'+esc(x.jmeno)+'</b><small>v práci od '+casDt(x.prichod)+(x.planDo?' · směna do '+casDt(x.planDo)+' · '+dobaTxt(x.po)+' po konci':' · bez směny v rozpisu · '+dobaTxt(x.po))+'</small></span>'+
      '<span class="row"><button type="button" class="btn sm gh" data-zaz="'+x.id+'">Upravit</button>'+(x.navrh?'<button type="button" class="btn sm pri" data-zuk="'+x.id+'">Ukončit v '+casDt(x.navrh)+'</button>':'')+'</span></li>'}).join('')+'</ul></details>'}
function ukoncit(t,x){if(!x||!x.navrh)return;t.disabled=true;
  post('doch_ukoncit',{id:x.id,odchod:x.navrh.slice(0,16),podlePlanu:1}).then(function(r){
    try{KK.zaznam('Docházka',x.jmeno+' – zapomenutý odchod doplněn podle rozpisu: '+casDt(x.navrh))}catch(e){}
    A.toast(x.jmeno.split(' ')[0]+': odchod '+casDt(x.navrh)+' zapsán ('+hm(r.min)+').');kresli()}).catch(function(e){t.disabled=false;A.toast(e.message,1)})}

/* ----- plán vs. skutečnost (Měsíc → přepínač): kdo chodí pozdě, kdo zůstává déle, kolik hodin navíc ----- */
var PVT='mes';try{PVT=localStorage.getItem('kk_doch_pvt')==='tyd'?'tyd':'mes'}catch(e){}
var MPOH='hod';try{MPOH=localStorage.getItem('kk_doch_mpoh')==='pvs'?'pvs':'hod'}catch(e){}
var PVSR='rozdil';
function planVs(b,d){return get('doch_plan_vs',PVT==='tyd'&&stav.tyden?'&od='+stav.tyden+'&do='+dS(new Date(new Date(stav.tyden+'T12:00:00').getTime()+6*864e5)):'&mesic='+d.mesic).then(function(v){var w=$('#dhpvs',b);if(!w)return;var L=v.lide.filter(function(x){return (!stav.uid||x.uid===stav.uid)&&fJmeno(x)}),tol=v.tolerance;
  var raz={rozdil:function(x){return -(x.skutMin-x.planMin)},pozde:function(x){return -x.pozde},dele:function(x){return -x.deleMin},ne:function(x){return -x.ne},jmeno:function(){return 0}}[PVSR];
  L.sort(function(a,c){return raz(a)-raz(c)||a.jmeno.localeCompare(c.jmeno,'cs')});
  var sg=function(m){return m===0?'0':(m>0?'+':'−')+hd(Math.abs(m))},sum=function(k){return L.reduce(function(a,x){return a+x[k]},0)};
  var th=function(k,t,tt){return '<th class="n'+(k?' dh-pvk':'')+'" scope="col"'+(tt?' title="'+tt+'"':'')+'>'+(k?'<button type="button" data-pvr="'+k+'" aria-pressed="'+(PVSR===k)+'">'+t+'</button>':t)+'</th>'};
  var det=function(x){return '<tr class="dh-pvd" data-pvd="'+esc(x.uid)+'" hidden><td colspan="9"><ul>'+x.detail.map(function(z){var t=z.stav==='ne'?'<span class="badge err">nedorazil(a)</span>':z.stav==='bez'?'<span class="badge">bez rozpisu</span>':'';
      var pz=[];if(z.pozde)pz.push('<span class="dh-pvp">pozdě '+dobaTxt(z.pozde)+'</span>');if(z.driv)pz.push('<span class="dh-pvp">odešel(a) o '+dobaTxt(z.driv)+' dřív</span>');if(z.dele)pz.push('<span class="dh-pvl">o '+dobaTxt(z.dele)+' déle</span>');
      return '<li'+(z.id?' data-zaz="'+z.id+'" tabindex="0"':'')+'><b>'+den(z.den)+'</b><span>'+(z.od?'plán '+z.od+'–'+z.do+(z.profese?' · '+esc(z.profese):''):'')+'</span><span>'+(z.prichod?'skutečně '+cas(z.prichod)+'–'+(z.odchod?cas(z.odchod):'…'):'')+'</span><span>'+t+pz.join(' ')+'</span><strong>'+(z.min!=null&&z.min?hm(z.min):'')+'</strong></li>'}).join('')+'</ul></td></tr>'};
  w.innerHTML=L.length?'<section class="card dh-tw"><div class="tw-wrap"><table class="ct dh-pvs"><thead><tr><th scope="col"><button type="button" data-pvr="jmeno" aria-pressed="'+(PVSR==='jmeno')+'">Osoba</button></th>'+th('','Plán (h)')+th('','Skutečnost (h)')+th('rozdil','Rozdíl')+th('pozde','Pozdě','Příchod víc než '+tol+' min po začátku směny')+th('','Dřív odešli')+th('dele','Déle','Odchod víc než '+tol+' min po konci směny')+th('ne','Nedorazil(a)')+th('','Bez rozpisu')+'</tr></thead><tbody>'+
    L.map(function(x){var r=x.skutMin-x.planMin;return '<tr class="dh-pvr" data-pvu="'+esc(x.uid)+'" tabindex="0"><th scope="row">'+avatar(x,'dh-av sm')+'<span><b>'+esc(x.jmeno)+'</b><small>'+esc(x.uvazek||'')+' · '+x.smen+' '+skl(x.smen,'směna','směny','směn')+'</small></span></th><td class="n">'+hd(x.planMin)+'</td><td class="n">'+hd(x.skutMin)+'</td><td class="n"><b class="'+(r>30?'dh-pvl':r<-30?'dh-pvp':'')+'">'+sg(r)+'</b></td>'+
      '<td class="n">'+(x.pozde?'<b class="dh-pvp">'+x.pozde+'×</b><small>Ø '+dobaTxt(x.pozdeMin/x.pozde)+'</small>':'–')+'</td><td class="n">'+(x.driv?x.driv+'×<small>'+dobaTxt(x.drivMin)+'</small>':'–')+'</td><td class="n">'+(x.dele?'<b class="dh-pvl">'+x.dele+'×</b><small>+'+hd(x.deleMin)+' h</small>':'–')+'</td><td class="n">'+(x.ne?'<b class="dh-pvp">'+x.ne+'</b>':'–')+'</td><td class="n">'+(x.bez?x.bez+'×<small>'+hd(x.bezMin)+' h</small>':'–')+'</td></tr>'+det(x)}).join('')+
    '</tbody><tfoot><tr><th scope="row">Celkem</th><td class="n">'+hd(sum('planMin'))+'</td><td class="n">'+hd(sum('skutMin'))+'</td><td class="n"><b>'+sg(sum('skutMin')-sum('planMin'))+'</b></td><td class="n">'+sum('pozde')+'×</td><td class="n">'+sum('driv')+'×</td><td class="n">'+sum('dele')+'× <small>+'+hd(sum('deleMin'))+' h</small></td><td class="n">'+sum('ne')+'</td><td class="n">'+sum('bez')+'×</td></tr></tfoot></table></div></section>'+
    '<p class="mut dh-leg"><span>Porovnává směny z rozpisu se skutečnou docházkou (jen to, co už skončilo). Pozdě / déle = víc než '+tol+' min (tolerance z Nastavení).</span><span>Kliknutím na člověka rozbalíte jeho směny, kliknutím na směnu ji otevřete.</span></p>':
    '<div class="card dh-empty"><b>V tomto '+(PVT==='tyd'?'týdnu':'měsíci')+' není co porovnat.</b><span>Přehled se ukáže, až budou ve Směnách naplánované směny a lidé na ně přijdou.</span></div>';
  w.onclick=function(e){var r=e.target.closest('[data-pvr]');if(r){PVSR=r.dataset.pvr;return planVs(b,d)}
    var z=e.target.closest('[data-zaz]');if(z)return editor(+z.dataset.zaz);
    var u=e.target.closest('[data-pvu]');if(u){var dt=$('[data-pvd="'+u.dataset.pvu+'"]',w);if(dt){dt.hidden=!dt.hidden;u.classList.toggle('on',!dt.hidden)}}};
  w.onkeydown=function(e){if(e.key!=='Enter')return;var t=e.target.closest('[data-pvu],[data-zaz]');if(t){e.preventDefault();t.click()}}}).catch(function(x){var w=$('#dhpvs',b);if(w)chyba(w,x)})}

/* ----- jedno tlačítko „Tisk“ v Měsíci a ve Výplatních podkladech: stejná nabídka ----- */
function tiskMenuMes(b,d,L,zav){var mo=+d.mesic.slice(5,7),kdo=stav.uid&&L[0]?L[0].jmeno:'všichni';
  var po=function(f){return function(){if(f!==tisk||!zav)return f(d,L);zav();f(d,L)}};
  KKTisk.otevri(b,{nadpis:'Tisk a export',pod:'Docházka · '+MES[mo-1]+' '+d.mesic.slice(0,4)+' · '+kdo,polozky:[
    {t:'Výkaz docházky',p:'Hodiny po lidech a dnech – k podpisu nebo jako PDF',akce:po(tisk)},
    {skupina:'Pro účetní'},
    {t:'Výplatní podklady',p:'Souhrn, směny a list za každého člověka',f:'xlsx',akce:po(vyplatyXlsx)},
    {t:'Souhrn po lidech',p:'Jméno, úvazek, směn, hodin'+(d.nast.penize?', částka':''),f:'csv',akce:po(csvSouhrn)},
    {t:'Směny po dnech',p:'Každá směna na vlastním řádku',f:'csv',akce:po(csv)}]})}
/* ----- výkaz: tisk (uložit jako PDF) a CSV pro účetní ----- */
function vykazData(d,L){return L.map(function(u){var Z=d.zaznamy.filter(function(z){return z.uid===u.id});var s=0;Z.forEach(function(z){if(z.pocita)s+=z.min});return {u:u,Z:Z,min:s,kc:d.nast.penize&&u.sazba?s/60*u.sazba:0}})}
function tisk(d,L){var y=d.mesic.slice(0,4),mo=+d.mesic.slice(5,7),pen=!!d.nast.penize,V=vykazData(d,L),tk=document.getElementById('tisk');
  if(!tk){tk=document.createElement('div');tk.id='tisk';document.body.appendChild(tk)}
  tk.innerHTML='<h1>Výkaz docházky · '+MES[mo-1]+' '+y+'</h1><p>Kemp Krumlov · vytištěno '+new Date().toLocaleString('cs-CZ')+(d.nast.zaokrouhleni?' · zaokrouhleno na '+d.nast.zaokrouhleni+' min':'')+'</p>'+
    V.map(function(v){return '<h2>'+esc(v.u.jmeno)+(v.u.uvazek?' · '+esc(v.u.uvazek):'')+'</h2><table><thead><tr><th>Den</th><th>Příchod</th><th>Odchod</th><th>Odpracováno</th><th>Poznámka</th></tr></thead><tbody>'+
      (v.Z.length?v.Z.map(function(z){return '<tr><td>'+den(z.prichod)+'</td><td>'+cas(z.prichod)+'</td><td>'+(z.odchod?cas(z.odchod):'—')+'</td><td>'+(z.pocita?hm(z.min):'ke kontrole')+'</td><td>'+esc(z.poznamka||'')+'</td></tr>'}).join(''):'<tr><td colspan="5">Žádné směny.</td></tr>')+
      '</tbody></table><p><b>Celkem '+hm(v.min)+' ('+hd(v.min)+' h)</b>'+(pen&&v.u.sazba?' · sazba '+esc(String(v.u.sazba).replace('.',','))+' Kč/h · <b>'+kc(v.kc)+'</b>':'')+(v.u.uvazek==='DPP'?' · DPP za rok '+hd(v.u.dppRok)+' h z '+d.nast.dppLimit+' h':'')+'</p>'}).join('')+
    (V.length>1?'<h2>Celkem všichni: '+hd(V.reduce(function(a,v){return a+v.min},0))+' h'+(pen?' · '+kc(V.reduce(function(a,v){return a+v.kc},0)):'')+'</h2>':'');
  print()}
function stahniCsv(r,jm){var q=function(v){v=String(v==null?'':v);return /[";\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  var blob=new Blob(['\ufeff'+r.map(function(x){return x.map(q).join(';')}).join('\r\n')],{type:'text/csv;charset=utf-8'});
  var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=jm;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},500)}
/* souhrn za měsíc pro účetní: jeden řádek na člověka */
function csvSouhrn(d,L){var pen=!!d.nast.penize,V=vykazData(d,L),cis=function(x){return String(x).replace('.',',')};
  var r=[['Měsíc','Jméno','Úvazek','Směn','Odpracováno (h)','Ke kontrole (nezapočteno)'].concat(pen?['Sazba (Kč/h)','Částka (Kč)']:[]).concat(['DPP za rok (h)'])];
  var cH=0,cK=0;V.forEach(function(v){var sm=v.Z.filter(function(z){return z.pocita}).length,kk=v.Z.filter(function(z){return !z.pocita&&z.odchod&&z.stav!=='smazano'}).length;cH+=v.min;cK+=v.kc;
    r.push([d.mesic,v.u.jmeno,v.u.uvazek||'',sm,hd(v.min),kk||''].concat(pen?[v.u.sazba?cis(v.u.sazba):'',v.kc?Math.round(v.kc):'']:[]).concat([v.u.uvazek==='DPP'?hd(v.u.dppRok):'']))});
  r.push([d.mesic,'Celkem','','',hd(cH),''].concat(pen?['',Math.round(cK)]:[]).concat(['']));
  stahniCsv(r,'dochazka-souhrn-'+d.mesic+'.csv');A.toast('Souhrn stažen (otevřete v Excelu).')}
function csv(d,L){var pen=!!d.nast.penize,V=vykazData(d,L);
  var q=function(v){v=String(v==null?'':v);return /[";\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  var r=[['Jméno','Úvazek','Datum','Příchod','Odchod','Odpracováno (h)','Stav','Poznámka'].concat(pen?['Sazba (Kč/h)','Částka (Kč)']:[])];
  V.forEach(function(v){v.Z.forEach(function(z){r.push([v.u.jmeno,v.u.uvazek,z.prichod.slice(8,10)+'.'+z.prichod.slice(5,7)+'.'+z.prichod.slice(0,4),cas(z.prichod),z.odchod?cas(z.odchod):'',z.pocita?hd(z.min):'',(STAV[z.stav]||['',z.stav])[1],z.poznamka||''].concat(pen?[v.u.sazba||'',z.pocita&&v.u.sazba?Math.round(z.min/60*v.u.sazba):'']:[]))});
    r.push([v.u.jmeno+' – celkem',v.u.uvazek,'','','',hd(v.min),'',''].concat(pen?[v.u.sazba||'',v.kc?Math.round(v.kc):'']:[]))});
  var blob=new Blob(['﻿'+r.map(function(x){return x.map(q).join(';')}).join('\r\n')],{type:'text/csv;charset=utf-8'});
  var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='dochazka-'+d.mesic+(stav.uid&&L[0]?'-'+L[0].jmeno.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,'-'):'')+'.csv';
  document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},500);A.toast('Výkaz stažen (otevřete v Excelu).')}

var ZAMEK='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
var XZAV='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
/* ----- Excel (.xlsx) bez knihoven: list = {nazev, radky:[[hodnota | {v, s}]], sirky:[…]}; s = styl (1 tučně, 2 hodiny 0,00, 3 tučně hodiny, 4 Kč, 5 tučně Kč, 6 nadpis) ----- */
var CRC=null;
function crc32(b){if(!CRC){CRC=[];for(var n=0;n<256;n++){var c=n;for(var k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;CRC[n]=c>>>0}}var x=0xFFFFFFFF;for(var i=0;i<b.length;i++)x=CRC[(x^b[i])&255]^(x>>>8);return (x^0xFFFFFFFF)>>>0}
function zip(F){var enc=new TextEncoder(),P=[],C=[],off=0,u16=function(n){return [n&255,(n>>>8)&255]},u32=function(n){return [n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255]};
  F.forEach(function(f){var nm=enc.encode(f[0]),d=enc.encode(f[1]),c=crc32(d);
    var h=[].concat(u32(0x04034b50),u16(20),u16(0x0800),u16(0),u16(0),u16(0),u32(c),u32(d.length),u32(d.length),u16(nm.length),u16(0));
    P.push(new Uint8Array(h),nm,d);
    C.push(new Uint8Array([].concat(u32(0x02014b50),u16(20),u16(20),u16(0x0800),u16(0),u16(0),u16(0),u32(c),u32(d.length),u32(d.length),u16(nm.length),u16(0),u16(0),u16(0),u16(0),u32(0),u32(off))),nm);
    off+=h.length+nm.length+d.length});
  var cl=C.reduce(function(a,x){return a+x.length},0);
  return new Blob(P.concat(C,[new Uint8Array([].concat(u32(0x06054b50),u16(0),u16(0),u16(F.length),u16(F.length),u32(cl),u32(off),u16(0)))]),{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})}
function xlsx(L){var x=function(t){return String(t).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]}).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'')};
  var col=function(i){var s='';i++;while(i){var m=(i-1)%26;s=String.fromCharCode(65+m)+s;i=Math.floor((i-1)/26)}return s};
  var jmena={},list=function(l,i){var n=String(l.nazev||'List').replace(/[\[\]:*?\/\\]/g,' ').slice(0,31).trim()||'List',z=n,k=2;while(jmena[z.toLowerCase()]){z=n.slice(0,27)+' ('+k+')';k++}jmena[z.toLowerCase()]=1;l._n=z;
    var rows=l.radky.map(function(r,ri){return '<row r="'+(ri+1)+'">'+r.map(function(c,ci){if(c==null||c==='')return '';var v=c,st=0;if(typeof c==='object'){v=c.v;st=c.s||0}if(v==null||v==='')return st?'<c r="'+col(ci)+(ri+1)+'" s="'+st+'"/>':'';
      var a=' r="'+col(ci)+(ri+1)+'"'+(st?' s="'+st+'"':'');return typeof v==='number'&&isFinite(v)?'<c'+a+'><v>'+v+'</v></c>':'<c'+a+' t="inlineStr"><is><t xml:space="preserve">'+x(v)+'</t></is></c>'}).join('')+'</row>'}).join('');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+(l.zamrzni?'<sheetViews><sheetView workbookViewId="0"><pane ySplit="'+l.zamrzni+'" topLeftCell="A'+(l.zamrzni+1)+'" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>':'')+
      (l.sirky?'<cols>'+l.sirky.map(function(w,i){return '<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>'}).join('')+'</cols>':'')+'<sheetData>'+rows+'</sheetData></worksheet>'};
  var S=L.map(list);
  var F=[['[Content_Types].xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'+S.map(function(_,i){return '<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'}).join('')+'</Types>'],
    ['_rels/.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+L.map(function(l,i){return '<sheet name="'+x(l._n)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>'}).join('')+'</sheets></workbook>'],
    ['xl/_rels/workbook.xml.rels','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+L.map(function(_,i){return '<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>'}).join('')+'<Relationship Id="rId'+(L.length+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml','<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="0.00"/><numFmt numFmtId="165" formatCode="#,##0 &quot;Kč&quot;"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
      '<cellXfs count="7">'+[[0,0],[0,1],[164,0],[164,1],[165,0],[165,1],[0,2]].map(function(x){return '<xf numFmtId="'+x[0]+'" fontId="'+x[1]+'" fillId="0" borderId="0" xfId="0"'+(x[0]?' applyNumberFormat="1"':'')+(x[1]?' applyFont="1"':'')+'/>'}).join('')+'</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>']];
  S.forEach(function(t,i){F.push(['xl/worksheets/sheet'+(i+1)+'.xml',t])});
  return zip(F)}
function stahni(blob,jm){var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=jm;document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},500)}

/* ----- výplatní podklady: souhrn po lidech + směny + list za každého člověka ----- */
var h2=function(m){return Math.round((m||0)/60*100)/100};
var bezUk=function(j){return String(j||'')};
function vyplatyData(d,L){var pen=!!d.nast.penize;return vykazData(d,L).map(function(v){
  var Z=v.Z.filter(function(z){return z.stav!=='smazano'}),P=Z.filter(function(z){return z.pocita});
  return {u:v.u,Z:Z,smen:P.length,min:v.min,kc:pen&&v.u.sazba?Math.round(v.min/60*v.u.sazba):null,kon:Z.filter(function(z){return !z.pocita}).length}}).filter(function(v){return v.Z.length||v.u.eviduje})}
function uzStav(u){if(!u)return '';if(u.stav==='uzavreno')return 'Uzavřeno '+den(u.uzavreno)+' '+u.uzavreno.slice(0,4)+(u.uzavrel?' ('+u.uzavrel+')':'')+(u.opravy?' · oprav po uzávěrce: '+u.opravy:'');return 'Znovu otevřeno '+den(u.otevreno)+(u.otevrel?' ('+u.otevrel+')':'')+(u.duvod?': '+u.duvod:'')}
function vyplatyXlsx(d,L){var pen=!!d.nast.penize,V=vyplatyData(d,L),y=d.mesic.slice(0,4),mo=+d.mesic.slice(5,7),nz='Výplatní podklady – '+MES[mo-1]+' '+y,u=d.uzaverka;
  var stavT=u&&u.stav==='uzavreno'?uzStav(u):'NEUZAVŘENO – čísla se ještě můžou změnit',H=function(t){return {v:t,s:1}};
  var r=[[{v:nz,s:6}],['Kemp Krumlov · '+stavT],['Vytvořeno '+new Date().toLocaleString('cs-CZ')+(d.nast.zaokrouhleni?' · zaokrouhleno na '+d.nast.zaokrouhleni+' min':'')],[],
    ['Jméno','Úvazek','Směn','Hodin'].concat(pen?['Sazba (Kč/h)','Částka (Kč)']:[]).concat(['Ke kontrole (nezapočteno)','DPP za rok (h)']).map(H)];
  var U={},cM=0,cK=0;V.forEach(function(v){var k=v.u.uvazek||'bez úvazku';U[k]=U[k]||{min:0,kc:0,n:0};U[k].min+=v.min;U[k].kc+=v.kc||0;U[k].n++;cM+=v.min;cK+=v.kc||0;
    r.push([bezUk(v.u.jmeno),v.u.uvazek||'',v.smen,{v:h2(v.min),s:2}].concat(pen?[v.u.sazba||'',v.kc!=null?{v:v.kc,s:4}:'']:[]).concat([v.kon||'',v.u.uvazek==='DPP'?{v:h2(v.u.dppRok),s:2}:'']))});
  r.push([H('Celkem'),'',V.reduce(function(a,v){return a+v.smen},0),{v:h2(cM),s:3}].concat(pen?['',{v:cK,s:5}]:[]));r.push([]);r.push([H('Podle úvazku'),H('Lidí'),'',H('Hodin')].concat(pen?['',H('Částka (Kč)')]:[]));
  Object.keys(U).sort().forEach(function(k){r.push([k,U[k].n,'',{v:h2(U[k].min),s:2}].concat(pen?['',{v:U[k].kc,s:4}]:[]))});
  var sm=[['Jméno','Úvazek','Datum','Den','Příchod','Odchod','Hodin'].concat(pen?['Částka (Kč)']:[]).concat(['Stav','Poznámka']).map(H)];
  var dat=function(z){return new Date(+z.prichod.slice(0,4),+z.prichod.slice(5,7)-1,+z.prichod.slice(8,10))};
  V.forEach(function(v){v.Z.forEach(function(z){sm.push([bezUk(v.u.jmeno),v.u.uvazek||'',z.prichod.slice(8,10)+'.'+z.prichod.slice(5,7)+'.'+y,DNK[dat(z).getDay()],cas(z.prichod),z.odchod?cas(z.odchod):'',z.pocita?{v:h2(z.min),s:2}:''].concat(pen?[z.pocita&&v.u.sazba?{v:Math.round(z.min/60*v.u.sazba),s:4}:'']:[]).concat([z.pocita?(STAV[z.stav]||['',z.stav])[1]:'ke kontrole – nezapočteno',z.poznamka||'']))})});
  var listy=[{nazev:'Souhrn',radky:r,sirky:[30,10,8,10].concat(pen?[13,14]:[]).concat([16,14])},{nazev:'Směny',radky:sm,sirky:[30,10,12,6,9,9,9].concat(pen?[12]:[]).concat([22,40]),zamrzni:1}];
  V.forEach(function(v){var q=[[{v:bezUk(v.u.jmeno),s:6}],[(v.u.uvazek||'')+(pen&&v.u.sazba?' · sazba '+String(v.u.sazba).replace('.',',')+' Kč/h':'')+' · '+MES[mo-1]+' '+y],[],['Datum','Den','Příchod','Odchod','Hodin'].concat(pen?['Částka (Kč)']:[]).concat(['Poznámka']).map(H)];
    v.Z.forEach(function(z){q.push([z.prichod.slice(8,10)+'.'+z.prichod.slice(5,7)+'.',DNK[dat(z).getDay()],cas(z.prichod),z.odchod?cas(z.odchod):'',z.pocita?{v:h2(z.min),s:2}:'ke kontrole'].concat(pen?[z.pocita&&v.u.sazba?{v:Math.round(z.min/60*v.u.sazba),s:4}:'']:[]).concat([z.poznamka||'']))});
    q.push([H('Celkem'),'','','',{v:h2(v.min),s:3}].concat(pen?[v.kc!=null?{v:v.kc,s:5}:'']:[]));
    listy.push({nazev:bezUk(v.u.jmeno),radky:q,sirky:[10,6,9,9,9].concat(pen?[12]:[]).concat([40])})});
  stahni(xlsx(listy),'vyplatni-podklady-'+d.mesic+'.xlsx');A.toast('Výplatní podklady staženy (Excel).')}
function vyplaty(d,L){var pen=!!d.nast.penize,V=vyplatyData(d,L),y=d.mesic.slice(0,4),mo=+d.mesic.slice(5,7),u=d.uzaverka,zav0=u&&u.stav==='uzavreno';
  var kon=V.reduce(function(a,v){return a+v.kon},0),cM=V.reduce(function(a,v){return a+v.min},0),cK=V.reduce(function(a,v){return a+(v.kc||0)},0);
  var dl=document.createElement('dialog');dl.className='dlg dh-dlg dh-vy';dl.setAttribute('aria-labelledby','dhvyp');
  dl.innerHTML='<div class="dh-dh"><div><h2 id="dhvyp">Výplatní podklady · '+MES[mo-1]+' '+y+'</h2><p class="mut">'+V.length+' '+skl(V.length,'člověk','lidé','lidí')+' · '+hd(cM)+' h'+(pen?' · '+kc(cK):'')+'</p></div><button type="button" class="btn ic gh" data-x aria-label="Zavřít">'+XZAV+'</button></div>'+
    (zav0?'<p class="dh-vys ok"><b>Měsíc je uzavřený</b><span>'+esc(uzStav(u))+'</span></p>':'<p class="dh-vys w"><b>Měsíc není uzavřený</b><span>'+(kon?kon+' '+skl(kon,'směna čeká','směny čekají','směn čeká')+' na schválení a do částek se nepočítá. ':'')+'Čísla se ještě můžou změnit – před výplatou měsíc uzavřete.</span></p>')+
    '<div class="tw-wrap dh-vyt"><table class="ct"><thead><tr><th>Jméno</th><th>Úvazek</th><th class="n">Směn</th><th class="n">Hodin</th>'+(pen?'<th class="n">Sazba</th><th class="n">Částka</th>':'')+'</tr></thead><tbody>'+
    V.map(function(v){return '<tr><td>'+esc(v.u.jmeno)+(v.kon?' <span class="badge warn" title="Nezapočteno – čeká na schválení">'+v.kon+' ke kontrole</span>':'')+'</td><td>'+esc(v.u.uvazek||'')+'</td><td class="n">'+v.smen+'</td><td class="n"><b>'+hd(v.min)+'</b></td>'+(pen?'<td class="n mut">'+(v.u.sazba?esc(String(v.u.sazba).replace('.',','))+' Kč/h':'—')+'</td><td class="n"><b>'+(v.kc!=null?kc(v.kc):'—')+'</b></td>':'')+'</tr>'}).join('')+
    '</tbody><tfoot><tr><th>Celkem</th><td></td><td class="n">'+V.reduce(function(a,v){return a+v.smen},0)+'</td><td class="n"><b>'+hd(cM)+'</b></td>'+(pen?'<td></td><td class="n"><b>'+kc(cK)+'</b></td>':'')+'</tr></tfoot></table></div>'+
    '<div class="dh-db"><span style="flex:1"></span>'+(!zav0&&d.konec&&ja().role==='admin'?'<button type="button" class="btn gh" data-uzav>Uzavřít měsíc…</button>':'')+(ja().role==='admin'?'<button type="button" class="btn" data-ucetni>Poslat účetní</button>':'')+KKTisk.btn({kde:'vypl'})+'</div>'+
    '<p class="mut dh-vyp">Excel má list Souhrn (po lidech a po úvazcích), list Směny a list za každého člověka. Hodiny jsou desetinně (7,50 = 7 h 30 min).</p>';
  document.body.appendChild(dl);var zav=function(){try{dl.close()}catch(e){}dl.remove()};
  dl.addEventListener('click',function(e){if(e.target===dl)return zav();var t=e.target.closest('button');if(!t)return;
    if(t.hasAttribute('data-x'))return zav();
    if(t.dataset.tiskmenu!=null)return tiskMenuMes(t,d,L,zav);
    if(t.hasAttribute('data-ucetni'))return posliUcetni(t,d,V,zav0,pen);
    if(t.hasAttribute('data-uzav')){zav();return uzaverka(d.mesic)}});
  dl.addEventListener('cancel',function(e){e.preventDefault();zav()});dl.showModal()}
function posliUcetni(t,d,V,zav0,pen){get('doch_nast').then(function(r){var em=r.nast.ucetniEmail;
    if(!em)return A.toast('Nejdřív v Nastavení → Dovolená a účetní zadejte e-mail účetní.',1);
    var nz=MES[+d.mesic.slice(5,7)-1]+' '+d.mesic.slice(0,4);
    A.ptej('Poslat výplatní podklady za '+nz+' na '+em+'?'+(zav0?'':'\n\nMěsíc ještě není uzavřený – v e-mailu to bude napsáno, čísla se ještě mohou změnit.')+'\n\nOdeslání se zapíše do historie.',{ok:'Poslat'}).then(function(ok){if(!ok)return;t.disabled=true;
      post('doch_ucetni',{mesic:d.mesic,penize:pen,uzavreno:!!zav0,radky:V.map(function(v){return {jmeno:v.u.jmeno,uvazek:v.u.uvazek||'',min:v.min,kc:v.kc}})}).then(function(x){t.disabled=false;A.toast('Odesláno na '+x.komu+'.')}).catch(function(x){t.disabled=false;A.toast(x.message,1)})})}).catch(function(x){A.toast(x.message,1)})}

/* ----- uzávěrka měsíce: uzavřít (až je vše schválené) / znovu otevřít s důvodem ----- */
function uzaverka(m){var mo=+m.slice(5,7),y=m.slice(0,4),nz=MES[mo-1]+' '+y;
  get('doch_uzaverka','&mesic='+m).then(function(d){var u=d.uzaverka,zav0=u&&u.stav==='uzavreno',P=d.prekazky||[],S=d.souhrn||[],adm=ja().role==='admin';
    var dl=document.createElement('dialog');dl.className='dlg dh-dlg dh-uz';dl.setAttribute('aria-labelledby','dhuz');
    var TP={bezi:['err','stále v práci'],zaznam:['warn','ke schválení'],zadost:['warn','žádost o úpravu']};
    var cM=S.reduce(function(a,x){return a+x.min},0),cK=S.reduce(function(a,x){return a+(x.kc||0)},0);
    dl.innerHTML='<form method="dialog" novalidate><div class="dh-dh"><div><h2 id="dhuz">'+(zav0?'Uzavřený měsíc':'Uzavřít měsíc')+' · '+nz+'</h2><p class="mut">'+(zav0?esc(uzStav(u)):'Po uzávěrce už hodiny nejdou měnit bez důvodu, který se zapíše do historie. Obsluha už nemůže posílat žádosti o úpravu.')+'</p></div><button type="button" class="btn ic gh" data-x aria-label="Zavřít">'+XZAV+'</button></div>'+
      (function(){var k1=!d.konec?'cur':P.length?'cur':'ok',k2=zav0?'ok':(!d.konec||P.length)?'':'cur',k3=zav0?'ok':'';
        var st=function(c,n,t,m){return '<li class="'+c+'"><i>'+(c==='ok'?'✓':n)+'</i><span><b>'+t+'</b><small>'+m+'</small></span></li>'};
        return '<ol class="dh-stp">'+st(k1,1,'Vyřídit',!d.konec?'měsíc ještě neskončil':P.length?P.length+' '+skl(P.length,'věc čeká','věci čekají','věcí čeká'):'vše schváleno')+
          st(k2,2,'Zkontrolovat',S.length+' '+skl(S.length,'člověk','lidé','lidí')+' · '+hd(cM)+' h')+st(k3,3,'Uzavřít',zav0?'uzavřeno':'zamkne měsíc')+'</ol>'})()+
      (zav0?'<p class="dh-vys ok"><b>Uzavřeno: '+S.length+' '+skl(S.length,'člověk','lidé','lidí')+' · '+hd(cM)+' h'+(cK?' · '+kc(cK):'')+'</b><span>Opravu jednotlivé směny uděláte i bez otevření – v okně směny napíšete důvod. Otevřít celý měsíc jde jen s důvodem.</span></p>'+
        (adm?'<label class="f">Proč měsíc otevíráte<input class="inp" name="duv" maxlength="300" autocomplete="off" placeholder="např. chybí směny z 30. 11."></label>':''):
       !d.konec?'<p class="dh-vys w"><b>Měsíc ještě neskončil</b><span>Uzavřít jde až po jeho konci.</span></p>':
       P.length?'<p class="dh-vys w"><b>Nejdřív vyřiďte '+P.length+' '+skl(P.length,'věc','věci','věcí')+'</b><span>Dokud něco čeká na schválení, měsíc nejde uzavřít.</span></p><ul class="dh-uzp">'+P.map(function(x){var t=TP[x.typ]||['',''];return '<li><span class="badge '+t[0]+'">'+t[1]+'</span><span><b>'+esc(x.jmeno)+'</b> · '+den(x.prichod)+' '+usek(x.prichod,x.odchod)+'</span>'+(x.typ!=='zadost'?'<button type="button" class="btn sm gh" data-zaz="'+x.id+'">Otevřít</button>':'<button type="button" class="btn sm gh" data-kk>Ke schválení</button>')+'</li>'}).join('')+'</ul>':
       '<p class="dh-vys ok"><b>Vše je schválené</b><span>'+S.length+' '+skl(S.length,'člověk','lidé','lidí')+' · '+hd(cM)+' h'+(cK?' · '+kc(cK):'')+'. Souhrn se uloží k uzávěrce.</span></p>')+
      (S.length&&(zav0||(d.konec&&!P.length))?'<details class="dh-uzs"'+(zav0?'':' open')+'><summary>Souhrn podle lidí ('+S.length+')</summary><ul>'+S.map(function(x){return '<li><span>'+esc(x.jmeno)+'</span><b>'+hd(x.min)+' h'+(x.kc?' · '+kc(x.kc):'')+'</b></li>'}).join('')+'</ul></details>':'')+
      '<p class="err-msg" role="alert" hidden></p><div class="dh-db"><span style="flex:1"></span><button type="button" class="btn gh" data-x>Zavřít</button>'+
      (adm&&zav0?'<button type="submit" class="btn dan2" data-otev>Otevřít měsíc</button>':adm&&d.konec&&!P.length?'<button type="submit" class="btn pri" data-uz>Uzavřít '+esc(nz)+'</button>':'')+'</div></form>';
    document.body.appendChild(dl);var f=$('form',dl),er=$('.err-msg',dl),zav=function(){try{dl.close()}catch(e){}dl.remove()};
    dl.addEventListener('click',function(e){if(e.target===dl)return zav();var t=e.target.closest('button');if(!t)return;
      if(t.hasAttribute('data-x'))return zav();
      if(t.dataset.zaz){zav();return editor(+t.dataset.zaz)}
      if(t.hasAttribute('data-kk')){zav();var tb=$('[data-tab="kontrola"]',M);if(tb)tb.click()}});
    f.addEventListener('submit',function(e){e.preventDefault();er.hidden=true;var otev=zav0,duv=f.duv?f.duv.value.trim():'';
      if(otev&&!duv){er.textContent='Napište, proč měsíc otevíráte – uloží se do historie.';er.hidden=false;f.duv.focus();return}
      $$('button',dl).forEach(function(b){b.disabled=true});
      post('doch_uzaverka',{mesic:m,akce:otev?'otevrit':'uzavrit',duvod:duv}).then(function(){
        try{KK.zaznam('Docházka',otev?'Otevřen uzavřený měsíc '+nz+' – '+duv:'Uzavřen měsíc '+nz+' ('+S.length+' lidí, '+hd(cM)+' h'+(cK?', '+kc(cK):'')+')')}catch(x){}
        zav();A.toast(otev?'Měsíc '+nz+' je znovu otevřený.':'Měsíc '+nz+' je uzavřený.');uzPripomen();kresli()}).catch(function(x){$$('button',dl).forEach(function(b){b.disabled=false});er.textContent=x.message;er.hidden=false})});
    dl.addEventListener('cancel',function(e){e.preventDefault();zav()});dl.showModal()}).catch(function(x){A.toast(x.message,1)})}

/* očekávaná práce z rezervací po dnech (data rezervací z prohlížeče, window.KKR):
   p = příjezdy ubytování, o = odjezdy, l = lodě k výdeji, j = jízdy dopravy (počet aut na odvoz i vyzvednutí) */
function vytizeni(dny){var K=window.KKR;if(!K||!K.vse)return null;var V,o={};try{V=K.vse()}catch(e){return null}
  dny.forEach(function(x){o[x.s]={p:0,o:0,l:0,j:0,sk:0}});
  var aut=function(x){return K.aut?K.aut(x.osob):Math.max(1,Math.ceil((+x.osob||0)/8))};
  (V||[]).forEach(function(r){if(!r||r.stav==='zru'||r.stav==='blk')return;var jl=K.jenLode?K.jenLode(r):!(r.mista||[]).length;
    if(!jl){if(o[r.od])o[r.od].p++;if(o[r.do]&&r.stav!=='odj')o[r.do].o++}
    if(r.lode&&r.lode.den){var n=K.lodePocet?K.lodePocet(r.lode):0;if(o[r.lode.den])o[r.lode.den].l+=n;
      if(r.doprava&&r.doprava.misto&&r.doprava.misto!=='kemp'&&o[r.lode.den])o[r.lode.den].j+=aut(r.doprava);
      if(r.vyzved&&r.vyzved.misto){var dv=r.vyzved.den||(K.lodeDny?K.lodeDny(r.lode).pop():r.lode.den);if(o[dv])o[dv].j+=aut(r.vyzved)}}});
  Object.keys(o).forEach(function(k){var v=o[k];v.sk=v.p+v.o+Math.ceil(v.l/3)+v.j});return o}
function skl(n,a,b,c){return n===1?a:n>1&&n<5?b:c}
function vyTxt(v){var t=[];if(v.p)t.push(v.p+' '+skl(v.p,'příjezd','příjezdy','příjezdů'));if(v.o)t.push(v.o+' '+skl(v.o,'odjezd','odjezdy','odjezdů'));if(v.l)t.push(v.l+' '+skl(v.l,'loď k výdeji','lodě k výdeji','lodí k výdeji'));if(v.j)t.push(v.j+' '+skl(v.j,'jízda','jízdy','jízd')+' dopravy');return t.join(' · ')}

/* ----- rozpis směn: lidé × dny (týden nebo celý měsíc), plán vs. skutečnost ----- */
var PON=null,PMES=null,PREZ='tyden',PLAN=null;
/* osy rozpisu: 'lide' = lidé v řádcích, dny ve sloupcích (původní); 'dny' = dny v řádcích, lidé ve sloupcích. Pamatuje si prohlížeč. */
var OSY=(function(){try{return localStorage.getItem('kk_doch_osy')==='dny'?'dny':'lide'}catch(e){return 'lide'}})();
var dS=function(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
var pondeli=function(d){d=new Date(d.getFullYear(),d.getMonth(),d.getDate());d.setDate(d.getDate()-(d.getDay()+6)%7);return d};
var posun=function(d,n){var x=new Date(d);x.setDate(x.getDate()+n);return x};
var kratce=function(t){return t.replace(/:00$/,'')};
/* řazení ve Směnách a v přehledu dne: 'jmeno' | 'profese' | 'cas' (jen den). Pamatuje si prohlížeč. */
var RAZ=(function(){try{var v=localStorage.getItem('kk_doch_raz');return v==='jmeno'||v==='cas'?v:'profese'}catch(e){return 'profese'}})();
var PDEN=null;
var prfStit=function(p){return p&&p.profese?'<i class="dh-prf" style="--pc:'+esc(p.barva)+'">'+esc(p.profeseNazev)+'</i>':''};
var zaznamPlan=function(t){try{KK.zaznam('Docházka',t)}catch(e){}};
/* ----- kalendář měsíce: u každého dne kdo má přijít (čas, jméno, profese); klik na den = přehled dne, klik na jméno = úprava směny ----- */
var rezSeg=function(akt){return '<div class="seg" role="group" aria-label="Zobrazení rozpisu">'+[['den','Den'],['tyden','Týden'],['mesic','Měsíc'],['kal','Kalendář']].map(function(x){return '<button type="button" data-rez="'+x[0]+'" aria-pressed="'+(akt===x[0])+'">'+x[1]+'</button>'}).join('')+'</div>'};
function kalendar(b){if(!PMES){var t=new Date();PMES=new Date(t.getFullYear(),t.getMonth(),1)}
  var zac=pondeli(PMES),kon=new Date(PMES.getFullYear(),PMES.getMonth()+1,0),N=Math.round((posun(kon,7-((kon.getDay()+6)%7)-1)-zac)/864e5)+1;
  return get('doch_plan','&od='+dS(zac)+'&dny='+N).then(function(d){PLAN=d;TOL=d.nast&&d.nast.tolerance!=null?+d.nast.tolerance:TOL;FK=function(b){kalKresli(b,PLAN,zac,N)};kalKresli(b,d,zac,N)}).catch(function(x){chyba(b,x)})}
function kalKresli(b,d,zac,N){
  var U={};d.lide.forEach(function(u){U[u.id]=u});var PRF=d.profese||[];
  var kratJm=function(j){var a=String(j||'').split(/\s+/);return a.length>1?a[0]+' '+a[a.length-1].charAt(0)+'.':a[0]};
  var mn=function(t){var a=t.split(':');return +a[0]*60+(+a[1])};
  var P=d.plan.filter(function(p){var u=U[p.uid];return u&&fJmeno(u)&&(!F.prf||(F.prf==='-'?!p.profese:p.profese===F.prf))});
  var PD={};P.forEach(function(p){(PD[p.den]=PD[p.den]||[]).push(p)});
  var dn=dnesS(),m=PMES.getMonth(),tedJe=dS(PMES)===dS(new Date(new Date().getFullYear(),new Date().getMonth(),1));
  var h='<div class="dh-bar">'+rezSeg('kal')+'</div><div class="dh-bar dh-nav"><button type="button" class="btn ic gh" data-kpos="-1" aria-label="Předchozí měsíc">‹</button><strong class="dh-mes">'+MES[m]+' '+PMES.getFullYear()+'</strong><button type="button" class="btn ic gh" data-kpos="1" aria-label="Další měsíc">›</button>'+
    (tedJe?'':'<button type="button" class="btn sm gh" data-kpos="0">Tento měsíc</button>')+'<span style="flex:1"></span>'+oznBtn(PLAN)+'<button type="button" class="btn sm pri" data-padd>+ Přidat směny</button>'+KKTisk.btn({kde:'kal'})+'</div>'+
    '<div class="dh-bar dh-bar2">'+filtrHtml({prf:PRF,lide:d.lide,bezJp:true})+'</div>';
  var bunky='';
  for(var i=0;i<N;i++){var x=posun(zac,i),s=dS(x),w=x.getDay(),L=(PD[s]||[]).slice().sort(function(a,c){return mn(a.od)-mn(c.od)||U[a.uid].jmeno.localeCompare(U[c.uid].jmeno,'cs')});
    var lidi={};L.forEach(function(p){lidi[p.uid]=1});var n=Object.keys(lidi).length;
    bunky+='<div class="dh-kd'+(x.getMonth()!==m?' mimo':'')+(w===0||w===6?' we':'')+(s===dn?' dn':'')+'"><button type="button" class="dh-kdh" data-kden="'+s+'" title="Přehled dne '+den(s)+'"><b>'+x.getDate()+'.</b>'+(x.getDate()===1||i===0?'<small>'+MES[x.getMonth()].slice(0,3)+'</small>':'')+'<span>'+(n?n+' '+skl(n,'člověk','lidé','lidí'):'')+'</span></button>'+
      (L.length?'<ul>'+L.map(function(p){var u=U[p.uid];return '<li><button type="button" class="dh-kp'+(p.profese?' p':'')+'" data-pl="'+p.id+'"'+(p.profese?' style="--pc:'+esc(p.barva)+'"':'')+' title="'+esc(u.jmeno+' · '+p.od+'–'+p.do+(p.profeseNazev?' · '+p.profeseNazev:'')+(p.pozn?' · '+p.pozn:''))+'"><i>'+kratce(p.od)+'–'+kratce(p.do)+'</i><b>'+esc(kratJm(u.jmeno))+'</b></button></li>'}).join('')+'</ul>':'')+'</div>'}
  h+=d.lide.length?'<section class="card dh-kalm"><div class="dh-kalh">'+['po','út','st','čt','pá','so','ne'].map(function(x){return '<span>'+x+'</span>'}).join('')+'</div><div class="dh-kalg">'+bunky+'</div></section>'+
    (PRF.length?'<p class="mut dh-leg">'+PRF.map(function(x){return '<span><i class="dh-prf" style="--pc:'+esc(x.barva)+'">'+esc(x.nazev)+'</i></span>'}).join('')+'<span>Klikněte na den pro celý přehled dne, na jméno pro úpravu směny.</span></p>':''):
    '<div class="card mut">Docházku zatím nikdo neeviduje. Zapněte ji u lidí v Nastavení → Docházka.</div>';
  b.innerHTML=h;
  b.onclick=function(e){var t=e.target.closest('button');if(!t)return;
    if(t.hasAttribute('data-sdilozn'))return sdilOzn(PLAN,null);
    if(t.dataset.rez){PREZ=t.dataset.rez;if(PREZ==='den'){var dd=dnesS();PDEN=dd.slice(0,7)===dS(PMES).slice(0,7)?dd:dS(PMES)}else{var dn2=new Date();PON=dn2.getFullYear()===PMES.getFullYear()&&dn2.getMonth()===PMES.getMonth()?pondeli(dn2):pondeli(PMES)}return kresli()}
    if(t.dataset.kpos!=null){var k=+t.dataset.kpos,dn3=new Date();PMES=k?new Date(PMES.getFullYear(),PMES.getMonth()+k,1):new Date(dn3.getFullYear(),dn3.getMonth(),1);return kresli()}
    if(t.dataset.kden){PREZ='den';PDEN=t.dataset.kden;return kresli()}
    if(t.hasAttribute('data-padd')){var dd2=dnesS();return planEditor(null,{den:dd2.slice(0,7)===dS(PMES).slice(0,7)?dd2:dS(PMES),bezDne:true})}
    if(t.dataset.tiskmenu!=null){var dnyK=[];for(var ik=0;ik<N;ik++){var xk=posun(zac,ik),wk=xk.getDay();dnyK.push({s:dS(xk),d:xk,we:wk===0||wk===6,dnes:dS(xk)===dnesS()})}return tiskMenuSmen(t,d,dnyK,true,MES[m]+' '+PMES.getFullYear())}
    if(t.dataset.pl){var p=d.plan.filter(function(x){return x.id===+t.dataset.pl})[0];if(p)planEditor(p,{})}}}
function smeny(b){if(PREZ==='den')return denPrehled(b);if(PREZ==='kal')return kalendar(b);if(!PON)PON=pondeli(new Date());if(!PMES){var t=new Date();PMES=new Date(t.getFullYear(),t.getMonth(),1)}
  var mes=PREZ==='mesic',zac=mes?PMES:PON,N=mes?new Date(PMES.getFullYear(),PMES.getMonth()+1,0).getDate():7,od=dS(zac);
  return get('doch_plan','&od='+od+'&dny='+N).then(function(d){PLAN=d;TOL=d.nast&&d.nast.tolerance!=null?+d.nast.tolerance:TOL;FK=function(b){smenyKresli(b,PLAN,mes,zac,N,od)};smenyKresli(b,d,mes,zac,N,od)}).catch(function(x){chyba(b,x)})}
function smenyKresli(b,d,mes,zac,N,od){
    var dny=[];for(var i=0;i<N;i++){var x=posun(zac,i),w=x.getDay();dny.push({s:dS(x),d:x,we:w===0||w===6,dnes:dS(x)===dnesS()})}
    var P={},R={};d.plan.forEach(function(p){(P[p.uid+'|'+p.den]=P[p.uid+'|'+p.den]||[]).push(p)});
    d.zaznamy.forEach(function(z){var k=z.uid+'|'+z.prichod.slice(0,10);(R[k]=R[k]||[]).push(z)});
    var kon=dny[N-1].d,celP=0,celR=0,sumD={};
    var VY=vytizeni(dny),vyMax=VY?Math.max.apply(null,dny.map(function(x){return VY[x.s].sk}).concat([1])):1;
    var C={},SP={},SR={};
    var PRF=d.profese||[],PM={};PRF.forEach(function(x){PM[x.id]=x});
    /* stav každé směny podle docházky (barva) */
    var ST={};d.plan.forEach(function(p){ST[p.id]=stavSm(p,(R[p.uid+'|'+p.den]||[]).map(function(z){return zMin(z,p.den)}),tedDen(p.den))});
    /* filtry: profese (jen směny té profese), úvazek, jméno, jen problémy */
    var fk0=F.prf?(F.prf==='-'?'':F.prf):null,probl={};
    d.plan.forEach(function(p){var k=ST[p.id].k;if((k==='ne'||k==='pozde')&&(fk0==null||(p.profese||'')===fk0))probl[p.uid]=1});
    /* hlídání: překryv, odpočinek, DPP (server) + málo lidí na profesi v den s velkým provozem (tady, z rezervací) */
    var KF=kfSeznam(d,dny,VY,PM),KI={},KU={},KD={},VD=volnoMapa(d.volno);
    KF.forEach(function(k){(k.ids||[]).forEach(function(i){(KI[i]=KI[i]||[]).push(k.text)});if(k.typ==='dpp')(KU[k.uid]=KU[k.uid]||[]).push(k.text);if(k.typ==='obsazeni')(KD[k.den]=KD[k.den]||[]).push(k.text);if(k.uid)probl[k.uid]=1});
    /* odznak Problémy: všechny problémy období v jednom seznamu (stav docházky, překryv, odpočinek, limit DPP, málo lidí) */
    var UJ={};d.lide.forEach(function(u){UJ[u.id]=u.jmeno});
    var PRS=[],prsV={},prsP=function(o){if(prsV[o.text])return;prsV[o.text]=1;PRS.push(o)};
    d.plan.forEach(function(p){var t=probStav(ST[p.id]);if(t&&UJ[p.uid])prsP({pl:p.id,den:p.den,text:UJ[p.uid]+' · '+den(p.den)+' '+p.od+'–'+p.do+': '+t.charAt(0).toLowerCase()+t.slice(1)})});
    KF.forEach(function(k){prsP({pl:(k.ids||[])[0]||null,den:k.den||'',text:k.text})});
    if(!mes){var TM={};d.plan.forEach(function(p){TM[p.uid]=(TM[p.uid]||0)+p.min});
      d.lide.forEach(function(u){var m=TM[u.id];if(!m)return;var h=m/60,hh=(Math.round(h*10)/10).toString().replace('.',',');
        if(h>48)prsP({pl:null,den:'',text:u.jmeno+': '+hh+' h v týdnu – nad 48 h (limit zákoníku práce)'});
        else if(h>40&&u.uvazek==='HPP')prsP({pl:null,den:'',text:u.jmeno+': '+hh+' h v týdnu – přesčas nad 40 h'})})}
    PRS.sort(function(a,c){return String(a.den||'9').localeCompare(String(c.den||'9'))});
    PROB={};PROBS={};d.plan.forEach(function(p){var a=[],t=probStav(ST[p.id]);if(t)a.push(t);if(t||(KI[p.id]||[]).length)PROBS[p.id]=1;a=a.concat(KI[p.id]||[],KU[p.uid]||[],KD[p.den]&&(!p.profese||KD[p.den].some(function(x){return PM[p.profese]&&x.indexOf(PM[p.profese].nazev)>=0}))?KD[p.den]:[]);if(a.length)PROB[p.id]=a});
    var Ls=d.lide.filter(function(u){return fJmeno(u)&&(fk0==null||d.plan.some(function(p){return p.uid===u.id&&(p.profese||'')===fk0}))&&(!F.jp||d.plan.some(function(p){return p.uid===u.id&&PROBS[p.id]&&(fk0==null||(p.profese||'')===fk0)}))});
    d.plan.forEach(function(p){if(fk0==null||(p.profese||'')===fk0)sumD[p.den]=(sumD[p.den]||0)+1});
    /* jeden řádek člověk × dny. fk = jen směny této profese (seskupení podle profese – profese patří ke směně, ne k člověku), null = všechny směny */
    var radekOs=function(u,fk){var sp=0,sr=0;
      var td=dny.map(function(x){var k=u.id+'|'+x.s,pp=(P[k]||[]).filter(function(p){return (fk==null||(p.profese||'')===fk)&&(!F.jp||PROBS[p.id])}),rr=(fk==null||pp.length)&&(!F.jp||pp.length)?(R[k]||[]):[];
        pp.forEach(function(p){sp+=p.min});rr.forEach(function(z){if(z.pocita||(!z.odchod&&z.stav==='ok'))sr+=z.min});
        var vo=VD[k];
        var t='<td class="'+(x.we?'we ':'')+(x.dnes?'dn':'')+(pp.length||rr.length||vo?'':' e')+(vo?' vol':'')+'"><div class="dh-sc">'+(vo&&(fk==null||fk===fk0)?volnoChip(vo,mes):'')+pp.map(function(p){var s=ST[p.id],kf=KI[p.id],vy=(d.vymeny||{})[p.id];return '<button type="button" class="dh-ch st-'+s.k+(p.profese?' dh-chp':'')+(kf?' kf':'')+(vy?' vym':'')+'" data-pl="'+p.id+'"'+(p.profese?' style="--pc:'+esc(p.barva)+'"':'')+' title="'+esc(p.od+'–'+p.do+(p.poznamka?' · '+p.poznamka:'')+' · '+s.t+(vy?'\n⇄ '+(vy.stav==='prevzato'?'Výměna: převezme '+vy.komu+' – schvalte v Ke schválení':'Nabízí k výměně'):'')+(kf?'\n⚠ '+kf.join('\n⚠ '):''))+'">'+(kf?'<i class="dh-kfi" aria-label="Pozor">!</i>':'')+(vy?'<i class="dh-vymi" aria-label="'+(vy.stav==='prevzato'?'Výměna čeká na schválení':'Nabízí k výměně')+'">⇄</i>':'')+'<b>'+kratce(p.od)+'–'+kratce(p.do)+'</b>'+(!mes&&p.poznamka?'<small>'+esc(p.poznamka)+'</small>':'')+'</button>'}).join('')+
          (rr.length?'<span class="dh-sk" title="Skutečnost z docházky">'+rr.map(function(z){return mes?'✓ '+hd(z.min):cas(z.prichod)+'–'+(z.odchod?cas(z.odchod):'…')}).join(', ')+'</span>':'')+
          '<button type="button" class="dh-pl" data-add="'+esc(u.id)+'|'+x.s+'|'+esc(fk||'')+'" aria-label="Přidat směnu: '+esc(u.jmeno)+', '+den(x.s)+(fk&&PM[fk]?', '+esc(PM[fk].nazev):'')+'"><i class="dh-plx" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" fill="none"/></svg></i>'+(mes?'':'<span class="dh-plt"> Přidat směnu</span>')+'</button></div></td>';
        if(fk===fk0)C[k]=t;return t}).join('');
      return {sp:sp,sr:sr,h:'<tr><th class="dh-jm" scope="row"><span class="dh-jm2">'+avatar(u,'dh-av sm')+'<span><b>'+esc(u.jmeno)+'</b><small>'+esc(u.uvazek||'')+(KU[u.id]?' <i class="dh-kfb" title="'+esc(KU[u.id].join('\n'))+'">přes limit</i>':'')+'</small></span></span></th>'+td+'<td class="dh-s">'+hd(sp)+' h<small class="dh-sr">'+hd(sr)+' h odprac.</small></td></tr>'}};
    var rows='';
    Ls.forEach(function(u){var r=radekOs(u,fk0);celP+=r.sp;celR+=r.sr;SP[u.id]=r.sp;SR[u.id]=r.sr;if(RAZ!=='profese')rows+=r.h});
    /* podle profese: pod nadpisem profese ti, kdo v období mají aspoň jednu směnu té profese, a jen tyto směny – člověk může být pod více profesemi */
    if(RAZ==='profese'){var klice=PRF.map(function(x){return x.id});if(d.plan.some(function(p){return !p.profese}))klice.push('');if(fk0!=null)klice=klice.filter(function(k){return k===fk0});
      klice.forEach(function(k){var Sm=d.plan.filter(function(p){return (p.profese||'')===k}),U={},gm=0;Sm.forEach(function(p){U[p.uid]=1;gm+=p.min});
        var G=Ls.filter(function(u){return U[u.id]});if(!G.length)return;var px=PM[k];
        rows+='<tr class="dh-grp"><th class="dh-jm" scope="row">'+(px?'<i class="dh-prf" style="--pc:'+esc(px.barva)+'">'+esc(px.nazev)+'</i>':'<i class="dh-prf">Bez profese</i>')+'<small>'+G.length+' '+skl(G.length,'člověk','lidé','lidí')+' · '+Sm.length+' '+skl(Sm.length,'směna','směny','směn')+' · '+hd(gm)+' h</small></th><td colspan="'+(N+1)+'"></td></tr>'+
          G.map(function(u){return radekOs(u,k).h}).join('')})}
    var titul=mes?MES[PMES.getMonth()]+' '+PMES.getFullYear():PON.getDate()+'. '+(PON.getMonth()+1)+'. – '+kon.getDate()+'. '+(kon.getMonth()+1)+'. '+kon.getFullYear();
    var tedJe=mes?dS(PMES)===dS(new Date(new Date().getFullYear(),new Date().getMonth(),1)):dS(PON)===dS(pondeli(new Date()));
    var h='<div class="dh-bar"><div class="seg" role="group" aria-label="Zobrazení rozpisu"><button type="button" data-rez="den" aria-pressed="false">Den</button><button type="button" data-rez="tyden" aria-pressed="'+!mes+'">Týden</button><button type="button" data-rez="mesic" aria-pressed="'+mes+'">Měsíc</button><button type="button" data-rez="kal" aria-pressed="false">Kalendář</button></div>'+
      '<div class="seg" role="group" aria-label="Rozložení rozpisu"><button type="button" data-osy="lide" aria-pressed="'+(OSY==='lide')+'" title="Lidé v řádcích, dny ve sloupcích">Lidé v řádcích</button><button type="button" data-osy="dny" aria-pressed="'+(OSY==='dny')+'" title="Dny v řádcích, lidé ve sloupcích">Dny v řádcích</button></div>'+
      (OSY==='dny'?'':'<div class="seg" role="group" aria-label="Řazení lidí"><button type="button" data-raz="jmeno" aria-pressed="'+(RAZ!=='profese')+'">Podle jména</button><button type="button" data-raz="profese" aria-pressed="'+(RAZ==='profese')+'">Podle profese</button></div>')+
      '</div><div class="dh-bar dh-nav">'+'<button type="button" class="btn ic gh" data-pos="-1" aria-label="'+(mes?'Předchozí měsíc':'Předchozí týden')+'">‹</button><strong class="dh-mes">'+titul+'</strong><button type="button" class="btn ic gh" data-pos="1" aria-label="'+(mes?'Další měsíc':'Další týden')+'">›</button>'+
      (tedJe?'':'<button type="button" class="btn sm gh" data-pos="0">'+(mes?'Tento měsíc':'Tento týden')+'</button>')+'<span style="flex:1"></span>'+
      (mes?'':'<button type="button" class="btn sm" data-kopv>Kopírovat týden…</button><button type="button" class="btn sm" data-smv>Smazat směny…</button>')+oznBtn(d)+'<button type="button" class="btn sm pri" data-padd>+ Přidat směny</button>'+KKTisk.btn({kde:'smeny'})+'</div>'+
      '<div class="dh-bar dh-bar2">'+filtrHtml({prf:PRF,lide:d.lide})+'<span style="flex:1"></span>'+stLeg+'<button type="button" class="dh-dppo'+(PRS.length?' w':'')+'" data-dppo aria-expanded="'+DPPO+'">'+(PRS.length?'Problémy <b>'+PRS.length+'</b>':'Bez problémů')+'<i aria-hidden="true">'+(DPPO?'▴':'▾')+'</i></button></div>';
    var dppP=dppHtml(d.dpp,d.nast,d.rok,d.mes);
    h+='<div class="dh-dppw"'+(DPPO?'':' hidden')+'><section class="card dh-prs"><div class="dh-dpph"><h2>Problémy '+(mes?'v měsíci':'v týdnu')+'</h2>'+(ja().role==='admin'?'<a href="#rez_nastaveni/doch" class="btn sm gh" data-tab-go="nastaveni">Nastavit hlídání</a>':'')+'</div>'+
      (PRS.length?'<ul class="dh-prsl">'+PRS.map(function(x){return '<li>'+(x.pl?'<button type="button" class="lnk" data-pl="'+x.pl+'">'+esc(x.text)+'</button>':'<span>'+esc(x.text)+'</span>')+'</li>'}).join('')+'</ul>':'<p class="mut" style="margin:0">V tomto období nic k řešení.</p>')+'</section>'+(dppP||'')+'</div>';
    if(!d.plan.length&&d.lide.length)h+='<div class="card dh-empty"><b>'+(mes?'Na tento měsíc':'Na tento týden')+' zatím není nic naplánováno.</b><span>Klikněte do buňky u člověka a dne, nebo přidejte víc směn najednou'+(mes?'':', případně zkopírujte minulý týden')+'.</span><span class="row">'+(mes?'':'<button type="button" class="btn sm" data-kopie>Zkopírovat minulý týden</button>')+oznBtn(d)+'<button type="button" class="btn sm pri" data-padd>+ Přidat směny</button></span></div>';
    var prazdnyF=d.lide.length&&!Ls.length;
    var smTxt=function(n){return n?n+' '+(n===1?'směna':n<5?'směny':'směn'):'—'};
    var vyTd=function(x,txt){var v=VY[x.s],t=vyTxt(v),st=v.sk?Math.min(4,Math.ceil(v.sk/vyMax*4)):0;
      return '<td class="dh-vyo '+(x.we?'we ':'')+(x.dnes?'dn ':'')+'vy'+st+'" title="'+esc(t||'Nic z rezervací')+'">'+(v.sk?'<span class="dh-vyc">'+(v.p?'<i>'+v.p+' '+skl(v.p,'příjezd','příjezdy','příjezdů')+'</i>':'')+(v.o?'<i>'+v.o+' '+skl(v.o,'odjezd','odjezdy','odjezdů')+'</i>':'')+(v.l?'<i>'+v.l+' '+skl(v.l,'loď','lodě','lodí')+'</i>':'')+(v.j?'<i>'+v.j+' '+skl(v.j,'jízda','jízdy','jízd')+'</i>':'')+'</span>':'<span class="mut">—</span>')+'</td>'};
    /* dny v řádcích, lidé ve sloupcích: sloupec dne a provozu drží vlevo, lidé se při větším počtu posouvají do strany */
    var tabDny=function(){return '<section class="card dh-tw"><div class="tw-wrap"><table class="dh-t dh-pt dh-pto'+(mes?' dh-ptm':'')+'"><thead><tr><th class="dh-jm dh-dno" scope="col">Den</th>'+(VY?'<th class="dh-vyo" scope="col">Provoz podle rezervací<small>příjezdy · lodě · jízdy</small></th>':'')+
      Ls.map(function(u){return '<th scope="col" class="dh-oso"><span class="dh-jm2">'+avatar(u,'dh-av sm')+'<span><b>'+esc(u.jmeno)+'</b><small>'+esc(u.uvazek||'')+'</small></span></span></th>'}).join('')+'</tr></thead><tbody>'+
      dny.map(function(x){return '<tr class="'+(x.we?'we ':'')+(x.dnes?'dn':'')+'"><th scope="row" class="dh-jm dh-dno'+(x.we?' we':'')+(x.dnes?' dn':'')+(KD[x.s]?' kfd':'')+'"'+(KD[x.s]?' title="'+esc('⚠ '+KD[x.s].join('\n⚠ '))+'"':'')+'><b>'+DNK[x.d.getDay()]+' '+x.d.getDate()+'. '+(x.d.getMonth()+1)+'.</b><small>'+smTxt(sumD[x.s])+'</small></th>'+(VY?vyTd(x):'')+Ls.map(function(u){return C[u.id+'|'+x.s]}).join('')+'</tr>'}).join('')+
      '<tr class="dh-cel"><th class="dh-jm dh-dno" scope="row">Plán</th>'+(VY?'<td class="dh-vyo dh-s">Celkem '+hd(celP)+' h<small class="dh-sr">'+hd(celR)+' h odprac.</small></td>':'')+Ls.map(function(u){return '<td class="dh-s">'+hd(SP[u.id])+' h<small class="dh-sr">'+hd(SR[u.id])+' h odprac.</small></td>'}).join('')+'</tr></tbody></table></div></section>'};
    h+=prazdnyF?bezVysl:d.lide.length&&OSY==='dny'?tabDny()+
      '<p class="mut dh-leg"><span><i class="dh-lch">'+(mes?'7–15':'8:00–16:00')+'</i> naplánovaná směna (klikněte pro úpravu)</span><span><i class="dh-lsk">'+(mes?'✓ 8,0':'7:56–16:04')+'</i> skutečně odpracováno podle docházky</span><span>Směnu přesunete přetažením myší, s klávesou Ctrl ji zkopírujete.</span><span>Při více lidech posuňte tabulku do strany.</span></p>':
      d.lide.length?'<section class="card dh-tw"><div class="tw-wrap"><table class="dh-t dh-pt'+(mes?' dh-ptm':'')+'"><thead><tr><th class="dh-jm" scope="col">Osoba</th>'+dny.map(function(x){return '<th scope="col" class="'+(x.we?'we':'')+(x.dnes?' dn':'')+(KD[x.s]?' kfd':'')+'"'+(KD[x.s]?' title="'+esc('⚠ '+KD[x.s].join('\n⚠ '))+'"':'')+'>'+(mes?x.d.getDate()+'<small>'+DNK[x.d.getDay()]+'</small>':DNK[x.d.getDay()]+' '+x.d.getDate()+'. '+(x.d.getMonth()+1)+'.<small>'+(sumD[x.s]?sumD[x.s]+' '+(sumD[x.s]===1?'směna':sumD[x.s]<5?'směny':'směn'):'—')+'</small>')+'</th>'}).join('')+'<th class="dh-s" scope="col">Plán</th></tr></thead><tbody>'+(VY?'<tr class="dh-vy"><th class="dh-jm" scope="row">Provoz podle rezervací<small>příjezdy · lodě · jízdy</small></th>'+dny.map(function(x){var v=VY[x.s],t=vyTxt(v),st=v.sk?Math.min(4,Math.ceil(v.sk/vyMax*4)):0;
        return '<td class="'+(x.we?'we ':'')+(x.dnes?'dn ':'')+'vy'+st+'" title="'+esc(t||'Nic z rezervací')+'">'+(v.sk?(mes?'<span class="dh-vyc">'+(v.p?'<i>P '+v.p+'</i>':'')+(v.l?'<i>L '+v.l+'</i>':'')+(v.j?'<i>J '+v.j+'</i>':'')+'</span>':'<span class="dh-vyc">'+(v.p?'<i>'+v.p+' '+skl(v.p,'příjezd','příjezdy','příjezdů')+'</i>':'')+(v.o?'<i>'+v.o+' '+skl(v.o,'odjezd','odjezdy','odjezdů')+'</i>':'')+(v.l?'<i>'+v.l+' '+skl(v.l,'loď','lodě','lodí')+'</i>':'')+(v.j?'<i>'+v.j+' '+skl(v.j,'jízda','jízdy','jízd')+'</i>':'')+'</span>'):'<span class="mut">—</span>')+'</td>'}).join('')+'<td class="dh-s"></td></tr>':'')+rows+
      '<tr class="dh-cel"><th class="dh-jm" scope="row">Celkem</th>'+dny.map(function(x){return '<td>'+(mes&&sumD[x.s]?sumD[x.s]:'')+'</td>'}).join('')+'<td class="dh-s">'+hd(celP)+' h<small class="dh-sr">'+hd(celR)+' h odprac.</small></td></tr></tbody></table></div></section>'+
      '<p class="mut dh-leg"><span><i class="dh-lch">'+(mes?'7–15':'8:00–16:00')+'</i> naplánovaná směna (klikněte pro úpravu)</span><span><i class="dh-lsk">'+(mes?'✓ 8,0':'7:56–16:04')+'</i> skutečně odpracováno podle docházky</span><span>Směnu přesunete přetažením myší, s klávesou Ctrl ji zkopírujete.</span><span>Obsluha vidí svůj rozpis v aplikaci.</span>'+(VY&&mes?'<span><i class="dh-lch">P L J</i> příjezdy ubytování · lodě k výdeji · jízdy dopravy (aut)</span>':'')+'</p>':
      '<div class="card mut">Docházku zatím nikdo neeviduje. Zapněte ji u lidí v Nastavení → Docházka.</div>';
    b.innerHTML=h;
    tahni(b);
    b.onclick=function(e){if(b._tah&&Date.now()-b._tah<400)return;var g=e.target.closest('[data-tab-go]');if(g){e.preventDefault();tabGo(g.dataset.tabGo);return}var t=e.target.closest('button');if(!t)return;
      if(t.hasAttribute('data-dppo')){DPPO=!DPPO;var w=$('.dh-dppw',b);if(w)w.hidden=!DPPO;t.setAttribute('aria-expanded',DPPO);$('i',t).textContent=DPPO?'▴':'▾';return}
      if(t.dataset.osy){OSY=t.dataset.osy;try{localStorage.setItem('kk_doch_osy',OSY)}catch(e){}return kresli()}
      if(t.dataset.raz){RAZ=t.dataset.raz;try{localStorage.setItem('kk_doch_raz',RAZ)}catch(e){}return kresli()}
      if(t.dataset.rez==='den'){var dd0=dnesS();PREZ='den';PDEN=dd0>=od&&dd0<=dS(kon)?dd0:od;return kresli()}
      if(t.dataset.rez){PREZ=t.dataset.rez;if(PREZ==='kal'){if(!mes){var c4=posun(PON,3);PMES=new Date(c4.getFullYear(),c4.getMonth(),1)}return kresli()}if(PREZ==='mesic')PMES=new Date(PON.getFullYear(),PON.getMonth(),1);else{var dn=new Date();PON=dn.getFullYear()===PMES.getFullYear()&&dn.getMonth()===PMES.getMonth()?pondeli(dn):pondeli(PMES)}return kresli()}
      if(t.dataset.pos!=null){var n=+t.dataset.pos,dn2=new Date();
        if(mes)PMES=n?new Date(PMES.getFullYear(),PMES.getMonth()+n,1):new Date(dn2.getFullYear(),dn2.getMonth(),1);else PON=n?posun(PON,7*n):pondeli(dn2);return kresli()}
      if(t.dataset.tiskmenu!=null)return tiskMenuSmen(t,d,dny,mes,titul);
      if(t.hasAttribute('data-sdilozn'))return sdilOzn(d,function(b,zav){tiskMenuSmen(b,d,dny,mes,titul,zav)});
      if(t.hasAttribute('data-padd')){var dd=dnesS();return planEditor(null,{den:dd>=od&&dd<=dS(kon)?dd:od,bezDne:true})}
      if(t.dataset.add){var a=t.dataset.add.split('|');return rychle(t,a[0],a[1],a[2]||'')}
      if(t.dataset.vol){var vv=(d.volno||[]).filter(function(x){return x.id===+t.dataset.vol})[0];if(vv)return volnoOkno(vv)}
      if(t.dataset.pl){var p=d.plan.filter(function(x){return x.id===+t.dataset.pl})[0];if(p)planEditor(p,{})}
      if(t.hasAttribute('data-kopv'))return kopieVolba();
      if(t.hasAttribute('data-smv'))return smazVolba();
      if(t.hasAttribute('data-kopie')){var z=posun(PON,-7);
        A.ptej('Zkopírovat rozpis z týdne '+z.getDate()+'. '+(z.getMonth()+1)+'. – '+posun(z,6).getDate()+'. '+(posun(z,6).getMonth()+1)+'. do tohoto týdne?\n\nSměny, které tu už jsou, se nezdvojí.',{ok:'Zkopírovat'}).then(function(ok){if(!ok)return;
          post('doch_plan_kopie',{z:dS(z),na:od}).then(function(r){if(r.pocet)zaznamPlan('Zkopírován rozpis směn z týdne '+z.getDate()+'. '+(z.getMonth()+1)+'. do týdne '+PON.getDate()+'. '+(PON.getMonth()+1)+'. ('+r.pocet+' směn)');A.toast(r.pocet?'Zkopírováno směn: '+r.pocet+'.':'Minulý týden nemá nic nového ke zkopírování.');kresli()}).catch(function(x){A.toast(x.message,1)})})}};
}

/* ----- přehled jednoho dne: kdo jde na směnu, od–do, hodiny; podle profese (se součty), času nebo jména ----- */
function denPrehled(b){if(!PDEN)PDEN=dnesS();
  return get('doch_plan','&od='+PDEN+'&dny=1').then(function(d){PLAN=d;TOL=d.nast&&d.nast.tolerance!=null?+d.nast.tolerance:TOL;FK=function(b){denKresli(b,PLAN)};denKresli(b,d)}).catch(function(x){chyba(b,x)})}
function denKresli(b,d){
    var PRF=d.profese||[],PI={},PM={},U={},Rz={};PRF.forEach(function(x,i){PI[x.id]=i;PM[x.id]=x});d.lide.forEach(function(u){U[u.id]=u});
    d.zaznamy.forEach(function(z){if(z.prichod.slice(0,10)===PDEN)(Rz[z.uid]=Rz[z.uid]||[]).push(z)});
    var mnt=function(t){var a=t.split(':');return +a[0]*60+(+a[1])},raz=RAZ;
    var ST={};d.plan.forEach(function(p){ST[p.id]=stavSm(p,(Rz[p.uid]||[]).map(function(z){return zMin(z,PDEN)}),tedDen(PDEN))});
    PROB={};PROBS={};d.plan.forEach(function(p){var a=[],t=probStav(ST[p.id]);if(t)a.push(t);if(t)PROBS[p.id]=1;(d.konflikty||[]).forEach(function(k){if((k.ids||[]).indexOf(p.id)>=0)PROBS[p.id]=1;if((k.ids||[]).indexOf(p.id)>=0||(k.typ==='dpp'&&k.uid===p.uid))a.push(k.text)});if(a.length)PROB[p.id]=a});
    var P0=d.plan.filter(function(p){return p.den===PDEN&&U[p.uid]});
    var P=P0.filter(function(p){var k=ST[p.id].k;return fJmeno(U[p.uid])&&(!F.prf||(F.prf==='-'?!p.profese:p.profese===F.prf))&&(!F.jp||PROBS[p.id])});
    var ip=function(p){return p.profese&&PI[p.profese]!=null?PI[p.profese]:999};
    P.sort(function(a,c){return (raz==='profese'?ip(a)-ip(c):0)||(raz==='cas'?mnt(a.od)-mnt(c.od):0)||U[a.uid].jmeno.localeCompare(U[c.uid].jmeno,'cs')||mnt(a.od)-mnt(c.od)});
    var G=[];if(raz==='profese')P.forEach(function(p){var k=p.profese||'';if(!G.length||G[G.length-1].k!==k)G.push({k:k,L:[]});G[G.length-1].L.push(p)});else G=[{k:null,L:P}];
    var cel=0,lidi={};P.forEach(function(p){cel+=p.min;lidi[p.uid]=1});var nL=Object.keys(lidi).length;
    var skut=function(uid){return (Rz[uid]||[]).map(function(z){return cas(z.prichod)+'–'+(z.odchod?cas(z.odchod):'…')}).join(', ')};
    var dt=new Date(+PDEN.slice(0,4),+PDEN.slice(5,7)-1,+PDEN.slice(8,10)),titul=DNK[dt.getDay()]+' '+dt.getDate()+'. '+(dt.getMonth()+1)+'. '+dt.getFullYear();
    var gHd=function(g){var m=0;g.L.forEach(function(p){m+=p.min});var px=PM[g.k];return '<tr class="dh-dg"><th colspan="3">'+(px?'<i class="dh-prf" style="--pc:'+esc(px.barva)+'">'+esc(px.nazev)+'</i>':'<i class="dh-prf">Bez profese</i>')+' <small>'+g.L.length+' '+skl(g.L.length,'směna','směny','směn')+'</small></th><th class="n">'+hd(m)+' h</th><th colspan="2"></th></tr>'};
    var radek=function(p){var u=U[p.uid],sk=skut(p.uid),s=ST[p.id];return '<tr data-pl="'+p.id+'" tabindex="0" class="st-'+s.k+'"><td><span class="dh-jm2">'+avatar(u,'dh-av sm')+'<span><b>'+esc(u.jmeno)+'</b><small>'+esc(u.uvazek||'')+'</small></span></span></td><td>'+(prfStit(p)||'<span class="mut">—</span>')+(p.pozn?'<small class="dh-dpz">'+esc(p.pozn)+'</small>':'')+'</td><td class="n"><b>'+p.od+' – '+p.do+'</b></td><td class="n">'+hd(p.min)+' h</td><td class="n'+(sk?'':' mut')+'">'+(sk?esc(sk):'—')+'</td><td><span class="dh-st st-'+s.k+'">'+esc(s.t)+'</span></td></tr>'};
    var h='<div class="dh-bar"><div class="seg" role="group" aria-label="Zobrazení rozpisu"><button type="button" data-rez="den" aria-pressed="true">Den</button><button type="button" data-rez="tyden" aria-pressed="false">Týden</button><button type="button" data-rez="mesic" aria-pressed="false">Měsíc</button><button type="button" data-rez="kal" aria-pressed="false">Kalendář</button></div>'+
      '<div class="seg" role="group" aria-label="Řazení"><button type="button" data-raz="profese" aria-pressed="'+(raz==='profese')+'">Podle profese</button><button type="button" data-raz="cas" aria-pressed="'+(raz==='cas')+'">Podle času</button><button type="button" data-raz="jmeno" aria-pressed="'+(raz==='jmeno')+'">Podle jména</button></div>'+
      '</div><div class="dh-bar dh-nav"><button type="button" class="btn ic gh" data-dpos="-1" aria-label="Předchozí den">‹</button><strong class="dh-mes">'+titul+'</strong><button type="button" class="btn ic gh" data-dpos="1" aria-label="Další den">›</button>'+
      (PDEN===dnesS()?'':'<button type="button" class="btn sm gh" data-dpos="0">Dnes</button>')+'<span style="flex:1"></span>'+
      oznBtn(PLAN)+'<button type="button" class="btn sm pri" data-padd>+ Přidat směny</button>'+KKTisk.btn({kde:'den'})+'</div>'+
      '<div class="dh-bar dh-bar2">'+filtrHtml({prf:PRF,lide:d.lide})+'<span style="flex:1"></span>'+stLeg+'</div>';
    h+=P0.length&&!P.length?bezVysl:P.length?'<p class="mut dh-dsum"><b>'+nL+'</b> '+skl(nL,'člověk','lidé','lidí')+' · <b>'+P.length+'</b> '+skl(P.length,'směna','směny','směn')+' · celkem <b>'+hd(cel)+' h</b></p>'+
      '<section class="card dh-tw"><div class="tw-wrap"><table class="ct dh-den"><thead><tr><th>Kdo</th><th>Profese</th><th class="n">Od – do</th><th class="n">Hodin</th><th class="n">Skutečně</th><th>Stav</th></tr></thead><tbody>'+
      G.map(function(g){return (raz==='profese'?gHd(g):'')+g.L.map(radek).join('')}).join('')+
      '</tbody><tfoot><tr><th colspan="3">Celkem · '+nL+' '+skl(nL,'člověk','lidé','lidí')+'</th><th class="n">'+hd(cel)+' h</th><th colspan="2"></th></tr></tfoot></table></div></section><p class="mut dh-leg"><span>Kliknutím na řádek směnu upravíte.</span><span>Skutečně = příchod a odchod podle docházky.</span></p>':
      '<div class="card dh-empty"><b>Na tento den není v rozpisu nikdo.</b><span>Přidejte směny pro jednoho nebo víc lidí najednou.</span><span class="row"><button type="button" class="btn sm pri" data-padd>+ Přidat směny</button></span></div>';
    b.innerHTML=h;
    var otevri=function(tr){var p=P.filter(function(x){return x.id===+tr.dataset.pl})[0];if(p)planEditor(p,{})};
    b.onkeydown=function(e){var tr=e.target.closest&&e.target.closest('tr[data-pl]');if(tr&&(e.key==='Enter'||e.key===' ')){e.preventDefault();otevri(tr)}};
    b.onclick=function(e){var g=e.target.closest('[data-tab-go]');if(g){e.preventDefault();tabGo(g.dataset.tabGo);return}var tr=e.target.closest('tr[data-pl]');if(tr)return otevri(tr);var t=e.target.closest('button');if(!t)return;
      if(t.dataset.raz){RAZ=t.dataset.raz;try{localStorage.setItem('kk_doch_raz',RAZ)}catch(x){}return kresli()}
      if(t.hasAttribute('data-sdilozn'))return sdilOzn(PLAN,null);
      if(t.dataset.rez){if(t.dataset.rez==='den')return;PREZ=t.dataset.rez;PON=pondeli(dt);PMES=new Date(dt.getFullYear(),dt.getMonth(),1);return kresli()}
      if(t.dataset.dpos!=null){var n=+t.dataset.dpos;PDEN=n?dS(posun(dt,n)):dnesS();return kresli()}
      if(t.hasAttribute('data-padd'))return planEditor(null,{den:PDEN});
      if(t.dataset.tiskmenu!=null)return KKTisk.otevri(t,{nadpis:'Tisk a export',pod:'Směny · '+titul,polozky:[{t:'Rozpis dne',p:'Kdo kdy slouží'+(skut?', s příchody a odchody':'')+' – '+nL+' '+skl(nL,'člověk','lidé','lidí'),akce:function(){tiskDne(P,U,PM,G,raz,titul,skut,cel,nL)}}]})};
}
function tiskDne(P,U,PM,G,raz,titul,skut,cel,nL){var tk=document.getElementById('tisk');if(!tk){tk=document.createElement('div');tk.id='tisk';document.body.appendChild(tk)}
  var jm=function(u){return esc(u.jmeno)};
  tk.innerHTML='<style>@page{size:A4 portrait;margin:14mm}</style><section class="tk-os"><h1>Směny · '+esc(titul)+'</h1><p class="tk-pat">Kemp Krumlov · vytištěno '+new Date().toLocaleString('cs-CZ')+'</p>'+
    '<table><thead><tr><th>Kdo</th><th>Profese</th><th>Od – do</th><th>Hodin</th></tr></thead><tbody>'+
    G.map(function(g){var m=0;g.L.forEach(function(p){m+=p.min});return (raz==='profese'?'<tr class="tk-g"><th colspan="3">'+esc(PM[g.k]?PM[g.k].nazev:'Bez profese')+' ('+g.L.length+')</th><th>'+hd(m)+' h</th></tr>':'')+
      g.L.map(function(p){return '<tr><td><b>'+jm(U[p.uid])+'</b></td><td>'+esc(p.poznamka||'')+'</td><td>'+p.od+' – '+p.do+'</td><td>'+hd(p.min)+'</td></tr>'}).join('')}).join('')+
    '</tbody></table><p class="tk-sum"><b>Celkem '+nL+' '+skl(nL,'člověk','lidé','lidí')+' · '+P.length+' '+skl(P.length,'směna','směny','směn')+' · '+hd(cel)+' h</b></p></section>';
  print()}

/* ----- sdílení rozpisu s týmem: odkazy bez přihlášení (osobní = jen vlastní směny, týmový = bez citlivých údajů) ----- */
/* ----- upozornění na změny rozpisu: náhled po lidech, poslat e-mail, nebo jen označit jako oznámené ----- */
var KANAL={email:'e-mail',ne:'neposílat'};
/* tlačítko Oznámit změny – v Týdnu, Měsíci, Dni i Kalendáři */
function oznBtn(d){var n=d&&d.oznamit;return '<button type="button" class="btn sm'+(n?' dh-oznb':'')+'" data-sdilozn title="Poslat lidem e-mailem změny v jejich směnách a sdílet rozpis odkazem">Sdílet a oznámit'+(n?' <b>'+n+'</b>':'')+'</button>'}
/* Sdílet a oznámit: jedno okno, jeden postup – 1) komu, 2) co poslat (změny / osobní odkaz / odkaz celého týmu), 3) Odeslat. Správa odkazů je dole sbalená. */
function sdilOzn(d,tisk){var dl=document.createElement('dialog');dl.className='dlg dh-dlg dh-sd';dl.setAttribute('aria-labelledby','dhsd');
  var L=d.lide.filter(function(u){return u.aktivni}),O=[],jm={},Z={},KONT={},info={},SEL={},MODE='',pos=false,vysl='',zm=false;d.lide.forEach(function(u){jm[u.id]=u.jmeno});
  var base=location.origin+location.pathname.replace(/admin\/.*$/,'dochazka/rozpis.html');
  var url=function(tk){return base+'?t='+tk};
  var nZm=function(z){return z?z.zmeneno.length+z.pridano.length+z.zruseno.length:0};
  var email=function(u){return MODE==='zmeny'?(Z[u.id]?Z[u.id].email:''):KONT[u.id]||''};
  var duvod=function(u){if(MODE==='zmeny'){var z=Z[u.id];if(!z)return 'bez změn';if(z.email)return z.email;return z.kanal==='ne'?'nechce upozornění':'chybí e-mail (doplňte v Uživatelé)'}return KONT[u.id]||'chybí e-mail (doplňte v Uživatelé)'};
  var smi=function(){return L.filter(function(u){return SEL[u.id]&&email(u)})};
  var pocet=function(){return L.filter(function(u){return email(u)}).length};
  var radek=function(o,nadpis,pod,uid){return '<li><span><b>'+nadpis+'</b><small>'+pod+'</small></span>'+(o?'<input class="inp dh-sdu" readonly value="'+esc(url(o.token))+'" aria-label="Odkaz: '+esc(nadpis)+'"><span class="dh-sdb"><button type="button" class="btn sm" data-kop="'+o.id+'">Kopírovat</button><a class="btn sm gh" href="'+esc(url(o.token))+'" target="_blank" rel="noopener">Otevřít</a><button type="button" class="btn sm gh dan" data-zrus="'+o.id+'">Zrušit</button></span>':'<span class="dh-sdb"><button type="button" class="btn sm" data-novy="'+esc(uid)+'">Vytvořit odkaz</button></span>')+'</li>'};
  var odkazy=function(){var T=O.filter(function(o){return !o.uid})[0],P={};O.forEach(function(o){if(o.uid)P[o.uid]=o});var bez=L.filter(function(u){return !P[u.id]}).length;
    return '<p class="mut">Odkaz funguje bez přihlášení a jen pro čtení. Zrušený odkaz hned přestane fungovat. Bez PINů, mezd a odpracované docházky.</p><ul class="dh-sdl">'+radek(T,'Celý tým','2 týdny dopředu, jde listovat','')+'</ul>'+
      '<div class="dh-sdh"><h3>Osobní odkazy</h3>'+(bez?'<button type="button" class="btn sm" data-vsem>Vytvořit všem ('+bez+')</button>':'')+'</div><p class="mut">Každý vidí jen svoje směny (i s poznámkou).</p>'+
      '<ul class="dh-sdl">'+L.filter(function(u){return u.eviduje}).map(function(u){var o=P[u.id];return radek(o,esc(u.jmeno),o&&o.posledni?'naposledy otevřeno '+esc(den(o.posledni)+' '+cas(o.posledni)):o?'zatím neotevřeno':'bez odkazu',u.id)}).join('')+'</ul>'};
  var kr=function(){var n=smi().length,nz=Object.keys(Z).length,ne=pocet();
    var h='<h3 class="dh-k">1. Co poslat</h3><div class="dh-sdm"><div class="seg" role="group" aria-label="Co poslat">'+
      '<button type="button" data-mod="zmeny" aria-pressed="'+(MODE==='zmeny')+'">Změny ve směnách'+(nz?' <b class="dh-knb">'+nz+'</b>':'')+'</button><button type="button" data-mod="osobni" aria-pressed="'+(MODE==='osobni')+'">Osobní odkaz na rozpis</button><button type="button" data-mod="tym" aria-pressed="'+(MODE==='tym')+'">Odkaz na rozpis celého týmu</button></div></div>'+
      '<p class="mut dh-kp">'+(MODE==='zmeny'?'Každému přijde jen to, co se u něj změnilo od posledního oznámení, a jeho směny na 14 dní.':MODE==='osobni'?'Každý dostane e-mailem svůj odkaz, ve kterém vidí jen svoje směny. Chybějící odkaz se sám vytvoří.':'Každý dostane e-mailem odkaz na rozpis celého týmu (jména, časy, profese).')+'</p>'+
      '<h3 class="dh-k">2. Komu</h3>'+
      (MODE==='zmeny'&&!nz?'<div class="dh-oz0"><b>Od posledního oznámení se v rozpisu nic nezměnilo.</b><span>Změny se počítají proti naposledy oznámenému rozpisu. Po každé úpravě směny (i přesunu přetažením) se tady objeví.'+(info.auto?' Zapnuté je automatické posílání – změny odejdou samy 30 minut po poslední úpravě.':'')+'</span></div>':
      '<div class="dh-sdv"><label class="dh-ozv"><input type="checkbox" data-sall'+(ne&&n===ne?' checked':'')+(ne?'':' disabled')+'> Vybrat všechny ('+ne+')</label>'+(MODE!=='zmeny'&&nz?'<button type="button" class="btn sm gh" data-sjen>Jen se změnami ('+nz+')</button>':'')+'</div><ul class="dh-ozl dh-sml">'+L.filter(function(u){return MODE!=='zmeny'||Z[u.id]}).sort(function(a,c){return (email(c)?1:0)-(email(a)?1:0)}).map(function(u){var em=email(u),z=Z[u.id];
        return '<li'+(em?'':' class="bez"')+'><label><input type="checkbox" data-su="'+esc(u.id)+'"'+(SEL[u.id]&&em?' checked':'')+(em?'':' disabled')+'><span><b>'+esc(u.jmeno)+(MODE!=='zmeny'&&nZm(z)?' <i class="dh-kz">'+nZm(z)+' '+skl(nZm(z),'změna','změny','změn')+'</i>':'')+'</b><small class="'+(em?'':'w')+'">'+esc(duvod(u))+'</small></span></label>'+
        (MODE==='zmeny'&&z?'<ul>'+z.zmeneno.map(function(t){return '<li class="zm"><i>Změna</i>'+esc(t)+'</li>'}).join('')+z.pridano.map(function(t){return '<li class="pr"><i>Nová</i>'+esc(t)+'</li>'}).join('')+z.zruseno.map(function(t){return '<li class="zr"><i>Zrušeno</i>'+esc(t)+'</li>'}).join('')+'</ul>':'')+'</li>'}).join('')+'</ul>')+
      (vysl?'<p class="dh-smv" role="status">'+esc(vysl)+'</p>':'')+
      '<div class="dh-db">'+(MODE==='zmeny'&&nz?'<button type="button" class="btn gh" data-soz'+(n&&!pos?'':' disabled')+' title="Nic se nepošle, změny se jen přestanou hlásit">Jen označit jako oznámené</button>':'')+'<span style="flex:1"></span><button type="button" class="btn pri" data-sposli'+(n&&!pos?'':' disabled')+'>'+(n?'Odeslat e-mailem ('+n+')':'Odeslat e-mailem')+'</button></div>'+
      '<details class="dh-spr"><summary>Správa odkazů (zkopírovat, otevřít, zrušit)</summary><div id="dhsdb">'+odkazy()+'</div></details>';
    $('#dhsdk',dl).innerHTML=h};
  dl.innerHTML='<form method="dialog"><div class="dh-dh"><div><h2 id="dhsd">Sdílet a oznámit</h2><p class="mut">Pošlete lidem změny v jejich směnách nebo odkaz na rozpis. Stačí vybrat co a komu.</p></div><button type="button" class="btn ic gh" data-x aria-label="Zavřít"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></div>'+
    '<div id="dhsdk"><div class="dh-skel" role="status" aria-busy="true"><i></i><i></i><i></i><span class="dh-sr">Načítám…</span></div></div>'+(tisk?'<div class="dh-db"><span style="flex:1"></span>'+KKTisk.btn({kde:'sdil'})+'</div>':'')+'</form>';
  document.body.appendChild(dl);var zav=function(){try{dl.close()}catch(e){}dl.remove();if(zm)kresli()};
  var zmenaMod=function(m){MODE=m;SEL={};if(m==='zmeny')Object.keys(Z).forEach(function(u){if(Z[u].email)SEL[u]=true});vysl='';kr()};
  var otevrene=function(){var s=$('.dh-spr',dl);return s&&s.open};
  var preKresli=function(){var o=otevrene();kr();if(o){var s=$('.dh-spr',dl);if(s)s.open=true}};
  var nactiO=function(r){O=r.odkazy||[];KONT=r.kontakty||KONT;preKresli()};
  Promise.all([get('doch_oznameni'),get('doch_sdileni')]).then(function(r){info=r[0]||{};(info.zmeny||[]).forEach(function(z){Z[z.uid]=z});O=r[1].odkazy||[];KONT=r[1].kontakty||{};zmenaMod(Object.keys(Z).length?'zmeny':'osobni')}).catch(function(x){$('#dhsdk',dl).innerHTML='<p class="err-msg">'+esc(x.message)+'</p>'});
  dl.addEventListener('change',function(e){var t=e.target;if(t.dataset.su){SEL[t.dataset.su]=t.checked;preKresli()}if(t.hasAttribute('data-sall')){L.forEach(function(u){SEL[u.id]=t.checked&&!!email(u)});preKresli()}});
  var akceSdil=function(body){return post('doch_sdileni',body).then(function(r){nactiO(r);return r})};
  dl.addEventListener('cancel',function(e){e.preventDefault();zav()});
  dl.onclick=function(e){if(e.target===dl)return zav();var t=e.target.closest('button');if(!t)return;
    if(t.hasAttribute('data-x'))return zav();
    if(t.dataset.tiskmenu!=null)return tisk(t,zav);
    if(t.dataset.mod)return zmenaMod(t.dataset.mod);
    if(t.hasAttribute('data-sjen')){SEL={};Object.keys(Z).forEach(function(u){if(KONT[u])SEL[u]=true});return preKresli()}
    if(t.hasAttribute('data-sposli')||t.hasAttribute('data-soz')){var V=smi();if(!V.length||pos)return;var poslat=t.hasAttribute('data-sposli'),ids=V.map(function(u){return u.id});pos=true;vysl='';preKresli();
      var vol=MODE==='zmeny'?post('doch_oznameni',{akce:poslat?'poslat':'oznacit',uids:ids}):post('doch_sdileni',{akce:'poslat',typ:MODE,uids:ids,base:base});
      return vol.then(function(r){pos=false;var v=r.vysledek||{};
        if(MODE==='zmeny'){zm=true;Z={};(r.zmeny||[]).forEach(function(z){Z[z.uid]=z});try{KK.zaznam('Docházka',poslat?'Oznámeny změny rozpisu: '+V.map(function(u){return u.jmeno}).join(', '):'Změny rozpisu označeny jako oznámené bez posílání: '+V.map(function(u){return u.jmeno}).join(', '))}catch(x){}}
        else{O=r.odkazy||O;KONT=r.kontakty||KONT}
        vysl=poslat?'Odesláno: '+(v.email||0)+' '+skl(v.email||0,'e-mail','e-maily','e-mailů')+((v.bez||[]).length?'. Bez kontaktu: '+v.bez.join(', ')+'.':'.')+((v.chyby||[]).length?' '+v.chyby.join(' · '):''):'Označeno jako oznámené.';
        SEL={};if(MODE==='zmeny'&&!Object.keys(Z).length){preKresli();A.toast(vysl);return}preKresli();A.toast(vysl)}).catch(function(x){pos=false;vysl='';preKresli();A.toast(x.message,1)})}
    if(t.dataset.novy!=null){t.disabled=true;var u=t.dataset.novy;return akceSdil({akce:'novy',uid:u}).then(function(){zaznamPlan('Vytvořen odkaz na rozpis směn: '+(u?jm[u]+' (jen vlastní směny)':'celý tým'));A.toast('Odkaz vytvořen – zkopírujte ho a pošlete.')}).catch(function(x){t.disabled=false;A.toast(x.message,1)})}
    if(t.hasAttribute('data-vsem')){t.disabled=true;var P={};O.forEach(function(o){if(o.uid)P[o.uid]=1});var Zz=L.filter(function(u){return u.eviduje&&!P[u.id]}),i=0;
      var dal=function(){if(i>=Zz.length){zaznamPlan('Vytvořeny osobní odkazy na rozpis směn ('+Zz.length+' lidí)');return A.toast('Odkazy vytvořeny: '+Zz.length+'.')}return akceSdil({akce:'novy',uid:Zz[i++].id}).then(dal)};
      return dal().catch(function(x){A.toast(x.message,1)})}
    if(t.dataset.kop){var o=O.filter(function(x){return x.id===+t.dataset.kop})[0];if(!o)return;var u2=url(o.token),inp=t.closest('li').querySelector('input');
      var ok=function(){A.toast('Odkaz zkopírován'+(o.uid?' – pošlete ho: '+jm[o.uid]:'')+'.')};
      if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(u2).then(ok,function(){inp.select();document.execCommand('copy');ok()});else{inp.select();document.execCommand('copy');ok()}return}
    if(t.dataset.zrus){var oz=O.filter(function(x){return x.id===+t.dataset.zrus})[0];
      return A.ptej('Zrušit odkaz'+(oz&&oz.uid?' pro '+jm[oz.uid]:' pro celý tým')+'?\n\nKdo ho má, už rozpis neotevře. Můžete pak vytvořit nový.',{ok:'Zrušit odkaz',nebezp:1}).then(function(ok){if(!ok)return;
        akceSdil({akce:'zrus',id:+t.dataset.zrus}).then(function(){zaznamPlan('Zrušen odkaz na rozpis směn: '+(oz&&oz.uid?jm[oz.uid]:'celý tým'));A.toast('Odkaz zrušen.')}).catch(function(x){A.toast(x.message,1)})})}};
  dl.showModal()}

/* ----- tisk rozpisu směn: celý rozpis (týden / měsíc) nebo každý člověk na vlastní stránku ----- */
function tiskMenuSmen(b,d,dny,mes,titul,zav){var L=d.lide.filter(function(u){return d.plan.some(function(p){return p.uid===u.id})});
  var jdi=function(kdo){if(zav)zav();tiskSmen(d,dny,mes,titul,kdo)};
  KKTisk.otevri(b,{nadpis:'Tisk a export',pod:'Rozpis směn · '+titul,polozky:[
    {t:'Celý rozpis',p:'Tabulka lidé × dny na jednu stránku'+(mes?' (na šířku)':''),akce:function(){jdi(null)}},
    L.length?{t:'Každý zvlášť',p:'Každý na vlastní stránce: dny, časy a součet hodin ('+L.length+' '+(L.length===1?'stránka':L.length<5?'stránky':'stránek')+')',akce:function(){jdi('*')}}:null,
    L.length?{t:'Jen pro jednoho člověka',vyber:L.map(function(u){return [u.id,u.jmeno]}),akce:function(u){jdi(u)}}:null]})}
function tiskSmen(d,dny,mes,titul,kdo){var tk=document.getElementById('tisk');if(!tk){tk=document.createElement('div');tk.id='tisk';document.body.appendChild(tk)}
  var P={};d.plan.forEach(function(p){(P[p.uid+'|'+p.den]=P[p.uid+'|'+p.den]||[]).push(p)});
  var jm=function(u){return esc(u.jmeno)},cas=function(p){return mes?kratce(p.od)+'–'+kratce(p.do):p.od+'–'+p.do};
  var L=d.lide.filter(function(u){return d.plan.some(function(p){return p.uid===u.id})}),pod='<p class="tk-pat">Kemp Krumlov · vytištěno '+new Date().toLocaleString('cs-CZ')+'</p>',h;
  if(!kdo){
    h='<style>@page{size:A4 '+(mes?'landscape':'portrait')+';margin:10mm}</style><h1>Rozpis směn · '+esc(titul)+'</h1>'+pod+
      '<table class="tk-rz'+(mes?' m':'')+'"><thead><tr><th>Osoba</th>'+dny.map(function(x){return '<th class="'+(x.we?'we':'')+'">'+(mes?x.d.getDate()+'<br>'+DNK[x.d.getDay()]:DNK[x.d.getDay()]+' '+x.d.getDate()+'. '+(x.d.getMonth()+1)+'.')+'</th>'}).join('')+'<th>Hodin</th></tr></thead><tbody>'+
      L.map(function(u){var sm=0;return '<tr><th>'+jm(u)+'</th>'+dny.map(function(x){var pp=P[u.id+'|'+x.s]||[];pp.forEach(function(p){sm+=p.min});return '<td class="'+(x.we?'we':'')+'">'+pp.map(function(p){return '<b>'+cas(p)+'</b>'+(p.poznamka&&!mes?'<small>'+esc(p.poznamka)+'</small>':'')}).join('<br>')+'</td>'}).join('')+'<td><b>'+hd(sm)+'</b></td></tr>'}).join('')+
      '</tbody><tfoot><tr><th>Lidí</th>'+dny.map(function(x){var n=L.filter(function(u){return P[u.id+'|'+x.s]}).length;return '<td>'+(n||'')+'</td>'}).join('')+'<td></td></tr></tfoot></table>'}
  else{var LL=kdo==='*'?L:L.filter(function(u){return u.id===kdo});
    h='<style>@page{size:A4 portrait;margin:14mm}</style>'+LL.map(function(u,i){var R=[],sm=0;dny.forEach(function(x){(P[u.id+'|'+x.s]||[]).forEach(function(p){R.push([x,p]);sm+=p.min})});
      return '<section class="tk-os"'+(i?' style="break-before:page"':'')+'><h1>'+jm(u)+' · rozpis směn</h1><p class="tk-pat">'+esc(titul)+(u.uvazek?' · '+esc(u.uvazek):'')+'</p>'+
        '<table><thead><tr><th>Den</th><th>Od – do</th><th>Hodin</th><th>Profese / poznámka</th></tr></thead><tbody>'+R.map(function(r){var x=r[0],p=r[1];return '<tr><td><b>'+DNK[x.d.getDay()]+' '+x.d.getDate()+'. '+(x.d.getMonth()+1)+'.</b></td><td>'+p.od+' – '+p.do+'</td><td>'+hd(p.min)+'</td><td>'+esc(p.poznamka||'')+'</td></tr>'}).join('')+'</tbody></table>'+
        '<p class="tk-sum"><b>Celkem '+R.length+' '+(R.length===1?'směna':R.length<5&&R.length?'směny':'směn')+' · '+hd(sm)+' h</b></p>'+pod+'</section>'}).join('')}
  tk.innerHTML=h;print()}

/* seznam věcí k pohlídání v rozpisu: ze serveru (překryv, odpočinek, DPP) + málo lidí na profesi v den s velkým provozem */
var KFT={prekryv:'Překryv směn',odpocinek:'Krátký odpočinek',dpp:'Limit DPP',obsazeni:'Málo lidí'};
function kfSeznam(d,dny,VY,PM){var K=(d.konflikty||[]).slice(),n=d.nast||{},ob=n.obsazeni||{},rp=+n.rusnyPrijezdy||1e9,rl=+n.rusnyLode||1e9,VD=volnoMapa(d.volno);
  if(VY&&!Array.isArray(ob)&&Object.keys(ob).length)dny.forEach(function(x){var v=VY[x.s];if(!v||!(v.p+v.o>=rp||v.l>=rl))return;var dt=x.d||new Date(+x.s.slice(0,4),+x.s.slice(5,7)-1,+x.s.slice(8,10));
    Object.keys(ob).forEach(function(k){if(!PM[k])return;var o={};d.plan.forEach(function(p){if(p.den===x.s&&p.profese===k&&!VD[p.uid+'|'+p.den])o[p.uid]=1});var c=Object.keys(o).length;
      if(c<ob[k])K.push({typ:'obsazeni',den:x.s,uid:null,ids:[],text:DNK[dt.getDay()]+' '+dt.getDate()+'. '+(dt.getMonth()+1)+'.: velký provoz ('+vyTxt(v)+') a '+PM[k].nazev+' má jen '+c+' z '+ob[k]+' '+skl(ob[k],'člověka','lidí','lidí')})})});
  var po={prekryv:0,volno:1,obsazeni:2,odpocinek:3,dpp:4};K.sort(function(a,b){return po[a.typ]-po[b.typ]||String(a.den||'').localeCompare(String(b.den||''))});return K}

/* rychlé přidání: klik na + v buňce → nabídka šablon (jedním klikem), nebo Vlastní čas… */
function rychle(btn,uid,dn,fk){var d=PLAN,SAB=(d&&d.sablony)||[];if(!SAB.length)return planEditor(null,{uid:uid,den:dn,profese:fk});
  var st=$('.dh-pop');if(st)st.remove();
  var u=d.lide.filter(function(x){return x.id===uid})[0]||{jmeno:uid},PM={};(d.profese||[]).forEach(function(x){PM[x.id]=x});
  var pop=document.createElement('div');pop.className='dh-pop';pop.setAttribute('role','menu');pop.setAttribute('aria-label','Přidat směnu');
  pop.innerHTML='<p><b>'+esc(u.jmeno)+'</b> · '+den(dn)+'</p>'+SAB.map(function(s,i){var pr=s.profese||fk,px=PM[pr];return '<button type="button" role="menuitem" data-ps="'+i+'" style="--sc:'+esc(s.barva)+'"><b>'+esc(s.nazev)+'</b><small>'+esc(s.od+'–'+s.do+(px?' · '+px.nazev:''))+'</small></button>'}).join('')+'<button type="button" role="menuitem" class="dh-popv" data-pv>Vlastní čas…</button><button type="button" role="menuitem" class="dh-popv" data-pvol>Volno / nemůže…</button>';
  document.body.appendChild(pop);
  var r=btn.getBoundingClientRect(),w=pop.offsetWidth,h=pop.offsetHeight,x=Math.min(r.left,innerWidth-w-8),y=r.bottom+4;if(y+h>innerHeight-8)y=Math.max(8,r.top-h-4);
  pop.style.left=Math.max(8,x)+'px';pop.style.top=y+'px';
  var zav=function(){pop.remove();document.removeEventListener('pointerdown',ven,true);document.removeEventListener('keydown',kl,true);window.removeEventListener('scroll',zav,true)};
  var ven=function(e){if(!pop.contains(e.target))zav()};
  var kl=function(e){var B=$$('button',pop),i=B.indexOf(document.activeElement);
    if(e.key==='Escape'){e.preventDefault();zav();btn.focus()}else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();B[(i+(e.key==='ArrowDown'?1:B.length-1))%B.length].focus()}};
  document.addEventListener('pointerdown',ven,true);document.addEventListener('keydown',kl,true);window.addEventListener('scroll',zav,true);
  pop.onclick=function(e){var t=e.target.closest('button');if(!t)return;zav();
    if(t.hasAttribute('data-pv'))return planEditor(null,{uid:uid,den:dn,profese:fk});
    if(t.hasAttribute('data-pvol'))return volnoOkno(null,{uid:uid,den:dn,lide:d.lide});
    var s=SAB[+t.dataset.ps],pr=s.profese||fk||'';
    post('doch_plan_uloz',{id:0,uid:uid,smeny:[{den:dn,od:s.od,do:s.do}],poznamka:'',profese:pr}).then(function(){
      zaznamPlan('Přidána směna do rozpisu: '+u.jmeno+' · '+den(dn)+' '+s.od+'–'+s.do+' (šablona '+s.nazev+')'+(PM[pr]?' · '+PM[pr].nazev:''));A.toast(s.nazev+' směna přidána: '+u.jmeno.split(' ')[0]+', '+den(dn)+'.');kresli()}).catch(function(x){A.toast(x.message,1)})};
  var f0=$('button',pop);if(f0)f0.focus()}
/* kopírování týdne: minulý sem, tento do příštího, tento na další 4 týdny */
function kopieVolba(){var od=dS(PON),LK=(PLAN&&PLAN.lide||[]),PC={};((PLAN&&PLAN.plan)||[]).forEach(function(p){PC[p.uid]=(PC[p.uid]||0)+1});
  LK=LK.slice().sort(function(a,c){return (PC[c.id]?1:0)-(PC[a.id]?1:0)||String(a.jmeno).localeCompare(String(c.jmeno),'cs')});var SELK={},DSK=[true,true,true,true,true,true,true];LK.forEach(function(u){SELK[u.id]=true});
  var tx=function(d){return d.getDate()+'. '+(d.getMonth()+1)+'.'},rng=function(d){return tx(d)+' – '+tx(posun(d,6))};
  var dl=document.createElement('dialog');dl.className='dlg dh-dlg';dl.setAttribute('aria-labelledby','dhkv');
  dl.innerHTML='<form method="dialog"><div class="dh-dh"><div><h2 id="dhkv">Kopírovat týden</h2><p class="mut">Zaškrtněte, koho kopírovat, a pak vyberte, kam. Směny, které v cílovém týdnu už jsou (stejný člověk, den a začátek), se nezdvojí.</p></div><button type="button" class="btn ic gh" data-x aria-label="Zavřít"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></div>'+(LK.length?'<div class="dh-kl"><label class="dh-ozv"><input type="checkbox" data-kall checked> Koho kopírovat (<span data-kn>'+LK.length+'</span>)</label><ul class="dh-ozl dh-sml">'+LK.map(function(u){return '<li><label><input type="checkbox" data-ku="'+esc(u.id)+'" checked><span><b>'+esc(u.jmeno)+'</b><small>'+(PC[u.id]?PC[u.id]+' '+skl(PC[u.id],'směna','směny','směn')+' tento týden':'tento týden bez směny')+'</small></span></label></li>'}).join('')+'</ul></div>':'')+dnyBlok(PON,false,'Které dny týdne kopírovat')+'<p class="err-msg" role="alert" hidden></p><div class="dh-tkv">'+
    '<button type="button" class="dh-tko" data-k="1"><b>Tento týden do příštího</b><small>'+rng(PON)+' → '+rng(posun(PON,7))+'</small></button>'+
    '<button type="button" class="dh-tko" data-k="4"><b>Tento týden na další 4 týdny</b><small>'+rng(PON)+' → do '+tx(posun(PON,34))+'</small></button>'+
    '<button type="button" class="dh-tko" data-k="-1"><b>Minulý týden sem</b><small>'+rng(posun(PON,-7))+' → '+rng(PON)+'</small></button></div></form>';
  document.body.appendChild(dl);var zav=function(){try{dl.close()}catch(e){}dl.remove()};
  dl.addEventListener('cancel',function(e){e.preventDefault();zav()});
  var pocK=function(){var n=Object.keys(SELK).filter(function(i){return SELK[i]}).length,c=$('[data-kn]',dl),a=$('[data-kall]',dl);if(c)c.textContent=n;if(a){a.checked=n===LK.length;a.indeterminate=n>0&&n<LK.length}return n};
  dl.addEventListener('change',function(e){var t=e.target;if(t.hasAttribute('data-kall')){LK.forEach(function(u){SELK[u.id]=t.checked});$$('[data-ku]',dl).forEach(function(c){c.checked=t.checked})}else if(t.dataset.ku)SELK[t.dataset.ku]=t.checked;pocK()});
  dnyNapoj(dl,DSK,function(){});
  dl.onclick=function(e){if(e.target===dl)return zav();var t=e.target.closest('button');if(!t)return;if(t.hasAttribute('data-x'))return zav();if(!t.dataset.k)return;
    var vyb=Object.keys(SELK).filter(function(i){return SELK[i]}),er=$('.err-msg',dl),dvyb=[];DSK.forEach(function(v,i){if(v)dvyb.push(i)});
    if(LK.length&&!vyb.length){er.textContent='Zaškrtněte aspoň jednoho člověka.';er.hidden=false;return}
    if(!dvyb.length){er.textContent='Zaškrtněte aspoň jeden den.';er.hidden=false;return}
    var k=+t.dataset.k,z=k<0?posun(PON,-7):PON,na=k<0?PON:posun(PON,7),n=Math.abs(k);$$('button',dl).forEach(function(x){x.disabled=true});
    post('doch_plan_kopie',Object.assign({z:dS(z),na:dS(na),tydnu:n},LK.length&&vyb.length<LK.length?{lide:vyb}:{},dvyb.length<7?{dnyTydne:dvyb}:{})).then(function(r){zav();
      if(r.pocet)zaznamPlan('Zkopírován rozpis směn z týdne '+rng(z)+' do '+(n>1?n+' týdnů od '+tx(na):'týdne '+rng(na))+' ('+r.pocet+' směn'+(vyb.length<LK.length?', jen '+vyb.map(function(i){return (LK.filter(function(u){return u.id===i})[0]||{jmeno:i}).jmeno}).slice(0,10).join(', '):'')+(dvyb.length<7?', dny: '+dvyb.map(function(i){return DNK2[i]}).join(' '):'')+')');
      var ex=[];if(r.uzBylo)ex.push(r.uzBylo+' '+skl(r.uzBylo,'už tam byla','už tam byly','už tam bylo'));if(r.volno)ex.push(r.volno+' '+skl(r.volno,'přeskočena kvůli volnu','přeskočeny kvůli volnu','přeskočeno kvůli volnu'));
      /* po kopírování do dalších týdnů se zobrazí první cílový týden, ať je výsledek vidět */
      if(k>0){PON=na;PREZ='tyden'}
      A.toast((r.pocet?'Zkopírováno směn: '+r.pocet:'Nebylo co kopírovat')+(ex.length?' ('+ex.join(', ')+')':'')+(k>0?'. Zobrazen týden '+rng(na):'.'));kresli()}).catch(function(x){$$('button',dl).forEach(function(y){y.disabled=false});A.toast(x.message,1)})};
  dl.showModal();$('[data-k]',dl).focus()}
/* zaškrtávací dny týdne (Po–Ne) do oken Kopírovat týden a Smazat směny */
var DNK2=['Po','Út','St','Čt','Pá','So','Ne'];
function dnyBlok(pon,ukazDatum,popis){return '<div class="dh-kd"><div class="dh-kdh"><label class="dh-ozv"><input type="checkbox" data-dall checked> '+popis+'</label></div><div class="dh-kdl">'+DNK2.map(function(n,i){var d=posun(pon,i);return '<label class="'+(i>4?'we':'')+'"><input type="checkbox" data-dn="'+i+'" checked><b>'+n+'</b>'+(ukazDatum?'<small>'+d.getDate()+'. '+(d.getMonth()+1)+'.</small>':'')+'</label>'}).join('')+'</div></div>'}
function dnyNapoj(dl,DS,po){dl.addEventListener('change',function(e){var t=e.target;if(t.hasAttribute('data-dall')){for(var i=0;i<7;i++)DS[i]=t.checked;$$('[data-dn]',dl).forEach(function(c){c.checked=t.checked})}else if(t.dataset.dn!=null)DS[+t.dataset.dn]=t.checked;var n=DS.filter(Boolean).length,a=$('[data-dall]',dl);if(a){a.checked=n===7;a.indeterminate=n>0&&n<7}if(t.hasAttribute('data-dall')||t.dataset.dn!=null)po()})}
/* hromadné mazání směn: vybraní lidé, zobrazený týden (odpracovaná docházka se nemění) */
function smazVolba(){var od=dS(PON),do2=dS(posun(PON,6)),tx=function(d){return d.getDate()+'. '+(d.getMonth()+1)+'.'},rng=tx(PON)+' – '+tx(posun(PON,6)),
    LK=(PLAN&&PLAN.lide||[]).slice(),PL=((PLAN&&PLAN.plan)||[]).filter(function(p){return p.den>=od&&p.den<=do2}),PU={};
  PL.forEach(function(p){var i=Math.round((new Date(p.den+'T12:00:00')-new Date(od+'T12:00:00'))/864e5);(PU[p.uid]=PU[p.uid]||[0,0,0,0,0,0,0])[i]++});
  LK=LK.filter(function(u){return PU[u.id]}).sort(function(a,c){return String(a.jmeno).localeCompare(String(c.jmeno),'cs')});var SEL={},DS=[true,true,true,true,true,true,true];
  var dl=document.createElement('dialog');dl.className='dlg dh-dlg';dl.setAttribute('aria-labelledby','dhsv');
  dl.innerHTML='<form method="dialog"><div class="dh-dh"><div><h2 id="dhsv">Smazat směny</h2><p class="mut">Týden '+rng+' Smažou se směny v rozpisu u zaškrtnutých lidí ve vybraných dnech. Odpracovaná docházka (příchody a odchody) se nemění.</p></div><button type="button" class="btn ic gh" data-x aria-label="Zavřít"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></div>'+
    (LK.length?dnyBlok(PON,true,'Které dny')+'<div class="dh-kl"><label class="dh-ozv"><input type="checkbox" data-kall> Vybrat všechny lidi (<span data-kn>0</span> z '+LK.length+')</label><ul class="dh-ozl dh-sml">'+LK.map(function(u){return '<li><label><input type="checkbox" data-ku="'+esc(u.id)+'"><span><b>'+esc(u.jmeno)+'</b><small data-kc="'+esc(u.id)+'"></small></span></label></li>'}).join('')+'</ul></div>':'<div class="dh-oz0"><b>Tento týden nemá nikdo žádnou směnu.</b></div>')+
    '<p class="err-msg" role="alert" hidden></p><div class="dh-db"><span style="flex:1"></span><button type="button" class="btn gh" data-x>Zavřít</button><button type="button" class="btn dan2" data-sm disabled>Smazat směny</button></div></form>';
  document.body.appendChild(dl);var zav=function(){try{dl.close()}catch(e){}dl.remove()};
  var poDni=function(u){return PU[u].reduce(function(a,n,i){return a+(DS[i]?n:0)},0)};
  var pocet=function(){return Object.keys(SEL).filter(function(i){return SEL[i]}).reduce(function(a,i){return a+poDni(i)},0)};
  var pocK=function(){var ids=Object.keys(SEL).filter(function(i){return SEL[i]}),n=ids.length,c=$('[data-kn]',dl),a=$('[data-kall]',dl),b=$('[data-sm]',dl),m=pocet(),nd=DS.filter(Boolean).length;
    LK.forEach(function(u){var k=poDni(u.id),el=$('[data-kc="'+u.id+'"]',dl);if(el){el.textContent=k?k+' '+skl(k,'směna','směny','směn')+(nd<7?' ve vybraných dnech':' tento týden'):'ve vybraných dnech nemá směnu';el.parentNode.parentNode.parentNode.classList.toggle('bez',!k)}});
    if(c)c.textContent=n;if(a){a.checked=n===LK.length&&n>0;a.indeterminate=n>0&&n<LK.length}b.disabled=!m;b.textContent=m?'Smazat '+m+' '+skl(m,'směnu','směny','směn'):'Smazat směny'};
  dl.addEventListener('cancel',function(e){e.preventDefault();zav()});
  dl.addEventListener('change',function(e){var t=e.target;if(t.hasAttribute('data-kall')){LK.forEach(function(u){SEL[u.id]=t.checked});$$('[data-ku]',dl).forEach(function(c){c.checked=t.checked})}else if(t.dataset.ku)SEL[t.dataset.ku]=t.checked;pocK()});
  dnyNapoj(dl,DS,pocK);
  dl.onclick=function(e){if(e.target===dl)return zav();var t=e.target.closest('button');if(!t)return;if(t.hasAttribute('data-x'))return zav();if(!t.hasAttribute('data-sm'))return;
    var vyb=LK.filter(function(u){return SEL[u.id]&&poDni(u.id)}),m=pocet(),dv=[];DS.forEach(function(v,i){if(v)dv.push(i)});
    zav();A.ptej('Smazat '+m+' '+skl(m,'směnu','směny','směn')+' z rozpisu ('+rng+')?\n\n'+(vyb.length===1?vyb[0].jmeno:vyb.length+' '+skl(vyb.length,'člověk','lidé','lidí'))+(dv.length<7?', dny: '+dv.map(function(i){return DNK2[i]}).join(' '):', celý týden')+'.\n\nOdpracovaná docházka se nemění. Změna se zapíše do historie a nejde vrátit zpět.',{ok:'Smazat',nebezp:1}).then(function(ok){if(!ok)return;
      post('doch_plan_smaz',Object.assign({od:od,do:do2,lide:vyb.map(function(u){return u.id})},dv.length<7?{dny:dv.map(function(i){return dS(posun(PON,i))})}:{})).then(function(r){
        zaznamPlan('Smazány směny z rozpisu týdne '+rng+': '+r.pocet+' '+skl(r.pocet,'směna','směny','směn')+' – '+vyb.map(function(u){return u.jmeno}).slice(0,12).join(', ')+(vyb.length>12?' a další ('+vyb.length+' lidí)':'')+(dv.length<7?'; dny: '+dv.map(function(i){return DNK2[i]}).join(' '):''));
        A.toast('Smazáno směn: '+r.pocet+'.');kresli()}).catch(function(x){A.toast(x.message,1)})})};
  dl.showModal();pocK()}
/* přetahování směn myší: přesun na jiného člověka / den, s Ctrl (Alt, Cmd) kopie */
function tahni(b){
  b.onpointerdown=function(e){var ch=e.target.closest&&e.target.closest('.dh-ch[data-pl]');if(!ch||e.button!==0||e.pointerType==='touch')return;
    var x0=e.clientX,y0=e.clientY,gh=null,cil=null;
    var mv=function(ev){if(!gh){if(Math.abs(ev.clientX-x0)+Math.abs(ev.clientY-y0)<6)return;gh=ch.cloneNode(true);gh.classList.add('dh-ghost');gh.removeAttribute('data-pl');document.body.appendChild(gh);ch.classList.add('dh-drg');document.body.classList.add('dh-tah')}
      ev.preventDefault();gh.style.left=(ev.clientX+10)+'px';gh.style.top=(ev.clientY+10)+'px';gh.classList.toggle('kop',ev.ctrlKey||ev.altKey||ev.metaKey);
      var el=document.elementFromPoint(ev.clientX,ev.clientY),td=el&&el.closest&&el.closest('#dhb td'),ok=td&&$('.dh-pl[data-add]',td)?td:null;
      if(cil!==ok){if(cil)cil.classList.remove('dh-drop');cil=ok;if(cil)cil.classList.add('dh-drop')}};
    var konec=function(ev,zrus){document.removeEventListener('pointermove',mv);document.removeEventListener('pointerup',up);document.removeEventListener('keydown',esc0,true);
      if(!gh)return;b._tah=Date.now();gh.remove();ch.classList.remove('dh-drg');document.body.classList.remove('dh-tah');if(cil)cil.classList.remove('dh-drop');
      if(zrus||!cil)return;var a=$('.dh-pl[data-add]',cil).dataset.add.split('|');presun(+ch.dataset.pl,a[0],a[1],ev.ctrlKey||ev.altKey||ev.metaKey)};
    var up=function(ev){konec(ev,false)},esc0=function(ev){if(ev.key==='Escape')konec(ev,true)};
    document.addEventListener('pointermove',mv);document.addEventListener('pointerup',up);document.addEventListener('keydown',esc0,true)}}
/* přesun / kopie směny přetažením: nejdřív vlastní potvrzovací okno, změna se provede až po potvrzení */
function presun(id,uid,dn,kop){var d=PLAN,p=d.plan.filter(function(x){return x.id===id})[0];if(!p)return;if(!kop&&p.uid===uid&&p.den===dn)return;
  var jm=function(i){return (d.lide.filter(function(x){return x.id===i})[0]||{jmeno:i}).jmeno};
  var popis=(kop?'Zkopírovat':'Přesunout')+' směnu '+jm(p.uid)+' · '+den(p.den)+' '+p.od+'–'+p.do+(p.profeseNazev?' · '+p.profeseNazev:'')+'?';
  var cil=(uid!==p.uid?jm(uid)+' · ':'')+den(dn);
  A.ptej(popis+'\n\nNa: '+cil+(kop?'\n\nPůvodní směna zůstane.':'')+'\n\nZměna se zapíše do historie.',{ok:kop?'Zkopírovat':'Přesunout'}).then(function(ok){if(!ok)return;
    post('doch_plan_presun',{id:id,uid:uid,den:dn,kopie:!!kop}).then(function(){
      zaznamPlan((kop?'Zkopírována':'Přesunuta')+' směna v rozpisu: '+jm(p.uid)+' · '+den(p.den)+' '+p.od+'–'+p.do+(p.profeseNazev?' · '+p.profeseNazev:'')+' → '+cil);
      A.toast(kop?'Směna zkopírována.':'Směna přesunuta.');kresli()}).catch(function(x){A.toast(x.message,1)})})}

/* přidání směn do rozpisu: kalendář měsíce → každý vybraný den má vlastní Od–Do (předvyplněné z výchozího času);
   úprava jedné existující směny: jen Od–Do a poznámka */
function planEditor(p,o){var d=PLAN;if(!d)return;
  var dl=document.createElement('dialog');dl.className='dlg dh-dlg dh-pe';dl.setAttribute('aria-labelledby','dhpe');
  var u0=p?d.lide.filter(function(u){return u.id===p.uid})[0]:null;
  var vz={};d.plan.forEach(function(x){vz[x.od+'–'+x.do]=(vz[x.od+'–'+x.do]||0)+1});
  var vzory=Object.keys(vz).sort(function(a,b){return vz[b]-vz[a]}).slice(0,4);if(!vzory.length)vzory=['8:00–16:00','14:00–22:00'];
  var hh=function(t){return t&&t.length<5?'0'+t:t};
  var mnt=function(t){return +t.slice(0,2)*60+(+t.slice(3,5))};
  var delka=function(a,b){if(!a||!b||a===b)return 0;var m=mnt(b)-mnt(a);return m<=0?m+1440:m};
  /* vybrané dny: { 'YYYY-MM-DD': {od, do, prf} } – každý den si nese čas a profesi z chvíle, kdy byl přidán.
     Šablona / čas / profese platí jen pro nově přidané dny; už přidané dny mění, jen když jsou zaškrtnuté (SEL). */
  var PRF=d.profese||[],prf=p?(p.profese||''):(o.profese||'');
  var prfNaz=function(){var x=PRF.filter(function(y){return y.id===prf})[0];return x?x.nazev:''};
  var V={},M0=(o.den?new Date(+o.den.slice(0,4),+o.den.slice(5,7)-1,1):new Date());M0=new Date(M0.getFullYear(),M0.getMonth(),1);
  var SAB=d.sablony||[];
  var vych=p?[hh(p.od),hh(p.do)]:o.od?[hh(o.od),hh(o.do)]:SAB.length?[hh(SAB[0].od),hh(SAB[0].do)]:(function(){var v=vzory[0].split('–');return [hh(v[0]),hh(v[1])]})();
  if(!p&&!o.od&&!o.profese&&SAB.length&&SAB[0].profese)prf=SAB[0].profese;
  var SEL={};
  /* která šablona odpovídá času a profesi (šablona bez profese sedí na jakoukoli) */
  var sabK=function(od,dd,pr){for(var i=0;i<SAB.length;i++){var x=SAB[i];if(hh(x.od)===od&&hh(x.do)===dd&&(!x.profese||x.profese===pr))return i}return -1};
  var prfX=function(id){return PRF.filter(function(y){return y.id===id})[0]};
  var stitek=function(v){var i=sabK(v.od,v.do,v.prf),x=i<0?null:SAB[i],px=prfX(v.prf);
    return {t:(x?x.nazev:'Vlastní čas')+(px&&!(x&&x.profese)?' · '+px.nazev:''),c:x?x.barva:px?px.barva:''}};
  if(!p&&o.den&&!o.bezDne)V[o.den]={od:vych[0],do:vych[1],prf:prf};
  var kal=function(){var y=M0.getFullYear(),m=M0.getMonth(),N=new Date(y,m+1,0).getDate(),prvni=(new Date(y,m,1).getDay()+6)%7,dn=dnesS(),h='';
    for(var i=0;i<prvni;i++)h+='<span></span>';
    for(var j=1;j<=N;j++){var s=y+'-'+pad(m+1)+'-'+pad(j),w=new Date(y,m,j).getDay();var sc=V[s]?stitek(V[s]).c:'';h+='<button type="button" data-kd="'+s+'" aria-pressed="'+!!V[s]+'"'+(sc?' style="--sc:'+esc(sc)+'"':'')+' class="'+(w===0||w===6?'we ':'')+(s===dn?'dn':'')+'">'+j+'</button>'}
    return '<div class="dh-kh"><button type="button" class="btn ic gh" data-km="-1" aria-label="Předchozí měsíc">‹</button><b>'+MES[m]+' '+y+'</b><button type="button" class="btn ic gh" data-km="1" aria-label="Další měsíc">›</button></div>'+
      '<div class="dh-kal"><i>po</i><i>út</i><i>st</i><i>čt</i><i>pá</i><i>so</i><i>ne</i>'+h+'</div>'+
      '<div class="dh-kq"><button type="button" class="btn sm gh" data-kq="pp">Po–Pá</button><button type="button" class="btn sm gh" data-kq="vik">So–Ne</button><button type="button" class="btn sm gh" data-kq="vse">Celý měsíc</button><button type="button" class="btn sm gh" data-kq="nic">Zrušit výběr</button></div>'};
  var radky=function(){var K=Object.keys(V).sort();if(!K.length)return '<p class="mut dh-g0">Vyberte dny v kalendáři. Každý vybraný den tu bude mít vlastní čas.</p>';
    var nS=Object.keys(SEL).length;
    return '<div class="dh-prh"><label><input type="checkbox" data-rall'+(nS===K.length?' checked':'')+'> Označit vše</label><span>'+(nS?'Označeno '+nS+' – klikněte na šablonu, profesi nebo změňte čas':'Chcete-li změnit už přidané dny, zaškrtněte je a klikněte na šablonu')+'</span></div>'+
      '<ul class="dh-pr-l">'+K.map(function(s){var v=V[s],st=stitek(v);return '<li'+(st.c?' style="--sc:'+esc(st.c)+'"':'')+(SEL[s]?' class="sel"':'')+'><input type="checkbox" data-rsel="'+s+'"'+(SEL[s]?' checked':'')+' aria-label="Označit '+den(s)+'"><span class="dh-rd"><b>'+den(s)+'</b><em>'+esc(st.t)+'</em></span><input class="inp" type="time" data-rd="'+s+'" data-rk="od" value="'+v.od+'" aria-label="Od – '+den(s)+'"><span>–</span><input class="inp" type="time" data-rd="'+s+'" data-rk="do" value="'+v.do+'" aria-label="Do – '+den(s)+'"><small>'+hm(delka(v.od,v.do))+'</small><button type="button" class="btn ic gh" data-rx="'+s+'" aria-label="Odebrat '+den(s)+'">×</button></li>'}).join('')+'</ul>'};
  var sum=function(){var s=$('#dhpsum',dl);if(p){s.textContent=hm(delka(f.od.value,f.do.value));return}var K=Object.keys(V),m=0;K.forEach(function(k){m+=delka(V[k].od,V[k].do)});s.textContent=K.length?K.length+' '+(K.length===1?'den':K.length<5?'dny':'dní')+' · '+hm(m):''};
  var prekresli=function(){$('#dhkal',dl).innerHTML=kal();$('#dhrad',dl).innerHTML=radky();sum()};
  dl.innerHTML='<form method="dialog" novalidate><div class="dh-dh"><div><h2 id="dhpe">'+(p?'Upravit směnu v rozpisu':o.titul?esc(o.titul):'Přidat směny do rozpisu')+'</h2><p class="mut">'+(p?esc(u0?u0.jmeno:p.uid)+' · '+den(p.den)+' '+p.den.slice(0,4):'Vyberte dny v kalendáři, u každého jde čas změnit zvlášť.')+'</p>'+(p&&PROB[p.id]?'<div class="dh-pbx" role="note"><b>Co je se směnou za problém</b><ul>'+PROB[p.id].map(function(x){if(u0&&x.indexOf(u0.jmeno+': ')===0){x=x.slice(u0.jmeno.length+2);x=x.charAt(0).toUpperCase()+x.slice(1)}return '<li>'+esc(x)+'</li>'}).join('')+'</ul></div>':'')+'</div><button type="button" class="btn ic gh" data-x aria-label="Zavřít"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></div><div class="grid" style="gap:12px">'+
    (p?'':'<label class="f">Kdo<select class="inp" name="uid"><option value="">Vyberte…</option>'+d.lide.filter(function(u){return u.aktivni}).map(function(u){return '<option value="'+esc(u.id)+'"'+(u.id===o.uid?' selected':'')+'>'+esc(u.jmeno)+'</option>'}).join('')+'</select></label>')+
    '<div class="f"><b style="font-size:14px">'+(SAB.length?'Šablona směny':p?'Čas':'Výchozí čas')+(ja().role==='admin'?' <a href="#rez_nastaveni/doch" class="dh-sabn" data-sabnast>Upravit šablony</a>':'')+'</b><div class="dh-vz">'+(SAB.length?SAB.map(function(s,i){var px=PRF.filter(function(y){return y.id===s.profese})[0];return '<button type="button" class="dh-sab" data-sab="'+i+'" style="--sc:'+esc(s.barva)+'"><b>'+esc(s.nazev)+'</b><small>'+esc(s.od+'–'+s.do+(px?' · '+px.nazev:''))+'</small></button>'}).join(''):vzory.map(function(v){return '<button type="button" class="btn sm gh" data-vz="'+v+'">'+v+'</button>'}).join(''))+'</div></div>'+
    '<div class="f"><b style="font-size:14px">Profese</b><div class="dh-prfv" role="group" aria-label="Profese">'+PRF.map(function(x){return '<button type="button" class="dh-prfb" data-prf="'+esc(x.id)+'" style="--pc:'+esc(x.barva)+'" aria-pressed="'+(x.id===prf)+'">'+esc(x.nazev)+'</button>'}).join('')+'<button type="button" class="dh-prfb dh-prf0" data-prf="" aria-pressed="'+(!prf)+'">Bez profese</button></div></div>'+
    '<div class="dh-2c"><label class="f">Od<input class="inp" type="time" name="od" value="'+vych[0]+'"></label><label class="f">Do<input class="inp" type="time" name="do" value="'+vych[1]+'"></label></div><p class="dh-hint">'+(p?'':'Šablona, čas a profese platí pro dny, které teď přidáte kliknutím v kalendáři. Už přidané dny se nezmění. ')+'Když je Do dřív než Od, směna končí po půlnoci.</p>'+
    (p?'':'<div class="dh-pe2"><div id="dhkal"></div><div id="dhrad"></div></div>')+
    '<label class="f">Poznámka<small>Nepovinné</small><input class="inp" name="pozn" maxlength="190" value="'+esc(p?p.pozn:o.pozn||'')+'"></label>'+
    '<p class="err-msg" role="alert" hidden></p></div><div class="dh-db"><strong id="dhpsum"></strong><span style="flex:1"></span>'+(p?'<button type="button" class="btn sm gh" data-kopdny title="Stejný čas a profese na další dny">Kopírovat na další dny</button><button type="button" class="btn sm gh dan" data-smaz>Smazat</button>':'')+'<button type="button" class="btn gh" data-x>Zrušit</button><button type="submit" class="btn pri">Uložit</button></div></form>';
  document.body.appendChild(dl);var f=$('form',dl),er=$('.err-msg',dl);
  if(!p)prekresli();else sum();
  var prfUkaz=function(){$$('[data-prf]',dl).forEach(function(x){x.setAttribute('aria-pressed',x.dataset.prf===prf)})};
  var zav=function(){try{dl.close()}catch(e){}dl.remove()};
  /* změna výchozího času přepíše dny, které nemají vlastní čas */
  /* zaškrtnuté dny dostanou aktuální čas (a profesi); nezaškrtnuté se nemění */
  var naOznacene=function(sPrf){if(p)return sum();Object.keys(SEL).forEach(function(k){if(!V[k])return;V[k].od=f.od.value;V[k].do=f.do.value;if(sPrf)V[k].prf=prf})};
  var sabUkaz=function(){var i=sabK(f.od.value,f.do.value,prf);$$('[data-sab]',dl).forEach(function(x){x.setAttribute('aria-pressed',+x.dataset.sab===i)})};
  sabUkaz();prfUkaz();
  f.addEventListener('input',function(e){var t=e.target;
    if(t.dataset.rd){var v=V[t.dataset.rd];v[t.dataset.rk]=t.value;var li=t.closest('li');if(li){var st=stitek(v);$('small',li).textContent=hm(delka(v.od,v.do));$('em',li).textContent=st.t;if(st.c)li.style.setProperty('--sc',st.c);else li.style.removeProperty('--sc')}sum();return}
    if(t.dataset.rsel!=null){if(t.checked)SEL[t.dataset.rsel]=1;else delete SEL[t.dataset.rsel];$('#dhrad',dl).innerHTML=radky();return}
    if(t.hasAttribute('data-rall')){SEL={};if(t.checked)Object.keys(V).forEach(function(k){SEL[k]=1});$('#dhrad',dl).innerHTML=radky();return}
    if(t.name==='od'||t.name==='do'){sabUkaz();if(p)return sum();var K=Object.keys(SEL);K.forEach(function(k){if(V[k])V[k][t.name]=t.value});if(K.length){$('#dhkal',dl).innerHTML=kal();$('#dhrad',dl).innerHTML=radky();sum()}}});
  f.addEventListener('submit',function(e){e.preventDefault();er.hidden=true;var body;
    if(p){if(!f.od.value||!f.do.value){er.textContent='Vyplňte, od kdy do kdy směna je.';er.hidden=false;return}body={id:p.id,od:f.od.value,do:f.do.value,poznamka:f.pozn.value,profese:prf}}
    else{var K=Object.keys(V).sort();
      if(!f.uid.value){er.textContent='Vyberte, o koho jde.';er.hidden=false;return}
      if(!K.length){er.textContent='Vyberte v kalendáři aspoň jeden den.';er.hidden=false;return}
      if(K.some(function(k){return !V[k].od||!V[k].do})){er.textContent='U každého dne vyplňte Od a Do.';er.hidden=false;return}
      body={id:0,uid:f.uid.value,smeny:K.map(function(k){return {den:k,od:V[k].od,do:V[k].do,profese:V[k].prf||''}}),poznamka:f.pozn.value,profese:prf}}
    var kdo=p?(u0?u0.jmeno:p.uid):(d.lide.filter(function(u){return u.id===body.uid})[0]||{}).jmeno||'';
    $$('button',dl).forEach(function(x){x.disabled=true});
    post('doch_plan_uloz',body).then(function(r){zav();
      zaznamPlan((p?'Upravena směna v rozpisu: '+kdo+' · '+den(p.den)+' '+body.od+'–'+body.do:'Přidány směny do rozpisu: '+kdo+' · '+(r.pocet||0)+' '+skl(r.pocet||0,'směna','směny','směn')+' ('+body.smeny.map(function(x){var px=prfX(x.profese);return den(x.den)+' '+x.od+'–'+x.do+(px?' '+px.nazev:'')}).join(', ')+')')+(p&&prf?' · '+prfNaz():'')+(body.poznamka?' · '+body.poznamka:''));A.toast(p?'Směna upravena.':(r.pocet>1?'Přidáno směn: '+r.pocet+'.':'Směna přidána.')+(r.preskoceno?' Už existující přeskočeno: '+r.preskoceno+'.':''));kresli()}).catch(function(x){$$('button',dl).forEach(function(y){y.disabled=false});er.textContent=x.message;er.hidden=false})});
  dl.addEventListener('click',function(e){if(e.target===dl)return zav();var t=e.target.closest('button,[data-sabnast]');if(!t)return;
    if(t.hasAttribute('data-sabnast')){e.preventDefault();zav();jdiNast('#dhsab');return}
    if(t.hasAttribute('data-x'))return zav();
    if(t.dataset.prf!=null){prf=t.dataset.prf;prfUkaz();sabUkaz();if(p)return;var K=Object.keys(SEL);K.forEach(function(k){if(V[k])V[k].prf=prf});SEL={};return prekresli()}
    if(t.dataset.vz){var v=t.dataset.vz.split('–');f.od.value=hh(v[0]);f.do.value=hh(v[1]);if(p)return sum();naOznacene(false);SEL={};return prekresli()}
    if(t.dataset.sab!=null){var s=SAB[+t.dataset.sab];if(!s)return;f.od.value=hh(s.od);f.do.value=hh(s.do);if(s.profese){prf=s.profese;prfUkaz()}$$('[data-sab]',dl).forEach(function(x){x.setAttribute('aria-pressed',x===t)});if(p)return sum();naOznacene(!!s.profese);SEL={};return prekresli()}
    if(t.hasAttribute('data-kopdny')){zav();return planEditor(null,{uid:p.uid,den:p.den,od:p.od,do:p.do,profese:p.profese||'',pozn:p.pozn,bezDne:true,titul:'Zkopírovat směnu na další dny'})}
    if(t.dataset.kd){var s=t.dataset.kd;if(V[s]){delete V[s];delete SEL[s]}else V[s]={od:f.od.value,do:f.do.value,prf:prf};return prekresli()}
    if(t.dataset.km){M0=new Date(M0.getFullYear(),M0.getMonth()+(+t.dataset.km),1);$('#dhkal',dl).innerHTML=kal();return}
    if(t.dataset.kq){var y=M0.getFullYear(),m=M0.getMonth(),N=new Date(y,m+1,0).getDate();
      for(var j=1;j<=N;j++){var s2=y+'-'+pad(m+1)+'-'+pad(j),w=new Date(y,m,j).getDay(),ok=t.dataset.kq==='vse'||(t.dataset.kq==='pp'&&w>0&&w<6)||(t.dataset.kq==='vik'&&(w===0||w===6));
        if(t.dataset.kq==='nic'){delete V[s2];delete SEL[s2]}else if(ok&&!V[s2])V[s2]={od:f.od.value,do:f.do.value,prf:prf}}
      return prekresli()}
    if(t.dataset.rx){delete V[t.dataset.rx];delete SEL[t.dataset.rx];return prekresli()}
    if(t.hasAttribute('data-smaz'))A.ptej('Smazat směnu z rozpisu?\n\nOdpracovaná docházka se tím nemění.',{ok:'Smazat',nebezp:1}).then(function(ok){if(!ok)return;post('doch_plan_smaz',{id:p.id}).then(function(){zav();zaznamPlan('Smazána směna z rozpisu: '+(u0?u0.jmeno:p.uid)+' · '+den(p.den)+' '+p.od+'–'+p.do+(p.poznamka?' · '+p.poznamka:''));A.toast('Směna smazána z rozpisu.');kresli()}).catch(function(x){er.textContent=x.message;er.hidden=false})})});
  dl.addEventListener('cancel',function(e){e.preventDefault();zav()});
  dl.showModal();(p?f.od:(f.uid.value?f.od:f.uid)).focus()}

/* ----- volno a nepřítomnost (dovolená, nemoc, nemůže…) ----- */
var VTYP={dovolena:'Dovolená',nemoc:'Nemoc',nemuzu:'Nemůže',jine:'Jiné'},VKR={dovolena:'Dov.',nemoc:'Nemoc',nemuzu:'Nemůže',jine:'Volno'};
function volnoMapa(V){var o={};(V||[]).forEach(function(v){var a=new Date(v.od+'T12:00'),b=new Date(v.do+'T12:00');for(var x=a;x<=b;x.setDate(x.getDate()+1))o[v.uid+'|'+dS(x)]=v});return o}
var vRozsah=function(v){return v.od===v.do?den(v.od):den(v.od)+' – '+den(v.do)};
function volnoChip(v,mes){return '<button type="button" class="dh-vol t-'+esc(v.typ)+(v.stav==='ceka'?' ceka':'')+'" data-vol="'+v.id+'" title="'+esc(VTYP[v.typ]+' '+vRozsah(v)+(v.stav==='ceka'?' – čeká na schválení':'')+(v.pozn?' · '+v.pozn:''))+'">'+(mes?VKR[v.typ]:VTYP[v.typ])+(v.stav==='ceka'?' ?':'')+'</button>'}
/* v = existující volno (detail, schválit, zrušit), jinak nové: o {uid, den, lide} */
function volnoOkno(v,o){o=o||{};var adm=ja().role==='admin';
  var lp=v?Promise.resolve([]):o.lide?Promise.resolve(o.lide):get('doch_mesic','&mesic='+stav.mesic).then(function(d){return d.lide});
  lp.then(function(L){var dl=document.createElement('dialog');dl.className='dlg dh-dlg dh-vo';dl.setAttribute('aria-labelledby','dhvo');var typ=v?v.typ:'dovolena';
    var STV={ceka:['warn','čeká na schválení'],schvaleno:['ok','platí'],zamitnuto:['err','zamítnuto'],zruseno:['','zrušeno']};
    dl.innerHTML='<form method="dialog" novalidate><div class="dh-dh"><div><h2 id="dhvo">'+(v?esc(VTYP[v.typ])+' · '+esc(v.jmeno):'Volno / nepřítomnost')+'</h2><p class="mut">'+(v?vRozsah(v)+' · <span class="badge '+(STV[v.stav]||['',''])[0]+'">'+(STV[v.stav]||['',v.stav])[1]+'</span>':'Zapsané správcem platí hned. Směny v těch dnech hlídání rozpisu označí.')+'</p></div><button type="button" class="btn ic gh" data-x aria-label="Zavřít">'+XZAV+'</button></div>'+
      (v?'<div class="dh-voi">'+(v.pozn?'<p>„'+esc(v.pozn)+'“</p>':'')+'<p class="mut">Zadáno '+esc(den(v.vytvoreno)+' '+cas(v.vytvoreno))+(v.zdroj==='admin'?' v administraci':v.zdroj==='profil'?' ve vlastním profilu':' na píchačce')+(v.vyridil?' · vyřídil(a) '+esc(v.vyridil):'')+'</p></div>'+
        (v.stav==='ceka'&&adm?'<label class="f">Odpověď <small>(nepovinné, uvidí ji na píchačce)</small><input class="inp" name="odp" maxlength="300" autocomplete="off"></label>':''):
       '<label class="f">Kdo<select class="inp" name="uid"><option value="">Vyberte…</option>'+L.filter(function(u){return u.aktivni!==false}).map(function(u){return '<option value="'+esc(u.id)+'"'+(u.id===o.uid?' selected':'')+'>'+esc(u.jmeno)+'</option>'}).join('')+'</select></label>'+
       '<div class="f"><span>Druh</span><div class="seg dh-vos" role="group" aria-label="Druh volna">'+Object.keys(VTYP).map(function(k){return '<button type="button" data-vt="'+k+'" aria-pressed="'+(k===typ)+'">'+VTYP[k]+'</button>'}).join('')+'</div></div>'+
       '<div class="dh-2c"><label class="f">Od<input class="inp" type="date" name="od" value="'+(o.den||dnesS())+'"></label><label class="f">Do (včetně)<input class="inp" type="date" name="do" value="'+(o.den||dnesS())+'"></label></div>'+
       '<label class="f">Poznámka<input class="inp" name="pozn" maxlength="300" autocomplete="off" placeholder="nepovinné"></label>')+
      '<p class="err-msg" role="alert" hidden></p><div class="dh-db">'+(v&&(v.stav==='ceka'||v.stav==='schvaleno')?'<button type="button" class="btn sm gh dan" data-vzr>Zrušit volno</button>':'')+'<span style="flex:1"></span><button type="button" class="btn gh" data-x>Zavřít</button>'+
      (v?(v.stav==='ceka'&&adm?'<button type="button" class="btn" data-vza>Zamítnout</button><button type="button" class="btn pri" data-vsch>Schválit</button>':''):'<button type="submit" class="btn pri">Uložit volno</button>')+'</div></form>';
    document.body.appendChild(dl);var f=$('form',dl),er=$('.err-msg',dl),zav=function(){try{dl.close()}catch(e){}dl.remove()};
    var chy=function(x){$$('button',dl).forEach(function(b){b.disabled=false});er.textContent=x.message;er.hidden=false};
    var akce=function(body,txt,zaz){$$('button',dl).forEach(function(b){b.disabled=true});post('doch_volno',body).then(function(){try{KK.zaznam('Docházka',zaz)}catch(e){}zav();A.toast(txt);kresli()}).catch(chy)};
    if(!v)f.addEventListener('input',function(){if(f.do.value<f.od.value)f.do.value=f.od.value});
    dl.addEventListener('click',function(e){if(e.target===dl)return zav();var t=e.target.closest('button');if(!t)return;
      if(t.hasAttribute('data-x'))return zav();
      if(t.dataset.vt){typ=t.dataset.vt;$$('[data-vt]',dl).forEach(function(b){b.setAttribute('aria-pressed',b===t)});return}
      var popis=v?v.jmeno+' – '+VTYP[v.typ].toLowerCase()+' '+vRozsah(v):'';
      if(t.hasAttribute('data-vzr'))return A.ptej('Zrušit '+VTYP[v.typ].toLowerCase()+' '+vRozsah(v)+'?',{ok:'Zrušit volno',nebezp:1}).then(function(ok){if(ok)akce({akce:'zrus',id:v.id},'Volno zrušeno.',popis+' – zrušeno')});
      if(t.hasAttribute('data-vsch')||t.hasAttribute('data-vza')){var ok=t.hasAttribute('data-vsch'),odp=f.odp?f.odp.value.trim():'';return akce({akce:'vyridit',id:v.id,schvalit:ok,odpoved:odp},ok?'Volno schváleno.':'Volno zamítnuto.',popis+' – '+(ok?'schváleno':'zamítnuto')+(odp?' ('+odp+')':''))}});
    f.addEventListener('submit',function(e){e.preventDefault();if(v)return;er.hidden=true;
      if(!f.uid.value){er.textContent='Vyberte, o koho jde.';er.hidden=false;return}
      var u=L.filter(function(x){return x.id===f.uid.value})[0]||{jmeno:''},b={akce:'pridat',uid:f.uid.value,typ:typ,od:f.od.value,do:f.do.value,pozn:f.pozn.value.trim()};
      akce(b,VTYP[typ]+' zapsána: '+u.jmeno.split(' ')[0]+'.',u.jmeno+' – zapsáno: '+VTYP[typ].toLowerCase()+' '+vRozsah({od:b.od,do:b.do})+(b.pozn?' ('+b.pozn+')':''))});
    dl.addEventListener('cancel',function(e){e.preventDefault();zav()});dl.showModal()}).catch(function(x){A.toast(x.message,1)})}

/* ----- ke schválení ----- */
/* žádost obsluhy o úpravu: původní vs. navržený čas */
var ZST={ceka:['warn','čeká'],schvaleno:['ok','schváleno'],zamitnuto:['err','zamítnuto'],zruseno:['','staženo']};
var usek=function(p,o){return cas(p)+' – '+(o?cas(o)+(o.slice(0,10)!==p.slice(0,10)?' ('+den(o)+')':''):'stále v práci')};
function zadostHtml(z,smi){var N=z.navrh,P=z.puvodni,O=N.odchod||(P&&P.odchod);
  var zm=function(a,b){return P&&a!==b?' class="zm"':''};
  return '<section class="card dh-kk dh-zd"><span class="badge warn">'+(z.typ==='nova'?'Doplnit směnu':'Žádost o úpravu')+'</span>'+
    '<div><b>'+esc(z.jmeno)+' · '+den(N.prichod)+' '+N.prichod.slice(0,4)+'</b>'+
    '<div class="dh-zv">'+(P?'<span><em>Původně</em><s>'+usek(P.prichod,P.odchod)+'</s>'+(P.min!=null?' · '+hm(P.min):'')+'</span>':'')+
      '<span><em>'+(P?'Navrženo':'Směna')+'</em><b><i'+zm(P&&P.prichod,N.prichod)+'>'+cas(N.prichod)+'</i> – <i'+zm(P&&P.odchod,O)+'>'+(O?cas(O)+(O.slice(0,10)!==N.prichod.slice(0,10)?' ('+den(O)+')':''):'stále v práci')+'</i></b>'+(N.min!=null?' · '+hm(N.min):'')+(P&&P.min!=null&&N.min!=null&&N.min!==P.min?' <span class="dh-zr">'+(N.min>P.min?'+':'−')+hm(Math.abs(N.min-P.min))+'</span>':'')+'</span></div>'+
    '<small>'+(z.duvod?'„'+esc(z.duvod)+'“ · ':'')+'podáno '+esc(den(z.vytvoreno)+' '+cas(z.vytvoreno))+(z.zdroj==='profil'?' ve vlastním profilu':' na píchačce')+'</small>'+
    (z.zmeneno?'<small class="dh-zw">⚠ '+esc(z.zmeneno)+'</small>':'')+'</div>'+
    '<div class="row">'+(z.zaznam?'<button type="button" class="btn sm gh" data-zaz="'+z.zaznam+'">Záznam</button>':'')+
    (smi?'<button type="button" class="btn sm" data-zam="'+z.id+'">Zamítnout</button><button type="button" class="btn sm pri" data-zsch="'+z.id+'"'+(/smazán/.test(z.zmeneno||'')?' disabled':'')+'>Schválit</button>':'<span class="mut">Schvaluje správce</span>')+'</div></section>'}
function vyrizenaHtml(z){var st=ZST[z.stav]||['',z.stav],N=z.navrh,P=z.puvodni;
  return '<li><span class="badge '+st[0]+'">'+st[1]+'</span><span><b>'+esc(z.jmeno)+' · '+den(N.prichod)+'</b> '+(P?'<s>'+usek(P.prichod,P.odchod)+'</s> → ':'doplnit ')+usek(N.prichod,N.odchod||(P&&P.odchod))+
    '<small>'+(z.vyrizeno?esc(den(z.vyrizeno)+' '+cas(z.vyrizeno)):'')+(z.vyridil?' · '+esc(z.vyridil):'')+(z.odpoved?' · '+esc(z.odpoved):'')+'</small></span>'+(z.zaznam?'<button type="button" class="btn sm gh" data-zaz="'+z.zaznam+'">Záznam</button>':'')+'</li>'}
/* zamítnutí: vlastní okno s nepovinným důvodem (žádné prompt) */
function zamitnout(z){return new Promise(function(res){var dl=document.createElement('dialog');dl.className='dlg dh-dlg dh-pot';dl.setAttribute('aria-labelledby','dhzm');
  dl.innerHTML='<form method="dialog" novalidate><h2 id="dhzm">Zamítnout žádost?</h2><p class="mut">'+esc(z.jmeno)+' · '+den(z.navrh.prichod)+'. Docházka zůstane beze změny a zamítnutí uvidí na píchačce.</p>'+
    '<label class="f">Důvod pro obsluhu <small>(nepovinné)</small><input class="inp" name="d" maxlength="300" autocomplete="off" placeholder="např. Podle rozpisu jste začínal(a) v 8:00"></label>'+
    '<div class="dh-db"><span style="flex:1"></span><button type="button" class="btn gh" data-n>Zpět</button><button type="submit" class="btn dan2">Zamítnout</button></div></form>';
  document.body.appendChild(dl);var hot=false,konec=function(v){if(hot)return;hot=true;try{dl.close()}catch(e){}dl.parentNode&&dl.parentNode.removeChild(dl);res(v)};
  $('[data-n]',dl).onclick=function(){konec(null)};dl.addEventListener('cancel',function(e){e.preventDefault();konec(null)});
  $('form',dl).addEventListener('submit',function(e){e.preventDefault();konec($('[name=d]',dl).value.trim())});
  dl.showModal();$('[name=d]',dl).focus()})}
function kontrola(b){return get('doch_kontrola').then(function(d){var ZZ=d.zarZadosti||[],ZC=d.zadosti||[],ZV=d.vyrizene||[],smi=!!d.smiSchvalit,VYM=d.vymeny||[],VYP=VYM.filter(function(v){return v.stav==='prevzato'}),VYN=VYM.filter(function(v){return v.stav==='nabidka'});pocetKontrol(d.zaznamy.length+ZC.length+(d.volno||[]).length+VYP.length+ZZ.length);
  var smT=function(v){return den(v.den)+' '+v.od+'–'+v.do+(v.profeseNazev?' · '+v.profeseNazev:'')};
  var typ=function(z){return z.rucne&&z.stav!=='ke_kontrole'?['warn','Čas zapsán ručně']:z.doplneno?['warn','Doplněno obsluhou']:['err','Neukončeno']};
  var VC=d.volno||[],VD2=d.volnoDal||[];
  b.innerHTML=(ZZ.length?'<h2 class="dh-zk">Zařízení s píchačkou <span>'+ZZ.length+'</span></h2><p class="mut dh-kp">Žádosti z píchačky na novém mobilu nebo PC. Povolujte jen zařízení, o kterých víte.</p>'+ZZ.map(function(z){return '<section class="card dh-kk"><span class="badge warn">Zařízení</span><div><b>'+esc(z.nazev||'Zařízení')+'</b><span>'+(z.kdo?'žádá '+esc(z.kdo):'jméno neuvedeno')+'</span>'+
      '<small>'+esc(z.zarizeni||'')+' · podáno '+esc(den(z.created_at)+' '+cas(z.created_at))+'</small></div>'+
      '<div class="row">'+(smi?'<button type="button" class="btn sm" data-zarne="'+z.id+'">Zamítnout</button><button type="button" class="btn sm pri" data-zarok="'+z.id+'">Povolit</button>':'<span class="mut">Povoluje správce</span>')+'</div></section>'}).join(''):'')+
    (VYP.length?'<h2 class="dh-zk">Výměny směn <span>'+VYP.length+'</span></h2>'+VYP.map(function(v){return '<section class="card dh-kk"><span class="badge warn">Výměna</span><div><b>'+esc(v.jmeno)+' → '+esc(v.komuJmeno)+'</b><span>'+esc(smT(v))+'</span>'+
      '<small>'+(v.pozn?'„'+esc(v.pozn)+'“ · ':'')+'nabídnuto '+esc(den(v.vytvoreno)+' '+cas(v.vytvoreno))+', převzato '+esc(den(v.prevzato)+' '+cas(v.prevzato))+'</small></div>'+
      '<div class="row">'+(smi?'<button type="button" class="btn sm" data-vyz="'+v.id+'">Zamítnout</button><button type="button" class="btn sm pri" data-vys="'+v.id+'">Schválit výměnu</button>':'<span class="mut">Schvaluje správce</span>')+'</div></section>'}).join(''):'')+
    (VC.length?'<h2 class="dh-zk">Žádosti o volno <span>'+VC.length+'</span></h2>'+VC.map(function(v){return '<section class="card dh-kk"><span class="badge warn">'+esc(VTYP[v.typ])+'</span><div><b>'+esc(v.jmeno)+' · '+vRozsah(v)+'</b>'+
      (v.smeny&&v.smeny.length?'<small class="dh-zw">⚠ V těch dnech má '+v.smeny.length+' '+skl(v.smeny.length,'směnu','směny','směn')+': '+v.smeny.map(function(p){return den(p.den)+' '+p.od+'–'+p.do}).join(', ')+' – po schválení je přeobsaďte</small>':'<small>V těch dnech nemá žádnou směnu.</small>')+
      '<small>'+(v.pozn?'„'+esc(v.pozn)+'“ · ':'')+'podáno '+esc(den(v.vytvoreno)+' '+cas(v.vytvoreno))+(v.zdroj==='profil'?' ve vlastním profilu':' na píchačce')+'</small></div>'+
      '<div class="row">'+(smi?'<button type="button" class="btn sm" data-vza2="'+v.id+'">Zamítnout</button><button type="button" class="btn sm pri" data-vsch2="'+v.id+'">Schválit</button>':'<span class="mut">Schvaluje správce</span>')+'</div></section>'}).join(''):'')+
    (ZC.length?'<h2 class="dh-zk">Žádosti obsluhy o úpravu <span>'+ZC.length+'</span></h2><p class="mut dh-kp">Podané na píchačce po zadání PINu. Do docházky a výkazů se propíšou až po schválení'+(smi?'':' – schvaluje jen správce')+'.</p>'+ZC.map(function(z){return zadostHtml(z,smi)}).join('')+(d.zaznamy.length?'<h2 class="dh-zk">Záznamy ke kontrole <span>'+d.zaznamy.length+'</span></h2>':''):'')+
    (d.zaznamy.length?d.zaznamy.map(function(z){var t=typ(z),muze=z.odchod||z.probiha;return '<section class="card dh-kk"><span class="badge '+t[0]+'">'+t[1]+'</span>'+
    '<div><b>'+esc(z.jmeno)+' · '+den(z.prichod)+'</b><span>'+cas(z.prichod)+' – '+(z.odchod?cas(z.odchod)+(z.doplneno?' (doplněno)':''):z.probiha?'stále v práci':'?')+(z.odchod?' · '+hm(z.min):'')+'</span><small>'+esc(z.poznamka||(z.doplneno?'':'Uzavřeno automaticky. Doplňte odchod přes Upravit.'))+'</small></div>'+
    '<div class="row"><button type="button" class="btn sm" data-zaz="'+z.id+'">Upravit</button>'+(z.navrh?'<button type="button" class="btn sm pri" data-knav="'+z.id+'" title="Konec směny podle rozpisu">Doplnit '+casDt(z.navrh)+' a schválit</button>':'<button type="button" class="btn sm pri" data-schval="'+z.id+'"'+(muze?'':' disabled title="Nejdřív doplňte odchod"')+'>Schválit</button>')+'</div></section>'}).join(''):
    (ZC.length||VYP.length||VC.length||ZZ.length?'':'<div class="card"><p class="mut" style="margin:0">Nic ke schválení. Žádosti obsluhy o úpravu, neukončené směny, časy doplněné obsluhou a ručně změněné časy se objeví tady.</p></div>'))+
    (VYN.length?'<details class="card dh-zh"><summary>Nabídnuté směny, které si zatím nikdo nevzal ('+VYN.length+')</summary><ul>'+VYN.map(function(v){return '<li><span class="badge">⇄</span><span><b>'+esc(v.jmeno)+'</b> '+esc(smT(v))+(v.pozn?'<small>„'+esc(v.pozn)+'“</small>':'')+'</span>'+(smi?'<button type="button" class="btn sm gh" data-vyz="'+v.id+'">Zrušit nabídku</button>':'')+'</li>'}).join('')+'</ul></details>':'')+
    (VD2.length?'<details class="card dh-zh"><summary>Schválené volno na 60 dní dopředu ('+VD2.length+')</summary><ul>'+VD2.map(function(v){return '<li><span class="badge ok">'+esc(VTYP[v.typ])+'</span><span><b>'+esc(v.jmeno)+'</b> '+vRozsah(v)+(v.pozn?'<small>„'+esc(v.pozn)+'“</small>':'')+'</span><button type="button" class="btn sm gh" data-vdet="'+v.id+'">Detail</button></li>'}).join('')+'</ul></details>':'')+
    (ZV.length?'<details class="card dh-zh"><summary>Vyřízené žádosti za 30 dní ('+ZV.length+')</summary><ul>'+ZV.map(vyrizenaHtml).join('')+'</ul></details>':'');
  var GN={zar:'Zařízení',vym:'Výměny',volno:'Volno',zad:'Žádosti obsluhy',zaz:'Záznamy'},GC={},cur='zaz';
  Array.prototype.forEach.call(b.children,function(el){if(el.tagName==='DETAILS'){cur=null;return}
    if(el.tagName==='H2'){var tx=el.textContent;cur=/^Zařízení/.test(tx)?'zar':/^Výměny/.test(tx)?'vym':/^Žádosti o volno/.test(tx)?'volno':/^Žádosti obsluhy/.test(tx)?'zad':'zaz'}
    else if(cur==='zaz'&&el.classList.contains('dh-kk')&&el.querySelector('[data-zsch]'))cur='zad';
    if(cur){el.dataset.grp=cur;if(el.classList.contains('dh-kk'))GC[cur]=(GC[cur]||0)+1}});
  var bezP={vym:VYP.slice(),volno:VC.filter(function(v){return !(v.smeny&&v.smeny.length)}),zaz:d.zaznamy.filter(function(z){return z.odchod&&!z.navrh&&!z.probiha})},
    nBez=bezP.vym.length+bezP.volno.length+bezP.zaz.length,fg=b.dataset.fg||'';
  var typy=Object.keys(GC).filter(function(k){return GC[k]});
  if(typy.length>1||(smi&&nBez)){var bar=document.createElement('div');bar.className='dh-ib';
    bar.innerHTML='<div class="dh-ibc">'+(typy.length>1?'<button type="button" class="dh-chip'+(fg?'':' on')+'" data-fg="">Vše <b>'+typy.reduce(function(a,k){return a+GC[k]},0)+'</b></button>'+typy.map(function(k){return '<button type="button" class="dh-chip'+(fg===k?' on':'')+'" data-fg="'+k+'">'+GN[k]+' <b>'+GC[k]+'</b></button>'}).join(''):'')+'</div>'+
      (smi&&nBez?'<button type="button" class="btn sm pri" data-vse>Schválit vše bez problému ('+nBez+')</button>':'');
    b.insertBefore(bar,b.firstChild)}
  var fgAplikuj=function(){$$('[data-grp]',b).forEach(function(el){el.hidden=!!fg&&el.dataset.grp!==fg});$$('[data-fg]',b).forEach(function(c){c.classList.toggle('on',c.dataset.fg===fg)})};fgAplikuj();
  var vseSchval=function(){var sezn=[];bezP.vym.forEach(function(v){sezn.push({t:'Výměna '+v.jmeno+' → '+v.komuJmeno,f:function(){return post('doch_vymeny',{id:v.id,schvalit:true})}})});
    bezP.volno.forEach(function(v){sezn.push({t:'Volno '+v.jmeno+' '+vRozsah(v),f:function(){return post('doch_volno',{akce:'vyridit',id:v.id,schvalit:true,odpoved:''})}})});
    bezP.zaz.forEach(function(z){sezn.push({t:'Záznam '+z.jmeno+' '+den(z.prichod),f:function(){return post('doch_schval',{id:z.id})}})});
    A.ptej('Schválit vše bez problému ('+sezn.length+' '+skl(sezn.length,'položka','položky','položek')+')?\n\nSchválí se výměny směn, volno bez naplánovaných směn a záznamy s doplněným odchodem. Žádosti obsluhy o úpravu a volno s kolizí zůstanou k ručnímu posouzení.\n\nZměna se zapíše do historie.',{ok:'Schválit vše'}).then(function(ok){if(!ok)return;var hotovo=0,chyb=0;
      sezn.reduce(function(p,x){return p.then(function(){return x.f().then(function(){hotovo++},function(){chyb++})})},Promise.resolve()).then(function(){
        try{KK.zaznam('Docházka','Hromadné schválení bez problému: '+hotovo+' z '+sezn.length+(chyb?' ('+chyb+' se nepodařilo)':'')+' – '+sezn.map(function(x){return x.t}).slice(0,8).join('; ')+(sezn.length>8?'…':''))}catch(e){}
        A.toast('Schváleno '+hotovo+(chyb?', '+chyb+' se nepodařilo':'')+'.',chyb?1:0);kresli()})})};
  var vyrid=function(z,ok,odp,t){var sec=t.closest('section');$$('button',sec).forEach(function(x){x.disabled=true});
    post('doch_zadost_vyrid',{id:z.id,schvalit:ok,odpoved:odp||''}).then(function(){var N=z.navrh;
      try{KK.zaznam('Docházka',z.jmeno+' – '+(ok?'schválena':'zamítnuta')+' žádost č. '+z.id+' ('+(z.typ==='nova'?'doplnit směnu ':'úprava ')+den(N.prichod)+' '+usek(N.prichod,N.odchod||(z.puvodni&&z.puvodni.odchod))+')'+(odp?' – '+odp:''))}catch(e){}
      A.toast(ok?'Schváleno – změna je v docházce.':'Žádost zamítnuta.');kresli()}).catch(function(x){$$('button',sec).forEach(function(y){y.disabled=false});A.toast(x.message,1)})};
  b.onclick=function(e){var t=e.target.closest('button');if(!t)return;
    if(t.dataset.fg!==undefined){fg=t.dataset.fg;b.dataset.fg=fg;return fgAplikuj()}
    if(t.hasAttribute('data-vse'))return vseSchval();
    var zid=t.dataset.zsch||t.dataset.zam,z=zid&&ZC.filter(function(x){return x.id===+zid})[0];
    if(z&&t.dataset.zsch)return vyrid(z,true,'',t);
    if(z&&t.dataset.zam)return zamitnout(z).then(function(odp){if(odp!==null)vyrid(z,false,odp,t)});
    if(t.dataset.zaz)return editor(+t.dataset.zaz);
    var vid=t.dataset.vsch2||t.dataset.vza2;if(vid){var vv=VC.filter(function(x){return x.id===+vid})[0];if(!vv)return;var okv=!!t.dataset.vsch2;
      var jd=function(odp){t.disabled=true;post('doch_volno',{akce:'vyridit',id:vv.id,schvalit:okv,odpoved:odp||''}).then(function(){try{KK.zaznam('Docházka',vv.jmeno+' – '+VTYP[vv.typ].toLowerCase()+' '+vRozsah(vv)+' – '+(okv?'schváleno':'zamítnuto')+(odp?' ('+odp+')':''))}catch(e){}A.toast(okv?'Volno schváleno.':'Volno zamítnuto.');kresli()}).catch(function(x){t.disabled=false;A.toast(x.message,1)})};
      return okv?jd(''):volnoOkno(vv)}
    if(t.dataset.zarok||t.dataset.zarne){var zok=!!t.dataset.zarok,zz=ZZ.filter(function(x){return x.id===+(t.dataset.zarok||t.dataset.zarne)})[0];if(!zz)return;t.disabled=true;
      return post('doch_zar_vyrid',{id:zz.id,povolit:zok}).then(function(){try{KK.zaznam('Docházka',(zok?'povoleno':'zamítnuto')+' zařízení s píchačkou na žádost: '+zz.nazev+(zz.kdo?' ('+zz.kdo+')':''))}catch(e){}A.toast(zok?'Zařízení povoleno. Píchačka se na něm do minuty sama otevře.':'Žádost zamítnuta.');kresli()}).catch(function(x){t.disabled=false;A.toast(x.message,1)})}
    var yid=t.dataset.vys||t.dataset.vyz;if(yid){var vy=VYM.filter(function(x){return x.id===+yid})[0];if(!vy)return;var oky=!!t.dataset.vys;t.disabled=true;
      return post('doch_vymeny',{id:vy.id,schvalit:oky}).then(function(){try{KK.zaznam('Docházka','Výměna směny '+smT(vy)+': '+vy.jmeno+(vy.komuJmeno?' → '+vy.komuJmeno:'')+' – '+(oky?'schválena':vy.stav==='nabidka'?'nabídka zrušena':'zamítnuta'))}catch(e){}A.toast(oky?'Schváleno – směna je teď v rozpisu u '+vy.komuJmeno+'.':vy.stav==='nabidka'?'Nabídka zrušena.':'Výměna zamítnuta, směna zůstává původnímu.');kresli()}).catch(function(x){t.disabled=false;A.toast(x.message,1)})}
    if(t.dataset.vdet){var vd=VD2.filter(function(x){return x.id===+t.dataset.vdet})[0];if(vd)return volnoOkno(vd)}
    if(t.dataset.knav){var zk=d.zaznamy.filter(function(x){return x.id===+t.dataset.knav})[0];if(zk)return ukoncit(t,{id:zk.id,jmeno:zk.jmeno,navrh:zk.navrh})}
    if(t.dataset.schval){t.disabled=true;post('doch_schval',{id:+t.dataset.schval}).then(function(){A.toast('Schváleno.');kresli()}).catch(function(x){t.disabled=false;A.toast(x.message,1)})}};
}).catch(function(x){chyba(b,x)})}


/* ----- Lidé: karta člověka (úvazek, hodiny tento měsíc, dovolená, žádosti) ----- */
function pracDny(od,dd,rok){var a=new Date(Math.max(+new Date(od+'T12:00:00'),+new Date(rok+'-01-01T12:00:00'))),z=new Date(Math.min(+new Date(dd+'T12:00:00'),+new Date(rok+'-12-31T12:00:00'))),n=0;
  for(;a<=z;a.setDate(a.getDate()+1)){var w=a.getDay();if(w>0&&w<6)n++}return n}
function lide(b){var rok=new Date().getFullYear(),mes=mesicS(new Date());
  return Promise.all([get('doch_mesic','&mesic='+mes),get('doch_volno','&od='+rok+'-01-01&do='+rok+'-12-31'),get('doch_nast')]).then(function(r){
    var Mx=r[0],U=(Mx.lide||[]).filter(function(u){return u.eviduje}),VO=r[1].volno||[],N=r[2].nast,nar=+N.narokDovolene||0,pen=!!N.penize,adm=ja().role==='admin';
    pocetKontrol(Mx.kontrola);
    var kresliL=function(b){var Lf=U.filter(fJmeno);
      b.innerHTML='<p class="mut dh-lp">Hodiny za '+MES[+mes.slice(5,7)-1]+' '+mes.slice(0,4)+', dovolená za rok '+rok+(nar?' (nárok '+nar+' '+skl(nar,'den','dny','dnů')+')':'')+'. Kliknutím na kartu otevřete výkaz člověka.</p>'+
        (Lf.length?'<div class="dh-lg">'+Lf.map(function(u){
          var Z=Mx.zaznamy.filter(function(z){return z.uid===u.id&&z.pocita}),min=Z.reduce(function(a,z){return a+z.min},0),kcc=pen&&u.sazba?Math.round(min/60*u.sazba):null;
          var mu=VO.filter(function(v){return v.uid===u.id&&v.typ==='dovolena'}),cerp=mu.filter(function(v){return v.stav==='schvaleno'}).reduce(function(a,v){return a+pracDny(v.od,v.do,rok)},0),ceka=mu.filter(function(v){return v.stav==='ceka'}).reduce(function(a,v){return a+pracDny(v.od,v.do,rok)},0);
          var dnes=new Date().toISOString().slice(0,10),pri=VO.filter(function(v){return v.uid===u.id&&v.stav==='schvaleno'&&v.do>=dnes}).sort(function(a,c){return a.od<c.od?-1:1})[0];
          var pct=nar?Math.min(100,Math.round(cerp/nar*100)):0;
          return '<section class="card dh-lk" tabindex="0" data-lk="'+esc(u.id)+'">'+
            '<div class="dh-lkh">'+avatar(u,'dh-av')+'<span><b>'+esc(u.jmeno)+'</b><small>'+esc(u.uvazek||'bez úvazku')+(pen&&u.sazba?' · '+esc(String(u.sazba).replace('.',','))+' Kč/h':'')+'</small></span></div>'+
            '<dl class="dh-lkd"><div><dt>Hodin tento měsíc</dt><dd>'+hd(min)+' h'+(kcc!=null?' · '+kc(kcc):'')+'</dd></div>'+
            (u.uvazek==='DPP'?'<div><dt>DPP za rok</dt><dd>'+hd(u.dppRok||0)+' / '+N.dppLimit+' h</dd></div>':'')+
            (nar?'<div><dt>Dovolená</dt><dd>zbývá <b>'+Math.max(0,nar-cerp)+'</b> z '+nar+' '+skl(nar,'dne','dnů','dnů')+(ceka?' <span class="badge warn">čeká '+ceka+'</span>':'')+'</dd><span class="dh-lkb"><i style="width:'+pct+'%"></i></span></div>':'')+
            '<div><dt>Nejbližší volno</dt><dd>'+(pri?esc(VTYP[pri.typ])+' '+vRozsah(pri):'—')+'</dd></div></dl>'+
            '<div class="dh-lka"><button type="button" class="btn sm" data-lv="'+esc(u.id)+'">Výkaz</button><button type="button" class="btn sm gh" data-ls="'+esc(u.id)+'">+ Směna</button></div></section>'}).join('')+'</div>':'<div class="card"><p class="mut" style="margin:0">'+(fAktivni()?'Nikdo nevyhovuje hledání.':'Zatím nikdo nemá zapnutou evidenci docházky'+(adm?' – zapnete ji v Nastavení.':'.'))+'</p></div>')};
    FK=kresliL;kresliL(b);
    b.onclick=function(e){var t=e.target.closest('button');var k=e.target.closest('[data-lk]');if(!k)return;var id=k.dataset.lk;
      if(t&&t.dataset.ls)return pridat({uid:id});
      stav.uid=id;stav.tab='mesic';history.replaceState(null,'','#dochazka/mesic');$$('[data-tab]',M).forEach(function(x){x.setAttribute('aria-pressed',x.dataset.tab==='mesic')});kresli()}
  }).catch(function(x){chyba(b,x)})}

/* ----- nastavení (správce) ----- */
function nastaveni(b){var znovu=function(){return nastaveni(b)};return Promise.all([get('doch_nast'),get('doch_uziv')]).then(function(r){var n=r[0].nast,Z=r[0].zarizeni,U=r[1].lide;
  var PR=(r[0].profese||[]).map(function(x){return {id:x.id,nazev:x.nazev,barva:x.barva}}),PU=r[0].profesePouziti||{},PRzm=false;
  var prfHtml=function(){return '<div class="dh-prfh"><div><h2>Profese u směn</h2><p class="mut" style="margin:0">Vybírají se u každé směny v rozpisu. V tomto pořadí se řadí i přehled dne a Směny „Podle profese“.</p></div><button type="button" class="btn sm" data-prfadd>+ Přidat profesi</button></div>'+
    '<ul class="dh-prfl">'+PR.map(function(x,i){return '<li><input type="color" class="dh-prfc" data-pc="'+i+'" value="'+esc(x.barva)+'" aria-label="Barva profese '+esc(x.nazev)+'"><input class="inp" data-pn="'+i+'" value="'+esc(x.nazev)+'" maxlength="40" aria-label="Název profese"><small class="mut">'+(PU[x.id]?PU[x.id]+' '+skl(PU[x.id],'směna','směny','směn'):x.id?'zatím nepoužitá':'nová')+'</small>'+
      '<button type="button" class="btn ic gh" data-pmv="'+i+'|-1" aria-label="Posunout výš"'+(i?'':' disabled')+'>↑</button><button type="button" class="btn ic gh" data-pmv="'+i+'|1" aria-label="Posunout níž"'+(i<PR.length-1?'':' disabled')+'>↓</button><button type="button" class="btn sm gh dan" data-pdel="'+i+'">Odebrat</button></li>'}).join('')+'</ul>'+
    '<div class="dh-db"><span class="mut" id="dhprfm">'+(PRzm?'Neuložené změny':'')+'</span><span style="flex:1"></span><button type="button" class="btn pri" data-prfsave'+(PRzm?'':' disabled')+'>Uložit profese</button></div>'};
  var SB=(r[0].sablony||[]).map(function(x){return {id:x.id,nazev:x.nazev,od:x.od,do:x.do,profese:x.profese||'',barva:x.barva}}),SBzm=false;
  var h5=function(t){return t&&t.length<5?'0'+t:t};
  var sbHtml=function(){return '<div class="dh-prfh"><div><h2>Šablony směn</h2><p class="mut" style="margin:0">Ve Směnách se nabízejí po kliknutí na + v buňce (přidání jedním klikem) a v okně Přidat směny. Profese je nepovinná – bez ní dostane směna profesi skupiny, do které ji přidáváte.</p></div><button type="button" class="btn sm" data-sbadd>+ Přidat šablonu</button></div>'+
    (SB.length?'<ul class="dh-prfl dh-sbl">'+SB.map(function(x,i){return '<li><input type="color" class="dh-prfc" data-sc="'+i+'" value="'+esc(x.barva)+'" aria-label="Barva šablony '+esc(x.nazev)+'"><input class="inp" data-sn="'+i+'" value="'+esc(x.nazev)+'" maxlength="40" aria-label="Název šablony">'+
      '<span class="dh-sbc"><input class="inp" type="time" data-so="'+i+'" value="'+esc(h5(x.od))+'" aria-label="Od"><span>–</span><input class="inp" type="time" data-sd="'+i+'" value="'+esc(h5(x.do))+'" aria-label="Do"></span>'+
      '<select class="inp" data-sp="'+i+'" aria-label="Výchozí profese"><option value="">Bez výchozí profese</option>'+PR.filter(function(p){return p.id}).map(function(p){return '<option value="'+esc(p.id)+'"'+(p.id===x.profese?' selected':'')+'>'+esc(p.nazev)+'</option>'}).join('')+'</select>'+
      '<button type="button" class="btn ic gh" data-smv="'+i+'|-1" aria-label="Posunout výš"'+(i?'':' disabled')+'>↑</button><button type="button" class="btn ic gh" data-smv="'+i+'|1" aria-label="Posunout níž"'+(i<SB.length-1?'':' disabled')+'>↓</button><button type="button" class="btn sm gh dan" data-sdel="'+i+'">Odebrat</button></li>'}).join('')+'</ul>':'<p class="mut">Zatím žádné šablony. Přidejte třeba Ranní 7:00–15:00 a Odpolední 14:00–22:00.</p>')+
    '<div class="dh-db"><span class="mut" id="dhsbm">'+(SBzm?'Neuložené změny':'')+'</span><span style="flex:1"></span><button type="button" class="btn pri" data-sbsave'+(SBzm?'':' disabled')+'>Uložit šablony</button></div>'};
  var sbKresli=function(f){var c=$('#dhsab',b);c.innerHTML=sbHtml();if(f!=null){var i=$('[data-sn="'+f+'"]',c);if(i){i.focus();i.select()}}};
  var sbZm=function(){SBzm=true;var m=$('#dhsbm',b),s=$('[data-sbsave]',b);if(m)m.textContent='Neuložené změny';if(s)s.disabled=false};
  var prfKresli=function(f){var c=$('#dhprf',b);c.innerHTML=prfHtml();if(f!=null){var i=$('[data-pn="'+f+'"]',c);if(i){i.focus();i.select()}}};
  var prfZm=function(){PRzm=true;var m=$('#dhprfm',b),s=$('[data-prfsave]',b);if(m)m.textContent='Neuložené změny';if(s)s.disabled=false};
  var sw=function(k,t,s){return '<div class="dh-nr"><span><b>'+t+'</b><small>'+s+'</small></span><label class="sw"><input type="checkbox" data-n="'+k+'"'+(n[k]?' checked':'')+'><span aria-hidden="true"></span><i class="sr">'+t+'</i></label></div>'};
  b.innerHTML='<div class="dh-2"><section class="card"><h2>Nastavení docházky</h2>'+
    sw('penize','Počítat peníze','Částka podle hodinové sazby v měsíci a ve výkazu')+
    '<div class="dh-nr"><span><b>Automatické uzavření směny</b><small>Otevřené směny dostanou stav „Neukončeno – ke kontrole“</small></span><input class="inp" type="time" data-n="uzavreni" value="'+esc(n.uzavreni)+'" style="width:130px" aria-label="Čas automatického uzavření"></div>'+
    '<div class="dh-nr"><span><b>Pozdní příchod</b><small>Kolik minut po začátku směny je příchod ještě v pořádku (zelená). Později = oranžová.</small></span><span class="dh-tol"><input class="inp" type="number" min="0" max="120" step="1" inputmode="numeric" data-n="tolerance" value="'+(n.tolerance!=null?+n.tolerance:5)+'" aria-label="Tolerance pozdního příchodu v minutách"> min</span></div>'+
    '<div class="dh-nr"><span><b>Zapomenutý odchod</b><small>Kolik minut po konci směny z rozpisu upozornit, že někdo nepíchl odchod (bez rozpisu po 12 h). 0 = nehlídat.</small></span><span class="dh-tol"><input class="inp" type="number" min="0" max="600" step="5" inputmode="numeric" data-n="zapomenutyPo" value="'+(n.zapomenutyPo!=null?+n.zapomenutyPo:60)+'" aria-label="Minut po konci směny"> min</span></div>'+
    sw('zapomenutyMail','Zapomenutý odchod e-mailem','Správcům přijde jeden e-mail se seznamem. V Dnes je upozornění vždy.')+
    '<div class="dh-nr"><span><b>Změny rozpisu lidem</b><small>E-mail se změnami v jejich směnách. Ručně = tlačítkem Oznámit změny ve Směnách. Automaticky = samo, 30 minut po poslední úpravě rozpisu.</small></span><div class="seg" role="group" aria-label="Posílání změn rozpisu">'+[['rucne','Ručně'],['auto','Automaticky']].map(function(x){return '<button type="button" data-oznm="'+x[0]+'" aria-pressed="'+((n.oznamovat||'rucne')===x[0])+'">'+x[1]+'</button>'}).join('')+'</div></div>'+
    '<div class="dh-nr"><span><b>Zaokrouhlování</b><small>Příchod nahoru, odchod dolů</small></span><div class="seg" role="group" aria-label="Zaokrouhlování">'+[[0,'Žádné'],[5,'5 min'],[15,'15 min']].map(function(x){return '<button type="button" data-zao="'+x[0]+'" aria-pressed="'+(+n.zaokrouhleni===x[0])+'">'+x[1]+'</button>'}).join('')+'</div></div>'+
    '<form class="dh-nr dh-dppf" id="dhdpp" novalidate><span><b>Limit DPP</b><small>Hodiny na DPP u jednoho člověka. Měsíční limit nechte 0, když ho nechcete hlídat.</small></span>'+
      '<span class="dh-dppi"><label class="f">Za rok (h)<input class="inp" type="number" name="lim" min="1" max="2000" step="1" inputmode="numeric" value="'+n.dppLimit+'" required></label>'+
      '<label class="f">Varovat od (h)<input class="inp" type="number" name="var" min="0" max="2000" step="1" inputmode="numeric" value="'+n.dppVarovani+'"></label>'+
      '<label class="f">Za měsíc (h)<input class="inp" type="number" name="mes" min="0" max="744" step="1" inputmode="numeric" value="'+(+n.dppMesic||0)+'"></label>'+
      '<button type="submit" class="btn pri" data-dppsave disabled>Uložit limit</button></span></form>'+
    '<form class="dh-nr dh-dppf" id="dhdov" novalidate><span><b>Dovolená a účetní</b><small>Nárok se odečítá od schválené dovolené (pracovní dny) v záložce Lidé. E-mail účetní se použije u výplatních podkladů – tlačítko Poslat účetní.</small></span>'+
      '<span class="dh-dppi"><label class="f">Nárok (dnů/rok)<input class="inp" type="number" name="nar" min="0" max="60" step="1" inputmode="numeric" value="'+(+n.narokDovolene||0)+'"></label>'+
      '<label class="f">E-mail účetní<input class="inp" type="email" name="em" maxlength="120" autocomplete="off" value="'+esc(n.ucetniEmail||'')+'" placeholder="ucetni@firma.cz"></label>'+
      '<button type="submit" class="btn pri" data-dovsave>Uložit</button></span></form></section>'+
    '<section class="card" id="dhzar"><h2>Zařízení s píchačkou</h2><p class="mut" style="margin:0 0 10px">Píchačku na zařízení odemkne správce svým přihlášením, nebo povolí žádost z píchačky v Docházka → Ke schválení. Zrušené zařízení se musí odemknout znovu.</p>'+
    (Z.length?'<ul class="dh-zar">'+Z.map(function(z){return '<li><span><b>'+esc(z.nazev||'Zařízení')+(z.id===r[0].tentoId?' <span class="badge">toto</span>':'')+'</b><small>'+'povolil(a) '+esc(z.vytvoril||'')+' '+esc((z.created_at||'').slice(0,10).split('-').reverse().join('. '))+(z.posledni?' · naposledy '+esc(z.posledni.slice(8,10)+'. '+z.posledni.slice(5,7)+'. '+cas(z.posledni)):'')+'</small></span><button type="button" class="btn sm gh" data-zrus="'+z.id+'">Zrušit</button></li>'}).join('')+'</ul>':'<p class="mut">Zatím žádné. Otevřete <a href="../dochazka/" target="_blank" rel="noopener">píchačku</a> na recepčním PC a odemkněte ji.</p>')+'</section></div>'+
    '<section class="card dh-prfs" id="dhprf" style="margin-top:16px">'+prfHtml()+'</section>'+
    '<section class="card dh-prfs" id="dhsab" style="margin-top:16px">'+sbHtml()+'</section>'+
    '<section class="card" id="dhhl" style="margin-top:16px"><h2>Hlídání rozpisu</h2><p class="mut" style="margin:0 0 6px">Dotčené směny ve Směnách dostanou malý vykřičník (popis po najetí myší). Každou kontrolu jde vypnout.</p><form id="dhhlf" novalidate>'+
      '<div class="dh-nr"><span><b>Hlídat limit DPP</b><small>Upozornit, když by člověk s naplánovanými směnami přečerpal limit DPP. Vypnuto = žádná varování ani karta limitu ve Směnách.</small></span><label class="sw"><input type="checkbox" name="hdpp"'+(n.hlidatDpp!==false?' checked':'')+'><span aria-hidden="true"></span><i class="sr">Hlídat limit DPP</i></label></div>'+
      '<div class="dh-nr"><span><b>Hlídat překryv směn</b><small>Upozornit, když má jeden člověk dvě směny přes sebe.</small></span><label class="sw"><input type="checkbox" name="hpre"'+(n.hlidatPrekryv!==false?' checked':'')+'><span aria-hidden="true"></span><i class="sr">Hlídat překryv směn</i></label></div>'+
      '<div class="dh-nr"><span><b>Odpočinek mezi směnami</b><small>Méně hodin mezi koncem a další směnou = upozornit. 0 = nehlídat.</small></span><label class="dh-tol"><input class="inp" type="number" name="odp" min="0" max="24" step="1" inputmode="numeric" value="'+(n.odpocinek!=null?+n.odpocinek:11)+'" aria-label="Odpočinek v hodinách"> h</label></div>'+
      '<div class="dh-nr"><span><b>Velký provoz: příjezdy a odjezdy</b><small>Od kolika za den podle rezervací. 0 = nepočítat.</small></span><label class="dh-tol"><input class="inp" type="number" name="rp" min="0" max="999" step="1" inputmode="numeric" value="'+(n.rusnyPrijezdy!=null?+n.rusnyPrijezdy:10)+'" aria-label="Příjezdů a odjezdů"> za den</label></div>'+
      '<div class="dh-nr"><span><b>Velký provoz: lodě k výdeji</b><small>Nebo od kolika lodí za den. 0 = nepočítat.</small></span><label class="dh-tol"><input class="inp" type="number" name="rl" min="0" max="999" step="1" inputmode="numeric" value="'+(n.rusnyLode!=null?+n.rusnyLode:20)+'" aria-label="Lodí k výdeji"> za den</label></div>'+
      '<div class="dh-obw"><b>Minimum lidí ve dny s velkým provozem</b><small>0 = nehlídat</small><div class="dh-obs">'+PR.filter(function(p){return p.id}).map(function(p){var ob=n.obsazeni&&!Array.isArray(n.obsazeni)?n.obsazeni:{};return '<label class="dh-obi"><i class="dh-prf" style="--pc:'+esc(p.barva)+'">'+esc(p.nazev)+'</i><span><input class="inp" type="number" min="0" max="99" step="1" inputmode="numeric" data-ob="'+esc(p.id)+'" value="'+(+ob[p.id]||0)+'" aria-label="Minimum lidí: '+esc(p.nazev)+'"> lidí</span></label>'}).join('')+'</div></div>'+
      '<div class="dh-db"><span style="flex:1"></span><button type="submit" class="btn pri" data-hlsave disabled>Uložit hlídání</button></div></form></section>'+
    '<section class="card dh-lc" style="margin-top:16px"><h2>Lidé v docházce</h2><div class="tw-wrap"><table class="dh-lt"><colgroup><col class="c-jm"><col class="c-ev"><col class="c-pr"><col class="c-uv"><col class="c-sz"><col class="c-pin"><col class="c-ak"></colgroup><thead><tr><th>Jméno</th><th>Eviduje</th><th>Píchání z profilu</th><th>Úvazek</th><th class="n">Sazba</th><th>PIN</th><th><span class="sr">Akce</span></th></tr></thead><tbody>'+
    U.filter(function(u){return u.aktivni}).map(function(u){return '<tr'+(u.eviduje?'':' class="dh-lne"')+'><td><span class="dh-jm2">'+avatar(u,'dh-av sm')+'<b>'+esc(u.jmeno)+'</b></span></td><td>'+(u.eviduje?'<span class="badge ok">Ano</span>':'<span class="badge">Ne</span>')+'</td><td>'+(u.profil?'<span class="badge ok">Smí</span>':'<span class="badge">Jen recepce</span>')+'</td><td>'+(u.uvazek?'<span class="dh-uv">'+esc(u.uvazek)+'</span>':'<span class="mut">—</span>')+'</td><td class="n">'+(u.sazba?esc(String(u.sazba).replace('.',','))+'&nbsp;Kč/h':'<span class="mut">—</span>')+'</td><td class="dh-pc" data-pinu="'+esc(u.id)+'">'+(u.pinVidet?'<button type="button" class="btn sm gh" data-pinz="'+esc(u.id)+'">Zobrazit</button>':'<button type="button" class="lnk dh-pgen" data-pingen="'+esc(u.id)+'"'+(u.maPin?' data-stary="1" title="Starší PIN nejde zobrazit – vygeneruje se nový"':'')+'>'+(u.maPin?'Vygenerovat nový':'Vygenerovat PIN')+'</button>')+'</td><td class="dh-ak"><button type="button" class="btn sm gh" data-uz="'+esc(u.id)+'">Upravit</button></td></tr>'}).join('')+'</tbody></table></div></section>';
  var uloz=function(z){post('doch_nast',z).then(function(){A.toast('Uloženo.')}).catch(function(x){A.toast(x.message,1);znovu()})};
  b.oninput=function(e){var t=e.target;if(t.dataset.pn!=null){PR[+t.dataset.pn].nazev=t.value;prfZm()}else if(t.dataset.pc!=null){PR[+t.dataset.pc].barva=t.value;prfZm()}
    else if(t.dataset.sn!=null){SB[+t.dataset.sn].nazev=t.value;sbZm()}else if(t.dataset.sc!=null){SB[+t.dataset.sc].barva=t.value;sbZm()}
    else if(t.dataset.so!=null){SB[+t.dataset.so].od=t.value;sbZm()}else if(t.dataset.sd!=null){SB[+t.dataset.sd].do=t.value;sbZm()}else if(t.dataset.sp!=null){SB[+t.dataset.sp].profese=t.value;sbZm()}};
  var dovF=$('#dhdov',b);if(dovF)dovF.addEventListener('submit',function(e){e.preventDefault();var sb=$('[data-dovsave]',dovF),nv=dovF.nar.value.trim(),ev=dovF.em.value.trim();
    if(!/^\d{1,2}$/.test(nv))return A.toast('Nárok na dovolenou: celé číslo dnů od 0 do 60.',1),dovF.nar.focus();
    sb.disabled=true;post('doch_nast',{narokDovolene:+nv,ucetniEmail:ev}).then(function(r2){var x=r2.nast;
      try{KK.zaznam('Docházka','Dovolená a účetní: nárok '+(+n.narokDovolene||0)+' → '+x.narokDovolene+' dnů, e-mail účetní '+(x.ucetniEmail?'nastaven':'prázdný'))}catch(e2){}
      n.narokDovolene=x.narokDovolene;n.ucetniEmail=x.ucetniEmail;sb.disabled=false;A.toast('Uloženo.')}).catch(function(x){sb.disabled=false;A.toast(x.message,1)})});
  var dppF=$('#dhdpp',b),dppPuv={lim:n.dppLimit,var:n.dppVarovani,mes:+n.dppMesic||0};
  dppF.addEventListener('input',function(){var f=dppF,zm=+f.lim.value!==dppPuv.lim||+f.var.value!==dppPuv.var||+f.mes.value!==dppPuv.mes;$('[data-dppsave]',f).disabled=!zm});
  dppF.addEventListener('submit',function(e){e.preventDefault();var f=dppF,v={dppLimit:f.lim.value.trim(),dppVarovani:f.var.value.trim(),dppMesic:f.mes.value.trim()||'0'};
    var L=+v.dppLimit,W=+v.dppVarovani,Ms=+v.dppMesic,cele=function(x){return /^\d+$/.test(x)};
    if(!cele(v.dppLimit)||L<1)return A.toast('Roční limit DPP zadejte jako celé číslo hodin (aspoň 1).',1),f.lim.focus();
    if(!cele(v.dppVarovani)||W>L)return A.toast('Varování musí být celé číslo hodin a nejvýš '+L+' h.',1),f.var.focus();
    if(!cele(v.dppMesic)||Ms>L)return A.toast('Měsíční limit musí být celé číslo hodin a nejvýš '+L+' h (0 = bez limitu).',1),f.mes.focus();
    var s2=$('[data-dppsave]',f);s2.disabled=true;
    post('doch_nast',{dppLimit:L,dppVarovani:W,dppMesic:Ms}).then(function(r2){var x=r2.nast;
      try{KK.zaznam('Docházka','Limit DPP změněn: rok '+dppPuv.lim+' → '+x.dppLimit+' h, varování '+dppPuv.var+' → '+x.dppVarovani+' h, měsíc '+(dppPuv.mes||'bez')+' → '+(x.dppMesic||'bez')+(x.dppMesic?' h':''))}catch(e){}
      dppPuv={lim:x.dppLimit,var:x.dppVarovani,mes:+x.dppMesic||0};n.dppLimit=x.dppLimit;n.dppVarovani=x.dppVarovani;n.dppMesic=x.dppMesic;A.toast('Limit DPP uložen.')}).catch(function(x){s2.disabled=false;A.toast(x.message,1)})});
  var hlF=$('#dhhlf',b);hlF.addEventListener('input',function(){$('[data-hlsave]',hlF).disabled=false});
  hlF.addEventListener('submit',function(e){e.preventDefault();var cele=function(x){return /^\d+$/.test(String(x).trim())},ob={},chyb='';
    if(!cele(hlF.odp.value)||+hlF.odp.value>24)chyb='Odpočinek: celé číslo hodin od 0 do 24.';
    if(!cele(hlF.rp.value)||!cele(hlF.rl.value))chyb='Velký provoz: celá čísla (0 = nepočítat).';
    $$('[data-ob]',hlF).forEach(function(x){if(!cele(x.value)||+x.value>99)chyb='Minimum lidí: celé číslo od 0 do 99.';ob[x.dataset.ob]=+x.value});
    if(chyb)return A.toast(chyb,1);var s=$('[data-hlsave]',hlF);s.disabled=true;
    var v={hlidatDpp:hlF.hdpp.checked,hlidatPrekryv:hlF.hpre.checked,odpocinek:+hlF.odp.value,rusnyPrijezdy:+hlF.rp.value,rusnyLode:+hlF.rl.value,obsazeni:ob};
    post('doch_nast',v).then(function(r2){var x=r2.nast,PM2={};PR.forEach(function(p){PM2[p.id]=p.nazev});var o=x.obsazeni&&!Array.isArray(x.obsazeni)?x.obsazeni:{};
      try{KK.zaznam('Docházka','Hlídání rozpisu: limit DPP '+(x.hlidatDpp?'hlídat':'nehlídat')+', překryv '+(x.hlidatPrekryv?'hlídat':'nehlídat')+', odpočinek '+(x.odpocinek?x.odpocinek+' h':'nehlídat')+', velký provoz od '+x.rusnyPrijezdy+' příjezdů/odjezdů nebo '+x.rusnyLode+' lodí, minimum lidí: '+(Object.keys(o).map(function(k){return (PM2[k]||k)+' '+o[k]}).join(', ')||'nehlídat'))}catch(y){}
      n.hlidatDpp=x.hlidatDpp;n.hlidatPrekryv=x.hlidatPrekryv;n.odpocinek=x.odpocinek;n.rusnyPrijezdy=x.rusnyPrijezdy;n.rusnyLode=x.rusnyLode;n.obsazeni=x.obsazeni;A.toast('Hlídání uloženo.')}).catch(function(x){s.disabled=false;A.toast(x.message,1)})});
  b.onchange=function(e){var t=e.target;if(!t.dataset.n)return;var z={};z[t.dataset.n]=t.type==='checkbox'?t.checked:t.value;if(t.type==='time'&&!t.value)return;
    if(t.dataset.n==='tolerance'){var v=t.value.trim();if(!/^\d+$/.test(v)||+v>120){A.toast('Tolerance: celé číslo minut od 0 do 120.',1);return}
      return post('doch_nast',{tolerance:+v}).then(function(){TOL=+v;try{KK.zaznam('Docházka','Tolerance pozdního příchodu změněna na '+v+' min')}catch(x){}A.toast('Uloženo.')}).catch(function(x){A.toast(x.message,1)})}
    if(t.dataset.n==='zapomenutyPo'){var v2=t.value.trim();if(!/^\d+$/.test(v2)||+v2>600){A.toast('Zapomenutý odchod: celé číslo minut od 0 do 600.',1);return}
      return post('doch_nast',{zapomenutyPo:+v2}).then(function(){try{KK.zaznam('Docházka','Zapomenutý odchod: upozornit '+(+v2?v2+' min po konci směny':'nehlídat'))}catch(x){}A.toast('Uloženo.')}).catch(function(x){A.toast(x.message,1)})}
    if(t.dataset.n==='zapomenutyMail')try{KK.zaznam('Docházka','Zapomenutý odchod e-mailem: '+(t.checked?'zapnuto':'vypnuto'))}catch(x){}
    uloz(z)};
  b.onclick=function(e){var t=e.target.closest('button');if(!t)return;
    if(t.dataset.oznm){$$('[data-oznm]',b).forEach(function(x){x.setAttribute('aria-pressed',x===t)});try{KK.zaznam('Docházka','Změny rozpisu lidem: '+(t.dataset.oznm==='auto'?'automaticky':'ručně'))}catch(x){}return uloz({oznamovat:t.dataset.oznm})}
    if(t.dataset.zao!=null){$$('[data-zao]',b).forEach(function(x){x.setAttribute('aria-pressed',x===t)});return uloz({zaokrouhleni:+t.dataset.zao})}
    if(t.hasAttribute('data-sbadd')){SB.push({id:'',nazev:'Nová směna',od:'08:00',do:'16:00',profese:'',barva:'#2F6F9F'});SBzm=true;return sbKresli(SB.length-1)}
    if(t.dataset.smv){var q2=t.dataset.smv.split('|'),i2=+q2[0],j2=i2+(+q2[1]),x2=SB[i2];SB[i2]=SB[j2];SB[j2]=x2;SBzm=true;return sbKresli()}
    if(t.dataset.sdel!=null){SB.splice(+t.dataset.sdel,1);SBzm=true;return sbKresli()}
    if(t.hasAttribute('data-sbsave')){if(SB.some(function(x){return !x.nazev.trim()}))return A.toast('Každá šablona musí mít název.',1);if(SB.some(function(x){return !x.od||!x.do}))return A.toast('U každé šablony vyplňte od a do.',1);t.disabled=true;
      return post('doch_sablony',{sablony:SB}).then(function(r2){SB=r2.sablony.map(function(x){return {id:x.id,nazev:x.nazev,od:x.od,do:x.do,profese:x.profese||'',barva:x.barva}});SBzm=false;sbKresli();
        zaznamPlan('Upraveny šablony směn: '+(SB.length?SB.map(function(x){return x.nazev+' '+x.od+'–'+x.do}).join(', '):'žádné'));A.toast('Šablony uloženy.')}).catch(function(x){t.disabled=false;A.toast(x.message,1)})}
    if(t.hasAttribute('data-prfadd')){PR.push({id:'',nazev:'Nová profese',barva:'#33475B'});PRzm=true;return prfKresli(PR.length-1)}
    if(t.dataset.pmv){var q=t.dataset.pmv.split('|'),i=+q[0],j=i+(+q[1]),x=PR[i];PR[i]=PR[j];PR[j]=x;PRzm=true;return prfKresli()}
    if(t.dataset.pdel!=null){var di=+t.dataset.pdel,dx=PR[di],nn=PU[dx.id]||0;
      return (nn?A.ptej('Odebrat profesi „'+dx.nazev+'“?\n\nU '+nn+' '+skl(nn,'směny','směn','směn')+' v rozpisu zůstane její název jako poznámka. Projeví se po Uložit profese.',{ok:'Odebrat',nebezp:1}):Promise.resolve(true)).then(function(ok){if(!ok)return;PR.splice(di,1);PRzm=true;prfKresli()})}
    if(t.hasAttribute('data-prfsave')){if(PR.some(function(x){return !x.nazev.trim()}))return A.toast('Každá profese musí mít název.',1);t.disabled=true;
      return post('doch_profese',{profese:PR}).then(function(r2){PR=r2.profese.map(function(x){return {id:x.id,nazev:x.nazev,barva:x.barva}});PU=r2.pouziti||{};PRzm=false;prfKresli();
        zaznamPlan('Upraven seznam profesí: '+PR.map(function(x){return x.nazev}).join(', '));A.toast('Profese uloženy.')}).catch(function(x){t.disabled=false;A.toast(x.message,1)})}
    if(t.dataset.pinz){var c=t.closest('[data-pinu]');t.disabled=true;return post('doch_pin_ukaz',{id:t.dataset.pinz}).then(function(r){c.innerHTML='<b class="dh-lpin" title="Vidí ho jen správce">'+esc(r.pin)+'</b>'}).catch(function(x){t.disabled=false;A.toast(x.message,1)})}
    if(t.dataset.pingen){var cg=t.closest('[data-pinu]'),gu=U.filter(function(x){return x.id===t.dataset.pingen})[0];
      return (t.dataset.stary?A.ptej('Vygenerovat nový PIN pro '+(gu?gu.jmeno:'')+'?\n\nStarší PIN nejde zobrazit, proto se vytvoří nový. Starý přestane platit.',{ok:'Vygenerovat'}):Promise.resolve(true)).then(function(ok){if(!ok)return;t.disabled=true;
        return post('doch_pin',{id:t.dataset.pingen}).then(function(r){if(gu){gu.maPin=true;gu.pinVidet=true}cg.innerHTML='<b class="dh-lpin" title="Vidí ho jen správce">'+esc(r.pin)+'</b>';try{KK.zaznam('Docházka',(gu?gu.jmeno:t.dataset.pingen)+' – vygenerován nový PIN pro píchačku')}catch(e){}A.toast('PIN vygenerován – předejte ho: '+(gu?gu.jmeno:'')+'.')}).catch(function(x){t.disabled=false;A.toast(x.message,1)})})}
    if(t.dataset.uz){var u=U.filter(function(x){return x.id===t.dataset.uz})[0];return uzivatel(u,A,znovu)}
    if(t.dataset.zrus)A.ptej('Zrušit toto zařízení?\n\nPíchačka na něm přestane fungovat, dokud ji někdo znovu neodemkne.',{ok:'Zrušit zařízení',nebezp:1}).then(function(ok){if(!ok)return;post('doch_zarizeni_smaz',{id:+t.dataset.zrus}).then(function(){A.toast('Zařízení zrušeno.');znovu()}).catch(function(x){A.toast(x.message,1)})})};
}).catch(function(x){chyba(b,x)})}

/* ----- Přidat záznam: vybrat člověka → předvyplněný aktuální čas; změněný čas jde ke schválení ----- */
function pridat(o){o=o||{};
  get('doch_dnes').then(function(d){
    var PL={};(d.plan||[]).forEach(function(p){(PL[p.uid]=PL[p.uid]||[]).push(p)});
    var L=d.lide.slice().sort(function(a,c){var v=function(x){return x.stav==='prace'?0:PL[x.id]?1:2};return v(a)-v(c)||a.jmeno.localeCompare(c.jmeno,'cs')});
    var dl=document.createElement('dialog');dl.className='dlg dh-dlg dh-pr';dl.setAttribute('aria-labelledby','dhpr');if(o.hned)dl.style.opacity=0;
    document.body.appendChild(dl);
    var zav=function(){try{dl.close()}catch(e){}dl.remove()};
    var seznam=function(){
      dl.innerHTML='<form method="dialog" novalidate><div class="dh-dh"><div><h2 id="dhpr">Přidat záznam</h2><p class="mut">Vyberte, komu zapsat příchod nebo odchod. Čas se předvyplní aktuální.</p></div><button type="button" class="btn ic gh" data-x aria-label="Zavřít"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></div>'+
        (L.length?'<ul class="dh-vyb">'+L.map(function(x){var pr=x.stav==='prace',pl=PL[x.id];
          return '<li><button type="button" data-vyb="'+esc(x.id)+'">'+avatar(x)+'<span><b>'+esc(x.jmeno)+'</b><small>'+(pr?'v práci od '+esc(x.od):pl?'směna '+pl.map(function(p){return p.od+'–'+p.do}).join(', '):'dnes bez směny')+'</small></span><i class="'+(pr?'od':'pr')+'">'+(pr?'Odchod':'Příchod')+'</i></button></li>'}).join('')+'</ul>':'<p class="mut">Docházku zatím nikdo neeviduje.</p>')+
        '<div class="dh-db"><button type="button" class="btn sm gh" data-cela>Zapsat celou směnu jiný den</button><span style="flex:1"></span><button type="button" class="btn gh" data-x>Zavřít</button></div></form>';
      var b=$('[data-vyb]',dl);if(b)b.focus()};
    var formular=function(x){var od=x.stav==='prace',t=new Date(),den0=dnesS(),cas0=pad(t.getHours())+':'+pad(t.getMinutes()),cas0t=String(t.getHours())+':'+pad(t.getMinutes());
      var pr=od?get('doch_zaznam','&id='+x.zaznam).then(function(r){return r.zaznam}):Promise.resolve(null);
      pr.then(function(z){
        dl.innerHTML='<form method="dialog" novalidate><div class="dh-dh"><div class="dh-prh">'+avatar(x)+'<div><h2 id="dhpr">'+(od?'Odchod':'Příchod')+' – '+esc(x.jmeno)+'</h2><p class="mut">'+(od?'V práci od '+esc(cas(z.prichod))+(z.prichod.slice(0,10)!==den0?' ('+den(z.prichod)+')':''):(PL[x.id]?'Dnes má směnu '+PL[x.id].map(function(p){return p.od+'–'+p.do}).join(', '):'Dnes nemá směnu v rozpisu'))+'</p></div></div><button type="button" class="btn ic gh" data-x aria-label="Zavřít"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></div>'+
          '<div class="dh-2c"><label class="f">Den<input class="inp" type="date" name="den" value="'+den0+'"></label><label class="f">Čas '+(od?'odchodu':'příchodu')+'<input class="inp dh-cas" type="time" name="cas" value="'+cas0+'"></label></div>'+
          '<div class="dh-stv" aria-live="polite"></div>'+
          '<label class="f">Poznámka<small>Nepovinné, např. proč je čas jiný</small><input class="inp" name="pozn" maxlength="300"></label>'+
          '<p class="err-msg" role="alert" hidden></p>'+
          '<div class="dh-db"><button type="button" class="btn gh" data-zpet>‹ Zpět na seznam</button><span style="flex:1"></span><button type="submit" class="btn pri" data-ok></button></div></form>';
        var f=$('form',dl),er=$('.err-msg',dl),ok=$('[data-ok]',dl);
        var zmena=function(){return f.den.value!==den0||f.cas.value!==cas0};
        var stavTxt=function(){var zm=zmena(),s=$('.dh-stv',dl);
          s.className='dh-stv '+(zm?'w':'ok');
          s.innerHTML=zm?'<b>Čas je změněný – záznam půjde ke schválení</b><span>Aktuálně je '+cas0t+(f.den.value!==den0?' dne '+den(den0):'')+', zapisujete '+(f.cas.value?esc(String(+f.cas.value.slice(0,2))+':'+f.cas.value.slice(3)):'?')+(f.den.value!==den0&&f.den.value?' dne '+den(f.den.value):'')+'. Do hodin se započítá až po schválení v záložce Ke schválení.</span>':
            '<b>Zapíše se aktuální čas '+cas0t+'</b><span>Hned se počítá do hodin. Když čas změníte, záznam půjde ke schválení.</span>';
          ok.textContent=(od?'Zapsat odchod':'Zapsat příchod')+(zm?' ke schválení':'');ok.classList.toggle('dh-okw',zm)};
        f.addEventListener('input',stavTxt);stavTxt();if(o.hned){setTimeout(function(){if(f.requestSubmit)f.requestSubmit();else ok.click()},30)}
        f.addEventListener('submit',function(e){e.preventDefault();er.hidden=true;
          if(!f.den.value||!f.cas.value){er.textContent='Vyplňte den a čas.';er.hidden=false;return}
          var zm=zmena(),kdo=(ja().jmeno||'administrace'),dt=f.den.value+' '+f.cas.value;
          var pozn=[f.pozn.value.trim(),zm?(od?'Odchod':'Příchod')+' zapsal(a) ručně '+kdo+': '+String(+f.cas.value.slice(0,2))+':'+f.cas.value.slice(3)+(f.den.value!==den0?' ('+den(f.den.value)+')':'')+' místo aktuálního '+cas0t:''].filter(Boolean).join(' · ');
          var body=od?{id:z.id,prichod:z.prichod.slice(0,16),odchod:dt,pauzy:[],poznamka:[z.poznamka,pozn].filter(Boolean).join('\n'),keSchvaleni:zm}:
            {id:0,uid:x.id,prichod:dt,odchod:'',pauzy:[],poznamka:pozn,keSchvaleni:zm};
          $$('button',dl).forEach(function(b){b.disabled=true});
          post('doch_uloz',body).then(function(){zav();A.toast((od?'Odchod':'Příchod')+' '+x.jmeno.split(' ')[0]+' zapsán'+(zm?' – čeká na schválení.':'.'));kresli()})
            .catch(function(y){dl.style.opacity=1;$$('button',dl).forEach(function(b){b.disabled=false});er.textContent=y.message;er.hidden=false})});
        f.cas.focus()}).catch(function(y){A.toast(y.message,1)})};
    dl.addEventListener('click',function(e){if(e.target===dl)return zav();var t=e.target.closest('button');if(!t)return;
      if(t.hasAttribute('data-x'))return zav();
      if(t.hasAttribute('data-zpet'))return seznam();
      if(t.hasAttribute('data-cela')){zav();return editor(null,{uid:o.uid})}
      if(t.dataset.vyb){var x=L.filter(function(y){return y.id===t.dataset.vyb})[0];if(x)formular(x)}});
    dl.addEventListener('cancel',function(e){e.preventDefault();zav()});
    var x0=o.uid&&L.filter(function(y){return y.id===o.uid})[0];
    if(x0)formular(x0);else seznam();
    dl.showModal()}).catch(function(x){A.toast(x.message,1)})}

/* ----- úprava / přidání směny (vlastní okno, každá změna jde do historie) ----- */
var HIST_P={prichod:'příchod',odchod:'odchod',pauza_min:'pauza',stav:'stav',ke_schvaleni:'ke schválení',poznamka:'poznámka'};
function histTxt(h){var p=h.puvodni,n=h.nove;if(!p&&n&&n.zadost)return n.zadost;if(!p&&n&&n.uzaverka)return n.uzaverka;if(!p&&n&&n.pauza)return 'pauza – '+n.pauza;if(!p)return 'vytvořeno: '+(n?cas(n.prichod)+(n.odchod?'–'+cas(n.odchod):''):'');
  var o=[];Object.keys(HIST_P).forEach(function(k){var a=p[k],b=n?n[k]:null;if(String(a==null?'':a)===String(b==null?'':b))return;
    var f=function(v){if(v==null||v==='')return '—';if(k==='prichod'||k==='odchod')return den(v)+' '+cas(v);if(k==='pauza_min')return v+' min';if(k==='ke_schvaleni')return +v?'ano':'ne';if(k==='stav')return (STAV[v]||['',v])[1];return String(v)};
    o.push(HIST_P[k]+': '+f(a)+' → '+f(b))});
  if(JSON.stringify(p.pauzy||[])!==JSON.stringify((n||{}).pauzy||[])&&o.every(function(x){return x.indexOf('pauza:')!==0}))o.push('pauzy upraveny');
  return o.join(' · ')||'beze změny'}
function editor(id,o){o=o||{};
  var pr=id?get('doch_zaznam','&id='+id).then(function(d){return d.zaznam}):get('doch_uziv').then(function(d){return {nova:true,lide:d.lide}}).catch(function(){return get('doch_mesic','&mesic='+stav.mesic).then(function(d){return {nova:true,lide:d.lide}})});
  pr.then(function(z){
    var dl=document.createElement('dialog');dl.className='dlg dh-dlg';dl.setAttribute('aria-labelledby','dhet');
    var d0=z.nova?(o.den||dnesS()):z.prichod.slice(0,10);
    var lide=z.nova?z.lide.filter(function(u){return u.aktivni&&(u.eviduje||u.id===o.uid)}):[];
    dl.innerHTML='<form method="dialog" novalidate><div class="dh-dh"><div><h2 id="dhet">'+(z.nova?'Přidat směnu':'Upravit směnu')+'</h2><p class="mut">'+(z.nova?'Záznam se uloží se zdrojem „administrace“.':esc(z.jmeno)+' · '+den(z.prichod)+' '+z.prichod.slice(0,4)+' · <span class="badge '+(STAV[z.stav]||['',''])[0]+'">'+(STAV[z.stav]||['',z.stav])[1]+'</span>'+(z.rucne?' <span class="badge warn">čas zapsán ručně – čeká na schválení</span>':''))+'</p>'+(z.zadost?'<p class="dh-zw" style="margin:6px 0 0">Čeká žádost obsluhy č. '+z.zadost.id+': '+esc(usek(z.zadost.navrh.prichod,z.zadost.navrh.odchod||z.odchod))+' – vyřiďte ji v záložce Ke schválení.</p>':'')+'</div><button type="button" class="btn ic gh" data-x aria-label="Zavřít"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button></div>'+
      '<div class="grid" style="gap:12px">'+(z.nova?'<label class="f">Kdo<select class="inp" name="uid"><option value="">Vyberte…</option>'+lide.map(function(u){return '<option value="'+esc(u.id)+'"'+(u.id===o.uid?' selected':'')+'>'+esc(u.jmeno)+'</option>'}).join('')+'</select></label>':'')+
      '<label class="f">Den příchodu<input class="inp" type="date" name="den" value="'+d0+'"></label>'+
      '<div class="dh-2c"><label class="f">Příchod<input class="inp" type="time" name="pri" value="'+(z.nova?'':casIn(z.prichod))+'"></label><label class="f">Odchod<input class="inp" type="time" name="odc" value="'+(z.odchod?casIn(z.odchod):'')+'"></label></div><p class="dh-hint">Prázdný odchod = ještě v práci. Odchod dřív než příchod = po půlnoci.</p>'+
      '<label class="f">Poznámka<textarea class="inp" name="pozn" rows="2">'+esc(z.poznamka||'')+'</textarea></label>'+
      '<div class="dh-uzv"'+(z.uzavreno?'':' hidden')+'><p class="dh-uzi">'+ZAMEK+'<span><b>'+(z.uzavreno?'Měsíc '+esc(z.uzavreno)+' je uzavřený':'Měsíc je uzavřený')+'</b> – změnu uložíte jen s důvodem, zapíše se do historie záznamu.</span></p><label class="f">Důvod opravy<input class="inp" name="opr" maxlength="300" autocomplete="off" placeholder="např. chyběl odchod, opraveno podle vedoucího směny"></label></div>'+
      (z.historie&&z.historie.length?'<details class="dh-hist"><summary>Historie záznamu ('+z.historie.length+')</summary><ul>'+z.historie.map(function(h){return '<li><b>'+esc(h.cas.slice(8,10)+'. '+h.cas.slice(5,7)+'. '+cas(h.cas))+'</b> · '+esc(h.kdo)+' · '+esc(histTxt(h))+'</li>'}).join('')+'</ul></details>':'')+
      '<p class="err-msg" role="alert" hidden></p></div>'+
      '<div class="dh-db"><strong id="dhsum"></strong><span style="flex:1"></span>'+(z.nova?'':'<button type="button" class="btn sm gh dan" data-smaz>Smazat</button>')+'<button type="button" class="btn gh" data-x>Zrušit</button><button type="submit" class="btn'+(z.stav==='ke_kontrole'||z.rucne?'':' pri')+'">Uložit</button>'+(z.stav==='ke_kontrole'||z.rucne?'<button type="button" class="btn pri" data-schvalit>Uložit a schválit</button>':'')+'</div></form>';
    document.body.appendChild(dl);var f=$('form',dl),er=$('.err-msg',dl);
    var zav=function(){try{dl.close()}catch(e){}dl.remove()};
    /* časy → plné datum: co je před příchodem, je další den */
    var dt=function(t){if(!t)return null;var d=f.den.value,p=f.pri.value;if(p&&t<p){var x=new Date(d+'T12:00');x.setDate(x.getDate()+1);d=x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate())}return d+' '+t};
    var soucet=function(){var p=f.pri.value,o2=f.odc.value,s=$('#dhsum',dl);if(!p||!o2){s.textContent=p?'Probíhá':'';return}
      var min=(new Date(dt(o2).replace(' ','T'))-new Date(f.den.value+'T'+p))/6e4;s.textContent='Celkem '+hm(min)};
    f.addEventListener('input',soucet);soucet();
    var uloz=function(schvalit){er.hidden=true;
      if(z.nova&&!f.uid.value){er.textContent='Vyberte, o koho jde.';er.hidden=false;return}
      if(!f.den.value||!f.pri.value){er.textContent='Vyplňte den a příchod.';er.hidden=false;return}
      if(!z.nova&&z.odchod&&!f.odc.value&&!f._bezOdchodu){return A.ptej('Smazat čas odchodu?\n\nSměna se znovu otevře, jako by člověk byl ještě v práci.',{ok:'Smazat odchod',nebezp:1}).then(function(ok){if(ok){f._bezOdchodu=1;uloz(schvalit)}})}
      if(!uzOk())return;
      var body={id:z.nova?0:z.id,uid:z.nova?f.uid.value:undefined,prichod:f.den.value+' '+f.pri.value,odchod:f.odc.value?dt(f.odc.value):'',pauzy:[],poznamka:f.pozn.value,schvalit:!!schvalit,oprava:f.opr.value.trim()};
      $$('button',dl).forEach(function(b){b.disabled=true});
      post('doch_uloz',body).then(function(){if(body.oprava)uzZaznam(body.oprava);zav();A.toast(schvalit?'Uloženo a schváleno.':'Uloženo.');kresli()}).catch(function(x){$$('button',dl).forEach(function(b){b.disabled=false});uzChyba(x)})};
    /* uzavřený měsíc: bez důvodu se neuloží (server vrátí 423 a okno ukáže pole Důvod opravy) */
    var uzOk=function(){var w=$('.dh-uzv',dl);if(!w.hidden&&!f.opr.value.trim()){er.textContent='Napište důvod opravy – měsíc je uzavřený.';er.hidden=false;f.opr.focus();return false}return true};
    var uzChyba=function(x){if(x.kod===423){var w=$('.dh-uzv',dl);if(w.hidden){w.hidden=false;f.opr.focus()}}er.textContent=x.message;er.hidden=false};
    var uzZaznam=function(t){try{KK.zaznam('Docházka',(z.jmeno||'')+' – oprava v uzavřeném měsíci ('+den(z.nova?f.den.value:z.prichod)+'): '+t)}catch(e){}};
    f.addEventListener('submit',function(e){e.preventDefault();uloz(false)});
    dl.addEventListener('click',function(e){if(e.target===dl)return zav();var t=e.target.closest('button');if(!t)return;
      if(t.hasAttribute('data-x'))return zav();
      if(t.hasAttribute('data-schvalit'))return uloz(true);
      if(t.hasAttribute('data-smaz')){if(!uzOk())return;A.ptej('Smazat tuto směnu?\n\nDo hodin se přestane počítat. V historii záznamu zůstane, kdo ji smazal.',{ok:'Smazat',nebezp:1}).then(function(ok){if(!ok)return;var op=f.opr.value.trim();post('doch_smaz',{id:z.id,oprava:op}).then(function(){if(op)uzZaznam('smazána směna – '+op);zav();A.toast('Směna smazána.');kresli()}).catch(uzChyba)})}});
    dl.addEventListener('cancel',function(e){e.preventDefault();zav()});
    dl.showModal();(z.nova?(f.uid.value?f.pri:f.uid):f.pri).focus()}).catch(function(x){A.toast(x.message,1)})}

/* ---------------- UŽIVATEL: docházková pole (Uživatelé → Docházka, Nastavení → Docházka) ---------------- */
function uzivatel(u0,api,hotovo){A=api||A;
  get('doch_uziv').then(function(d){var u=d.lide.filter(function(x){return x.id===u0.id})[0];if(!u)throw new Error('Uživatel nenalezen.');
    var dl=document.createElement('dialog');dl.className='dlg dh-dlg';dl.setAttribute('aria-labelledby','dhut');
    var foto=function(){return '<div class="dh-foto">'+avatar(u,'dh-av xl')+'<div class="row"><label class="btn sm gh">Nahrát fotku<input type="file" accept="image/*" hidden data-foto></label>'+(u.foto?'<button type="button" class="btn sm gh" data-fx>Odebrat</button>':'')+'</div></div>'};
    dl.innerHTML='<form method="dialog" novalidate><h2 id="dhut">Docházka – '+esc(u.jmeno)+'</h2><div class="grid" style="gap:14px"><div id="dhf">'+foto()+'</div>'+
      '<label class="sw"><input type="checkbox" name="ev"'+(u.eviduje?' checked':'')+'><span aria-hidden="true"></span>Eviduje docházku (ukáže se na píchačce)</label>'+
      /* správce smí ze svého účtu vždy (když eviduje) – přepínač u něj nemá smysl */
      (u.role==='admin'?'<p class="mut dh-uzk">Správce může příchod a odchod zaznamenat i ze svého účtu (Moje docházka), stačí, když eviduje docházku.</p>':'<label class="sw"><input type="checkbox" name="pf"'+(u.profil?' checked':'')+'><span aria-hidden="true"></span><i class="dh-swt">Smí zaznamenat docházku ze svého účtu<small class="dh-swm">Příchod a odchod v aplikaci obsluhy i v administraci (Moje docházka).</small></i></label>')+
      '<div class="dh-2c"><label class="f">Typ úvazku<select class="inp" name="uv"><option value="">—</option>'+['DPP','DPČ','HPP','OSVČ'].map(function(x){return '<option'+(u.uvazek===x?' selected':'')+'>'+x+'</option>'}).join('')+'</select></label>'+
      '<label class="f">Hodinová sazba (Kč/h)<input class="inp" name="sz" inputmode="decimal" placeholder="nepovinné" value="'+(u.sazba!=null?esc(String(u.sazba).replace('.',',')):'')+'"></label></div>'+
      '<div class="dh-2c"><label class="f">Upozornění na změny rozpisu<select class="inp" name="upo">'+Object.keys(KANAL).map(function(k){return '<option value="'+k+'"'+((u.upozorneni||'email')===k?' selected':'')+'>'+KANAL[k].replace(/^./,function(c){return c.toUpperCase()})+'</option>'}).join('')+'</select></label></div>'+
      '<p class="mut dh-uzk">E-mail: '+(u.email?esc(u.email):'<b>není vyplněný</b> (doplníte v Uživatelé → Upravit)')+'</p>'+
      '<div class="dh-pin"><span><b>PIN pro píchačku</b><small>'+(u.maPin?'Nastavený.':'Zatím nenastavený – bez PINu nejde píchat.')+'</small></span><span class="row" style="gap:6px">'+(u.maPin?'<button type="button" class="btn sm gh" data-pinv>Zobrazit PIN</button>':'')+'<button type="button" class="btn sm gh" data-pinw>Zadat vlastní</button><button type="button" class="btn sm" data-pin>'+(u.maPin?'Vygenerovat nový':'Vygenerovat PIN')+'</button></span></div><div id="dhpn"></div>'+
      '<p class="err-msg" role="alert" hidden></p></div><div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn gh" data-x>Zavřít</button><button type="submit" class="btn pri">Uložit</button></div></form>';
    document.body.appendChild(dl);var f=$('form',dl),er=$('.err-msg',dl),zm=false;
    var zav=function(){try{dl.close()}catch(e){}dl.remove();if(zm&&hotovo)hotovo()};
    var foto2=function(fd){er.hidden=true;KKS.post('doch_foto',fd).then(function(r){u.foto=r.foto||'';zm=true;$('#dhf',dl).innerHTML=foto();A.toast(r.foto?'Fotka nahraná.':'Fotka odebraná.')}).catch(function(x){er.textContent=x.message;er.hidden=false})};
    dl.addEventListener('change',function(e){if(!e.target.hasAttribute('data-foto')||!e.target.files[0])return;var fd=new FormData();fd.append('id',u.id);fd.append('soubor',e.target.files[0]);foto2(fd)});
    dl.addEventListener('click',function(e){if(e.target===dl)return zav();var t=e.target.closest('button');if(!t)return;
      if(t.hasAttribute('data-x'))return zav();
      if(t.hasAttribute('data-fx')){var fd=new FormData();fd.append('id',u.id);fd.append('smazat','1');return foto2(fd)}
      if(t.hasAttribute('data-pinv')){er.hidden=true;return post('doch_pin_ukaz',{id:u.id}).then(function(r){$('#dhpn',dl).innerHTML='<div class="dh-pinok"><b>PIN: '+esc(r.pin.split('').join(' '))+'</b><span>Vidí ho jen správce.</span></div>'}).catch(function(x){er.textContent=x.message;er.hidden=false})}
      /* vlastní PIN: 4 číslice, server ověří, že ho nemá nikdo jiný; zápis do historie */
      if(t.hasAttribute('data-pinw')){er.hidden=true;$('#dhpn',dl).innerHTML='<div class="dh-pinw"><label class="f">Vlastní PIN (4 číslice)<input class="inp" name="vpin" inputmode="numeric" autocomplete="off" maxlength="4" pattern="[0-9]{4}" placeholder="např. 4826"></label><button type="button" class="btn sm pri" data-pins>Uložit PIN</button><button type="button" class="btn sm gh" data-pinz0>Zrušit</button></div>';var vi=f.vpin;vi.addEventListener('input',function(){vi.value=vi.value.replace(/\D/g,'').slice(0,4)});vi.addEventListener('keydown',function(k){if(k.key==='Enter'){k.preventDefault();$('[data-pins]',dl).click()}});vi.focus();return}
      if(t.hasAttribute('data-pinz0')){$('#dhpn',dl).innerHTML='';er.hidden=true;return}
      if(t.hasAttribute('data-pins')){var vp=(f.vpin&&f.vpin.value||'').trim();er.hidden=true;
        if(!/^\d{4}$/.test(vp)){er.textContent='PIN musí mít přesně 4 číslice.';er.hidden=false;f.vpin.focus();return}
        t.disabled=true;var mel=u.maPin;return post('doch_pin',{id:u.id,pin:vp}).then(function(r){u.maPin=true;var ps=$('.dh-pin small',dl);if(ps)ps.textContent='Nastavený.';zm=true;try{KK.zaznam('Docházka',u.jmeno+' – nastaven vlastní PIN pro píchačku')}catch(x){}$('#dhpn',dl).innerHTML='<div class="dh-pinok"><b>Nový PIN: '+esc(r.pin.split('').join(' '))+'</b><span>Uloženo.'+(mel?' Starý PIN přestal platit.':'')+' Předejte ho: '+esc(u.jmeno)+'.</span></div>';A.toast('PIN uložen.')}).catch(function(x){t.disabled=false;er.textContent=x.message;er.hidden=false;f.vpin&&f.vpin.focus()})}
      if(t.hasAttribute('data-pin'))(u.maPin?A.ptej('Vygenerovat nový PIN?\n\nStarý PIN přestane platit.',{ok:'Vygenerovat'}):Promise.resolve(true)).then(function(ok){if(!ok)return;
        post('doch_pin',{id:u.id}).then(function(r){u.maPin=true;zm=true;$('#dhpn',dl).innerHTML='<div class="dh-pinok"><b>Nový PIN: '+esc(r.pin.split('').join(' '))+'</b><span>Předejte ho: '+esc(u.jmeno)+'. Později ho najdete přes Zobrazit PIN.</span></div>'}).catch(function(x){er.textContent=x.message;er.hidden=false})})});
    f.addEventListener('submit',function(e){e.preventDefault();er.hidden=true;
      post('doch_uziv_uloz',{id:u.id,eviduje:f.ev.checked,profil:!!(f.pf&&f.pf.checked),uvazek:f.uv.value,sazba:f.sz.value.trim(),upozorneni:f.upo.value}).then(function(){zm=true;A.toast('Uloženo.');zav()}).catch(function(x){er.textContent=x.message;er.hidden=false})});
    dl.addEventListener('cancel',function(e){e.preventDefault();zav()});dl.showModal();f.ev.focus()}).catch(function(x){A&&A.toast(x.message,1)})}

/* ---------------- APLIKACE OBSLUHY: moje docházka ---------------- */
var APPM=null,APPH='';
/* vlastní potvrzovací okno (aplikace obsluhy nemá api.ptej) */
function potvrd(nadpis,text,ok){return new Promise(function(res){var dl=document.createElement('dialog');dl.className='dlg dh-dlg dh-pot';dl.setAttribute('aria-labelledby','dhpot');
  dl.innerHTML='<form method="dialog"><h2 id="dhpot">'+esc(nadpis)+'</h2><p class="mut">'+esc(text)+'</p><div class="dh-potb"><button type="button" class="btn gh" data-n>Zpět</button><button type="button" class="btn pri" data-a>'+esc(ok)+'</button></div></form>';
  document.body.appendChild(dl);var hot=false,konec=function(v){if(hot)return;hot=true;try{dl.close()}catch(e){}dl.remove();res(v)};
  dl.addEventListener('cancel',function(e){e.preventDefault();konec(false)});dl.addEventListener('click',function(e){if(e.target===dl)return konec(false);var t=e.target.closest('button');if(!t)return;konec(t.hasAttribute('data-a'))});
  dl.showModal();var a=$('[data-a]',dl);if(a)a.focus()})}

/* píchání z vlastního profilu – jen když to správce u člověka povolil */
/* pruh průběhu běžící směny (jako karty Dnes): uplynulo od příchodu, zbývá do konce směny z rozpisu; obnovuje se každých 30 s */
var aprIn=function(t0,t1,kd){var n=Date.now(),up=Math.floor((n-t0)/6e4),bez=t1==null;
  /* bez směny v rozpisu (např. příchod mimo plán) se pruh počítá na běžných 8 h */
  if(bez)t1=t0+8*36e5;
  var zb=Math.ceil((t1-n)/6e4),po=Math.max(0,Math.min(100,Math.round((n-t0)/Math.max(1,t1-t0)*100)));
  return '<span class="dh-vpb dh-aprb'+(zb<0?' w':'')+'" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+po+'" aria-label="Průběh směny"><i style="width:'+po+'%"></i></span>'+
    '<div class="dh-aprt"><span>Uplynulo <b>'+dobaTxt(up)+'</b></span><span'+(zb<0?' class="w"':'')+'>'+(bez?(zb<0?'Přes 8 h o <b>'+dobaTxt(-zb)+'</b>':'Do 8 h zbývá <b>'+dobaTxt(zb)+'</b>')+' · bez směny v rozpisu':(zb<0?'Přes čas <b>'+dobaTxt(-zb)+'</b>':'Zbývá <b>'+dobaTxt(zb)+'</b>')+(kd?' · konec '+esc(kd):''))+'</span></div>'};
var aprTik=0;
var aprHtml=function(t){if(!t||t.sek==null)return '';var n=Date.now(),t0=n-t.sek*1e3,t1=t.zbyva!=null?n+t.zbyva*1e3:null;
  if(!aprTik)aprTik=setInterval(function(){var L=document.querySelectorAll('.dh-apr');if(!L.length){clearInterval(aprTik);aprTik=0;return}
    [].forEach.call(L,function(x){x.innerHTML=aprIn(+x.dataset.t0,x.dataset.t1?+x.dataset.t1:null,x.dataset.kd)})},30000);
  return '<div class="dh-apr" data-t0="'+t0+'"'+(t1!=null?' data-t1="'+t1+'" data-kd="'+esc(t.planDo||'')+'"':'')+'>'+aprIn(t0,t1,t.planDo)+'</div>'};
function pichPanel(d){
  if(d.zapomenuto)return '<div class="dh-pp w"><b>Neukončená směna '+den(d.zapomenuto.den)+' od '+esc(d.zapomenuto.prichod)+'</b><span>Kdy jste ten den odešli? Čas půjde ke schválení vedoucímu a hned se píchne dnešní příchod.</span>'+
    '<div class="dh-zs"><label>Odchod<input class="inp" type="time" data-zt aria-label="Čas odchodu"'+(d.zapomenuto.navrh?' value="'+esc(d.zapomenuto.navrh)+'"':'')+'></label><button type="button" class="dh-pb pr" data-pp="zapomenuto">Uložit a píchnout příchod</button></div><p class="dh-pperr" role="alert" hidden></p></div>';
  if(d.ted)return '<div class="dh-pp"><span class="dh-ppt"><i></i><span>V práci od <b>'+esc(d.ted.od)+'</b> · '+hm(d.ted.min)+'</span></span><button type="button" class="dh-pb od" data-pp="odchod">Odchod</button>'+aprHtml(d.ted)+'<p class="dh-pperr" role="alert" hidden></p></div>';
  return '<div class="dh-pp"><span class="dh-ppt"><i class="ne"></i>Nejste v práci</span><button type="button" class="dh-pb pr" data-pp="prichod">Příchod</button><p class="dh-pperr" role="alert" hidden></p></div>'}
var dq=function(t){return ' data-q="'+esc(norm(t))+'"'};
function app(el){if(!APPM)APPM=mesicS(new Date());if(!el.innerHTML)el.innerHTML='<p class="ob-sum">Načítám…</p>';
  return get('doch_moje','&mesic='+APPM+'&videno='+encodeURIComponent(vidCti())).then(function(d){KKD.nove=(d.vyrizeno||[]).length;novePromitni();var y=+d.mesic.slice(0,4),mo=+d.mesic.slice(5,7),akt=d.mesic===mesicS(new Date()),dn=dnesS();
    var VX=d.vymeny||{},VS={};(VX.smeny||[]).forEach(function(p){VS[p.id]=p});var VP=(VX.moje||[]).filter(function(v){return v.komu===VX.ja&&v.stav==='prevzato'}),VN=VX.nabidky||[];
    var vsT=function(v){return den(v.den)+' '+v.od+' – '+v.do},hl0=APPH;APPH='';
    /* úprava vlastního času → žádost ke schválení (jen s povolením „ze svého účtu“) */
    var ZA=d.zadosti||[],ZCK={};ZA.forEach(function(z){if(z.stav==='ceka'&&z.zaznam)ZCK[z.zaznam]=z});
    var odDne=(function(){var x=new Date();x.setDate(x.getDate()-(d.zadostDny||31));return x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate())})();
    var UZM=d.uzavreno||[],mUz=UZM.indexOf(d.mesic)>=0;
    var smiUp=function(z){return d.profil&&z.prichod.slice(0,10)>=odDne&&!(!z.odchod&&z.stav==='ok')&&UZM.indexOf(z.prichod.slice(0,7))<0};
    var ZST={ceka:['čeká na schválení','w'],schvaleno:['schváleno',''],zamitnuto:['zamítnuto','w'],zruseno:['staženo','']};
    var VR=d.vyrizeno||[],vrH=VR.length?'<section class="dh-vyr" aria-label="Vyřízeno vedoucím"><div class="dh-vyrh"><b>Vyřízeno vedoucím</b><button type="button" class="ob-ic" data-vsk="'+esc(VR[0].vyrizeno)+'">Skrýt</button></div><ul>'+VR.map(function(v){return '<li class="'+(v.ok?'ok':'ne')+'"><i aria-hidden="true">'+(v.ok?'✓':'✕')+'</i><span><b>'+esc(v.nazev)+'</b> · '+esc(v.popis)+(v.odpoved?'<small>„'+esc(v.odpoved)+'“</small>':'')+'</span></li>'}).join('')+'</ul></section>':'';
    var h=(hl0?'<p class="dh-ahl" role="status">'+esc(hl0)+'</p>':'')+vrH+(d.profil?pichPanel(d):d.ted&&akt?'<div class="dh-ted"><span><i></i>Teď v práci od '+esc(d.ted.od)+' · '+hm(d.ted.min)+'</span>'+aprHtml(d.ted)+'</div>':'')+
      '<div class="dh-as">'+(akt?'<div><small>Tento týden</small><b>'+hm(d.tyden)+'</b></div>':'')+'<div><small>'+MES[mo-1].replace(/^./,function(c){return c.toUpperCase()})+(akt?'':' '+y)+'</small><b>'+hm(d.mesicMin)+'</b></div></div>'+
      ((d.plan||[]).length?'<div class="dh-am"><b>Můj rozpis směn</b></div><ul class="dh-al dh-alu dh-plist">'+d.plan.map(function(p){var vs=VS[p.id];return '<li'+dq((p.den===dn?'dnes ':'')+den(p.den)+' '+p.den+' '+p.od+' '+p.do+' '+(p.poznamka||'')+' smena rozpis'+(vs&&vs.vymena?' vymena':''))+(p.den===dn?' class="dn"':'')+'><b>'+(p.den===dn?'dnes':den(p.den))+'</b><span>'+p.od+'\u00a0–\u00a0'+p.do+(p.poznamka?'<small>'+esc(p.poznamka)+'</small>':'')+
        (vs&&vs.vymena?'<small class="w">'+(vs.vymena.stav==='prevzato'?'⇄ převezme '+esc(vs.vymena.komuJmeno)+' – čeká na vedoucího':'⇄ nabízíte k výměně')+' · <button type="button" class="lnk" data-avx="'+vs.vymena.id+'">stáhnout</button></small>':'')+'</span><span class="dh-auc">'+(vs&&!vs.vymena?'<button type="button" class="dh-auzb" data-avn="'+p.id+'" title="Nabídnout směnu kolegům k výměně">⇄ Nabídnout<i class="dh-avl"> k výměně</i></button>':'')+'</span><strong>'+hm(p.min)+'</strong></li>'}).join('')+'</ul>':'<div class="dh-am"><b>Můj rozpis směn</b></div><p class="ob-0"><span>Na příštích 14 dní nemáte naplánovanou směnu.</span></p>')+
      (VP.length||VN.length?'<div class="dh-am"><b>Směny k převzetí</b></div><ul class="dh-al">'+VP.map(function(v){return '<li'+dq(den(v.den)+' '+v.den+' '+v.od+' '+v.do+' '+v.jmeno+' vymena prevzeti')+'><b>'+esc(den(v.den))+'</b><span>'+v.od+' – '+v.do+'<small class="w">od '+esc(v.jmeno)+' · bude vaše po schválení vedoucím</small></span><button type="button" class="ob-ic dh-avb" data-avr="'+v.id+'">Vrátit</button></li>'}).join('')+
        VN.map(function(v){return '<li'+dq(den(v.den)+' '+v.den+' '+v.od+' '+v.do+' '+v.jmeno+' '+(v.profeseNazev||'')+' '+(v.pozn||'')+' vymena nabidka')+'><b>'+esc(den(v.den))+'</b><span>'+v.od+' – '+v.do+(v.profeseNazev?' · '+esc(v.profeseNazev):'')+'<small>nabízí '+esc(v.jmeno)+(v.pozn?' – „'+esc(v.pozn)+'“':'')+'</small>'+(v.prekazka?'<small class="w">'+esc(v.prekazka)+'</small>':'')+'</span>'+(v.prekazka?'':'<button type="button" class="ob-ic dh-avb" data-avp="'+v.id+'">Vezmu si ji</button>')+'</li>'}).join('')+'</ul>':'')+
      '<div class="dh-am"><b>Volno a nepřítomnost</b><button type="button" class="ob-ic dh-avb" data-avol>+ Zadat</button></div>'+((d.volno||[]).length?'<ul class="dh-al">'+d.volno.map(function(v){var st={ceka:['čeká na schválení','w'],schvaleno:['platí',''],zamitnuto:['zamítnuto'+(v.odpoved?': '+v.odpoved:''),'w']}[v.stav]||['',''];
        return '<li'+dq(((d.volnoTypy||{})[v.typ]||v.typ)+' '+vRozsah(v)+' '+v.od+' '+v.do+' '+st[0]+' volno')+'><b>'+esc((d.volnoTypy||{})[v.typ]||v.typ)+'</b><span>'+vRozsah(v)+(st[0]?'<small class="'+st[1]+'">'+esc(st[0])+'</small>':'')+'</span>'+(v.stav!=='zamitnuto'&&v.do>=dn?'<button type="button" class="ob-ic" data-avz="'+v.id+'" aria-label="Zrušit volno">&times;</button>':'')+'</li>'}).join('')+'</ul>':'<p class="ob-0"><span>Dovolenou, nemoc nebo dny, kdy nemůžete, zadáte tlačítkem + Zadat. Vedoucí to uvidí v rozpisu.</span></p>')+
      (ZA.length?'<div class="dh-am"><b>Moje úpravy docházky</b></div><ul class="dh-al">'+ZA.map(function(z){var st=ZST[z.stav]||['',''],n=z.navrh||{};
        return '<li'+dq(den(n.prichod)+' '+st[0]+' uprava zadost')+'><b>'+(n.prichod?den(n.prichod):'')+'</b><span>'+(n.prichod?cas(n.prichod):'')+' – '+(n.odchod?cas(n.odchod):'…')+(z.puvodni?'<small>dřív '+cas(z.puvodni.prichod)+' – '+(z.puvodni.odchod?cas(z.puvodni.odchod):'?')+'</small>':'<small>chybějící směna</small>')+
          '<small class="'+st[1]+'">'+esc(st[0])+(z.odpoved&&z.stav!=='zruseno'?' – „'+esc(z.odpoved)+'“':'')+'</small></span>'+(z.stav==='ceka'?'<button type="button" class="ob-ic dh-avb" data-auzr="'+z.id+'">Stáhnout</button>':'')+'</li>'}).join('')+'</ul>':'')+
      '<div class="dh-am"><b>Odpracováno</b>'+(d.profil?'<button type="button" class="ob-ic dh-avb" data-auzn>+ Chybějící směna</button>':'')+'</div>'+
      '<div class="dh-amn"><button type="button" class="ob-ic" data-am="-1" aria-label="Předchozí měsíc">‹</button><b>'+MES[mo-1]+' '+y+'</b><button type="button" class="ob-ic" data-am="1" aria-label="Další měsíc"'+(akt?' disabled':'')+'>›</button></div>'+(mUz&&d.profil?'<p class="dh-auzz">Měsíc je uzavřený pro výplaty. Opravu času domluvte s vedoucím.</p>':'')+
      (d.smeny.length?'<ul class="dh-al dh-alu">'+d.smeny.map(function(z){var poz=!z.odchod&&z.stav==='ok'?['probíhá','ok']:z.stav==='ke_kontrole'?[z.odchod?'odchod doplněn, čeká na schválení':'neukončeno – při příštím příchodu doplňte odchod','w']:z.rucne?['zapsáno vedoucím, čeká na schválení','w']:z.stav==='schvaleno'?['schváleno vedoucím','']:[z.zdroj==='profil'?'píchnuto z profilu':'',''];
        return '<li'+dq(den(z.prichod)+' '+z.prichod.slice(0,10)+' '+cas(z.prichod)+' '+(z.odchod?cas(z.odchod):'')+' '+poz[0]+' odpracovano')+'><b>'+den(z.prichod)+'</b><span>'+cas(z.prichod)+' – '+(z.odchod?cas(z.odchod):z.stav==='ok'?'teď':'?')+(poz[0]?'<small class="'+poz[1]+'">'+esc(poz[0])+'</small>':'')+(ZCK[z.id]?'<small class="w">úprava na '+cas(ZCK[z.id].navrh.prichod)+' – '+(ZCK[z.id].navrh.odchod?cas(ZCK[z.id].navrh.odchod):'…')+' čeká na schválení</small>':'')+'</span><span class="dh-auc">'+(!ZCK[z.id]&&smiUp(z)?'<button type="button" class="dh-auzb" data-auz="'+z.id+'">✎ Upravit čas</button>':'')+'</span><strong>'+(z.odchod||z.stav==='ok'?hm(z.min):'')+'</strong></li>'}).join('')+'</ul>':'<p class="ob-0"><span>V tomto měsíci žádné směny.</span></p>')+
      '<p class="ob-sum">'+(d.profil?'Píchat můžete tady nebo na recepci. Špatný čas opravíte přes Upravit čas – změna platí po schválení vedoucím.':'Píchá se na recepci. Chybu ve směně nahlaste vedoucímu nebo ji opravte na píchačce.')+'</p>';
    el.innerHTML=h;casObnov();if(window.KKD&&KKD.po)KKD.po();
    var chyb=function(t){var p=$('.dh-pperr',el);if(p){p.textContent=t;p.hidden=false}};
    var pichni=function(t,body){$$('[data-pp]',el).forEach(function(x){x.disabled=true});
      post('doch_moje_pichni',body).then(function(r){
        if(r.potreba){app(el);return}
        var pp=$('.dh-pp',el);if(pp){pp.className='dh-pp ok '+(r.akce==='odchod'?'od':'pr');pp.innerHTML='<b class="dh-ppok">'+(r.akce==='odchod'?'Odchod '+esc(r.cas)+(r.min!=null?' · dnes '+hm(r.min):''):'Příchod '+esc(r.cas))+'</b>'+(r.doplneno?'<span>Odchod '+esc(r.doplneno)+' doplněn, čeká na schválení.</span>':'')+(r.akce==='odchod'&&vApl()?'<span>Hezký zbytek dne. Odhlašuji…</span>':'')}
        /* v aplikaci obsluhy po odchodu rovnou odhlásit (Patrik 16. 12. 2026) */
        if(r.akce==='odchod'&&vApl()){setTimeout(function(){KK.auth.logout().then(function(){location.replace(location.pathname)})},2200);return}
        setTimeout(function(){app(el)},2200)}).catch(function(x){$$('[data-pp]',el).forEach(function(y){y.disabled=false});chyb(x.message)})};
    el.onclick=function(e){var t=e.target.closest('[data-am],[data-pp],[data-ppz],[data-avol],[data-avz],[data-avn],[data-avx],[data-avp],[data-avr],[data-auz],[data-auzn],[data-auzr],[data-vsk]');if(!t)return;
      if(t.dataset.vsk){vidUloz(t.dataset.vsk);KKD.nove=0;novePromitni();return app(el)}
      if(t.dataset.auz){var zz=d.smeny.filter(function(x){return x.id===+t.dataset.auz})[0];if(zz)appUprava(el,zz,d);return}
      if(t.hasAttribute('data-auzn'))return appUprava(el,null,d);
      if(t.dataset.auzr)return potvrd('Stáhnout žádost o úpravu?','Záznam zůstane tak, jak je.','Stáhnout').then(function(ok){if(ok)post('doch_moje_zadost_zrus',{id:+t.dataset.auzr}).then(function(){APPH='Žádost stažena.';app(el)}).catch(function(x){chyb(x.message)})});
      var vym=function(body,nad,txt,ok){return potvrd(nad,txt,ok).then(function(a){if(a)post('doch_moje_vymena',body).then(function(r){APPH=r.hlaska;app(el)}).catch(function(x){chyb(x.message);var p=$('.dh-pperr',el);if(!p)el.insertAdjacentHTML('afterbegin','<p class="err-msg" role="alert">'+esc(x.message)+'</p>')})})};
      if(t.dataset.avn){var pn=VS[+t.dataset.avn];return appNabidka(el,+t.dataset.avn,pn?vsT(pn):'')}
      if(t.dataset.avx)return vym({akce:'zrus',id:+t.dataset.avx},'Stáhnout nabídku?','Směna zůstane vaše.','Stáhnout');
      if(t.dataset.avp){var vp=VN.filter(function(x){return x.id===+t.dataset.avp})[0];return vym({akce:'prevezmi',id:+t.dataset.avp},'Vzít si tuto směnu?',(vp?vsT(vp)+' od '+vp.jmeno+'. ':'')+'Vaše bude, až to schválí vedoucí.','Vezmu si ji')}
      if(t.dataset.avr)return vym({akce:'vrat',id:+t.dataset.avr},'Vrátit směnu?','Směna bude zase nabídnutá ostatním.','Vrátit');
      if(t.hasAttribute('data-avol'))return appVolno(el,d);
      if(t.dataset.avz)return potvrd('Zrušit volno?','Vedoucí uvidí, že volno už neplatí.','Zrušit volno').then(function(ok){if(ok)post('doch_moje_volno',{akce:'zrus',id:+t.dataset.avz}).then(function(){app(el)}).catch(function(x){chyb(x.message)})});
      if(t.dataset.am){var x=new Date(y,mo-1+(+t.dataset.am),1);APPM=mesicS(x);return app(el)}
      if(t.hasAttribute('data-ppz')){app(el);return}
      var a=t.dataset.pp;
      if(a==='zapomenuto'){var v=($('[data-zt]',el)||{}).value;if(!v)return chyb('Zadejte, kdy jste odešli.');return pichni(t,{akce:'zapomenuto',cas:v})}
      /* odchod potvrdit v okně, ať se neukončí směna omylem */
      if(a==='odchod')return potvrd('Opravdu odcházíte?','Ukončí se vaše dnešní směna'+(d.ted?' (v práci od '+d.ted.od+', zatím '+hm(d.ted.min)+')':'')+'.'+(vApl()?' Pak vás aplikace odhlásí.':' Příchod pak půjde zapsat znovu.'),'Ano, odcházím').then(function(ok){if(ok)pichni(t,{akce:'odchod'})});
      pichni(t,{akce:a})};
  }).catch(function(x){el.innerHTML='<p class="ob-0"><span>'+esc(x.message)+'</span></p>'})}

/* aplikace obsluhy: nabídnout směnu k výměně s volitelnou poznámkou pro kolegy */
function appNabidka(el,plan,popis){var dl=document.createElement('dialog');dl.className='dlg dh-dlg dh-vo';dl.setAttribute('aria-labelledby','dhanv');
  dl.innerHTML='<form method="dialog" novalidate><h2 id="dhanv">Nabídnout směnu k výměně?</h2><p class="mut">'+(popis?esc(popis)+'. ':'')+'Kolegové ji uvidí a kdo si ji vezme, tomu ji vedoucí jedním klikem přepíše. Do té doby je směna vaše.</p>'+
    '<label class="f">Poznámka pro kolegy<input class="inp" name="pozn" maxlength="300" placeholder="nepovinné – např. proč měníte"></label><p class="err-msg" role="alert" hidden></p>'+
    '<div class="dh-potb"><button type="button" class="btn gh" data-x>Zpět</button><button type="submit" class="btn pri">Nabídnout</button></div></form>';
  document.body.appendChild(dl);var f=$('form',dl),er=$('.err-msg',dl),zav=function(){try{dl.close()}catch(e){}dl.remove()};
  dl.addEventListener('click',function(e){if(e.target===dl)return zav();var t=e.target.closest('button');if(t&&t.hasAttribute('data-x'))zav()});
  dl.addEventListener('cancel',function(e){e.preventDefault();zav()});
  f.addEventListener('submit',function(e){e.preventDefault();er.hidden=true;var b=$('[type=submit]',dl);b.disabled=true;
    post('doch_moje_vymena',{akce:'nabidni',plan:plan,pozn:f.pozn.value.trim()}).then(function(r){zav();APPH=r.hlaska;app(el)}).catch(function(x){b.disabled=false;er.textContent=x.message;er.hidden=false})});
  dl.showModal();f.pozn.focus()}
var vApl=function(){return document.documentElement.classList.contains('ob-on')};
/* aplikace obsluhy: úprava vlastního příchodu / odchodu (z = záznam, null = chybějící směna) → žádost ke schválení */
function appUprava(el,z,d){var dl=document.createElement('dialog');dl.className='dlg dh-dlg dh-vo';dl.setAttribute('aria-labelledby','dhauz');
  var d0=z?z.prichod.slice(0,10):dnesS(),p0=z?cas(z.prichod):'',o0=z&&z.odchod?cas(z.odchod):'',hh=function(t){return t?('0'+t).slice(-5):''};
  dl.innerHTML='<form method="dialog" novalidate><h2 id="dhauz">'+(z?'Upravit čas směny':'Chybějící směna')+'</h2><p class="mut">'+(z?'Původně '+den(z.prichod)+' '+p0+' – '+(o0||'?')+'. ':'')+'Změna platí, až ji schválí vedoucí. Do té doby se počítá původní čas.</p>'+
    '<label class="f">Den příchodu<input class="inp" type="date" name="den" value="'+d0+'" max="'+dnesS()+'"></label>'+
    '<div class="dh-2c"><label class="f">Příchod<input class="inp" type="time" name="pri" value="'+hh(p0)+'"></label><label class="f">Odchod<input class="inp" type="time" name="odc" value="'+hh(o0)+'"></label></div>'+
    '<label class="f">Důvod<input class="inp" name="duv" maxlength="300" placeholder="např. zapomněl(a) jsem píchnout"></label><p class="err-msg" role="alert" hidden></p>'+
    '<div class="dh-potb"><button type="button" class="btn gh" data-x>Zpět</button><button type="submit" class="btn pri">Poslat ke schválení</button></div></form>';
  document.body.appendChild(dl);var f=$('form',dl),er=$('.err-msg',dl),zav=function(){try{dl.close()}catch(e){}dl.remove()};
  dl.addEventListener('click',function(e){if(e.target===dl)return zav();var t=e.target.closest('button');if(t&&t.hasAttribute('data-x'))zav()});
  dl.addEventListener('cancel',function(e){e.preventDefault();zav()});
  f.addEventListener('submit',function(e){e.preventDefault();er.hidden=true;
    if(!f.den.value||!f.pri.value||!f.odc.value){er.textContent='Vyplňte den, příchod i odchod.';er.hidden=false;return}
    /* odchod dřív než příchod = přes půlnoc, další den */
    var dO=f.den.value;if(f.odc.value<=f.pri.value){var x=new Date(dO+'T12:00:00');x.setDate(x.getDate()+1);dO=x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate())}
    if(z&&f.den.value+' '+f.pri.value===z.prichod.slice(0,16)&&z.odchod&&dO+' '+f.odc.value===z.odchod.slice(0,16)){er.textContent='Čas se nezměnil.';er.hidden=false;return}
    var b=$('[type=submit]',dl);b.disabled=true;
    post('doch_moje_zadost',{zaznam:z?z.id:0,prichod:f.den.value+' '+f.pri.value,odchod:dO+' '+f.odc.value,duvod:f.duv.value.trim()}).then(function(){zav();APPH='Úprava odeslána ke schválení vedoucímu.';app(el)}).catch(function(x){b.disabled=false;er.textContent=x.message;er.hidden=false})});
  dl.showModal();f.pri.focus()}

/* aplikace obsluhy: zadání volna ve vlastním profilu */
function appVolno(el,d){var T=d.volnoTypy||{},typ='',dl=document.createElement('dialog');dl.className='dlg dh-dlg dh-vo';dl.setAttribute('aria-labelledby','dhavo');
  dl.innerHTML='<form method="dialog" novalidate><h2 id="dhavo">Volno / nemůžu</h2><p class="mut">Dovolenou schvaluje vedoucí, nemoc a „nemůžu“ platí hned.</p>'+
    '<div class="seg dh-vos" role="group" aria-label="Druh">'+Object.keys(T).map(function(k){return '<button type="button" data-vt="'+k+'" aria-pressed="false">'+esc(T[k])+'</button>'}).join('')+'</div>'+
    '<div class="dh-2c"><label class="f">Od<input class="inp" type="date" name="od" value="'+dnesS()+'"></label><label class="f">Do (včetně)<input class="inp" type="date" name="do" value="'+dnesS()+'"></label></div>'+
    '<label class="f">Poznámka<input class="inp" name="pozn" maxlength="300" placeholder="nepovinné"></label><p class="err-msg" role="alert" hidden></p>'+
    '<div class="dh-potb"><button type="button" class="btn gh" data-x>Zpět</button><button type="submit" class="btn pri">Odeslat</button></div></form>';
  document.body.appendChild(dl);var f=$('form',dl),er=$('.err-msg',dl),zav=function(){try{dl.close()}catch(e){}dl.remove()};
  f.addEventListener('input',function(){if(f.do.value<f.od.value)f.do.value=f.od.value});
  dl.addEventListener('click',function(e){var t=e.target.closest('button');if(e.target===dl)return zav();if(!t)return;if(t.hasAttribute('data-x'))return zav();
    if(t.dataset.vt){typ=t.dataset.vt;$$('[data-vt]',dl).forEach(function(b){b.setAttribute('aria-pressed',b===t)})}});
  dl.addEventListener('cancel',function(e){e.preventDefault();zav()});
  f.addEventListener('submit',function(e){e.preventDefault();er.hidden=true;if(!typ){er.textContent='Vyberte druh.';er.hidden=false;return}
    post('doch_moje_volno',{typ:typ,od:f.od.value,do:f.do.value,pozn:f.pozn.value.trim()}).then(function(){zav();app(el)}).catch(function(x){er.textContent=x.message;er.hidden=false})});
  dl.showModal()}

/* malé běžící počítadlo „v práci“ v horní liště aplikace obsluhy: plní všechny [data-obcas] v dokumentu */
var CAS={zac:null,od:'',int:0};
function casNastav(t){CAS.zac=t?Date.now()-t.sek*1000:null;CAS.od=t?t.od:'';casKresli()}
function casKresli(){var L=$$('[data-obcas]');if(!L.length)return;var t='';
  if(CAS.zac){var s=Math.max(0,Math.floor((Date.now()-CAS.zac)/1000)),h=Math.floor(s/3600),m=Math.floor(s/60)%60;t=h+':'+pad(m)+':'+pad(s%60)}
  L.forEach(function(e){e.hidden=!CAS.zac;var b=e.querySelector('b');if(b&&b.textContent!==t)b.textContent=t;e.title=CAS.zac?'V práci od '+CAS.od:''})}
/* vyřízené žádosti: co už člověk skryl, se pamatuje v prohlížeči (čas posledního skrytého) */
var VIDK=function(){return 'kk_doch_videno_'+(ja().id||'')};
function vidCti(){try{return localStorage.getItem(VIDK())||''}catch(e){return ''}}
function vidUloz(v){try{localStorage.setItem(VIDK(),v)}catch(e){}}
function novePromitni(){var n=window.KKD&&KKD.nove|0,a=$('.ob-tile[href="#o/dochazka"]');if(!a)return;
  var b=$('.ob-tile-n',a),sub=$('.ob-tile-t span',a);
  if(n&&!b){b=document.createElement('span');b.className='ob-tile-n';a.appendChild(b)}
  if(b){if(n){b.textContent=n;b.setAttribute('aria-label',n+' '+(n===1?'vyřízená žádost':n<5?'vyřízené žádosti':'vyřízených žádostí'))}else b.remove()}
  if(sub){if(!sub.dataset.dh0)sub.dataset.dh0=sub.textContent;sub.textContent=n?n+' '+(n===1?'vyřízená žádost':n<5?'vyřízené žádosti':'vyřízených žádostí'):sub.dataset.dh0}}
function casObnov(){if(CAS.int)get('doch_ted','&videno='+encodeURIComponent(vidCti())).then(function(d){casNastav(d.ted);KKD.nove=d.nove|0;novePromitni()}).catch(function(){})}
function casovac(){if(CAS.int)return;CAS.int=setInterval(casKresli,1000);casObnov();setInterval(casObnov,60000);
  document.addEventListener('visibilitychange',function(){if(!document.hidden)casObnov()})}
/* Nastavení → Docházka (hlavní Nastavení administrace, jen správce) */
function nastaveniView(el,api){A=api||A;if(ja().role!=='admin'){el.innerHTML='<div class="card mut">Nastavení docházky smí měnit jen správce.</div>';return}
  nahraj(el);var k=NKOTVA;NKOTVA='';
  return nastaveni(el).then(function(){if(!k)return;var s=$(k,el);if(s)setTimeout(function(){s.scrollIntoView({block:'start'})},60)})}
window.KKD={nove:0,promitni:novePromitni,admin:admin,uzivatel:uzivatel,app:app,casovac:casovac,odznak:odznak,nastaveni:nastaveniView,jdiNast:jdiNast};
})();

/* =====================================================================
   Kemp Krumlov – APLIKACE PRO OBSLUHU
   Jednoduchý vzhled administrace pro účty se vzhledem „Aplikace pro obsluhu“ (Uživatelé → Upravit).
   Obsluha vidí jen dnešní práci ve svých sekcích (Ubytování, Lodě, Doprava) – žádné souhrny, ceny ani nastavení.
   Funguje na mobilu (spodní lišta) i na PC (menu vlevo). Správce si ji může prohlédnout: Uživatelé → Náhled aplikace.
   Data a změny jdou přes window.KKR stejně jako v plné administraci, každá akce se zapíše do historie rezervace.
   Adresy: #o (Přehled), #o/ubytovani, #o/pujcovna, #o/doprava
   ===================================================================== */
(function(){
'use strict';
var R,A,ja,den,box,poslSek='',slysi=false,poHotovo=null;
var $=function(s,r){return (r||document).querySelector(s)},$$=function(s,r){return [].slice.call((r||document).querySelectorAll(s))};
var esc=function(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var D=function(s){var p=s.split('-');return new Date(+p[0],p[1]-1,+p[2])};
var I=function(d){return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2)};
var ADD=function(s,n){var d=D(s);d.setDate(d.getDate()+n);return I(d)};
var DNES=function(){return I(new Date())};
var DNY=['neděle','pondělí','úterý','středa','čtvrtek','pátek','sobota'],DNYK=['ne','po','út','st','čt','pá','so'];
var kr=function(s){if(!s)return '';var d=D(s);return d.getDate()+'. '+(d.getMonth()+1)+'.'};
var kc=function(n){return Number(n||0).toLocaleString('cs-CZ')+' Kč'};
var pl=function(n,a,b,c){return n===1?a:n>=2&&n<=4?b:c};
var sv=function(p,s){return '<svg viewBox="0 0 24 24" width="'+(s||22)+'" height="'+(s||22)+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>'};
var IK={
  dochazka:'<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/>',
  prehled:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  ubytovani:'<path d="M3 10l9-6 9 6"/><path d="M5 9v11h14V9"/><path d="M10 20v-5h4v5"/>',
  pujcovna:'<path d="M2 13h20c-2 4-6 5-10 5S4 17 2 13z"/><path d="M8 3l8 14"/><path d="M3 21c2 0 2-1 4.5-1s2.5 1 4.5 1 2-1 4.5-1 2.5 1 4.5 1"/>',
  doprava:'<path d="M2 6h12v10H2z"/><path d="M14 9h4l4 4v3h-8"/><circle cx="6.5" cy="17.5" r="2"/><circle cx="17.5" cy="17.5" r="2"/>',
  zpet:'<path d="M15 5l-7 7 7 7"/>',vpred:'<path d="M9 5l7 7-7 7"/>',tisk:'<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  tel:'<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
  ven:'<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  klic:'<circle cx="7.5" cy="15.5" r="4.5"/><path d="M10.7 12.3L21 2M17 6l3 3M15 8l2 2"/>',
  sipven:'<path d="M7 17L17 7"/><path d="M9 7h8v8"/>',dovnitr:'<path d="M17 7L7 17"/><path d="M15 17H7V9"/>',seznam:'<path d="M9 6h12M9 12h12M9 18h12"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',kal:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',dost:'<path d="M4 20V11M10 20V5M16 20v-6M21 20H3"/>',
  hledat:'<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',ok:'<path d="M5 12l5 5 9-10"/>',zprava:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',lide:'<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3.2 3.2 0 0 1 0 6.2M21 20c0-2.8-1.7-5.1-4-5.8"/>'
};
var MOD={ubytovani:{n:'Ubytování',c:'u'},pujcovna:{n:'Lodě',c:'l'},doprava:{n:'Doprava',c:'d'},dochazka:{n:'Docházka',c:'x'}};

/* ---------- data jednoho dne ---------- */
var akt=function(){return R.vse().filter(function(r){return r.stav!=='zru'&&r.stav!=='blk'})};
var sLod=function(r){return !!(r.lode&&R.lodePocet(r.lode))};
var posD=function(r){var d=R.lodeDny(r.lode);return d[d.length-1]};
var maMisto=function(r){return !!((r.mista||[]).length||(r.dalsi&&(+r.dalsi.stan||+r.dalsi.karavan)))};
var venK=function(r){return Object.keys(R.lodeVen(r)).length>0};
var dopDen=function(r){return r.doprava.den||(sLod(r)?r.lode.den:r.od)};
var vyzDen=function(r){return r.vyzved.den||(sLod(r)?posD(r):r.od)};
var poradiM=function(k){return R.mistaReky().map(function(x){return x.k}).indexOf(k)};
var cas=function(a,b){return (a||'99').localeCompare(b||'99','cs',{numeric:true})};
function jizdy(L,kl){var m={};L.forEach(function(r){var v=r[kl],k=v.misto+'|'+(v.cas||'');var g=m[k]=m[k]||{kl:kl,misto:v.misto,cas:v.cas||'',L:[],osob:0,aut:0,kusy:{}};g.L.push(r);g.osob+=+v.osob||0;g.aut+=R.aut(v.osob);
    /* lodě, které jedou s lidmi na start / čekají v cíli na odvoz */
    if(sLod(r)&&(kl==='doprava'?r.lode.odkud===v.misto:r.lode.kam===v.misto))Object.keys(r.lode.kusy).forEach(function(t){g.kusy[t]=(g.kusy[t]||0)+(+r.lode.kusy[t]||0)})});
  return Object.keys(m).map(function(k){var g=m[k];g.hot=g.L.every(function(r){return r[kl].hotovo});return g})}
function data(x){var L=akt(),o={},dn=DNES();
  o.pri=L.filter(function(r){return maMisto(r)&&r.od===x});
  o.odj=L.filter(function(r){return maMisto(r)&&r.do===x});
  o.ted=L.filter(function(r){return maMisto(r)&&r.od<=x&&x<r.do});
  o.vyd=L.filter(function(r){return sLod(r)&&(r.lode.den===x||(x===dn&&r.lode.den<x&&!r.lode.vydano&&r.stav!=='odj'))});
  o.vra=L.filter(function(r){return sLod(r)&&((posD(r)===x&&(r.lode.vydano||r.lode.den<x))||(x===dn&&r.lode.vydano&&posD(r)<x&&venK(r)))});
  o.jiz=jizdy(L.filter(function(r){return r.doprava&&r.doprava.misto&&r.doprava.misto!=='kemp'&&dopDen(r)===x}),'doprava');
  o.vyz=jizdy(L.filter(function(r){return r.vyzved&&r.vyzved.misto&&r.vyzved.misto!=='kemp'&&vyzDen(r)===x}),'vyzved');
  var ser=function(a,b){return cas(a.doprava&&a.doprava.cas,b.doprava&&b.doprava.cas)||String(a.jmeno).localeCompare(String(b.jmeno),'cs')};
  o.vyd.sort(ser);o.vra.sort(function(a,b){return cas(a.vyzved&&a.vyzved.cas,b.vyzved&&b.vyzved.cas)||String(a.jmeno).localeCompare(String(b.jmeno),'cs')});
  return o}
var HOT={pri:function(r){return r.stav==='uby'||r.stav==='odj'},odj:function(r){return r.stav==='odj'},vyd:function(r){return !!r.lode.vydano},vra:function(r){return !!r.lode.vydano&&!venK(r)}};
var zbyva=function(L,k){return L.filter(function(r){return !HOT[k](r)}).length};

/* ---------- popisky ---------- */
var mistoKr=function(r){var m=r.mista||[];if(m.length){var p=m[0].split('-'),t={chatka:'chatka',podsad:'stan',teepee:'teepee'}[p[0]]||p[0];return {t:t,n:p[0]==='teepee'?'':p[1],vic:m.length-1}}
  var d=r.dalsi||{};return d.karavan?{t:'karavan',n:'',vic:0}:{t:'vl. stan',n:+d.stan>1?d.stan+'×':'',vic:0}};
var mistaTxt=function(r){var a=(r.mista||[]).map(R.nazev),d=r.dalsi||{};if(+d.stan)a.push(d.stan+'× vlastní stan');if(+d.karavan)a.push(d.karavan+'× karavan');return a.join(', ')};
var osob=function(r){var o=r.osoby||{};if(window.KKC&&KKC.osobPocet)return KKC.osobPocet(o);var n=0;Object.keys(o).forEach(function(k){n+=+o[k]||0});return n};
var noci=function(r){return Math.round((D(r.do)-D(r.od))/864e5)};
var efP=function(r){return window.KKP&&KKP.ef?KKP.ef(r):r};/* stav platby ze spárovaných plateb (admin/platby.js) */
var zaplaceno=function(r){r=efP(r);var p=r.platba,c=+r.cena||0;if(p&&p.zaplaceno!=null)return Math.min(c,+p.zaplaceno);return !p?0:p.stav==='vse'?c:p.stav==='zal'?Math.min(c,+p.zaloha||0):0};
var doplatek=function(r){return Math.max(0,(+r.cena||0)-zaplaceno(r))};
var cekaZal=function(r){r=efP(r);return !!(r.platba&&r.platba.stav==='ceka')};
var kusN=function(k,n){var V={padla:['pádlo','pádla','pádel'],vesty:['vesta','vesty','vest'],barely:['barel','barely','barelů']}[k];if(V)return n===1?V[0]:n<5?V[1]:V[2];var p=window.KKC&&KKC.p(k);return p?p.n:k};
var kusyLi=function(k){return Object.keys(k||{}).filter(function(x){return +k[x]>0}).sort(function(a,b){return (a in R.VYB)-(b in R.VYB)}).map(function(x){var lod=!(x in R.VYB);return '<li'+(lod?' class="lod"':'')+'><b>'+k[x]+(lod?'×':'')+'</b> '+esc(kusN(x,+k[x]))+'</li>'}).join('')};
var lodiN=function(k){var n=0;Object.keys(k||{}).forEach(function(x){if(!(x in R.VYB))n+=+k[x]||0});return n};
var telN=function(r){return r.telefon?'<a class="ob-tnum" href="tel:'+esc(String(r.telefon).replace(/\s/g,''))+'">'+sv(IK.tel,13)+esc(r.telefon)+'</a>':''};
var tel=function(r){return r.telefon?'<a class="ob-tel" href="tel:'+esc(String(r.telefon).replace(/\s/g,''))+'" aria-label="Zavolat – '+esc(r.jmeno)+'">'+sv(IK.tel,20)+'</a>':''};
var jazyk=function(r){var j=r.jazyk||r.lang;return j&&j!=='cs'?'<span class="ob-ch">'+esc(String(j).toUpperCase())+'</span>':''};
var platbaCh=function(r){if(cekaZal(r))return '<span class="ob-ch zl">Záloha nezaplacena'+(r.platba.splatnost?' (do '+kr(r.platba.splatnost)+')':'')+'</span>';var d=doplatek(r);
  return +r.cena?(d?'<span class="ob-ch zl">Doplatit '+kc(d)+'</span>':'<span class="ob-ch ok">Zaplaceno</span>'):''};

/* ---------- změna rezervace (zápis do historie) ---------- */
/* hlídání platby před koncem (odhlášení, vrácení lodí): když host dluží, zeptá se; go(z) dostane případně zaplacenou platbu */
/* stejná pojistka jako v administraci: ubytování / odhlášení v jiný den, než říká rezervace */
function datum(r,st,go){var t=DNES(),d=st==='uby'?r.od:r.do;if(!d||d===t)return go();var n=Math.abs(Math.round((new Date(d)-new Date(t))/864e5)),dn=n+' '+pl(n,'den','dny','dní');
  A.ptej('Termín nesedí s dnešním datem\n\n'+r.jmeno+' má '+(st==='uby'?'příjezd ':'odjezd ')+kr(d)+(st==='uby'?(d>t?' – to je až za '+dn:' – měl přijet už před '+dn):(d>t?' – pobyt ještě neskončil':' – měl odjet už dřív'))+'.\n\nOpravdu '+(st==='uby'?'ubytovat':'odhlásit')+'?',{ok:st==='uby'?'Přesto ubytovat':'Přesto odhlásit',ne:'Zpět',nebezp:1}).then(function(a){if(a)go()})}
function hlidejPlatbu(r,co,go){var d=doplatek(r);if(!d||!(+r.cena))return go({});var nz=cekaZal(r)?'Pozor – host nezaplatil ani zálohu!':'Pozor – host nezaplatil!';
  var bez=function(){A.ptej('Opravdu bez zaplacení?\n\n'+r.jmeno+' dluží '+kc(d)+'. Dluh zůstane u rezervace.',{ok:co+' bez platby',ne:'Zpět',nebezp:1}).then(function(a){if(a)go({})})};
  if(!ja.platby)return A.ptej(nz+'\n\n'+r.jmeno+' dluží '+kc(d)+'. Vyberte peníze, platbu potvrdí správce.',{ok:co+' i tak',ne:'Zpět',nebezp:1}).then(function(a){if(a)go({})});
  A.ptej(nz+'\n\n'+r.jmeno+' dluží '+kc(d)+'.\n\nZaplatil teď?',{ok:'Zaplaceno '+kc(d),ne:'Nezaplatil'}).then(function(a){if(!a)return bez();go({platba:Object.assign({zaloha:0,splatnost:''},r.platba||{},{stav:'vse',kdy:Date.now()})},' · zaplaceno '+kc(d))})}
function zmen(r,z,co,tichy){var z0={};Object.keys(z).forEach(function(k){z0[k]=r[k]===undefined?null:JSON.parse(JSON.stringify(r[k]))});
  z.hist=(r.hist||[]).concat([{t:Date.now(),kdo:ja.jmeno,co:co}]).slice(-200);
  try{R.uprav(r.id,z)}catch(x){A.toast(x.message,1);return false}
  KK.zaznam('Rezervace',(r.cislo||'')+' '+r.jmeno+' – '+co);
  kresli();
  if(!tichy)A.toast(r.jmeno+': '+co.charAt(0).toLowerCase()+co.slice(1)+'.',0,{t:'Vrátit',fn:function(){var a=R.vse().filter(function(x){return x.id===r.id})[0];if(!a)return;var zz={};Object.keys(z0).forEach(function(k){if(k!=='hist')zz[k]=z0[k]===null?undefined:z0[k]});zmen(a,zz,'Vráceno zpět: '+co,1);A.toast('Vráceno zpět.')}});
  return true}
var najdi=function(id){return R.vse().filter(function(x){return x.id===id})[0]};
var AKCE={
  ubytovat:function(r){var go=function(){zmen(r,{stav:'uby'},'Host ubytován')},zal=function(){if(cekaZal(r))A.ptej('Záloha ještě není zaplacená\n\nUbytovat '+r.jmeno+' i tak?',{ok:'Ubytovat'}).then(function(a){if(a)go()});else go()};
    datum(r,'uby',zal)},
  odhlasit:function(r){var g0=function(){var go=function(){hlidejPlatbu(r,'Odhlásit',function(x,t){zmen(r,Object.assign({stav:'odj'},x),'Host odhlášen, klíče vráceny'+(t||''))})};
    if(sLod(r)&&r.lode.vydano&&venK(r))A.ptej('Host má ještě půjčené lodě\n\n'+R.lodeKusyTxt(R.lodeVen(r))+'. Odhlásit i tak?',{ok:'Odhlásit'}).then(function(a){if(a)go()});else go()};datum(r,'odj',g0)},
  zpetUby:function(r){A.ptej('Vrátit ubytování zpět?\n\n'+r.jmeno+' bude zase „čeká na příjezd“.',{ok:'Vrátit zpět'}).then(function(a){if(a)zmen(r,{stav:'pot'},'Ubytování vráceno zpět',1)})},
  zpetOdj:function(r){A.ptej('Vrátit odhlášení zpět?\n\n'+r.jmeno+' bude zase ubytovaný.',{ok:'Vrátit zpět'}).then(function(a){if(a)zmen(r,{stav:'uby'},'Odhlášení vráceno zpět',1)})},
  zaloha:function(r){var p=Object.assign({},r.platba,{stav:'zal',kdy:Date.now()}),z={platba:p};if(r.stav==='pop')z.stav='pot';zmen(r,z,'Záloha zaplacena ('+kc(p.zaloha)+')'+(z.stav?' – rezervace potvrzena':''))},
  doplaceno:function(r){var d=doplatek(r);A.ptej('Host zaplatil na místě?\n\n'+r.jmeno+' · '+kc(d),{ok:'Zaplaceno'}).then(function(a){if(!a)return;var p=Object.assign({zaloha:0,splatnost:''},r.platba||{},{stav:'vse',kdy:Date.now()}),z={platba:p};if(r.stav==='pop')z.stav='pot';zmen(r,z,'Zaplaceno celé ('+kc(r.cena)+')')})},
  vydat:function(r,k){var mi=R.lodeMimo(r,'vyd',DNES());if(mi&&!k&&!AKCE._ok)return A.ptej('Výdej mimo termín\n\n'+r.jmeno+': '+mi+'\n\nVydat i tak? Zapíše se to do historie.',{ok:'Vydat mimo termín',ne:'Zpět'}).then(function(a){if(a){AKCE._ok=1;try{AKCE.vydat(r)}finally{AKCE._ok=0}}});hlidejPlatbu(r,'Vydat',function(x,t){t=(t||'')+(mi?' – '+mi:'');var l=Object.assign({},r.lode,{vydano:{kdy:Date.now(),kdo:ja.jmeno,kusy:k||R.lodePotreba(r.lode)},vraceno:[]});zmen(r,Object.assign({lode:l},x),'Lodě vydány: '+R.lodeKusyTxt(l.vydano.kusy)+(t||''))})},
  poskozeni:function(r0){var d=document.createElement('dialog'),rid=r0&&r0.id?r0.id:'',pevna=!!rid,typ='poskozeno';d.className='dlg ptj ob-po';d.setAttribute('aria-labelledby','obpoh');
    var IKW='<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>';
    var kresliPo=function(){var C=R.lodeCelkem(),T=R.lodeTypy(),P=R.poskozene().filter(function(x){return !pevna||x.rez===rid}),RZ=R.poskozRez(den),rr=rid?R.vse().filter(function(x){return x.id===rid})[0]:null,
      mk=rr&&rr.lode?(rr.lode.vydano?rr.lode.vydano.kusy:R.lodePotreba(rr.lode)):{},MX=rid?R.poskozMax(rid):null,
      opt=T.map(function(p){return [p.k,p.n]}).concat(Object.keys(R.VYB).map(function(k){return [k,R.VYB[k]]})).filter(function(o){return !rid||+mk[o[0]]>0}).sort(function(a,b){return (mk[b[0]]?1:0)-(mk[a[0]]?1:0)});
      d.innerHTML='<form method="dialog" novalidate><h2 id="obpoh">Poškozené a ztracené věci</h2><p>Co je rozbité nebo se ztratilo, se odečte ze skladu a nebude se nabízet k půjčení. Jako opravené nebo nalezené to označí správce v Nastavení → Půjčovna a zálohy.</p>'+
       (pevna&&rr?'<div class="ob-po-fix"><input type="hidden" name="rez" value="'+rr.id+'"><small>Rezervace</small><b>'+esc(rr.jmeno)+' · '+esc(rr.cislo||'')+'</b><span>'+esc(R.lodeKusyTxt(mk))+'</span></div>':'<label class="f ob-po-r">Rezervace (kdo to způsobil)<select class="inp" name="rez"><option value="">– bez rezervace (nevíme / při údržbě) –</option>'+RZ.map(function(r){return '<option value="'+r.id+'"'+(r.id===rid?' selected':'')+'>'+esc(r.jmeno)+' · '+esc(r.cislo||'')+' · '+esc(R.lodeKusyTxt(r.lode.vydano?r.lode.vydano.kusy:R.lodePotreba(r.lode)))+'</option>'}).join('')+'</select></label>')+
       '<div class="ob-po-ty" role="radiogroup" aria-label="Co se stalo">'+[['poskozeno','Poškozeno',IKW],['ztraceno','Ztraceno','<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4M9 9l4 4M13 9l-4 4"/>']].map(function(t){return '<button type="button" role="radio" data-ty="'+t[0]+'" aria-checked="'+(typ===t[0])+'">'+sv(t[2],18)+t[1]+'</button>'}).join('')+'</div>'+
       '<p class="ob-po-h">Zaškrtněte, co se týká, a nastavte počet:</p><ul class="ob-po-i">'+opt.map(function(o){var sk=C[o[0]]||0,u=+mk[o[0]]||0,mx=MX?Math.min(+MX[o[0]]||0,u):sk;return '<li class="'+(mx?'':'off')+'"><label class="ob-po-c"><input type="checkbox" name="c_'+o[0]+'"'+(mx?'':' disabled')+'><span><b>'+esc(o[1])+'</b><small>'+(MX?(u?'host měl '+u+(u!==mx?' · zbývá '+mx:''):'host neměl'):'skladem '+sk)+'</small></span></label><span class="ob-po-s"><button type="button" data-pd="-1" data-pk="'+o[0]+'" aria-label="Méně – '+esc(o[1])+'">−</button><input class="inp" type="number" name="n_'+o[0]+'" min="0" max="'+mx+'" value="0" inputmode="numeric" aria-label="Počet – '+esc(o[1])+'"><button type="button" data-pd="1" data-pk="'+o[0]+'" aria-label="Více – '+esc(o[1])+'">+</button></span></li>'}).join('')+'</ul>'+
       '<label class="f ob-po-p">Poznámka – co se stalo<textarea class="inp" name="popis" rows="3" placeholder="např. prasklé dno u kanoe č. 12, utopené pádlo, roztržená vesta"></textarea></label><p class="pct-e" role="alert"></p>'+
       '<div class="ptj-b"><button type="button" class="btn gh" data-n>Zavřít</button><button type="submit" class="btn pri">Nahlásit</button></div></form>';
      var f=d.querySelector('form');
      if(f.rez.tagName==='SELECT')f.rez.addEventListener('change',function(){rid=f.rez.value;var p0=f.popis.value;kresliPo();d.querySelector('[name=popis]').value=p0});
      f.addEventListener('change',function(e){var t=e.target;if(t.type==='checkbox'){var n=f['n_'+t.name.slice(2)];if(t.checked&&!+n.value)n.value=1;if(!t.checked)n.value=0}else if(t.name&&t.name.indexOf('n_')===0){var c=f['c_'+t.name.slice(2)];t.value=Math.max(0,Math.min(+t.max,Math.round(+t.value||0)));c.checked=+t.value>0}});
      f.addEventListener('submit',function(e){e.preventDefault();var C2=R.lodeCelkem(),M2=f.rez.value?R.poskozMax(f.rez.value):null,vyb=[],chyba='';opt.forEach(function(o){var n=Math.round(+f['n_'+o[0]].value||0),mx=M2?(+M2[o[0]]||0):(C2[o[0]]||0);if(f['c_'+o[0]].checked&&n>0){if(n>mx)chyba=o[1]+': '+(M2?'host měl půjčeno jen '+mx+' ks':'skladem je jen '+mx+' ks')+'.';vyb.push([o[0],n])}});
        var er=d.querySelector('.pct-e');if(!vyb.length){er.textContent='Zaškrtněte aspoň jednu věc a nastavte počet.';return}if(chyba){er.textContent=chyba;return}if(!f.popis.value.trim()){er.textContent='Napište prosím do poznámky, co se stalo.';f.popis.focus();return}
        rid=f.rez.value;vyb.forEach(function(v){R.poskozPridej(v[0],v[1],f.popis.value,ja.jmeno,rid,typ)});var txt=vyb.map(function(v){return v[1]+'× '+R.poskozNazev(v[0]).toLowerCase()}).join(', ');
        KK.zaznam('Rezervace',(rid?((R.vse().filter(function(x){return x.id===rid})[0]||{}).cislo||'')+' ':'')+(typ==='ztraceno'?'ztraceno':'poškozeno')+(poHotovo?': ':' z aplikace: ')+txt+' – '+f.popis.value.trim());A.toast((typ==='ztraceno'?'Ztraceno':'Poškozeno')+': '+txt+' – odečteno ze skladu.');kresliPo();(poHotovo||kresli)()})};
    kresliPo();document.body.appendChild(d);
    d.addEventListener('click',function(e){var b=e.target.closest('button');if(e.target===d||(b&&b.hasAttribute('data-n'))){d.close();d.remove();return}if(!b)return;
      if(b.dataset.ty){typ=b.dataset.ty;[].forEach.call(d.querySelectorAll('[data-ty]'),function(x){x.setAttribute('aria-checked',x.dataset.ty===typ)});return}
      if(b.dataset.pd){var f=d.querySelector('form'),n=f['n_'+b.dataset.pk],c=f['c_'+b.dataset.pk];if(c.disabled)return;n.value=Math.max(0,Math.min(+n.max,(+n.value||0)+(+b.dataset.pd)));c.checked=+n.value>0;return}
      if(b.dataset.opr){R.poskozOprav(b.dataset.opr,ja.jmeno);KK.zaznam('Rezervace','opraveno / nalezeno z aplikace');A.toast('Hotovo – zase k půjčení.');var f2=d.querySelector('form'),p0=f2?f2.popis.value:'';kresliPo();d.querySelector('[name=popis]').value=p0;(poHotovo||kresli)()}});
    d.addEventListener('cancel',function(){d.remove()});d.addEventListener('close',function(){poHotovo=null});d.showModal();var c0=d.querySelector('.ob-po-i input[type=checkbox]:not(:disabled)');if(c0)c0.focus()},
  vydatUpr:function(r){var p=R.lodePotreba(r.lode),vo=R.lodeVolno(r.lode.den||DNES(),r.lode.dni||1,r.id),pol=Object.keys(p).filter(function(x){return p[x]>0}).map(function(x){var v=vo[x];return [x,kusN(x,2).replace(/^./,function(c){return c.toUpperCase()}),p[x],v==null?999:Math.max(p[x],v),'podle rezervace '+p[x],v==null?'':'volných '+Math.max(0,v),p[x]]});
    A.pocty('Vydat lodě – '+r.jmeno,(R.lodeMimo(r,'vyd',DNES())?'⚠ Pozor: '+R.lodeMimo(r,'vyd',DNES())+'\n\n':'')+'Upravte počty podle toho, co si host skutečně odnáší.',pol,'Vydat').then(function(k){if(k)AKCE.vydat(r,k)})},
  zpetVyd:function(r){A.ptej('Zrušit výdej lodí?\n\nLodě se vrátí do stavu „rezervované“.',{ok:'Zrušit výdej',ne:'Nechat'}).then(function(a){if(!a)return;var l=Object.assign({},r.lode);delete l.vydano;delete l.vraceno;var z={lode:l};if(R.jenLode(r)&&r.stav==='odj')z.stav='pot';zmen(r,z,'Výdej lodí zrušen',1)})},
  vratit:function(r,k){var mi=R.lodeMimo(r,'vra',DNES());if(mi&&!k&&!AKCE._ok)return A.ptej('Vrácení po termínu\n\n'+r.jmeno+': '+mi+'\n\nZapsat vrácení dnes? Zapíše se to do historie.',{ok:'Vrátit po termínu',ne:'Zpět'}).then(function(a){if(a){AKCE._ok=1;try{AKCE.vratit(r)}finally{AKCE._ok=0}}});if(!k)return hlidejPlatbu(r,'Vrátit',function(x,t){AKCE.vratit0(r,null,x,(t||'')+(mi?' – '+mi:''))});AKCE.vratit0(r,k,null,mi?' – '+mi:'')},
  vratit0:function(r,k,x,t){var ven=R.lodeVen(r);k=k||ven;var vr=(r.lode.vraceno||[]).concat([{kdy:Date.now(),kdo:ja.jmeno,kusy:k}]),l=Object.assign({},r.lode,{vraceno:vr}),z={lode:l},zb={};
    Object.keys(ven).forEach(function(x){var n=ven[x]-(+k[x]||0);if(n>0)zb[x]=n});var vse=!Object.keys(zb).length;if(vse&&R.jenLode(r))z.stav='odj';if(x)Object.assign(z,x);
    zmen(r,z,'Vráceno: '+R.lodeKusyTxt(k)+(vse?' – vše vráceno':' – zbývá vrátit '+R.lodeKusyTxt(zb))+(t||''))},
  vratitCast:function(r){var ven=R.lodeVen(r),pol=Object.keys(ven).map(function(x){return [x,kusN(x,2).replace(/^./,function(c){return c.toUpperCase()}),ven[x],ven[x],'venku '+ven[x]]});
    A.pocty('Vrátit lodě – '+r.jmeno,(R.lodeMimo(r,'vra',DNES())?'⚠ Pozor: '+R.lodeMimo(r,'vra',DNES())+'\n\n':'')+'Zadejte, co host vrací teď. Zbytek zůstane u něj.',pol,'Uložit vrácení').then(function(k){if(k)AKCE.vratit(r,k)})},
  jizda:function(g,hot){g.L.forEach(function(r0){var r=najdi(r0.id);if(!r)return;var v=Object.assign({},r[g.kl]);if(hot)v.hotovo={kdy:Date.now(),kdo:ja.jmeno};else delete v.hotovo;var z={};z[g.kl]=v;
    zmen(r,z,(g.kl==='doprava'?(hot?'Odvezeni na start ':'Odvoz vrácen zpět – '):(hot?'Vyzvednuti v cíli ':'Vyzvednutí vráceno zpět – '))+R.mistoN(g.misto),1)});
    A.toast(hot?(g.kl==='doprava'?'Odjeto – ':'Vyzvednuto – ')+R.mistoN(g.misto)+'.':'Vráceno zpět.')}
};

/* ---------- kostra aplikace ---------- */
/* Docházka: kdo eviduje docházku, má Moje docházka (admin/dochazka.js); ostatní jen rozpis směn ke čtení – přímo v aplikaci, žádné nové okno */
function mojeDoch(){var me=KK.auth.meSync()||{};return !!(me.dochazka&&window.KKD)}
function moduly(){return KK.APP_SEKCE.filter(function(k){return KK.auth.muze(k)}).concat(mojeDoch()||(window.KKS&&KKS.on)?['dochazka']:[])}
function pichOdkaz(){return false}
var PICH_URL='../dochazka/';
/* rozpis směn celého týmu – jen čtení, stejné zobrazení jako na píchačce: Týden (lidé × dny) / Kalendář (měsíc), profese, řazení */
var RZ={v:'tyden',raz:'cas',prf:'',rt:0,km:0};try{RZ.v=KK.LS.get('o.rz.v')==='kal'?'kal':'tyden';RZ.raz=KK.LS.get('o.rz.raz')||'cas';RZ.prf=KK.LS.get('o.rz.prf')||''}catch(e){}
var p2=function(n){return ('0'+n).slice(-2)},dS=function(x){return x.getFullYear()+'-'+p2(x.getMonth()+1)+'-'+p2(x.getDate())};
var mnT=function(t){var a=String(t).split(':');return +a[0]*60+(+a[1]||0)},krT=function(t){return String(t).replace(/:00$/,'')};
var BARVY=['#2f6b4f','#3b6ea8','#8a4214','#6b4fa0','#a0465a','#2c7a7b','#7a6a1f','#4a5560'];
var barvaU=function(id){var h=0;String(id).split('').forEach(function(c){h=(h*31+c.charCodeAt(0))>>>0});return BARVY[h%BARVY.length]};
var avU=function(u){return u.foto?'<img class="ob-rzav" src="../'+esc(u.foto)+'" alt="">':'<span class="ob-rzav" style="background:'+barvaU(u.id)+'" aria-hidden="true">'+esc(String(u.jmeno||'').split(/\s+/).map(function(x){return x.charAt(0)}).join('').slice(0,2).toUpperCase())+'</span>'};
function rozpisTym(el){if(!el)return;if(!el.innerHTML)el.innerHTML='<p class="ob-sum">Načítám rozpis…</p>';
  var dnes=new Date(),od,dny;
  if(RZ.v==='kal'){var m=new Date(dnes.getFullYear(),dnes.getMonth()+RZ.km,1);od=new Date(m);od.setDate(1-(m.getDay()+6)%7);dny=42}
  else{od=new Date(dnes);od.setDate(od.getDate()+7*RZ.rt);dny=7}
  KKS.get('doch_rozpis_tym','&od='+dS(od)+'&dny='+dny).then(function(d){if(!document.body.contains(el))return;el.innerHTML=rozpisHtml(d);
    el.onclick=function(e){var b=e.target.closest('button');if(!b||!el.contains(b))return;var x=b.dataset;
      if(x.rv){RZ.v=x.rv;KK.LS.set('o.rz.v',RZ.v)}else if(x.rraz){RZ.raz=x.rraz;KK.LS.set('o.rz.raz',RZ.raz)}else if(x.rprf!=null){RZ.prf=x.rprf;KK.LS.set('o.rz.prf',RZ.prf)}
      else if(x.rt!=null){var n=+x.rt;RZ.rt=n?Math.max(-2,Math.min(9,RZ.rt+n)):0}else if(x.km!=null){var k=+x.km;RZ.km=k?Math.max(-2,Math.min(2,RZ.km+k)):0}else return;
      b.disabled=true;rozpisTym(el)}})
  .catch(function(e){el.innerHTML='<p class="ob-sum">Rozpis se nepodařilo načíst. '+esc(e.message||'')+'</p>'})}
function rozpisHtml(d){var L=d.lide||[],P=d.plan||[],PRF=d.profese||[],PM={},UI={},dn=d.dnes;PRF.forEach(function(x){PM[x.id]=x});L.forEach(function(u){UI[u.id]=u});
  if(RZ.prf&&RZ.prf!=='-'&&!PM[RZ.prf])RZ.prf='';
  var PF=P.filter(function(p){return UI[p.uid]&&(!RZ.prf||(RZ.prf==='-'?!p.profese:p.profese===RZ.prf))});
  var seg=function(lbl,a){return '<div class="ob-rzp" role="group" aria-label="'+lbl+'">'+a+'</div>'};
  var vSeg=seg('Zobrazení','<span>Zobrazit:</span><button type="button" data-rv="tyden" aria-pressed="'+(RZ.v==='tyden')+'">Týden</button><button type="button" data-rv="kal" aria-pressed="'+(RZ.v==='kal')+'">Kalendář</button>');
  var pou=PRF.filter(function(x){return P.some(function(p){return p.profese===x.id})});
  var prfSeg=pou.length?seg('Profese','<button type="button" data-rprf="" aria-pressed="'+!RZ.prf+'">Všechny</button>'+pou.map(function(x){return '<button type="button" data-rprf="'+esc(x.id)+'" style="--pc:'+esc(x.barva)+'" aria-pressed="'+(RZ.prf===x.id)+'">'+esc(x.nazev)+'</button>'}).join('')):'';
  if(RZ.v==='kal'){var MS=['leden','únor','březen','duben','květen','červen','červenec','srpen','září','říjen','listopad','prosinec'],t=new Date(),mm=new Date(t.getFullYear(),t.getMonth()+RZ.km,1),k0=new Date(d.od+'T12:00:00');
    var jmk=function(j){var a=String(j||'').split(/\s+/);return a.length>1?a[0]+' '+a[a.length-1].charAt(0)+'.':a[0]};
    var KD={};PF.forEach(function(p){(KD[p.den]=KD[p.den]||[]).push(p)});var cel='';
    for(var j=0;j<42;j++){var x=new Date(k0);x.setDate(k0.getDate()+j);var sd=dS(x),Q=(KD[sd]||[]).sort(function(a,c){return mnT(a.od)-mnT(c.od)||UI[a.uid].jmeno.localeCompare(UI[c.uid].jmeno,'cs')}),nl={};Q.forEach(function(p){nl[p.uid]=1});var nn=Object.keys(nl).length;
      cel+='<div class="ob-kd'+(x.getMonth()!==mm.getMonth()?' mimo':'')+(x.getDay()%6===0?' we':'')+(sd===dn?' dn':'')+'"><div class="ob-kdh"><b>'+x.getDate()+'.</b>'+(sd===dn?'<em>Dnes</em>':'')+'<span>'+(nn?nn+' '+pl(nn,'člověk','lidé','lidí'):'')+'</span></div>'+
        Q.map(function(p){var px=PM[p.profese];return '<div class="ob-kp"'+(px?' style="--pc:'+esc(px.barva)+'"':'')+'><i>'+krT(p.od)+'–'+krT(p.do)+'</i><b>'+esc(jmk(UI[p.uid].jmeno))+'</b></div>'}).join('')+'</div>'}
    return '<section class="ob-roz"><div class="ob-rzh"><div class="ob-rzn"><button type="button" data-km="-1" aria-label="Předchozí měsíc"'+(RZ.km<=-2?' disabled':'')+'>‹</button><b>'+MS[mm.getMonth()]+' '+mm.getFullYear()+'</b><button type="button" data-km="1" aria-label="Další měsíc"'+(RZ.km>=2?' disabled':'')+'>›</button>'+(RZ.km?'<button type="button" class="t" data-km="0">Tento měsíc</button>':'')+'</div></div>'+
      '<div class="ob-rzpw">'+vSeg+prfSeg+'</div><div class="ob-kw"><div class="ob-kh">'+['po','út','st','čt','pá','so','ne'].map(function(x){return '<span>'+x+'</span>'}).join('')+'</div><div class="ob-kg">'+cel+'</div></div></section>'}
  var d0=new Date(d.od+'T12:00:00'),dk=['ne','po','út','st','čt','pá','so'],DN=[];
  for(var i=0;i<7;i++){var x2=new Date(d0);x2.setDate(d0.getDate()+i);DN.push({s:dS(x2),x:x2})}
  var zx=new Date(dn+'T12:00:00');zx.setDate(zx.getDate()+1);var zit=dS(zx);
  var prvni=function(u,Q){var q=Q.filter(function(p){return p.uid===u.id}).sort(function(a,b){return a.den.localeCompare(b.den)||mnT(a.od)-mnT(b.od)})[0];return q?q.den+p2(Math.floor(mnT(q.od)/60))+p2(mnT(q.od)%60):'9'};
  var razen=function(A,Q){return A.slice().sort(function(a,c){return RZ.raz==='jmeno'?a.jmeno.localeCompare(c.jmeno,'cs'):prvni(a,Q).localeCompare(prvni(c,Q))||a.jmeno.localeCompare(c.jmeno,'cs')})};
  var radek=function(u,Q,bezPrf){return '<tr><th scope="row"><span class="ob-rj">'+avU(u)+'<span>'+esc(u.jmeno)+'</span></span></th>'+DN.map(function(dd){var S=Q.filter(function(p){return p.uid===u.id&&p.den===dd.s}).sort(function(a,b){return mnT(a.od)-mnT(b.od)});
      return '<td class="'+(dd.s===dn?'dn':'')+(dd.x.getDay()%6===0?' we':'')+'">'+S.map(function(p){var px=PM[p.profese];return '<span class="ob-ch'+(px?' p':'')+'"'+(px?' style="--pc:'+esc(px.barva)+'"':'')+'><b>'+krT(p.od)+'–'+krT(p.do)+'</b>'+(px&&!bezPrf?'<small>'+esc(px.nazev)+'</small>':'')+'</span>'}).join('')+'</td>'}).join('')+'</tr>'};
  var telo='',lid=0,LP=L.filter(function(u){return PF.some(function(p){return p.uid===u.id})});
  if(RZ.raz==='profese'){lid=LP.length;var K=PRF.map(function(x){return x.id});if(PF.some(function(p){return !p.profese}))K.push('');
    K.forEach(function(k){var Q=PF.filter(function(p){return (p.profese||'')===k});if(!Q.length)return;var px=PM[k];
      telo+='<tr class="ob-rg"><th scope="rowgroup"><span class="ob-rgn"'+(px?' style="--pc:'+esc(px.barva)+'"':'')+'>'+(px?esc(px.nazev):'Bez profese')+'</span></th><td colspan="7"></td></tr>'+razen(L.filter(function(u){return Q.some(function(p){return p.uid===u.id})}),Q).map(function(u){return radek(u,Q,true)}).join('')})}
  else{var U=razen(LP,PF);lid=U.length;telo=U.map(function(u){return radek(u,PF,false)}).join('')}
  var raz=seg('Řazení','<span>Řadit:</span>'+[['cas','Podle času'],['profese','Podle profese'],['jmeno','Podle jména']].map(function(r){return '<button type="button" data-rraz="'+r[0]+'" aria-pressed="'+(RZ.raz===r[0])+'">'+r[1]+'</button>'}).join(''));
  return '<section class="ob-roz"><div class="ob-rzh"><div class="ob-rzn"><button type="button" data-rt="-1" aria-label="Předchozí týden"'+(RZ.rt<=-2?' disabled':'')+'>‹</button><b>'+(RZ.rt===0?'Dalších 7 dní':DN[0].x.getDate()+'. '+(DN[0].x.getMonth()+1)+'. – '+DN[6].x.getDate()+'. '+(DN[6].x.getMonth()+1)+'.')+'</b><button type="button" data-rt="1" aria-label="Další týden"'+(RZ.rt>=9?' disabled':'')+'>›</button>'+(RZ.rt?'<button type="button" class="t" data-rt="0">Dnes</button>':'')+'</div></div>'+
    '<div class="ob-rzpw">'+vSeg+raz+prfSeg+'</div>'+
    '<div class="ob-rw"><table><thead><tr><th scope="col" class="ob-rk">'+lid+' '+pl(lid,'člověk','lidé','lidí')+'</th>'+DN.map(function(dd){return '<th scope="col" class="'+(dd.s===dn?'dn':'')+(dd.x.getDay()%6===0?' we':'')+'"><b>'+(dd.s===dn?'Dnes':dd.s===zit?'Zítra':dk[dd.x.getDay()])+'</b><small>'+dd.x.getDate()+'. '+(dd.x.getMonth()+1)+'.</small></th>'}).join('')+'</tr></thead><tbody>'+
    (telo||'<tr><td colspan="8" class="ob-r0">'+(P.length?'Pro vybranou profesi tento týden nic.':'Na tento týden zatím není nic naplánováno.')+'</td></tr>')+'</tbody><tfoot><tr><th scope="row">Lidí na směně</th>'+DN.map(function(dd){var n={};PF.forEach(function(p){if(p.den===dd.s)n[p.uid]=1});return '<td class="'+(dd.s===dn?'dn':'')+'">'+Object.keys(n).length+'</td>'}).join('')+'</tr></tfoot></table></div>'+
    '<p class="ob-sum" style="margin:10px 0 0">Jen pro čtení. Rozpis se může změnit.'+(mojeDoch()?'':' Docházku píchejte na recepci.')+'</p></section>'}
function sekce(){var h=location.hash.replace(/^#o\/?/,'').split('/')[0],M=moduly();if(h==='hledat')return 'hledat';if(h==='ridic'&&M.indexOf('doprava')>=0)return 'ridic';if(M.length===1)return M[0];return M.indexOf(h)>=0?h:''}
function navOdkazy(cls){var M=moduly(),s=sekce(),a=[];if(M.length>1)a.push(['','Přehled','prehled']);M.forEach(function(k){a.push([k,MOD[k].n,k])});if(pichOdkaz())a.push(['pich','Docházka','dochazka']);a.push(['hledat','Hledat','hledat']);
  return a.map(function(x){return '<a class="'+cls+(MOD[x[0]]?' m-'+MOD[x[0]].c:'')+(x[0]==='pich'?' m-x':'')+(x[0]==='hledat'?' ob-nvh':'')+'" href="'+(x[0]==='pich'?PICH_URL:'#o'+(x[0]?'/'+x[0]:''))+'"'+(x[0]===s?' aria-current="page"':'')+'>'+sv(IK[x[2]],24)+'<span>'+x[1]+'</span></a>'}).join('')}
function spravce(c){var n=(R.nast()||{}).spravce||{},t=(n.tel||'').trim();if(!t)return '';var h='tel:'+t.replace(/[^\d+]/g,'');return c==='d'?'<a class="btn" href="'+esc(h)+'">Zavolat správci'+(n.jmeno?' ('+esc(n.jmeno)+')':'')+' · '+esc(t)+'</a>':'<a class="ob-sp" href="'+esc(h)+'">'+sv(IK.tel||'<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',18)+'<span><small>Správce'+(n.jmeno?' · '+esc(n.jmeno):'')+'</small><b>'+esc(t)+'</b></span></a>'}
function voda(){if(!window.KKV||!KKV.zap('app'))return '';var D=KKV.data(),x=D.st[0],S=KKV.stav(x.q);return '<details class="ob-vo kv-'+S.k+'"><summary><span class="kv-dot" style="background:'+S.c+'"></span><span><b>Vltava '+String(x.q).replace('.',',')+' m³/s</b><small>'+S.t+'</small></span>'+sv('<path d="M6 9l6 6 6-6"/>',16)+'</summary>'+KKV.karta()+'</details>'}
function kostra(){var nah=ja.role==='admin',M=moduly();
  if(window.KKD&&KKD.casovac&&(KK.auth.meSync()||{}).dochazka)KKD.casovac();
  document.documentElement.classList.add('ob-on');
  A.app.innerHTML=(nah?'<div class="ob-nah" role="status"><span><b>Náhled</b> – takhle vidí administraci obsluha s aplikací.</span><button type="button" id="obx">Zpět do administrace</button></div>':'')+
   '<div class="ob'+(M.length<2?' jedna':'')+'"><nav class="ob-side" aria-label="Aplikace obsluhy"><div class="ob-logo">'+sv(IK.pujcovna,22)+'<span>Kemp Krumlov<small>obsluha</small></span></div><div class="ob-sn" id="obsn"></div>'+
   voda()+spravce()+'<div class="ob-who"><span><b>'+esc(ja.jmeno)+'</b><small>'+(nah?'Správce · náhled':'Obsluha')+'</small></span><button type="button" class="ob-ic" data-ucet aria-label="Účet a odhlášení">'+sv(IK.ven,20)+'</button></div></nav>'+
   '<div class="ob-main"><main id="main" class="ob-c" tabindex="-1"></main></div>'+
   '<nav class="ob-tab" id="obtab" aria-label="Hlavní menu"></nav></div>';
  box=$('#main');
  var x=$('#obx');if(x)x.addEventListener('click',function(){KK.LS.del('o.nahled');onhashchange=null;history.replaceState(null,'','#uzivatele');document.documentElement.classList.remove('ob-on');A.shell(KK.auth.meSync())});
  A.app.addEventListener('click',klik);
}
function ucetMenu(){var d=document.createElement('dialog');d.className='dlg ob-dlg';d.setAttribute('aria-labelledby','obuh');
  d.innerHTML='<form method="dialog" novalidate><h2 id="obuh">'+esc(ja.jmeno)+'</h2><p class="mut">Přihlášen jako '+esc(ja.login||'')+'</p>'+
   (spravce('d')?'<p>'+spravce('d')+'</p>':'')+'<details><summary>Změnit heslo</summary><div class="ob-hes"><label class="f">Současné heslo<input class="inp" type="password" name="s" autocomplete="current-password"></label><label class="f">Nové heslo<small>Aspoň 8 znaků</small><input class="inp" type="password" name="n" autocomplete="new-password"></label><p class="err-msg" role="alert" hidden></p><button type="button" class="btn pri" data-h>Uložit heslo</button></div></details>'+
   (window.KKM&&KK.mfa&&KK.mfa.zap()?'<p class="ob-mfa"><button type="button" class="btn gh" data-mfa style="width:100%">Dvoufázové ověření: '+(ja.mfa?'zapnuto':ja.mfaZap?'čeká na nastavení':'vypnuto')+'</button></p>':'')+
   (window.KKA&&!KKA.spusteno()?'<details class="ob-app"><summary>Aplikace do telefonu</summary><div data-app></div></details>':'')+
   '<div class="ob-dlg-b"><button type="button" class="btn gh" data-z>Zavřít</button><button type="button" class="btn dan2" data-o>Odhlásit se</button></div></form>';
  document.body.appendChild(d);var zav=function(){try{d.close()}catch(e){}d.remove()};
  d.addEventListener('cancel',function(e){e.preventDefault();zav()});d.addEventListener('click',function(e){if(e.target===d)zav()});
  $('[data-z]',d).onclick=zav;
  if($('[data-app]',d))KKA.karta($('[data-app]',d),{tl:'btn pri',app:'system',text:'Nainstalujte si aplikaci <b>Kemp Krumlov</b> na plochu telefonu – otevře se z ikony přes celou obrazovku, bez adresního řádku.',po:function(){KK.zaznam('Nastavení','aplikace pro obsluhu nainstalována v zařízení')}});
  if($('[data-mfa]',d))$('[data-mfa]',d).onclick=function(){zav();KKM.okno({toast:A.toast,po:function(){ja=KK.auth.meSync()||ja}})};
  $('[data-o]',d).onclick=function(){zav();KK.LS.del('o.nahled');KK.auth.logout().then(function(){onhashchange=null;document.documentElement.classList.remove('ob-on');A.login()})};
  $('[data-h]',d).onclick=function(){var f=$('form',d),er=$('.err-msg',d);er.hidden=true;KK.auth.zmenHeslo(f.s.value,f.n.value).then(function(){zav();A.toast('Heslo je změněné.')}).catch(function(x){er.textContent=x.message;er.hidden=false})};
  d.showModal();$('[data-z]',d).focus()}

/* ---------- vykreslení ---------- */
var denNav=function(){var dz=den===DNES(),d=D(den);return '<div class="ob-den" role="group" aria-label="Den"><button type="button" class="ob-ic" data-den="-1" aria-label="Předchozí den">'+sv(IK.zpet,20)+'</button>'+
   '<button type="button" class="ob-den-t'+(dz?' dnes':'')+'" data-den="0"'+(dz?' aria-current="date"':' title="Zpět na dnešek"')+'><b>'+(dz?'Dnes':DNY[d.getDay()].replace(/^./,function(c){return c.toUpperCase()}))+'</b><span>'+(dz?DNY[d.getDay()]+' ':'')+kr(den)+' '+den.slice(0,4)+'</span></button>'+
   '<button type="button" class="ob-ic" data-den="1" aria-label="Další den">'+sv(IK.vpred,20)+'</button>'+(dz?'':'<button type="button" class="ob-dnes" data-den="0">Dnes</button>')+'</div>'};
var hl=function(nad,sek,bezDne,filtr,akce){var M=moduly(),dz=den===DNES(),d=D(den);
  return '<header class="ob-top'+(akce?' s-akce':'')+'">'+(sek&&M.length>1?'<a class="ob-ic ob-zpet" href="#o" aria-label="Zpět na přehled">'+sv(IK.zpet,22)+'</a>':'')+
   '<div class="ob-tt">'+(sek?'':'<span class="ob-kick">Kemp Krumlov · obsluha</span>')+'<h1>'+nad+'</h1></div>'+
   (akce?'<div class="ob-ha">'+akce+'</div>':'')+(sek?KKTisk.btn({kde:'ob',ikona:1,cls:'ob-ic ob-pr'}):'')+
   ((KK.auth.meSync()||{}).dochazka&&window.KKD?'<a class="ob-cas" href="#o/dochazka" data-obcas hidden aria-label="V práci – otevřít docházku"><i></i><b></b></a>':'')+
   '<button type="button" class="ob-ic ob-av" data-ucet aria-label="Účet a odhlášení – '+esc(ja.jmeno)+'">'+esc(ja.jmeno.split(/\s+/).map(function(x){return x.charAt(0)}).join('').slice(0,2).toUpperCase())+'</button></header>'+
   (bezDne?'':denNav())};
var fq={};
/* hledací pole sekce: hledá jen v tom, co je zobrazené (seznam se zúží, v plánku a kalendáři se shody zvýrazní) */
var qBox=function(ph){var v=fq[sekce()]||'';return '<div class="ob-qw'+(v?' ma':'')+'" role="search"><span class="ob-q-i">'+sv(IK.hledat,20)+'</span><label class="sr" for="obqi">Hledat v zobrazeném</label>'+
  '<input id="obqi" class="ob-qi" type="search" placeholder="'+(ph||'Hledat hosta, chatku, telefon…')+'" autocomplete="off" enterkeyhint="search" value="'+esc(v)+'">'+
  '<span class="ob-qn" aria-live="polite"></span><button type="button" class="ob-qx" data-qx aria-label="Vymazat hledání">'+sv('<path d="M6 6l12 12M18 6L6 18"/>',18)+'</button><kbd class="ob-kbd" aria-hidden="true">/</kbd></div>'};
var bar=function(segH,ph){return '<div class="ob-bar">'+(segH||'')+qBox(ph)+'</div><p class="ob-fq0" hidden>Nic tady neodpovídá. Hledat napříč všemi rezervacemi můžete v menu <a href="#o/hledat">Hledat</a>.</p>'};
var seg=function(id,pol,akt){return '<div class="ob-seg" role="tablist" aria-label="Zobrazit">'+pol.map(function(x){return '<button type="button" role="tab" data-seg="'+id+'" data-v="'+x[0]+'" aria-selected="'+(x[0]===akt)+'"'+(x[4]?' class="'+x[4]+'"':'')+'>'+(x[3]?sv(IK[x[3]],18):'')+'<b>'+x[1]+'</b>'+(x[2]!=null?'<span>'+x[2]+'</span>':'')+'</button>'}).join('')+'</div>'};
var skup=function(nad,pocet,html){return html?'<section class="ob-sk"><h2 class="ob-sk-h">'+nad+' <span>'+pocet+'</span></h2><div class="ob-list">'+html+'</div></section>':''};
var hotove=function(n,html){return n?'<details class="ob-hotd"><summary>'+sv(IK.ok,18)+'Hotovo <span>'+n+'</span></summary><div class="ob-list">'+html+'</div></details>':''};
var prazdne=function(t){return '<p class="ob-0">'+sv(IK.ok,28)+'<span>'+t+'</span></p>'};
var tlac=function(cls,attr,txt,hot){return '<button type="button" class="ob-b '+cls+(hot?' hot':'')+'" '+attr+'>'+(hot?sv(IK.ok,20):'')+txt+'</button>'};

function prehled(){var X=data(den),M=moduly(),dz=den===DNES(),h=hl(dz?'Přehled':'Přehled dne',0)+'<div class="ob-bar">'+qBox('Hledat rezervaci – jméno, telefon, chatka…')+'</div>';
  var T={ubytovani:[zbyva(X.pri,'pri')+zbyva(X.odj,'odj'),X.pri.length+' '+pl(X.pri.length,'příjezd','příjezdy','příjezdů')+' · '+X.odj.length+' '+pl(X.odj.length,'odjezd','odjezdy','odjezdů')],
    pujcovna:[zbyva(X.vyd,'vyd')+zbyva(X.vra,'vra'),X.vyd.length+' '+pl(X.vyd.length,'výdej','výdeje','výdejů')+' · '+X.vra.length+' '+pl(X.vra.length,'vrácení','vrácení','vrácení')],
    doprava:[X.jiz.filter(function(g){return !g.hot}).length+X.vyz.filter(function(g){return !g.hot}).length,X.jiz.length+' '+pl(X.jiz.length,'odvoz','odvozy','odvozů')+' · '+X.vyz.length+' '+pl(X.vyz.length,'vyzvednutí','vyzvednutí','vyzvednutí')],dochazka:[0,mojeDoch()?'Moje hodiny a směny':'Rozpis směn – kdo kdy slouží']};
  if(mojeDoch()&&(KKD.nove|0)){var nv=KKD.nove|0;T.dochazka=[nv,nv+' '+(nv===1?'vyřízená žádost':nv<5?'vyřízené žádosti':'vyřízených žádostí')]}
  h+='<div class="ob-tiles n'+(M.length+(pichOdkaz()?1:0))+'">'+M.map(function(k){var t=T[k];return '<a class="ob-tile m-'+MOD[k].c+'" href="#o/'+k+'"><span class="ob-tile-i">'+sv(IK[k],34)+'</span><span class="ob-tile-t"><b>'+MOD[k].n+'</b><span>'+t[1]+'</span></span>'+
    (k==='dochazka'&&!t[0]?'':'<span class="ob-tile-n'+(t[0]?'':' nic')+'" aria-label="'+(t[0]?'Zbývá '+t[0]:'Hotovo')+'">'+(t[0]||sv(IK.ok,20))+'</span>')+'</a>'}).join('')+
    (pichOdkaz()?'<a class="ob-tile m-x" href="'+PICH_URL+'"><span class="ob-tile-i">'+sv(IK.dochazka,34)+'</span><span class="ob-tile-t"><b>Docházka</b><span>Píchačka – příchod, odchod a úpravy</span></span></a>':'')+'</div>';
  /* co je potřeba udělat – podle času */
  var U=[],on=function(k){return M.indexOf(k)>=0};
  if(on('doprava')){X.jiz.forEach(function(g){if(!g.hot)U.push({c:g.cas,m:'d',s:'doprava',t:'Odvoz – '+R.mistoN(g.misto),p:g.osob+' '+pl(g.osob,'osoba','osoby','osob')+(lodiN(g.kusy)?' · '+lodiN(g.kusy)+' '+pl(lodiN(g.kusy),'loď','lodě','lodí'):'')})});
    X.vyz.forEach(function(g){if(!g.hot)U.push({c:g.cas,m:'d',s:'doprava',t:'Vyzvednutí – '+R.mistoN(g.misto),p:g.osob+' '+pl(g.osob,'osoba','osoby','osob')})})}
  if(on('pujcovna')){X.vyd.forEach(function(r){if(!HOT.vyd(r))U.push({c:r.doprava&&r.doprava.cas||'',m:'l',s:'pujcovna',t:'Výdej lodí – '+r.jmeno,p:R.lodeKusyTxt(r.lode.kusy)})});
    X.vra.forEach(function(r){if(!HOT.vra(r))U.push({c:'',m:'l',s:'pujcovna',t:'Vrácení lodí – '+r.jmeno,p:R.lodeKusyTxt(r.lode.vydano?R.lodeVen(r):r.lode.kusy)})})}
  if(on('ubytovani')){X.odj.forEach(function(r){if(!HOT.odj(r))U.push({c:'',m:'u',s:'ubytovani',t:'Odjezd – '+r.jmeno,p:mistaTxt(r)})});
    X.pri.forEach(function(r){if(!HOT.pri(r))U.push({c:'',m:'u',s:'ubytovani',t:'Příjezd – '+r.jmeno,p:mistaTxt(r)+' · '+osob(r)+' '+pl(osob(r),'osoba','osoby','osob')})})}
  U.sort(function(a,b){return (a.c?0:1)-(b.c?0:1)||cas(a.c,b.c)});
  h+='<section class="ob-next"><h2>'+(dz?'Teď na řadě':'Na tento den')+(U.length>6?' <span>'+U.length+'</span>':'')+'</h2>'+(U.length?'<div class="ob-nl">'+U.slice(0,6).map(function(u){return '<a class="ob-nx m-'+u.m+'" href="#o/'+u.s+'"><span class="ob-nx-c">'+(u.c||sv(IK[u.s],22))+'</span><span class="ob-nx-t"><b>'+esc(u.t)+'</b><small>'+esc(u.p)+'</small></span>'+sv(IK.vpred,18)+'</a>'}).join('')+'</div>':prazdne(dz?'Na dnešek je všechno hotové.':'Na tento den nic není.'))+'</section>';
  return h}

/* kód místa do čtverečku: Ch4, P12, T1, K (karavan), S (vlastní stan) */
var mistoKod=function(r){var m=r.mista||[],d=r.dalsi||{};if(m.length){var p=m[0].split('-');return {k:({chatka:'Ch',podsad:'P',teepee:'T'}[p[0]]||'')+(p[1]||''),t:{chatka:'chatka',podsad:'podsad. stan',teepee:'teepee'}[p[0]]||p[0],vic:m.length-1}}
  return d.karavan?{k:'K',t:'karavan',vic:(+d.stan||0)}:{k:(+d.stan>1?d.stan+'×':'S'),t:'vl. stan',vic:0}};
var prijCas=function(r){if(r.prijezd)return r.prijezd;var m=String(r.zprava||'').match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);return m?m[1]+':'+m[2]:''};
var IKU={hod:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',zpet:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'};
var DPI={auto:'<path d="M3 16V9l2-4h14l2 4v7"/><path d="M3 12h18"/><circle cx="7" cy="16.5" r="1.6"/><circle cx="17" cy="16.5" r="1.6"/>',moto:'<circle cx="5.5" cy="16" r="3"/><circle cx="18.5" cy="16" r="3"/><path d="M8.5 16h5l3-6h-4M14 7h3"/>',elek:'<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>',pes:'<circle cx="7" cy="9" r="1.8"/><circle cx="12" cy="6.5" r="1.8"/><circle cx="17" cy="9" r="1.8"/><path d="M8 17c0-2.5 1.8-5 4-5s4 2.5 4 5-2 2.5-4 2.5-4 0-4-2.5z"/>'};
function kartaU(r,typ){var mk=mistoKod(r),hot=typ==='pri'?HOT.pri(r):HOT.odj(r),o=osob(r),n=noci(r),smi=ja.platby,dp=doplatek(r),cz=cekaZal(r),pc=prijCas(r);
  var info=(typ==='pri'?'<b class="ob-cas">'+sv(IKU.hod,15)+(pc||'kdykoliv')+'</b> · ':'')+(typ==='odj'?n+' '+pl(n,'noc','noci','nocí')+' (od '+kr(r.od)+')':n+' '+pl(n,'noc','noci','nocí')+' (do '+kr(r.do)+')')+' · '+o+' '+pl(o,'osoba','osoby','osob')+((r.mista||[]).length>1?' · '+esc(mistaTxt(r)):'');
  var ch=(cz?'<span class="ob-ch zl">Záloha nezaplacena'+(r.platba.splatnost?' (do '+kr(r.platba.splatnost)+')':'')+'</span>':'')+(sLod(r)?'<span class="ob-ch2">'+sv(IK.pujcovna,14)+'lodě</span>':'')+(r.doprava&&r.doprava.misto&&r.doprava.misto!=='kemp'?'<span class="ob-ch2">'+sv(IK.doprava,14)+'doprava</span>':'')+(typ==='odj'&&r.stav!=='uby'&&r.stav!=='odj'?'<span class="ob-ch zl">Nebyl ubytován</span>':'')+R.doplnky(r).map(function(x){return '<span class="ob-ch2 dl">'+sv(DPI[x.k]||'<path d="M12 5v14M5 12h14"/>',14)+(x.q>1?x.q+'× ':'')+esc(x.n.toLowerCase())+'</span>'}).join('');
  var b2='';
  var pz=efP(r).platba||{},zinf=+pz.zaloha&&pz.stav!=='ceka'?'<small class="ob-kz">'+sv(IK.ok,11)+'záloha '+kc(+pz.zaloha)+'</small>':'';
  var cena='';
  var b='<button type="button" class="ob-go '+(typ==='pri'?'k-pri':'k-odj')+'" data-a="'+(typ==='pri'?'ubytovat':'odhlasit')+'" data-id="'+r.id+'">'+(typ==='pri'?sv(IK.dovnitr,20)+'Ubytovat':sv(IK.klic,20)+'Odhlásit')+'</button>';
  var tl=r.telefon?'<a href="tel:'+esc(String(r.telefon).replace(/\s/g,''))+'" class="ob-tlb" aria-label="Zavolat – '+esc(r.jmeno)+'">'+sv(IK.tel,20)+'</a>':'';
  return '<div class="ob-r ob-u2" data-det="'+r.id+'" data-q="'+qT(r)+'"><span class="ob-mk"><b>'+esc(mk.k)+'</b><small>'+esc(mk.t)+'</small>'+(mk.vic?'<i>+'+mk.vic+'</i>':'')+'</span>'+
   '<div class="ob-u-t"><span class="ob-r-n"><button type="button" class="ob-jm" data-det="'+r.id+'" title="Detail rezervace"><b>'+esc(r.jmeno)+'</b></button>'+jazyk(r)+telN(r)+'</span><small>'+info+'</small>'+
   (ch||b2?'<span class="ob-r-ch">'+ch+b2+'</span>':'')+(r.zprava?'<span class="ob-r-pz">'+sv(IK.zprava,14)+esc(r.zprava)+'</span>':'')+'</div>'+platbaBox(r,smi)+
   '<div class="ob-u-a">'+tl+b+'</div></div>'}
/* hotové jako kompaktní řádek */
function radekU(r,typ){var mk=mistoKod(r);return '<li data-det="'+r.id+'" data-q="'+qT(r)+'"><span class="ob-hl-ok">'+sv(IK.ok,15)+'</span><b>'+esc(mk.k)+'</b><span class="ob-hu-j">· '+esc(r.jmeno)+'</span><button type="button" class="ob-hl-z" data-a="'+(typ==='pri'?'zpetUby':'zpetOdj')+'" data-id="'+r.id+'">'+sv(IKU.zpet,15)+'Vrátit</button></li>'}
function ubytovani(){var t=KK.LS.get('o.tab.u','dnes');if(['dnes','plan','kal'].indexOf(t)<0)t='dnes';var X=data(den);
  var odj=X.odj.filter(function(r){return !HOT.odj(r)}),pri=X.pri.filter(function(r){return !HOT.pri(r)}),hot=X.odj.filter(HOT.odj).map(function(r){return [r,'odj']}).concat(X.pri.filter(function(r){return HOT.pri(r)&&!HOT.odj(r)}).map(function(r){return [r,'pri']}));
  var h=hl('Ubytování',1,1,0,'<button type="button" class="ob-go ob-hb" data-nova="ubytovani" aria-label="Nová rezervace">'+sv('<path d="M12 5v14M5 12h14"/>',20)+'<span>Nová rezervace</span></button><button type="button" class="ob-go ob-hb k-pri" data-nova="ubytovani" data-btn="ubyt" aria-label="Ubytovat hosta">'+sv(IK.ubytovani,20)+'<span>Ubytovat hosta</span></button>')+bar(seg('u',[['dnes','Seznam',odj.length+pri.length,'seznam'],['plan','Plánek',null,'prehled'],['kal','Kalendář',null,'kal']],t),t==='dnes'?'':'Hledat a zvýraznit – jméno, chatka…');
  if(t!=='dnes')return h+'<hr class="ob-sep"><div class="ob-rz" id="obrz"></div>';
  var srt=function(a,b){return mistaTxt(a).localeCompare(mistaTxt(b),'cs',{numeric:true})};
  var pan=function(nad,L,typ,H,hn){return L.length||H.length?'<section class="ob-pan k-'+typ+'"><h2 class="ob-pan-h">'+sv(IK[typ==='pri'?'dovnitr':'sipven'],18)+nad+'<span>'+L.length+'</span></h2>'+L.sort(srt).map(function(r){return kartaU(r,typ)}).join('')+(L.length?'':'<p class="ob-pan-nic">Hotovo.</p>')+
    (H.length?'<details class="ob-hu" open><summary>'+sv(IK.ok,16)+hn+' ('+H.length+')</summary><ul>'+H.map(function(x){return radekU(x[0],x[1])}).join('')+'</ul></details>':'')+'</section>':''};
  var vk=0;X.ted.filter(function(r){return r.stav==='uby'}).forEach(function(r){vk+=osob(r)});var kv=0;pri.concat(odj.filter(function(r){return r.stav==='uby'})).forEach(function(r){if(!cekaZal(r))kv+=doplatek(r)});
  h+=denNav()+'<hr class="ob-sep"><div class="ob-sumt"><div><b>'+vk+'</b> v kempu</div><div class="t-pri"><b>'+pri.length+'</b> ještě přijede</div><div class="t-odj"><b>'+odj.length+'</b> ještě odjede</div><div class="t-kc"><b>'+kc(kv)+'</b> k vybrání</div></div>';
  if(!odj.length&&!pri.length&&!hot.length)h+=prazdne('Nikdo nepřijíždí ani neodjíždí.');
  var sb=function(nad,L){return L.length?'<details class="ob-hotd"><summary>'+sv(IK.ok,18)+nad+' <span>'+L.length+'</span></summary><section class="ob-pan">'+L.map(function(x){return kartaU(x[0],x[1])}).join('')+'</section></details>':''};
  var hO=hot.filter(function(x){return x[1]==='odj'}),hU=hot.filter(function(x){return x[1]==='pri'});
  h+='<div class="ob-2s"><div class="ob-2s-s">'+pan('Přijíždí',pri,'pri',hU,'Ubytováno')+'</div><div class="ob-2s-s">'+pan('Odjíždí',odj,'odj',hO,'Odhlášeno')+'</div></div>';
  return h}
/* lodě: rozdělení kusů na lodě (velké) a vybavení (malé) */
var kusyRoz=function(k){var L=[],V=[];Object.keys(k||{}).filter(function(x){return +k[x]>0}).forEach(function(x){(x in R.VYB?V:L).push([x,+k[x]])});L.sort(function(a,b){return b[1]-a[1]});
  return {lode:L.map(function(x){return x[1]+'× '+esc(kusN(x[0],x[1]))}),vyb:V.map(function(x){return x[1]+' '+esc(kusN(x[0],x[1]))})}};
var IKL={tuzka:'<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',bus:'<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M3 11h18M7 17v2M17 17v2"/>',pin:'<path d="M12 21s7-6.5 7-12a7 7 0 0 0-14 0c0 5.5 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',zpet:'<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'};
function lodKusy(r,typ){var l=r.lode,hot=HOT[typ](r),k=typ==='vra'&&l.vydano?R.lodeVen(r):l.vydano?l.vydano.kusy:R.lodePotreba(l);if(typ==='vra'&&hot)k=l.vydano.kusy;return k}
function lodKdy(r,typ){return typ==='vyd'?(r.doprava&&r.doprava.cas?r.doprava.cas:''):(r.vyzved&&r.vyzved.cas?r.vyzved.cas:'')}
/* platba přehledně: celkem · záloha (a jestli je zaplacená) · zbývá doplatit + tlačítka pro potvrzení */
function platbaBox(r,smi){var c=+r.cena||0;if(!c)return '';var p=r.platba||{},z=Math.min(+p.zaloha||0,c),st=p.stav||'',dp=doplatek(r),_=0;if(!dp)return '<div class="ob-plok">'+sv(IK.ok,16)+'<b>Zaplaceno</b><span>'+kc(c)+'</span></div>';var ceka=st==='ceka',vse=st==='vse'||!dp,zok=vse||st==='zal';
  /* pruh po částech: záloha | doplatek; díl se vybarví až když je opravdu zaplacený */
  var dil=function(w,ok,txt,cl){return '<div style="--w:'+w+'"><i class="s'+(ok?' p':'')+'"></i><small class="'+cl+'">'+txt+'</small></div>'};
  var seg=z&&z<c?dil(z,zok,'záloha <b>'+kc(z)+'</b>'+(zok?' ✓':' ✗'),zok?'grn':ceka?'red':'mut')+dil(c-z,vse,'doplatek <b>'+kc(c-z)+'</b>'+(vse?' ✓':''),vse?'grn':'mut'):dil(1,vse,vse?'zaplaceno <b>'+kc(c)+'</b> ✓':'celá částka <b>'+kc(c)+'</b>',vse?'grn':'mut');
  var bt=!smi||!dp?'':ceka?'<div class="ob-plb"><button type="button" class="ob-pl-b zal" data-a="zaloha" data-id="'+r.id+'">'+sv(IK.ok,15)+'Záloha '+kc(z)+'</button><button type="button" class="ob-pl-b g" data-a="doplaceno" data-id="'+r.id+'">Vše '+kc(dp)+'</button></div>':'<div class="ob-plb"><button type="button" class="ob-pl-b" data-a="doplaceno" data-id="'+r.id+'">'+sv(IK.ok,15)+'Zaplaceno '+kc(dp)+'</button></div>';
  return '<div class="ob-plx b c '+(!dp?'ok':ceka?'ceka':'dluh')+'"><div class="ob-plh">'+(dp?'<span class="red">zbývá <b>'+kc(dp)+'</b></span>':'<span class="grn"><b>'+sv(IK.ok,16)+'zaplaceno</b></span>')+'<span class="cel">z <b>'+kc(c)+'</b></span></div><div class="ob-pls">'+seg+'</div>'+bt+(!smi&&dp?'<p class="ob-plsp">Platbu potvrzuje správce</p>':'')+'</div>'}

function kartaL(r,typ){var l=r.lode,ceka=cekaZal(r),smi=ja.platby,dni=Math.max(1,+l.dni||1),pozde=typ==='vra'&&posD(r)<den,pozdeV=typ==='vyd'&&!l.vydano&&l.den<den;
  var k=kusyRoz(lodKusy(r,typ)),kdy=lodKdy(r,typ);
  var b='',b2='';
  if(typ==='vyd'){{b=tlac('k-ven','data-a="vydat" data-id="'+r.id+'"',sv(IK.sipven,20)+'Vydat');b2='<button type="button" class="ob-ikb" data-a="vydatUpr" data-id="'+r.id+'" aria-label="Upravit počty" title="Upravit počty">'+sv(IKL.tuzka,22)+'</button>'}}
  else{if(!l.vydano)b='<button type="button" class="ob-b" disabled>Lodě nebyly vydány</button>';else{b=tlac('k-zpet','data-a="vratit" data-id="'+r.id+'"',sv(IK.dovnitr,20)+'Vráceno vše');b2='<button type="button" class="ob-ikb" data-a="vratitCast" data-id="'+r.id+'" aria-label="Vrátit jen část" title="Vrátit jen část">'+sv(IKL.tuzka,22)+'</button>'}}
  if(l.vydano)b2+='<button type="button" class="ob-ikb ob-ikp" data-a="poskozeni" data-id="'+r.id+'" aria-label="Nahlásit poškození – '+esc(r.jmeno)+'" title="Nahlásit poškození">'+sv('<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',22)+'</button>';
  return '<article class="ob-k ob-kl ob-kl2 '+(typ==='vyd'?'k-ven':'k-zpet')+(R.dopRadky(r).length?' s-dop':'')+'" data-det="'+r.id+'" data-q="'+qT(r)+'"><div class="ob-k-h"><span class="ob-mi cas">'+(kdy?'<b>'+kdy+'</b><small>'+sv(IKL.bus,13)+(typ==='vyd'?'odvoz':'vyzved.')+'</small>':'<b class="kk">kdykoliv</b><small>'+sv(IKL.pin,13)+'na místě</small>')+'</span>'+
    '<div class="ob-k-n"><span class="ob-k-r1"><button type="button" class="ob-jm" data-det="'+r.id+'" title="Detail rezervace"><b>'+esc(r.jmeno)+'</b></button>'+(r.telefon?'<a class="ob-telc" href="tel:'+esc(String(r.telefon).replace(/\s/g,''))+'">'+esc(r.telefon)+'</a>':'')+'</span><small>'+esc(R.mistoN(l.odkud||'kemp')+' → '+R.mistoN(l.kam||'kemp'))+'</small>'+
    '<span class="ob-chs"><span class="ob-ch" title="Půjčeno '+esc(R.lodeObdobi(l))+'">'+(posD(r)===DNES()?'vrátit dnes':'vrátit '+kr(posD(r)))+' ('+dni+' '+pl(dni,'den','dny','dní')+')</span>'+(function(){var P=(r.poskozeno||[]).filter(function(x){return !x.opraveno});return P.length?'<span class="ob-ch ob-ch-po" title="'+esc(P.map(function(x){return x.ks+'× '+R.poskozNazev(x.k)+(x.popis?' – '+x.popis:'')}).join('; '))+'">⚠ '+P.map(function(x){return (x.typ==='ztraceno'?'ztraceno ':'poškozeno ')+x.ks+'× '+esc(R.poskozNazev(x.k).toLowerCase())}).join(', ')+'</span>':''})()+(function(){var nv=R.cenaLodi(l,r.doprava).navoz;return nv&&typ==='vyd'?'<span class="ob-ch ob-ch-nv" title="Návoz lodí není v ceně – vybrat na místě">+ návoz '+kc(nv)+'</span>':''})()+(pozde?'<span class="ob-ch zl">Měl vrátit '+kr(posD(r))+'</span>':'')+(pozdeV?'<span class="ob-ch zl">Měl vyzvednout '+kr(l.den)+'</span>':'')+jazyk(r)+'</span></div>'+tel(r)+'</div>'+
   '<div class="ob-vb"><b>'+(k.lode.join(' + ')||'—')+'</b>'+(k.vyb.length?'<small>'+k.vyb.join(' · ')+'</small>':'')+'</div>'+
   (R.dopRadky(r).length?'<div class="ob-dop">'+R.dopRadky(r).map(function(x){return '<span class="'+x.t+'">'+sv('<rect x="3" y="6" width="13" height="10" rx="2"/><path d="M16 9h3l2 3v4h-5"/><circle cx="7" cy="17" r="2"/><circle cx="18" cy="17" r="2"/>',16)+esc(x.txt)+'</span>'}).join('')+'</div>':'')+
   platbaBox(r,smi)+
   '<div class="ob-k-a">'+b2+b+'</div></article>'}
/* hotové (vydané / vrácené) jako kompaktní řádky */
function radekL(r,typ){var l=r.lode,k=kusyRoz(lodKusy(r,typ)),kdy=lodKdy(r,typ);
  return '<li data-det="'+r.id+'" data-q="'+qT(r)+'"><span class="ob-hl-ok">'+sv(IK.ok,16)+'</span><span class="ob-hl-c">'+(kdy||'—')+'</span><button type="button" class="ob-jm" data-det="'+r.id+'"><b>'+esc(r.jmeno)+'</b></button>'+(jazyk(r)||'<span class="ob-hl-j"></span>')+
   '<span class="ob-hl-t">'+(k.lode.join(' + ')||'—')+' · '+esc(R.mistoN(l.odkud||'kemp')+' → '+R.mistoN(l.kam||'kemp'))+'</span>'+
   (doplatek(r)&&+r.cena?'<span class="ob-dluh">dluží '+kc(doplatek(r))+'</span>':'')+(typ==='vyd'?'<button type="button" class="ob-hl-z" data-a="zpetVyd" data-id="'+r.id+'">'+sv(IKL.zpet,15)+'Zrušit výdej</button>':'<span></span>')+'</li>'}
function pujcovna(){var t=KK.LS.get('o.tab.l','vyd');if(['vyd','vra','dost'].indexOf(t)<0)t='vyd';var X=data(den);var sir=window.matchMedia&&matchMedia('(min-width:1200px)').matches,tS=sir&&t==='vra'?'vyd':t;
  var sgL=seg('l',[['vyd',sir?'Výdej a vracení':'Výdej',sir?zbyva(X.vyd,'vyd')+zbyva(X.vra,'vra'):zbyva(X.vyd,'vyd'),'sipven','k-ven'],['vra','Vrácení',zbyva(X.vra,'vra'),'dovnitr','k-zpet ob-jenu'],['dost','Dostupnost',null,'dost']],tS);var h=hl('Lodě',1,1,0,'<button type="button" class="ob-go ob-hb ob-hbz" data-a="poskozeni" aria-label="Nahlásit poškození" title="Nahlásit poškozenou loď nebo vybavení">'+sv('<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',20)+'<span>Poškození</span></button><button type="button" class="ob-go ob-hb" data-nova="pujcovna" aria-label="Půjčit loď">'+sv(IK.pujcovna,20)+'<span>Půjčit loď</span></button>')+(t==='dost'?'<div class="ob-bar">'+sgL+'</div>':bar(sgL,'Hledat hosta, loď, telefon…'));
  if(t==='dost')return h+'<hr class="ob-sep"><div class="ob-rz" id="obrz" data-sek="pujcovna"></div>';
  h+=denNav()+'<hr class="ob-sep">';
  /* tři sloupce jako v administraci: K výdeji · Na vodě · Hotovo (na úzké obrazovce jen vybraná záložka) */
  var so=function(k){return function(a,b){return cas(lodKdy(a,k)||'99',lodKdy(b,k)||'99')}},sl={};
  ['vyd','vra'].forEach(function(k){sl[k]={T:X[k].filter(function(r){return !HOT[k](r)}).sort(so(k)),H:X[k].filter(function(r){return HOT[k](r)}).sort(so(k))}});
  var prip=function(k){var S={};sl[k].T.forEach(function(r){var x=lodKusy(r,k);Object.keys(x||{}).forEach(function(y){S[y]=(S[y]||0)+(+x[y]||0)})});var sr=kusyRoz(S);
    return sl[k].T.length?'<div class="ob-prip ob-prip2"><span class="ob-prip-h">'+(k==='vyd'?'Připravit':'Vrátí se')+'</span><div><b>'+sr.lode.join('<i>·</i>')+'</b>'+(sr.vyb.length?'<small>'+sr.vyb.join(' · ')+'</small>':'')+'</div></div>':''};
  var hot=function(k,cl){var H=sl[k].H;return H.length?'<details class="ob-hl '+cl+'" open><summary>'+(k==='vyd'?'Vydáno':'Vráceno')+' <span>'+H.length+'</span></summary><ul>'+H.map(function(r){return radekL(r,k)}).join('')+'</ul></details>':''};
  var sloupec=function(k,n){var T=sl[k].T;return '<section class="ob-lc c-'+k+(k===t?' akt':'')+'"><h2 class="ob-kh">'+n+' <span>'+T.length+'</span></h2>'+prip(k)+(T.length?'<div class="ob-list">'+T.map(function(r){return kartaL(r,k)}).join('')+'</div>':'<p class="ob-sum">'+(k==='vyd'?(sl.vyd.H.length?'Vše vydáno.':'Žádné lodě k vydání.'):(sl.vra.H.length?'Vše vráceno.':'Žádné lodě k vrácení.'))+'</p>')+hot(k,'uz')+'</section>'};
  var nh=sl.vyd.H.length+sl.vra.H.length;
  h+='<div class="ob-lb">'+sloupec('vyd','K výdeji')+sloupec('vra','Na vodě · k vrácení')+'<section class="ob-lc c-hot"><h2 class="ob-kh">Hotovo <span>'+nh+'</span></h2>'+(nh?hot('vyd','sir')+hot('vra','sir'):'<p class="ob-sum">Zatím nic.</p>')+'</section></div>';
  return h}
var GJ=[];
/* lodě jednoho hosta pro danou jízdu (null = vlastní lodě / bez lodí) */
function lodJ(r,g){var l=r.lode;if(!sLod(r))return null;if(g.kl==='doprava'?l.odkud!==g.misto:l.kam!==g.misto)return null;return l.vydano&&g.kl==='vyzved'?R.lodeVen(r):l.vydano?l.vydano.kusy:R.lodePotreba(l)}
function poCase(g){if(g.hot||den!==DNES()||!g.cas)return '';var p=g.cas.split(':'),t=new Date(),m=t.getHours()*60+t.getMinutes()-(+p[0]*60+(+p[1]||0));
  if(m>5)return '<span class="ob-jz-p zle">'+sv(IKU.hod,14)+(m<90?m+' min':Math.round(m/60)+' h')+' po čase</span>';if(m>-60)return '<span class="ob-jz-p">'+sv(IKU.hod,14)+'za '+(-m)+' min</span>';return ''}
/* návoz lodí na místo vyplutí a svoz z cíle na daný den – po místech (i lodě hostů bez dopravy osob) */
function presunLodi(d){var N={},S={},add=function(M,m,r,k){var z=M[m]||(M[m]={m:m,k:{},L:[]});Object.keys(k).forEach(function(x){if(R.lodeTypy().some(function(t){return t.k===x}))z.k[x]=(z.k[x]||0)+(+k[x]||0)});z.L.push(r)};
  R.vse().forEach(function(r){if(r.stav==='zru'||r.stav==='blk'||!r.lode||!R.lodePocet(r.lode))return;var l=r.lode,dn=R.lodeDny(l);
    if(l.den===d&&l.odkud&&l.odkud!=='kemp')add(N,l.odkud,r,l.vydano?l.vydano.kusy:l.kusy);
    if(dn[dn.length-1]===d&&l.kam&&l.kam!=='kemp')add(S,l.kam,r,l.vydano?R.lodeVen(r):l.kusy)});
  var srt=function(a,b){return poradiM(a.m)-poradiM(b.m)},F=function(M){return Object.keys(M).map(function(k){return M[k]}).filter(function(z){return lodiN(z.k)>0}).sort(srt)};return {nav:F(N),svoz:F(S)}}
document.addEventListener('toggle',function(e){var d=e.target;if(d&&d.dataset&&d.dataset.prs)try{localStorage.setItem('kk.o.prs.'+d.dataset.prs,d.open?'1':'0')}catch(_){}},true);
function presunBox(P){if(!P.nav.length&&!P.svoz.length)return '';var tot=function(L){var n=0;L.forEach(function(z){n+=lodiN(z.k)});return n},
  sek=function(t,cls,L,ik,pr){var oo=(function(){try{return localStorage.getItem('kk.o.prs.'+cls)==='1'}catch(e){return false}})();return '<details class="ob-pr '+cls+'" data-prs="'+cls+'"'+(oo?' open':'')+'><summary><h3>'+sv(ik,17)+t+'<b>'+tot(L)+' '+pl(tot(L),'loď','lodě','lodí')+'</b><i class="ob-prc" aria-hidden="true"></i></h3></summary>'+(L.length?'<ul>'+L.map(function(z){return '<li><span>'+pr+esc(R.mistoN(z.m))+'</span><b>'+kusyRoz(z.k).lode.join(' + ')+'</b><small>'+z.L.map(function(r){return esc(r.jmeno)}).join(', ')+'</small></li>'}).join('')+'</ul>':'<p>Nic.</p>')+'</details>'};
  return '<div class="ob-prs">'+sek('Návoz lodí na start','nav',P.nav,IK.sipven,'→ ')+sek('Svoz lodí z cíle','svz',P.svoz,IK.dovnitr,'← ')+'</div>'}
function doprava(){var X=data(den),G=X.jiz.concat(X.vyz).sort(function(a,b){return (a.hot?1:0)-(b.hot?1:0)||cas(a.cas,b.cas)||(a.kl==='doprava'?0:1)-(b.kl==='doprava'?0:1)||poradiM(a.misto)-poradiM(b.misto)});GJ=G;
  var os=0,lo=0;G.forEach(function(g){if(g.hot)return;os+=g.osob;g.L.forEach(function(r){var k=lodJ(r,g);if(k)lo+=lodiN(k)})});
  var nJ=X.jiz.filter(function(g){return !g.hot}).length,nV=X.vyz.filter(function(g){return !g.hot}).length;
  var h=hl('Doprava',1,1,0,'<a class="ob-go ob-hb" href="#o/ridic" aria-label="Přehled pro řidiče">'+sv('<rect x="3" y="6" width="13" height="10" rx="2"/><path d="M16 9h3l2 3v4h-5"/><circle cx="7" cy="17" r="2"/><circle cx="18" cy="17" r="2"/>',20)+'<span>Pro řidiče</span></a>')+bar('','Hledat hosta, místo, čas…')+denNav()+'<hr class="ob-sep">';
  var PL=presunLodi(den);lo=0;PL.nav.concat(PL.svoz).forEach(function(z){lo+=lodiN(z.k)});
  if(!G.length)return h+(presunBox(PL)||prazdne('Na tento den žádné jízdy.'));
  h+='<div class="ob-sumt"><div class="t-od"><b>'+nJ+'</b> '+pl(nJ,'odvoz','odvozy','odvozů')+' na start</div><div class="t-vy"><b>'+nV+'</b> '+pl(nV,'vyzvednutí','vyzvednutí','vyzvednutí')+' v cíli</div><div><b>'+os+'</b> '+pl(os,'osoba','osoby','osob')+' k převezení</div><div><b>'+lo+'</b> '+pl(lo,'loď','lodě','lodí')+' k převozu</div></div>'+presunBox(PL);
  var li=function(g,i){var vy=g.kl==='vyzved',S={};
    var lid=g.L.map(function(r){var k=lodJ(r,g),o=+r[g.kl].osob||0;if(k)Object.keys(k).forEach(function(x){S[x]=(S[x]||0)+(+k[x]||0)});var kr=k?kusyRoz(k):null;
      return '<li data-det="'+r.id+'"><div class="ob-jz-n"><button type="button" class="ob-jm" data-det="'+r.id+'" title="Detail rezervace"><b>'+esc(r.jmeno)+'</b></button>'+jazyk(r)+(r.telefon?'<a href="tel:'+esc(String(r.telefon).replace(/\s/g,''))+'" class="ob-tl2" aria-label="Zavolat – '+esc(r.jmeno)+'">'+sv(IK.tel,15)+'</a>':'')+'<span class="ob-jz-o">'+o+' os.</span></div>'+
       (kr?'<small><b>'+kr.lode.join(' + ')+'</b>'+(kr.vyb.length?' · '+kr.vyb.join(', '):'')+'</small>':'<small><span class="ob-ch2">'+sv(IK.pujcovna,13)+'vlastní lodě</span></small>')+'</li>'}).join('');
    var sr=kusyRoz(S),nal=sr.lode.length?'<div class="ob-jz-l"><span class="ob-jz-lh">'+sv(IK.pujcovna,16)+(vy?'Naložit v cíli':'Naložit v kempu')+'</span><div>'+sr.lode.map(function(x){return '<span class="ob-pl">'+x+'</span>'}).join('')+sr.vyb.map(function(x){return '<span class="ob-pv">'+x+'</span>'}).join('')+'</div></div>':'<div class="ob-jz-l nic"><span class="ob-jz-lh">'+sv(IK.pujcovna,16)+'Nic nenakládat</span><small>jen osoby</small></div>';
    return '<li class="'+(vy?'vy':'od')+(g.hot?' hot':'')+'" data-q="'+esc(bezD(R.mistoN(g.misto)+' '+(g.cas||'')+' '+(vy?'vyzvednuti':'odvoz'))+' '+g.L.map(qT).join(' '))+'"><span class="ob-tl-c">'+(g.cas||'—')+'</span><article class="ob-k ob-jz">'+
     '<div class="ob-jz-h"><h3>'+(vy?esc(R.mistoN(g.misto))+' <i>→</i> kemp':'Kemp <i>→</i> '+esc(R.mistoN(g.misto)))+'</h3>'+poCase(g)+'<span class="ob-jz-s">'+sv(IK.lide,15)+g.osob+' os.'+(g.aut>1?' · '+g.aut+' aut':'')+'</span></div>'+
     (g.hot?'':'<ul class="ob-jz-lid">'+lid+'</ul>'+nal)+
     '<div class="ob-k-a">'+(g.hot?tlac('','data-j="'+i+'" data-hot="0"',vy?'Vyzvednuto':'Odvezeno',1):tlac('','data-j="'+i+'" data-hot="1"',sv(IK.ok,20)+(vy?'Vyzvednuto':'Odjeto')))+'</div></article></li>'};
  var od=[],vz=[];G.forEach(function(g,i){(g.kl==='vyzved'?vz:od).push(li(g,i))});
  return h+'<ol class="ob-tl ob-tl-v">'+G.map(li).join('')+'</ol><div class="ob-2s ob-tl-2"><section><h2 class="ob-jz-sh od">'+sv(IK.sipven,18)+'Odvoz na start <span>'+od.length+'</span></h2><ol class="ob-tl">'+od.join('')+'</ol></section><section class="m-d"><h2 class="ob-jz-sh vy">'+sv(IK.dovnitr,18)+'Vyzvednutí v cíli <span>'+vz.length+'</span></h2><ol class="ob-tl">'+vz.join('')+'</ol></section></div>'}
/* ranní přehled pro řidiče: jízdy dne podle času – kam, kolik lidí a aut, co naložit, komu zavolat; tiskne se na jeden list */
function ridic(){var X=data(den),G=X.jiz.concat(X.vyz).sort(function(a,b){return (a.hot?1:0)-(b.hot?1:0)||cas(a.cas,b.cas)||poradiM(a.misto)-poradiM(b.misto)});GJ=G;
  var dz=den===DNES(),h=hl('Pro řidiče',0,1,0,'<a class="ob-go ob-hb ob-hbz" href="#o/doprava" aria-label="Zpět na Dopravu">'+sv(IK.zpet,20)+'<span>Doprava</span></a>'+KKTisk.btn({kde:'rid',ikona:1,cls:'ob-ic ob-pr'}))+'<p class="ob-rid-d">'+(dz?'Dnes · ':'')+kr(den)+' '+den.slice(0,4)+'</p>'+denNav()+'<hr class="ob-sep">';
  if(!G.length)return h+prazdne('Na tento den žádné jízdy.');
  var nos=0,nau=0;G.forEach(function(g){if(!g.hot){nos+=g.osob;nau+=Math.max(1,g.aut||1)}});
  h+='<p class="ob-rid-s"><b>'+G.filter(function(g){return !g.hot}).length+'</b> '+pl(G.filter(function(g){return !g.hot}).length,'jízda','jízdy','jízd')+' · <b>'+nos+'</b> '+pl(nos,'osoba','osoby','osob')+' · <b>'+nau+'</b> '+pl(nau,'auto','auta','aut')+'</p><ol class="ob-rid">';
  G.forEach(function(g,i){var vy=g.kl==='vyzved',S={};g.L.forEach(function(r){var k=lodJ(r,g);if(k)Object.keys(k).forEach(function(x){S[x]=(S[x]||0)+(+k[x]||0)})});var sr=kusyRoz(S);
    h+='<li class="'+(vy?'vy':'od')+(g.hot?' hot':'')+'"><div class="ob-rid-c"><b>'+(g.cas||'—')+'</b><small>'+(vy?'vyzvednout':'odvézt')+'</small></div><div class="ob-rid-b"><h3>'+(vy?esc(R.mistoN(g.misto))+' → kemp':'Kemp → '+esc(R.mistoN(g.misto)))+(g.hot?' <i>✓ hotovo</i>':'')+'</h3>'+
     '<p class="ob-rid-n"><span>'+sv(IK.lide,16)+g.osob+' '+pl(g.osob,'osoba','osoby','osob')+'</span><span>'+sv('<rect x="3" y="6" width="13" height="10" rx="2"/><path d="M16 9h3l2 3v4h-5"/>',16)+Math.max(1,g.aut||1)+' '+pl(Math.max(1,g.aut||1),'auto','auta','aut')+'</span>'+(sr.lode.length?'<span class="ob-rid-l">'+sv(IK.pujcovna,16)+(vy?'naložit v cíli: ':'na vozík: ')+sr.lode.join(' + ')+'</span>':'<span>jen osoby</span>')+'</p>'+
     (sr.vyb.length?'<p class="ob-rid-v2">'+sr.vyb.join(' · ')+'</p>':'')+
     '<ul>'+g.L.map(function(r){var t=String(r.telefon||'');return '<li><b>'+esc(r.jmeno)+'</b> · '+(+r[g.kl].osob||0)+' os.'+(t?' · <a href="tel:'+esc(t.replace(/\s/g,''))+'">'+esc(t)+'</a>':'')+(r.zprava?'<small>'+esc(r.zprava)+'</small>':'')+'</li>'}).join('')+'</ul>'+
     (g.hot?'':'<button type="button" class="ob-b '+(vy?'k-zpet':'k-ven')+'" data-j="'+i+'" data-hot="1">'+sv(IK.ok,18)+(vy?'Vyzvednuto':'Odjeto')+'</button>')+'</div></li>'});
  return h+'</ol>'}
function kresli(){if(!box||!document.body.contains(box))return;var s=sekce(),sc=window.scrollY,stejne=s===poslSek;poslSek=s;
  var f={ubytovani:ubytovani,pujcovna:pujcovna,doprava:doprava,hledat:hledat,ridic:ridic,dochazka:function(){return mojeDoch()?hl('Moje docházka',1,1)+bar('','Hledat směnu, volno, den…')+'<div id="obdoch"></div><details class="ob-rzt"><summary>Rozpis směn celého týmu</summary><div id="obrozp"></div></details>':hl('Rozpis směn',1,1)+'<div id="obrozp"></div>'}}[s]||prehled;
  box.className='ob-c'+(MOD[s]?' m-'+MOD[s].c:s==='ridic'?' m-'+MOD.doprava.c+' ob-rid-v':'');box.innerHTML=f();
  if(s==='hledat')hledatPo();
  if(s==='dochazka'&&!mojeDoch())rozpisTym($('#obrozp',box));
  /* s evidencí: vlastní docházka nahoře, rozpis všech jen ke čtení se načte po rozbalení */
  if(s==='dochazka'&&mojeDoch()){var rzt=$('.ob-rzt',box);rzt.addEventListener('toggle',function(){if(rzt.open&&!rzt._n){rzt._n=1;rozpisTym($('#obrozp',box))}})}
  if(s==='dochazka'&&mojeDoch()&&window.KKD){KKD.po=function(){if(sekce()==='dochazka'&&document.body.contains(box))filtruj()};KKD.app($('#obdoch',box))}
  filtruj();
  /* plánek a kalendář ubytování = stejná obrazovka jako v plné administraci (přesuny přetažením, detail rezervace) */
  var rz=$('#obrz',box);if(rz&&A.rezervace){box.classList.add('siroky');var rs=rz.dataset.sek||'ubytovani';if(rs==='pujcovna')KK.LS.set('rez.tab.pujcovna','lodd');else KK.LS.set('rez.tab.ubytovani',KK.LS.get('o.tab.u')==='kal'?'kal':'dnes');try{A.rezervace(rz,rs);new MutationObserver(function(){clearTimeout(rz._zt);rz._zt=setTimeout(function(){var i=$('.ob-qi',box);if(i&&i.value.trim()){var q=bezD(i.value).trim();qStav(i,q,zvyrazni(q,0))}},40)}).observe(rz,{childList:true,subtree:true})}catch(x){rz.innerHTML='<p class="ob-0">Plánek se nepodařilo načíst.</p>'}}
  var sn=$('#obsn');if(sn)sn.innerHTML=navOdkazy('ob-nv');var tb=$('#obtab');if(tb)tb.innerHTML=navOdkazy('ob-tb');
  document.title=(MOD[s]?MOD[s].n:s==='hledat'?'Hledat':'Přehled')+' · Obsluha · Kemp Krumlov';
  if(stejne)scrollTo(0,sc);else{scrollTo(0,0);var h1=$('h1',box),qi=$('#obq',box);if(qi)qi.focus();else if(h1){h1.tabIndex=-1;h1.focus({preventScroll:true})}}}
/* nová rezervace / půjčení lodě: stejné okno jako v plné administraci (její obrazovka se připraví skrytě) */
/* tiskové sestavy (stejné jako v plné administraci): Ubytování = příjezdy/odjezdy/úklid, Lodě = výdej a vrácení, Doprava = jízdy a svoz; vždy pro zobrazený den */
/* jedno tlačítko „Tisk“ – stejná nabídka jako v plné administraci */
function tiskMenu(b){var sk=sekce(),P;
  if(sk==='pujcovna')P=[{t:'Výdej a vrácení lodí',p:'Co připravit, komu co vydat, kdo vrací',akce:function(){tiskni('lod')}}];
  else if(sk==='doprava')P=[{t:'Doprava dne',p:'Rozvoz na start, vyzvednutí v cíli, svoz lodí',akce:function(){tiskni('dop')}},
    {t:'Přehled pro řidiče',p:'Jízdy podle času – kam, kolik lidí, komu zavolat',akce:function(){window.KKO.ridicTisk(den,A)}}];
  else P=[{t:'Příjezdy a odjezdy',p:'Kdo přijede, kdo odjede, úklid a kdo zůstává',akce:function(){tiskni('uby')}},
    {t:'Kdo je ubytován',p:'Všichni, kdo tu noc spí, a volná místa',akce:function(){tiskni('ubyt')}},
    {t:'Chatky, stany a teepee',p:'Kdo kde bude a kdo odjíždí – na jeden list',akce:function(){tiskni('chat')}}];
  KKTisk.otevri(b,{nadpis:'Tisk a export',pod:(den===DNES()?'Dnes · ':'')+kr(den)+' '+den.slice(0,4),polozky:P})}
function tiskni(co0){var sk=sekce(),sek=sk==='pujcovna'||sk==='doprava'?sk:'ubytovani',co=co0||(sk==='pujcovna'?'lod':sk==='doprava'?'dop':'uby'),hid=$('#obskr');if(!hid){hid=document.createElement('div');hid.id='obskr';hid.className='ob-skr';hid.setAttribute('aria-hidden','true');box.appendChild(hid)}
  KK.LS.set('rez.tab.'+sek,sk==='pujcovna'?'lod':'uby');hid.innerHTML='';try{A.rezervace(hid,sek)}catch(x){return A.toast('Tisk se nepodařilo připravit.',1)}
  if(hid.tisk)hid.tisk(co,den)}
function nova(sek,btn){var hid=$('#obskr');if(!hid){hid=document.createElement('div');hid.id='obskr';hid.className='ob-skr';hid.setAttribute('aria-hidden','true');box.appendChild(hid)}
  KK.LS.set('rez.tab.'+sek,sek==='pujcovna'?'lod':'uby');hid.innerHTML='';try{A.rezervace(hid,sek)}catch(x){return A.toast('Nepodařilo se otevřít.',1)}
  var b=$(sek==='pujcovna'?'[data-pujcit]':'[data-a='+(btn==='ubyt'?'ubyt':'nova')+']',hid);if(b)b.click()}
/* ---------- filtr: hledá jen v tom, co je v sekci zobrazené ---------- */
function zvyrazni(q,skrol){var rz=$('#obrz',box);if(!rz)return -1;var sl=q?q.split(/\s+/):[],M={};if(q)R.vse().forEach(function(r){M[r.id]=bezD(qT(r))});var n={},prvni=null;
  $$('[data-id]',rz).forEach(function(el){var t=M[el.dataset.id];var ok=!!q&&!!t&&sl.every(function(w){return t.indexOf(w)>=0});el.classList.toggle('ob-hit',ok);el.classList.toggle('ob-dim',!!q&&!ok);if(ok){n[el.dataset.id]=1;if(!prvni)prvni=el}});
  if(skrol&&prvni)prvni.scrollIntoView({block:'nearest',inline:'center',behavior:'smooth'});return Object.keys(n).length}
function qStav(i,q,n){var w=i.closest('.ob-qw');w.classList.toggle('ma',!!q);var c=$('.ob-qn',w);c.textContent=q?(n?n+' '+pl(n,'shoda','shody','shod'):'nic'):'';c.classList.toggle('nic',!!q&&!n)}
var qPosl='';
function filtruj(){var i=$('.ob-qi',box);if(!i)return;if(!sekce()){if(i.value.trim()){hq=i.value;location.hash='#o/hledat'}return}fq[sekce()]=i.value;
  if($('#obrz',box)){var qq=bezD(i.value).trim(),nn=zvyrazni(qq,qq!==qPosl);qPosl=qq;qStav(i,qq,nn);var zz=$('.ob-fq0',box);if(zz)zz.hidden=!(qq&&!nn);return}var q=bezD(i.value).trim(),sl=q?q.split(/\s+/):[],vse=$$('[data-q]',box),n=0;
  vse.forEach(function(el){var ok=sl.every(function(w){return el.dataset.q.indexOf(w)>=0});el.hidden=!ok;if(ok)n++});
  $$('.ob-pan,.ob-hotd,.ob-tl-2>section,.ob-list,.ob-tl',box).forEach(function(g){var d=$$('[data-q]',g);if(!d.length)return;var vid=d.some(function(x){return !x.hidden});g.hidden=!vid;if(g.tagName==='DETAILS'&&q&&vid)g.open=true});
  /* počty v nadpisech podle toho, co je vidět */
  $$('.ob-pan-h>span,.ob-sk-h>span,.ob-hotd>summary>span',box).forEach(function(b){var g=b.closest('details,section,.ob-pan');if(!g)return;var d=$$('[data-q]',g);if(d.length)b.textContent=d.filter(function(x){return !x.hidden}).length});
  /* dva sloupce: prázdný sloupec schovat, zbylý roztáhnout přes celou šířku */
  $$('.ob-2s',box).forEach(function(w){var k=[].slice.call(w.children);k.forEach(function(c){var d=$$('[data-q]',c);c.hidden=!d.length||!d.some(function(x){return !x.hidden})});w.classList.toggle('jeden',k.filter(function(c){return !c.hidden}).length<2)});
  qStav(i,q,n);var z=$('.ob-fq0',box);if(z)z.hidden=!(q&&vse.length&&!n)||false;if(z&&q&&!vse.length)z.hidden=false}
/* ---------- hledání ve všech rezervacích (menu Hledat) ---------- */
var hq='';
var qT=function(r){return esc(bezD([r.jmeno,r.telefon,String(r.telefon||'').replace(/\s/g,''),r.email,r.cislo,mistaTxt(r),(r.mista||[]).map(function(m){return m.replace('-',' ')}).join(' '),sLod(r)?R.lodeKusyTxt(r.lode.kusy):''].join(' ')))};
var bezD=function(t){return String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')};
function hledat(){return hl('Hledat',1,1)+'<label class="ob-q">'+sv(IK.hledat,22)+'<span class="sr">Hledat</span><input id="obq" type="search" placeholder="Jméno, telefon, chatka, číslo rezervace…" autocomplete="off" value="'+esc(hq)+'"></label><div id="obqv" aria-live="polite"></div>'}
function hledatPo(){var i=$('#obq',box);if(!i)return;var vys=function(){hq=i.value;$('#obqv',box).innerHTML=vysledky(hq)};i.addEventListener('input',vys);vys();try{i.focus();i.setSelectionRange(i.value.length,i.value.length)}catch(e){}}
function vysledky(q){q=bezD(q).trim();if(q.length<2)return '<p class="ob-sum">Napište aspoň 2 znaky. Hledá se ve jménu, telefonu, e-mailu, čísle rezervace, místě (např. „chatka 7“) i datu.</p>';
  var dn=DNES(),slova=q.split(/\s+/),L=R.vse().filter(function(r){if(r.stav==='blk')return false;var t=bezD([r.jmeno,r.telefon,String(r.telefon||'').replace(/\s/g,''),r.email,r.cislo,mistaTxt(r),kr(r.od),kr(r.do),r.lode&&R.lodePocet(r.lode)?'lode '+R.lodeKusyTxt(r.lode.kusy)+' '+kr(r.lode.den):''].join(' '));return slova.every(function(w){return t.indexOf(w)>=0})});
  L.sort(function(a,b){var x=Math.abs(D(a.od)-D(dn)),y=Math.abs(D(b.od)-D(dn));return x-y});
  if(!L.length)return prazdne('Nic nenalezeno.');
  return '<p class="ob-sum">Nalezeno '+L.length+(L.length>40?' – ukazuji 40 nejbližších':'')+'</p><section class="ob-pan">'+L.slice(0,40).map(function(r){var mk=maMisto(r)?mistoKr(r):{t:'lodě',n:sLod(r)?R.lodePocet(r.lode)+'×':'',vic:0},n=noci(r);
    var st=r.stav==='zru'?'<span class="ob-ch zl">Zrušená</span>':'<span class="ob-ch">'+esc(R.STAVY[r.stav]||r.stav)+'</span>';
    var info=(maMisto(r)?kr(r.od)+' – '+kr(r.do)+' '+r.do.slice(0,4)+' · '+n+' '+pl(n,'noc','noci','nocí')+' · '+mistaTxt(r):'lodě '+kr(r.lode.den)+' '+r.lode.den.slice(0,4)+' · '+R.lodeKusyTxt(r.lode.kusy));
    return '<button type="button" class="ob-r ob-hr" data-det="'+r.id+'"><span class="ob-mi"><small>'+esc(mk.t)+'</small><b>'+esc(mk.n||'')+'</b></span><span class="ob-r-t"><span class="ob-r-n"><b>'+esc(r.jmeno)+'</b><small class="ob-cis">'+esc(r.cislo||'')+'</small></span><small>'+esc(info)+'</small><span class="ob-r-ch">'+st+(r.stav!=='zru'?platbaCh(r):'')+(maMisto(r)&&sLod(r)?'<span class="ob-ch l">+ lodě</span>':'')+(r.doprava&&r.doprava.misto&&r.doprava.misto!=='kemp'?'<span class="ob-ch d">+ doprava</span>':'')+(r.telefon?'<span class="ob-ch">'+esc(r.telefon)+'</span>':'')+'</span></span><span class="ob-st">Detail '+sv(IK.vpred,18)+'</span></button>'}).join('')+'</section>'}
/* detail rezervace = stejný panel jako v plné administraci (úpravy, historie, platba) */
function detail(id){var hid=$('#obskr');if(!hid){hid=document.createElement('div');hid.id='obskr';hid.className='ob-skr';box.appendChild(hid)}
  KK.LS.set('rez.tab.ubytovani','uby');hid.innerHTML='';try{A.rezervace(hid,'ubytovani')}catch(x){return A.toast('Detail se nepodařilo otevřít.',1)}
  if(!hid.otevri)return;hid.otevri(id);var rd=$('#rd',hid);if(!rd)return;
  new MutationObserver(function(m,o){if(rd.hidden){o.disconnect();setTimeout(kresli,30)}}).observe(rd,{attributes:true,attributeFilter:['hidden']});
  var x=$('button',rd);if(x)x.focus()}
function klik(e){var t=e.target.closest('button,a,input,label,summary,details');
  /* klik kamkoli na rezervaci (mimo tlačítka) = detail rezervace */
  if(!t){var d=e.target.closest('[data-det]');if(d&&A.app.contains(d)&&!d.closest('#obrz,#obskr'))detail(d.dataset.det);return}
  if(!A.app.contains(t)||t.tagName==='INPUT'||t.tagName==='LABEL'||t.tagName==='SUMMARY'||t.tagName==='DETAILS')return;
  if(t.closest('#obrz,#obskr'))return;
  if(t.dataset.nova)return nova(t.dataset.nova,t.dataset.btn);
  if(t.dataset.det)return detail(t.dataset.det); /* plánek a kalendář si klikání obsluhují samy */
  if(t.hasAttribute('data-ucet'))return ucetMenu();
  if(t.dataset.tiskmenu==='ob')return tiskMenu(t);if(t.dataset.tiskmenu==='rid')return KKTisk.otevri(t,{nadpis:'Tisk a export',pod:kr(den)+' '+den.slice(0,4),polozky:[{t:'Přehled pro řidiče',p:'Jízdy podle času – kam, kolik lidí, komu zavolat',akce:ridicTiskni}]});
  function ridicTiskni(){var tk=document.getElementById('tisk');if(!tk){tk=document.createElement('div');tk.id='tisk';document.body.appendChild(tk)}var ol=$('.ob-rid',box);tk.innerHTML='<h1>Přehled pro řidiče · '+kr(den)+' '+den.slice(0,4)+'</h1>'+($('.ob-rid-s',box)?$('.ob-rid-s',box).outerHTML:'')+(ol?ol.outerHTML:'<p>Žádné jízdy.</p>');return print()}
  if(t.dataset.den!=null){var n=+t.dataset.den;den=n?ADD(den,n):DNES();return kresli()}
  if(t.hasAttribute('data-qx')){var qi=$('.ob-qi',box);if(qi){qi.value='';filtruj();qi.focus()}return}
  if(t.dataset.seg){KK.LS.set('o.tab.'+t.dataset.seg,t.dataset.v);return kresli()}
  if(t.dataset.cel){var b=t.getAttribute('aria-label');return A.toast(b)}
  if(t.dataset.j!=null){var g=GJ[+t.dataset.j];if(!g)return;if(t.dataset.hot==='0')A.ptej('Vrátit jízdu zpět?\n\n'+R.mistoN(g.misto)+' bude zase nehotové.',{ok:'Vrátit zpět'}).then(function(a){if(a)AKCE.jizda(g,0)});else AKCE.jizda(g,1);return}
  if(t.dataset.a==='poskozeni')return AKCE.poskozeni(t.dataset.id?najdi(t.dataset.id):null);
  if(t.dataset.a&&AKCE[t.dataset.a]){var r=najdi(t.dataset.id);if(!r)return A.toast('Rezervace už neexistuje.',1);
    if((t.dataset.a==='zaloha'||t.dataset.a==='doplaceno')&&!ja.platby)return A.toast('Platby potvrzuje správce.',1);AKCE[t.dataset.a](r)}}

window.KKO={
  /* platební box (zbývá / pruh záloha | doplatek / tlačítka) i pro karty v administraci */
  platbaBox:function(r){R=window.KKR;return platbaBox(r,true)},
  /* dialog poškozených / ztracených věcí i pro plnou administraci (Půjčovna lodí, detail rezervace) */
  /* hlídání platby i pro administraci (výdej, vrácení, odhlášení) – go(změny, text do historie) */
  /* přehled pro řidiče k tisku – i z administrace (Doprava) */
  ridicTisk:function(d0,api){if(!A)A=api;R=window.KKR;if(!ja)ja=KK.auth.meSync()||{};var old=den;den=d0||DNES();var h;try{h=ridic()}finally{den=old}
    var x=document.createElement('div');x.innerHTML=h;$$('button',x).forEach(function(b){b.remove()});var ol=$('.ob-rid',x),sm=$('.ob-rid-s',x);
    var tk=document.getElementById('tisk');if(!tk){tk=document.createElement('div');tk.id='tisk';document.body.appendChild(tk)}
    tk.innerHTML='<h1>Přehled pro řidiče · '+kr(d0||DNES())+' '+(d0||DNES()).slice(0,4)+'</h1>'+(sm?sm.outerHTML:'')+(ol?ol.outerHTML:'<p>Na tento den žádné jízdy.</p>');print()},
  hlidej:function(r,co,go,api){if(!A)A=api;R=window.KKR;var me=KK.auth.meSync()||ja||{};if(!ja||ja.id!==me.id)ja=Object.assign({},me,{platby:me.role==='admin'||!!me.platby});hlidejPlatbu(r,co,go)},
  poskozeni:function(r0,api,hotovo){if(!A)A=api;R=window.KKR;ja=KK.auth.meSync()||ja||{};den=den||DNES();poHotovo=hotovo||function(){};AKCE.poskozeni(r0)},
  /* má přihlášený dostat aplikaci místo plné administrace? (obsluha se vzhledem aplikace, nebo správce v náhledu) */
  ma:function(s){return !!s&&(KK.auth.aplikace()||(s.role==='admin'&&!!KK.LS.get('o.nahled',0)))},
  start:function(s,api){A=api;R=window.KKR;ja=KK.auth.meSync()||s;den=DNES();poslSek='-';
    if(!/^#o(\/|$)/.test(location.hash))history.replaceState(null,'','#o');
    try{if(R.auto)R.auto(den)}catch(e){}
    if(!moduly().length){A.app.innerHTML='<div class="ob-none"><h1>Zatím nemáte žádnou sekci</h1><p>Požádejte správce, ať vám v Uživatelích zapne Ubytování, Lodě nebo Dopravu.</p><p><a class="btn pri" href="'+PICH_URL+'">Docházka – píchačka</a></p><button type="button" class="btn" id="obl">Odhlásit</button></div>';$('#obl').onclick=function(){KK.auth.logout().then(A.login)};return}
    kostra();
    onhashchange=function(){var j=KK.auth.meSync();if(!j){onhashchange=null;document.documentElement.classList.remove('ob-on');return A.login()}ja=j;if(!/^#o(\/|$)/.test(location.hash)){history.replaceState(null,'','#o')}kresli()};
    if(!slysi){
      /* pole nahoře v sekci = filtr zobrazeného seznamu */
      A.app.addEventListener('input',function(e){if(e.target.classList&&e.target.classList.contains('ob-qi'))filtruj()});
      document.addEventListener('keydown',function(e){if(e.key==='/'&&document.documentElement.classList.contains('ob-on')&&!/INPUT|TEXTAREA|SELECT/.test((document.activeElement||{}).tagName||'')&&!$('dialog[open]')){var qi=$('.ob-qi',box);if(qi){e.preventDefault();qi.focus();qi.select()}}});
      A.app.addEventListener('keydown',function(e){var i=e.target;if(e.key==='Escape'&&i.classList&&i.classList.contains('ob-qi')){i.value='';filtruj()}})}
    if(!slysi)document.addEventListener('close',function(){if($('#obskr'))setTimeout(function(){if($('#obskr')&&!$('dialog[open]'))kresli()},60)},true);
    if(!slysi)addEventListener('storage',function(e){if(document.documentElement.classList.contains('ob-on')&&e.key&&/rez|uzivatele|session/.test(e.key)){var j=KK.auth.meSync();if(!j||!KKO.ma(j))return location.reload();ja=j;kresli()}});slysi=true;
    kresli()}
};
})();

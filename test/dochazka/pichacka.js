/* =====================================================================
   Kemp Krumlov – PÍCHAČKA NA RECEPCI (/dochazka/)
   Ťuknout na jméno → 4místný PIN → systém sám pozná příchod / odchod.
   Zařízení musí jednou povolit správce (přihlásí se přímo tady).
   API: ../api/?a=doch_kiosk | doch_pichni | doch_parovat (+ login, logout)
   ===================================================================== */
(function(){
'use strict';
var API='../api/?a=';
var $=function(s,r){return (r||document).querySelector(s)};
var esc=function(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var pad=function(n){return ('0'+n).slice(-2)};
var DNY=['neděle','pondělí','úterý','středa','čtvrtek','pátek','sobota'],MES=['ledna','února','března','dubna','května','června','července','srpna','září','října','listopadu','prosince'];
var hm=function(m){m=Math.max(0,Math.round(m||0));return Math.floor(m/60)+' h '+m%60+' min'};
var ini=function(j){return String(j||'').split(/\s+/).map(function(x){return x.charAt(0)}).join('').slice(0,2).toUpperCase()};
var BARVY=['#2f6b4f','#1d5a85','#a3501a','#6b4f8a','#4d6b2f','#85421d'];
var barva=function(id){var h=0;String(id).split('').forEach(function(c){h=(h*31+c.charCodeAt(0))>>>0});return BARVY[h%BARVY.length]};
var avatar=function(u,cls){return u.foto?'<img class="'+cls+'" src="../'+esc(u.foto)+'" alt="">':'<span class="'+cls+'" style="background:'+barva(u.id)+'" aria-hidden="true">'+esc(ini(u.jmeno))+'</span>'};
var box=$('#pk'),D=null,vyb=null,pin='',zpetT=null,obnovT=null,zamek=false,RT=0,RTt=0;
/* týden rozpisu: 0 = od dneška, ±n = o n týdnů dál/zpět */
var kioskUrl=function(){if(!RT)return 'doch_kiosk';var x=new Date();x.setDate(x.getDate()+7*RT);return 'doch_kiosk&od='+x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate())};

function req(a,body){var o={method:body?'POST':'GET',credentials:'same-origin',headers:{'X-KK':'1'}};if(body){o.headers['Content-Type']='application/json';o.body=JSON.stringify(body)}
  return fetch(API+a,o).then(function(r){return r.json().catch(function(){return {}}).then(function(d){if(!r.ok){var e=new Error(d.chyba||('Server neodpověděl ('+r.status+').'));e.kod=r.status;e.d=d;throw e}return d})})}

/* hodiny */
function hodiny(){var d=new Date();$('#pkcas').textContent=d.getHours()+':'+pad(d.getMinutes());$('#pkden').textContent=DNY[d.getDay()]+' '+d.getDate()+'. '+MES[d.getMonth()]}
hodiny();setInterval(hodiny,5000);

/* po chvíli nečinnosti zpět na jména */
function casovac(ms){clearTimeout(zpetT);if(ms)zpetT=setTimeout(jmena,ms)}

function nacti(){return req(kioskUrl()).then(function(d){D=d;if(!d.zarizeni)return povolit(d);if(!vyb)jmena()}).catch(function(x){box.innerHTML='<div class="pk-msg"><h1>Píchačka není dostupná</h1><p>'+esc(x.message)+'</p><button type="button" class="pk-b" data-znovu>Zkusit znovu</button></div>';box.onclick=function(e){if(e.target.closest('[data-znovu]'))nacti()}})}

/* ---------- zařízení ještě není povolené ---------- */
function povolit(d){$('#pkpod').textContent='Zařízení není povolené';
  box.innerHTML='<form class="pk-msg pk-pov" novalidate><h1>Píchačka na tomto zařízení</h1><p>Aby nešla otevřít odkudkoli z internetu, musí ji tady jednou povolit <b>správce</b> svým přihlášením. Zařízení si to pak zapamatuje.</p>'+
    (d.muzeParovat?'<p>Přihlášen(a): <b>'+esc(d.jmeno)+'</b></p>':'<label>Přihlašovací jméno<input name="u" autocomplete="username" autocapitalize="none"></label><label>Heslo<input name="p" type="password" autocomplete="current-password"></label>')+
    '<label>Název zařízení<input name="n" value="Recepce"></label><p class="pk-err" role="alert" hidden></p><button class="pk-b pri">Povolit píchačku</button></form>';
  var f=$('form',box),er=$('.pk-err',box);
  f.onsubmit=function(e){e.preventDefault();er.hidden=true;var b=$('button',f);b.disabled=true;
    var krok=d.muzeParovat?Promise.resolve():req('login',{login:f.u.value.trim(),heslo:f.p.value});
    krok.then(function(){return req('doch_parovat',{nazev:f.n.value.trim()})})
      /* správce se na recepčním PC hned zase odhlásí – píchačka přihlášení nepotřebuje */
      .then(function(){return req('logout',{}).catch(function(){})}).then(function(){$('#pkpod').textContent='Ťukněte na své jméno';nacti()})
      .catch(function(x){b.disabled=false;er.textContent=x.kod===403?'Píchačku smí povolit jen správce.':x.message;er.hidden=false;if(!d.muzeParovat)req('logout',{}).catch(function(){})})}}

/* ---------- výběr jména ---------- */
function jmena(){vyb=null;pin='';casovac(0);$('#pkpod').textContent='Ťukněte na své jméno';if(!D||!D.zarizeni)return;
  var L=D.lide,P=D.plan||[],dn=D.dnes||'',U={};L.forEach(function(u){U[u.id]=u});
  var PD=D.planDnes||P;var dnesP=function(u){return PD.filter(function(p){return p.den===dn&&p.uid===u.id})};
  var tl=function(u){var i=L.indexOf(u),pp=dnesP(u),sm=pp.map(function(p){return p.od+'–'+p.do}).join(', ');
    var st=u.blok?'zablokováno do '+u.blok:u.stav==='prace'?'od '+u.od+' · '+hm(u.min):u.stav==='pauza'?'pauza od '+u.pauzaOd:sm?'směna '+sm:'dnes bez směny';
    return '<button type="button" class="pk-t '+u.stav+'" data-i="'+i+'">'+avatar(u,'pk-av')+'<span class="pk-tx"><b>'+esc(u.jmeno.replace(/\s*\(ukázka\)$/,''))+'</b>'+(/\(ukázka\)$/.test(u.jmeno)?'<em>ukázka</em>':'')+'<small><i></i>'+esc(st)+'</small>'+(u.stav==='prace'&&sm?'<small class="pk-sm">směna '+esc(sm)+'</small>':'')+'</span></button>'};
  var G=[['V práci','pr',L.filter(function(u){return u.stav==='prace'||u.stav==='pauza'})],['Dnes má směnu','sm',L.filter(function(u){return u.stav==='mimo'&&dnesP(u).length})],['Ostatní','ost',L.filter(function(u){return u.stav==='mimo'&&!dnesP(u).length})]];
  var skup=G.filter(function(g){return g[2].length||g[1]==='pr'}).map(function(g){return '<section class="pk-sk '+g[1]+'"><h2>'+g[0]+' <span>'+g[2].length+'</span></h2>'+(g[2].length?'<div class="pk-g">'+g[2].map(tl).join('')+'</div>':'<p class="pk-sk0">Zatím nikdo nepíchl příchod.</p>')+'</section>'}).join('');
  /* rozpis na 7 dní: tabulka lidé × dny (vejde se i 12 a více lidí) */
  var roz='';if(P.length||RT){var d0=new Date((D.planOd||dn)+'T12:00:00'),dk=['ne','po','út','st','čt','pá','so'],DN=[];
    for(var i=0;i<7;i++){var x=new Date(d0);x.setDate(d0.getDate()+i);DN.push({s:x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate()),x:x,i:i})}
    var kr=function(t){return t.replace(/:00$/,'')},zx=new Date(dn+'T12:00:00');zx.setDate(zx.getDate()+1);var zit=zx.getFullYear()+'-'+pad(zx.getMonth()+1)+'-'+pad(zx.getDate());
    var LR=L.filter(function(u){return P.some(function(p){return p.uid===u.id})}).sort(function(a,c){var f=function(u){var q=P.filter(function(p){return p.uid===u.id}).sort(function(x,y){return (x.den+x.od).localeCompare(y.den+y.od)})[0];return q.den+(q.od.length<5?'0':'')+q.od};return f(a).localeCompare(f(c))});
    roz='<section class="pk-roz" aria-label="Rozpis směn"><div class="pk-rh"><h2>Rozpis směn</h2><div class="pk-rn"><button type="button" class="pk-rb" data-rt="-1" aria-label="Předchozí týden"'+(RT<=-2?' disabled':'')+'>‹</button><b>'+(RT===0?'Dalších 7 dní':DN[0].x.getDate()+'. '+(DN[0].x.getMonth()+1)+'. – '+DN[6].x.getDate()+'. '+(DN[6].x.getMonth()+1)+'.')+'</b><button type="button" class="pk-rb" data-rt="1" aria-label="Další týden"'+(RT>=9?' disabled':'')+'>›</button>'+(RT?'<button type="button" class="pk-rb t" data-rt="0">Dnes</button>':'')+'</div></div><div class="pk-rw"><table><thead><tr><th scope="col"></th>'+DN.map(function(d){return '<th scope="col" class="'+(d.s===dn?'dn':'')+(d.x.getDay()%6===0?' we':'')+'"><b>'+(d.s===dn?'Dnes':d.s===zit?'Zítra':dk[d.x.getDay()])+'</b><small>'+d.x.getDate()+'. '+(d.x.getMonth()+1)+'.</small></th>'}).join('')+'</tr></thead><tbody>'+
      LR.map(function(u){return '<tr'+(u.stav==='prace'?' class="pr"':'')+'><th scope="row">'+avatar(u,'pk-av sm')+'<span>'+esc(u.jmeno.replace(/\s*\(ukázka\)$/,''))+'</span></th>'+DN.map(function(d){var Q=P.filter(function(p){return p.uid===u.id&&p.den===d.s});
        return '<td class="'+(d.s===dn?'dn':'')+(d.x.getDay()%6===0?' we':'')+'">'+Q.map(function(p){return '<span class="pk-ch"><b>'+kr(p.od)+'–'+kr(p.do)+'</b>'+(p.poznamka?'<small>'+esc(p.poznamka)+'</small>':'')+'</span>'}).join('')+'</td>'}).join('')+'</tr>'}).join('')+
      (LR.length?'':'<tr><td colspan="8" class="pk-r0">Na tento týden zatím není nic naplánováno.</td></tr>')+'</tbody><tfoot><tr><th scope="row">Lidí na směně</th>'+DN.map(function(d){var n={};P.forEach(function(p){if(p.den===d.s)n[p.uid]=1});return '<td class="'+(d.s===dn?'dn':'')+'">'+Object.keys(n).length+'</td>'}).join('')+'</tr></tfoot></table></div></section>'}
  box.innerHTML=L.length?'<div class="pk-lay"><div class="pk-lc">'+skup+'</div>'+roz+'</div>':
    '<div class="pk-msg"><h1>Nikdo neeviduje docházku</h1><p>Správce ji zapne u lidí v administraci: Provoz → Docházka → Nastavení.</p></div>';
  box.onclick=function(e){var r=e.target.closest('[data-rt]');if(r){var n=+r.dataset.rt;RT=n?Math.max(-2,Math.min(9,RT+n)):0;RTt=Date.now();r.disabled=true;req(kioskUrl()).then(function(d){D=d;jmena();var s=$('.pk-roz',box);if(s)s.scrollIntoView({block:'nearest'})}).catch(function(){r.disabled=false});return}
    var t=e.target.closest('[data-i]');if(t)pinObr(D.lide[+t.dataset.i])}}

/* ---------- PIN ---------- */
function pinObr(u,hlaska){if(u.bezPinu)return zprava('Nemáte nastavený PIN',u.jmeno+' zatím nemá PIN pro píchačku. Požádejte správce – nastaví ho v administraci (Uživatelé → Docházka).','err',u.jmeno);vyb=u;pin='';casovac(30000);$('#pkpod').textContent=u.jmeno;
  box.innerHTML='<div class="pk-pin"><div class="pk-pl"><button type="button" class="pk-b gh" data-zpet>← Zpět na jména</button>'+avatar(u,'pk-av xl')+'<h1>'+esc(u.jmeno)+'</h1><p>Zadejte svůj 4místný PIN</p><div class="pk-dots" aria-label="Zadáno 0 ze 4"><i></i><i></i><i></i><i></i></div><p class="pk-err" role="alert"'+(hlaska?'':' hidden')+'>'+esc(hlaska||'')+'</p></div>'+
    '<div class="pk-kl">'+['1','2','3','4','5','6','7','8','9','C','0','⌫'].map(function(k){return '<button type="button" data-k="'+k+'"'+(k==='C'?' aria-label="Smazat vše"':k==='⌫'?' aria-label="Smazat číslici"':'')+'>'+k+'</button>'}).join('')+'</div></div>';
  box.onclick=function(e){var t=e.target.closest('button');if(!t)return;if(t.hasAttribute('data-zpet'))return jmena();if(t.dataset.k)klavesa(t.dataset.k)}}
function tecky(){var d=box.querySelectorAll('.pk-dots i');[].forEach.call(d,function(x,i){x.className=i<pin.length?'on':''});var w=$('.pk-dots',box);if(w)w.setAttribute('aria-label','Zadáno '+pin.length+' ze 4')}
function klavesa(k){if(zamek||!vyb||!$('.pk-kl',box))return;casovac(30000);
  if(k==='C')pin='';else if(k==='⌫')pin=pin.slice(0,-1);else if(pin.length<4)pin+=k;
  tecky();var er=$('.pk-err',box);if(er&&pin.length)er.hidden=true;
  if(pin.length===4)pichni({})}
document.addEventListener('keydown',function(e){if(!$('.pk-kl',box))return;if(/^\d$/.test(e.key))klavesa(e.key);else if(e.key==='Backspace')klavesa('⌫');else if(e.key==='Escape')jmena()});

function pichni(x){if(zamek)return;zamek=true;var u=vyb;
  req('doch_pichni',Object.assign({uid:u.id,pin:pin},x)).then(function(d){zamek=false;
    if(d.potreba==='volba')return volba(u,d);
    if(d.potreba==='brzy')return brzy(u,d);
    if(d.potreba==='zapomenuto')return zapomenuto(u,d.smena);
    hotovo(u,d)}).catch(function(e){zamek=false;
    if(e.kod===401){var z=e.d&&e.d.zbyva;pinObr(u,'Špatný PIN.'+(z!=null?' Zbývá '+z+' '+(z===1?'pokus':z<5&&z>1?'pokusy':'pokusů')+', pak se zadávání na 5 minut zablokuje.':''));var w=$('.pk-dots',box);if(w){w.classList.add('chyba');setTimeout(function(){w.classList.remove('chyba')},500)}return}
    if(e.kod===423){zprava('Zablokováno',e.message,'err');return}
    zprava('Nepodařilo se',e.message,'err')})}

/* ---------- v práci: Pauza / Odchod ---------- */
function volba(u,d){casovac(30000);
  box.innerHTML='<div class="pk-msg"><p>'+esc(u.jmeno)+' · v práci od '+esc(d.od)+'</p><h1>Co chcete udělat?</h1><div class="pk-vol"><button type="button" class="pk-vb pa" data-a="pauza">Pauza<small>oběd, přestávka</small></button><button type="button" class="pk-vb od" data-a="odchod">Odchod<small>konec směny</small></button></div><button type="button" class="pk-b gh" data-zpet>Zrušit</button></div>';
  box.onclick=function(e){var t=e.target.closest('button');if(!t)return;if(t.hasAttribute('data-zpet'))return jmena();if(t.dataset.a)pichni({akce:t.dataset.a})}}

/* ---------- odchod hned po příchodu (dvojí ťuknutí) ---------- */
function brzy(u,d){casovac(20000);
  box.innerHTML='<div class="pk-msg"><p>'+esc(u.jmeno)+' · příchod jste píchli před chvílí ('+esc(d.od)+')</p><h1>Opravdu odcházíte?</h1><div class="pk-vol"><button type="button" class="pk-vb pa" data-zpet>Ne, zůstávám<small>příchod platí</small></button><button type="button" class="pk-vb od" data-a="odchod">Ano, odchod<small>ukončit směnu</small></button></div></div>';
  box.onclick=function(e){var t=e.target.closest('button');if(!t)return;if(t.hasAttribute('data-zpet'))return zprava('Příchod '+d.od,'Zůstáváte v práci. Hezký den!','pr',u.jmeno);if(t.dataset.a)pichni({akce:'odchod'})}}

/* ---------- zapomenutý odchod ---------- */
function zapomenuto(u,s){casovac(60000);
  var p=s.prichod.split(':'),m0=(+p[0])*60+(+p[1]),m=Math.min(23*60,Math.ceil((m0+8*60)/15)*15);
  var kdy=s.vcera?'Včera':'Dne '+s.den.split('-').reverse().map(Number).slice(0,2).join('. ')+'.';
  var kresli=function(){$('#pkzc').textContent=Math.floor(m/60)+':'+pad(m%60)};
  box.innerHTML='<div class="pk-msg"><span class="pk-stit">Neukončeno – ke kontrole</span><h1>'+kdy+' jsi nepíchl(a) odchod.<br>V kolik jsi odešel/odešla?</h1><p>Příchod '+esc(s.prichod)+' · směna se sama uzavřela</p>'+
    '<div class="pk-step"><button type="button" data-d="-15" aria-label="O 15 minut dřív">−</button><b id="pkzc"></b><button type="button" data-d="15" aria-label="O 15 minut později">+</button></div>'+
    '<button type="button" class="pk-b pri" data-ok>Odeslat ke schválení a píchnout příchod</button><p class="pk-pozn">Čas schválí vedoucí. Dnešní příchod se zapíše hned.</p><button type="button" class="pk-b gh" data-zpet>Zrušit</button></div>';
  kresli();
  box.onclick=function(e){var t=e.target.closest('button');if(!t)return;casovac(60000);
    if(t.hasAttribute('data-zpet'))return jmena();
    if(t.dataset.d){m=Math.max(m0+15,Math.min(23*60+45,m+(+t.dataset.d)));return kresli()}
    if(t.hasAttribute('data-ok'))pichni({akce:'zapomenuto',cas:Math.floor(m/60)+':'+pad(m%60)})}}

/* ---------- potvrzení ---------- */
function hotovo(u,d){var T={prichod:['Příchod '+d.cas,d.doplneno?'Včerejší odchod '+d.doplneno+' jde ke schválení':'Hezký den!','pr'],
    odchod:['Odchod '+d.cas,'Dnes '+hm(d.min)+(d.pauza?' · pauza '+d.pauza+' min':''),'od'],
    pauza:['Pauza '+d.cas,'Po návratu ťukněte znovu na své jméno.','pa'],
    konecPauzy:['Konec pauzy '+d.cas,'Pauza '+d.pauza+' min · vítejte zpět','pr']}[d.akce]||['Hotovo','','pr'];
  zprava(T[0],T[1],T[2],u.jmeno);obnov()}
function zprava(h,p,cls,kdo){casovac(cls==='err'?5000:4000);vyb=null;
  box.innerHTML='<div class="pk-ok '+cls+'"><span class="pk-ic" aria-hidden="true">'+(cls==='err'?'!':'<svg viewBox="0 0 24 24" width="64" height="64" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>')+'</span><h1>'+esc(h)+'</h1><p>'+esc(p)+'</p>'+(kdo?'<small>'+esc(kdo)+'</small>':'')+'<button type="button" class="pk-b" data-zpet>Hotovo</button></div>';
  box.onclick=function(e){if(e.target.closest('[data-zpet]'))jmena()}}

/* jména a stavy se obnovují každých 30 s (kdyby někdo píchal z jiného zařízení) */
function obnov(){if(RT&&Date.now()-RTt>120000)RT=0;return req(kioskUrl()).then(function(d){D=d;if(!d.zarizeni)return povolit(d);if(!vyb&&$('.pk-g',box))jmena()}).catch(function(){})}
clearInterval(obnovT);obnovT=setInterval(obnov,30000);
nacti();
})();

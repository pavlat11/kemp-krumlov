/* =====================================================================
   Kemp Krumlov – PÍCHAČKA NA RECEPCI (/dochazka/)
   Ťuknout na jméno → 4místný PIN → systém sám pozná příchod / odchod.
   Zařízení musí jednou povolit správce (přihlásí se přímo tady).
   API: ../api/?a=doch_kiosk | doch_pichni | doch_parovat (+ login, logout)
   Úpravy docházky: na obrazovce PINu „Upravit moji docházku“ → po PINu vlastní
   směny za 31 dní; oprava / doplnění vznikne jen jako žádost, platí až po
   schválení správcem (doch_kiosk_moje | doch_kiosk_zadost | doch_kiosk_zadost_zrus).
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
var box=$('#pk'),D=null,vyb=null,pin='',zpetT=null,obnovT=null,zamek=false,RT=0,RTt=0,rezim='',UP=null;
/* rozpis: řazení (cas | profese | jmeno) a vybraná profese ('' = všechny, '-' = bez profese) – pamatuje se v zařízení */
var RRAZ='cas',RPRF='',RV='tyden',KM=0;try{RRAZ=localStorage.getItem('kk_pk_rraz')||'cas';RPRF=localStorage.getItem('kk_pk_rprf')||'';RV=localStorage.getItem('kk_pk_rv')==='kal'?'kal':'tyden'}catch(e){}
/* kalendář: měsíc KM (0 = tento) – od pondělí před 1. dnem, 6 týdnů */
var kalOd=function(){var t=new Date(),m=new Date(t.getFullYear(),t.getMonth()+KM,1),x=new Date(m);x.setDate(1-(m.getDay()+6)%7);return x};
/* týden rozpisu: 0 = od dneška, ±n = o n týdnů dál/zpět */
var kioskUrl=function(){if(RV==='kal'){var k=kalOd();return 'doch_kiosk&dny=42&od='+k.getFullYear()+'-'+pad(k.getMonth()+1)+'-'+pad(k.getDate())}if(!RT)return 'doch_kiosk';var x=new Date();x.setDate(x.getDate()+7*RT);return 'doch_kiosk&od='+x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate())};

function req(a,body){var o={method:body?'POST':'GET',credentials:'same-origin',headers:{'X-KK':'1'}};if(body){o.headers['Content-Type']='application/json';o.body=JSON.stringify(body)}
  return fetch(API+a,o).then(function(r){return r.json().catch(function(){return {}}).then(function(d){if(!r.ok){var e=new Error(d.chyba||('Server neodpověděl ('+r.status+').'));e.kod=r.status;e.d=d;throw e}return d})})}

/* hodiny */
function hodiny(){var d=new Date();$('#pkcas').textContent=d.getHours()+':'+pad(d.getMinutes());$('#pkden').textContent=DNY[d.getDay()]+' '+d.getDate()+'. '+MES[d.getMonth()]}
hodiny();setInterval(hodiny,5000);

/* po chvíli nečinnosti zpět na jména */
var HQ='',bezD=function(t){return String(t||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')};
function casovac(ms){clearTimeout(zpetT);if(ms)zpetT=setTimeout(function(){HQ='';jmena()},ms)}

function nacti(){return req(kioskUrl()).then(function(d){D=d;d._t=Date.now();if(!d.zarizeni)return povolit(d);if(!vyb)jmena()}).catch(function(x){box.innerHTML='<div class="pk-msg"><h1>Píchačka není dostupná</h1><p>'+esc(x.message)+'</p><button type="button" class="pk-b" data-znovu>Zkusit znovu</button></div>';box.onclick=function(e){if(e.target.closest('[data-znovu]'))nacti()}})}

/* ---------- zařízení ještě není povolené ---------- */
function povolit(d){$('#pkpod').textContent='Zařízení není povolené';
  box.innerHTML='<form class="pk-msg pk-pov" novalidate><h1>Píchačka na tomto zařízení</h1><p>Aby nešla otevřít odkudkoli z internetu, musí ji tady jednou povolit <b>správce</b> svým přihlášením. Zařízení si to pak zapamatuje.</p>'+
    (d.muzeParovat?'<p>Přihlášen(a): <b>'+esc(d.jmeno)+'</b></p>':'<label data-hl>Přihlašovací jméno<input name="u" autocomplete="username" autocapitalize="none"></label><label data-hl>Heslo<input name="p" type="password" autocomplete="current-password"></label>'+
      '<label data-kl style="display:none">Ověřovací kód z aplikace<small style="display:block;font-weight:400;opacity:.75">nebo záložní kód</small><input name="k" inputmode="numeric" autocomplete="one-time-code" autocapitalize="none" spellcheck="false"></label>')+
    '<label>Název zařízení<input name="n" value="Recepce"></label><p class="pk-err" role="alert" hidden></p><button class="pk-b pri">Povolit píchačku</button></form>'+
    (d.muzeParovat?'':zadostHtml(d.zadost));
  box.dataset.zst=zst(d);zadostKlik(d);
  /* instalace píchačky jako aplikace (../js/aplikace.js) – jen tady, kde je správce */
  if(window.KKA&&!KKA.spusteno()){box.insertAdjacentHTML('beforeend','<div class="pk-msg pk-app"><h2>Aplikace na plochu</h2><div data-app></div></div>');KKA.karta($('[data-app]',box),{tl:'pk-b',app:'dochazka',tlStah:'pk-b',text:'Píchačku si můžete na tomto zařízení nainstalovat jako aplikaci s ikonou <b>Docházka</b> – otevře se přes celou obrazovku bez adresního řádku.'})}
  var f=$('form',box),er=$('.pk-err',box),mfa=false;
  /* správce se zapnutým dvoufázovým ověřením: po hesle ještě kód z aplikace */
  var kodKrok=function(ano){mfa=ano;[].forEach.call(f.querySelectorAll('[data-hl]'),function(l){l.style.display=ano?'none':''});var k=f.querySelector('[data-kl]');if(k){k.style.display=ano?'':'none';if(ano){f.k.value='';f.k.focus()}}};
  f.onsubmit=function(e){e.preventDefault();er.hidden=true;var b=$('button',f);b.disabled=true;
    var krok=d.muzeParovat?Promise.resolve():mfa?req('login_kod',{kod:f.k.value.trim()}):req('login',{login:f.u.value.trim(),heslo:f.p.value}).then(function(r){if(r&&r.nastavit)throw new Error('Máte zapnuté dvoufázové ověření, ale ještě nenastavené. Přihlaste se nejdřív do administrace a nastavte ho.');if(r&&r.mfa){kodKrok(true);var x=new Error('');x.mfa=1;throw x}});
    krok.then(function(){return req('doch_parovat',{nazev:f.n.value.trim()})})
      /* správce se na recepčním PC hned zase odhlásí – píchačka přihlášení nepotřebuje */
      .then(function(){return req('logout',{}).catch(function(){})}).then(function(){$('#pkpod').textContent='Ťukněte na své jméno';nacti()})
      .catch(function(x){b.disabled=false;if(x.mfa)return;
        /* špatný kód: zkusit znovu bez odhlášení; vypršelo (401) → znovu jméno a heslo */
        if(mfa&&x.kod!==401&&x.kod!==403){er.textContent=x.message;er.hidden=false;f.k.select();return}
        if(mfa)kodKrok(false);
        er.textContent=x.kod===403&&!/vypnutý/.test(x.message)?'Píchačku smí povolit jen správce.':x.message;er.hidden=false;if(!d.muzeParovat)req('logout',{}).catch(function(){})})}}

/* ---------- žádost o povolení: kdo není správce, pošle žádost; správce ji povolí v administraci a píchačka se tu sama otevře ---------- */
function zst(d){return d.muzeParovat?'spr':d.zadost?d.zadost.stav:'-'}
function zadostHtml(z){
  if(z&&z.stav==='ceka')return '<div class="pk-msg pk-pov pk-zad" role="status"><h2>Žádost čeká na správce</h2><p>Odesláno '+esc(String(z.kdy||'').slice(8,10).replace(/^0/,'')+'. '+String(z.kdy||'').slice(5,7).replace(/^0/,'')+'. v '+String(z.kdy||'').slice(11,16))+' jako <b>'+esc(z.nazev||'')+'</b>. Jakmile ji správce povolí, píchačka se tady sama otevře.</p></div>';
  return '<div class="pk-msg pk-pov pk-zad">'+(z&&z.stav==='zamitnuto'?'<p class="pk-err">Správce minulou žádost zamítl. Můžete poslat novou.</p>':'')+
    '<h2>Nejste správce?</h2><p>Pošlete správci žádost. Uvidí ji v administraci mezi věcmi ke schválení a povolí ji jedním klikem.</p>'+
    '<button type="button" class="pk-b" data-zad>Požádat správce o povolení</button>'+
    '<form class="pk-zadf" novalidate hidden><label>Název zařízení<input name="zn" maxlength="60" placeholder="např. Recepce, mobil Jany"></label><label>Vaše jméno <small style="font-weight:400;opacity:.75">nepovinné</small><input name="zk" maxlength="60" autocomplete="name"></label>'+
    '<p class="pk-err" role="alert" hidden></p><button class="pk-b pri">Poslat žádost správci</button></form></div>'}
function zadostKlik(d){var b=$('[data-zad]',box);if(!b)return;var f=$('.pk-zadf',box),er=$('.pk-err',f);
  b.onclick=function(){b.hidden=true;f.hidden=false;f.zn.focus()};
  f.onsubmit=function(e){e.preventDefault();er.hidden=true;var t=$('button',f);t.disabled=true;
    req('doch_zar_zadost',{nazev:f.zn.value.trim(),kdo:f.zk.value.trim()}).then(function(){return req(kioskUrl())}).then(function(x){D=x;povolit(x)})
      .catch(function(x){t.disabled=false;er.textContent=x.message;er.hidden=false})}}

/* ---------- výběr jména ---------- */
function jmena(){vyb=null;pin='';rezim='';UP=null;casovac(0);$('#pkpod').textContent='Ťukněte na své jméno';if(!D||!D.zarizeni)return;
  var L=D.lide,P=D.plan||[],dn=D.dnes||'',U={};L.forEach(function(u){U[u.id]=u});
  var PD=D.planDnes||P;var dnesP=function(u){return PD.filter(function(p){return p.den===dn&&p.uid===u.id})};
  /* v práci: pruh průběhu směny (od příchodu do konce směny) a pod ním do kdy / končí za / přes čas */
  var mnT=function(t){var a=String(t||'0:0').split(':');return +a[0]*60+(+a[1]||0)};
  var osa=function(u,pp,pst){var a=mnT(u.od),t=a+Math.max(0,Math.round(u.min||0)),p=pp.filter(function(q){var o=mnT(q.od),c=mnT(q.do);if(c<=o)c+=1440;return a>=o-180&&a<c})[0]||pp[0],bez=!p,c;
    /* bez směny v rozpisu (příchod mimo plán) se pruh počítá na běžných 8 h */
    if(bez){c=a+480}else{c=mnT(p.do);if(c<=mnT(p.od))c+=1440}
    var zb=c-t,po=Math.max(0,Math.min(100,Math.round((t-a)/Math.max(1,c-a)*100)));
    var pl=bez?'bez směny v rozpisu':(pst?'':'směna ')+p.od+'–'+p.do,tx=zb<0?(bez?'přes 8 h o ':'přes čas ')+hm(-zb):zb<=60?(bez?'8 h za ':'končí za ')+Math.max(0,zb)+' min':pl;
    return '<span class="pk-osa'+(zb<0?' w':'')+'" data-osa="'+a+','+t+','+c+'"'+(bez?' data-bez="1"':'')+' data-pl="'+esc(pl)+'"><i style="width:'+po+'%"></i></span><small class="pk-sm'+(pst?' pk-smr':'')+'">'+(pst||'')+'<span data-osat>'+esc(tx)+'</span></small>'};
  var tl=function(u){var i=L.indexOf(u),pp=dnesP(u),sm=pp.map(function(p){return p.od+'–'+p.do}).join(', ');
    /* karta: jméno na jeden řádek, pod ním stav (v práci: od kdy + jak dlouho tučně), pod tím směna */
    var st=u.blok?esc('zablokováno do '+u.blok):u.stav==='prace'?'od '+esc(u.od)+' <span class="pk-dl" data-min="'+Math.round(u.min||0)+'">'+esc(hm(u.min))+'</span>':u.stav==='pauza'?esc('pauza od '+u.pauzaOd):sm?esc('směna '+sm):'dnes bez směny';
    var jn=u.jmeno,PMt={};(D.profese||[]).forEach(function(x){PMt[x.id]=x});
    /* štítek provozu podle dnešní směny (u víc směn s různou profesí všechny) */
    var pfs={},pst='';pp.forEach(function(p){var x=PMt[p.profese];if(x&&!pfs[x.id]){pfs[x.id]=1;pst+='<em class="pk-pf" style="--pc:'+esc(x.barva||'#8a948e')+'">'+esc(x.nazev)+'</em>'}});
    return '<button type="button" class="pk-t '+u.stav+'" data-i="'+i+'" data-n="'+esc(bezD(u.jmeno))+'" title="'+esc(jn)+'">'+avatar(u,'pk-av')+'<span class="pk-tx"><b>'+esc(jn)+'</b><small class="pk-ss"><i></i><span>'+st+'</span></small>'+((u.stav==='prace'||u.stav==='pauza')?osa(u,pp,pst):(pst?'<span class="pk-pfs">'+pst+'</span>':''))+'</span></button>'};
  var G=[['V práci','pr',L.filter(function(u){return u.stav==='prace'||u.stav==='pauza'})],['Dnes má směnu','sm',L.filter(function(u){return u.stav==='mimo'&&dnesP(u).length})],['Ostatní','ost',L.filter(function(u){return u.stav==='mimo'&&!dnesP(u).length})]];
  var skup=G.filter(function(g){return g[2].length||g[1]==='pr'}).map(function(g){return '<section class="pk-sk '+g[1]+'"><h2>'+g[0]+' <span>'+g[2].length+'</span></h2>'+(g[2].length?'<div class="pk-g">'+g[2].map(tl).join('')+'</div>':'<p class="pk-sk0">Zatím nikdo nepíchl příchod.</p>')+'</section>'}).join('');
  /* rozpis na 7 dní: tabulka lidé × dny jako „kříž“ – hlavička s dny i sloupec se jmény zůstávají při posouvání na místě.
     Přepínače: řazení (čas / profese / jméno) a výběr profese; volba se pamatuje v zařízení. */
  var PRF0=D.profese||[],PM0={};PRF0.forEach(function(x){PM0[x.id]=x});if(RPRF&&RPRF!=='-'&&!PM0[RPRF])RPRF='';
  var vSeg='<div class="pk-rp" role="group" aria-label="Zobrazení"><span>Zobrazit:</span><button type="button" data-rv="tyden" aria-pressed="'+(RV==='tyden')+'">Týden</button><button type="button" data-rv="kal" aria-pressed="'+(RV==='kal')+'">Kalendář</button></div>';
  var prfSeg=(PRF0.length&&P.some(function(p){return p.profese})?'<div class="pk-rp" role="group" aria-label="Profese"><button type="button" data-rprf="" aria-pressed="'+!RPRF+'">Všechny</button>'+PRF0.filter(function(x){return P.some(function(p){return p.profese===x.id})}).map(function(x){return '<button type="button" data-rprf="'+esc(x.id)+'" style="--pc:'+esc(x.barva)+'" aria-pressed="'+(RPRF===x.id)+'">'+esc(x.nazev)+'</button>'}).join('')+'</div>':'');
  var roz='';
  if(RV==='kal'){var k0=kalOd(),MS=['leden','únor','březen','duben','květen','červen','červenec','srpen','září','říjen','listopad','prosinec'],tm=new Date(),mm=new Date(tm.getFullYear(),tm.getMonth()+KM,1);
    var mnk=function(t){var a=t.split(':');return +a[0]*60+(+a[1])},krk=function(t){return t.replace(/:00$/,'')};
    var jmk=function(j){var a=String(j||'').split(/\s+/);return a.length>1?a[0]+' '+a[a.length-1].charAt(0)+'.':a[0]};
    var UI={};L.forEach(function(u){UI[u.id]=u});
    var PK=P.filter(function(p){return UI[p.uid]&&(!RPRF||(RPRF==='-'?!p.profese:p.profese===RPRF))}),KD={};PK.forEach(function(p){(KD[p.den]=KD[p.den]||[]).push(p)});
    var cel='';for(var j=0;j<42;j++){var x2=new Date(k0);x2.setDate(k0.getDate()+j);var s2=x2.getFullYear()+'-'+pad(x2.getMonth()+1)+'-'+pad(x2.getDate()),Q=(KD[s2]||[]).sort(function(a,c){return mnk(a.od)-mnk(c.od)});
      var nl={};Q.forEach(function(p){nl[p.uid]=1});var nn=Object.keys(nl).length;
      cel+='<div class="pk-kd'+(x2.getMonth()!==mm.getMonth()?' mimo':'')+(x2.getDay()%6===0?' we':'')+(s2===dn?' dn':'')+'"><div class="pk-kdh"><b>'+x2.getDate()+'.</b>'+(s2===dn?'<em>Dnes</em>':'')+'<span>'+(nn?nn+' '+(nn===1?'člověk':nn<5?'lidé':'lidí'):'')+'</span></div>'+
        Q.map(function(p){var px=PM0[p.profese];return '<div class="pk-kp"'+(px?' style="--pc:'+esc(px.barva)+'"':'')+'><i>'+krk(p.od)+'–'+krk(p.do)+'</i><b>'+esc(jmk(UI[p.uid].jmeno))+'</b></div>'}).join('')+'</div>'}
    roz='<section class="pk-roz pk-kal" aria-label="Kalendář směn"><div class="pk-rh"><h2>Kdo kdy přijde</h2><div class="pk-rn"><button type="button" class="pk-rb" data-km="-1" aria-label="Předchozí měsíc"'+(KM<=-2?' disabled':'')+'>‹</button><b>'+MS[mm.getMonth()]+' '+mm.getFullYear()+'</b><button type="button" class="pk-rb" data-km="1" aria-label="Další měsíc"'+(KM>=2?' disabled':'')+'>›</button>'+(KM?'<button type="button" class="pk-rb t" data-km="0">Tento měsíc</button>':'')+'</div></div>'+
      '<div class="pk-rpw">'+prfSeg+vSeg+'</div><div class="pk-kw"><div class="pk-kh">'+['po','út','st','čt','pá','so','ne'].map(function(x){return '<span>'+x+'</span>'}).join('')+'</div><div class="pk-kg">'+cel+'</div></div></section>'}
  else if(P.length||RT){var d0=new Date((D.planOd||dn)+'T12:00:00'),dk=['ne','po','út','st','čt','pá','so'],DN=[];
    for(var i=0;i<7;i++){var x=new Date(d0);x.setDate(d0.getDate()+i);DN.push({s:x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate()),x:x,i:i})}
    var kr=function(t){return t.replace(/:00$/,'')},zx=new Date(dn+'T12:00:00');zx.setDate(zx.getDate()+1);var zit=zx.getFullYear()+'-'+pad(zx.getMonth()+1)+'-'+pad(zx.getDate());
    var PRF=D.profese||[],PM={};PRF.forEach(function(x){PM[x.id]=x});
    if(RPRF&&RPRF!=='-'&&!PM[RPRF])RPRF='';
    var PF=P.filter(function(p){return !RPRF||(RPRF==='-'?!p.profese:p.profese===RPRF)});
    var mn=function(t){var a=t.split(':');return +a[0]*60+(+a[1])};
    var prvni=function(u,Q){var q=Q.filter(function(p){return p.uid===u.id}).sort(function(x,y){return x.den.localeCompare(y.den)||mn(x.od)-mn(y.od)})[0];return q?q.den+pad(Math.floor(mn(q.od)/60))+pad(mn(q.od)%60):'9'};
    var jm=function(u){return u.jmeno};
    var razen=function(A,Q){return A.slice().sort(function(a,c){return RRAZ==='jmeno'?jm(a).localeCompare(jm(c),'cs'):prvni(a,Q).localeCompare(prvni(c,Q))||jm(a).localeCompare(jm(c),'cs')})};
    var radek=function(u,Q,bezPrf){return '<tr'+(u.stav==='prace'?' class="pr"':'')+'><th scope="row"><span class="pk-rj">'+avatar(u,'pk-av sm')+'<span>'+esc(jm(u))+'</span></span></th>'+DN.map(function(d){var S=Q.filter(function(p){return p.uid===u.id&&p.den===d.s}).sort(function(x,y){return mn(x.od)-mn(y.od)});
        return '<td class="'+(d.s===dn?'dn':'')+(d.x.getDay()%6===0?' we':'')+'">'+S.map(function(p){var px=PM[p.profese];return '<span class="pk-ch'+(px?' p':'')+'"'+(px?' style="--pc:'+esc(px.barva)+'"':'')+'><b>'+kr(p.od)+'–'+kr(p.do)+'</b>'+(px&&!bezPrf?'<small>'+esc(px.nazev)+'</small>':'')+(p.pozn?'<small>'+esc(p.pozn)+'</small>':'')+'</span>'}).join('')+'</td>'}).join('')+'</tr>'};
    var telo='',lid=0;
    if(RRAZ==='profese'){lid=L.filter(function(u){return PF.some(function(p){return p.uid===u.id})}).length;var K=PRF.map(function(x){return x.id});if(PF.some(function(p){return !p.profese}))K.push('');
      K.forEach(function(k){var Q=PF.filter(function(p){return (p.profese||'')===k});if(!Q.length)return;var px=PM[k];
        var U=razen(L.filter(function(u){return Q.some(function(p){return p.uid===u.id})}),Q);
        telo+='<tr class="pk-rg"><th scope="rowgroup"><span class="pk-rgn"'+(px?' style="--pc:'+esc(px.barva)+'"':'')+'>'+(px?esc(px.nazev):'Bez profese')+'</span></th><td colspan="7"></td></tr>'+U.map(function(u){return radek(u,Q,true)}).join('')})}
    else{var U=razen(L.filter(function(u){return PF.some(function(p){return p.uid===u.id})}),PF);lid=U.length;telo=U.map(function(u){return radek(u,PF,false)}).join('')}
    var prep=prfSeg+
      vSeg+'<div class="pk-rp pk-rs" role="group" aria-label="Řazení"><span>Řadit:</span>'+[['cas','Podle času'],['profese','Podle profese'],['jmeno','Podle jména']].map(function(r){return '<button type="button" data-rraz="'+r[0]+'" aria-pressed="'+(RRAZ===r[0])+'">'+r[1]+'</button>'}).join('')+'</div>';
    roz='<section class="pk-roz" aria-label="Rozpis směn"><div class="pk-rh"><h2>Rozpis směn</h2><div class="pk-rn"><button type="button" class="pk-rb" data-rt="-1" aria-label="Předchozí týden"'+(RT<=-2?' disabled':'')+'>‹</button><b>'+(RT===0?'Dalších 7 dní':DN[0].x.getDate()+'. '+(DN[0].x.getMonth()+1)+'. – '+DN[6].x.getDate()+'. '+(DN[6].x.getMonth()+1)+'.')+'</b><button type="button" class="pk-rb" data-rt="1" aria-label="Další týden"'+(RT>=9?' disabled':'')+'>›</button>'+(RT?'<button type="button" class="pk-rb t" data-rt="0">Dnes</button>':'')+'</div></div>'+
      '<div class="pk-rpw">'+prep+'</div>'+
      '<div class="pk-rw"><table><thead><tr><th scope="col" class="pk-rk">'+lid+' '+(lid===1?'člověk':lid>1&&lid<5?'lidé':'lidí')+'</th>'+DN.map(function(d){return '<th scope="col" class="'+(d.s===dn?'dn':'')+(d.x.getDay()%6===0?' we':'')+'"><b>'+(d.s===dn?'Dnes':d.s===zit?'Zítra':dk[d.x.getDay()])+'</b><small>'+d.x.getDate()+'. '+(d.x.getMonth()+1)+'.</small></th>'}).join('')+'</tr></thead><tbody>'+
      (telo||'<tr><td colspan="8" class="pk-r0">'+(P.length?'Pro vybranou profesi tento týden nic.':'Na tento týden zatím není nic naplánováno.')+'</td></tr>')+'</tbody><tfoot><tr><th scope="row">Lidí na směně</th>'+DN.map(function(d){var n={};PF.forEach(function(p){if(p.den===d.s)n[p.uid]=1});return '<td class="'+(d.s===dn?'dn':'')+'">'+Object.keys(n).length+'</td>'}).join('')+'</tr></tfoot></table></div></section>'}
  var rw0=$('.pk-rw',box),rsl=rw0?rw0.scrollLeft:0,rst=rw0?rw0.scrollTop:0;
  var hqH='<div class="pk-hq" role="search"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><label class="sr" for="pkq">Hledat jméno</label><input id="pkq" type="search" placeholder="Hledat jméno…" autocomplete="off" enterkeyhint="search" value="'+esc(HQ)+'"><button type="button" class="pk-hqx" data-hqx aria-label="Vymazat hledání"'+(HQ?'':' hidden')+'>&times;</button></div><p class="pk-hq0" hidden>Nikdo takový tu není.</p>';
  box.innerHTML=L.length?'<div class="pk-lay"><div class="pk-lc">'+(L.length>6?hqH:'')+skup+'</div>'+roz+'</div>':
    '<div class="pk-msg"><h1>Nikdo neeviduje docházku</h1><p>Správce ji zapne u lidí v administraci: Nastavení → Docházka.</p></div>';
  var rw1=$('.pk-rw',box);if(rw1){rw1.scrollLeft=rsl;rw1.scrollTop=rst}
  var qi=$('#pkq',box);
  if(qi){var qx=$('[data-hqx]',box),filtr=function(){HQ=qi.value;var sl=bezD(HQ).trim().split(/\s+/).filter(Boolean),n=0;
      [].forEach.call(box.querySelectorAll('.pk-t'),function(t){var ok=sl.every(function(w){return t.dataset.n.indexOf(w)>=0});t.hidden=!ok;if(ok)n++});
      [].forEach.call(box.querySelectorAll('.pk-sk'),function(g){var T=g.querySelectorAll('.pk-t'),v=[].filter.call(T,function(t){return !t.hidden}).length,c=g.querySelector('h2 span'),z=g.querySelector('.pk-sk0');
        if(c)c.textContent=sl.length?v:T.length;if(z)z.hidden=!!sl.length;g.hidden=!!sl.length&&!v});
      var z0=$('.pk-hq0',box);if(z0)z0.hidden=!(sl.length&&!n);if(qx)qx.hidden=!HQ;casovac(60000)};
    qi.addEventListener('input',filtr);qi.addEventListener('keydown',function(e){if(e.key==='Escape'){qi.value='';filtr()}if(e.key==='Enter'){var v=[].filter.call(box.querySelectorAll('.pk-t'),function(t){return !t.hidden});if(v.length===1)v[0].click();qi.blur()}});
    if(HQ)filtr()}
  box.onclick=function(e){if(e.target.closest('[data-hqx]')){var q2=$('#pkq',box);q2.value='';q2.dispatchEvent(new Event('input'));q2.focus();return}
    var rv=e.target.closest('[data-rv],[data-km]');if(rv){if(rv.dataset.rv){RV=rv.dataset.rv;try{localStorage.setItem('kk_pk_rv',RV)}catch(x){}}else{var km=+rv.dataset.km;KM=km?Math.max(-2,Math.min(2,KM+km)):0}RTt=Date.now();rv.disabled=true;req(kioskUrl()).then(function(d){D=d;d._t=Date.now();jmena()}).catch(function(){rv.disabled=false});return}
    var rr=e.target.closest('[data-rraz],[data-rprf]');if(rr){if(rr.dataset.rraz)RRAZ=rr.dataset.rraz;else RPRF=rr.dataset.rprf;try{localStorage.setItem('kk_pk_rraz',RRAZ);localStorage.setItem('kk_pk_rprf',RPRF)}catch(x){}casovac(0);return jmena()}
    var r=e.target.closest('[data-rt]');if(r){var n=+r.dataset.rt;RT=n?Math.max(-2,Math.min(9,RT+n)):0;RTt=Date.now();r.disabled=true;req(kioskUrl()).then(function(d){D=d;d._t=Date.now();jmena();var s=$('.pk-roz',box);if(s)s.scrollIntoView({block:'nearest'})}).catch(function(){r.disabled=false});return}
    var t=e.target.closest('[data-i]');if(t)pinObr(D.lide[+t.dataset.i])}}

/* ---------- PIN ---------- */
function pinObr(u,hlaska,rz){HQ='';if(u.bezPinu)return zprava('Nemáte nastavený PIN',u.jmeno+' zatím nemá PIN pro píchačku. Požádejte správce – nastaví ho v administraci (Uživatelé → Docházka).','err',u.jmeno);vyb=u;pin='';rezim=rz||'';casovac(30000);$('#pkpod').textContent=u.jmeno;
  box.innerHTML='<div class="pk-pin'+(rezim?' upr':'')+'"><div class="pk-pl"><button type="button" class="pk-b gh" data-zpet>← Zpět na jména</button>'+avatar(u,'pk-av xl')+'<h1>'+esc(u.jmeno)+'</h1>'+(rezim?'<span class="pk-stit">Moje docházka</span><p>Zadejte PIN – ukážou se vaše směny, volno a změna PINu. Úpravy schvaluje správce.</p>':'<p>Zadejte svůj 4místný PIN</p>')+'<div class="pk-dots" aria-label="Zadáno 0 ze 4"><i></i><i></i><i></i><i></i></div><p class="pk-err" role="alert"'+(hlaska?'':' hidden')+'>'+esc(hlaska||'')+'</p>'+
    ''+'</div>'+
    '<div class="pk-kl">'+['1','2','3','4','5','6','7','8','9','C','0','⌫'].map(function(k){return '<button type="button" data-k="'+k+'"'+(k==='C'?' aria-label="Smazat vše"':k==='⌫'?' aria-label="Smazat číslici"':'')+'>'+k+'</button>'}).join('')+'</div></div>';
  box.onclick=function(e){var t=e.target.closest('button');if(!t)return;if(t.hasAttribute('data-zpet'))return jmena();if(t.dataset.k)klavesa(t.dataset.k)}}
function tecky(){var d=box.querySelectorAll('.pk-dots i');[].forEach.call(d,function(x,i){x.className=i<pin.length?'on':''});var w=$('.pk-dots',box);if(w)w.setAttribute('aria-label','Zadáno '+pin.length+' ze 4')}
function klavesa(k){if(zamek||!vyb||!$('.pk-kl',box))return;casovac(30000);
  if(k==='C')pin='';else if(k==='⌫')pin=pin.slice(0,-1);else if(pin.length<4)pin+=k;
  tecky();var er=$('.pk-err',box);if(er&&pin.length)er.hidden=true;
  if(pin.length===4){if(rezim==='uprava')moje();else pichni({})}}
document.addEventListener('keydown',function(e){if(!$('.pk-kl',box)||$('.pk-pz',box))return;if(/^\d$/.test(e.key))klavesa(e.key);else if(e.key==='Backspace')klavesa('⌫');else if(e.key==='Escape')jmena()});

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
  box.innerHTML='<div class="pk-msg"><p>'+esc(u.jmeno)+' · v práci od '+esc(d.od)+'</p><h1>Co chcete udělat?</h1><div class="pk-vol"><button type="button" class="pk-vb pa" data-a="pauza">Pauza<small>oběd, přestávka</small></button><button type="button" class="pk-vb od" data-a="odchod">Odchod<small>konec směny</small></button></div><button type="button" class="pk-b gh pk-upb" data-moje>✎ Moje docházka, volno a PIN</button><button type="button" class="pk-b gh" data-zpet>Zrušit</button></div>';
  box.onclick=function(e){var t=e.target.closest('button');if(!t)return;if(t.hasAttribute('data-zpet'))return jmena();if(t.hasAttribute('data-moje'))return moje();if(t.dataset.a)pichni({akce:t.dataset.a})}}

/* ---------- odchod hned po příchodu (dvojí ťuknutí) ---------- */
function brzy(u,d){casovac(20000);
  box.innerHTML='<div class="pk-msg"><p>'+esc(u.jmeno)+' · příchod jste píchli před chvílí ('+esc(d.od)+')</p><h1>Opravdu odcházíte?</h1><div class="pk-vol"><button type="button" class="pk-vb pa" data-zpet>Ne, zůstávám<small>příchod platí</small></button><button type="button" class="pk-vb od" data-a="odchod">Ano, odchod<small>ukončit směnu</small></button></div><button type="button" class="pk-b gh pk-upb" data-moje>✎ Moje docházka, volno a PIN</button></div>';
  box.onclick=function(e){var t=e.target.closest('button');if(!t)return;if(t.hasAttribute('data-zpet'))return zprava('Příchod '+d.od,'Zůstáváte v práci. Hezký den!','pr',u.jmeno);if(t.hasAttribute('data-moje'))return moje();if(t.dataset.a)pichni({akce:'odchod'})}}

/* ---------- zapomenutý odchod ---------- */
function zapomenuto(u,s){casovac(60000);
  var p=s.prichod.split(':'),m0=(+p[0])*60+(+p[1]),nv=s.navrh?s.navrh.split(':'):null,m=nv&&(+nv[0])*60+(+nv[1])>m0?(+nv[0])*60+(+nv[1]):Math.min(23*60,Math.ceil((m0+8*60)/15)*15);
  var kdy=s.vcera?'Včera':'Dne '+s.den.split('-').reverse().map(Number).slice(0,2).join('. ')+'.';
  var kresli=function(){$('#pkzc').textContent=Math.floor(m/60)+':'+pad(m%60)};
  box.innerHTML='<div class="pk-msg"><span class="pk-stit">Neukončeno – ke kontrole</span><h1>'+kdy+' jsi nepíchl(a) odchod.<br>V kolik jsi odešel/odešla?</h1><p>Příchod '+esc(s.prichod)+(s.navrh?' · podle rozpisu měla směna skončit v '+esc(s.navrh):' · směna se sama uzavřela')+'</p>'+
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
  zprava(T[0],T[1],T[2],u.jmeno,u);obnov()}
function zprava(h,p,cls,kdo,mj){casovac(cls==='err'?5000:mj?10000:4000);vyb=mj||null;
  box.innerHTML='<div class="pk-ok '+cls+'"><span class="pk-ic" aria-hidden="true">'+(cls==='err'?'!':'<svg viewBox="0 0 24 24" width="64" height="64" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>')+'</span><h1>'+esc(h)+'</h1><p>'+esc(p)+'</p>'+(kdo?'<small>'+esc(kdo)+'</small>':'')+'<button type="button" class="pk-b" data-zpet>Hotovo</button>'+(mj?'<button type="button" class="pk-b gh pk-upb" data-moje>✎ Moje docházka, volno a PIN</button>':'')+'</div>';
  box.onclick=function(e){if(e.target.closest('[data-moje]'))return moje();if(e.target.closest('[data-zpet]'))jmena()}}

/* =====================================================================
   ÚPRAVY DOCHÁZKY (po PINu) – nic se nemění hned, vznikne žádost pro správce
   ===================================================================== */
var DNK=['ne','po','út','st','čt','pá','so'];
var dtD=function(s){return new Date(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10))};
var denT=function(s){var d=dtD(s);return DNK[d.getDay()]+' '+d.getDate()+'. '+(d.getMonth()+1)+'.'};
var casT=function(s){return s?String(+s.slice(11,13))+':'+s.slice(14,16):''};
var hmK=function(m){m=Math.max(0,Math.round(m||0));return Math.floor(m/60)+' h '+pad(m%60)};
var useky=function(p,o){return casT(p)+' – '+(o?casT(o)+(o.slice(0,10)!==p.slice(0,10)?' ('+denT(o)+')':''):'…')};
var ZST={ceka:['ceka','Čeká na schválení'],schvaleno:['ok','Schváleno'],zamitnuto:['ne','Zamítnuto'],zruseno:['zr','Staženo']};
var DUVODY=['Zapomněl(a) jsem píchnout příchod','Zapomněl(a) jsem píchnout odchod','Píchl(a) jsem špatně','Práce mimo recepci'];
function upChyba(x,u){if(x.kod===401){var z=x.d&&x.d.zbyva;return pinObr(u,'Špatný PIN.'+(z!=null?' Zbývá '+z+' '+(z===1?'pokus':z<5&&z>1?'pokusy':'pokusů')+'.':''),'uprava')}
  if(x.kod===423)return zprava('Zablokováno',x.message,'err');return null}
function moje(hl){if(zamek)return;zamek=true;var u=vyb;
  req('doch_kiosk_moje',{uid:u.id,pin:pin}).then(function(d){zamek=false;UP=d;prehledUprav(u,hl)}).catch(function(x){zamek=false;if(upChyba(x,u)!==null)return;zprava('Nepodařilo se',x.message,'err')})}
function zadostRadek(z){var st=ZST[z.stav]||['',z.stav];
  return '<li class="pk-zd '+st[0]+'"><div><span class="pk-zs">'+st[1]+'</span><b>'+(z.typ==='nova'?'Doplnit směnu':'Oprava směny')+' · '+denT(z.navrh.prichod)+'</b>'+
    (z.puvodni?'<span class="pk-zc"><s>'+useky(z.puvodni.prichod,z.puvodni.odchod)+'</s> → <b>'+useky(z.navrh.prichod,z.navrh.odchod||z.puvodni.odchod)+'</b></span>':'<span class="pk-zc"><b>'+useky(z.navrh.prichod,z.navrh.odchod)+'</b>'+(z.navrh.min!=null?' · '+hmK(z.navrh.min):'')+'</span>')+
    (z.duvod?'<small>„'+esc(z.duvod)+'“</small>':'')+(z.stav!=='ceka'&&z.odpoved?'<small class="pk-zo">'+(z.stav==='zamitnuto'||z.stav==='schvaleno'?'Správce: ':'')+esc(z.odpoved)+'</small>':'')+'</div>'+
    (z.stav==='ceka'?'<button type="button" class="pk-b gh sm" data-zrus="'+z.id+'">Stáhnout</button>':'')+'</li>'}
/* pruh průběhu běžící směny: uplynulo od příchodu, zbývá do konce směny z rozpisu (bez směny v rozpisu se počítá 8 h) */
var dobaK=function(m){m=Math.max(0,Math.round(m));return m>=60?Math.floor(m/60)+' h'+(m%60?' '+pad(m%60):''):m+' min'};
var prgIn=function(t0,t1,kd){var n=Date.now(),up=Math.floor((n-t0)/6e4),bez=t1==null;if(bez)t1=t0+8*36e5;
  var zb=Math.ceil((t1-n)/6e4),po=Math.max(0,Math.min(100,Math.round((n-t0)/Math.max(1,t1-t0)*100)));
  return '<span class="pk-pb'+(zb<0?' w':'')+'" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+po+'" aria-label="Průběh směny"><i style="width:'+po+'%"></i></span>'+
    '<div class="pk-pt"><span>Uplynulo <b>'+dobaK(up)+'</b></span><span'+(zb<0?' class="w"':'')+'>'+(bez?(zb<0?'Přes 8 h o <b>'+dobaK(-zb)+'</b>':'Do 8 h zbývá <b>'+dobaK(zb)+'</b>')+' · bez směny v rozpisu':(zb<0?'Přes čas <b>'+dobaK(-zb)+'</b>':'Zbývá <b>'+dobaK(zb)+'</b>')+(kd?' · konec '+esc(kd):''))+'</span></div>'};
var prgTik=0;
var prgHtml=function(t){if(!t||t.sek==null)return '';var n=Date.now(),t0=n-t.sek*1e3,t1=t.zbyva!=null?n+t.zbyva*1e3:null;
  if(!prgTik)prgTik=setInterval(function(){var L=document.querySelectorAll('.pk-prg');if(!L.length){clearInterval(prgTik);prgTik=0;return}
    [].forEach.call(L,function(x){x.innerHTML=prgIn(+x.dataset.t0,x.dataset.t1?+x.dataset.t1:null,x.dataset.kd)})},30000);
  return '<div class="pk-prg" data-t0="'+t0+'"'+(t1!=null?' data-t1="'+t1+'" data-kd="'+esc(t.planDo||'')+'"':'')+'><b class="pk-pw">V práci od '+esc(t.od)+'</b>'+prgIn(t0,t1,t.planDo)+'</div>'};
function prehledUprav(u,hl){var d=UP;casovac(90000);$('#pkpod').textContent=u.jmeno+' · úprava docházky';
  var ceka=d.zadosti.filter(function(z){return z.stav==='ceka'}),star=d.zadosti.filter(function(z){return z.stav!=='ceka'}).slice(0,8);
  box.innerHTML='<div class="pk-up"><div class="pk-uh"><div>'+avatar(u,'pk-av')+'<span><b>'+esc(u.jmeno)+'</b><small>Úprava docházky · každou změnu musí schválit správce, do hodin se započítá až potom</small></span></div>'+
    '<div class="pk-ua"><button type="button" class="pk-b" data-nova>+ Doplnit chybějící směnu</button><button type="button" class="pk-b" data-volno>Volno / nemůžu</button><button type="button" class="pk-b" data-vym>Výměna směn'+(nVym(d)?' <i class="pk-vn">'+nVym(d)+'</i>':'')+'</button><button type="button" class="pk-b" data-pinz>Změnit PIN</button><button type="button" class="pk-b pri" data-zpet>Hotovo</button></div></div>'+
    prgHtml(d.ted)+
    (hl?'<p class="pk-uok" role="status">'+esc(hl)+'</p>':'')+
    ((d.volno||[]).length?'<section class="pk-us"><h2>Moje volno</h2><ul class="pk-zl">'+d.volno.map(volnoRadek).join('')+'</ul></section>':'')+
    (ceka.length?'<section class="pk-us"><h2>Čeká na schválení <span>'+ceka.length+'</span></h2><ul class="pk-zl">'+ceka.map(zadostRadek).join('')+'</ul></section>':'')+
    '<section class="pk-us"><h2>Moje směny <small>posledních '+d.dny+' dní</small></h2>'+(d.zaznamy.length?'<ul class="pk-sl">'+d.zaznamy.map(function(r,i){
      var st=r.bezi?'v práci':r.stav==='ke_kontrole'?(r.odchod?'ke kontrole':'chybí odchod'):r.stav==='schvaleno'?'schváleno':'';
      return '<li'+(r.zadost?' class="ma"':'')+'><span class="pk-sd">'+denT(r.prichod)+'</span><span class="pk-sc"><b>'+useky(r.prichod,r.odchod)+'</b>'+(r.odchod?' · '+hmK(r.min):'')+(st?' <em>'+st+'</em>':'')+(r.zadost?' <em class="c">žádost čeká</em>':'')+'</span>'+
        '<button type="button" class="pk-b sm" data-opr="'+i+'">'+(r.zadost?'Změnit žádost':'Opravit')+'</button></li>'}).join('')+'</ul>':'<p class="pk-u0">Za posledních '+d.dny+' dní nemáte žádnou směnu. Chybějící směnu doplníte tlačítkem nahoře.</p>')+'</section>'+
    (star.length?'<section class="pk-us"><h2>Vyřízené žádosti</h2><ul class="pk-zl">'+star.map(zadostRadek).join('')+'</ul></section>':'')+'</div>';
  box.onclick=function(e){var t=e.target.closest('button');if(!t)return;casovac(90000);
    if(t.hasAttribute('data-zpet'))return jmena();
    if(t.hasAttribute('data-nova'))return formular(u,null);
    if(t.hasAttribute('data-volno'))return volnoForm(u);
    if(t.hasAttribute('data-vym'))return vymeny(u);
    if(t.hasAttribute('data-pinz'))return pinZmena(u,'',1);
    if(t.dataset.vzrus){if(t.dataset.jiste!=='1'){t.dataset.jiste='1';t.textContent='Opravdu zrušit?';t.classList.add('dan');return}
      if(zamek)return;zamek=true;t.disabled=true;
      req('doch_kiosk_volno_zrus',{uid:u.id,pin:pin,id:+t.dataset.vzrus}).then(function(x){zamek=false;UP=x;prehledUprav(u,'Volno je zrušené.')}).catch(function(x){zamek=false;t.disabled=false;if(upChyba(x,u)!==null)return;prehledUprav(u);var p=$('.pk-uh',box);if(p)p.insertAdjacentHTML('afterend','<p class="pk-err" role="alert">'+esc(x.message)+'</p>')});return}
    if(t.dataset.opr)return formular(u,d.zaznamy[+t.dataset.opr]);
    if(t.dataset.zrus){if(t.dataset.jiste!=='1'){t.dataset.jiste='1';t.textContent='Opravdu stáhnout?';t.classList.add('dan');return}
      if(zamek)return;zamek=true;t.disabled=true;
      req('doch_kiosk_zadost_zrus',{uid:u.id,pin:pin,id:+t.dataset.zrus}).then(function(x){zamek=false;UP=x;prehledUprav(u,'Žádost je stažená.')}).catch(function(x){zamek=false;t.disabled=false;if(upChyba(x,u)!==null)return;prehledUprav(u);var p=$('.pk-uh',box);if(p)p.insertAdjacentHTML('afterend','<p class="pk-err" role="alert">'+esc(x.message)+'</p>')})}}}
/* ---------- volno a nepřítomnost: dovolenou a „jiné“ schvaluje správce, nemoc a „nemůžu“ platí hned ---------- */
var VST={ceka:['ceka','Čeká na schválení'],schvaleno:['ok','Platí'],zamitnuto:['ne','Zamítnuto']};
var dnS=function(x){return x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate())};
function volnoRadek(v){var st=VST[v.stav]||['',v.stav];
  return '<li class="pk-zd '+st[0]+'"><div><span class="pk-zs">'+st[1]+'</span><b>'+esc(v.typNazev)+' · '+(v.od===v.do?denT(v.od):denT(v.od)+' – '+denT(v.do))+'</b>'+(v.pozn?'<small>„'+esc(v.pozn)+'“</small>':'')+(v.stav==='zamitnuto'&&v.odpoved?'<small class="pk-zo">Správce: '+esc(v.odpoved)+'</small>':'')+'</div>'+
    (v.stav!=='zamitnuto'&&v.do>=UP.dnes?'<button type="button" class="pk-b gh sm" data-vzrus="'+v.id+'">Zrušit</button>':'')+'</li>'}
function volnoForm(u){var d=UP;casovac(120000);var T=d.volnoTypy||{},H=d.volnoHned||[],typ='';
  var dnes=dtD(d.dnes),min=new Date(dnes);min.setDate(min.getDate()-7);
  box.innerHTML='<form class="pk-uf" novalidate><h1>Volno / nemůžu</h1><p class="pk-ut">Vedoucí ho uvidí v rozpisu směn. Dovolenou schvaluje správce, nemoc a „nemůžu“ platí hned.</p>'+
    '<fieldset><legend>Co to je</legend><div class="pk-uch pk-vt">'+Object.keys(T).map(function(k){return '<button type="button" data-vtyp="'+k+'">'+esc(T[k])+'<small>'+(H.indexOf(k)>=0?'platí hned':'schvaluje správce')+'</small></button>'}).join('')+'</div></fieldset>'+
    '<div class="pk-u2"><label>Od<input type="date" name="od" value="'+d.dnes+'" min="'+dnS(min)+'" required></label><label>Do (včetně)<input type="date" name="do" value="'+d.dnes+'" min="'+dnS(min)+'" required></label></div>'+
    '<label>Poznámka <small>(nepovinné)</small><input name="duv" maxlength="300" placeholder="např. jen dopoledne, svatba, lékař" autocomplete="off"></label>'+
    '<p class="pk-err" role="alert" hidden></p><div class="pk-ua"><button type="button" class="pk-b gh" data-zpet>Zrušit</button><button class="pk-b pri">Odeslat</button></div></form>';
  var f=$('form',box),er=$('.pk-err',box),chybaF=function(t){er.textContent=t;er.hidden=false};
  f.addEventListener('input',function(){casovac(120000);if(f.do.value<f.od.value)f.do.value=f.od.value});
  box.onclick=function(e){var t=e.target.closest('button');if(!t)return;casovac(120000);
    if(t.hasAttribute('data-zpet')){e.preventDefault();return prehledUprav(u)}
    if(t.dataset.vtyp){e.preventDefault();typ=t.dataset.vtyp;$$('[data-vtyp]',f).forEach(function(b){b.classList.toggle('on',b===t)});er.hidden=true}};
  f.onsubmit=function(e){e.preventDefault();er.hidden=true;
    if(!typ)return chybaF('Vyberte, co to je (dovolená, nemoc…).');if(!f.od.value||!f.do.value)return chybaF('Vyberte dny.');
    if(zamek)return;zamek=true;var b=$('.pk-b.pri',f);b.disabled=true;
    req('doch_kiosk_volno',{uid:u.id,pin:pin,typ:typ,od:f.od.value,do:f.do.value,pozn:f.duv.value.trim()}).then(function(x){zamek=false;UP=x;prehledUprav(u,H.indexOf(typ)>=0?'Zapsáno. Vedoucí to uvidí v rozpisu směn.':'Žádost o volno je odeslaná. Správce ji schválí v administraci.')})
      .catch(function(x){zamek=false;b.disabled=false;if(upChyba(x,u)!==null)return;chybaF(x.message)})}}

/* ---------- výměna směn: nabídnout svou směnu, vzít si cizí; platí až po schválení vedoucím ---------- */
var nVym=function(d){var x=d.vymeny||{};return (x.nabidky||[]).filter(function(v){return !v.prekazka}).length};
var smT=function(v){return denT(v.den)+' · '+v.od+' – '+v.do};
function vymeny(u,hl,chyba){var d=UP,X=d.vymeny||{smeny:[],nabidky:[],moje:[]};casovac(120000);
  var P=(X.moje||[]).filter(function(v){return v.komu===X.ja&&v.stav==='prevzato'}),H=(X.moje||[]).filter(function(v){return v.stav==='schvaleno'||v.stav==='zamitnuto'});
  var prf=function(v){return v.profeseNazev?'<em class="pk-vp" style="--pc:'+esc(v.barva||'#888')+'">'+esc(v.profeseNazev)+'</em>':''};
  box.innerHTML='<div class="pk-up"><div class="pk-uh"><div>'+avatar(u,'pk-av')+'<span><b>'+esc(u.jmeno)+'</b><small>Výměna směn · směna přejde na kolegu, až to schválí vedoucí</small></span></div>'+
    '<div class="pk-ua"><button type="button" class="pk-b pri" data-zpet>Zpět</button></div></div>'+
    (hl?'<p class="pk-uok" role="status">'+esc(hl)+'</p>':'')+(chyba?'<p class="pk-err" role="alert">'+esc(chyba)+'</p>':'')+
    '<section class="pk-us"><h2>Směny k převzetí <span>'+X.nabidky.length+'</span></h2>'+(X.nabidky.length||P.length?'<ul class="pk-zl">'+
      P.map(function(v){return '<li class="pk-zd ceka"><div><span class="pk-zs">Vezmete si ji – čeká na vedoucího</span><b>'+smT(v)+'</b>'+prf(v)+'<small>od: '+esc(v.jmeno)+'</small></div><button type="button" class="pk-b gh sm" data-vr="'+v.id+'">Vrátit</button></li>'}).join('')+
      X.nabidky.map(function(v){return '<li class="pk-zd'+(v.prekazka?' zr':'')+'"><div><b>'+smT(v)+'</b>'+prf(v)+'<small>nabízí '+esc(v.jmeno)+(v.pozn?' – „'+esc(v.pozn)+'“':'')+'</small>'+(v.prekazka?'<small class="pk-zo">'+esc(v.prekazka)+'</small>':'')+'</div>'+(v.prekazka?'':'<button type="button" class="pk-b sm" data-vp="'+v.id+'">Vezmu si ji</button>')+'</li>'}).join('')+'</ul>':'<p class="pk-u0">Teď nikdo žádnou směnu nenabízí.</p>')+'</section>'+
    '<section class="pk-us"><h2>Moje směny <small>na 14 dní</small></h2>'+(X.smeny.length?'<ul class="pk-zl">'+X.smeny.map(function(p){var v=p.vymena;
      return '<li class="pk-zd'+(v?' ceka':'')+'"><div>'+(v?'<span class="pk-zs">'+(v.stav==='prevzato'?'Převezme '+esc(v.komuJmeno)+' – čeká na vedoucího':'Nabízíte k výměně')+'</span>':'')+'<b>'+smT(p)+'</b>'+prf(p)+'</div>'+
        (v?'<button type="button" class="pk-b gh sm" data-vz="'+v.id+'">Stáhnout</button>':'<button type="button" class="pk-b sm" data-vn="'+p.id+'">Nabídnout</button>')+'</li>'}).join('')+'</ul>':'<p class="pk-u0">Na 14 dní nemáte žádnou směnu.</p>')+'</section>'+
    (H.length?'<section class="pk-us"><h2>Vyřízené výměny</h2><ul class="pk-zl">'+H.map(function(v){var moje=v.uid===X.ja;return '<li class="pk-zd '+(v.stav==='schvaleno'?'ok':'ne')+'"><div><span class="pk-zs">'+(v.stav==='schvaleno'?'Schváleno':'Zamítnuto')+'</span><b>'+smT(v)+'</b><small>'+(moje?'převzal(a) '+esc(v.komuJmeno||''):'od '+esc(v.jmeno))+'</small></div></li>'}).join('')+'</ul></section>':'')+'</div>';
  box.onclick=function(e){var t=e.target.closest('button');if(!t)return;casovac(120000);
    if(t.hasAttribute('data-zpet'))return prehledUprav(u);
    var body=t.dataset.vn?{akce:'nabidni',plan:+t.dataset.vn}:t.dataset.vz?{akce:'zrus',id:+t.dataset.vz}:t.dataset.vp?{akce:'prevezmi',id:+t.dataset.vp}:t.dataset.vr?{akce:'vrat',id:+t.dataset.vr}:null;if(!body)return;
    if(t.dataset.jiste!=='1'){t.dataset.jiste='1';t.textContent={nabidni:'Opravdu nabídnout?',zrus:'Opravdu stáhnout?',prevezmi:'Opravdu vzít?',vrat:'Opravdu vrátit?'}[body.akce];t.classList.add(body.akce==='prevezmi'||body.akce==='nabidni'?'pri':'dan');
      /* nabídka: volitelná poznámka pro kolegy (uvidí ji u nabídky) */
      if(body.akce==='nabidni'){var dv=t.closest('li').querySelector('div');dv.insertAdjacentHTML('beforeend','<label class="pk-vpz">Poznámka pro kolegy <small>nepovinné</small><input maxlength="300" placeholder="např. proč měníte, co kdo dostane na oplátku"></label>');dv.querySelector('.pk-vpz input').focus()}
      return}
    if(body.akce==='nabidni'){var vi=t.closest('li').querySelector('.pk-vpz input');if(vi)body.pozn=vi.value.trim()}
    if(zamek)return;zamek=true;t.disabled=true;body.uid=u.id;body.pin=pin;
    req('doch_kiosk_vymena',body).then(function(x){zamek=false;UP=x;vymeny(u,x.nova||'Hotovo.')}).catch(function(x){zamek=false;t.disabled=false;if(upChyba(x,u)!==null)return;vymeny(u,'',x.message)})}}

/* ---------- změna PINu: nový PIN dvakrát na klávesnici ---------- */
function pinZmena(u,prvni,krok,hl){casovac(60000);var n='';
  box.innerHTML='<div class="pk-pin upr pk-pz"><div class="pk-pl"><button type="button" class="pk-b gh" data-zpet>← Zpět</button><span class="pk-stit">Změna PINu</span><h1>'+(krok===1?'Zadejte nový PIN':'Zadejte nový PIN ještě jednou')+'</h1><p>'+(krok===1?'4 číslice. Ne stejné číslice, řadu (1234) ani rok. PIN nesmí mít nikdo jiný.':'Pro kontrolu, že se nepřeklepl.')+'</p>'+
    '<div class="pk-dots" aria-label="Zadáno 0 ze 4"><i></i><i></i><i></i><i></i></div><p class="pk-err" role="alert"'+(hl?'':' hidden')+'>'+esc(hl||'')+'</p></div>'+
    '<div class="pk-kl">'+['1','2','3','4','5','6','7','8','9','C','0','⌫'].map(function(k){return '<button type="button" data-k="'+k+'"'+(k==='C'?' aria-label="Smazat vše"':k==='⌫'?' aria-label="Smazat číslici"':'')+'>'+k+'</button>'}).join('')+'</div></div>';
  var tk=function(){[].forEach.call(box.querySelectorAll('.pk-dots i'),function(x,i){x.className=i<n.length?'on':''})};
  var hotovo2=function(){if(krok===1){if(n===pin)return pinZmena(u,'',1,'Nový PIN je stejný jako dosavadní.');return pinZmena(u,n,2)}
    if(n!==prvni)return pinZmena(u,'',1,'PINy se neshodují. Zkuste to znovu.');
    if(zamek)return;zamek=true;
    req('doch_kiosk_pin',{uid:u.id,pin:pin,novy:n}).then(function(){zamek=false;pin=n;prehledUprav(u,'PIN je změněný. Od teď píchejte novým PINem.')})
      .catch(function(x){zamek=false;if(x.kod===401||x.kod===423)return upChyba(x,u);pinZmena(u,'',1,x.message)})};
  var kl=function(k){casovac(60000);if(k==='C')n='';else if(k==='⌫')n=n.slice(0,-1);else if(n.length<4)n+=k;tk();if(n.length===4)setTimeout(hotovo2,120)};
  box.onclick=function(e){var t=e.target.closest('button');if(!t)return;if(t.hasAttribute('data-zpet'))return prehledUprav(u);if(t.dataset.k)kl(t.dataset.k)};
  PINK=kl}
var PINK=null;
document.addEventListener('keydown',function(e){if(!PINK||!$('.pk-pz .pk-kl',box))return;if(/^\d$/.test(e.key))PINK(e.key);else if(e.key==='Backspace')PINK('⌫')});

/* oprava jedné směny (r) nebo doplnění chybějící (r = null) */
function formular(u,r){var d=UP;casovac(120000);
  var bezi=r&&r.bezi,dny=[];for(var i=0;i<=d.dny;i++){var x=dtD(d.dnes);x.setDate(x.getDate()-i);dny.push(x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate()))}
  var den0=r?r.prichod.slice(0,10):d.dnes;
  box.innerHTML='<form class="pk-uf" novalidate><h1>'+(r?'Oprava směny · '+denT(r.prichod):'Doplnit chybějící směnu')+'</h1>'+
    (r?'<p class="pk-ut">Teď zapsáno: <b>'+useky(r.prichod,r.odchod)+'</b>'+(r.odchod?' · '+hmK(r.min):' · stále v práci')+'</p>':'<p class="pk-ut">Směna, kterou jste zapomněli píchnout. Zapíše se až po schválení správcem.</p>')+
    '<label>Den'+(r?'<input type="hidden" name="den" value="'+den0+'"><b class="pk-uv">'+denT(den0)+'</b>':'<select name="den">'+dny.map(function(s,i){return '<option value="'+s+'">'+(i===0?'Dnes – ':i===1?'Včera – ':'')+denT(s)+'</option>'}).join('')+'</select>')+'</label>'+
    '<div class="pk-u2"><label>Příchod<input type="time" name="pri" value="'+(r?r.prichod.slice(11,16):'')+'" required></label>'+
    (bezi?'<label>Odchod<b class="pk-uv">stále v práci</b><small>Odchod píchnete normálně.</small></label>':'<label>Odchod<input type="time" name="odc" value="'+(r&&r.odchod?r.odchod.slice(11,16):'')+'" required><small>Dřív než příchod = po půlnoci</small></label>')+'</div>'+
    '<fieldset><legend>Důvod <small>(nepovinné – pomůže správci)</small></legend><div class="pk-uch">'+DUVODY.map(function(t){return '<button type="button" data-duv="'+esc(t)+'">'+esc(t)+'</button>'}).join('')+'</div><input name="duv" maxlength="300" placeholder="Nebo napište vlastní…" autocomplete="off"></fieldset>'+
    '<p class="pk-err" role="alert" hidden></p><div class="pk-ua"><button type="button" class="pk-b gh" data-zpet>Zrušit</button><button class="pk-b pri">Odeslat ke schválení</button></div></form>';
  var f=$('form',box),er=$('.pk-err',box);
  f.addEventListener('input',function(){casovac(120000)});
  box.onclick=function(e){var t=e.target.closest('button');if(!t)return;casovac(120000);
    if(t.hasAttribute('data-zpet')){e.preventDefault();return prehledUprav(u)}
    if(t.dataset.duv){e.preventDefault();var on=t.classList.toggle('on');$$('.pk-uch button',f).forEach(function(b){if(b!==t)b.classList.remove('on')});f.duv.value=on?t.dataset.duv:'';return}};
  f.onsubmit=function(e){e.preventDefault();er.hidden=true;
    var dn=f.den.value,p=f.pri.value,o=f.odc?f.odc.value:'';
    if(!p)return chybaF('Zadejte čas příchodu.');if(!bezi&&!o)return chybaF('Zadejte čas odchodu.');
    var od='';if(o){var dd=dn;if(o<=p){var x=dtD(dn);x.setDate(x.getDate()+1);dd=x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate())}od=dd+' '+o}
    if(zamek)return;zamek=true;var b=$('.pk-b.pri',f);b.disabled=true;
    req('doch_kiosk_zadost',{uid:u.id,pin:pin,zaznam:r?r.id:0,prichod:dn+' '+p,odchod:od,duvod:f.duv.value.trim()}).then(function(x){zamek=false;UP=x;prehledUprav(u,'Žádost je odeslaná. Správce ji uvidí v administraci a po schválení se změna propíše do docházky.')})
      .catch(function(x){zamek=false;b.disabled=false;if(upChyba(x,u)!==null)return;chybaF(x.message)})};
  function chybaF(t){er.textContent=t;er.hidden=false}
  (bezi||!r?f.pri:f.pri).focus()}
var $$=function(s,r){return [].slice.call((r||document).querySelectorAll(s))};

/* jména a stavy se obnovují každých 30 s (kdyby někdo píchal z jiného zařízení) */
function obnov(){if((RT||KM)&&Date.now()-RTt>120000){RT=0;KM=0}return req(kioskUrl()).then(function(d){D=d;d._t=Date.now();if(!d.zarizeni){var pv=$('.pk-pov',box),fo=document.activeElement&&box.contains(document.activeElement)&&document.activeElement.tagName==='INPUT';if(!pv||(box.dataset.zst!==zst(d)&&!fo))povolit(d);return}
  /* žádost správce mezitím povolil → rovnou jména */
  if($('.pk-pov',box)){$('#pkpod').textContent='Ťukněte na své jméno';jmena();return}if(!vyb&&!HQ&&$('.pk-g',box))jmena()}).catch(function(){})}
clearInterval(obnovT);obnovT=setInterval(obnov,30000);
/* doba v práci, pruh směny a „končí za“ běží průběžně i mezi obnovami dat (bez obnovení stránky) */
function tikej(){if(!D||!D._t)return;var dt=Math.floor((Date.now()-D._t)/60000);
  [].forEach.call(box.querySelectorAll('.pk-dl[data-min]'),function(e){var t=hm(+e.dataset.min+dt);if(e.textContent!==t)e.textContent=t});
  [].forEach.call(box.querySelectorAll('[data-osa]'),function(e){var v=e.dataset.osa.split(',').map(Number),a=v[0],t=v[1]+dt,c=v[2],zb=c-t,po=Math.max(0,Math.min(100,Math.round((t-a)/Math.max(1,c-a)*100)));
    var i=e.firstChild;if(i)i.style.width=po+'%';e.classList.toggle('w',zb<0);
    var s2=e.nextSibling&&e.nextSibling.querySelector('[data-osat]');if(s2){var bz=e.dataset.bez,tx=zb<0?(bz?'přes 8 h o ':'přes čas ')+hm(-zb):zb<=60?(bz?'8 h za ':'končí za ')+Math.max(0,zb)+' min':e.dataset.pl;if(s2.textContent!==tx)s2.textContent=tx}})}
setInterval(tikej,15000);
nacti();
})();

/* tmavý / světlý režim (pamatuje se na zařízení) */
(function(){var b=document.getElementById('pktema');if(!b)return;var de=document.documentElement;
  var ukaz=function(){b.setAttribute('aria-pressed',de.getAttribute('data-tema')==='tma')};ukaz();
  b.addEventListener('click',function(){var tma=de.getAttribute('data-tema')==='tma';if(tma)de.removeAttribute('data-tema');else de.setAttribute('data-tema','tma');try{localStorage.setItem('kk_pk_tema',tma?'':'tma')}catch(e){}ukaz()})})();

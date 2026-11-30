/* =====================================================================
   Kemp Krumlov – DOCHÁZKA OBSLUHY (administrace + aplikace obsluhy)
   Data: api/dochazka.php (akce doch_*), přes KKS.get / KKS.post z js/server.js.
   - KKD.admin(main, api)     Provoz → Docházka: Dnes · Měsíc · Směny (rozpis) · Ke schválení · Nastavení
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
var den=function(dt){var d=new Date(+dt.slice(0,4),+dt.slice(5,7)-1,+dt.slice(8,10));return DNK[d.getDay()]+' '+d.getDate()+'. '+(d.getMonth()+1)+'.'};
var dnesS=function(){var d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
var mesicS=function(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)};
var ini=function(j){return String(j||'').split(/\s+/).map(function(x){return x.charAt(0)}).join('').slice(0,2).toUpperCase()};
var BARVY=['#2f6b4f','#1d5a85','#a3501a','#6b4f8a','#4d6b2f','#85421d'];
var barva=function(id){var h=0;String(id).split('').forEach(function(c){h=(h*31+c.charCodeAt(0))>>>0});return BARVY[h%BARVY.length]};
var avatar=function(u,cls){return u.foto?'<img class="'+(cls||'dh-av')+'" src="../'+esc(u.foto)+'" alt="">':'<span class="'+(cls||'dh-av')+'" style="background:'+barva(u.id||u.uid)+'" aria-hidden="true">'+esc(ini(u.jmeno))+'</span>'};
var STAV={ok:['ok','v pořádku'],ke_kontrole:['warn','ke kontrole'],schvaleno:['ok','schváleno']};
var nahraj=function(el){el.innerHTML='<p class="mut">Načítám…</p>'};
var chyba=function(el,x){el.innerHTML='<div class="card"><p class="err-msg" style="margin:0">'+esc(x&&x.message||'Nepodařilo se načíst.')+'</p></div>'};
var ja=function(){return (window.KK&&KK.auth.meSync())||{}};

/* ---------------- PROVOZ → DOCHÁZKA ---------------- */
var A=null,M=null,stav={tab:'dnes',mesic:mesicS(new Date()),uid:''};
function admin(m,api){A=api;M=m;
  var t=(location.hash.split('/')[1]||'');if(/^(dnes|mesic|smeny|kontrola|nastaveni)$/.test(t))stav.tab=t;
  if(stav.tab==='nastaveni'&&ja().role!=='admin')stav.tab='dnes';
  m.innerHTML='<div class="ph"><div><h1>Docházka</h1><p>Píchačka na recepci: <a href="../dochazka/" target="_blank" rel="noopener"><b>'+esc(location.host+location.pathname.replace(/admin\/.*$/,'dochazka/'))+'</b></a> · Testovací verze</p></div>'+
    '<div class="seg dh-tabs" role="group" aria-label="Docházka">'+[['dnes','Dnes'],['mesic','Měsíc'],['smeny','Směny'],['kontrola','Ke schválení'],['nastaveni','Nastavení']].filter(function(x){return x[0]!=='nastaveni'||ja().role==='admin'}).map(function(x){return '<button type="button" data-tab="'+x[0]+'" aria-pressed="'+(x[0]===stav.tab)+'">'+x[1]+(x[0]==='kontrola'?' <span class="dh-cnt" id="dhkk" hidden></span>':'')+'</button>'}).join('')+'</div></div><div id="dhb"></div>';
  $('.dh-tabs',m).addEventListener('click',function(e){var b=e.target.closest('[data-tab]');if(!b)return;stav.tab=b.dataset.tab;history.replaceState(null,'','#dochazka/'+stav.tab);$$('[data-tab]',m).forEach(function(x){x.setAttribute('aria-pressed',x===b)});kresli()});
  return kresli()}
function pocetKontrol(n){var c=$('#dhkk');if(!c)return;c.hidden=!n;c.textContent=n||''}
function kresli(){var b=$('#dhb',M);if(!b)return;nahraj(b);
  return ({dnes:dnes,mesic:mesic,smeny:smeny,kontrola:kontrola,nastaveni:nastaveni}[stav.tab]||dnes)(b)}

function dnes(b){return get('doch_dnes').then(function(d){pocetKontrol(d.kontrola);
  var L=d.lide,PL={},tedM=d.tedMin!=null?d.tedMin:(function(t){return t.getHours()*60+t.getMinutes()})(new Date());
  (d.plan||[]).forEach(function(p){(PL[p.uid]=PL[p.uid]||[]).push(p)});
  var minOd=function(t){var a=t.split(':');return +a[0]*60+(+a[1])};
  var jm1=function(x){return x.jmeno.replace(/\s*\(ukázka\)$/,'').split(' ')[0]};
  var planTxt=function(x){return PL[x.id]?PL[x.id].map(function(p){return p.od+'–'+p.do}).join(', '):''};
  /* rozdělení lidí: v práci · nedorazili podle rozpisu · přijdou později · dnes už odešli · ostatní */
  var G={prace:[],chybi:[],pozdeji:[],odesli:[],ostatni:[]};
  L.forEach(function(x){var pl=PL[x.id]||[],dn=x.dnes||[];
    if(x.stav==='prace'||x.stav==='pauza')return G.prace.push(x);
    if(dn.length)return G.odesli.push(x);
    var zac=pl.filter(function(p){return minOd(p.od)<=tedM})[0];
    if(zac){x._p=zac;return G.chybi.push(x)}
    if(pl.length){x._p=pl[0];return G.pozdeji.push(x)}
    G.ostatni.push(x)});
  G.chybi.sort(function(a,c){return minOd(a._p.od)-minOd(c._p.od)});G.pozdeji.sort(function(a,c){return minOd(a._p.od)-minOd(c._p.od)});
  var tile=function(n,t,s,cls,go){return '<'+(go?'button type="button" data-tab-go="'+go+'"':'div')+' class="dh-tile '+cls+'"><b>'+n+'</b><span><strong>'+t+'</strong><small>'+esc(s)+'</small></span></'+(go?'button':'div')+'>'};
  var h='<div class="dh-tiles">'+
    tile(G.prace.length,G.prace.length===1?'člověk v práci':G.prace.length>1&&G.prace.length<5?'lidé v práci':'lidí v práci',G.prace.map(jm1).join(', ')||'zatím nikdo','ok')+
    tile(G.chybi.length,'nedorazili podle rozpisu',G.chybi.length?G.chybi.map(function(x){return jm1(x)+' (od '+x._p.od+')'}).join(', '):(G.pozdeji.length?'všichni na čas':'nikdo nechybí'),G.chybi.length?'err':'nt')+
    tile(G.pozdeji.length,'přijdou později',G.pozdeji.map(function(x){return jm1(x)+' v '+x._p.od}).join(', ')||'dnes už nikdo','warn')+
    tile(d.kontrola,'ke schválení','neukončené a doplněné směny',d.kontrola?'err':'nt',d.kontrola?'kontrola':'')+'</div>';
  var radek=function(x,det,pill,zid){zid=zid||x.zaznam||(x.dnes&&x.dnes.length&&x.dnes[x.dnes.length-1].id)||(x.posledni&&x.posledni.id)||'';
    return '<li>'+avatar(x)+'<span><b>'+esc(x.jmeno)+'</b><small>'+esc(det)+'</small></span>'+pill+(zid?'<button type="button" class="btn sm gh" data-zaz="'+zid+'">Detail</button>':'<span></span>')+'</li>'};
  var skup=function(t,cls,X,fn,prazdne){if(!X.length&&!prazdne)return '';return '<h3 class="dh-gh '+cls+'">'+t+' <span>'+X.length+'</span></h3>'+(X.length?'<ul class="dh-lid">'+X.map(fn).join('')+'</ul>':'<p class="mut dh-g0">'+prazdne+'</p>')};
  var pozde=function(m){return m>=60?Math.floor(m/60)+' h '+pad(m%60):m+' min'};
  var posl=function(x){var p=x.posledni;return p?'naposledy '+den(p.prichod)+' '+cas(p.prichod)+(p.odchod?'–'+cas(p.odchod):', neukončeno'):'zatím žádná směna'};
  var sez=L.length?
    skup('V práci','ok',G.prace,function(x){var pl=planTxt(x);return radek(x,'od '+x.od+' · zatím '+hm(x.min)+(pl?' · směna '+pl:''),'<span class="badge ok">v práci</span>')},'Zatím nikdo nepíchl příchod.')+
    skup('Nedorazili podle rozpisu','err',G.chybi,function(x){var z=tedM-minOd(x._p.od),konec=minOd(x._p.do)>minOd(x._p.od)&&minOd(x._p.do)<=tedM;
      return radek(x,'směna '+x._p.od+'–'+x._p.do+(x._p.poznamka?' · '+x._p.poznamka:''),konec?'<span class="badge err">nepřišel(a)</span>':'<span class="badge err">'+(z<1?'má začít teď':'zpoždění '+pozde(z))+'</span>')})+
    skup('Přijdou později','warn',G.pozdeji,function(x){return radek(x,'směna '+x._p.od+'–'+x._p.do+(x._p.poznamka?' · '+x._p.poznamka:''),'<span class="badge">za '+pozde(minOd(x._p.od)-tedM)+'</span>')})+
    skup('Dnes už odešli','',G.odesli,function(x){var t=x.dnes.map(function(q){return q.od+'–'+(q.do||'?')}).join(', '),m=x.dnes.reduce(function(a,q){return a+(q.min||0)},0),k=x.dnes.some(function(q){return q.stav==='ke_kontrole'});
      return radek(x,t+' · '+hm(m),k?'<span class="badge err">ke kontrole</span>':'<span class="badge">odešel(a)</span>')})+
    (G.ostatni.length?'<details class="dh-ost"><summary><h3 class="dh-gh">Dnes bez směny <span>'+G.ostatni.length+'</span></h3></summary><ul class="dh-lid">'+G.ostatni.map(function(x){return radek(x,posl(x),x.stav==='kontrola'?'<span class="badge err">ke kontrole</span>':'<span></span>')}).join('')+'</ul></details>':''):
    '<p class="mut">Docházku zatím nikdo neeviduje. Zapněte ji u lidí v <a href="#dochazka/nastaveni" data-tab-go="nastaveni">Nastavení docházky</a> nebo v Uživatelích (tlačítko Docházka).</p>'+(ja().role==='admin'?'<p><button type="button" class="btn pri" data-demo="vloz">Vložit ukázková data</button></p>':'');
  h+='<div class="dh-2"><section class="card"><div class="dh-h"><h2>Lidé dnes</h2><button type="button" class="btn sm" data-novy>+ Přidat záznam</button></div><p class="mut dh-sum">Odpracováno dnes všemi dohromady: <b>'+hm(d.dnesMin)+'</b></p>'+sez+'</section>';
  if(d.dpp.length){var lim=d.nast.dppLimit*60,var0=d.nast.dppVarovani*60;
    h+='<section class="card"><h2>Limit DPP '+d.rok+'</h2><p class="mut" style="margin:0 0 12px">Odpracováno za kalendářní rok z '+d.nast.dppLimit+' h. Od '+d.nast.dppVarovani+' h varování.</p>'+
      d.dpp.map(function(x){var w=x.min>=var0;return '<div class="dh-dpp'+(w?' w':'')+'"><div><b>'+esc(x.jmeno)+'</b><span>'+hd(x.min)+' / '+d.nast.dppLimit+' h'+(w?' · zbývá '+hd(Math.max(0,lim-x.min))+' h':'')+'</span></div><i><u style="width:'+Math.min(100,x.min/lim*100)+'%"></u></i></div>'}).join('')+'</section>'}
  b.innerHTML=h+'</div>';
  b.onclick=function(e){var t=e.target.closest('button,a');if(!t)return;
    if(t.dataset.tabGo){e.preventDefault();var tb=$('[data-tab="'+t.dataset.tabGo+'"]',M);if(tb)tb.click();return}
    if(t.hasAttribute('data-novy'))return pridat({});
    if(t.dataset.demo)return demo(t.dataset.demo);
    if(t.dataset.zaz)return editor(+t.dataset.zaz)};
}).catch(function(x){chyba(b,x)})}

/* ----- měsíc: lidé × dny ----- */
var POSL=null;
function mesic(b){return get('doch_mesic','&mesic='+stav.mesic+(stav.uid?'&uid='+encodeURIComponent(stav.uid):'')).then(function(d){POSL=d;pocetKontrol(d.kontrola);
  var y=+d.mesic.slice(0,4),mo=+d.mesic.slice(5,7),N=new Date(y,mo,0).getDate(),pen=!!d.nast.penize,dn=dnesS();
  var L=d.lide.filter(function(u){return !stav.uid||u.id===stav.uid});
  var C={};d.zaznamy.forEach(function(z){var k=z.uid+'|'+(+z.prichod.slice(8,10));(C[k]=C[k]||[]).push(z)});
  var sumD={},cel=0,celKc=0;
  var dny=[];for(var i=1;i<=N;i++){var w=new Date(y,mo-1,i).getDay();dny.push({i:i,w:w,we:w===0||w===6,dnes:d.mesic+'-'+pad(i)===dn})}
  var rows=L.map(function(u){var s=0;var td=dny.map(function(x){var Z=C[u.id+'|'+x.i]||[],m=0,kon=false;Z.forEach(function(z){if(z.pocita)m+=z.min;else if(z.stav==='ke_kontrole'||(z.rucne&&z.odchod))kon=true});s+=m;sumD[x.i]=(sumD[x.i]||0)+m;
      var t=m?hd(m):kon?'?':'';var cls=(x.we?'we ':'')+(x.dnes?'dn ':'')+(kon?'kon ':'')+(Z.length?'ma':'');
      return '<td class="'+cls+'"><button type="button" data-u="'+esc(u.id)+'" data-d="'+x.i+'" aria-label="'+esc(u.jmeno)+', '+x.i+'. '+mo+'.'+(Z.length?' – '+(m?hd(m)+' h':'ke kontrole'):' – přidat')+'">'+t+'</button></td>'}).join('');
    cel+=s;var castka=pen&&u.sazba?s/60*u.sazba:0;celKc+=castka;
    return '<tr><th class="dh-jm" scope="row">'+avatar(u,'dh-av sm')+'<span><b>'+esc(u.jmeno)+'</b><small>'+esc(u.uvazek||'')+(u.uvazek==='DPP'?' · rok '+hd(u.dppRok)+' h':'')+'</small></span></th>'+td+'<td class="dh-s">'+hd(s)+'</td>'+(pen?'<td class="dh-s mut">'+(u.sazba?esc(String(u.sazba).replace('.',','))+' Kč/h':'—')+'</td><td class="dh-s">'+(castka?kc(castka):'—')+'</td>':'')+'</tr>'}).join('');
  var mx=new Date(y,mo-1,1);
  var h='<div class="dh-bar"><button type="button" class="btn ic gh" data-mes="-1" aria-label="Předchozí měsíc">‹</button><strong class="dh-mes">'+MES[mo-1]+' '+y+'</strong><button type="button" class="btn ic gh" data-mes="1" aria-label="Další měsíc">›</button>'+
    '<label class="dh-os">Osoba <select class="inp" id="dhuid"><option value="">Všichni</option>'+d.lide.map(function(u){return '<option value="'+esc(u.id)+'"'+(u.id===stav.uid?' selected':'')+'>'+esc(u.jmeno)+'</option>'}).join('')+'</select></label><span style="flex:1"></span>'+
    '<button type="button" class="btn sm" data-novy>+ Přidat záznam</button><button type="button" class="btn sm" data-tisk>Tisk / PDF</button><button type="button" class="btn sm" data-csv>Excel (CSV)</button></div>';
  h+=L.length?'<section class="card dh-tw"><div class="tw-wrap"><table class="dh-t"><thead><tr><th class="dh-jm" scope="col">Osoba</th>'+dny.map(function(x){return '<th scope="col" class="'+(x.we?'we':'')+(x.dnes?' dn':'')+'">'+x.i+'<small>'+DNK[x.w]+'</small></th>'}).join('')+'<th class="dh-s" scope="col">Hodin</th>'+(pen?'<th class="dh-s" scope="col">Sazba</th><th class="dh-s" scope="col">Částka</th>':'')+'</tr></thead><tbody>'+rows+
    '<tr class="dh-cel"><th class="dh-jm" scope="row">Celkem</th>'+dny.map(function(x){return '<td>'+(sumD[x.i]?hd(sumD[x.i]):'')+'</td>'}).join('')+'<td class="dh-s">'+hd(cel)+'</td>'+(pen?'<td class="dh-s"></td><td class="dh-s">'+kc(celKc)+'</td>':'')+'</tr></tbody></table></div></section>'+
    '<p class="mut dh-leg"><span><b>7,5</b> = odpracované hodiny'+(d.nast.zaokrouhleni?', zaokrouhleno na '+d.nast.zaokrouhleni+' min':'')+'</span><span><i class="kon">?</i> ke kontrole – nepočítá se, dokud není schváleno</span><span>Kliknutím na den otevřete směnu nebo přidáte novou.</span></p>':'<div class="card mut">V tomto měsíci nikdo neeviduje docházku.</div>';
  if(stav.uid){var Z=d.zaznamy.filter(function(z){return z.uid===stav.uid});h+='<section class="card" style="margin-top:16px"><h2>Směny – '+esc((L[0]||{}).jmeno||'')+'</h2>'+(Z.length?'<div class="tw-wrap"><table class="ct dh-sm"><thead><tr><th>Den</th><th>Příchod</th><th>Odchod</th><th class="n">Odpracováno</th><th>Stav</th><th></th></tr></thead><tbody>'+Z.map(function(z){var s=STAV[z.stav]||['','?'];return '<tr><td>'+den(z.prichod)+'</td><td>'+cas(z.prichod)+'</td><td>'+(z.odchod?cas(z.odchod):'—')+'</td><td class="n"><b>'+(z.odchod?hm(z.min):'')+'</b></td><td><span class="badge '+s[0]+'">'+s[1]+'</span></td><td class="c"><button type="button" class="btn sm gh" data-zaz="'+z.id+'">Upravit</button></td></tr>'}).join('')+'</tbody></table></div>':'<p class="mut">Žádné směny.</p>')+'</section>'}
  b.innerHTML=h;
  $('#dhuid',b).onchange=function(){stav.uid=this.value;kresli()};
  b.onclick=function(e){var t=e.target.closest('button');if(!t)return;
    if(t.dataset.mes){mx.setMonth(mx.getMonth()+(+t.dataset.mes));stav.mesic=mesicS(mx);return kresli()}
    if(t.hasAttribute('data-novy'))return pridat({uid:stav.uid});
    if(t.hasAttribute('data-tisk'))return tisk(d,L);
    if(t.hasAttribute('data-csv'))return csv(d,L);
    if(t.dataset.zaz)return editor(+t.dataset.zaz);
    if(t.dataset.u){var Z=C[t.dataset.u+'|'+t.dataset.d]||[];var ds=d.mesic+'-'+pad(+t.dataset.d);
      if(!Z.length)return editor(null,{uid:t.dataset.u,den:ds});if(Z.length===1)return editor(Z[0].id);
      return vyber(Z).then(function(id){if(id)editor(id)})}};
}).catch(function(x){chyba(b,x)})}
/* víc směn v jednom dni → vybrat */
function vyber(Z){return new Promise(function(res){var dl=document.createElement('dialog');dl.className='dlg';dl.setAttribute('aria-labelledby','dhvy');
  dl.innerHTML='<form method="dialog"><h2 id="dhvy">Směny '+den(Z[0].prichod)+'</h2><div class="sw-l">'+Z.map(function(z){return '<button type="button" class="btn gh" data-id="'+z.id+'">'+cas(z.prichod)+' – '+(z.odchod?cas(z.odchod):'?')+' · '+hm(z.min)+'</button>'}).join('')+'</div><div class="row" style="justify-content:flex-end"><button type="button" class="btn gh" data-n>Zavřít</button></div></form>';
  document.body.appendChild(dl);var k=function(v){try{dl.close()}catch(e){}dl.remove();res(v)};
  dl.addEventListener('click',function(e){var t=e.target.closest('button');if(e.target===dl)return k(null);if(!t)return;if(t.dataset.id)k(+t.dataset.id);if(t.hasAttribute('data-n'))k(null)});
  dl.addEventListener('cancel',function(e){e.preventDefault();k(null)});dl.showModal()})}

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
function csv(d,L){var pen=!!d.nast.penize,V=vykazData(d,L);
  var q=function(v){v=String(v==null?'':v);return /[";\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  var r=[['Jméno','Úvazek','Datum','Příchod','Odchod','Odpracováno (h)','Stav','Poznámka'].concat(pen?['Sazba (Kč/h)','Částka (Kč)']:[])];
  V.forEach(function(v){v.Z.forEach(function(z){r.push([v.u.jmeno,v.u.uvazek,z.prichod.slice(8,10)+'.'+z.prichod.slice(5,7)+'.'+z.prichod.slice(0,4),cas(z.prichod),z.odchod?cas(z.odchod):'',z.pocita?hd(z.min):'',(STAV[z.stav]||['',z.stav])[1],z.poznamka||''].concat(pen?[v.u.sazba||'',z.pocita&&v.u.sazba?Math.round(z.min/60*v.u.sazba):'']:[]))});
    r.push([v.u.jmeno+' – celkem',v.u.uvazek,'','','',hd(v.min),'',''].concat(pen?[v.u.sazba||'',v.kc?Math.round(v.kc):'']:[]))});
  var blob=new Blob(['﻿'+r.map(function(x){return x.map(q).join(';')}).join('\r\n')],{type:'text/csv;charset=utf-8'});
  var a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='dochazka-'+d.mesic+(stav.uid&&L[0]?'-'+L[0].jmeno.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,'-'):'')+'.csv';
  document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},500);A.toast('Výkaz stažen (otevřete v Excelu).')}

/* ----- rozpis směn: lidé × dny týdne, plán vs. skutečnost ----- */
var PON=null,PLAN=null;
var dS=function(d){return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
var pD=function(s){return new Date(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10))};
var pondeli=function(d){d=new Date(d.getFullYear(),d.getMonth(),d.getDate());d.setDate(d.getDate()-(d.getDay()+6)%7);return d};
var posun=function(d,n){var x=new Date(d);x.setDate(x.getDate()+n);return x};
function smeny(b){if(!PON)PON=pondeli(new Date());var od=dS(PON);
  return get('doch_plan','&od='+od+'&dny=7').then(function(d){PLAN=d;
    var dny=[];for(var i=0;i<7;i++){var x=posun(PON,i);dny.push({s:dS(x),d:x,we:i>4,dnes:dS(x)===dnesS()})}
    var P={},R={};d.plan.forEach(function(p){(P[p.uid+'|'+p.den]=P[p.uid+'|'+p.den]||[]).push(p)});
    d.zaznamy.forEach(function(z){var k=z.uid+'|'+z.prichod.slice(0,10);(R[k]=R[k]||[]).push(z)});
    var ne=dny[6].d,celP=0,celR=0,sumD={};
    var rows=d.lide.map(function(u){var sp=0,sr=0;
      var td=dny.map(function(x){var k=u.id+'|'+x.s,pp=P[k]||[],rr=R[k]||[];
        pp.forEach(function(p){sp+=p.min;sumD[x.s]=(sumD[x.s]||0)+1});rr.forEach(function(z){if(z.pocita||(!z.odchod&&z.stav==='ok'))sr+=z.min});
        return '<td class="'+(x.we?'we ':'')+(x.dnes?'dn':'')+'"><div class="dh-sc">'+pp.map(function(p){return '<button type="button" class="dh-ch" data-pl="'+p.id+'"><b>'+p.od+'–'+p.do+'</b>'+(p.poznamka?'<small>'+esc(p.poznamka)+'</small>':'')+'</button>'}).join('')+
          (rr.length?'<span class="dh-sk" title="Skutečnost z docházky">'+rr.map(function(z){return cas(z.prichod)+'–'+(z.odchod?cas(z.odchod):'…')}).join(', ')+'</span>':'')+
          '<button type="button" class="dh-pl" data-add="'+esc(u.id)+'|'+x.s+'" aria-label="Přidat směnu: '+esc(u.jmeno)+', '+den(x.s)+'">+</button></div></td>'}).join('');
      celP+=sp;celR+=sr;
      return '<tr><th class="dh-jm" scope="row"><span class="dh-jm2">'+avatar(u,'dh-av sm')+'<span><b>'+esc(u.jmeno)+'</b><small>'+esc(u.uvazek||'')+'</small></span></span></th>'+td+'<td class="dh-s">'+hd(sp)+' h<small class="dh-sr">'+hd(sr)+' h odprac.</small></td></tr>'}).join('');
    var h='<div class="dh-bar"><button type="button" class="btn ic gh" data-tyd="-7" aria-label="Předchozí týden">‹</button><strong class="dh-mes">'+PON.getDate()+'. '+(PON.getMonth()+1)+'. – '+ne.getDate()+'. '+(ne.getMonth()+1)+'. '+ne.getFullYear()+'</strong><button type="button" class="btn ic gh" data-tyd="7" aria-label="Další týden">›</button>'+
      (dS(PON)!==dS(pondeli(new Date()))?'<button type="button" class="btn sm gh" data-tyd="0">Tento týden</button>':'')+'<span style="flex:1"></span>'+
      '<button type="button" class="btn sm" data-kopie>Zkopírovat minulý týden</button><button type="button" class="btn sm pri" data-padd>+ Přidat směnu</button></div>';
    h+=d.lide.length?'<section class="card dh-tw"><div class="tw-wrap"><table class="dh-t dh-pt"><thead><tr><th class="dh-jm" scope="col">Osoba</th>'+dny.map(function(x){return '<th scope="col" class="'+(x.we?'we':'')+(x.dnes?' dn':'')+'">'+DNK[x.d.getDay()]+' '+x.d.getDate()+'. '+(x.d.getMonth()+1)+'.<small>'+(sumD[x.s]?sumD[x.s]+' '+(sumD[x.s]===1?'směna':sumD[x.s]<5?'směny':'směn'):'—')+'</small></th>'}).join('')+'<th class="dh-s" scope="col">Plán</th></tr></thead><tbody>'+rows+
      '<tr class="dh-cel"><th class="dh-jm" scope="row">Celkem</th>'+dny.map(function(){return '<td></td>'}).join('')+'<td class="dh-s">'+hd(celP)+' h<small class="dh-sr">'+hd(celR)+' h odprac.</small></td></tr></tbody></table></div></section>'+
      '<p class="mut dh-leg"><span><i class="dh-lch">8:00–16:00</i> naplánovaná směna (klikněte pro úpravu)</span><span><i class="dh-lsk">7:56–16:04</i> skutečně odpracováno podle docházky</span><span>Obsluha vidí svůj rozpis v aplikaci.</span></p>':
      '<div class="card mut">Docházku zatím nikdo neeviduje. Zapněte ji u lidí v Nastavení docházky.</div>';
    b.innerHTML=h;
    b.onclick=function(e){var t=e.target.closest('button');if(!t)return;
      if(t.dataset.tyd!=null){PON=+t.dataset.tyd?posun(PON,+t.dataset.tyd):pondeli(new Date());return kresli()}
      if(t.hasAttribute('data-padd'))return planEditor(null,{den:dnesS()>=dS(PON)&&dnesS()<=dS(ne)?dnesS():dS(PON)});
      if(t.dataset.add){var a=t.dataset.add.split('|');return planEditor(null,{uid:a[0],den:a[1]})}
      if(t.dataset.pl){var p=d.plan.filter(function(x){return x.id===+t.dataset.pl})[0];if(p)planEditor(p,{})}
      if(t.hasAttribute('data-kopie')){var z=posun(PON,-7);
        A.ptej('Zkopírovat rozpis z týdne '+z.getDate()+'. '+(z.getMonth()+1)+'. – '+posun(z,6).getDate()+'. '+(posun(z,6).getMonth()+1)+'. do tohoto týdne?\n\nSměny, které tu už jsou, se nezdvojí.',{ok:'Zkopírovat'}).then(function(ok){if(!ok)return;
          post('doch_plan_kopie',{z:dS(z),na:od}).then(function(r){A.toast(r.pocet?'Zkopírováno směn: '+r.pocet+'.':'Minulý týden nemá nic nového ke zkopírování.');kresli()}).catch(function(x){A.toast(x.message,1)})})}};
  }).catch(function(x){chyba(b,x)})}
/* přidání / úprava směny v rozpisu – nová směna jde naplánovat na víc dní týdne najednou */
function planEditor(p,o){var d=PLAN;if(!d)return;
  var dl=document.createElement('dialog');dl.className='dlg dh-dlg';dl.setAttribute('aria-labelledby','dhpe');
  var u0=p?d.lide.filter(function(u){return u.id===p.uid})[0]:null;
  var vz={};d.plan.forEach(function(x){vz[x.od+'–'+x.do]=(vz[x.od+'–'+x.do]||0)+1});
  var vzory=Object.keys(vz).sort(function(a,b){return vz[b]-vz[a]}).slice(0,4);if(!vzory.length)vzory=['8:00–16:00','14:00–22:00'];
  var hh=function(t){return t.length<5?'0'+t:t};
  var dny=[];for(var i=0;i<7;i++)dny.push(posun(PON,i));
  dl.innerHTML='<form method="dialog" novalidate><div class="dh-dh"><div><h2 id="dhpe">'+(p?'Upravit směnu v rozpisu':'Přidat směnu do rozpisu')+'</h2><p class="mut">'+(p?esc(u0?u0.jmeno:p.uid)+' · '+den(p.den)+' '+p.den.slice(0,4):'Rozpis je plán, docházka se dál píchá zvlášť.')+'</p></div><button type="button" class="btn ic gh" data-x aria-label="Zavřít">×</button></div><div class="grid" style="gap:12px">'+
    (p?'':'<label class="f">Kdo<select class="inp" name="uid"><option value="">Vyberte…</option>'+d.lide.filter(function(u){return u.aktivni}).map(function(u){return '<option value="'+esc(u.id)+'"'+(u.id===o.uid?' selected':'')+'>'+esc(u.jmeno)+'</option>'}).join('')+'</select></label>')+
    '<div class="f"><b style="font-size:14px">Čas</b><div class="dh-vz">'+vzory.map(function(v){return '<button type="button" class="btn sm gh" data-vz="'+v+'">'+v+'</button>'}).join('')+'</div></div>'+
    '<div class="dh-2c"><label class="f">Od<input class="inp" type="time" name="od" value="'+(p?hh(p.od):'')+'"></label><label class="f">Do<input class="inp" type="time" name="do" value="'+(p?hh(p.do):'')+'"></label></div><p class="dh-hint">Když je Do dřív než Od, směna končí po půlnoci.</p>'+
    (p?'':'<fieldset class="f dh-wk"><legend>Dny</legend><div>'+dny.map(function(x){var s=dS(x);return '<label><input type="checkbox" name="dn" value="'+s+'"'+(s===o.den?' checked':'')+'><span>'+DNK[x.getDay()]+'<small>'+x.getDate()+'. '+(x.getMonth()+1)+'.</small></span></label>'}).join('')+'</div></fieldset>')+
    '<label class="f">Poznámka<small>Nepovinné, např. recepce, bar, úklid</small><input class="inp" name="pozn" maxlength="190" value="'+esc(p?p.poznamka:'')+'"></label>'+
    '<p class="err-msg" role="alert" hidden></p></div><div class="dh-db"><strong id="dhpsum"></strong><span style="flex:1"></span>'+(p?'<button type="button" class="btn sm gh dan" data-smaz>Smazat</button>':'')+'<button type="button" class="btn gh" data-x>Zrušit</button><button type="submit" class="btn pri">Uložit</button></div></form>';
  document.body.appendChild(dl);var f=$('form',dl),er=$('.err-msg',dl);
  var zav=function(){try{dl.close()}catch(e){}dl.remove()};
  var sum=function(){var a=f.od.value,b2=f.do.value,s=$('#dhpsum',dl);if(!a||!b2||a===b2){s.textContent='';return}var m=(+b2.slice(0,2)*60+(+b2.slice(3)))-(+a.slice(0,2)*60+(+a.slice(3)));if(m<=0)m+=1440;
    var n=p?1:$$('[name=dn]:checked',dl).length;s.textContent=hm(m)+(n>1?' × '+n+' dny':'')};
  f.addEventListener('input',sum);f.addEventListener('change',sum);sum();
  f.addEventListener('submit',function(e){e.preventDefault();er.hidden=true;
    var body={id:p?p.id:0,od:f.od.value,do:f.do.value,poznamka:f.pozn.value};
    if(!p){body.uid=f.uid.value;body.dny=$$('[name=dn]:checked',dl).map(function(x){return x.value});
      if(!body.uid){er.textContent='Vyberte, o koho jde.';er.hidden=false;return}
      if(!body.dny.length){er.textContent='Zaškrtněte aspoň jeden den.';er.hidden=false;return}}
    if(!body.od||!body.do){er.textContent='Vyplňte, od kdy do kdy směna je.';er.hidden=false;return}
    $$('button',dl).forEach(function(x){x.disabled=true});
    post('doch_plan_uloz',body).then(function(r){zav();A.toast(p?'Směna upravena.':(r.pocet>1?'Přidáno směn: '+r.pocet+'.':'Směna přidána.'));kresli()}).catch(function(x){$$('button',dl).forEach(function(y){y.disabled=false});er.textContent=x.message;er.hidden=false})});
  dl.addEventListener('click',function(e){if(e.target===dl)return zav();var t=e.target.closest('button');if(!t)return;
    if(t.hasAttribute('data-x'))return zav();
    if(t.dataset.vz){var v=t.dataset.vz.split('–');f.od.value=hh(v[0]);f.do.value=hh(v[1]);sum();return}
    if(t.hasAttribute('data-smaz'))A.ptej('Smazat směnu z rozpisu?\n\nOdpracovaná docházka se tím nemění.',{ok:'Smazat',nebezp:1}).then(function(ok){if(!ok)return;post('doch_plan_smaz',{id:p.id}).then(function(){zav();A.toast('Směna smazána z rozpisu.');kresli()}).catch(function(x){er.textContent=x.message;er.hidden=false})})});
  dl.addEventListener('cancel',function(e){e.preventDefault();zav()});
  dl.showModal();(p?f.od:(f.uid.value?f.od:f.uid)).focus()}

/* ----- ke schválení ----- */
function kontrola(b){return get('doch_kontrola').then(function(d){pocetKontrol(d.zaznamy.length);
  var typ=function(z){return z.rucne&&z.stav!=='ke_kontrole'?['warn','Čas zapsán ručně']:z.doplneno?['warn','Doplněno obsluhou']:['err','Neukončeno']};
  b.innerHTML=d.zaznamy.length?d.zaznamy.map(function(z){var t=typ(z),muze=z.odchod||z.probiha;return '<section class="card dh-kk"><span class="badge '+t[0]+'">'+t[1]+'</span>'+
    '<div><b>'+esc(z.jmeno)+' · '+den(z.prichod)+'</b><span>'+cas(z.prichod)+' – '+(z.odchod?cas(z.odchod)+(z.doplneno?' (doplněno)':''):z.probiha?'stále v práci':'?')+(z.odchod?' · '+hm(z.min):'')+'</span><small>'+esc(z.poznamka||(z.doplneno?'':'Uzavřeno automaticky. Doplňte odchod přes Upravit.'))+'</small></div>'+
    '<div class="row"><button type="button" class="btn sm" data-zaz="'+z.id+'">Upravit</button><button type="button" class="btn sm pri" data-schval="'+z.id+'"'+(muze?'':' disabled title="Nejdřív doplňte odchod"')+'>Schválit</button></div></section>'}).join(''):
    '<div class="card"><p class="mut" style="margin:0">Nic ke schválení. Neukončené směny, časy doplněné obsluhou a ručně změněné časy se objeví tady.</p></div>';
  b.onclick=function(e){var t=e.target.closest('button');if(!t)return;
    if(t.dataset.zaz)return editor(+t.dataset.zaz);
    if(t.dataset.schval){t.disabled=true;post('doch_schval',{id:+t.dataset.schval}).then(function(){A.toast('Schváleno.');kresli()}).catch(function(x){t.disabled=false;A.toast(x.message,1)})}};
}).catch(function(x){chyba(b,x)})}

/* ----- nastavení (správce) ----- */
function nastaveni(b){return Promise.all([get('doch_nast'),get('doch_uziv')]).then(function(r){var n=r[0].nast,Z=r[0].zarizeni,U=r[1].lide;
  var sw=function(k,t,s){return '<div class="dh-nr"><span><b>'+t+'</b><small>'+s+'</small></span><label class="sw"><input type="checkbox" data-n="'+k+'"'+(n[k]?' checked':'')+'><span aria-hidden="true"></span><i class="sr">'+t+'</i></label></div>'};
  b.innerHTML='<div class="dh-2"><section class="card"><h2>Nastavení docházky</h2>'+
    sw('penize','Počítat peníze','Částka podle hodinové sazby v měsíci a ve výkazu')+
    '<div class="dh-nr"><span><b>Automatické uzavření směny</b><small>Otevřené směny dostanou stav „Neukončeno – ke kontrole“</small></span><input class="inp" type="time" data-n="uzavreni" value="'+esc(n.uzavreni)+'" style="width:130px" aria-label="Čas automatického uzavření"></div>'+
    '<div class="dh-nr"><span><b>Zaokrouhlování</b><small>Příchod nahoru, odchod dolů</small></span><div class="seg" role="group" aria-label="Zaokrouhlování">'+[[0,'Žádné'],[5,'5 min'],[15,'15 min']].map(function(x){return '<button type="button" data-zao="'+x[0]+'" aria-pressed="'+(+n.zaokrouhleni===x[0])+'">'+x[1]+'</button>'}).join('')+'</div></div>'+
    '<div class="dh-nr"><span><b>Limit DPP</b><small>Za kalendářní rok, varování od</small></span><b>'+n.dppLimit+' h · '+n.dppVarovani+' h</b></div></section>'+
    '<section class="card"><h2>Zařízení s píchačkou</h2><p class="mut" style="margin:0 0 10px">Píchačku na zařízení odemkne správce svým přihlášením. Zrušené zařízení se musí odemknout znovu.</p>'+
    (Z.length?'<ul class="dh-zar">'+Z.map(function(z){return '<li><span><b>'+esc(z.nazev||'Zařízení')+(z.id===r[0].tentoId?' <span class="badge">toto</span>':'')+'</b><small>'+'povolil(a) '+esc(z.vytvoril||'')+' '+esc((z.created_at||'').slice(0,10).split('-').reverse().join('. '))+(z.posledni?' · naposledy '+esc(z.posledni.slice(8,10)+'. '+z.posledni.slice(5,7)+'. '+cas(z.posledni)):'')+'</small></span><button type="button" class="btn sm gh" data-zrus="'+z.id+'">Zrušit</button></li>'}).join('')+'</ul>':'<p class="mut">Zatím žádné. Otevřete <a href="../dochazka/" target="_blank" rel="noopener">píchačku</a> na recepčním PC a odemkněte ji.</p>')+'</section></div>'+
    '<section class="card dh-demo" style="margin-top:16px"><div><h2>Ukázková data</h2><p class="mut" style="margin:0">'+(r[0].demo?'Vložení 4 ukázkoví lidé „(ukázka)“ se směnami, rozpisem a záznamy ke schválení. Smazáním zmizí jen oni a jejich data.':'Vloží 4 ukázkové lidi se směnami za 5 týdnů, rozpisem na 2 týdny, záznamy ke schválení a DPP blízko limitu. Skuteční lidé se nemění.')+'</p></div>'+
      (r[0].demo?'<button type="button" class="btn dan2" data-demo="smaz">Smazat ukázková data</button>':'<button type="button" class="btn pri" data-demo="vloz">Vložit ukázková data</button>')+'</section>'+
    '<section class="card" style="margin-top:16px"><h2>Lidé v docházce</h2><div class="tw-wrap"><table class="ct"><thead><tr><th>Jméno</th><th>Eviduje</th><th>Z profilu</th><th>Úvazek</th><th class="n">Sazba</th><th>PIN</th><th></th></tr></thead><tbody>'+
    U.filter(function(u){return u.aktivni}).map(function(u){return '<tr><td><span class="dh-jm2">'+avatar(u,'dh-av sm')+'<b>'+esc(u.jmeno)+'</b></span></td><td>'+(u.eviduje?'<span class="badge ok">ano</span>':'<span class="badge">ne</span>')+'</td><td>'+(u.profil?'<span class="badge ok">smí</span>':'<span class="mut">jen recepce</span>')+'</td><td>'+esc(u.uvazek||'—')+'</td><td class="n">'+(u.sazba?esc(String(u.sazba).replace('.',','))+' Kč/h':'—')+'</td><td>'+(u.maPin?'nastaven':'<span class="badge warn">chybí</span>')+'</td><td class="c"><button type="button" class="btn sm gh" data-uz="'+esc(u.id)+'">Upravit</button></td></tr>'}).join('')+'</tbody></table></div></section>';
  var uloz=function(z){post('doch_nast',z).then(function(){A.toast('Uloženo.')}).catch(function(x){A.toast(x.message,1);kresli()})};
  b.onchange=function(e){var t=e.target;if(!t.dataset.n)return;var z={};z[t.dataset.n]=t.type==='checkbox'?t.checked:t.value;if(t.type==='time'&&!t.value)return;uloz(z)};
  b.onclick=function(e){var t=e.target.closest('button');if(!t)return;
    if(t.dataset.zao!=null){$$('[data-zao]',b).forEach(function(x){x.setAttribute('aria-pressed',x===t)});return uloz({zaokrouhleni:+t.dataset.zao})}
    if(t.dataset.demo)return demo(t.dataset.demo);
    if(t.dataset.uz){var u=U.filter(function(x){return x.id===t.dataset.uz})[0];return uzivatel(u,A,kresli)}
    if(t.dataset.zrus)A.ptej('Zrušit toto zařízení?\n\nPíchačka na něm přestane fungovat, dokud ji někdo znovu neodemkne.',{ok:'Zrušit zařízení',nebezp:1}).then(function(ok){if(!ok)return;post('doch_zarizeni_smaz',{id:+t.dataset.zrus}).then(function(){A.toast('Zařízení zrušeno.');kresli()}).catch(function(x){A.toast(x.message,1)})})};
}).catch(function(x){chyba(b,x)})}

/* ----- ukázková data: vložit (ukáže PINy) / smazat ----- */
function demo(akce){
  var q=akce==='smaz'?A.ptej('Smazat ukázková data docházky?\n\nZmizí 4 ukázkoví lidé „(ukázka)“ a všechny jejich směny, rozpis i historie. Skutečných lidí se to netýká.',{ok:'Smazat',nebezp:1}):
    A.ptej('Vložit ukázková data do docházky?\n\nPřibudou 4 ukázkoví lidé s koncovkou „(ukázka)“ (bez možnosti přihlášení) a jejich směny. Databáze je společná, takže je uvidíte i v Uživatelích na ostrém webu, dokud je nesmažete.',{ok:'Vložit'});
  q.then(function(ok){if(!ok)return;
    post('doch_demo',{akce:akce}).then(function(r){
      if(akce==='smaz'){A.toast('Ukázková data smazána.');return kresli()}
      kresli();
      var dl=document.createElement('dialog');dl.className='dlg dh-dlg';dl.setAttribute('aria-labelledby','dhdm');
      dl.innerHTML='<form method="dialog"><h2 id="dhdm">Ukázková data vložena</h2><p class="mut">Směn: '+r.smen+'. Na píchačce můžete píchat za ukázkové lidi těmito PINy:</p><ul class="dh-zar">'+r.lide.map(function(u){return '<li><b>'+esc(u.jmeno)+'</b><b class="dh-dpin">'+esc(u.pin)+'</b></li>'}).join('')+'</ul><div class="row" style="justify-content:flex-end;margin-top:16px"><button class="btn pri">Rozumím</button></div></form>';
      document.body.appendChild(dl);dl.addEventListener('close',function(){dl.remove()});dl.showModal()}).catch(function(x){A.toast(x.message,1)})})}

/* ----- Přidat záznam: vybrat člověka → předvyplněný aktuální čas; změněný čas jde ke schválení ----- */
function pridat(o){o=o||{};
  get('doch_dnes').then(function(d){
    var PL={};(d.plan||[]).forEach(function(p){(PL[p.uid]=PL[p.uid]||[]).push(p)});
    var L=d.lide.slice().sort(function(a,c){var v=function(x){return x.stav==='prace'?0:PL[x.id]?1:2};return v(a)-v(c)||a.jmeno.localeCompare(c.jmeno,'cs')});
    var dl=document.createElement('dialog');dl.className='dlg dh-dlg dh-pr';dl.setAttribute('aria-labelledby','dhpr');
    document.body.appendChild(dl);
    var zav=function(){try{dl.close()}catch(e){}dl.remove()};
    var seznam=function(){
      dl.innerHTML='<form method="dialog" novalidate><div class="dh-dh"><div><h2 id="dhpr">Přidat záznam</h2><p class="mut">Vyberte, komu zapsat příchod nebo odchod. Čas se předvyplní aktuální.</p></div><button type="button" class="btn ic gh" data-x aria-label="Zavřít">×</button></div>'+
        (L.length?'<ul class="dh-vyb">'+L.map(function(x){var pr=x.stav==='prace',pl=PL[x.id];
          return '<li><button type="button" data-vyb="'+esc(x.id)+'">'+avatar(x)+'<span><b>'+esc(x.jmeno)+'</b><small>'+(pr?'v práci od '+esc(x.od):pl?'směna '+pl.map(function(p){return p.od+'–'+p.do}).join(', '):'dnes bez směny')+'</small></span><i class="'+(pr?'od':'pr')+'">'+(pr?'Odchod':'Příchod')+'</i></button></li>'}).join('')+'</ul>':'<p class="mut">Docházku zatím nikdo neeviduje.</p>')+
        '<div class="dh-db"><button type="button" class="btn sm gh" data-cela>Zapsat celou směnu jiný den</button><span style="flex:1"></span><button type="button" class="btn gh" data-x>Zavřít</button></div></form>';
      var b=$('[data-vyb]',dl);if(b)b.focus()};
    var formular=function(x){var od=x.stav==='prace',t=new Date(),den0=dnesS(),cas0=pad(t.getHours())+':'+pad(t.getMinutes()),cas0t=String(t.getHours())+':'+pad(t.getMinutes());
      var pr=od?get('doch_zaznam','&id='+x.zaznam).then(function(r){return r.zaznam}):Promise.resolve(null);
      pr.then(function(z){
        dl.innerHTML='<form method="dialog" novalidate><div class="dh-dh"><div class="dh-prh">'+avatar(x)+'<div><h2 id="dhpr">'+(od?'Odchod':'Příchod')+' – '+esc(x.jmeno)+'</h2><p class="mut">'+(od?'V práci od '+esc(cas(z.prichod))+(z.prichod.slice(0,10)!==den0?' ('+den(z.prichod)+')':''):(PL[x.id]?'Dnes má směnu '+PL[x.id].map(function(p){return p.od+'–'+p.do}).join(', '):'Dnes nemá směnu v rozpisu'))+'</p></div></div><button type="button" class="btn ic gh" data-x aria-label="Zavřít">×</button></div>'+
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
        f.addEventListener('input',stavTxt);stavTxt();
        f.addEventListener('submit',function(e){e.preventDefault();er.hidden=true;
          if(!f.den.value||!f.cas.value){er.textContent='Vyplňte den a čas.';er.hidden=false;return}
          var zm=zmena(),kdo=(ja().jmeno||'administrace'),dt=f.den.value+' '+f.cas.value;
          var pozn=[f.pozn.value.trim(),zm?(od?'Odchod':'Příchod')+' zapsal(a) ručně '+kdo+': '+String(+f.cas.value.slice(0,2))+':'+f.cas.value.slice(3)+(f.den.value!==den0?' ('+den(f.den.value)+')':'')+' místo aktuálního '+cas0t:''].filter(Boolean).join(' · ');
          var body=od?{id:z.id,prichod:z.prichod.slice(0,16),odchod:dt,pauzy:[],poznamka:[z.poznamka,pozn].filter(Boolean).join('\n'),keSchvaleni:zm}:
            {id:0,uid:x.id,prichod:dt,odchod:'',pauzy:[],poznamka:pozn,keSchvaleni:zm};
          $$('button',dl).forEach(function(b){b.disabled=true});
          post('doch_uloz',body).then(function(){zav();A.toast((od?'Odchod':'Příchod')+' '+x.jmeno.split(' ')[0]+' zapsán'+(zm?' – čeká na schválení.':'.'));kresli()})
            .catch(function(y){$$('button',dl).forEach(function(b){b.disabled=false});er.textContent=y.message;er.hidden=false})});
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
function histTxt(h){var p=h.puvodni,n=h.nove;if(!p&&n&&n.pauza)return 'pauza – '+n.pauza;if(!p)return 'vytvořeno: '+(n?cas(n.prichod)+(n.odchod?'–'+cas(n.odchod):''):'');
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
    dl.innerHTML='<form method="dialog" novalidate><div class="dh-dh"><div><h2 id="dhet">'+(z.nova?'Přidat směnu':'Upravit směnu')+'</h2><p class="mut">'+(z.nova?'Záznam se uloží se zdrojem „administrace“.':esc(z.jmeno)+' · '+den(z.prichod)+' '+z.prichod.slice(0,4)+' · <span class="badge '+(STAV[z.stav]||['',''])[0]+'">'+(STAV[z.stav]||['',z.stav])[1]+'</span>'+(z.rucne?' <span class="badge warn">čas zapsán ručně – čeká na schválení</span>':''))+'</p></div><button type="button" class="btn ic gh" data-x aria-label="Zavřít">×</button></div>'+
      '<div class="grid" style="gap:12px">'+(z.nova?'<label class="f">Kdo<select class="inp" name="uid"><option value="">Vyberte…</option>'+lide.map(function(u){return '<option value="'+esc(u.id)+'"'+(u.id===o.uid?' selected':'')+'>'+esc(u.jmeno)+'</option>'}).join('')+'</select></label>':'')+
      '<label class="f">Den příchodu<input class="inp" type="date" name="den" value="'+d0+'"></label>'+
      '<div class="dh-2c"><label class="f">Příchod<input class="inp" type="time" name="pri" value="'+(z.nova?'':cas(z.prichod))+'"></label><label class="f">Odchod<input class="inp" type="time" name="odc" value="'+(z.odchod?cas(z.odchod):'')+'"></label></div><p class="dh-hint">Prázdný odchod = ještě v práci. Odchod dřív než příchod = po půlnoci.</p>'+
      '<label class="f">Poznámka<textarea class="inp" name="pozn" rows="2">'+esc(z.poznamka||'')+'</textarea></label>'+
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
      var body={id:z.nova?0:z.id,uid:z.nova?f.uid.value:undefined,prichod:f.den.value+' '+f.pri.value,odchod:f.odc.value?dt(f.odc.value):'',pauzy:[],poznamka:f.pozn.value,schvalit:!!schvalit};
      $$('button',dl).forEach(function(b){b.disabled=true});
      post('doch_uloz',body).then(function(){zav();A.toast(schvalit?'Uloženo a schváleno.':'Uloženo.');kresli()}).catch(function(x){$$('button',dl).forEach(function(b){b.disabled=false});er.textContent=x.message;er.hidden=false})};
    f.addEventListener('submit',function(e){e.preventDefault();uloz(false)});
    dl.addEventListener('click',function(e){if(e.target===dl)return zav();var t=e.target.closest('button');if(!t)return;
      if(t.hasAttribute('data-x'))return zav();
      if(t.hasAttribute('data-schvalit'))return uloz(true);
      if(t.hasAttribute('data-smaz'))A.ptej('Smazat tuto směnu?\n\nDo hodin se přestane počítat. V historii záznamu zůstane, kdo ji smazal.',{ok:'Smazat',nebezp:1}).then(function(ok){if(!ok)return;post('doch_smaz',{id:z.id}).then(function(){zav();A.toast('Směna smazána.');kresli()}).catch(function(x){er.textContent=x.message;er.hidden=false})})});
    dl.addEventListener('cancel',function(e){e.preventDefault();zav()});
    dl.showModal();(z.nova?(f.uid.value?f.pri:f.uid):f.pri).focus()}).catch(function(x){A.toast(x.message,1)})}

/* ---------------- UŽIVATEL: docházková pole (Uživatelé → Docházka, Docházka → Nastavení) ---------------- */
function uzivatel(u0,api,hotovo){A=api||A;
  get('doch_uziv').then(function(d){var u=d.lide.filter(function(x){return x.id===u0.id})[0];if(!u)throw new Error('Uživatel nenalezen.');
    var dl=document.createElement('dialog');dl.className='dlg dh-dlg';dl.setAttribute('aria-labelledby','dhut');
    var foto=function(){return '<div class="dh-foto">'+avatar(u,'dh-av xl')+'<div class="row"><label class="btn sm gh">Nahrát fotku<input type="file" accept="image/*" hidden data-foto></label>'+(u.foto?'<button type="button" class="btn sm gh" data-fx>Odebrat</button>':'')+'</div></div>'};
    dl.innerHTML='<form method="dialog" novalidate><h2 id="dhut">Docházka – '+esc(u.jmeno)+'</h2><div class="grid" style="gap:14px"><div id="dhf">'+foto()+'</div>'+
      '<label class="sw"><input type="checkbox" name="ev"'+(u.eviduje?' checked':'')+'><span aria-hidden="true"></span>Eviduje docházku (ukáže se na píchačce)</label>'+
      '<label class="sw"><input type="checkbox" name="pf"'+(u.profil?' checked':'')+'><span aria-hidden="true"></span><i class="dh-swt">Smí zaznamenat docházku ze svého účtu<small class="dh-swm">Příchod a odchod v aplikaci obsluhy i v administraci (Moje docházka).</small></i></label>'+
      '<div class="dh-2c"><label class="f">Typ úvazku<select class="inp" name="uv"><option value="">—</option>'+['DPP','DPČ','HPP','OSVČ'].map(function(x){return '<option'+(u.uvazek===x?' selected':'')+'>'+x+'</option>'}).join('')+'</select></label>'+
      '<label class="f">Hodinová sazba (Kč/h)<small>Nepovinné</small><input class="inp" name="sz" inputmode="decimal" value="'+(u.sazba!=null?esc(String(u.sazba).replace('.',',')):'')+'"></label></div>'+
      '<div class="dh-pin"><span><b>PIN pro píchačku</b><small>'+(u.maPin?'Nastavený. Uložený jen jako otisk, zpětně ho nejde zobrazit.':'Zatím nenastavený – bez PINu nejde píchat.')+'</small></span><button type="button" class="btn sm" data-pin>'+(u.maPin?'Vygenerovat nový PIN':'Vygenerovat PIN')+'</button></div><div id="dhpn"></div>'+
      '<p class="err-msg" role="alert" hidden></p></div><div class="row" style="justify-content:flex-end;margin-top:16px"><button type="button" class="btn gh" data-x>Zavřít</button><button type="submit" class="btn pri">Uložit</button></div></form>';
    document.body.appendChild(dl);var f=$('form',dl),er=$('.err-msg',dl),zm=false;
    var zav=function(){try{dl.close()}catch(e){}dl.remove();if(zm&&hotovo)hotovo()};
    var foto2=function(fd){er.hidden=true;KKS.post('doch_foto',fd).then(function(r){u.foto=r.foto||'';zm=true;$('#dhf',dl).innerHTML=foto();A.toast(r.foto?'Fotka nahraná.':'Fotka odebraná.')}).catch(function(x){er.textContent=x.message;er.hidden=false})};
    dl.addEventListener('change',function(e){if(!e.target.hasAttribute('data-foto')||!e.target.files[0])return;var fd=new FormData();fd.append('id',u.id);fd.append('soubor',e.target.files[0]);foto2(fd)});
    dl.addEventListener('click',function(e){if(e.target===dl)return zav();var t=e.target.closest('button');if(!t)return;
      if(t.hasAttribute('data-x'))return zav();
      if(t.hasAttribute('data-fx')){var fd=new FormData();fd.append('id',u.id);fd.append('smazat','1');return foto2(fd)}
      if(t.hasAttribute('data-pin'))(u.maPin?A.ptej('Vygenerovat nový PIN?\n\nStarý PIN přestane platit.',{ok:'Vygenerovat'}):Promise.resolve(true)).then(function(ok){if(!ok)return;
        post('doch_pin',{id:u.id}).then(function(r){u.maPin=true;zm=true;$('#dhpn',dl).innerHTML='<div class="dh-pinok"><b>Nový PIN: '+esc(r.pin.split('').join(' '))+'</b><span>Zobrazí se jen teď – předejte ho: '+esc(u.jmeno)+'.</span></div>'}).catch(function(x){er.textContent=x.message;er.hidden=false})})});
    f.addEventListener('submit',function(e){e.preventDefault();er.hidden=true;
      post('doch_uziv_uloz',{id:u.id,eviduje:f.ev.checked,profil:f.pf.checked,uvazek:f.uv.value,sazba:f.sz.value.trim()}).then(function(){zm=true;A.toast('Uloženo.');zav()}).catch(function(x){er.textContent=x.message;er.hidden=false})});
    dl.addEventListener('cancel',function(e){e.preventDefault();zav()});dl.showModal();f.ev.focus()}).catch(function(x){A&&A.toast(x.message,1)})}

/* ---------------- APLIKACE OBSLUHY: moje docházka ---------------- */
var APPM=null;
/* píchání z vlastního profilu – jen když to správce u člověka povolil */
function pichPanel(d){
  if(d.zapomenuto)return '<div class="dh-pp w"><b>Neukončená směna '+den(d.zapomenuto.den)+' od '+esc(d.zapomenuto.prichod)+'</b><span>Kdy jste ten den odešli? Čas půjde ke schválení vedoucímu a hned se píchne dnešní příchod.</span>'+
    '<div class="dh-zs"><label>Odchod<input class="inp" type="time" data-zt aria-label="Čas odchodu"></label><button type="button" class="dh-pb pr" data-pp="zapomenuto">Uložit a píchnout příchod</button></div><p class="dh-pperr" role="alert" hidden></p></div>';
  if(d.ted)return '<div class="dh-pp"><span class="dh-ppt"><i></i><span>V práci od <b>'+esc(d.ted.od)+'</b> · '+hm(d.ted.min)+'</span></span><button type="button" class="dh-pb od" data-pp="odchod">Odchod</button><p class="dh-pperr" role="alert" hidden></p></div>';
  return '<div class="dh-pp"><span class="dh-ppt"><i class="ne"></i>Nejste v práci</span><button type="button" class="dh-pb pr" data-pp="prichod">Příchod</button><p class="dh-pperr" role="alert" hidden></p></div>'}
function app(el){if(!APPM)APPM=mesicS(new Date());if(!el.innerHTML)el.innerHTML='<p class="ob-sum">Načítám…</p>';
  return get('doch_moje','&mesic='+APPM).then(function(d){var y=+d.mesic.slice(0,4),mo=+d.mesic.slice(5,7),akt=d.mesic===mesicS(new Date()),dn=dnesS();
    var h=(d.profil?pichPanel(d):d.ted&&akt?'<div class="dh-ted"><i></i>Teď v práci od '+esc(d.ted.od)+' · '+hm(d.ted.min)+'</div>':'')+
      '<div class="dh-as">'+(akt?'<div><small>Tento týden</small><b>'+hm(d.tyden)+'</b></div>':'')+'<div><small>'+MES[mo-1].replace(/^./,function(c){return c.toUpperCase()})+(akt?'':' '+y)+'</small><b>'+hm(d.mesicMin)+'</b></div></div>'+
      ((d.plan||[]).length?'<div class="dh-am"><b>Můj rozpis směn</b></div><ul class="dh-al dh-plist">'+d.plan.map(function(p){return '<li'+(p.den===dn?' class="dn"':'')+'><b>'+(p.den===dn?'dnes':den(p.den))+'</b><span>'+p.od+' – '+p.do+(p.poznamka?'<small>'+esc(p.poznamka)+'</small>':'')+'</span><strong>'+hm(p.min)+'</strong></li>'}).join('')+'</ul>':'')+
      '<div class="dh-am"><button type="button" class="ob-ic" data-am="-1" aria-label="Předchozí měsíc">‹</button><b>Odpracováno · '+MES[mo-1]+' '+y+'</b><button type="button" class="ob-ic" data-am="1" aria-label="Další měsíc"'+(akt?' disabled':'')+'>›</button></div>'+
      (d.smeny.length?'<ul class="dh-al">'+d.smeny.map(function(z){var poz=!z.odchod&&z.stav==='ok'?['probíhá','ok']:z.stav==='ke_kontrole'?[z.odchod?'odchod doplněn, čeká na schválení':'neukončeno – při příštím příchodu doplňte odchod','w']:z.rucne?['zapsáno vedoucím, čeká na schválení','w']:z.stav==='schvaleno'?['schváleno vedoucím','']:[z.zdroj==='profil'?'píchnuto z profilu':'',''];
        return '<li><b>'+den(z.prichod)+'</b><span>'+cas(z.prichod)+' – '+(z.odchod?cas(z.odchod):z.stav==='ok'?'teď':'?')+(poz[0]?'<small class="'+poz[1]+'">'+esc(poz[0])+'</small>':'')+'</span><strong>'+(z.odchod||z.stav==='ok'?hm(z.min):'')+'</strong></li>'}).join('')+'</ul>':'<p class="ob-0"><span>V tomto měsíci žádné směny.</span></p>')+
      '<p class="ob-sum">'+(d.profil?'Píchat můžete tady nebo na recepci.':'Píchá se na recepci.')+' Chybu ve směně nahlaste vedoucímu.</p>';
    el.innerHTML=h;
    var chyb=function(t){var p=$('.dh-pperr',el);if(p){p.textContent=t;p.hidden=false}};
    var pichni=function(t,body){$$('[data-pp]',el).forEach(function(x){x.disabled=true});
      post('doch_moje_pichni',body).then(function(r){
        if(r.potreba){app(el);return}
        var pp=$('.dh-pp',el);if(pp){pp.className='dh-pp ok '+(r.akce==='odchod'?'od':'pr');pp.innerHTML='<b class="dh-ppok">'+(r.akce==='odchod'?'Odchod '+esc(r.cas)+(r.min!=null?' · dnes '+hm(r.min):''):'Příchod '+esc(r.cas))+'</b>'+(r.doplneno?'<span>Odchod '+esc(r.doplneno)+' doplněn, čeká na schválení.</span>':'')}
        setTimeout(function(){app(el)},2200)}).catch(function(x){$$('[data-pp]',el).forEach(function(y){y.disabled=false});chyb(x.message)})};
    el.onclick=function(e){var t=e.target.closest('[data-am],[data-pp],[data-ppz]');if(!t)return;
      if(t.dataset.am){var x=new Date(y,mo-1+(+t.dataset.am),1);APPM=mesicS(x);return app(el)}
      if(t.hasAttribute('data-ppz')){app(el);return}
      var a=t.dataset.pp;
      if(a==='zapomenuto'){var v=($('[data-zt]',el)||{}).value;if(!v)return chyb('Zadejte, kdy jste odešli.');return pichni(t,{akce:'zapomenuto',cas:v})}
      /* odchod potvrdit druhým klepnutím, ať se neukončí směna omylem */
      if(a==='odchod'&&!t.hasAttribute('data-ok')){t.setAttribute('data-ok','');t.textContent='Ano, odchod';t.insertAdjacentHTML('afterend','<button type="button" class="dh-pb gh" data-ppz>Zpět</button>');return}
      pichni(t,{akce:a})};
  }).catch(function(x){el.innerHTML='<p class="ob-0"><span>'+esc(x.message)+'</span></p>'})}

window.KKD={admin:admin,uzivatel:uzivatel,app:app};
})();

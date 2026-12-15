/* =====================================================================
   Kemp Krumlov – IMPORT REZERVACÍ ZE STARÉHO SYSTÉMU (Nastavení → Import rezervací, jen správce)
   Vstup: uložená tabulka „Seznam rezervací“ ze starého rezervačního systému
   (HTML s řádky tr#snippet-reservationListControl-rows-…, sloupce Vytvořeno, Termín,
   Pokoj, Číslo rezervace, Hosté, Zdroj, Stav, Produkty, Celkem, Uhrazeno).
   Jedna rezervace může mít víc řádků (víc pokojů se stejným číslem) → u nás jedna rezervace s víc místy.
   Pokoje: CH01–CH20 = Chatka 1–20, PS01–PS11 = Podsadový stan 1–11, _TEEPEE = Teepee.
   1) Náhled nic nezapisuje: souhrn, nesedící pokoje, kolize se stávajícími rezervacemi, součty.
   2) Až po kliknutí „Naimportovat“ (a potvrzení) se rezervace uloží – číslo přidělí server,
      obsazenost ověří znovu. E-maily se neposílají (hosté nemají e-mail, zakládá je správce).
   3) Každý import má své označení (r.imp) – jde celý vrátit (smazat) tlačítkem „Vrátit import“.
   ===================================================================== */
(function(){
'use strict';
var esc=function(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var kc=function(n){return Math.round(n).toLocaleString('cs-CZ')+' Kč'};
var dt=function(s){var p=String(s||'').split('-');return p.length===3?(+p[2])+'. '+(+p[1])+'. '+p[0]:s};
var pl=function(n,a,b,c){return n===1?a:n>=2&&n<=4?b:c};
var CSS='.im-sum{display:flex;gap:10px;flex-wrap:wrap;margin:14px 0 0}.im-sum>div{flex:1 1 120px;border-radius:14px;padding:12px 14px;background:var(--bg)}.im-sum b{display:block;font-size:24px;line-height:1.15}.im-sum small{font-weight:700;color:var(--mut)}'+
 '.im-sum .ok{background:var(--okBg);color:var(--ok)}.im-sum .ok small,.im-sum .err small,.im-sum .warn small{color:inherit}.im-sum .err{background:var(--errBg);color:var(--err)}.im-sum .warn{background:var(--warnBg);color:var(--warn)}'+
 '.im-pr{margin:14px 0 0;padding:0;list-style:none}.im-pr li{padding:9px 12px;border-radius:10px;margin:0 0 6px;font-size:14px;background:var(--warnBg);color:var(--warn)}.im-pr li.err{background:var(--errBg);color:var(--err)}.im-pr li.ok{background:var(--okBg);color:var(--ok)}'+
 '.im-tw{overflow:auto;margin:14px 0 0;border:1px solid var(--line);border-radius:12px;max-height:520px}.im-t{width:100%;border-collapse:collapse;font-size:13.5px}.im-t th,.im-t td{padding:7px 10px;border-top:1px solid var(--line);text-align:left;vertical-align:top}'+
 '.im-t th{position:sticky;top:0;background:var(--card);border-top:0;font-size:12.5px;color:var(--mut);white-space:nowrap}.im-t td.n{text-align:right;white-space:nowrap}.im-t tr.x td{background:var(--errBg)}.im-t tr.u td{color:var(--mut)}'+
 '.im-st{font-weight:700;white-space:nowrap}.im-st.ok{color:var(--ok)}.im-st.err{color:var(--err)}.im-st.u{color:var(--mut)}'+
 '.im-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:14px 0 0}.im-drop{display:block;border:2px dashed var(--line);border-radius:14px;padding:22px;text-align:center;cursor:pointer;margin:12px 0 0}.im-drop.on{border-color:var(--sun);background:var(--warnBg)}'+
 '.im-drop input{display:block;margin:10px auto 0}';

/* ---------- čtení tabulky ze starého systému ---------- */
function bunka(td){return td?td.textContent.replace(/\s+/g,' ').trim():''}
function castka(s){var n=parseFloat(String(s||'').replace(/Kč/g,'').replace(/[\s ]/g,'').replace(',','.'));return isFinite(n)?n:0}
function termin(s){var m=String(s).match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})?\s*-\s*(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);if(!m)return null;
  var z=function(x){return ('0'+x).slice(-2)};return {od:(m[3]||m[6])+'-'+z(m[2])+'-'+z(m[1]),do:m[6]+'-'+z(m[5])+'-'+z(m[4])}}
function datum(s){var m=String(s).match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);return m?m[3]+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[1]).slice(-2):''}
function misto(pokoj){var k=String(pokoj).split(/[\s\[]/)[0].toUpperCase(),m;
  if((m=k.match(/^CH0*(\d+)$/)))return 'chatka-'+m[1];if((m=k.match(/^PS0*(\d+)$/)))return 'podsad-'+m[1];if(/^_?TEEPEE\d*$/.test(k))return 'teepee-1';return null}
function znamaMista(){var o={};(window.KKR&&KKR.SKUPINY||[]).forEach(function(g){g.c.forEach(function(c){o[g.k+'-'+c]=1})});return o}
function nazev(m){return window.KKR&&KKR.nazev?KKR.nazev(m):m}
function noci(od,dk){return Math.max(0,Math.round((new Date(dk+'T12:00')-new Date(od+'T12:00'))/864e5))}

function rozeber(text){
  var doc=new DOMParser().parseFromString(/<table/i.test(text)?text:'<table>'+text+'</table>','text/html');
  var tr=[].slice.call(doc.querySelectorAll('tr[id^="snippet-reservationListControl-rows-"]'));
  var radky=[],smazane=0,chyby=[];
  tr.forEach(function(t){var td=t.querySelectorAll(':scope>td');
    var del=t.querySelector('[data-deleted]');if(del&&del.getAttribute('data-deleted')==='1'){smazane++;return}
    if(td.length<13){chyby.push('Řádek '+t.id.replace(/\D/g,'')+' má nečekaný tvar – přeskočen.');return}
    var tm=termin(bunka(td[2])),pr=bunka(td[10]),u=pr.match(/Ubytování\s*\(([^)]*)\)/),os=u&&u[1].match(/(\d+)\s*os/);
    var dite=0;(pr.match(/(\d+)x[^,]*Dítě/g)||[]).forEach(function(x){dite+=parseInt(x,10)||0});
    radky.push({rid:t.id.replace(/\D/g,''),vytv:datum(bunka(td[1])),tm:tm,pokoj:bunka(td[3]),misto:misto(bunka(td[3])),cislo:bunka(td[4]),hoste:bunka(td[5]),
      zdroj:bunka(td[8]),stav:bunka(td[9]),prod:pr,osob:os?+os[1]:0,diteKusu:dite,cena:castka(bunka(td[11])),uhrazeno:castka(bunka(td[12]))})});
  var hl=doc.querySelector('.grid-paginator'),celkem=null;if(hl){var m=hl.textContent.replace(/\s+/g,' ').match(/Celková částka:\s*([\d\s ,]+)Kč/);if(m)celkem=castka(m[1])}
  return {radky:radky,smazane:smazane,chyby:chyby,celkem:celkem}}

/* řádky → rezervace (podle čísla) + kontrola proti tomu, co už v systému je */
function sestav(D){
  var zn=znamaMista(),sk={},poradi=[];
  D.radky.forEach(function(x){if(!sk[x.cislo]){sk[x.cislo]=[];poradi.push(x.cislo)}sk[x.cislo].push(x)});
  var vse=(window.KKR?KKR.vse():[]).filter(function(r){return r.stav!=='zru'&&!r.ukazka}),uz={};
  vse.forEach(function(r){if(r.puvodni)uz[r.puvodni]=r});
  var obs={};vse.forEach(function(r){(r.mista||[]).forEach(function(m){(obs[m]=obs[m]||[]).push(r)})});
  var L=poradi.map(function(c){var a=sk[c],x0=a[0],chyby=[],tm=x0.tm;
    if(!tm)chyby.push('nečitelný termín');
    if(a.some(function(x){return !x.tm||!tm||x.tm.od!==tm.od||x.tm.do!==tm.do}))chyby.push('řádky mají různé termíny');
    var mista=[];a.forEach(function(x){if(!x.misto||!zn[x.misto])chyby.push('neznámý pokoj „'+x.pokoj+'“');else if(mista.indexOf(x.misto)<0)mista.push(x.misto)});
    var n=tm?noci(tm.od,tm.do):0,jm=[];a.forEach(function(x){x.hoste.split(',').forEach(function(s){s=s.trim();if(s&&jm.indexOf(s)<0)jm.push(s)})});
    var osob=0,dite=0;a.forEach(function(x){osob+=x.osob;dite+=n?Math.round(x.diteKusu/n):0});
    var r={puvodni:c,jmeno:jm.join(', ')||'(bez jména)',od:tm&&tm.od,do:tm&&tm.do,noci:n,mista:mista,osoby:{dosp:Math.max(0,osob-dite),dite:dite},cena:a.reduce(function(s,x){return s+x.cena},0),
      uhrazeno:a.reduce(function(s,x){return s+x.uhrazeno},0),vytv:x0.vytv,zdroj:x0.zdroj,radku:a.length,chyby:chyby,kolize:[],uz:uz[c]||null};
    if(!chyby.length&&!r.uz)r.mista.forEach(function(m){(obs[m]||[]).forEach(function(q){if(q.od<r.do&&r.od<q.do)r.kolize.push(nazev(m)+' – '+(q.cislo||'')+' '+(q.jmeno||'')+' ('+dt(q.od)+' – '+dt(q.do)+')')})});
    return r});
  /* kolize uvnitř souboru (dvě rezervace na stejném místě ve stejnou noc) */
  L.forEach(function(r,i){if(r.chyby.length)return;L.slice(i+1).forEach(function(q){if(q.chyby.length||!(q.od<r.do&&r.od<q.do))return;
    r.mista.filter(function(m){return q.mista.indexOf(m)>=0}).forEach(function(m){r.kolize.push(nazev(m)+' – v souboru i '+q.puvodni);q.kolize.push(nazev(m)+' – v souboru i '+r.puvodni)})})});
  L.forEach(function(r){r.ok=!r.chyby.length&&!r.kolize.length&&!r.uz});
  L.sort(function(a,b){return String(a.od).localeCompare(String(b.od))||a.puvodni.localeCompare(b.puvodni)});
  return L}

function zaznam(r,ja,imp){var t=Date.now();
  return {jmeno:r.jmeno,od:r.od,do:r.do,mista:r.mista.slice(),dalsi:{stan:0,karavan:0},osoby:r.osoby,doplnky:{},cena:Math.round(r.cena),stav:'pot',zdroj:'rucne',kdo:ja,
    telefon:'',email:'',zprava:'',puvodni:r.puvodni,imp:imp,
    hist:[{t:t,kdo:ja,co:'Převzato ze starého rezervačního systému: č. '+r.puvodni+(r.vytv?', vytvořeno '+dt(r.vytv):'')+(r.zdroj?' ('+r.zdroj+')':'')+'. Cena převzata '+kc(r.cena)+(r.uhrazeno?', uhrazeno '+kc(r.uhrazeno):', nic uhrazeno')+'.'}]}}

/* ---------- obrazovka ---------- */
/* stav drží modul – administrace může Nastavení překreslit (synchronizace), náhled ani průběh importu se tím neztratí */
var D=null,L=null,soubor='',bezi=false,vysl=null,BOX=null;
function view(box,o){
  BOX=box;var ptej=o.ptej,toast=o.toast;
  if(!document.getElementById('im-css')){var s=document.createElement('style');s.id='im-css';s.textContent=CSS;document.head.appendChild(s)}
  var ja=function(){return (KK.auth.meSync()||{}).jmeno||'Správce'};
  var importy=function(){var o2={};(window.KKR?KKR.vse():[]).forEach(function(r){if(r.imp){(o2[r.imp]=o2[r.imp]||[]).push(r)}});return o2};
  function kresli(){
    var I=importy(),ik=Object.keys(I).sort().reverse();
    var h='<section class="card"><h2>Import rezervací ze starého systému</h2><p class="mut">Nahrajte uloženou tabulku „Seznam rezervací“ ze starého rezervačního systému (soubor .html nebo .txt). '+
      'Nejdřív se ukáže <b>náhled</b> – nic se neukládá. Rezervace s víc řádky (víc pokojů pod jedním číslem) se spojí do jedné. Pokoje: CH01–CH20 → Chatka 1–20, PS01–PS11 → Podsadový stan 1–11, _TEEPEE → Teepee.</p>'+
      '<label class="im-drop" id="im-drop"><b>Vyberte soubor</b> nebo ho sem přetáhněte<input type="file" id="im-f" accept=".html,.htm,.txt,text/html,text/plain"></label>';
    if(L){var ok=L.filter(function(r){return r.ok}),ko=L.filter(function(r){return r.kolize.length&&!r.uz&&!r.chyby.length}),ch=L.filter(function(r){return r.chyby.length}),uz=L.filter(function(r){return r.uz});
      var sum=function(a,f){return a.reduce(function(s,r){return s+f(r)},0)},cel=sum(L,function(r){return r.cena}),mist=sum(L,function(r){return r.mista.length});
      h+='<p style="margin:16px 0 0"><b>'+esc(soubor)+'</b> · '+D.radky.length+' '+pl(D.radky.length,'řádek','řádky','řádků')+(D.smazane?' · '+D.smazane+' smazaných přeskočeno':'')+'</p>'+
        '<div class="im-sum"><div><b>'+L.length+'</b><small>rezervací</small></div><div><b>'+mist+'</b><small>míst (chatky, stany)</small></div><div><b>'+sum(L,function(r){return r.noci*r.mista.length})+'</b><small>nocí celkem</small></div>'+
        '<div><b>'+sum(L,function(r){return r.osoby.dosp+r.osoby.dite})+'</b><small>osob</small></div><div><b>'+kc(cel)+'</b><small>celkem'+(D.celkem!=null?(Math.abs(D.celkem-cel)<1?' – sedí se souborem':' – v souboru '+kc(D.celkem)+'!'):'')+'</small></div></div>'+
        '<div class="im-sum"><div class="ok"><b>'+ok.length+'</b><small>připraveno k importu · '+kc(sum(ok,function(r){return r.cena}))+'</small></div><div class="'+(ko.length?'err':'')+'"><b>'+ko.length+'</b><small>kolize – přeskočí se</small></div>'+
        '<div class="'+(ch.length?'err':'')+'"><b>'+ch.length+'</b><small>nesedící pokoje / termíny</small></div><div class="'+(uz.length?'warn':'')+'"><b>'+uz.length+'</b><small>už v systému</small></div></div>';
      var P=[];D.chyby.forEach(function(c){P.push(['warn',c])});
      ch.forEach(function(r){P.push(['err',r.puvodni+' '+r.jmeno+': '+r.chyby.join(', ')])});
      ko.forEach(function(r){P.push(['err',r.puvodni+' '+r.jmeno+' ('+dt(r.od)+' – '+dt(r.do)+'): obsazeno – '+r.kolize.join('; ')])});
      L.filter(function(r){return r.uhrazeno>0}).forEach(function(r){P.push(['warn',r.puvodni+' '+r.jmeno+': ve starém systému uhrazeno '+kc(r.uhrazeno)+' – platbu zapište ručně.'])});
      if(!P.length)P.push(['ok','Všechny pokoje sedí na naše místa a žádná rezervace se nekryje s tím, co už v systému je.']);
      h+='<ul class="im-pr">'+P.map(function(p){return '<li class="'+p[0]+'">'+esc(p[1])+'</li>'}).join('')+'</ul>';
      h+='<p class="mut" style="margin:12px 0 0;font-size:13.5px">Rezervace se uloží jako <b>potvrzené</b>, nezaplacené (bez zálohy, platí se celá částka), s převzatou cenou ze starého systému a zdrojem „Administrace / obsluha“. Původní číslo zůstane v historii rezervace a jde podle něj hledat. Hostům nic nepřijde.</p>';
      h+='<div class="im-bar">'+(ok.length?'<button type="button" class="btn pri" data-im="go"'+(bezi?' disabled':'')+'>Naimportovat '+ok.length+' '+pl(ok.length,'rezervaci','rezervace','rezervací')+'</button>':'')+'<button type="button" class="btn" data-im="zrus"'+(bezi?' disabled':'')+'>Zavřít náhled</button></div>';
      h+='<div class="im-tw"><table class="im-t"><thead><tr><th>Původní č.</th><th>Jméno</th><th>Termín</th><th>Místa</th><th>Osob</th><th>Cena</th><th>Stav</th></tr></thead><tbody>'+
        L.map(function(r){var st=r.uz?['u','už je v systému ('+(r.uz.cislo||'')+')']:r.chyby.length?['err','nesedí']:r.kolize.length?['err','kolize']:['ok','k importu'];
          return '<tr class="'+(r.ok?'':r.uz?'u':'x')+'"><td>'+esc(r.puvodni)+'</td><td>'+esc(r.jmeno)+'</td><td style="white-space:nowrap">'+esc(dt(r.od))+' – '+esc(dt(r.do))+'<br><small class="mut">'+r.noci+' '+pl(r.noci,'noc','noci','nocí')+'</small></td>'+
            '<td>'+esc(r.mista.map(function(m){return nazev(m).replace('Podsadový stan','Stan')}).join(', '))+'</td><td class="n">'+(r.osoby.dosp+r.osoby.dite)+(r.osoby.dite?'<br><small class="mut">'+r.osoby.dite+' '+pl(r.osoby.dite,'dítě','děti','dětí')+'</small>':'')+'</td><td class="n">'+kc(r.cena)+'</td><td><span class="im-st '+st[0]+'">'+esc(st[1])+'</span></td></tr>'}).join('')+'</tbody></table></div>';
    }
    if(vysl)h+='<ul class="im-pr">'+vysl.map(function(p){return '<li class="'+p[0]+'">'+esc(p[1])+'</li>'}).join('')+'</ul>';
    h+='</section>';
    if(ik.length)h+='<section class="card" style="margin-top:16px"><h2>Provedené importy</h2><p class="mut">Import jde celý vrátit – smažou se jen rezervace z tohoto importu. Rezervace, které už mají ubytované hosty nebo platbu, raději opravte ručně.</p>'+
      ik.map(function(k){var a=I[k],c=a.reduce(function(s,r){return s+(+r.cena||0)},0);return '<div class="im-bar" style="justify-content:space-between;border-top:1px solid var(--line);padding-top:12px"><span><b>'+esc(new Date(+k.replace(/\D/g,'')||0).toLocaleString('cs-CZ',{day:'numeric',month:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'}))+'</b> · '+a.length+' '+pl(a.length,'rezervace','rezervace','rezervací')+' · '+kc(c)+'</span><button type="button" class="btn dan" data-im="vrat" data-k="'+esc(k)+'"'+(bezi?' disabled':'')+'>Vrátit import</button></div>'}).join('')+'</section>';
    if(BOX&&BOX.isConnected===false){var nb=document.getElementById('kkimp');if(nb)BOX=nb}if(BOX)BOX.innerHTML=h}
  function nacti(f){if(!f)return;soubor=f.name;vysl=null;var rd=new FileReader();rd.onload=function(){try{D=rozeber(String(rd.result||''));if(!D.radky.length){L=null;toast('V souboru jsem nenašel žádné rezervace – je to tabulka ze starého systému?',1);kresli();return}L=sestav(D);kresli()}catch(e){toast('Soubor se nepodařilo přečíst: '+e.message,1)}};rd.readAsText(f,'utf-8')}
  function importuj(){var ok=L.filter(function(r){return r.ok});if(!ok.length)return;
    ptej('Naimportovat '+ok.length+' '+pl(ok.length,'rezervaci','rezervace','rezervací')+' za '+kc(ok.reduce(function(s,r){return s+r.cena},0))+'?\n\nUloží se na ostrý web jako potvrzené a nezaplacené. Hostům nic nepřijde. Import půjde celý vrátit.',{ok:'Naimportovat'}).then(function(a){if(!a)return;
      bezi=true;kresli();var imp='imp'+Date.now(),kdo=ja(),i=0,hot=0,ch=[];
      var krok=function(){if(i>=ok.length){bezi=false;
          KK.zaznam('Rezervace','import ze starého systému ('+soubor+'): '+hot+' rezervací'+(ch.length?', '+ch.length+' se nepovedlo':''));
          vysl=[[ch.length?'warn':'ok','Naimportováno '+hot+' z '+ok.length+' rezervací.']].concat(ch.map(function(c){return ['err',c]}));
          L=sestav(D);kresli();toast('Naimportováno '+hot+' '+pl(hot,'rezervace','rezervace','rezervací')+'.',ch.length?1:0);return}
        var r=ok[i++],z=zaznam(r,kdo,imp);
        try{if(window.KKS&&KKS.on)KKS.novaRez(z);else KKR.pridej(z);hot++}catch(e){ch.push(r.puvodni+' '+r.jmeno+': '+e.message)}
        toast('Importuji '+i+' / '+ok.length+'…');setTimeout(krok,30)};
      setTimeout(krok,30)})}
  function vrat(k){var a=importy()[k]||[];if(!a.length)return;var zm=a.filter(function(r){return r.stav==='uby'||r.stav==='odj'||(r.platba&&r.platba.stav&&r.platba.stav!=='ceka')});
    ptej('Vrátit import – smazat '+a.length+' '+pl(a.length,'rezervaci','rezervace','rezervací')+'?\n\n'+(zm.length?'Pozor: '+zm.length+' z nich už má ubytované hosty nebo platbu.\n\n':'')+'Smažou se jen rezervace z tohoto importu, ostatní zůstanou.',{ok:'Smazat '+a.length,nebezp:1}).then(function(ok){if(!ok)return;
      try{KKR.obnov(KKR.vse().filter(function(r){return r.imp!==k}))}catch(e){toast(e.message,1);return}
      KK.zaznam('Rezervace','vrácen import ze starého systému: smazáno '+a.length+' rezervací');vysl=[['ok','Import vrácen – smazáno '+a.length+' rezervací.']];if(D)L=sestav(D);kresli();toast('Import vrácen.')})}
  box.addEventListener('change',function(e){if(e.target.id==='im-f')nacti(e.target.files[0])});
  box.addEventListener('dragover',function(e){var d=e.target.closest&&e.target.closest('#im-drop');if(d){e.preventDefault();d.classList.add('on')}});
  box.addEventListener('dragleave',function(e){var d=e.target.closest&&e.target.closest('#im-drop');if(d)d.classList.remove('on')});
  box.addEventListener('drop',function(e){var d=e.target.closest&&e.target.closest('#im-drop');if(!d)return;e.preventDefault();d.classList.remove('on');nacti(e.dataTransfer.files[0])});
  box.addEventListener('click',function(e){var b=e.target.closest('[data-im]');if(!b||bezi)return;var a=b.getAttribute('data-im');
    if(a==='go')importuj();else if(a==='zrus'){D=L=null;vysl=null;kresli()}else if(a==='vrat')vrat(b.getAttribute('data-k'))});
  kresli()}
window.KKI={view:view,rozeber:rozeber,sestav:sestav,zaznam:zaznam};
})();

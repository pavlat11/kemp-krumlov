/* Rozpis směn podle sdíleného odkazu (bez přihlášení): rozpis.html?t=<odkaz>
   Jen čtení. Osobní odkaz = vlastní směny, týmový = kdo kdy slouží (bez PINů, mezd a docházky). */
(function(){'use strict';
var $=function(s){return document.querySelector(s)};
var esc=function(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var DNY=['neděle','pondělí','úterý','středa','čtvrtek','pátek','sobota'],MES=['ledna','února','března','dubna','května','června','července','srpna','září','října','listopadu','prosince'];
var tok=(new URLSearchParams(location.search).get('t')||'').replace(/[^a-f0-9]/g,''),tyd=0;
var dt=function(s){return new Date(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10))};
var ds=function(d){return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2)};
var hod=function(m){var h=Math.round(m/6)/10;return String(h).replace('.',',')+' h'};
function nacti(){var x=new XMLHttpRequest();x.open('GET','../api/?a=doch_rozpis_sdil&t='+tok+'&tyden='+tyd);
  x.onload=function(){var d;try{d=JSON.parse(x.responseText)}catch(e){d={chyba:'Nepodařilo se načíst.'}}if(d.chyba)return chyba(d.chyba);kresli(d)};
  x.onerror=function(){chyba('Nepodařilo se načíst. Zkontrolujte připojení.')};x.send()}
function chyba(t){$('#rz').innerHTML='<div class="rz-card rz-err"><b>'+esc(t)+'</b></div>';$('#rztisk').hidden=true}
function kresli(d){var o=d.typ==='osoba';$('#rzkdo').textContent=o?d.jmeno:'Celý tým · Kemp Krumlov';document.title=(o?d.jmeno+' – ':'')+'Rozpis směn · Kemp Krumlov';
  var D={};d.smeny.forEach(function(s){(D[s.den]=D[s.den]||[]).push(s)});
  var a=dt(d.od),b=dt(d.do),h='',cel=0,n=0;
  var tt=function(d1){return d1.getDate()+'. '+MES[d1.getMonth()]};
  h+='<div class="rz-nav"><button type="button" class="rz-btn" data-t="-1"'+(d.tyden<=-4?' disabled':'')+' aria-label="Předchozí týden">‹</button><b>'+tt(a)+' – '+tt(new Date(b.getTime()-864e5))+'</b><button type="button" class="rz-btn" data-t="1"'+(d.tyden>=8?' disabled':'')+' aria-label="Další týden">›</button>'+(d.tyden?'<button type="button" class="rz-btn rz-gh" data-t="0">Tento týden</button>':'')+'</div>';
  for(var x=new Date(a);x<b;x.setDate(x.getDate()+1)){var s=ds(x),S=D[s]||[],we=x.getDay()===0||x.getDay()===6;
    if(o&&!S.length)continue;
    var mi=function(t){var a=t.split(':');return +a[0]*60+(+a[1])};S.sort(function(p,q){return (p.profese||'~').localeCompare(q.profese||'~','cs')||mi(p.od)-mi(q.od)});
    h+='<section class="rz-den'+(s===d.dnes?' dn':'')+(we?' we':'')+'"><h2>'+(s===d.dnes?'<i>dnes</i> ':'')+DNY[x.getDay()]+' '+x.getDate()+'. '+(x.getMonth()+1)+'.</h2>'+
      (S.length?'<ul>'+S.map(function(p){cel+=p.min;n++;return '<li style="--pc:'+esc(p.barva||'#8a9590')+'"><b class="rz-cas">'+esc(p.od)+' – '+esc(p.do)+'</b><span>'+(o?'':'<b>'+esc(p.kdo)+'</b>')+(p.profese?'<i class="rz-prf">'+esc(p.profese)+'</i>':'')+(p.pozn?'<small>'+esc(p.pozn)+'</small>':'')+'</span>'+(o?'<em>'+hod(p.min)+'</em>':'')+'</li>'}).join('')+'</ul>':'<p class="rz-mut">Nikdo nemá směnu.</p>')+'</section>'}
  if(o)h+=n?'<p class="rz-sum">Celkem '+n+' '+(n===1?'směna':n<5?'směny':'směn')+' · '+hod(cel)+'</p>':'<div class="rz-card"><b>V těchto dvou týdnech nemáte naplánovanou směnu.</b></div>';
  h+='<p class="rz-mut rz-pat">Rozpis se může změnit – před směnou se sem podívejte znovu. Docházku dál píchejte na recepci.</p>';
  $('#rz').innerHTML=h;$('#rztisk').hidden=false}
document.addEventListener('click',function(e){var t=e.target.closest&&e.target.closest('[data-t]');if(t){tyd=t.dataset.t==='0'?0:tyd+(+t.dataset.t);nacti()}});
$('#rztisk').onclick=function(){print()};
if(!tok)chyba('Odkaz není úplný. Otevřete ho znovu ze zprávy od vedoucího.');else nacti();
})();

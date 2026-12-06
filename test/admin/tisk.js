/* =====================================================================
   Kemp Krumlov – JEDNO TLAČÍTKO „TISK“ pro celou administraci
   Všechny tisky a exporty (tisk / PDF, Excel, CSV) se otevírají stejně:
   tlačítko „Tisk ▾“ → nabídka, co jde vytisknout nebo stáhnout.
   - KKTisk.btn({kde, ikona, cls, popis})   HTML tlačítka (data-tiskmenu="kde")
   - KKTisk.otevri(tlačítko, {nadpis, pod, polozky:[…]})
       položka: {t:'Název', p:'popis', f:'pdf'|'xlsx'|'csv', akce:function(){…}}
                {skupina:'Nadpis skupiny'}
                {t:'Jen pro jednoho…', f:'pdf', vyber:[[hodnota,'text'],…], akce:function(hodnota){…}}
   Žádná systémová okna; nabídka se zavře klepnutím mimo, Esc nebo výběrem.
   ===================================================================== */
(function(){
'use strict';
var esc=function(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var sv=function(p,s){return '<svg viewBox="0 0 24 24" width="'+(s||16)+'" height="'+(s||16)+'" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>'};
var IK={
  tisk:'<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  dolu:'<path d="M6 9l6 6 6-6"/>',
  xlsx:'<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 8l8 8M16 8l-8 8"/>',
  csv:'<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>'
};
var FMT={pdf:['Tisk · PDF','tk-fp'],xlsx:['Excel','tk-fx'],csv:['CSV','tk-fc']};
var otevrene=null;

function btn(o){o=o||{};
  if(o.ikona)return '<button type="button" class="'+(o.cls||'')+' tk-ib" data-tiskmenu="'+esc(o.kde||'')+'" aria-haspopup="menu" aria-expanded="false" aria-label="'+esc(o.popis||'Tisk a export')+'" title="Tisk a export">'+sv(IK.tisk,22)+'</button>';
  return '<button type="button" class="btn sm tk-btn'+(o.cls?' '+o.cls:'')+'" data-tiskmenu="'+esc(o.kde||'')+'" aria-haspopup="menu" aria-expanded="false" title="'+esc(o.popis||'Tisk a export')+'">'+sv(IK.tisk,16)+'<span>'+esc(o.text||'Tisk')+'</span>'+sv(IK.dolu,14).replace('<svg','<svg class="tk-sip"')+'</button>'}

function zavri(vratFokus){if(!otevrene)return;var o=otevrene;otevrene=null;
  o.el.remove();o.za&&o.za.remove();o.btn.setAttribute('aria-expanded','false');
  document.removeEventListener('mousedown',o.mimo,true);document.removeEventListener('touchstart',o.mimo,true);document.removeEventListener('keydown',o.klav,true);
  window.removeEventListener('resize',o.res);window.removeEventListener('scroll',o.scr,true);
  if(vratFokus)try{o.btn.focus()}catch(e){}}

function polozka(x,i){var f=FMT[x.f]||FMT.pdf,ik=x.f==='xlsx'?IK.xlsx:x.f==='csv'?IK.csv:IK.tisk;
  if(x.skupina)return '<div class="tk-sk" role="presentation">'+esc(x.skupina)+'</div>';
  var hl='<i class="tk-ik '+f[1]+'">'+sv(ik,18)+'</i><span class="tk-tx"><b>'+esc(x.t)+'</b>'+(x.p?'<small>'+esc(x.p)+'</small>':'')+'</span><em class="tk-f '+f[1]+'">'+f[0]+'</em>';
  if(x.vyber)return '<label class="tk-it tk-sel" data-i="'+i+'">'+hl+'<select class="inp" data-i="'+i+'" aria-label="'+esc(x.t)+'"><option value="">Vyberte…</option>'+x.vyber.map(function(v){return '<option value="'+esc(v[0])+'">'+esc(v[1])+'</option>'}).join('')+'</select></label>';
  return '<button type="button" class="tk-it" role="menuitem" data-i="'+i+'"'+(x.vypnuto?' disabled':'')+'>'+hl+'</button>'}

function otevri(b,o){if(otevrene&&otevrene.btn===b)return zavri(true);zavri();
  var P=(o.polozky||[]).filter(Boolean);if(!P.length)return;
  var kam=b.closest('dialog')||document.body,mob=window.matchMedia('(max-width:600px)').matches;
  var el=document.createElement('div');el.className='tk-menu'+(mob?' tk-mob':'');el.setAttribute('role','menu');el.setAttribute('aria-label',o.nadpis||'Tisk a export');
  el.innerHTML='<div class="tk-hl"><b>'+esc(o.nadpis||'Tisk a export')+'</b>'+(o.pod?'<small>'+esc(o.pod)+'</small>':'')+'</div><div class="tk-po">'+P.map(polozka).join('')+'</div>'+
    (mob?'<button type="button" class="btn gh tk-zr" data-zr>Zavřít</button>':'');
  var za=null;if(mob){za=document.createElement('div');za.className='tk-za';kam.appendChild(za)}
  kam.appendChild(el);b.setAttribute('aria-expanded','true');
  var umisti=function(){if(mob)return;var r=b.getBoundingClientRect(),w=el.offsetWidth,h=el.offsetHeight,vw=document.documentElement.clientWidth,vh=window.innerHeight;
    var x=Math.min(Math.max(8,r.right-w),vw-w-8),y=r.bottom+6;if(y+h>vh-8&&r.top-h-6>8)y=r.top-h-6;
    el.style.left=x+'px';el.style.top=Math.max(8,y)+'px'};
  umisti();
  var spust=function(i,v){var x=P[i];if(!x||x.vypnuto)return;zavri(true);setTimeout(function(){try{x.vyber?x.akce(v):x.akce()}catch(e){if(window.console)console.error(e)}},30)};
  el.addEventListener('click',function(e){if(e.target.closest('[data-zr]'))return zavri(true);var t=e.target.closest('button.tk-it');if(t)spust(+t.dataset.i)});
  el.addEventListener('change',function(e){var s=e.target;if(s.tagName==='SELECT'&&s.value)spust(+s.dataset.i,s.value)});
  if(za)za.addEventListener('click',function(){zavri(true)});
  var it=function(){return [].slice.call(el.querySelectorAll('.tk-it:not([disabled]):not(label),.tk-sel select'))};
  var o2={el:el,za:za,btn:b,
    mimo:function(e){if(!el.contains(e.target)&&!b.contains(e.target)&&e.target!==za)zavri()},
    klav:function(e){if(e.key==='Escape'){e.preventDefault();e.stopPropagation();return zavri(true)}
      if(e.key==='Tab')return zavri();
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){if(document.activeElement&&document.activeElement.tagName==='SELECT'&&e.altKey)return;var L=it(),i=L.indexOf(document.activeElement);e.preventDefault();i=e.key==='ArrowDown'?(i+1)%L.length:(i<=0?L.length-1:i-1);L[i].focus()}},
    res:function(){zavri()},scr:function(e){if(!el.contains(e.target))umisti()}};
  otevrene=o2;
  setTimeout(function(){document.addEventListener('mousedown',o2.mimo,true);document.addEventListener('touchstart',o2.mimo,true)},0);
  document.addEventListener('keydown',o2.klav,true);window.addEventListener('resize',o2.res);window.addEventListener('scroll',o2.scr,true);
  var L=it();if(L[0])L[0].focus({preventScroll:true})}

window.KKTisk={btn:btn,otevri:otevri,zavri:zavri};
})();

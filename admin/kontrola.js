/* =====================================================================
   Kemp Krumlov – KONTROLA SYSTÉMU (Nastavení → Kontrola systému, jen správce)
   Jedním tlačítkem projde server, databázi, složky, automatické úlohy,
   e-maily, platby, stav řeky, ceník, docházku, uživatele a aplikaci
   a u každé věci ukáže zelenou / oranžovou / červenou s radou, co dělat.
   Kontroly jen čtou – nic nemění ani nemažou (api/kontrola.php).
   Zkušební e-mail odejde jen po výslovném kliknutí.
   Poslední výsledek se ukládá na serveru (kdo, kdy) a do Záznamu akcí.
   ===================================================================== */
(function(){
'use strict';
var esc=function(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var F=function(t){return new Date(t).toLocaleString('cs-CZ',{day:'numeric',month:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'})};
var sv=function(p,s){return '<svg viewBox="0 0 24 24" width="'+(s||16)+'" height="'+(s||16)+'" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>'};
var IK={ok:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',warn:'<path d="M12 6v7M12 17.5v.5"/>',err:'<path d="M7 7l10 10M17 7L7 17"/>',info:'<path d="M12 11v6M12 7v.5"/>',
  tisk:'<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',kop:'<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  start:'<path d="M7 4l13 8-13 8z"/>',mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>'};
var SL={ok:'V pořádku',warn:'Upozornění',err:'Chyba',info:'Pro informaci'};
var CSS='.kt-hl{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap}.kt-hl h2{margin:0 0 6px}.kt-hl p{margin:0;max-width:640px}'+
 '.kt-sum{display:flex;gap:10px;flex-wrap:wrap;margin:16px 0 0}.kt-sum>div{flex:1 1 140px;border-radius:14px;padding:12px 14px;background:var(--bg)}.kt-sum b{display:block;font-size:26px;line-height:1.1}.kt-sum small{font-weight:700}'+
 '.kt-sum .s-ok{background:var(--okBg);color:var(--ok)}.kt-sum .s-warn{background:var(--warnBg);color:var(--warn)}.kt-sum .s-err{background:var(--errBg);color:var(--err)}'+
 '.kt-kdy{margin:12px 0 0;font-size:14px}.kt-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:14px 0 0}.kt-bar .sp{flex:1}'+
 '.kt-g{margin-top:16px}.kt-g h2{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.kt-g h2 .badge{font-size:11.5px}'+
 '.kt-l{list-style:none;margin:10px 0 0;padding:0}.kt-l li{display:grid;grid-template-columns:30px 1fr auto;gap:4px 12px;padding:11px 0;border-top:1px solid var(--line);align-items:start}.kt-l li:first-child{border-top:0}'+
 '.kt-i{width:26px;height:26px;border-radius:50%;display:grid;place-items:center;margin-top:1px}.kt-i.ok{background:var(--okBg);color:var(--ok)}.kt-i.warn{background:var(--warnBg);color:var(--warn)}.kt-i.err{background:var(--errBg);color:var(--err)}.kt-i.info{background:var(--bg);color:var(--mut)}'+
 '.kt-t b{display:block;font-size:14.5px}.kt-t span{font-size:14px;color:var(--mut)}.kt-r{grid-column:2/4;font-size:13.5px;background:var(--bg);border-radius:10px;padding:8px 11px;margin-top:4px}.kt-r b{font-weight:800}.kt-l li.warn .kt-r{background:var(--warnBg);color:#6b3e06}.kt-l li.err .kt-r{background:var(--errBg);color:#7d1a14}'+
 '.kt-a{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}.kt-a .btn{min-height:36px;padding:6px 12px;font-size:13.5px}'+
 '.kt-bezi{display:flex;align-items:center;gap:10px;margin:16px 0 0;color:var(--mut);font-weight:600}.kt-bezi i{width:18px;height:18px;border-radius:50%;border:3px solid var(--line);border-top-color:var(--sun);animation:ktr 0.8s linear infinite}@keyframes ktr{to{transform:rotate(360deg)}}'+
 '@media(max-width:640px){.kt-l li{grid-template-columns:30px 1fr}.kt-a{grid-column:2;justify-content:flex-start}.kt-r{grid-column:1/3}}'+
 '@media print{.kt-bar,.kt-a,.kt-spust{display:none!important}.kt-g{break-inside:avoid-page}}';
function styl(){if(document.getElementById('kt-css'))return;var s=document.createElement('style');s.id='kt-css';s.textContent=CSS;document.head.appendChild(s)}
function pocty(V){var c={ok:0,warn:0,err:0,info:0};(V.skupiny||[]).forEach(function(g){g.polozky.forEach(function(p){c[p.s]=(c[p.s]||0)+1})});return c}
function horsi(g){var o='ok';g.polozky.forEach(function(p){if(p.s==='err')o='err';else if(p.s==='warn'&&o!=='err')o='warn'});return o}
/* výsledek jako prostý text (kopírovat / poslat e-mailem) */
function text(V){var c=pocty(V),o=['KONTROLA SYSTÉMU – Kemp Krumlov','Spuštěno: '+F(V.kdy*1000)+(V.kdo?' ('+V.kdo+')':''),'V pořádku: '+c.ok+' · Upozornění: '+c.warn+' · Chyby: '+c.err,''];
  (V.skupiny||[]).forEach(function(g){o.push('== '+g.nazev+' ==');g.polozky.forEach(function(p){o.push('['+({ok:'OK',warn:'POZOR',err:'CHYBA',info:'INFO'}[p.s]||p.s)+'] '+p.n+': '+(p.t||''));if(p.r&&p.s!=='ok')o.push('      → '+p.r)});o.push('')});
  return o.join('\n')}
function kopiruj(t){if(navigator.clipboard&&window.isSecureContext)return navigator.clipboard.writeText(t);
  return new Promise(function(res,rej){var a=document.createElement('textarea');a.value=t;a.style.cssText='position:fixed;left:-9999px';document.body.appendChild(a);a.select();try{document.execCommand('copy')?res():rej(new Error('Kopírování se nepovedlo.'))}catch(e){rej(e)}a.remove()})}
/* tisk: samostatná stránka s výsledkem (bez menu administrace) */
function tiskni(V){var c=pocty(V),w=window.open('','_blank');if(!w)return false;
  var B={ok:'#2f7d4c',warn:'#8f5208',err:'#b3261e',info:'#5d6a62'};
  w.document.write('<!doctype html><html lang="cs"><head><meta charset="utf-8"><title>Kontrola systému '+esc(F(V.kdy*1000))+'</title><style>body{font:13px/1.45 system-ui,sans-serif;color:#173b2a;margin:24px}h1{font-size:20px;margin:0 0 4px}h2{font-size:15px;margin:18px 0 6px;border-bottom:2px solid #173b2a;padding-bottom:3px}table{width:100%;border-collapse:collapse}td{padding:5px 6px;border-bottom:1px solid #e6dfd0;vertical-align:top}td.s{width:92px;font-weight:800}td.n{width:30%;font-weight:700}small{color:#5d6a62}@media print{body{margin:0}h2{break-after:avoid}}</style></head><body>'+
    '<h1>Kontrola systému – Kemp Krumlov</h1><p>Spuštěno '+esc(F(V.kdy*1000))+(V.kdo?' · '+esc(V.kdo):'')+'<br>V pořádku <b>'+c.ok+'</b> · upozornění <b>'+c.warn+'</b> · chyby <b>'+c.err+'</b></p>'+
    (V.skupiny||[]).map(function(g){return '<h2>'+esc(g.nazev)+'</h2><table>'+g.polozky.map(function(p){return '<tr><td class="s" style="color:'+B[p.s]+'">'+SL[p.s]+'</td><td class="n">'+esc(p.n)+'</td><td>'+esc(p.t||'')+(p.r&&p.s!=='ok'?'<br><small>'+esc(p.r)+'</small>':'')+'</td></tr>'}).join('')+'</table>'}).join('')+
    '<script>window.onload=function(){window.print()}<\/script></body></html>');
  w.document.close();return true}

function view(box,H){styl();
  var V=null,bezi=false,jenProb=false,mBezi=false;
  function radek(p){var a=[];
    if(p.jdi&&!(p.s==='ok'||p.s==='info')){var c=p.jdi.split('|');a.push(c[0]==='#rez_nastaveni'&&c[1]?'<button type="button" class="btn gh" data-nt="'+esc(c[1])+'">Otevřít →</button>':'<button type="button" class="btn gh" data-kt-jdi="'+esc(c[0])+'">Otevřít →</button>')}
    if(p.akce==='mail')a.push('<button type="button" class="btn gh" data-kt="mail"'+(mBezi?' disabled':'')+'>'+sv(IK.mail,15)+(mBezi?'Odesílám…':'Poslat zkušební e-mail')+'</button>');
    return '<li class="'+p.s+'"><span class="kt-i '+p.s+'" title="'+SL[p.s]+'"><span class="sr">'+SL[p.s]+': </span>'+sv(IK[p.s]||IK.info,15)+'</span>'+
      '<div class="kt-t"><b>'+esc(p.n)+'</b><span>'+esc(p.t||'')+'</span></div><div class="kt-a">'+a.join('')+'</div>'+
      (p.r&&p.s!=='ok'?'<p class="kt-r"><b>Co s tím:</b> '+esc(p.r)+'</p>':'')+'</li>'}
  function kresli(){var c=V?pocty(V):null;
    var h='<section class="card"><div class="kt-hl"><div><h2>Kontrola systému</h2><p class="mut">Projde server, databázi, složky na disku, automatické úlohy, e-maily, platby, stav řeky, ceník, docházku, uživatele, aplikaci a web PE-LA. U každé věci ukáže, jestli je v pořádku, a když ne, poradí, co s tím. Kontrola jen čte – nic nemění ani nemaže a trvá pár vteřin.</p></div>'+
      '<button type="button" class="btn pri kt-spust" data-kt="start"'+(bezi?' disabled':'')+'>'+sv(IK.start,16)+(bezi?'Kontroluji…':V?'Spustit znovu':'Spustit kontrolu')+'</button></div>'+
      (bezi?'<p class="kt-bezi" role="status"><i aria-hidden="true"></i>Probíhá kontrola – chvilku strpení…</p>':'')+
      (V?'<div class="kt-sum" role="status"><div class="s-ok"><b>'+c.ok+'</b><small>v pořádku</small></div><div class="s-warn"><b>'+c.warn+'</b><small>upozornění</small></div><div class="s-err"><b>'+c.err+'</b><small>'+(c.err===1?'chyba':c.err>=2&&c.err<=4?'chyby':'chyb')+'</small></div></div>'+
        '<p class="kt-kdy mut">Naposledy spuštěno <b>'+esc(F(V.kdy*1000))+'</b>'+(V.kdo?' · '+esc(V.kdo):'')+(V.trvani!=null?' · trvalo '+String(V.trvani).replace('.',',')+' s':'')+'</p>'+
        '<div class="kt-bar"><label class="sw"><input type="checkbox" data-kt="jen"'+(jenProb?' checked':'')+'><span aria-hidden="true"></span>Jen problémy</label><span class="sp"></span>'+
        '<button type="button" class="btn sm gh" data-kt="kop">'+sv(IK.kop,15)+'Kopírovat výsledek</button><button type="button" class="btn sm gh" data-kt="tisk">'+sv(IK.tisk,15)+'Vytisknout</button></div>'
       :(!bezi?'<p class="kt-kdy mut">Kontrola zatím neproběhla.</p>':''))+'</section>';
    if(V)(V.skupiny||[]).forEach(function(g){var L=jenProb?g.polozky.filter(function(p){return p.s==='warn'||p.s==='err'}):g.polozky;if(!L.length)return;var s=horsi(g);
      h+='<section class="card kt-g"><h2>'+esc(g.nazev)+' <span class="badge '+s+'">'+(s==='ok'?'v pořádku':s==='warn'?'upozornění':'chyba')+'</span></h2>'+(g.popis?'<p class="mut" style="margin:0">'+esc(g.popis)+'</p>':'')+'<ul class="kt-l">'+L.map(radek).join('')+'</ul></section>'});
    if(V&&jenProb&&!pocty(V).warn&&!pocty(V).err)h+='<section class="card kt-g"><p style="margin:0">Žádné problémy – vše je v pořádku.</p></section>';
    box.innerHTML=h}
  function spust(){if(bezi)return;bezi=true;kresli();
    var t0=Date.now();
    KKS.post('kontrola',{prohlizec:prohlizec()}).then(function(d){bezi=false;V=d.vysledek;V.trvani=Math.round((Date.now()-t0)/100)/10;kresli();var c=pocty(V);
      H.toast(c.err?'Hotovo – '+c.err+' '+(c.err===1?'chyba':c.err<5?'chyby':'chyb')+', podívejte se níže.':c.warn?'Hotovo – vše funguje, '+c.warn+' upozornění.':'Hotovo – vše je v pořádku.',c.err?1:0);
      try{KK.zaznam('Nastavení','kontrola systému: '+c.ok+' v pořádku, '+c.warn+' upozornění, '+c.err+' chyb')}catch(_){}},
     function(e){bezi=false;kresli();H.toast('Kontrolu se nepodařilo spustit: '+e.message,1)})}
  /* co ví jen prohlížeč: načtené části administrace, HTTPS, instalace aplikace */
  function prohlizec(){var M={KKD:'Docházka',KKP:'Platby',KKZ:'Záloha a úlohy',KKN:'Nápověda',KKM:'Dvoufázové ověření',KKTisk:'Tisk',KKC:'Ceník',KKR:'Rezervace'},chybi=[];
    Object.keys(M).forEach(function(k){if(!window[k])chybi.push(M[k])});
    return {chybi:chybi,https:location.protocol==='https:',sw:'serviceWorker' in navigator,swAktivni:!!(navigator.serviceWorker&&navigator.serviceWorker.controller),online:navigator.onLine}}
  box.addEventListener('click',function(e){var j=e.target.closest('[data-kt-jdi]');
    if(j){location.hash=j.dataset.ktJdi;return}
    var b=e.target.closest('[data-kt]');if(!b||b.tagName==='INPUT')return;var k=b.dataset.kt;
    if(k==='start')spust();
    if(k==='kop')kopiruj(text(V)).then(function(){H.toast('Výsledek je zkopírovaný – vložte ho třeba do e-mailu.')},function(er){H.toast(er.message,1)});
    if(k==='tisk'){if(!tiskni(V))H.toast('Prohlížeč zablokoval nové okno. Povolte vyskakovací okna pro tento web.',1);else try{KK.zaznam('Nastavení','vytisknut výsledek kontroly systému')}catch(_){}}
    if(k==='mail'){mBezi=true;kresli();KKS.post('mail_test',{komu:''}).then(function(d){mBezi=false;kresli();H.toast('Zkušební e-mail odešel na '+d.komu+'. Zkontrolujte schránku (i složku Spam).');try{KK.zaznam('Nastavení','zkušební e-mail z kontroly systému na '+d.komu)}catch(_){}},
      function(er){mBezi=false;kresli();H.toast(er.message,1)})}});
  box.addEventListener('change',function(e){if(e.target.dataset&&e.target.dataset.kt==='jen'){jenProb=e.target.checked;kresli()}});
  kresli();
  KKS.get('kontrola_posledni').then(function(d){if(d.vysledek&&!V){V=d.vysledek;kresli()}},function(){});
}
window.KKK={view:view,text:text};
})();

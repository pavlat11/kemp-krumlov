/* =====================================================================
   Kemp Krumlov – Záloha dat (Rezervace → Nastavení → Záloha dat, jen správce)
   Server dělá zálohu databáze každou noc (cron) do private/zalohy/ mimo web
   a drží posledních 30. Tady je přehled, ruční záloha a stažení (s heslem).
   ===================================================================== */
(function(){
'use strict';
var esc=function(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var F=function(t){return new Date(t).toLocaleString('cs-CZ',{day:'numeric',month:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit'})};
var MB=function(b){return b>=1048576?(b/1048576).toFixed(1).replace('.',',')+' MB':Math.max(1,Math.round(b/1024))+' kB'};
function api(){return (window.KKS&&KKS.root||'../')+'api/'}
/* okno s heslem (žádné okno prohlížeče) → Promise<heslo|null> */
function heslo(soubor){return new Promise(function(res){
  var d=document.createElement('dialog'),hot=false;d.className='dlg ptj';d.setAttribute('aria-labelledby','kzh');
  d.innerHTML='<form method="dialog" novalidate><div class="ptj-i" aria-hidden="true">!</div><h2 id="kzh">Stáhnout zálohu</h2><p>Záloha obsahuje všechna data včetně osobních údajů hostů. Uložte ji jen na bezpečné místo.</p><p class="mut">'+esc(soubor)+'</p>'+
    '<label class="f">Vaše heslo<input class="inp" type="password" name="h" autocomplete="current-password" required></label><p class="kz-e" role="alert" hidden style="color:#b3261e;margin:6px 0 0"></p>'+
    '<div class="ptj-b"><button type="button" class="btn gh" data-n>Zrušit</button><button type="submit" class="btn pri">Stáhnout</button></div></form>';
  document.body.appendChild(d);var f=d.querySelector('form');
  var konec=function(v){if(hot)return;hot=true;try{d.close()}catch(e){}d.remove();res(v)};
  d.querySelector('[data-n]').addEventListener('click',function(){konec(null)});
  d.addEventListener('cancel',function(e){e.preventDefault();konec(null)});
  f.addEventListener('submit',function(e){e.preventDefault();if(!f.h.value){var er=d.querySelector('.kz-e');er.textContent='Zadejte své heslo.';er.hidden=false;return}konec(f.h.value)});
  d.showModal();f.h.focus()})}
function view(box,H){
  var stav=null,bezi=false,cron=null,cBezi=false;
  function nacti(){KKS.get('cron_stav').then(function(d){cron=d;kresli()},function(){});return KKS.get('zalohy').then(function(d){stav=d;kresli()},function(e){box.innerHTML='<section class="card"><h2>Záloha dat</h2><p class="mut">'+esc(e.message)+'</p></section>'})}
  function kresli(){var d=stav||{},Z=d.zalohy||[],P=d.posledni,hod=P&&P.kdy?(Date.now()-P.kdy*1000)/36e5:null;
    var stari=hod==null?'<span class="badge">zatím žádná</span>':hod>30?'<span class="badge" style="background:#fbebeb;color:#b3261e">poslední před '+Math.round(hod/24)+' dny</span>':'<span class="badge" style="background:#e5f4e4;color:#1d6b2f">v pořádku</span>';
    box.innerHTML='<section class="card"><div class="row" style="justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap"><div><h2 style="margin:0 0 6px">Záloha databáze '+stari+'</h2>'+
      '<p class="mut" style="margin:0 0 12px">Server každou noc uloží zálohu všech dat (rezervace, ceník, texty, uživatelé, platby, docházka) do složky <b>private/zalohy</b> mimo web a drží posledních 30. Obnovu z ní udělá správce hostingu nebo phpMyAdmin (Import).</p></div>'+
      '<button type="button" class="btn pri" data-kz="ted"'+(bezi?' disabled':'')+'>'+(bezi?'Zálohuji…':'Zálohovat teď')+'</button></div>'+
      (d.test?'<p class="mut" style="margin:0 0 12px"><b>Test:</b> automatické noční zálohy dělá jen ostrý web. Tady jde zálohovat ručně (stejná databáze).</p>':'')+
      (P?'<p style="margin:0 0 12px">Poslední záloha: <b>'+F(P.kdy*1000)+'</b>'+(P.kdo?' · '+esc(P.kdo):'')+' · '+P.tabulek+' tabulek, '+P.radku+' řádků</p>':'')+
      (d.chyba?'<p style="margin:0 0 12px;color:#b3261e"><b>Poslední pokus selhal:</b> '+esc(d.chyba)+'</p>':'')+
      (Z.length?'<ul class="szn-a">'+Z.map(function(z){return '<li><div><b>'+F(z.kdy)+'</b><small>'+esc(z.soubor)+' · '+MB(z.velikost)+'</small></div><button type="button" class="btn sm gh" data-kz="stahni" data-f="'+esc(z.soubor)+'">Stáhnout</button></li>'}).join('')+'</ul>':'<p class="mut">Zatím tu není žádná záloha.</p>')+
      '</section>'+cronKarta()}
  function cronKarta(){var c=cron||{},P=c.posledni,V=(P&&P.vysledek)||{},M=V.maily||{},pr=V.propadle;
    var NAZ={predPrijezdem:'den před příjezdem',plavba:'ráno v den plavby',recenze:'recenze',propadla:'propadlá rezervace',pripominka:'připomínka zálohy',pripFaktura:'připomínka faktury',kemp:'upozornění kempu',zaloha:'výzva k záloze',rezervace:'potvrzení',poptavka:'poptávka přijata'};
    var dr={};(M.druhy||[]).forEach(function(d){dr[d]=(dr[d]||0)+1});
    return '<section class="card" style="margin-top:16px"><div class="row" style="justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap"><div><h2 style="margin:0 0 6px">Automatické úlohy</h2>'+
      '<p class="mut" style="margin:0 0 12px">Každou hodinu server sám: stáhne a spáruje platby z banky, zruší rezervace bez zálohy po splatnosti (s částečnou platbou ne – jen upozorní kemp), pošle automatické e-maily (den před příjezdem, ráno v den plavby, recenze, připomínka zálohy a faktury) a v noci zálohuje databázi. E-maily už nemusí posílat otevřená administrace.</p></div>'+
      '<button type="button" class="btn gh" data-kz="cron"'+(cBezi?' disabled':'')+'>'+(cBezi?'Běží…':'Spustit teď')+'</button></div>'+
      (c.test?'<p class="mut" style="margin:0 0 12px"><b>Test:</b> nic se neruší (jen vypíše, co by propadlo) a e-maily jdou na adresu kempu, nejvýš 5 za běh.</p>':'')+
      (P?'<p style="margin:0">Naposledy: <b>'+F(P.kdy*1000)+'</b> · e-mailů odesláno: <b>'+(M.odeslano||0)+'</b>'+(Object.keys(dr).length?' ('+Object.keys(dr).map(function(d){return (NAZ[d]||d)+(dr[d]>1?' '+dr[d]+'×':'')}).join(', ')+')':'')+(M.chyby?' · <span style="color:#b3261e">chyby: '+M.chyby+'</span>':'')+
        (pr&&pr.zrusilo_by_se?'<br>Propadlo by: '+(pr.zrusilo_by_se.length?esc(pr.zrusilo_by_se.join(', ')):'nic'):pr&&pr.zruseno!=null?'<br>Zrušeno propadlých: '+pr.zruseno:'')+
        (pr&&pr.castecne_zaplaceno&&pr.castecne_zaplaceno.length?'<br>Částečně zaplaceno: '+esc(pr.castecne_zaplaceno.join(', ')):pr&&pr.castecne&&pr.castecne.length?'<br>Částečně zaplaceno: '+esc(pr.castecne.join(', ')):'')+'</p>':'<p class="mut" style="margin:0">Zatím neběžely.</p>')+
      '</section>'}
  box.addEventListener('click',function(e){var b=e.target.closest('[data-kz]');if(!b)return;
    if(b.dataset.kz==='ted'){bezi=true;kresli();KKS.post('zaloha_ted',{}).then(function(d){bezi=false;stav.zalohy=d.zalohy;stav.chyba='';stav.posledni={kdy:Math.round(Date.now()/1000),tabulek:d.zaloha.tabulek,radku:d.zaloha.radku,kdo:''};kresli();H.toast('Záloha je hotová ('+MB(d.zaloha.velikost)+').');try{KK.zaznam('Záloha dat','ruční záloha databáze '+d.zaloha.soubor)}catch(_){}},function(er){bezi=false;kresli();H.toast(er.message,1)})}
    if(b.dataset.kz==='cron'){cBezi=true;kresli();KKS.post('cron_ted',{}).then(function(){cBezi=false;return KKS.get('cron_stav').then(function(d){cron=d;kresli();H.toast('Úlohy proběhly.')})},function(er){cBezi=false;kresli();H.toast(er.message,1)})}
    if(b.dataset.kz==='stahni'){var f=b.dataset.f;heslo(f).then(function(h){if(h==null)return;
      fetch(api()+'?a=zaloha_stahni',{method:'POST',credentials:'same-origin',headers:{'X-KK':'1','Content-Type':'application/json'},body:JSON.stringify({soubor:f,heslo:h})})
       .then(function(r){if(!r.ok)return r.json().catch(function(){return{}}).then(function(j){throw new Error(j.chyba||('Chyba '+r.status))});return r.blob()})
       .then(function(bl){var a=document.createElement('a');a.href=URL.createObjectURL(bl);a.download='kemp-krumlov-'+f;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href)},5000);try{KK.zaznam('Záloha dat','staženo '+f)}catch(_){}})
       .catch(function(er){H.toast(er.message,1)})})}});
  box.innerHTML='<section class="card"><h2>Záloha dat</h2><p class="mut">Načítám…</p></section>';nacti()}
window.KKZ={view:view};
})();

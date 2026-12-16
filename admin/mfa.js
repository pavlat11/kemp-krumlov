/* =====================================================================
   Kemp Krumlov – DVOUFÁZOVÉ OVĚŘENÍ (volitelné, každý uživatel zvlášť)
   Kód z autentikační aplikace v telefonu (Google Authenticator,
   Microsoft Authenticator…) navíc k heslu. Zapíná a vypíná ho jen
   správce (Uživatelé → Upravit); telefon si uživatel nastaví při
   dalším přihlášení. Bez zapnutí se přihlášení nemění.
   Server: api/index.php (login_kod, login_nastav, me_mfa_kody,
   uziv_mfa_zrus), výpočet kódů api/lib.php (kk_totp).
   KKM.karta(box,A)  – stav v Můj účet (A.toast)
   KKM.okno(A)       – totéž v okně (aplikace obsluhy)
   KKM.prihlaseni(f,hotovo,zpet,nastavit) – druhý krok přihlášení
   ===================================================================== */
(function(){
'use strict';
var $=function(s,r){return(r||document).querySelector(s)};
var esc=function(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
var dat=function(t){return t?new Date(t).toLocaleDateString('cs-CZ',{day:'numeric',month:'numeric',year:'numeric'}):''};
var ja=function(){try{return KK.auth.meSync()||{}}catch(e){return {}}};
var kodu=function(n){return n===1?'kód':n>=2&&n<=4?'kódy':'kódů'};

function nactiQR(){return window.qrcode?Promise.resolve():new Promise(function(ok,no){var sc=document.createElement('script');sc.src=((window.KKS&&KKS.root)||'../')+'js/vendor/qrcode.js';sc.onload=ok;sc.onerror=no;document.head.appendChild(sc)})}
function kopiruj(t,A){var hotovo=function(){if(A&&A.toast)A.toast('Zkopírováno.')};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(hotovo,function(){});
  else{var x=document.createElement('textarea');x.value=t;document.body.appendChild(x);x.select();try{document.execCommand('copy');hotovo()}catch(e){}x.remove()}}

/* okno s kroky; vrací {d, zav, krok(html)} */
function okno(nadpis){var d=document.createElement('dialog');d.className='dlg mfa-d';d.setAttribute('aria-labelledby','mfa-h');
  document.body.appendChild(d);var hot=false,o={d:d};
  o.zav=function(){if(hot)return;hot=true;try{d.close()}catch(e){}d.remove();if(o.pri)o.pri()};
  o.krok=function(html){d.innerHTML='<form method="dialog" novalidate><h2 id="mfa-h">'+esc(nadpis)+'</h2>'+html+'</form>';var z=$('[data-z]',d);if(z)z.onclick=o.zav;var p=$('input:not([type=checkbox])',d)||$('[type=submit]',d);if(p)setTimeout(function(){p.focus()},30);return $('form',d)};
  d.addEventListener('cancel',function(e){e.preventDefault();if(!o.zamek)o.zav()});
  d.showModal();return o}
var tl=function(ok){return '<div class="mfa-b"><button type="button" class="btn gh" data-z>Zrušit</button><button type="submit" class="btn pri">'+ok+'</button></div>'};
var chyba='<p class="err-msg" role="alert" hidden></p>';
function ukazChybu(f,x){var e=$('.err-msg',f);e.textContent=x.message||String(x);e.hidden=false;var b=$('[type=submit]',f);if(b)b.disabled=false}
function heslo(f){return '<label class="f">Vaše heslo<small>Pro jistotu ho zadejte ještě jednou.</small><input class="inp" name="heslo" type="password" autocomplete="current-password" required></label>'}

/* záložní kódy: zobrazit jednou, nabídnout kopírování, stažení a tisk */
function kodyHtml(kody,uvod){return '<p>'+uvod+'</p><p><b>Uložte si je hned</b> – stáhněte, vytiskněte nebo opište na papír a schovejte mimo telefon. Každý kód jde použít <b>jen jednou</b>. Znovu je už neuvidíte.</p>'+
    '<ol class="mfa-kody">'+kody.map(function(k){return '<li><code>'+esc(k)+'</code></li>'}).join('')+'</ol>'+
    '<div class="row mfa-kb"><button type="button" class="btn sm gh" data-kop>Kopírovat</button><button type="button" class="btn sm gh" data-st>Stáhnout jako soubor</button><button type="button" class="btn sm gh" data-ti>Vytisknout</button></div>'+
    '<label class="sw mfa-ul"><input type="checkbox" name="mam"><span aria-hidden="true"></span>Kódy mám uložené</label>'}
function kodyNapoj(f,kody,login,A){
  var txt='Kemp Krumlov – záložní kódy pro přihlášení ('+(login||'')+')\nVytvořeno '+dat(Date.now())+'\nKaždý kód jde použít jen jednou.\n\n'+kody.join('\n')+'\n';
  $('[data-kop]',f).onclick=function(){kopiruj(kody.join('\n'),A)};
  $('[data-st]',f).onclick=function(){var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([txt],{type:'text/plain;charset=utf-8'}));a.download='kemp-krumlov-zalozni-kody.txt';document.body.appendChild(a);a.click();setTimeout(function(){URL.revokeObjectURL(a.href);a.remove()},500)};
  $('[data-ti]',f).onclick=function(){var w=window.open('','_blank');if(!w)return;w.document.write('<!doctype html><meta charset="utf-8"><title>Záložní kódy</title><pre style="font:16px/1.7 monospace;padding:24px">'+esc(txt)+'</pre>');w.document.close();w.focus();w.print()};
  f.mam.onchange=function(){$('[data-hot]',f).disabled=!f.mam.checked}}
function kodyKrok(o,kody,A,uvod){
  var f=o.krok(kodyHtml(kody,uvod)+'<div class="mfa-b"><button type="submit" class="btn pri" data-hot disabled>Hotovo</button></div>');
  o.zamek=true;kodyNapoj(f,kody,ja().login,A);
  f.onsubmit=function(e){e.preventDefault();o.zamek=false;o.zav()};
}

function noveKody(A){var o=okno('Nové záložní kódy');o.pri=A.po;
  var f=o.krok('<p>Vytvoří se 10 nových záložních kódů. <b>Dosavadní kódy přestanou platit.</b></p>'+heslo()+chyba+tl('Vytvořit nové kódy'));
  f.onsubmit=function(e){e.preventDefault();$('.err-msg',f).hidden=true;$('[type=submit]',f).disabled=true;
    KK.mfa.kody(f.heslo.value).then(function(kody){kodyKrok(o,kody,A,'Nové záložní kódy jsou připravené, staré už neplatí.')}).catch(function(x){ukazChybu(f,x);f.heslo.select()})};
}

/* obsah karty (Můj účet i okno v aplikaci) – jen stav, zapíná a vypíná správce */
function obsah(){var j=ja(),n=j.mfaKody||0,spr=j.role==='admin';
  if(!j.mfaZap)return '<p class="mfa-st"><span class="badge">vypnuto</span></p><p>Při přihlášení stačí heslo. Dvoufázové ověření (navíc kód z aplikace v telefonu) zapíná '+(spr?'správce v <b>Uživatelé → Upravit</b>':'správce')+'.</p>';
  if(!j.mfa)return '<p class="mfa-st"><span class="badge warn">zapnuto – čeká na nastavení</span></p><p>Správce vám zapnul dvoufázové ověření. Při <b>příštím přihlášení</b> si ho nastavíte – připravte si telefon s aplikací Google Authenticator nebo Microsoft Authenticator.</p>';
  return '<p class="mfa-st"><span class="badge ok">zapnuto'+(j.mfaOd?' od '+dat(j.mfaOd):'')+'</span></p><p>Při přihlášení zadáváte kromě hesla i kód z aplikace v telefonu. Vypnout nebo převést na nový telefon ho může správce.</p>'+
    '<p'+(n<=3?' class="mfa-malo"':'')+'>Záložních kódů zbývá: <b>'+n+'</b>'+(n<=3?' – vytvořte si nové, ať se při ztrátě telefonu nezamknete.':'')+'</p>'+
    '<div class="row" style="margin-top:14px"><button type="button" class="btn gh" data-mfa="kody">Nové záložní kódy</button></div>'}
function napoj(box,A){var B={toast:A.toast,po:function(){box.innerHTML=obsah();if(A.po)A.po()}};
  box.innerHTML=obsah();
  box.addEventListener('click',function(e){var b=e.target.closest('[data-mfa]');if(b&&b.dataset.mfa==='kody')noveKody(B)})}

/* druhý krok přihlášení – nahradí obsah přihlašovacího formuláře */
function prihlaseni(f0,hotovo,zpet,nastavit){var logo=$('.logo',f0),zal=false,f=f0.cloneNode(false);f.classList.add('mfa-c');f0.parentNode.replaceChild(f,f0);
  if(nastavit)return nastaveni(f,logo?logo.outerHTML:'',hotovo,zpet);
  f.innerHTML=(logo?logo.outerHTML:'')+'<h1 id="lt">Ověřovací kód</h1><p data-mt>Otevřete v telefonu autentikační aplikaci a opište <b>6místný kód</b> u Kemp Krumlov.</p>'+
    '<label class="f"><span data-ml>Kód z aplikace</span><input class="inp mfa-kod" name="kod" inputmode="numeric" autocomplete="one-time-code" maxlength="12" required spellcheck="false" autocapitalize="none"></label>'+
    '<p class="err-msg" role="alert" hidden></p><br><button class="btn pri" style="width:100%">Ověřit a přihlásit</button>'+
    '<div class="mfa-lo"><button type="button" class="lnk" data-zal>Nemám telefon – použít záložní kód</button><button type="button" class="lnk" data-zpet>Zpět na jméno a heslo</button></div>';
  var er=$('.err-msg',f),k=f.kod;
  $('[data-zal]',f).onclick=function(){zal=!zal;$('[data-ml]',f).textContent=zal?'Záložní kód':'Kód z aplikace';k.setAttribute('inputmode',zal?'text':'numeric');k.placeholder=zal?'např. abcd-efgh':'';
    $('[data-mt]',f).innerHTML=zal?'Zadejte jeden ze <b>záložních kódů</b>, které jste si uložili při zapnutí ověření. Každý jde použít jen jednou.':'Otevřete v telefonu autentikační aplikaci a opište <b>6místný kód</b> u Kemp Krumlov.';
    this.textContent=zal?'Použít kód z aplikace':'Nemám telefon – použít záložní kód';er.hidden=true;k.value='';k.focus()};
  $('[data-zpet]',f).onclick=function(){KK.auth.logout().catch(function(){}).then(zpet)};
  f.onsubmit=function(e){e.preventDefault();er.hidden=true;var b=$('.btn.pri',f);b.disabled=true;
    KK.auth.loginKod(k.value).then(hotovo).catch(function(x){b.disabled=false;
      if(x.kod===401){zpet(x.message);return}
      er.textContent=x.message;er.hidden=false;k.setAttribute('aria-invalid','true');k.select()})};
  k.focus();
}

/* první nastavení při přihlášení (ověření zapnul správce): QR kód → první kód → záložní kódy → dovnitř */
function nastaveni(f,logo,hotovo,zpet){
  var zpetB='<div class="mfa-lo"><button type="button" class="lnk" data-zpet>Zpět na jméno a heslo</button></div>';
  var napojZpet=function(){var z=$('[data-zpet]',f);if(z)z.onclick=function(){KK.auth.logout().catch(function(){}).then(function(){zpet()})}};
  var chybaZ=function(x){if(x.kod===401){zpet(x.message);return true}};
  f.innerHTML=logo+'<h1 id="lt">Nastavení ověření</h1><p>Načítám…</p>';
  Promise.all([KK.mfa.nastav(),nactiQR().catch(function(){})]).then(function(r){var d=r[0],qr='';
    try{var q=qrcode(0,'M');q.addData(d.uri);q.make();qr=q.createSvgTag(5,2,'QR kód pro autentikační aplikaci')}catch(_){}
    var klic=d.tajne.replace(/(.{4})/g,'$1 ').trim();
    f.innerHTML=logo+'<h1 id="lt">Nastavení ověření</h1><p>'+(d.spravce?'Účty správců mají <b>dvoufázové ověření</b> povinné.':'Správce vám zapnul <b>dvoufázové ověření</b>.')+' Při přihlášení budete kromě hesla opisovat i kód z aplikace v telefonu. Nastavení zabere minutu.</p>'+
      '<ol class="mfa-kr">'+
      '<li><b>Nainstalujte si do telefonu</b> aplikaci <b>Google Authenticator</b> nebo <b>Microsoft Authenticator</b> (zdarma v Google Play i App Store).</li>'+
      '<li><b>V aplikaci přidejte účet</b> (tlačítko +) a <b>naskenujte QR kód</b>:'+(qr?'<div class="mfa-qr">'+qr+'</div>':'')+
        '<details class="mfa-ruc"><summary>Nejde naskenovat? Zadejte klíč ručně</summary><p>Účet: <b>Kemp Krumlov</b>, typ: <b>podle času</b>, klíč:</p><p class="mfa-klic"><code>'+esc(klic)+'</code> <button type="button" class="btn sm gh" data-kk>Kopírovat</button></p></details></li>'+
      (d.email?'<li><b>Opište kód z e-mailu</b>, který jsme právě poslali na <b>'+esc(d.email)+'</b> (ověřujeme, že telefon nastavuje majitel účtu):<label class="f"><span class="sr">Kód z e-mailu</span><input class="inp mfa-kod" name="ekod" inputmode="numeric" autocomplete="off" maxlength="9" spellcheck="false"></label></li>':'')+
      '<li><b>Opište 6místný kód</b> z aplikace:<label class="f"><span class="sr">Kód z aplikace</span><input class="inp mfa-kod" name="kod" inputmode="numeric" autocomplete="one-time-code" maxlength="9" spellcheck="false"></label></li></ol>'+
      '<p class="err-msg" role="alert" hidden></p><br><button class="btn pri" style="width:100%">Ověřit a pokračovat</button>'+zpetB;
    napojZpet();$('[data-kk]',f).onclick=function(){kopiruj(d.tajne)};
    var er=$('.err-msg',f);(f.ekod||f.kod).focus();
    f.onsubmit=function(e){e.preventDefault();er.hidden=true;var b=$('.btn.pri',f);b.disabled=true;
      KK.mfa.nastav(f.kod.value,f.ekod?f.ekod.value:'').then(function(kody){
        f.innerHTML=logo+'<h1 id="lt">Záložní kódy</h1>'+kodyHtml(kody,'Hotovo, ověření je nastavené. Tady jsou <b>záložní kódy</b> pro případ, že telefon ztratíte nebo nebude po ruce – místo kódu z aplikace zadáte při přihlášení jeden z nich.')+
          '<br><button class="btn pri" style="width:100%" data-hot disabled>Pokračovat do administrace</button>';
        kodyNapoj(f,kody,(KK.auth.meSync()||{}).login);
        f.onsubmit=function(e){e.preventDefault();hotovo(KK.auth.meSync())}
      }).catch(function(x){b.disabled=false;if(chybaZ(x))return;er.textContent=x.message;er.hidden=false;f.kod.select()})};
  }).catch(function(x){if(chybaZ(x))return;f.innerHTML=logo+'<h1 id="lt">Nastavení ověření</h1><p class="err-msg" role="alert">'+esc(x.message)+'</p>'+zpetB;napojZpet()});
}

window.KKM={
  karta:function(box,A){napoj(box,A||{})},
  okno:function(A){A=A||{};var o=okno('Dvoufázové ověření');o.krok('<div data-mfab></div><div class="mfa-b"><button type="button" class="btn gh" data-z>Zavřít</button></div>');napoj($('[data-mfab]',o.d),A)},
  prihlaseni:prihlaseni
};
})();

/* Kemp Krumlov – Začátek stránky (v <head>): pozastavení animací, jazyk, měna, upravené texty, fotky a ikony.
   Spojeno z: animace/pauza.js, prepisy.js */

/* ===== animace/pauza.js ===== */
(()=>{
window.__animPaused=false;
const raf=window.requestAnimationFrame.bind(window),si=window.setInterval.bind(window),st=window.setTimeout.bind(window),q=[];
window.__si=si;
window.requestAnimationFrame=function(cb){return raf(function(t){if(window.__animPaused)q.push(cb);else cb(t)})};
window.setInterval=function(fn,ms){if(typeof fn!=='function')return si.apply(null,arguments);const a=[].slice.call(arguments,2);return si(function(){if(!window.__animPaused)fn.apply(this,a)},ms)};
window.setTimeout=function(fn,ms){if(typeof fn!=='function')return st.apply(null,arguments);const a=[].slice.call(arguments,2);const run=function(){if(window.__animPaused)st(run,250);else fn.apply(null,a)};return st(run,ms)};
const freeze=()=>{try{document.getAnimations().forEach(x=>{if(x.playState==='running')x.pause()})}catch(e){}document.querySelectorAll('svg').forEach(v=>{try{v.pauseAnimations&&v.pauseAnimations()}catch(e){}})};
const thaw=()=>{try{document.getAnimations().forEach(x=>{if(x.playState==='paused')x.play()})}catch(e){}document.querySelectorAll('svg').forEach(v=>{try{v.unpauseAnimations&&v.unpauseAnimations()}catch(e){}});q.splice(0).forEach(cb=>raf(cb))};
let poll=null;
window.__setAnimPaused=function(p){window.__animPaused=p;document.documentElement.classList.toggle('anim-paused',p);
 const b=document.getElementById('animToggle');if(b){b.setAttribute('aria-pressed',p);const t=p?'Spustit animace':'Pozastavit animace';b.setAttribute('aria-label',t);b.title=t}
 if(p){freeze();if(!poll)poll=si(freeze,400)}else{if(poll){clearInterval(poll);poll=null}thaw()}};
document.addEventListener('DOMContentLoaded',()=>{const b=document.getElementById('animToggle');
 if(b)b.addEventListener('click',()=>window.__setAnimPaused(!window.__animPaused));
});
})();
;

/* ===== prepisy.js ===== */
/* Kemp Krumlov – úpravy z administrace, které nejsou v HTML pod klíčem data-t:
   • texty vypisované skripty a animacemi (mapy, karty, rezervace, SVG popisky)  → kk.dtexty  {"původní text":"nový text"}
   • fotky (img i obrázky na pozadí z CSS)                                           → kk.obrazky {"img/soubor.webp":{id,v}}  (data v IndexedDB kk-obrazky)
   • ikony                                                                          → kk.ikony   {"klíč ikony":{n:"tent",s:"<path…>"}}
   Načítá se hned v <head>, takže úprava se použije dřív, než se stránka vykreslí, i u obsahu,
   který skripty vytvoří později (MutationObserver).
   Na serveru: stejná data vrátí GET /api/prepisy a fotky budou běžné URL – soubor zůstane, jen místo localStorage načte JSON. */
(function(){
'use strict';
/* web PE-LA (window.KK_WEB='pela'): vlastní texty, fotky a ikony pod klíčem kkt.pela.…, jazyk určuje adresa stránky, ceny vypisuje web sám */
var PELA=window.KK_WEB==='pela';
function get(k){if(PELA&&/^(texty|dtexty|ikony|obrazky|seo|galerie)(\.|$)/.test(k))k='pela.'+k;if(window.KK_DATA)return k in KK_DATA?KK_DATA[k]:null;/* ostrý web PE-LA: data vypíše server */try{var v=localStorage.getItem('kkt.'+k);return v?JSON.parse(v):null}catch(e){return null}}
var EDIT=/[?&]edit(=1)?(&|$)/.test(location.search);
var BASE=window.KK_START_BASE||(document.currentScript&&document.currentScript.src||location.href).replace(/js\/[^\/]+\.js.*$/,'').replace(/[?#].*$/,'');

/* v editačním režimu bez animací – vše se ukáže rovnou v konečném stavu */
if(EDIT){window.KK_BEZ_ANIMACI=true;document.documentElement.classList.add('kk-bez-animaci')}
/* jazyk: ?lang=en|de, jinak poslední volba návštěvníka, jinak čeština */
var JAZYKY=['cs','en','de'],qp=(location.search.match(/[?&]lang=([a-z]{2})/)||[])[1];
/* stránky /en/ a /de/ (nastroje/jazykove-stranky.js): jazyk daný adresou, zapamatuje se i pro rezervaci */
var PEV=JAZYKY.indexOf(window.KK_LANG_PEVNY)>=0?window.KK_LANG_PEVNY:null;
var L=PELA?(PEV||'cs'):PEV||(JAZYKY.indexOf(qp)>=0?qp:JAZYKY.indexOf(get('jazyk'))>=0?get('jazyk'):'cs');
if(!PELA&&PEV){qp=PEV;
  /* <base href="../"> by kotvy (#cenik) poslal na českou stránku – zůstanou na této */
  document.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href^="#"]');if(!a||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey)return;
    e.preventDefault();var h=a.getAttribute('href');if(h.length>1)location.hash=h;else scrollTo(0,0)})}
if(!PELA&&qp&&L===qp)try{localStorage.setItem('kkt.jazyk',JSON.stringify(L))}catch(e){}
window.KK_LANG=L;document.documentElement.lang=L;
var Tcs=get('dtexty')||{},TL=L==='cs'?{}:(get('dtexty.'+L)||{}),T={};
Object.keys(Tcs).forEach(function(k){T[k]=Tcs[k]});Object.keys(TL).forEach(function(k){T[k]=TL[k]});
var O=get('obrazky')||{},I=get('ikony')||{};
/* výchozí překlady ceníku, rezervace a dopravy (js/preklady.js) – načtou se jen pro EN/DE, přednost mají překlady z administrace */
if(!PELA&&L!=='cs'&&document.readyState==='loading')document.write('<script src="'+BASE+'js/preklady.js?v=36o1"><\/script>');
var PD=L==='cs'||PELA?false:null;
function slov(){if(PD!==null)return PD;var d=window.KK_PREKLADY&&window.KK_PREKLADY[L];
  if(d){PD=d;Object.keys(d.dtexty||{}).forEach(function(k){if(!(k in TL))T[k]=d.dtexty[k]});
    PD.vz=(d.vzory||[]).map(function(v){return[new RegExp(v[0]),v[1]]})}
  else if(document.readyState!=='loading')PD=false;
  return PD||false}
function vzory(o){var d=slov();if(!d||!d.vz)return null;var x=o,zm=false;
  for(var i=0;i<d.vz.length;i++){var r=d.vz[i];if(r[0].test(x)){x=x.replace(r[0],r[1]);zm=true;r[0].lastIndex=0}}
  return zm?x:null}
var LOC=L==='en'?'en-GB':L==='de'?'de-DE':'cs-CZ';
/* jazykové pomůcky pro skripty (rezervace, ceník, doprava) */
window.KKL={jazyk:L,loc:LOC,
  t:function(x){if(L==='cs'&&!Tcs[norm(x)])return x;slov();var o=norm(x);return T[o]!=null?T[o]:(L!=='cs'&&vzory(o))||x},
  pl:function(n,a,b,c){if(L!=='cs'){var d=slov(),f=d&&d.pl&&d.pl[a];if(f)return n===1?f[0]:f[1]}return n===1?a:n>=2&&n<=4?b:c},
  male:function(x){return L==='de'?x:x.toLowerCase()},
  mesic:function(m){var s=new Date(2020,m,1).toLocaleString(LOC,{month:'long'});return s},
  den:function(d){return new Date(2020,5,7+d).toLocaleString(LOC,{weekday:'short'}).replace('.','')},
  datum:function(d){if(!d)return '–';if(L==='cs')return KKL.den(d.getDay())+' '+d.getDate()+'. '+(d.getMonth()+1)+'.';return d.toLocaleDateString(LOC,{weekday:'short',day:'numeric',month:'short'})}
};
/* měna: Kč / €  (cs výchozí Kč, en a de výchozí €). V editačním režimu vždy Kč, aby se do textů neuložila eura. */
var CEN=get('cenik'),MN=(CEN&&CEN.mena)||{},EUR_OK=MN.eur!==false,KURZ=+MN.kurz||25,ZAOKR=+MN.zaokr||1;
var MENA=get('mena');if(MENA!=='EUR'&&MENA!=='CZK')MENA=L==='cs'?'CZK':'EUR';if(!EUR_OK||EDIT||PELA)MENA='CZK';
window.KK_MENA=MENA;
var URLY={};/* cesta → objectURL nahrazené fotky */
var SKIP='script,style,noscript,textarea,[data-t],[data-c]:not(.gl-i),[data-cena],.kke-ui';
var norm=function(s){return s.replace(/\s+/g,' ').trim()};

/* ---------- fotky v IndexedDB ---------- */
var _db=null;
function db(){if(_db)return _db;_db=new Promise(function(ok,no){if(!window.indexedDB)return no();var r=indexedDB.open(PELA?'kkt-pela-obrazky':'kkt-obrazky',1);r.onupgradeneeded=function(){r.result.createObjectStore('o',{keyPath:'id'})};r.onsuccess=function(){ok(r.result)};r.onerror=function(){no(r.error)}});return _db}
function tx(mode,fn){return db().then(function(d){return new Promise(function(ok,no){var t=d.transaction('o',mode),s=t.objectStore('o'),r=fn(s);t.oncomplete=function(){ok(r&&r.result!==undefined?r.result:r)};t.onerror=function(){no(t.error)}})})}

/* ---------- pomocné ---------- */
function cesta(u){/* absolutní / relativní URL → "img/x.webp" */
  if(!u)return '';u=String(u).replace(/^url\(["']?|["']?\)$/g,'');if(/^(data|blob):/.test(u))return '';
  try{u=new URL(u,location.href).href}catch(e){return ''}
  /* menší verze fotky (x-640.webp, x-1024.webp) patří k původní x.webp */
  return u.indexOf(BASE)===0?u.slice(BASE.length).replace(/[?#].*$/,'').replace(/-(640|1024)\.webp$/,'.webp'):'';
}
function hash(s){var h=5381;for(var i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))|0;return (h>>>0).toString(36)}
function jeIkona(svg){
  if(!svg||svg.tagName.toLowerCase()!=='svg'||(svg.parentNode&&svg.parentNode.closest&&svg.parentNode.closest('svg')))return false;
  var vb=(svg.getAttribute('viewBox')||'').replace(/,/g,' ').trim();
  if(vb!=='0 0 24 24'&&vb!=='0 0 16 16')return false;
  return !svg.querySelector('text,image,foreignObject')&&!svg.closest('.kke-ui,.flag');
}
function klicIkony(svg){
  if(svg.dataset.i)return svg.dataset.i;
  if(svg.__kkI==null)svg.__kkI='h:'+hash(norm(svg.innerHTML).replace(/\s*\/>/g,'/>'));
  return svg.__kkI;
}

/* ---------- použití ---------- */
var NUM=/[0-9](?:[0-9  ]*[0-9])?/;
function naEura(czk){return Math.round(czk/KURZ/ZAOKR)*ZAOKR}
function fmtE(v){return v.toLocaleString(L==='en'?'en-GB':L==='de'?'de-DE':'cs-CZ',{minimumFractionDigits:v%1?2:0,maximumFractionDigits:2})}
function cislo(t){return +t.replace(/[  ]/g,'')}
function prevod(t){/* "1 150 Kč" → "46 €",  "190–990 Kč" → "8–40 €",  samotné "Kč" → "€" */
  t=t.replace(/([0-9](?:[0-9  ]*[0-9])?)(\s?[–-]\s?)([0-9](?:[0-9  ]*[0-9])?)([  ]?)Kč/g,function(a,x,p,y,m){return fmtE(naEura(cislo(x)))+p+fmtE(naEura(cislo(y)))+' €'});
  t=t.replace(/([0-9](?:[0-9  ]*[0-9])?)([  ]?)Kč/g,function(a,x){return fmtE(naEura(cislo(x)))+' €'});
  return t.replace(/Kč/g,'€');
}
function textSoused(n,smer){/* nejbližší textový uzel před / za n (v rámci 3 úrovní) */
  var e=n,k=0;while(e&&k<4){var s=smer<0?e.previousSibling:e.nextSibling;
    while(s){if(s.nodeType===3&&s.data.trim())return s;if(s.nodeType===1){var w=document.createTreeWalker(s,NodeFilter.SHOW_TEXT),x,last=null;while((x=w.nextNode())){if(x.data.trim()){if(smer>0)return x;last=x}}if(last)return last}s=smer<0?s.previousSibling:s.nextSibling}
    e=e.parentNode;k++}
  return null;
}
var JEN_CISLO=/^\s*(?:od\s+)?[0-9](?:[0-9  ]*[0-9])?\s*$/;
function mena(out,n,src){
  if(out.indexOf('Kč')>=0){
    if(/^\s*Kč/.test(out)){var pr=textSoused(n,-1);if(pr&&JEN_CISLO.test(pr.__kkSrc!=null?pr.__kkSrc:pr.data)){var ps=pr.__kkSrc!=null?pr.__kkSrc:pr.data;pr.__kkSrc=ps;pr.data=ps.replace(NUM,function(x){return fmtE(naEura(cislo(x)))});pr.__kkl=pr.data}}
    return prevod(out);
  }
  if(JEN_CISLO.test(out)){var nx=textSoused(n,1);if(nx&&/^\s*Kč/.test(nx.__kkSrc!=null?nx.__kkSrc:nx.data))return out.replace(NUM,function(x){return fmtE(naEura(cislo(x)))})}
  return out;
}
function text(n){
  if(n.__kkl!==undefined&&n.data===n.__kkl)return;
  var p=n.parentNode;if(!p||p.nodeType!==1||(p.closest&&p.closest('script,style,noscript,textarea,.kke-ui,[data-bez-meny]')))return;
  var src=n.data,out=src;n.__kkSrc=src;
  if(!p.closest(SKIP)){var o=norm(src);if(o){n.__kko=o;if(PD===null)slov();var tr=T[o]!=null&&T[o]!==o?T[o]:(L!=='cs'?vzory(o):null);if(tr!=null){var m=src.match(/^(\s*)[\s\S]*?(\s*)$/);out=m[1]+tr+m[2]}}}
  else if(L!=='cs'&&p.closest('[data-c]:not(.gl-i)')){var o2=norm(src),tr2=o2&&vzory(o2);if(tr2){var m2=src.match(/^(\s*)[\s\S]*?(\s*)$/);out=m2[1]+tr2+m2[2]}}
  if(MENA==='EUR')out=mena(out,n,src);
  if(out!==n.data)n.data=out;
  n.__kkl=n.data;
}
function obrazek(img){
  var src=img.getAttribute('src');if(img.__kkl===src)return;
  var c=img.__kko&&img.__kkl===src?img.__kko:cesta(src);if(!c)return;
  img.__kko=c;
  if(O[c]){
    if(URLY[c]){img.removeAttribute('srcset');if(src!==URLY[c])img.setAttribute('src',URLY[c]);img.removeAttribute('data-kkp-ceka')}
    else img.setAttribute('data-kkp-ceka','');
  }
  img.__kkl=img.getAttribute('src');
}
function pozadi(el){
  var bg=el.style&&el.style.backgroundImage;if(!bg||bg.indexOf('url(')<0||el.__kkb===bg)return;
  var m=bg.match(/url\(["']?([^"')]+)["']?\)/),c=m&&cesta(m[1]);
  if(c&&O[c]&&URLY[c]){el.__kkbo=c;el.style.backgroundImage='url("'+URLY[c]+'")'}
  el.__kkb=el.style.backgroundImage;
}
/* ikona z administrace: jen tvary SVG (path, circle …) s geometrickými atributy, nic jiného (stejně čistí server) */
var SVGT={path:1,circle:1,ellipse:1,line:1,polyline:1,polygon:1,rect:1},SVGA=/^(d|cx|cy|r|rx|ry|x|y|x1|y1|x2|y2|width|height|points|transform|stroke-width|fill|stroke|opacity)$/;
function svgCisty(s){var t=document.createElement('template');t.innerHTML='<svg xmlns="http://www.w3.org/2000/svg">'+String(s||'')+'</svg>';var g=t.content.firstChild,o='';
  if(g)[].forEach.call(g.children,function(c){var n=c.tagName.toLowerCase();if(!SVGT[n])return;o+='<'+n;[].forEach.call(c.attributes,function(a){if(SVGA.test(a.name)&&/^[0-9a-zA-Z .,\-#%()]*$/.test(a.value))o+=' '+a.name+'="'+a.value+'"'});o+='/>'});return o}
function ikona(svg){
  if(svg.__kkl!==undefined&&svg.innerHTML===svg.__kkl)return;
  if(!jeIkona(svg))return;
  if(svg.__kkpuv==null){svg.__kkpuv=svg.innerHTML;svg.__kkvb=svg.getAttribute('viewBox')}
  var z=I[klicIkony(svg)];
  if(z&&z.s){
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');
    if(!svg.getAttribute('stroke-width'))svg.setAttribute('stroke-width','2');
    svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.innerHTML=svgCisty(z.s);
  }
  svg.__kkl=svg.innerHTML;
}
/* překlad popisků (alt, aria-label, title, placeholder) a SEO */
var ATR=['aria-label','alt','title','placeholder'];
function atributy(el){if(L==='cs'||!el.getAttribute)return;var d=slov();if(!d)return;
  for(var i=0;i<4;i++){var a=ATR[i],v=el.getAttribute(a);if(!v||(el.__kka&&el.__kka[a]===v))continue;
    var o=norm(v),tr=(d.popisky&&d.popisky[o])||(T[o]!=null&&T[o]!==o?T[o]:null)||vzory(o);
    if(tr&&tr!==v){(el.__kka=el.__kka||{})[a]=tr;el.setAttribute(a,tr)}}}
function seo(){if(L==='cs')return;var d=slov();if(!d||!d.seo)return;if(d.seo.title)document.title=d.seo.title;
  var m=document.querySelector('meta[name=description]');if(m&&d.seo.desc)m.setAttribute('content',d.seo.desc);
  var kw=document.querySelector('meta[name=keywords]');if(kw&&d.seo.keywords)kw.setAttribute('content',d.seo.keywords);
  [['og:title','title'],['og:description','desc']].forEach(function(x){var e=document.querySelector('meta[property="'+x[0]+'"]');if(e&&d.seo[x[1]])e.setAttribute('content',d.seo[x[1]])});
  var ol=document.querySelector('meta[property="og:locale"]');if(ol)ol.setAttribute('content',L==='en'?'en_GB':'de_DE')}
function projdi(root){
  if(root.nodeType===3){text(root);return}
  if(root.nodeType!==1)return;
  var tag=root.tagName.toLowerCase();if(tag==='script'||tag==='style')return;
  var w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),n;while((n=w.nextNode()))text(n);
  if(tag==='img')obrazek(root);if(tag==='svg')ikona(root);
  if(L!=='cs'){atributy(root);[].forEach.call(root.querySelectorAll('[aria-label],[alt],[title],[placeholder]'),atributy)}
  [].forEach.call(root.getElementsByTagName('img'),obrazek);
  [].forEach.call(root.getElementsByTagName('svg'),ikona);
  if(maObr){if(root.style)pozadi(root);[].forEach.call(root.querySelectorAll('[style*="url("]'),pozadi)}
}
/* obrázky na pozadí z CSS souborů – přepíše přímo pravidla stylů */
function cssPozadi(){
  if(!maObr)return;
  [].forEach.call(document.styleSheets,function(sh){var r;try{r=sh.cssRules}catch(e){return}
    (function walk(rs){[].forEach.call(rs,function(x){
      if(x.cssRules)walk(x.cssRules);
      if(!x.style)return;
      ['background-image','background'].forEach(function(p){var v=x.style.getPropertyValue(p);if(!v||v.indexOf('url(')<0)return;
        var nv=v.replace(/url\(["']?([^"')]+)["']?\)/g,function(a,u){var full;try{full=new URL(u,sh.href||location.href).href}catch(e){return a}
          if(!x.__kko)x.__kko={};var c=x.__kko[u]||cesta(full);if(c){x.__kko[u]=c;if(O[c]&&URLY[c]){x.__kko[URLY[c]]=c;return 'url("'+URLY[c]+'")'}}return a});
        if(nv!==v)x.style.setProperty(p,nv,x.style.getPropertyPriority(p));
      });
    })})(r);
  });
}
var maObr=Object.keys(O).length>0;
var zapnuto=EDIT||maObr||MENA==='EUR'||L!=='cs'||Object.keys(T).length>0||Object.keys(I).length>0;

window.KKP={
  EDIT:EDIT,jazyk:L,mena:function(){return MENA},euraPovolena:EUR_OK,kurz:KURZ,naEura:naEura,
  nastavMenu:function(m){if(m!=='EUR'&&m!=='CZK'||m===MENA||EDIT||PELA)return;MENA=window.KK_MENA=m;try{localStorage.setItem('kkt.mena',JSON.stringify(m))}catch(e){}
    if(!mo)zapniSledovani();var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),n,a=[];while((n=w.nextNode()))if(n.__kkSrc!=null)a.push(n);
    a.forEach(function(x){x.data=x.__kkSrc;x.__kkl=undefined});a.forEach(function(x){if(x.__kkl===undefined)text(x)});projdi(document.body);
    document.dispatchEvent(new CustomEvent('kk-mena',{detail:m}))},
  jeIkona:jeIkona,klicIkony:klicIkony,cesta:cesta,norm:norm,
  texty:function(){return T},obrazky:function(){return O},ikony:function(){return I},
  puvodniText:function(n){return n.__kko||norm(n.data)},
  puvodniFotka:function(el){if(el.tagName==='IMG')return el.__kko||cesta(el.getAttribute('src'));return el.__kkbo||''},
  url:function(c){return URLY[c]||(c?BASE+c:'')},
  /* živé nastavení (editační režim) – uložení dělá administrace / editace */
  nastavText:function(orig,nove){if(nove==null||nove===orig){if(L!=='cs'&&Tcs[orig]!=null)T[orig]=Tcs[orig];else delete T[orig]}else T[orig]=nove;
    var w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),n;
    while((n=w.nextNode()))if(n.__kko===orig){var m=n.data.match(/^(\s*)[\s\S]*?(\s*)$/);n.data=m[1]+(T[orig]!=null?T[orig]:orig)+m[2];n.__kkl=n.data}},
  nastavFotku:function(c,z,url){
    if(z){O[c]=z;URLY[c]=url}else{delete O[c];delete URLY[c]}
    maObr=true;
    [].forEach.call(document.getElementsByTagName('img'),function(i){if(i.__kko===c){i.removeAttribute('srcset');i.setAttribute('src',z?url:BASE+c);i.__kkl=i.getAttribute('src');i.removeAttribute('data-kkp-ceka')}});
    [].forEach.call(document.querySelectorAll('[style*="url("]'),function(e){if(e.__kkbo===c||cesta((e.style.backgroundImage.match(/url\(["']?([^"')]+)/)||[])[1])===c){e.__kkbo=c;e.style.backgroundImage='url("'+(z?url:BASE+c)+'")';e.__kkb=e.style.backgroundImage}});
    [].forEach.call(document.styleSheets,function(sh){var r;try{r=sh.cssRules}catch(e){return}(function walk(rs){[].forEach.call(rs,function(x){if(x.cssRules)walk(x.cssRules);if(!x.style||!x.__kko)return;
      ['background-image','background'].forEach(function(p){var v=x.style.getPropertyValue(p);if(!v)return;var nv=v.replace(/url\(["']?([^"')]+)["']?\)/g,function(a,u){var cc=x.__kko[u];if(cc!==c)return a;var nu=z?url:BASE+c;x.__kko[nu]=c;return 'url("'+nu+'")'});if(nv!==v)x.style.setProperty(p,nv,x.style.getPropertyPriority(p))})})})(r)});
    cssPozadi();
  },
  nastavIkonu:function(k,z){if(z)I[k]=z;else delete I[k];
    [].forEach.call(document.getElementsByTagName('svg'),function(s){if(s.__kkpuv==null||klicIkony(s)!==k)return;
      if(z){s.setAttribute('viewBox','0 0 24 24');s.setAttribute('fill','none');s.setAttribute('stroke','currentColor');if(!s.getAttribute('stroke-width'))s.setAttribute('stroke-width','2');s.setAttribute('stroke-linecap','round');s.setAttribute('stroke-linejoin','round');s.innerHTML=svgCisty(z.s)}
      else{s.innerHTML=s.__kkpuv;if(s.__kkvb)s.setAttribute('viewBox',s.__kkvb)}
      s.__kkl=s.innerHTML})},
  puvodniIkona:function(svg){return svg.__kkpuv!=null?svg.__kkpuv:svg.innerHTML},
  /* úložiště fotek */
  fotky:{
    uloz:function(id,blob){return tx('readwrite',function(s){s.put({id:id,blob:blob,kdy:Date.now()})})},
    nacti:function(id){return tx('readonly',function(s){return s.get(id)})},
    vse:function(){return tx('readonly',function(s){return s.getAll()})},
    smaz:function(ids){return tx('readwrite',function(s){ids.forEach(function(i){s.delete(i)})})},
    vymaz:function(){return tx('readwrite',function(s){s.clear()})}
  },
  znovu:function(){if(document.body)projdi(document.body)}
};
var mo=null,opt={childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:(maObr?['src','style']:['src']).concat(L!=='cs'?['aria-label','alt','title','placeholder']:[])};
function zapniSledovani(){if(mo)return;
mo=new MutationObserver(zpracuj);mo.observe(document.documentElement,opt)}
if(!zapnuto)return;

if(maObr){var st=document.createElement('style');st.textContent='img[data-kkp-ceka]{visibility:hidden}';document.head.appendChild(st)}
function zpracuj(rs){
  for(var i=0;i<rs.length;i++){var r=rs[i];
    if(r.type==='childList'){for(var j=0;j<r.addedNodes.length;j++)projdi(r.addedNodes[j]);
      if(r.target.tagName&&r.target.tagName.toLowerCase()==='svg')ikona(r.target);
      else if(r.target.nodeType===1&&r.target.closest){var s=r.target.closest('svg');if(s&&s.parentNode&&!s.parentNode.closest('svg'))ikona(s)}}
    else if(r.type==='characterData')text(r.target);
    else if(r.attributeName==='src'&&r.target.tagName==='IMG')obrazek(r.target);
    else if(r.attributeName==='style')pozadi(r.target);
    else if(ATR.indexOf(r.attributeName)>=0)atributy(r.target);
  }
}
zapniSledovani();
if(document.body)projdi(document.body);
document.addEventListener('DOMContentLoaded',function(){projdi(document.body);cssPozadi();seo()});
/* celý web.css se načítá bez blokování – vyměněná pozadí použít i na něj, až dorazí */
document.addEventListener('load',function(e){if(e.target&&e.target.tagName==='LINK')cssPozadi()},true);

/* načtení nahrazených fotek */
if(maObr)KKP.fotky.vse().then(function(a){
  var m={};a.forEach(function(x){m[x.id]=x});
  Object.keys(O).forEach(function(c){var z=O[c];if(z&&z.url)URLY[c]=z.url;else if(z&&m[z.id])URLY[c]=URL.createObjectURL(m[z.id].blob)});
  [].forEach.call(document.getElementsByTagName('img'),function(i){i.__kkl=null;obrazek(i)});
  [].forEach.call(document.querySelectorAll('[style*="url("]'),function(e){e.__kkb=null;pozadi(e)});
  cssPozadi();if(document.readyState!=='loading')cssPozadi();else document.addEventListener('DOMContentLoaded',cssPozadi);
}).catch(function(){[].forEach.call(document.querySelectorAll('img[data-kkp-ceka]'),function(i){i.removeAttribute('data-kkp-ceka')})});
})();
;

/* ===== upozornění na webu (Nastavení → Upozornění na webu) =====
   Klíč „upozorneni“ (web kempu) / „pela.upozorneni“ (web PE-LA):
   {zap, text, textEn, textDe, odkaz, tlacitko, tlacitkoEn, tlacitkoDe, do:'YYYY-MM-DD', id}
   Okénko vlevo dole, návštěvník ho může zavřít (zapamatuje se, dokud se text nezmění).
   Prázdný překlad = v tom jazyce se upozornění neukáže. */
(function(){
'use strict';
var PELA=window.KK_WEB==='pela',k=(PELA?'pela.':'')+'upozorneni',U=null;
if(/[?&]edit(=1)?(&|$)/.test(location.search)||/\/admin\//.test(location.pathname))return;
try{U=window.KK_DATA?KK_DATA[k]:JSON.parse(localStorage.getItem('kkt.'+k)||'null')}catch(e){U=null}
if(!U||!U.zap)return;
var d=new Date(),dnes=d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);
if(U.do&&U.do<dnes)return;
if(U.od&&U.od>dnes)return;
var L=window.KK_LANG||document.documentElement.lang||'cs',suf=L==='en'?'En':L==='de'?'De':'';
var text=String(U['text'+suf]||'').trim();if(!text)return;
var ZK='kk-upozorneni-zavreno';
try{if(localStorage.getItem(ZK)===k+':'+(U.id||''))return}catch(e){}
var odkaz=String(U.odkaz||'').trim();if(odkaz&&!/^(https?:\/\/|mailto:|tel:|\/|#)/i.test(odkaz))odkaz='https://'+odkaz;
var tl=String(U['tlacitko'+suf]||'').trim()||(odkaz?({cs:'Více informací',en:'More info',de:'Mehr erfahren'}[L]||'Více informací'):'');
function ukaz(){
  if(document.getElementById('kk-upoz'))return;
  var s=document.createElement('style');
  s.textContent='#kk-upoz{position:fixed;left:18px;bottom:18px;z-index:990;max-width:min(400px,calc(100vw - 36px));display:flex;gap:12px;align-items:flex-start;background:var(--deep,#0f2219);color:#fff;border-radius:18px;padding:16px 14px 16px 18px;box-shadow:0 22px 50px -18px rgba(0,0,0,.6),0 0 0 1px rgba(255,255,255,.06);font:500 15px/1.45 "Plus Jakarta Sans",system-ui,sans-serif;transform:translateY(24px);opacity:0;transition:transform .45s cubic-bezier(.2,.8,.2,1),opacity .45s;text-align:left}'+
   '#kk-upoz.on{transform:none;opacity:1}#kk-upoz .ku-i{flex:0 0 auto;width:34px;height:34px;border-radius:50%;background:var(--sun,#f4a64a);color:var(--deep,#0f2219);display:grid;place-items:center}'+
   '#kk-upoz .ku-t{flex:1;min-width:0;white-space:pre-line;overflow-wrap:anywhere;padding-top:5px}#kk-upoz .ku-a{display:inline-block;margin-top:10px;background:var(--sun,#f4a64a);color:var(--deep,#0f2219);font-weight:700;font-size:14px;padding:8px 16px;border-radius:999px;text-decoration:none;white-space:pre-line}#kk-upoz .ku-a:hover{filter:brightness(1.06)}'+
   '#kk-upoz .ku-x{flex:0 0 auto;width:32px;height:32px;margin:-4px -2px 0 0;border:0;border-radius:50%;background:rgba(255,255,255,.1);color:#fff;font-size:20px;line-height:1;cursor:pointer}#kk-upoz .ku-x:hover{background:rgba(255,255,255,.2)}'+
   '@media(max-width:640px){#kk-upoz{left:10px;right:86px;bottom:12px;max-width:none;font-size:14.5px;padding:14px 12px 14px 14px}#kk-upoz .ku-i{display:none}}@media print{#kk-upoz{display:none}}@media(prefers-reduced-motion:reduce){#kk-upoz{transition:none}}';
  document.head.appendChild(s);
  var b=document.createElement('aside');b.id='kk-upoz';b.setAttribute('role','status');b.setAttribute('aria-label',{cs:'Upozornění',en:'Notice',de:'Hinweis'}[L]||'Upozornění');
  b.innerHTML='<span class="ku-i" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg></span><div class="ku-t"></div><button type="button" class="ku-x"></button>';
  var t=b.querySelector('.ku-t');t.appendChild(document.createTextNode(text));
  if(odkaz){var a=document.createElement('a');a.className='ku-a';a.href=odkaz;a.textContent=tl;if(/^https?:/i.test(odkaz)&&odkaz.indexOf(location.host)<0){a.target='_blank';a.rel='noopener'}
    t.appendChild(document.createElement('br'));t.appendChild(a)}
  var x=b.querySelector('.ku-x');x.textContent='×';x.setAttribute('aria-label',{cs:'Zavřít',en:'Close',de:'Schließen'}[L]||'Zavřít');
  x.onclick=function(){try{localStorage.setItem(ZK,k+':'+(U.id||''))}catch(e){}b.classList.remove('on');setTimeout(function(){b.remove()},450)};
  document.body.appendChild(b);setTimeout(function(){b.classList.add('on')},40)}
function start(){setTimeout(ukaz,2000)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();

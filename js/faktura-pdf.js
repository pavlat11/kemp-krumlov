/* =====================================================================
   Kemp Krumlov – faktura v PDF (jsPDF + písmo s češtinou)
   Společné pro administraci (admin/platby.js) i stránku pro hosta (faktura.html, odkaz z e-mailu).
   KKFA.pdf(fa, root) → Promise s jsPDF dokumentem; KKFA.nazev(fa) → název souboru.
   ===================================================================== */
(function(){
'use strict';
var kc=function(n){n=Math.round((+n||0)*100)/100;var s=Math.abs(n).toFixed(n%1?2:0).replace('.',',').replace(/\B(?=(\d{3})+(?!\d))/g,' ');return (n<0?'− ':'')+s+' Kč'};
var KRR=function(iso){if(!iso)return '';var p=String(iso).slice(0,10).split('-');return (+p[2])+'. '+(+p[1])+'. '+p[0]};
var nactiJs=function(root,src,test){return test()?Promise.resolve():new Promise(function(ok,no){var s=document.createElement('script');s.src=root+src;s.onload=ok;s.onerror=function(){no(new Error('Nepodařilo se načíst '+src))};document.head.appendChild(s)})};
function knihovny(root){return Promise.all([nactiJs(root,'js/vendor/jspdf.umd.min.js?v=421',function(){return window.jspdf}),nactiJs(root,'js/vendor/faktura-pismo.js?v=1',function(){return window.KKP_PISMA}),nactiJs(root,'js/vendor/qrcode.js',function(){return window.qrcode})])}
function ibanCZ(u){u=String(u||'').replace(/\s/g,'').toUpperCase();if(/^CZ\d{22}$/.test(u))return u;var m=u.match(/^(?:(\d{1,6})-)?(\d{2,10})\/(\d{4})$/);if(!m)return '';
  var pad=function(x,n){x=String(x||'');while(x.length<n)x='0'+x;return x},bban=m[3]+pad(m[1],6)+pad(m[2],10),z=bban+'123500',r=0;for(var i=0;i<z.length;i++)r=(r*10+(+z[i]))%97;return 'CZ'+pad(98-r,2)+bban}
function nazev(fa){var x=fa.data||{};return (x.opravuje?'Opravny-doklad-':x.typ==='zal'?'Zalohova-faktura-':'Faktura-')+fa.cislo+'.pdf'}
function pdf(fa,root){return knihovny(root||'').then(function(){
  var x=fa.data||{};
  var zalF=x.typ==='zal',dod=x.dodavatel||{},odb=x.odberatel||{},doc=new window.jspdf.jsPDF({unit:'mm',format:'a4'});
  doc.addFileToVFS('carlito-r.ttf',KKP_PISMA.r);doc.addFont('carlito-r.ttf','C','normal');doc.addFileToVFS('carlito-b.ttf',KKP_PISMA.b);doc.addFont('carlito-b.ttf','C','bold');
  var Kc=function(n){return kc(n).replace(/ /g,' ').replace('−','-')},T=function(s){return String(s==null?'':s).replace(/ /g,' ')},
    F=function(w,s,c){doc.setFont('C',w);doc.setFontSize(s);doc.setTextColor.apply(doc,c||[20,34,26])};
  var Lm=18,Rm=192,y=20,zel=[23,59,42],sed=[110,118,112];
  /* hlavička */
  F('bold',24,zel);doc.text((fa.data&&fa.data.opravuje?'Opravný doklad':zalF?'Zálohová faktura':'Faktura'),Lm,y+4);F('normal',10,sed);doc.text(fa.data&&fa.data.opravuje?'opravuje '+(zalF?'zálohovou fakturu ':'fakturu ')+fa.data.opravuje+' – nahrazuje ji':zalF?'výzva k zaplacení zálohy – není daňový doklad':dod.platceDph?'daňový doklad':'není daňový doklad – dodavatel není plátce DPH',Lm,y+10);
  F('bold',13);doc.text('č. '+fa.cislo,Rm,y+3,{align:'right'});F('normal',9.5,sed);
  doc.text('Vystaveno: '+T(KRR(fa.vystaveno)),Rm,y+9,{align:'right'});if(!zalF)doc.text((dod.platceDph?'Datum zdaň. plnění: ':'Datum plnění: ')+T(KRR(x.duzp||fa.vystaveno)),Rm,y+14,{align:'right'});
  y+=28;doc.setDrawColor(225,220,208);doc.line(Lm,y,Rm,y);y+=8;
  /* dodavatel / odběratel */
  var blok=function(xx,nad,L){F('bold',8.5,sed);doc.text(nad.toUpperCase(),xx,y);var yy=y+6;L.forEach(function(l,i){if(!l)return;F(i===0?'bold':'normal',i===0?11.5:10);doc.splitTextToSize(T(l),82).forEach(function(t){doc.text(t,xx,yy);yy+=i===0?5.5:4.8})});return yy};
  var y1=blok(Lm,'Dodavatel',[dod.nazev].concat(String(dod.adresa||'').split('\n')).concat([dod.ico?'IČO: '+dod.ico:'',dod.dic?'DIČ: '+dod.dic:'',dod.email,dod.telefon,dod.rejstrik]));
  var y2=blok(110,'Odběratel',[odb.jmeno].concat(String(odb.adresa||'').split('\n')).concat([odb.ico?'IČO: '+odb.ico:'',odb.dic?'DIČ: '+odb.dic:'',odb.email,odb.telefon]));
  y=Math.max(y1,y2)+4;
  /* platební údaje */
  var uh=(x.uhrazeno||[]).reduce(function(s,u){return s+(+u.castka||0)},0),zb=Math.round((x.celkem-uh)*100)/100;
  doc.setFillColor(246,243,236);doc.roundedRect(Lm,y,Rm-Lm,17,2.5,2.5,'F');
  var pp=[['Číslo účtu',x.ucet||'—'],['Variabilní symbol',x.vs||'—'],['Splatnost',zb>0?KRR(x.splatnost):'uhrazeno'],['Způsob platby','převodem']];
  pp.forEach(function(p,i){var xx=Lm+5+i*43.5;F('normal',8.5,sed);doc.text(p[0],xx,y+6.5);F('bold',11);doc.text(T(p[1]),xx,y+12.5)});
  y+=26;
  /* položky */
  F('bold',8.5,sed);doc.text('POLOŽKA',Lm,y);doc.text('CENA',Rm,y,{align:'right'});y+=2.5;doc.setDrawColor(225,220,208);doc.line(Lm,y,Rm,y);y+=6;
  (x.polozky||[]).forEach(function(p){F('bold',11);doc.text(T(p.t),Lm,y);doc.text(Kc(p.c),Rm,y,{align:'right'});y+=5;if(p.pod){F('normal',9.5,sed);doc.splitTextToSize(T(p.pod),140).forEach(function(t){doc.text(t,Lm,y);y+=4.5})}y+=3});
  doc.line(Lm,y,Rm,y);y+=7;
  F('bold',12);doc.text(zalF?'Záloha':'Celkem',120,y);doc.text(Kc(x.celkem),Rm,y,{align:'right'});y+=7;
  (x.uhrazeno||[]).forEach(function(u){F('normal',10,sed);var rr=doc.splitTextToSize(T(u.t),50);doc.text('- '+Kc(u.castka),Rm,y,{align:'right'});rr.forEach(function(t){doc.text(t,120,y);y+=4.5});y+=1});
  y+=2;doc.setFillColor.apply(doc,zb>0?[253,240,222]:[227,243,232]);doc.roundedRect(116,y-5.5,Rm-116,11,2,2,'F');
  F('bold',13,zb>0?[143,82,8]:[47,125,76]);doc.text(zb>0?'K úhradě':'Uhrazeno',120,y+1.8);doc.text(zb>0?Kc(zb):Kc(uh),Rm-4,y+1.8,{align:'right'});y+=14;
  if(!dod.platceDph){F('normal',9.5,sed);doc.text('Nejsem plátce DPH.',Lm,y-12)}
  /* QR platba na zbytek */
  var ib=ibanCZ(x.ucet);
  if(zb>0&&ib&&window.qrcode){var msg=('KEMP KRUMLOV '+fa.cislo).normalize('NFD').replace(/[̀-ͯ]/g,''),spd='SPD*1.0*ACC:'+ib+'*AM:'+zb.toFixed(2)+'*CC:CZK'+(x.vs?'*X-VS:'+x.vs:'')+(x.splatnost?'*DT:'+x.splatnost.replace(/-/g,''):'')+'*MSG:'+msg;
    var q=qrcode(0,'M');q.addData(spd);q.make();var n=q.getModuleCount(),vel=34,m=vel/n,qx=Lm,qy=y-4;doc.setFillColor(20,34,26);
    for(var a=0;a<n;a++)for(var b=0;b<n;b++)if(q.isDark(a,b))doc.rect(qx+b*m,qy+a*m,m+0.02,m+0.02,'F');
    F('bold',10);doc.text('QR Platba',qx+vel+5,qy+5);F('normal',9.5,sed);doc.text(doc.splitTextToSize('Naskenujte v mobilním bankovnictví – částka, účet i variabilní symbol se vyplní samy.',70),qx+vel+5,qy+10);y=qy+vel+8}
  if(x.poznamka){F('normal',10,sed);doc.text(doc.splitTextToSize(T(x.poznamka),Rm-Lm),Lm,Math.max(y,250))}
  F('normal',8,sed);doc.text('Vystavil(a): '+T(x.kdo||'')+' · Kemp Krumlov',Lm,285);doc.text('www.kemp-krumlov.cz',Rm,285,{align:'right'});
  return doc})}
window.KKFA={pdf:pdf,nazev:nazev,kc:kc,KRR:KRR};
})();

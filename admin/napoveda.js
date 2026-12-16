/* =====================================================================
   Kemp Krumlov – NÁPOVĚDA „Jak to funguje“ (Systém → Nápověda)
   Popis věcí, které se dějí samy na pozadí nebo nejsou na první pohled
   vidět: automatické úlohy (cron), noční záloha, hlídání docházky,
   historie změn, zkušební data, co si pamatuje prohlížeč…
   Jen text – nic nemění. Odkazy „Otevřít“ vedou do příslušné sekce
   (ukážou se jen tomu, kdo do ní má přístup).
   Při změně chování na serveru (api/lib.php kk_cron, api/maily.php
   kk_auto_maily, api/dochazka.php) upravit i text tady.
   ===================================================================== */
(function(){
'use strict';
var esc=function(t){return String(t==null?'':t).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
function ja(){try{return KK.auth.meSync()||{}}catch(e){return {}}}
function smi(s){try{return KK.auth.muze(s)}catch(e){return false}}
function admin(){return ja().role==='admin'}
/* tlačítko do sekce administrace; nt = záložka v Nastavení */
function jdi(hash,text,nt){var s=hash.split('/')[0];if(s==='dochazka'?!smi('dochazka'):!smi(s))return '';
  return '<button type="button" class="btn sm gh" data-jdi="'+esc(hash)+'"'+(nt?' data-nt="'+esc(nt)+'"':'')+'>'+esc(text)+' →</button>'}
function api(){try{return new URL((window.KKS&&KKS.root||'../')+'api/',location.href).href}catch(e){return '/api/'}}

/* kapitoly: [id, nadpis, krátký popis, obsah (funkce → HTML)] */
var K=[
 ['navody','Návody ke stažení','Celé návody s obrázky v PDF',function(){var N=function(f,t,p,v){return '<li><a class="np-pdf" href="navody/'+f+'" download target="_blank" rel="noopener"><span class="np-pdf-i" aria-hidden="true">PDF</span><span><b>'+t+'</b><small>'+p+' · '+v+'</small></span></a></li>'};return ''+
  '<p>Podrobné návody krok za krokem s obrázky. Můžete si je stáhnout, vytisknout nebo poslat obsluze.</p>'+
  '<ul class="np-dl">'+
   N('navod-administrace-kemp-krumlov.pdf','Návod k administraci','pro správce a vedoucí – rezervace, ubytování, lodě, platby, docházka, nastavení','1,8 MB')+
   N('navod-aplikace-obsluhy-kemp-krumlov.pdf','Návod k aplikaci obsluhy a píchačce','pro obsluhu – aplikace v telefonu, příchod a odchod, volno, výměny směn','12 MB')+
  '</ul>'}],

 ['ulohy','Automatické úlohy (každou hodinu)','Co server dělá sám bez vás',function(){return ''+
  '<p>Server má sadu <b>pravidelných úloh</b>, které běží zhruba <b>jednou za hodinu</b>. Nemusíte kvůli nim mít otevřenou administraci ani nic mačkat. Při každém běhu postupně:</p>'+
  '<ol class="np-ol">'+
   '<li><b>Stáhne stav vody na Vltavě</b> z ČHMÚ (Vyšší Brod a Český Krumlov) – průtok, výšku hladiny a teplotu. Na webu se pak ukazuje semafor „dá se jet / nedá se jet“ a graf za 7 dní.</li>'+
   '<li><b>Stáhne platby z banky a spáruje je</b> podle variabilního symbolu (= číslo rezervace). Jen když je v Nastavení → Platby zapnuté napojení na banku. Při ručním režimu tento krok nic nedělá.</li>'+
   '<li><b>Zruší propadlé rezervace</b> – rezervace čekající na zálohu, u které uplynula splatnost a záloha nepřišla. Host dostane e-mail „Rezervace propadla“ a do historie rezervace se zapíše „Propadla – záloha nepřišla do …“. '+
     'Když přišla <b>aspoň část zálohy</b>, rezervace se <b>nezruší</b> – kemp dostane e-mail a do historie se zapíše upozornění, ať se s hostem domluvíte.</li>'+
   '<li><b>Pošle automatické e-maily</b> (přehled je níže).</li>'+
   '<li><b>V noci zazálohuje databázi</b> (viz další kapitola).</li>'+
  '</ol>'+
  '<h3>Kdy úlohy běží</h3>'+
  '<p>Spouští je sám web: když někdo otevře web nebo administraci a od posledního běhu uplynulo víc než 50 minut, úlohy se na pozadí spustí (návštěvník nic nepozná). Aby běžely i v noci a v klidných dnech, kdy web nikdo neotevře, spouští je navíc <b>plánovaná úloha (cron) na hostingu WEDOS</b> každou hodinu. Dva běhy najednou nikdy nenastanou – druhý se pozná a hned skončí.</p>'+
  '<h3>Kde uvidíte, že proběhly</h3>'+
  '<p>V <b>Nastavení → Záloha a úlohy</b> je karta <b>Automatické úlohy</b>: kdy běžely naposledy, kolik e-mailů a jakých se odeslalo a kolik rezervací propadlo. Tlačítkem <b>Spustit teď</b> je pustíte hned (třeba po zapnutí banky). Tato karta je jen pro správce.</p>'+
  '<p class="np-tip"><b>Když něco nedorazí:</b> každý e-mail odejde jen jednou (u rezervace se zapíše, že odešel). Když se odeslání nepovede, zapíše se chyba do historie rezervace a při dalším běhu se to zkusí znovu. Za jeden běh odejde nejvýš 20 e-mailů, zbytek počká na další hodinu.</p>'+
  '<div class="np-go">'+(admin()?jdi('rez_nastaveni','Záloha a úlohy','zal'):'')+jdi('rez_nastaveni','Nastavení e-mailů','mail')+'</div>'}],

 ['maily','Automatické e-maily','Co a kdy odchází hostům a kempu',function(){var R=function(a,b,c){return '<tr><th scope="row">'+a+'</th><td>'+b+'</td><td>'+c+'</td></tr>'};return ''+
  '<p>Odcházejí při hodinových úlohách. Každý typ jde vypnout v <b>Nastavení → E-maily</b> přepínačem <b>Posílat automaticky</b> u dané šablony; tam také upravíte text (česky, anglicky, německy – host dostane jazyk, ve kterém rezervoval).</p>'+
  '<div class="np-tab"><table><thead><tr><th>E-mail</th><th>Komu a kdy</th><th>Podmínka</th></tr></thead><tbody>'+
   R('Den před příjezdem','hostovi den před příjezdem, od 10:00','potvrzená rezervace s ubytováním')+
   R('Ráno v den plavby','hostovi v den půjčení lodí, 7:00–15:00','potvrzená nebo ubytovaná rezervace s loděmi')+
   R('Recenze','hostovi den po odjezdu, od 11:00 (nejpozději do 4 dnů)','vyplněný odkaz na hodnocení na Googlu')+
   R('Připomínka zálohy','hostovi den před splatností zálohy, od 9:00','záloha ještě nepřišla (celá) a rezervace je starší než den')+
   R('Připomínka faktury','hostovi den před splatností faktury, od 9:00','faktura ještě není zaplacená')+
   R('Rezervace propadla','hostovi, když systém zruší rezervaci bez zálohy','viz automatické úlohy')+
   R('Upozornění kempu','vám, když přijde rezervace z webu','adresa kempu se nastavuje v Nastavení → E-maily')+
  '</tbody></table></div>'+
  '<p>Potvrzení rezervace, výzva k záloze a poptávka přijata odchází <b>hned</b> po odeslání formuláře na webu. Kdyby se napoprvé nepovedly, úlohy je do 2 dnů samy doženou.</p>'+
  '<p class="mut">Zkušebním rezervacím se neposílá nikdy nic.</p>'+
  '<div class="np-go">'+jdi('rez_nastaveni','Nastavení e-mailů','mail')+'</div>'}],

 ['zaloha','Noční záloha databáze','Kam se data ukládají a jak je stáhnout',function(){return ''+
  '<p>Jednou denně, <b>po 2. hodině ráno</b>, uloží server zálohu <b>všech dat</b> – rezervací, ceníku, textů webu, uživatelů, plateb i docházky. Zálohy jsou ve složce <b>private/zalohy</b> na hostingu, <b>mimo web</b>, takže se k nim nikdo zvenku nedostane. Drží se <b>posledních 30</b> (tedy zhruba měsíc), starší se samy mažou.</p>'+
  '<p>V <b>Nastavení → Záloha a úlohy</b> (jen správce) vidíte seznam záloh a stav: zelené „v pořádku“, nebo červené upozornění, když je poslední záloha starší než den a půl. Tlačítkem <b>Zálohovat teď</b> uděláte zálohu hned – hodí se před velkou změnou, třeba úpravou ceníku. <b>Stáhnout</b> jde jen po zadání vašeho hesla, protože záloha obsahuje osobní údaje hostů.</p>'+
  '<p class="np-tip"><b>Obnova ze zálohy</b> se v administraci nedělá – soubor nahraje správce hostingu nebo vy v phpMyAdminu na WEDOSu (Import). Přepíše tím všechna současná data.</p>'+
  '<div class="np-go">'+(admin()?jdi('rez_nastaveni','Záloha a úlohy','zal'):'')+'</div>'}],

 ['dochazka','Docházka – co hlídá sama','Uzavření směn, zapomenutý odchod, oznámení změn',function(){return ''+
  '<p>Tyto kontroly proběhnou pokaždé, když někdo otevře docházku – píchačku na recepci, aplikaci obsluhy nebo Docházku v administraci (e-maily nejvýš jednou za 5 minut). Píchačka na recepci bývá otevřená pořád, takže běží prakticky nepřetržitě.</p>'+
  '<ul class="np-ul">'+
   '<li><b>Automatické uzavření směny.</b> Kdo je v práci i po nastaveném čase (výchozí 23:00), tomu se směna uzavře se stavem <b>Neukončeno – ke kontrole</b> a objeví se v <b>Ke schválení</b>. Odchod pak doplní člověk sám (píchačka nebo aplikace) nebo vy.</li>'+
   '<li><b>Zapomenutý odchod.</b> Když někdo nepíchne odchod ani 60 minut po konci směny z rozpisu (bez rozpisu po 12 hodinách), ukáže se v <b>Docházka → Dnes</b> pruh se zapomenutými odchody a navrženým časem podle rozpisu – doplníte ho jedním klikem. Správcům navíc přijde <b>jeden e-mail</b> se seznamem (každý člověk jen jednou).</li>'+
   '<li><b>Oznámení změn rozpisu.</b> Při volbě <b>Automaticky</b> se lidem samo pošle e-mailem, co se v jejich směnách změnilo – <b>30 minut po poslední úpravě</b> rozpisu (aby nechodil e-mail po každém kliknutí). Při volbě <b>Ručně</b> to pošlete tlačítkem ve Směnách (Sdílet a oznámit).</li>'+
   '<li><b>Nabídky výměn směn</b> se samy zruší, když směna mezitím začala, změnila se nebo zmizela z rozpisu.</li>'+
   '<li><b>Hlídání rozpisu.</b> Při plánování Směn se rovnou ukazují problémy: překrývající se směny, méně než 11 hodin odpočinku mezi směnami, překročený limit DPP (300 h za rok, varování od 270 h) a málo lidí v rušné dny. Nic se tím nezakáže, jen upozorní.</li>'+
   '<li><b>Uzávěrka měsíce.</b> Po uzavření měsíce ve Výkazech už docházku za ten měsíc nikdo nezmění. Opravit ji může jen správce a musí napsat důvod – uloží se do historie záznamu.</li>'+
  '</ul>'+
  '<p>Všechny časy a hodnoty (čas uzavření, minuty pro zapomenutý odchod, e-mail ano/ne, ručně/automaticky, limit DPP, odpočinek) změníte v <b>Nastavení → Docházka</b> (jen správce).</p>'+
  '<div class="np-go">'+jdi('dochazka','Docházka')+(admin()?jdi('rez_nastaveni','Nastavení → Docházka','doch'):'')+'</div>'}],

 ['sdileni','Odkazy na rozpis směn','Rozpis v telefonu bez přihlášení',function(){return ''+
  '<p>Ve <b>Směnách → Sdílet a oznámit</b> vytvoříte odkaz na rozpis, který jde otevřít v telefonu <b>bez přihlášení</b>:</p>'+
  '<ul class="np-ul"><li><b>Osobní odkaz</b> – jen směny jednoho člověka, včetně poznámek k jeho směnám.</li><li><b>Odkaz pro tým</b> – rozpis všech: jména, časy a profese. Bez poznámek, sazeb, výdělků a kontaktů.</li></ul>'+
  '<p>Odkaz ukazuje vždy <b>aktuální</b> rozpis, takže ho stačí poslat jednou. Platí, <b>dokud ho nezrušíte</b> – pak se na něm objeví „Odkaz už neplatí“. Zrušte ho, když někdo odejde nebo se odkaz dostane, kam nemá. Lidem ho můžete poslat přímo e-mailem; odeslání se zapíše do Záznamu akcí.</p>'+
  '<div class="np-go">'+jdi('dochazka','Docházka')+'</div>'}],

 ['bezpecnost','Přihlášení a bezpečnost','Odhlášení, dvoufázové ověření, PINy, píchačka',function(){return ''+
  '<ul class="np-ul">'+
   '<li><b>Odhlášení po 12 hodinách.</b> Přihlášení do administrace platí nejvýš 12 hodin, pak se musíte přihlásit znovu. Zavřením prohlížeče se odhlásíte také.</li>'+
   '<li><b>Změna hesla odhlásí ostatní zařízení.</b> Kdo si změní heslo (nebo mu ho změní správce), zůstane přihlášený jen tam, kde heslo měnil – všude jinde se odhlásí.</li>'+
   '<li><b>Ochrana proti hádání hesla.</b> Počítají se jen <b>špatné</b> pokusy: po 10 za 15 minut z jednoho připojení, nebo na jeden účet, se přihlašování na zbytek té čtvrthodiny zablokuje. Správná přihlášení se nepočítají, takže víc lidí na recepci se nezablokuje.</li>'+
   '<li><b>Dvoufázové ověření.</b> Pro <b>správce je zapnuté automaticky</b> (jde vypnout v Uživatelé → Upravit); ostatním ho správce může zapnout – viz kapitola Dvoufázové ověření.</li>'+
   '<li><b>Citlivé změny hlásí e-mail.</b> Číslo účtu pro zálohy a e-mail kempu smí měnit jen správce a každá změna přijde všem správcům e-mailem. Fakturu jde poslat jen na e-mail hosta; jinam ji pošle správce.</li>'+
   '<li><b>Vlastní docházka.</b> Vedoucí s právem Docházka si vlastní směny zapíše jen „ke schválení“ – schvaluje je správce.</li>'+
   '<li><b>Práva hlídá server.</b> Co kdo smí (sekce, souhrny, docházka), nastavíte v <b>Uživatelé</b>. Bez práva se člověk do sekce nedostane ani přímým odkazem.</li>'+
   '<li><b>Píchačka jen na povolených zařízeních.</b> Píchačku na recepci musí na daném tabletu či počítači jednou odemknout správce. Seznam povolených zařízení je v Nastavení → Docházka, kde je jde i zrušit.</li>'+
   '<li><b>PIN.</b> Pětkrát špatný PIN zablokuje zadávání pro toho člověka na 5 minut. Když se to stane <b>potřetí za den</b>, PIN se zamkne na 24 hodin a správcům přijde e-mail – odemknete ho nastavením nového PINu. PINy jsou v databázi zašifrované; správce je smí zobrazit, ale ze zálohy je nikdo nepřečte.</li>'+
   '<li><b>Texty webu.</b> V textech webu se uloží jen základní formátování (tučně, kurzíva, zalomení řádku). Kód, skripty ani odkazy do textu vložit nejde – server je při uložení vyřadí.</li>'+
  '</ul>'+
  '<div class="np-go">'+jdi('uzivatele','Uživatelé')+'</div>'}],

 ['dvoufazove','Dvoufázové ověření','Kód z telefonu navíc k heslu – zapíná správce',function(){return ''+
  '<p><b>Dvoufázové ověření</b> znamená, že se člověk při přihlášení kromě hesla prokáže i <b>6místným kódem z aplikace v telefonu</b>. Kdo zjistí heslo, bez telefonu se nepřihlásí. U účtů <b>správců je zapnuté automaticky</b>, ale správce ho může u kteréhokoli účtu (i svého) vypnout v <b>Uživatelé → Upravit</b>; o vypnutí přijde všem správcům e-mail. Ostatním ho <b>zapíná jen správce</b> – u každého uživatele zvlášť. Pokud má účet vyplněný e-mail, musí se při prvním nastavení telefonu opsat i kód z e-mailu; účet bez e-mailu opisuje jen kód z aplikace. Správce musí mít e-mail vyplněný vždy. Kdo ho zapnuté nemá, přihlašuje se jen heslem.</p>'+
  '<h3>Zapnutí a vypnutí (správce)</h3>'+
  '<ol class="np-ol">'+
   '<li>V <b>Uživatelé</b> klikněte u člověka na <b>Upravit</b>.</li>'+
   '<li>V části <b>Dvoufázové ověření</b> zapněte <b>Vyžadovat kód z telefonu</b> a uložte.</li>'+
   '<li>Při <b>příštím přihlášení</b> si ho uživatel sám nastaví: po hesle mu přijde <b>kód na e-mail</b> jeho účtu (tím se ověří, že telefon páruje opravdu on), naskenuje QR kód do aplikace <b>Google Authenticator</b> nebo <b>Microsoft Authenticator</b>, opíše oba kódy a dostane <b>10 záložních kódů</b>. Bez nastavení se dovnitř nedostane. Účet bez e-mailu kód z e-mailu nedostává – doplňte lidem e-mail v Uživatelé.</li>'+
  '</ol>'+
  '<p>Vypnutí: stejné místo, přepínač vypněte. Tím se smaže i spárovaný telefon a záložní kódy. Uživatel sám ověření vypnout nemůže.</p>'+
  '<p>V seznamu <b>Uživatelé</b> je u jména štítek <b>2FA</b> (nastaveno) nebo <b>2FA čeká</b> (zapnuto, ale ještě se nepřihlásil a nenastavil si ho).</p>'+
  '<h3>Přihlášení</h3>'+
  '<p>Po zadání jména a hesla se objeví okénko <b>Ověřovací kód</b>. Otevřete aplikaci v telefonu a opište aktuální kód u Kemp Krumlov – mění se každých 30 sekund. Na zadání kódu je 5 minut, pak je potřeba znovu jméno a heslo. Stejně to funguje i při povolování píchačky na novém zařízení.</p>'+
  '<h3>Ztracený nebo nový telefon</h3>'+
  '<ul class="np-ul">'+
   '<li>Při přihlášení klikněte na <b>Nemám telefon – použít záložní kód</b> a zadejte jeden ze záložních kódů. Každý jde použít <b>jen jednou</b>; po přihlášení uvidíte, kolik jich zbývá.</li>'+
   '<li>Když kódy dochází, vytvoří si uživatel v <b>Můj účet</b> nové (<b>Nové záložní kódy</b>) – staré tím přestanou platit.</li>'+
   '<li>Nový nebo ztracený telefon: správce v <b>Uživatelé → Upravit</b> klikne na <b>Nový telefon – nastavit znovu</b>. Starý telefon i záložní kódy přestanou platit a uživatel si při příštím přihlášení nastaví nový.</li>'+
  '</ul>'+
  '<p class="np-tip"><b>Záznam akcí:</b> zapnutí, vypnutí, nastavení telefonu, nové záložní kódy i přihlášení záložním kódem se zapisují do Záznamu akcí.</p>'+
  '<p class="mut">PIN na píchačce a v docházce se dvoufázového ověření netýká – zůstává stejný.</p>'+
  '<div class="np-go">'+jdi('uzivatele','Uživatelé')+jdi('ucet','Můj účet')+'</div>'}],

 ['historie','Historie změn a vrácení zpět','Kdo, kdy a co změnil',function(){return ''+
  '<ul class="np-ul">'+
   '<li><b>Záznam akcí</b> (Systém → Záznam akcí) – každá změna v administraci: kdo, kdy a co. Ukazuje posledních 2000 záznamů. Co udělal server sám, je podepsané „Systém“ nebo „Automaticky“.</li>'+
   '<li><b>Historie rezervace</b> – v detailu rezervace dole: změny stavu, plateb, odeslané e-maily i chyby odeslání (posledních 200 zápisů).</li>'+
   '<li><b>Historie záznamu docházky</b> – každá úprava příchodu či odchodu s původním a novým časem, schválení a opravy po uzávěrce s důvodem.</li>'+
   '<li><b>Vrátit zpět</b> – po změně rezervace (stav, platba, vydání či vrácení lodí) se dole na chvíli ukáže lišta s tlačítkem <b>Vrátit zpět</b>.</li>'+
  '</ul>'+
  '<div class="np-go">'+jdi('zaznam','Záznam akcí')+'</div>'}],

 ['platby-zruseni','Zrušení platby','Platby se nemažou, jen ruší a obnovují – kdo to smí',function(){return ''+
  '<p>Platbu (pohyb na účtě i ručně zadanou platbu hotově) <b>nejde smazat</b>. Když je platba špatně – zadaná omylem, dvakrát, nebo peníze odešly hostovi zpět – otevřete ji v <b>Platby → Pohyby na účtu</b> a klikněte na <b>Zrušit platbu</b>.</p>'+
  '<ul class="np-ul">'+
   '<li>Je potřeba napsat <b>důvod</b>. Kdo, kdy a proč platbu zrušil, se zapíše do historie platby, do historie rezervace a do Záznamu akcí.</li>'+
   '<li>Zrušená platba zůstane v seznamu s červeným štítkem <b>✕ Zrušena</b> a přeškrtnutou částkou (filtr <b>Zrušené</b>), v detailu rezervace taky.</li>'+
   '<li>Do zaplaceného se <b>nepočítá</b> – stav platby rezervace (záloha zaplacena / zaplaceno celé) se hned přepočítá.</li>'+
   '<li>Omylem zrušenou platbu vrátíte tlačítkem <b>Obnovit platbu</b> v jejím detailu: znovu se spáruje s rezervací jako předtím a stav platby se přepočítá. Obnovení se taky zapíše do historie.</li>'+
   '<li>Zrušit i obnovit platbu smí <b>správce</b> a ten, komu správce zapne v <b>Uživatelé → Upravit → Platby</b> přepínač <b>Smí zrušit platbu (pohyb na účtě)</b>. Ostatní platbu jen spárují, odpárují nebo označí, že k rezervaci nepatří.</li>'+
  '</ul>'+
  '<div class="np-go">'+jdi('platby','Platby')+'</div>'}],

 ['zkusebni','Zkušební data','Na čem si vše vyzkoušet nebo zaškolit obsluhu',function(){return ''+
  '<p>V <b>Nastavení → Zkušební data</b> (jen správce) nahrajete jedním tlačítkem ukázkový provoz: rezervace ubytování, lodí a dopravy kolem dnešního dne, platby a faktury a docházku pro 24 vymyšlených lidí se směnami, žádostmi, volnem a výměnami.</p>'+
  '<ul class="np-ul">'+
   '<li>Všichni zkušební lidé mají na píchačce <b>PIN 1111</b>.</li>'+
   '<li>Hosté na webu zkušební rezervace <b>nevidí</b> a neblokují jim místa.</li>'+
   '<li>Zkušebním hostům ani lidem <b>nechodí žádné e-maily</b>, automatické úlohy je <b>neruší</b> jako propadlé a nehlásí za ně zapomenuté odchody.</li>'+
   '<li>Tlačítkem <b>Smazat zkušební data</b> je zase odstraníte – skutečných dat se to nedotkne.</li>'+
  '</ul>'+
  '<div class="np-go">'+(admin()?jdi('rez_nastaveni','Zkušební data','data'):'')+'</div>'}],

 ['aplikace','Aplikace na plochu','Dvě aplikace: Kemp Krumlov (celý systém) a Docházka',function(){return ''+
  '<p>Systém si můžete <b>nainstalovat jako aplikaci</b> – na plochu počítače (Windows, Mac), telefonu nebo tabletu (Android, iPhone, iPad). Aplikace se pak otevírá z vlastní ikony v samostatném okně, bez adresního řádku a záložek prohlížeče. Uvnitř je to pořád stejný systém: stejné přihlášení, stejná data, stejná práva.</p>'+
  '<p>V <b>Nastavení → Aplikace</b> jsou dvě instalace. Na jednom zařízení můžete mít obě vedle sebe – každá má svou ikonu a název a navzájem se nepřepisují.</p>'+
  '<ul class="np-ul">'+
   '<li><b>Kemp Krumlov – celý systém</b> (ikona <b>Kemp Krumlov</b>): jedna aplikace pro všechny, kdo se přihlašují jménem a heslem. Po přihlášení se sama rozhodne, co ukáže: správci a obsluze s plnou administrací <b>administraci</b>, obsluze se vzhledem <b>Aplikace pro obsluhu</b> jednoduchou <b>aplikaci pro obsluhu</b> (Ubytování, Lodě, Doprava). Řídí se to nastavením v <b>Uživatelé → Upravit</b>. Instaluje se tlačítkem <b>Nainstalovat celý systém</b>; obsluha najde stejnou instalaci i v menu účtu (ťuknutí na své jméno) pod <b>Aplikace do telefonu</b>.</li>'+
   '<li><b>Docházka</b> (ikona <b>Docházka</b>): samostatná píchačka na tablet nebo počítač na recepci – ťuknout na jméno, zadat PIN. Nikdo se do ní nepřihlašuje, zařízení jednou povolí správce. Tlačítko <b>Nainstalovat Docházku</b> otevře píchačku v nové záložce a ta hned nabídne instalaci. Nejlépe to udělejte přímo na tabletu na recepci. Tlačítko instalace je i na obrazovce povolení zařízení.</li>'+
  '</ul>'+
  '<p><b>Jak instalace probíhá</b> (platí pro obě aplikace stejně):</p>'+
  '<ul class="np-ul">'+
   '<li><b>Chrome, Edge a Android</b>: po kliknutí na tlačítko většinou hned vyskočí okno prohlížeče <b>Instalovat</b> – stačí potvrdit. Když ho prohlížeč zrovna nenabídne (třeba po dřívějším Zrušit), ukáže se postup pro ruční instalaci:'+
     '<ul class="np-ul"><li><b>Chrome na počítači:</b> <b>⋮</b> vpravo nahoře → <b>Odeslat, uložit a sdílet</b> → <b>Nainstalovat stránku jako aplikaci…</b> → <b>Nainstalovat</b>.</li>'+
     '<li><b>Edge:</b> <b>⋯</b> vpravo nahoře → <b>Aplikace</b> → <b>Nainstalovat tento web jako aplikaci</b>.</li>'+
     '<li><b>Android (Chrome):</b> <b>⋮</b> → <b>Přidat na plochu</b> → <b>Nainstalovat</b>.</li>'+
     '<li>Když v nabídce místo instalace vidíte <b>Otevřít v aplikaci Kemp Krumlov</b> (nebo <b>Docházka</b>), aplikace už nainstalovaná je – stačí na to kliknout.</li></ul></li>'+
   '<li><b>iPhone a iPad</b> instalační okno nemají. Po kliknutí hned vyskočí krátký postup a <b>šipka ukáže na tlačítko Sdílet</b> (na iPhonu dole, na iPadu nahoře vpravo). Pak <b>Přidat na plochu</b> → <b>Přidat</b>. Nejlépe v Safari. Když v liště Sdílet není, je schované pod <b>•••</b>.</li>'+
   '<li><b>Mac v Safari</b>: <b>Soubor → Přidat do Docku</b> – postup se také ukáže po kliknutí.</li>'+
   '<li>Firefox na počítači instalaci aplikací neumí – použijte Chrome nebo Edge.</li>'+
  '</ul>'+
  '<p><b>Bez internetu aplikace nefungují.</b> Data se v zařízení neukládají, vše jde vždy přímo na server. Když vypadne připojení, ukáže se místo chyby prohlížeče hláška <b>Nejste připojeni k internetu</b> s tlačítkem <b>Zkusit znovu</b>; po návratu internetu se stránka načte sama.</p>'+
  '<p>Na iPhonu a iPadu může aplikace z plochy začít s „čistým“ prohlížečem – pak se v ní jednou přihlaste znovu (u Docházky ji správce jednou znovu povolí). Instalace se zapíše do <b>Záznamu akcí</b>. Aplikaci odinstalujete jako každou jinou (podržet ikonu → Odstranit, na počítači v okně aplikace nabídka <b>⋮ → Odinstalovat</b>).</p>'+
  '<div class="np-go">'+jdi('rez_nastaveni','Nastavení → Aplikace','app')+'</div>'}],

 ['prohlizec','Co si pamatuje váš prohlížeč','Volby zobrazení, které zůstanou',function(){return ''+
  '<p>Některé volby zobrazení se neukládají na server, ale jen <b>do prohlížeče na daném zařízení</b>. Na jiném počítači nebo telefonu tak uvidíte výchozí podobu – to není chyba.</p>'+
  '<ul class="np-ul">'+
   '<li>Docházka → Dnes: řazení karet <b>podle profese / podle stavu</b> a jestli je pruh zapomenutých odchodů rozbalený.</li>'+
   '<li>Docházka → Výkazy: zobrazení <b>hodiny / plán vs. skutečnost</b>.</li>'+
   '<li>Docházka → Směny: řádky <b>podle lidí / podle dní</b> a řazení (profese, jméno, čas).</li>'+
   '<li>Aplikace obsluhy: které části přehledu máte rozbalené.</li>'+
   '<li>Píchačka: tmavý režim.</li>'+
   '<li>Přepínač webu <b>Kemp Krumlov / PE-LA</b> v menu.</li>'+
  '</ul>'}],

 ['tisk','Tisk a export','Všechno pod jedním tlačítkem',function(){return ''+
  '<p>Všechny tisky a exporty jsou v každé sekci pod tlačítkem <b>Tisk ▾</b> vpravo nahoře (rezervace, příjezdy, lodě, doprava, platby, výkazy a rozpis docházky, výplatní podklady…). Po kliknutí se ukáže nabídka, co jde vytisknout nebo uložit jako PDF, Excel či CSV.</p>'}],

 ['kontrola','Kontrola systému','Jedním tlačítkem ověří, že vše funguje',function(){return ''+
  '<p>V <b>Nastavení → Kontrola systému</b> spustíte tlačítkem <b>Spustit kontrolu</b> prohlídku celého systému. Za pár vteřin uvidíte u každé věci <b style="color:var(--ok)">zelenou</b> (v pořádku), <b style="color:var(--warn)">oranžovou</b> (funguje, ale něco doporučujeme upravit) nebo <b style="color:var(--err)">červenou</b> (nefunguje, nebo hrozí problém). U oranžové a červené je vždy rada <b>Co s tím</b> a tlačítko <b>Otevřít →</b>, které vás pošle přímo na místo, kde se to opraví.</p>'+
  '<h3>Co se kontroluje</h3>'+
  '<ul class="np-ul">'+
   '<li><b>Server a hosting</b> – verze PHP a potřebná rozšíření, zabezpečené spojení (HTTPS), čas serveru, volné místo na disku.</li>'+
   '<li><b>Nastavení serveru (.env)</b> – jestli jsou vyplněné údaje k databázi, e-mailu, klíč aplikace, klíč pro cron a údaje banky. Hodnoty (hesla) se nikde neukazují, jen jestli jsou vyplněné.</li>'+
   '<li><b>Databáze</b> – připojení, všechny tabulky rezervací, plateb a docházky a jejich verze.</li>'+
   '<li><b>Složky a soubory</b> – jestli jde zapisovat do složky s fotkami a zálohami, jestli nějaká nahraná fotka nechybí, jestli je čerstvá rychlá kopie dat pro web.</li>'+
   '<li><b>Automatické úlohy a zálohy</b> – kdy naposledy běžel cron a jestli bez chyb, kdy proběhla noční záloha, jestli nečeká rezervace na zrušení.</li>'+
   '<li><b>E-maily</b> – nastavení odesílání a <b>ověření spojení s poštovním serverem</b> (systém se přihlásí a hned odpojí, nic neodešle), e-mail kempu, chyby automatických e-mailů.</li>'+
   '<li><b>Platby</b> – ruční zadávání nebo banka, nespárované platby starší než týden, údaje na fakturách.</li>'+
   '<li><b>Stav řeky</b> – jak stará jsou data na webu a jestli odpovídá server ČHMÚ.</li>'+
   '<li><b>Nastavení rezervací a e-mailů</b> – zálohy, číslo účtu a <b>zkušební QR platba</b> (vytvoří se jen v paměti), storno hostem, odkaz na recenze, všechny šablony e-mailů ve všech jazycích, kontakt na správce, sklad půjčovny.</li>'+
   '<li><b>Rezervace a ceník</b> – sezóna, ceny a kapacity, dvojí obsazení stejného místa, zkušební data.</li>'+
   '<li><b>Docházka</b> – profese, šablony, nastavení, limit DPP, lidé bez PINu, píchačka, zapomenuté odchody.</li>'+
   '<li><b>Uživatelé a zabezpečení</b> – aspoň jeden správce, účty s výchozím heslem, správci bez dvoufázového ověření, zablokovaná přihlášení.</li>'+
   '<li><b>API a stránky webu</b> – server se zeptá sám sebe přes internet jako běžný návštěvník: jestli odpovídá API webu, PE-LA a galerie ve správném tvaru, jestli neprozradí nic neveřejného a jestli <b>bez přihlášení odmítne</b> administraci, platby, zálohy, cron se špatným klíčem a zápis z cizí stránky. Ověří i, že se otevřou všechny stránky (úvod, rezervace, EN, DE, administrace, píchačka, rozpis).</li>'+
   '<li><b>Web PE-LA</b> – server kempu se přes internet podívá na web PE-LA (jiný hosting) jako běžný návštěvník: jestli se otevřou všechny stránky (CZ, EN, DE), jestli platí certifikát HTTPS, jestli si web PE-LA <b>právě stáhl texty, ceník a fotky z administrace</b>, jestli je na něm rezervační formulář a <b>rezervace z něj dojdou na server kempu</b>, jestli přes něj nejde otevřít nic neveřejného (administrace, heslo ke schránce) a jestli je nahraný kontaktní formulář. Ukáže i počet a poslední rezervaci z PE-LA, kam chodí e-maily PE-LA a jestli nejsou rezervace přes PE-LA zablokované kvůli přetížení.</li>'+
   '<li><b>Aplikace a prohlížeč</b> – soubory pro instalaci jako aplikace a jestli se ve vašem prohlížeči načetly všechny části administrace.</li>'+
  '</ul>'+
  '<h3>Je to bezpečné?</h3>'+
  '<p>Ano. Kontrola <b>jen čte</b> – nemění ani nemaže rezervace, platby, docházku ani nastavení, neposílá e-maily a nic neplatí. Můžete ji pouštět kdykoli i v plném provozu. Jediné, co uloží, je samotný výsledek kontroly.</p>'+
  '<p>Web PE-LA kontrola jen prohlíží jako návštěvník: rezervaci nevytvoří a kontaktní formulář neodešle (jen ověří, že je nahraný i s nastavením schránky). Jediné, co se na webu PE-LA stane, je obnovení jeho kopie dat z administrace – to samé, co se děje po každém uložení textu nebo ceníku.</p>'+
  '<p>Tlačítko <b>Poslat zkušební e-mail</b> (u spojení s poštovním serverem) pošle jeden krátký e-mail na vaši adresu z Můj účet, jinak na e-mail kempu – ale jen když na něj sami kliknete.</p>'+
  '<h3>Výsledek</h3>'+
  '<p>Poslední výsledek zůstane uložený i s datem a jménem, kdo kontrolu spustil, a zapíše se do <b>Záznamu akcí</b>. Přepínač <b>Jen problémy</b> schová vše zelené. Tlačítkem <b>Vytisknout</b> si výsledek vytisknete nebo uložíte jako PDF, <b>Kopírovat výsledek</b> ho zkopíruje jako text – hodí se ho vložit do e-mailu správci webu.</p>'+
  '<p class="np-tip"><b>Kdy ji pustit:</b> na začátku sezóny, po změně hostingu nebo nastavení serveru, po nahrání nové verze webu a vždy, když se vám něco nezdá (nechodí e-maily, nesedí stav řeky). Kontrola je jen pro správce.</p>'+
  '<div class="np-go">'+jdi('rez_nastaveni','Kontrola systému','kont')+'</div>'}],

 ['hosting','Pro správce hostingu','Technické nastavení na WEDOSu',function(){return ''+
  '<p>Tato část je jen pro toho, kdo spravuje hosting. Běžně ji nepotřebujete.</p>'+
  '<ul class="np-ul">'+
   '<li><b>Adresa webu PE-LA pro kontrolu</b>: výchozí je <code>https://www.pe-la.cz/</code>. Jinou (např. dočasnou adresu hostingu) nastavíte v <code>.env</code> jako <code>PELA_URL=…</code>. Web PE-LA bere data z adresy v secretu <code>KEMP_URL</code> svého repozitáře – když kontrola hlásí, že si data nestáhl, je chyba většinou tam.</li>'+
   '<li><b>Cron na WEDOSu</b> (Webhosting → Cron úlohy): spouštět <b>každou hodinu</b> adresu<br><code>'+esc(api())+'?a=cron&amp;klic=…&amp;hned=1</code><br>Místo tří teček patří hodnota <code>CRON_KEY</code> ze souboru <code>.env</code> na hostingu (ve složce private). Bez správného klíče server odpoví „Špatný klíč“. Když je <code>CRON_KEY</code> vyplněný, úlohy bez klíče spustí jen přihlášená administrace – cron na WEDOSu proto opravdu nastavte.</li>'+
   '<li><b>Web PE-LA</b> posílá rezervace přes svůj průchod <code>/rez/</code>. Kemp mu věří adresu hosta (kvůli limitům) jen se sdíleným klíčem: <code>PELA_PROXY_KEY</code> v <code>.env</code> kempu a stejná hodnota v secretu <code>PELA_PROXY_KEY</code> repozitáře pela. Secret <code>KEMP_URL</code> v pela má začínat <code>https://</code>.</li>'+
   '<li><b>Šifrování záloh</b>: na svém počítači spusťte <code>bash nastroje/zaloha-klic.sh</code>, vypsaný řádek <code>ZALOHA_VEREJNY_KLIC=…</code> dejte do <code>.env</code> a soubor <code>zaloha-soukromy.pem</code> si bezpečně uložte mimo server. Zálohy pak mají příponu <code>.enc</code>; otevřete je příkazem <code>php nastroje/zaloha-rozsifruj.php soubor.enc zaloha-soukromy.pem</code>. Aspoň jednou týdně si zálohu stáhněte mimo hosting.</li>'+
   '<li><b>Bezpečnostní hlavičky</b> (CSP a další) jsou v <code>.htaccess</code>. Otisky vložených skriptů do něj při každém nasazení zapíše <code>nastroje/csp.js</code> – ručně ho neupravujte.</li>'+
   '<li><b>Zálohy</b> se ukládají do <code>private/zalohy</code> vedle složky www. Složka musí být zapisovatelná; když není, ukáže se chyba v Nastavení → Záloha a úlohy.</li>'+
   '<li><b>Dvoufázové ověření</b> – klíče z autentikačních aplikací jsou v databázi zašifrované klíčem odvozeným z <code>APP_KEY</code>, <code>DB_PASSWORD</code> a <code>DB_DATABASE</code> v <code>.env</code>. Když se některá z těchto hodnot změní, kódy z aplikací přestanou sedět (záložní kódy fungují dál) a správce musí lidem v Uživatelé → Upravit dát „Nový telefon – nastavit znovu“. Kdyby se jediný správce zamkl bez telefonu i záložních kódů: v phpMyAdminu v tabulce <code>kk_users</code> u jeho řádku smažte ze sloupce <code>data</code> části <code>"mfa":{…}</code> a <code>"mfaPovinne":true</code>.</li>'+
   '<li><b>E-maily</b> odcházejí přes poštovní účet nastavený v <code>.env</code>. Adresa kempu pro upozornění je v Nastavení → E-maily.</li>'+
  '</ul>'}]
];

function view(m){
  var vid=K.filter(function(k){return (k[0]!=='hosting'&&k[0]!=='kontrola')||admin()});
  m.innerHTML='<div class="ph"><div><h1>Nápověda</h1><p>Jak fungují věci, které se dějí samy na pozadí nebo nejsou na první pohled vidět.</p></div></div>'+
   '<nav class="card np-obs" aria-label="Obsah nápovědy"><h2>Obsah</h2><ol>'+vid.map(function(k){return '<li><button type="button" data-np="'+k[0]+'"><b>'+esc(k[1])+'</b><small>'+esc(k[2])+'</small></button></li>'}).join('')+'</ol></nav>'+
   vid.map(function(k){return '<section class="card np-k" id="np-'+k[0]+'" aria-labelledby="np-h-'+k[0]+'"><h2 id="np-h-'+k[0]+'">'+esc(k[1])+'</h2>'+k[3]()+'</section>'}).join('');
  m.addEventListener('click',function(e){
    var b=e.target.closest('[data-np]');
    if(b){var s=document.getElementById('np-'+b.dataset.np);if(s){s.scrollIntoView({behavior:'smooth',block:'start'});var h=s.querySelector('h2');if(h){h.tabIndex=-1;h.focus({preventScroll:true})}}return}
    var g=e.target.closest('[data-jdi]');
    if(g){if(g.dataset.nt)try{KK.LS.set('rez.nt',g.dataset.nt)}catch(_){}location.hash=g.dataset.jdi}
  });
}
window.KKN={view:view};
})();

/* Kemp Krumlov – service worker pro nainstalovanou aplikaci (administrace a píchačka).
   Nic neukládá a data nepoužívá offline: všechno jde vždy na server.
   Jen když není internet a otevírá se stránka, ukáže místo chyby prohlížeče
   srozumitelnou hlášku s tlačítkem Zkusit znovu. Viz js/aplikace.js. */
'use strict';
self.addEventListener('install',function(){self.skipWaiting()});
self.addEventListener('activate',function(e){e.waitUntil(self.clients.claim())});
var OFFLINE='<!DOCTYPE html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="theme-color" content="#0f2219"><title>Bez připojení · Kemp Krumlov</title>'+
 '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0f2219;color:#fff;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;padding:24px;box-sizing:border-box;text-align:center}'+
 'h1{font-size:24px;margin:18px 0 8px}p{margin:0 auto 22px;max-width:380px;line-height:1.5;color:#cfe0d6}'+
 'button{min-height:48px;padding:10px 26px;border:0;border-radius:14px;background:#f4a64a;color:#0f2219;font:inherit;font-weight:700;font-size:16px;cursor:pointer}'+
 'i{display:inline-grid;place-items:center;width:64px;height:64px;border-radius:18px;background:#f4a64a;color:#0f2219;font-style:normal;font-size:30px;font-weight:800}</style></head>'+
 '<body><main><i aria-hidden="true">!</i><h1>Nejste připojeni k internetu</h1><p>Aplikace potřebuje internet. Zkontrolujte Wi-Fi nebo mobilní data a zkuste to znovu.</p>'+
 '<button type="button" onclick="location.reload()">Zkusit znovu</button></main>'+
 '<script>addEventListener("online",function(){location.reload()})</script></body></html>';
self.addEventListener('fetch',function(e){
  if(e.request.mode!=='navigate')return;
  e.respondWith(fetch(e.request).catch(function(){return new Response(OFFLINE,{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})}));
});

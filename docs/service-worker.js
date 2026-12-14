const CACHE='gofree-control-static-7';
const STATIC=['./','./index.html','./style.css','./center.css','./app.js?v=phone-invite-1','./control.js','./control-sync.js','./center.js?v=7','./center-lang.js','./gofree-logo.png','./manifest.webmanifest'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(STATIC)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('gofree-control-static-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||!u.pathname.startsWith(new URL('./',location.href).pathname)||u.searchParams.has('setup')||u.searchParams.has('register'))return;
 if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>caches.match('./index.html')));return;}
 if(STATIC.some(p=>new URL(p,location.href).href===u.href))e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));});

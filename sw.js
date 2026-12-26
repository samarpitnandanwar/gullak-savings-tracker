const CACHE="gullak-v2";
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll([".","index.html","manifest.json","icon.svg"])).then(()=>self.skipWaiting()));});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener("fetch",e=>{
  const url=new URL(e.request.url);
  if(url.pathname.startsWith("/api/")) return; // never cache account data
  e.respondWith(fetch(e.request).then(r=>{const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));return r;}).catch(()=>caches.match(e.request)));
});
self.addEventListener("push",e=>{
  let data={title:"Gullak reminder 🐷",body:"Aaj ka deposit save karna hai!",url:"/#tracker"};
  try{ data={...data,...e.data.json()}; }catch(err){}
  e.waitUntil(self.registration.showNotification(data.title,{
    body:data.body, icon:"icon.svg", badge:"icon.svg", data:{url:data.url||"/#tracker"},
    vibrate:[120,60,120]
  }));
});
self.addEventListener("notificationclick",e=>{
  e.notification.close();
  e.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(list=>{
    for(const c of list){ if("focus" in c){ c.navigate(e.notification.data.url); return c.focus(); } }
    return clients.openWindow(e.notification.data.url);
  }));
});

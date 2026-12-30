// The interactive directory always comes from the network. Only fixed public
// documents go in this cache, never a visitor's requests or search terms.
const prefix='ca-laws-to-know-recovery-';
const version=prefix+'/*REVISION*/';
const documents=/*FILES*/;

self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(version);
 await cache.addAll(documents.map(path=>new Request(path,{cache:'reload'})));
 await self.skipWaiting();
})()));

self.addEventListener('activate',event=>event.waitUntil((async()=>{
 const old=(await caches.keys()).filter(name=>name.startsWith(prefix)&&name!==version);
 await Promise.all(old.map(name=>caches.delete(name)));
 await self.clients.claim();
})()));

async function navigate(request,path){
 let response;
 try{response=await fetch(request)}catch{/* No connection. */}
 // Preserve real 404s and redirects, including Vercel's custom 404.
 if(response&&response.status<500)return response;
 try{
  const cache=await caches.open(version);
  if(documents.includes(path)){
   const copy=await cache.match(path);
   if(copy)return copy;
  }
  const fallback=response?'/'+response.status+'.html':'/offline.html';
  const page=await cache.match(fallback)||await cache.match('/503.html');
  if(page)return new Response(page.body,{
   status:response?.status||503,
   headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer'}
  });
 }catch{/* Storage can be cleared or disabled at any time. */}
 return response||Response.error();
}

self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.mode!=='navigate'||request.method!=='GET')return;
 const url=new URL(request.url);
 if(url.origin===self.location.origin)event.respondWith(navigate(request,url.pathname));
});

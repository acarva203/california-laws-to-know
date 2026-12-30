// Independent of the directory scripts so even a failed startup has a way out.
(()=>{
 const panel=document.getElementById('startupFallback');
 const onlinePage=location.protocol==='https:'||location.protocol==='http:';
 const source=location.href.split('#')[0];
 panel.remove();
 if(onlinePage)panel.querySelector('a').href='/laws.html';
 let failed=false;
 function recover(){
  if(failed)return;
  failed=true;
  document.body.replaceChildren(panel);
  panel.querySelector('h1').focus();
  if(onlinePage&&navigator.onLine)location.replace('/500.html');
 }
 // Ignore missing images, browser extensions and errors from external scripts.
 window.addEventListener('error',e=>{
  if(e.filename&&e.filename.split('#')[0]===source)recover();
 });
 window.addEventListener('unhandledrejection',e=>{
  if(e.reason?.stack?.includes(source+':'))recover();
 });
 window.addEventListener('DOMContentLoaded',()=>{
  if(!document.documentElement.hasAttribute('data-ready'))recover();
  if(!failed&&onlinePage&&'serviceWorker' in navigator){
   // Private browsing or storage limits must never block ordinary search.
   try{navigator.serviceWorker.register('/recovery-worker.js').catch(()=>{})}catch{}
  }
 },{once:true});
})();

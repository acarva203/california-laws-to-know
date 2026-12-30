const {chromium}=require("playwright"), fs=require('fs'),http=require('http');
const srv=http.createServer((req,res)=>{res.setHeader('content-type','text/html');res.end('<!DOCTYPE html><title>Directory WebGPU test</title><script>'+fs.readFileSync('src/gemma.js','utf8')+'</script>')});
srv.listen(0,'127.0.0.1',async ()=>{
 let browser;
 try {
 browser=await chromium.launch({channel:"chrome",headless:true,args:['--enable-gpu','--disk-cache-size=1048576','--no-first-run']});
 const tab=await browser.newPage();
 tab.on('console',m=>{if(!['debug','warning'].includes(m.type())||/error|fail/i.test(m.text()))console.log(m.text().slice(0,350))});
 tab.on('requestfailed',r=>console.log(r.url().split('?')[0].slice(0,160),r.failure()));
 await tab.goto('http://127.0.0.1:'+srv.address().port);
 await tab.evaluate(async (size)=>{
  const adapter=await navigator.gpu?.requestAdapter();
  if(!adapter)throw Error('WebGPU unavailable');
  console.log('GPU',adapter.info.vendor,adapter.info.architecture,'FP16',adapter.features.has('shader-f16'));
  if(adapter.info.isFallbackAdapter||adapter.info.architecture==='swiftshader')throw Error('Software adapter');
  const control=new AbortController();let prev=-1;
  let start=performance.now();
  const engine=await gemmaLoad(size,control.signal,p=>{if(p>prev&&p%10==0){prev=p;console.log('load',p)}});
  console.log("loaded (s)",(performance.now()-start)/1000);
  const pairs=[['Do I need a booster for my eight year old?',1],['Can my HOA prevent me from putting in an AC unit?',2],['What are my rights in a Texas DUI?',-1],['What will the state hourly pay floor be?',0]];
  const docs=[{title:"State minimum wage",summary:"California’s general hourly minimum rises to $17.40 on January 1."},{title:"Car seats and seat belts",summary:"Children ages 8 to 15 must pass a five-step belt fit test to ride without a suitable child restraint."},{title:"Air conditioning at home",summary:"Limits how homeowners associations can restrict cooling equipment."}];
  for(const [q,i] of pairs){
   start=performance.now();
   const prediction=await chooseLaw(engine,q,docs,control.signal);
   if(prediction!==i) process.exitCode=1;
   console.log(q,'expected',i,'predicted',prediction,'ms',Math.round(performance.now()-start))
  }
  await engine.close();
 },process.argv[2]||'E2B');
 }catch(e){console.error(String(e));process.exitCode=1}finally{await browser?.close();srv.close()}
});

// Offline editorial pass. Run with a local Gemma 4 E2B LiteRT-LM GPU file.
// Usage: node summaries/generate.cjs prompts.json model.litertlm drafts.jsonl
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright');
const [input,weights,destination]=process.argv.slice(2);
if(!destination)throw Error('Supply prompts, weights and an output path');
const {records,rules}=JSON.parse(fs.readFileSync(input,'utf8'));
const source=fs.readFileSync(path.join(__dirname,'../src/gemma.js'),'utf8');
const finished=new Map();
if(fs.existsSync(destination)){
 for(const line of fs.readFileSync(destination,'utf8').trim().split('\n').filter(Boolean)){
  const r=JSON.parse(line);
  if(finished.has(r.id))throw Error('Duplicate draft '+r.id);
  finished.set(r.id,r.promptHash);
 }
}
const inputRows=records.filter(r=>{
 if(!finished.has(r.id))return true;
 if(finished.get(r.id)!==r.promptHash)throw Error('Changed prompt '+r.id);
 return false;
});
const srv=http.createServer((req,res)=>{
 res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});
 res.end('<!doctype html><title>California Laws to Know</title><input type="file"><script>'+source+'</script>');
});
async function run(){
 if(!inputRows.length)return;
 await new Promise(resolve=>srv.listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--disk-cache-size=1048576','--no-first-run','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
 try{
  const page=await browser.newPage();
  page.on('pageerror',e=>console.error('Runtime error',e.message.slice(0,240)));
  page.on('console',m=>{if(['error','warning'].includes(m.type())&&/error|fail/i.test(m.text()))console.error(m.text().slice(0,180))});
  await page.goto('http://127.0.0.1:'+srv.address().port+'/');
  await page.locator('input').setInputFiles(path.resolve(weights));
  const t0=Date.now();
  const device=await page.evaluate(async system=>{
   const gpu=await navigator.gpu?.requestAdapter();
   if(!gpu||gpu.info.isFallbackAdapter||gpu.info.architecture==='swiftshader')throw Error('A hardware WebGPU device is required');
   const file=document.querySelector('input').files[0];
   if(file.size!==GEMMA.E2B.bytes)throw Error('Unexpected model size');
   window.engine=await gemmaLoad('E2B',new AbortController().signal,()=>{},file);
   window.draft=async prompt=>{
    const conversation=await engine.createConversation({systemMessage:system,thinkingConfig:{enableThinking:false},sessionConfig:{maxOutputTokens:105,samplerParams:{type:3}}});
    try{
      const reply=await conversation.sendMessage(prompt);
      return (typeof reply.content==='string'?reply.content:(reply.content||[]).map(x=>x.type==='text'?x.text:'').join('')).trim();
    }finally{await conversation.close()}
   };
   return {backend:'WebGPU',adapter:gpu.info.vendor+' '+gpu.info.architecture,model:'Gemma 4 E2B IT',revision:GEMMA.E2B.rev};
  },rules);
  console.log('Ready',JSON.stringify(device),'load',Date.now()-t0,'ms');
  const start=Date.now();
  for(const [i,{id,sourceHash,promptHash,prompt}] of inputRows.entries()){
   const begin=Date.now();
   const text=await page.evaluate(p=>window.draft(p),prompt);
   if(!text)throw Error('Blank model output for '+id);
   const ms=Date.now()-begin;
   fs.appendFileSync(destination,JSON.stringify({id,sourceHash,promptHash,...device,text,ms})+'\n');
   const done=i+finished.size+1;
   if(i<5||done%10===0||i+1===inputRows.length)console.log(new Date().toISOString(),done,'/',records.length,id,ms,'ms, average',Math.round((Date.now()-start)/(i+1)),'ms');
   if(process.env.DRAFT_LIMIT&&i+1>=+process.env.DRAFT_LIMIT)break;
  }
  await page.evaluate(()=>window.engine.close());
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e.message.slice(0,400));process.exitCode=1}).finally(()=>srv.close());

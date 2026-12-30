// Run from the project root. Intercept the module request, never load weights here.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs');
const serving=['/training/benchmark.html','/training/eval.jsonl','/src/data.json','/src/gemma.js','/index.html'];
const server=http.createServer((req,res)=>{
 if(!serving.includes(req.url)){res.writeHead(404).end();return}
 res.setHeader('content-type',req.url.endsWith('.js')?'text/javascript':req.url.endsWith('.html')?'text/html':'text/plain');
 res.end(fs.readFileSync('.'+req.url));
});
server.listen(0,'127.0.0.1',async()=>{
 let browser;
 try{
 const domain='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({channel:'chrome',headless:true});
 const tab=await browser.newPage({viewport:{width:1370,height:975}});
 const errs=[];
 tab.on('pageerror',e=>errs.push(e.message));
 await tab.addInitScript(()=>{Object.defineProperty(navigator,'gpu',{value:{requestAdapter:async()=>({})}})});
 await tab.route('https://cdn.jsdelivr.net/**',rt=>rt.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:[
  'export const Backend={GPU:1};',
  'export const Engine={create:async opts=>{opts.onModelLoadProgress({loadedBytes:15,totalBytes:50});return {',
  'close:async()=>{},createConversation:async()=>({cancel:()=>{},close:async()=>{},sendMessage:async input=>{',
  'return {content:globalThis.__answer||"B"};}})}}};'
 ].join('\n')}));
 await tab.route('https://huggingface.co/**',rt=>{errs.push('Unexpected model fetch');return rt.abort()});
 await tab.goto(domain+'/index.html');await tab.evaluate(()=>document.fonts.ready);
 await tab.screenshot({path:'integration.png'});
 await tab.click('#settings');await tab.click('#enable');await tab.waitForFunction(()=>document.querySelector('#mStatus').textContent.includes('is active on this device'));
 await tab.keyboard.press('Escape');
 const q='What changes for renters?';
 await tab.fill('#q',q);await tab.press('#q','Enter');await tab.waitForFunction(()=>document.querySelector('#modelNote').textContent.includes('picked'));
 assert.equal((await tab.locator('.bill').first().innerText()).trim(),'SB 1296');
 await tab.evaluate(()=>globalThis.__answer='see other laws');await tab.press('#q','Enter');await tab.waitForFunction(()=>document.querySelector('#modelNote').textContent.includes('no usable selection'));
 assert.equal((await tab.locator('.bill').first().innerText()).trim(),'AB 2025');
 await tab.evaluate(()=>globalThis.__answer='X');await tab.press('#q','Enter');await tab.waitForFunction(()=>document.querySelector('#modelNote').textContent.includes('close fit'));
 await tab.click('#settings');await tab.click('#enable');assert.match(await tab.locator('#mStatus').innerText(),/Offline/);
 await tab.goto(domain+'/training/benchmark.html');await tab.waitForFunction(()=>document.getElementById('status').textContent.startsWith('Ready'));
 await tab.selectOption('#model','local');await tab.click('#run');assert.match(await tab.locator('#status').innerText(),/Select a file/);
 await tab.selectOption('#model','E4B');await tab.click('#run');await tab.waitForSelector('#download:visible');
 assert.equal(await tab.locator('#body tr').count(),40);assert.equal(await tab.locator('#status').innerText(),'Test complete.');
 const result=await tab.evaluate(async()=>await(await fetch(document.getElementById('download').href)).json());
 assert(result.model==='E4B'&&result.rows.length===40&&result.rows.every(r=>r.picked==='B'));
 assert.deepEqual(errs,[]);
 console.log('Integration passed using a simulated runtime. No Gemma weights downloaded.');
 }catch(e){console.error(e);process.exitCode=1}finally{await browser?.close();server.close()}
});

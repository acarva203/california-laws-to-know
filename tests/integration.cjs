// Run from the project root. Intercept the module request, never load weights here.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs');
const serving=['/training/benchmark.html','/training/eval.jsonl','/src/data.json','/src/gemma.js','/index.html'];
const server=http.createServer((req,res)=>{
 const pathname=req.url.split('?')[0];
 if(pathname==='/law-not-found.html'){
  res.setHeader('content-type','text/html; charset=utf-8');
  res.end(fs.readFileSync('src/law-not-found.html'));return
 }
 if(!serving.includes(pathname)){res.writeHead(404).end();return}
 res.setHeader('content-type',pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.html')?'text/html':'text/plain');
 res.end(fs.readFileSync('.'+pathname));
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
 await tab.context().grantPermissions(['clipboard-read','clipboard-write'],{origin:domain});
 await tab.fill('#q','Is my cat allowed in my rental?');await tab.press('#q','Enter');
 await tab.locator('[data-details]').first().click();
 const match=domain+'/index.html#law/2026-SB1296';
 assert.equal(tab.url(),match);
 await tab.click('[data-copy]');await tab.waitForSelector('#copyStatus:not(:empty)');
 assert.equal(await tab.getAttribute('#detail a.action','href'),'/laws/2026-sb1296/');
 assert.equal(await tab.evaluate(()=>navigator.clipboard.readText()),domain+'/laws/2026-sb1296/');
 await tab.goBack();await tab.waitForSelector('#detail',{state:'hidden'});
 assert.equal(await tab.inputValue('#q'),'Is my cat allowed in my rental?');
 await tab.goForward();await tab.waitForSelector('#detail[open]');
 await tab.keyboard.press('Escape');await tab.waitForURL(domain+'/index.html');
 await tab.goto(domain+'/index.html?ref=test#law/2025-AB435');await tab.waitForSelector('#detail[open]');
 assert.match(await tab.locator('#detailTitle').innerText(),/booster seat/i);
 await tab.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{value:undefined})});
 await tab.click('[data-copy]');
 assert.equal(await tab.inputValue('#copyStatus input'),domain+'/laws/2025-ab435/');
 await tab.keyboard.press('Escape');await tab.waitForURL(domain+'/index.html?ref=test');
 await tab.goto(domain+'/index.html#law/missing');
 await tab.waitForURL(domain+'/law-not-found.html');
 assert.match(await tab.locator('h1').innerText(),/find that law/);
 await tab.goto(domain+'/index.html');
 console.log('Share links, Back and Forward, direct entry, clipboard fallback and missing records OK');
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

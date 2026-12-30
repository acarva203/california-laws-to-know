// Exercise the assistant UI with a controlled LiteRT runtime, offline or on QA_URL.
const assert=require('node:assert/strict'),path=require('node:path');
const {chromium}=require('playwright');
const db=require('../src/data.json'),find=require('../src/search.js')(db);
const {retrieveLaws,prepareAnswer,checkAnswer}=require('../src/assistant.js');
const pet=find('SB 1296')[0],wage=find('minimum wage')[0];
const previous={q:'What must landlords do about pet policies?',laws:[pet]};
assert.deepEqual(retrieveLaws('When does that start?',find,previous),[pet]);
assert.equal(retrieveLaws('What is the minimum wage?',find,previous)[0],wage);
assert.equal(retrieveLaws('Tell me about AB 435',find,previous)[0].id,'2025-AB435');
assert.deepEqual(retrieveLaws('How do I file in Texas?',find,previous),[]);
const {sources}=prepareAnswer(previous.q,[pet],null);
assert(checkAnswer('Landlords must share written pet rules with applications starting April 1, 2027 [1].',sources));
for(const bad of [
 'Landlords must put pet policies in writing starting January 1, 2027 [1].',
 'The change starts April 2, 2027 [1].','See https://example.org [1].',
 'See SB 435 [1].','Read this [3].','A $500 fine applies [1].','<img> [1].',
 'Incomplete reply [1]','You should sue your landlord [1].'
])assert.equal(checkAnswer(bad,sources),null,bad);
assert.equal(checkAnswer('UNKNOWN',sources).unknown,true);
assert.deepEqual(checkAnswer('These records concern wages [1, 2].',prepareAnswer('wages',[wage,pet]).sources).refs,[1,2]);

const runtime=String.raw`
 export const Backend={GPU:1};
 export const Engine={create:async opts=>{
  globalThis.loads=(globalThis.loads||0)+1;
  globalThis.loadedUrl=String(opts.model);
  opts.onModelLoadProgress({loadedBytes:20,totalBytes:50});
  if(globalThis.pauseLoad)await new Promise(resolve=>opts.signal.addEventListener('abort',resolve,{once:true}));
  if(globalThis.failLoad)throw Error('Model failed');
  return {close:async()=>{},createConversation:async config=>{
   let stop;
   return {
    cancel:()=>stop?.(),close:async()=>{},
    sendMessage:async input=>{
     if(config.sessionConfig.maxOutputTokens===8)return {content:'A'};
     globalThis.turns=(globalThis.turns||[]).concat([input]);
     if(globalThis.delay)await new Promise(resolve=>stop=resolve);
     if(globalThis.failAnswer)throw Error('Model stopped');
     return {content:[{type:'text',text:globalThis.reply||'Landlords must share their written pet rules with rental applications starting April 1, 2027 [1].'}]};
    }
   };
  }};
 }};
`;
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disk-cache-size=1048576']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:860}});
  const url=process.env.QA_URL||'file://'+path.resolve('index.html');
  const errors=[],requests=[];
  page.setDefaultTimeout(9000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>requests.push(r.url()));
  await page.addInitScript(()=>Object.defineProperty(navigator,'gpu',{value:{requestAdapter:async()=>({})},configurable:true}));
  await page.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:runtime}));
  await page.route('https://huggingface.co/**',r=>r.abort());
  await page.goto(url);
  const by=id=>page.locator('#'+id);
  const shot=n=>page.screenshot({path:'assistant-'+n+'.png',animations:'disabled'});
  const fit=async()=>assert(await by('prefs').evaluate(el=>el.scrollWidth<=el.clientWidth));
  const ask=async q=>{
   await by('question').fill(q);await by('question').press('Enter');
   await page.waitForFunction(()=>document.querySelector('#chatStatus').textContent==='');
  };
  await by('settings').click();await fit();await shot('setup');
  assert.match(await by('chatPrivacy').innerText(),/legal advice/);
  await by('question').fill('Can I keep my place?');
  await by('chatCredits').click();
  assert(await by('chatHow').evaluate(h=>document.activeElement===h&&h.getBoundingClientRect().top>=h.closest('dialog').querySelector('.dialogHead').getBoundingClientRect().bottom));
  await page.keyboard.press('Escape');await by('credits').waitFor({state:'hidden'});
  assert.equal(await by('question').inputValue(),'Can I keep my place?');
  await by('question').fill('');
  assert(!requests.some(u=>u.includes('jsdelivr')||u.includes('huggingface')));
  await page.evaluate(()=>window.pauseLoad=true);
  await by('enable').click();await page.waitForFunction(()=>document.querySelector('#loading').value===40);
  assert.equal(await by('sName').textContent(),'Loading Gemma');
  assert.equal(await by('settings').locator('.ico').count(),1);
  await by('enable').click();assert.match(await by('mStatus').innerText(),/cancelled/);
  assert.equal(await by('sName').textContent(),'Ask Gemma');
  await page.evaluate(()=>{window.pauseLoad=false;window.failLoad=true});
  await by('enable').click();await page.waitForFunction(()=>document.querySelector('#mStatus').innerText.includes('could not start'));
  await page.evaluate(()=>window.failLoad=false);
  await by('size').selectOption('E4B');
  await by('question').fill(previous.q);
  await by('enable').click();await page.waitForSelector('#messages .reply');
  assert.match(await page.evaluate(()=>window.loadedUrl),/E4B-it-gpu/);
  assert.equal(await page.locator('#messages a').getAttribute('href'),pet.url);
  await fit();await shot('answer');
  const loaded=requests.length;
  await page.setViewportSize({width:390,height:790});
  await ask('When does that start?');
  assert.match(await page.evaluate(()=>window.turns.at(-1)),/Previous question: "What must landlords do about pet policies\?"/);
  assert.equal(await page.locator('.turn').count(),2);
  assert(await page.locator('.reply').last().evaluate(el=>{
   const box=document.getElementById('messages').getBoundingClientRect(),p=el.getBoundingClientRect();
   return p.top>=box.top&&p.bottom<=box.bottom;
  }),'show the latest answer after a follow-up');
  for(const width of [390,320,768]){
   await page.setViewportSize({width,height:790});await fit();
   if(width===390)await shot('mobile');
  }
  await page.evaluate(()=>window.reply='<img src="https://example.org"> [9]');
  await ask('SB 1296');
  assert.equal(await page.locator('#messages img').count(),0);
  assert.match(await page.locator('.reply').last().innerText(),/reviewed summary/);
  await page.evaluate(()=>window.delay=true);
  await by('question').fill('When does that start?');await by('sendChat').click();
  await page.waitForFunction(()=>window.turns.length===4);
  await by('sendChat').click();
  assert.equal(await by('question').inputValue(),'When does that start?');
  assert.match(await by('chatStatus').innerText(),/Stopped/);
  await page.evaluate(()=>{window.delay=false;window.failAnswer=true});
  await ask('SB 1296');
  assert.match(await page.locator('.reply').last().innerText(),/couldn’t finish/);
  await page.evaluate(()=>{window.failAnswer=false;window.reply='UNKNOWN'});
  await ask('SB 1296');assert.match(await page.locator('.reply').last().innerText(),/don’t establish/);
  await by('newChat').click();assert.equal(await page.locator('.turn').count(),0);
  await ask('What is the weather in Texas?');
  assert.match(await by('messages').innerText(),/couldn’t find/);
  assert.equal(await page.evaluate(()=>window.turns.length),6);
  assert.equal(requests.length,loaded,'No answer or question may trigger a network call');
  await page.keyboard.press('Escape');
  await page.locator('[data-details="2025-AB435"]').click();await page.locator('[data-discuss]').click();
  assert.match(await by('chatScope').innerText(),/AB 435/);
  await page.locator('[data-example]').first().click();await page.waitForSelector('#messages .reply');
  const pinned=await page.evaluate(()=>window.turns.at(-1));
  assert.match(pinned,/AB 435/);assert(!pinned.includes('SB 1296'));
  await by('enable').click();
  assert.equal(await page.locator('.turn').count(),0);
  await page.goto(url+'#ask-gemma');await page.reload();
  assert(await by('prefs').isVisible());
  assert.equal(await page.evaluate(()=>window.loads||0),0);
  await page.keyboard.press('Escape');
  await page.evaluate(()=>Object.defineProperty(navigator,'gpu',{value:undefined}));
  await page.setViewportSize({width:375,height:785});
  await by('q').fill('SB 1296');await by('q').press('Enter');
  await page.locator('[data-ask-query]').click();await fit();await shot('mobile-setup');
  assert.equal(await by('question').inputValue(),'SB 1296');
  await by('enable').click();await page.waitForFunction(()=>document.querySelector('#mStatus').textContent.includes('WebGPU browser'));
  await by('directorySearch').click();assert.equal(await page.locator('.bill').first().innerText(),'SB 1296');
  assert.deepEqual(errors,[]);
  console.log('Assistant tests passed. Citations, context, privacy, verification, cancellation, recovery, law and search entry points, keyboard and mobile.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

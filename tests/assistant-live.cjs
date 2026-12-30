// Explicit, uncached, multi-GB model download. Usage: node tests/assistant-live.cjs E2B
const {chromium}=require('playwright'),path=require('node:path'),assert=require('node:assert/strict');
const size=process.argv[2];
assert(['E2B','E4B'].includes(size),'Specify E2B or E4B to start a real model download');
const origin=process.env.QA_URL||'file://'+path.resolve('index.html');
const bill=require('../src/data.json').records.find(r=>r.id==='2026-AB2025');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--disk-cache-size=1048576','--no-first-run']});
 try{
  const tab=await browser.newPage({viewport:{width:1150,height:860}}),errors=[];
  tab.on('pageerror',err=>errors.push(err.message));
  await tab.goto(origin+'#ask-gemma');
  await tab.waitForSelector('#prefs[open]');
  const adapter=await tab.evaluate(async()=>{
   const gpu=await navigator.gpu?.requestAdapter();
   if(!gpu||gpu.info.isFallbackAdapter||gpu.info.architecture==='swiftshader')throw Error('A hardware WebGPU device is required');
   return [gpu.info.vendor,gpu.info.architecture];
  });
  console.log('WebGPU',...adapter,size);
  await tab.selectOption('#size',size);
  assert.equal(await tab.isChecked('#cache'),false);
  await tab.fill('#question','What does AB 2025 do?');
  await tab.click('#enable');
  const start=Date.now();
  let status='';
  while(await tab.isVisible('#loading')){
   if(Date.now()-start>2400000)throw Error('Timed out while loading the selected model');
   const next=await tab.innerText('#mStatus');
   if(next!==status){status=next;console.log(status)}
   await new Promise(resolve=>setTimeout(resolve,2500));
  }
  assert.match(await tab.innerText('#mStatus'),/active on this device/);
  async function readAnswer(number){
   const turn=tab.locator('.turn').nth(number);
   const reply=turn.locator('.reply');
   await reply.waitFor({timeout:120000});
   const label=await turn.locator('h3').last().innerText(),text=await reply.innerText();
   console.log(label,text);
   assert.doesNotMatch(text,/couldn’t finish/);
   assert.equal(await turn.locator('a').first().getAttribute('href'),bill.url);
   return {label,text};
  }
  const first=await readAnswer(0);
  assert.equal(first.label,'Gemma 4');
  assert.match(first.text,/altered|digitally|edited|modified/i);
  await tab.fill('#question','Who does that apply to?');
  await tab.press('#question','Enter');
  await readAnswer(1);
  await tab.screenshot({path:'assistant-live.png'});
  await tab.click('#enable');
  assert.equal(await tab.locator('.turn').count(),0);
  assert.deepEqual(errors,[]);
  console.log('Real conversation complete. Both turns cited the expected official source.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e.message.slice(0,450));process.exitCode=1});

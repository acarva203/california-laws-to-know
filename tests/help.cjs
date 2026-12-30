const {chromium}=require('playwright');
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {pathToFileURL}=require('node:url');
const url=process.env.QA_URL||pathToFileURL(path.resolve('index.html')).href;

(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disk-cache-size=1048576']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:930}}), errors=[];
  page.setDefaultTimeout(10000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{
   if(/^https?:/.test(r.url()) && new URL(r.url()).origin!==new URL(url).origin)errors.push(r.url());
  });
  const guide=page.getByRole('dialog',{name:'How to use this guide'});
  const close=guide.getByRole('button',{name:'Close help'});
  const topics=guide.locator('summary');
  const exitHelp=async()=>{
   await guide.waitFor({state:'hidden'});
   await page.waitForFunction(()=>location.hash!=='#help');
  };
  await page.goto(url+'#help');
  await guide.waitFor();
  assert.equal(await topics.count(),8);
  assert(await close.evaluate(el=>el===document.activeElement));
  const download=page.waitForEvent('download');
  await guide.locator('#helpPDF').click();
  const file=await download;
  assert.equal(file.suggestedFilename(),'California-Laws-Help.pdf');
  assert(fs.readFileSync(await file.path()).equals(fs.readFileSync('help.pdf')));
  await page.keyboard.press('Escape');
  await exitHelp();

  // A reader may already have an unrelated search open.
  await page.selectOption('#kind','law');
  await page.fill('#q','SB 1296');
  await page.press('#q','Enter');
  assert.equal(await page.locator('.record .bill').first().innerText(),'SB 1296');
  const before=await page.innerText('#list');
  const header=page.locator('header a[href="#help"]');
  await header.focus();
  await page.keyboard.press('Enter');
  await guide.waitFor();
  await page.keyboard.press('Tab');
  assert(await page.locator('#helpExample').evaluate(el=>el===document.activeElement));
  await page.keyboard.press('Enter');
  await page.waitForSelector('#detail[open]');
  assert.equal(await page.innerText('#detailTitle'),'When kids can ride without a booster seat');
  assert.match(await page.innerText('#detail .facts'),/January 1, 2027 provision[\s\S]*January 1, 2026/);
  assert.match(await page.getAttribute('#detail .detailActions a','href'),/202520260AB435$/);
  await page.keyboard.press('Escape');
  await page.waitForSelector('#detail',{state:'hidden'});
  assert(await guide.isVisible());
  assert(await page.locator('#helpExample').evaluate(el=>el===document.activeElement));
  await page.keyboard.press('Escape');
  await exitHelp();
  assert(await header.evaluate(el=>el===document.activeElement));
  assert.equal(await page.inputValue('#kind'),'law');
  assert.equal(await page.inputValue('#q'),'SB 1296');
  assert.equal(await page.innerText('#list'),before);

  await page.click('#brand');
  await page.fill('#q','Does my child need a booster seat?');
  await page.press('#q','Enter');
  assert.equal(await page.locator('.record .bill').first().innerText(),'AB 435');
  await page.click('#brand');
  await page.click('footer a[href="#help"]');
  await guide.waitFor();
  const shot=name=>page.screenshot({path:name+'.png',animations:'disabled'});
  for(const width of [1280,768,745,740,390,375,320]){
   await page.setViewportSize({width,height:width<600?820:930});
   assert(await guide.evaluate(d=>d.scrollWidth<=d.clientWidth));
   if([1280,390].includes(width))await shot('help'+width);
  }
  for(const topic of await topics.all()){
   await topic.focus();
   await page.keyboard.press('Enter');
   assert(await topic.evaluate(el=>el.parentNode.open));
   assert(await guide.evaluate(d=>d.scrollWidth<=d.clientWidth));
  }
  await page.setViewportSize({width:390,height:820});
  await topics.nth(2).evaluate(el=>el.scrollIntoView());
  await shot('helpOpen');
  await close.click();
  await exitHelp();
  await header.locator('.ico').click();
  await guide.waitFor();
  assert.equal(await guide.evaluate(d=>d.scrollTop),0);
  await page.click('#helpExample');
  await page.goBack();
  await exitHelp();
  assert.equal(await page.locator('dialog[open]').count(),0);
  await page.goForward();
  await guide.waitFor();
  await page.click('#helpExample');
  await page.click('#detail [data-discuss]');
  await page.fill('#question','SB 1296');
  await page.click('#directorySearch');
  await exitHelp();
  assert.equal(await page.locator('dialog[open]').count(),0);
  assert.equal(await page.locator('.record .bill').first().innerText(),'SB 1296');
  assert.deepEqual(errors,[]);
  console.log('Help links, keyboard, 8 topics, example, search state, mobile layout and PDF download OK');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});

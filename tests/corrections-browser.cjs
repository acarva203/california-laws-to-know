// Supply a Wrangler dry build folder. QA_URL checks the live site with GET only.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'), fs=require('node:fs');
const {records}=require('../src/data.json');
const guide='https://guide.california-laws-to-know.workers.dev';
const live=!!process.env.QA_URL;
const root=live ? new URL(process.env.QA_URL).origin : guide;
const mf=live ? null : require('./local-worker.cjs').localWorker(process.argv[2], request=>{
  const {pathname}=new URL(request.url);
  const file='dist'+pathname+(pathname.endsWith('/')?'index.html':'');
  return fs.existsSync(file) ? new Response(fs.readFileSync(file),{headers:{'Content-Type':'text/html; charset=utf-8'}})
    : new Response(null,{status:404});
});
const shot=async(page,name)=>{
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+name+'.png',fullPage:name.startsWith('form')});
};
async function visit(browser,javaScriptEnabled=true){
  const context=await browser.newContext({javaScriptEnabled,serviceWorkers:'block',viewport:{width:1240,height:880}});
  context.setDefaultTimeout(10000);
  await context.route('**/*',async route=>{
    const request=route.request(), url=new URL(request.url());
    if(url.origin!==root || (live && request.method()!=='GET'))return route.abort();
    if(live)return route.continue();
    const all=await request.allHeaders();
    const headers=Object.fromEntries(['origin','content-type','sec-fetch-site'].filter(k=>all[k]).map(k=>[k,all[k]]));
    const res=await mf.dispatchFetch(request.url(),{method:request.method(),headers,body:request.postDataBuffer()});
    await route.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())});
  });
  return context.newPage();
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  if(mf)await mf.ready;
  const page=await visit(browser);
  await page.goto(root+'/');
  await page.waitForSelector('html[data-ready]');
  const checked=await page.evaluate(()=>{
    const row=document.createElement('div');
    return records.every(r=>{
      row.innerHTML=card(r);
      const report=row.querySelector('a.correction');
      return report && report.href===document.getElementById('reportCorrection').href+'?law='+r.id.toLowerCase() &&
        report.textContent.includes(r.bill) && report.target==='_blank';
    });
  });
  assert(checked);
  await page.fill('#q','booster seat');
  await page.press('#q','Enter');
  const row=page.locator('.record').filter({has:page.locator('[data-details="2025-AB435"]')});
  await row.waitFor();
  await shot(page,'directory');
  const popup=page.waitForEvent('popup');
  await row.locator('.correction').click();
  const adHoc=await popup;
  await adHoc.locator('form').waitFor();
  assert.equal(adHoc.url(),guide+'/corrections?law=2025-ab435');
  const form=await visit(browser);
  await form.goto(adHoc.url());
  await adHoc.close();
  assert.equal(await form.locator('header').count(),1);
  assert.equal(await form.locator('footer').count(),1);
  assert.match(await form.locator('.subject').innerText(),/AB 435 \(2025\)/);
  assert.equal(await form.locator('input:visible,textarea:visible').count(),2);
  for(const width of [1240,768,390,320]){
    await form.setViewportSize({width,height:820});
    assert(await form.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(width===1240||width===390)await shot(form,'form-'+width);
  }
  assert.equal(await page.inputValue('#q'),'booster seat');
  await page.setViewportSize({width:390,height:844});
  await shot(page,'directory-mobile');
  await row.locator('[data-details]').click();
  assert.equal(await page.locator('#detail .correction').getAttribute('href'),form.url());
  await shot(page,'detail-mobile');
  await page.keyboard.press('Escape');
  assert.equal(await page.getAttribute('footer #reportCorrection','href'),guide+'/corrections');
  const plain=await visit(browser,false);
  await plain.goto(root+'/laws/2026-sb1296/');
  await plain.locator('article a[href*="corrections"]').click();
  assert.match(await plain.locator('.subject').innerText(),/SB 1296/);
  await plain.getByRole('link',{name:'Back to SB 1296'}).click();
  assert.equal(new URL(plain.url()).pathname,'/laws/2026-sb1296/');
  await plain.goto(root+'/corrections');
  assert(!await plain.locator('.subject a').count());
  await shot(plain,'form-general');
  if(!live){
    const description=form.getByLabel('What needs correcting?');
    await form.getByRole('button',{name:'Send report'}).click();
    assert(await description.evaluate(e=>e.matches(':invalid')&&document.activeElement===e));
    await description.fill('Please check this date & the link.');
    await form.getByLabel(/Source link/).fill('ftp://example.org/state');
    await form.getByLabel(/Source link/).press('Enter');
    await form.locator('#sourceError').waitFor();
    assert.equal(await description.inputValue(),'Please check this date & the link.');
    assert.equal(await form.evaluate(()=>document.activeElement.id),'source');
    await shot(form,'form-invalid');
    await form.getByLabel(/Source link/).fill('https://example.org/state');
    await form.keyboard.press('Tab');
    await form.keyboard.press('Enter');
    await form.getByRole('heading',{name:'Report received'}).waitFor();
    assert(!form.url().includes('example.org'));
    await shot(form,'form-confirmation');
    await plain.getByLabel('What needs correcting?').fill('Local test of the footer link.');
    await plain.getByRole('button',{name:'Send report'}).click();
    await plain.getByRole('heading',{name:'Report received'}).waitFor();
  }
  console.log(records.length+' card links, detail, footer, permanent page, mobile and no-script checks passed.',live?'Live GET only.':'Local keyboard validation and delivery passed.');
 }finally{await browser.close();if(mf)await mf.dispose()}
})().catch(error=>{console.error(error);process.exitCode=1});

// Run after python3 build.py. Freeze the browser clock across Pacific midnight.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {events}=require('../src/upcoming.json');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage({timezoneId:'Asia/Tokyo',viewport:{width:1280,height:900}});
  page.setDefaultTimeout(6000);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  const at=async timestamp=>{
   await page.clock.setFixedTime(new Date(timestamp));
   await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
  };
  await page.clock.setFixedTime(new Date('2026-12-30T20:00:00Z'));
  const url=process.env.QA_URL||pathToFileURL(path.resolve('index.html')).href;
  await page.goto(url);
  await page.waitForSelector('html[data-ready]');
  const rows=page.locator('[data-event]'), dates=()=>rows.locator('time').evaluateAll(els=>els.map(e=>e.dateTime));
  const toggle=page.getByRole('button',{name:/Upcoming changes/});
  const panel=page.locator('#datePanel');
  assert.equal(await toggle.getAttribute('aria-expanded'),'false');
  assert(await panel.isHidden());
  assert.equal(await page.locator('#dateCount').innerText(),'5 in the next 90 days');
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/calendar.png'});
  await toggle.press('Space');
  assert.equal(await toggle.getAttribute('aria-expanded'),'true');
  assert(await panel.isVisible());
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/calendar-open.png'});
  const early=events.filter(e=>e.date>='2026-12-30'&&e.date<'2027-03-30');
  assert.deepEqual(await dates(),early.map(e=>e.date).sort());
  assert.match(await rows.first().innerText(),/Starts/);
  assert.match(await rows.nth(1).innerText(),/Due by/);
  await page.selectOption('#dateRange','all');
  await toggle.press('Enter');assert(await panel.isHidden());
  await toggle.click();assert.equal(await page.inputValue('#dateRange'),'all');
  assert.deepEqual(await dates(),events.map(e=>e.date).sort());
  await page.locator('[data-aud="r"]').click();
  assert.match(await page.locator('#calendar').innerText(),/pet rules/);
  await page.selectOption('#dateRange','90');
  assert.equal(await rows.count(),0);
  assert.match(await page.locator('#dateCount').innerText(),/later/);
  assert.match(await page.locator('#dateNote').innerText(),/All upcoming dates/);
  // Jan 1 + 90 days = Apr 1. Jan 2 includes Apr 1 even with the DST change.
  await at('2027-01-02T07:59:59Z');assert.equal(await rows.count(),0);
  await at('2027-01-02T08:00:00Z');
  assert.deepEqual(await dates(),['2027-04-01']);
  await rows.first().press('Enter');
  assert.match(await page.locator('#detail').innerText(),/1942\.7\.5/);
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!location.hash.startsWith('#law/'));
  await at('2027-04-02T06:59:59Z');assert.equal(await rows.count(),1);
  await at('2027-04-02T07:00:00Z');assert.equal(await rows.count(),0);
  await at('2026-12-30T20:00:00Z');
  await page.click('#brand');
  assert(await panel.isHidden());
  await page.setViewportSize({width:390,height:900});
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/calendar-phone.png',animations:'disabled'});
  await page.goto(new URL('#upcoming',url).href);
  await panel.waitFor({state:'visible'});
  await page.reload();await panel.waitFor({state:'visible'});
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/calendar-phone-open.png'});
  await page.selectOption('#dateRange','all');
  for(const width of [320,375,376,390,740,768,1024]){
   await page.setViewportSize({width,height:800});
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
    [...document.querySelectorAll('#calendar button')].every(b=>b.scrollWidth<=b.clientWidth)),width);
   await toggle.click();
   assert(await panel.isHidden());
   assert(await toggle.evaluate(b=>b.scrollWidth<=b.clientWidth),width);
   await toggle.press('Enter');
   assert.equal(await page.inputValue('#dateRange'),'all');
  }
  await page.fill('#q','SB 1296');await page.press('#q','Enter');
  assert.deepEqual(await dates(),['2027-04-01']);
  await page.click('#brand');
  await toggle.click();
  await at('2046-01-01T12:00:00Z');
  assert.equal(await rows.count(),0);
  assert.match(await page.locator('#dateNote').innerText(),/No later dates/);
  assert.deepEqual(errors,[]);
  console.log('Calendar OK:',events.length,'reviewed events, range, Pacific midnight, DST, search, filters, mobile and empty states.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

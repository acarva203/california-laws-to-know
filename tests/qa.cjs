const {chromium}=require('playwright'), assert=require('node:assert/strict'),fs=require("fs"),path=require('path');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disk-cache-size=1000000']});
 try{
 const page=await browser.newPage({viewport:{width:1370,height:1000}}),errs=[];
 page.on('pageerror',e=>{console.error(e);errs.push(e.message)});
 await page.goto(process.env.QA_URL||'file://'+path.resolve('index.html'));await page.evaluate(()=>document.fonts.ready);
 const closeDialog=async()=>{
  await page.keyboard.press('Escape');
  // Closing a hosted law also traverses same-document browser history.
  await page.waitForFunction(()=>!document.querySelector('dialog[open]')&&!location.hash.startsWith('#law/'));
 };
 const txt=async s=>(await page.locator(s).first().innerText()).trim();
 assert.equal(await txt('#brand'),'California Laws to Know');
 assert.equal(await page.getByRole('link',{name:'California Laws to Know',exact:true}).count(),1);
 const favicon=await page.getAttribute('link[rel="icon"]','href');
 assert.match(favicon,/^data:image\/svg\+xml;base64,/);
 assert(await page.evaluate(async url=>{
  const image=new Image();image.src=url;await image.decode();return image.naturalWidth>0;
 },favicon));
 const mark=page.locator('#brand svg[aria-hidden=true]');
 const footerMark=page.locator('footer svg[aria-hidden=true]');
 assert.equal(await mark.locator('path').getAttribute('d'),await footerMark.locator('path').getAttribute('d'));
 const css=(sel,prop)=>page.locator(sel).first().evaluate((el,key)=>getComputedStyle(el)[key],prop);
 const checkPalette=async()=>{
  assert.equal(await css('#brand','color'),'rgb(2, 58, 83)');
  assert.equal(await css('#brand polygon','fill'),'rgb(253, 184, 30)');
  assert.equal(await css('.search','backgroundColor'),'rgb(4, 107, 153)');
  assert.equal(await css('.search','color'),'rgb(255, 255, 255)');
 };
 await checkPalette();
 assert.equal(await css('.directory','borderTopColor'),await css('#brand polygon','fill'));
 assert.equal(await css('header nav a','color'),await css('.search','backgroundColor'));
 assert.equal(await css('.record h3 button','color'),await css('#brand','color'));
 assert.equal(await css('.record p','color'),'rgb(59, 58, 72)');
 assert.equal(await page.title(),'California Laws to Know · January 1, 2027');
 const menu=page.getByRole('navigation',{name:'Directory tools'});
 const menuText=['Help','Sources','Saved (0)','Ask Gemma'];
 const labels=menu.locator(':scope > * > span:visible');
 assert.equal(await labels.count(),0);
 for(const [role,name,symbol] of [['link','Help','circle-question-mark'],['button','Sources and scope','book-open'],['button','View saved changes','bookmark'],['button','Ask Gemma','message-circle-more']]){
  const icon=menu.getByRole(role,{name,exact:true}).locator('svg.ico[aria-hidden=true][focusable=false]');
  assert(await icon.evaluate(el=>el.getBBox().width>0&&el.getBBox().height>0),name);
  if(symbol==='bookmark')assert.equal(await icon.locator('path').getAttribute('d'),await page.locator('.mark svg path').first().getAttribute('d'));
  else assert.equal(await icon.locator('use').getAttribute('href'),'#subject-'+symbol);
 }
 for(const width of [1100,741,390,320]){
  await page.setViewportSize({width,height:850});
  for(const [i,icon] of (await menu.locator('.ico').all()).entries()){
   const bounds=await icon.boundingBox();
   await icon.hover();
   assert.deepEqual(await labels.allTextContents(),[menuText[i]]);
   assert.deepEqual(await icon.boundingBox(),bounds);
   const tip=await labels.boundingBox();
   assert(tip.x>=0&&tip.x+tip.width<=width&&tip.y>=bounds.y+bounds.height);
   assert(tip.y+tip.height<=(await page.locator('.searchBar').boundingBox()).y+0.5);
   await labels.hover();
   assert(await labels.isVisible());
   await page.mouse.move(0,0);
   assert.equal(await labels.count(),0);
  }
 }
 await page.locator('header [aria-controls=credits]').focus();
 for(const name of menuText){
  await page.keyboard.press('Tab');
  assert.deepEqual(await labels.allTextContents(),[name]);
  const focused=menu.locator(':focus');
  assert.equal(await focused.textContent(),name);
  await page.keyboard.press('Escape');
  assert.equal(await labels.count(),0);
  assert.equal(await focused.textContent(),name);
 }
 const touch=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:390,height:840}});
 await touch.goto(page.url());
 assert.deepEqual(await touch.locator('header nav > * > span:visible').allTextContents(),menuText);
 await touch.tap('header nav a .ico');
 await touch.waitForSelector('#helpGuide[open]');
 await touch.close();
 console.log('Menu hover, keyboard, Escape and touch labels OK');
 const shot=async n=>await page.screenshot({path:n+'.png',animations:'disabled'});
 for (let w of [1370,390,320,336,337,360,370,414,449,450,480,481,639,640,740,745,768,780,820,840,915,916,960,1024,1079,1080,1120,1121,1150,1190,1250,1500,1900]){
  await page.setViewportSize({width:w,height:w<600?860:975});
  const widths=await page.evaluate(()=>[document.documentElement.scrollWidth,getComputedStyle(document.querySelector('#groups')).height,document.querySelector('.record')?.getBoundingClientRect().top]);
  console.log(w, widths);
  assert(widths[0]<=w);assert(await page.evaluate(()=>document.querySelector('#groups').scrollWidth<=document.querySelector('#groups').clientWidth));
  const logo=await mark.boundingBox(),title=await page.locator('h1').boundingBox(),footer=await footerMark.boundingBox();
  assert(logo.width>20 && logo.x+logo.width<=title.x && Math.abs(footer.x+footer.width/2-w/2)<1,w);
  assert(await page.locator('h1').evaluate(h=>h.clientHeight<1.5*parseFloat(getComputedStyle(h).lineHeight)),w);
  assert(await menu.evaluate(nav=>[...nav.children].every(el=>el.offsetTop===nav.firstElementChild.offsetTop&&el.scrollWidth<=el.clientWidth+1)),w);
  if([1370,390,768,320,1121].includes(w))await shot('page'+w)
 }
 assert.equal(await txt('#total'),'1,013');
 const audienceIcons=require('../src/audience-icons.json');
 const {audiences,records}=require('../src/data.json');
 const groups=page.locator('#groups');
 assert.equal(new Set(Object.values(audienceIcons)).size,16);
 for(const [id,label] of Object.entries({ ...audiences, '':'Everyone' })){
  const button=groups.getByRole('button',{name:label,exact:true});
  const icon=button.locator('svg.audIcon[aria-hidden=true][focusable=false]');
  assert.equal(await icon.locator('use').getAttribute('href'),'#subject-'+audienceIcons[label]);
  assert(await icon.evaluate(el=>el.getBBox().width>0 && el.getBBox().height>0),label);
  await icon.click();
  assert.equal(await groups.locator('[aria-pressed=true]').getAttribute('data-aud'),id);
  assert.equal(await css('.audBtn[aria-pressed=true]','textDecorationLine'),'underline');
  assert.equal(await txt('#total'),records.filter(r=>!id||r.groups.includes(id)).length.toLocaleString('en-US'));
 }
 for(const width of [320,390,480,481,639,640,740]){
  await page.setViewportSize({width,height:870});
  assert.equal(await groups.getByRole('button').count(),6);
  await page.press('#moreAud','Enter');
  assert.equal(await groups.getByRole('button').count(),16);
  assert(await groups.evaluate(g=>g.scrollWidth<=g.clientWidth&&[...g.children].every(b=>
   b.getBoundingClientRect().right<=g.getBoundingClientRect().right+1&&b.querySelector('.audIcon').getBBox().width>0)),width);
  if(width===390)await shot('audiences390');
  await groups.getByRole('button',{name:'Business owners'}).press('Space');
  await page.press('#moreAud','Enter');
  assert(await groups.getByRole('button',{name:'Business owners',pressed:true}).isVisible());
  assert(await groups.evaluate(g=>g.scrollWidth<=g.clientWidth),width);
  await groups.getByRole('button',{name:'Everyone'}).press('Enter');
  assert.equal(await txt('#total'),'1,013');
 }
 console.log('16 audience icons, filter counts, mobile expansion and keyboard selection OK');
 await page.setViewportSize({width:1280,height:930});
 const iconMap=require('../src/law-icons.json');
 assert.equal(iconMap['2026-AB2025'],'key-round');
 assert.equal(iconMap['2026-SB1296'],'paw-print');
 const visibleIcons=await page.evaluate(async()=>{
  const seen={};
  for(let i=0;i<100;i++){
   await new Promise(requestAnimationFrame);
   for(const row of document.querySelectorAll('#list .record')){
    const id=row.querySelector('[data-details]').dataset.details;
    const icon=row.querySelector('.bill svg.lawIcon[aria-hidden=true]');
    if(!icon || icon.getBBox().width<=0 || icon.getBBox().height<=0)throw Error('No icon for '+id);
    if(id in seen)throw Error('Duplicate result '+id);
    const href=icon.querySelector('use').getAttribute('href');
    if(!href.startsWith('#subject-'))throw Error('Expected an embedded icon for '+id);
    seen[id]=href.slice('#subject-'.length);
   }
   const next=document.querySelector('#pages button[aria-label="Next page"]');
   if(!next)return seen;
   next.click();
  }
  throw Error('Result pagination did not finish');
 });
 assert.deepEqual(visibleIcons,iconMap);
 console.log('Subject icons rendered for',Object.keys(visibleIcons).length,'entries');
 await page.click('#brand');
 const credits=page.locator('#credits');
 for(const section of ['footer','#credits']){
  const author=page.locator(section+' a[rel~=author]');
  assert.equal(await author.textContent(),'Aishwari Sirur');
  assert.equal(await author.getAttribute('href'),'https://aishwari.vercel.app/');
  assert(await author.evaluate(a=>a.target==='_blank'&&a.relList.contains('noopener')&&a.relList.contains('noreferrer')));
 }
 for(const width of [1280,320,390]){
  await page.setViewportSize({width,height:820});
  await page.locator('header [aria-controls=credits]').click();
  await credits.waitFor({state:'visible'});
  assert(credits&&await credits.evaluate(d=>d.scrollWidth<=d.clientWidth));
  assert.match(await credits.innerText(),/does not give legal advice/);
  assert(await credits.getByRole('link',{name:'Aishwari Sirur'}).isVisible());
  assert.match(await credits.innerText(),/OpenAI Codex/);
  assert.match(await credits.innerText(),/GPT-6/);
  assert(await credits.locator('a').evaluateAll(as=>as.every(a=>a.protocol==='https:'&&a.relList.contains('noreferrer'))));
  if(width!==320)await shot('credits'+width);
  await page.locator('#creditSources').click();await page.waitForSelector('#about[open]');
  await page.keyboard.press('Escape');await page.waitForSelector('#about',{state:'hidden'});
  assert(await credits.isVisible());
  await closeDialog();await page.waitForFunction(()=>location.hash!=='#about-this-guide');
 }
 await page.reload();
 assert(await page.getByLabel('Question, topic or bill number',{exact:true}).isVisible());
 assert(await page.locator('label[for=q]').isVisible());
 await page.keyboard.press('Tab');await page.keyboard.press('Enter');
 assert(await page.locator('#browse').evaluate(el=>document.activeElement===el));
 for(const width of [320,390,1280]){
  await page.setViewportSize({width,height:820});
  await page.locator('#pages').scrollIntoViewIfNeeded();
  assert.equal((await page.locator('.searchBar').boundingBox()).y,0);
  assert.match(await txt('#pages .range'),/1–12 of 1,013/);
  await page.click('button[data-page="2"]');
  assert.equal(await txt('#pages .range'),'13–24 of 1,013');
  assert(await page.evaluate(()=>document.querySelector('#browse').getBoundingClientRect().top>=document.querySelector('.searchBar').getBoundingClientRect().bottom));
  assert(await page.locator('.record p').evaluateAll(ps=>ps.every(p=>p.scrollHeight<=p.clientHeight+1)));
  await page.click('.searchBar a');
  assert(await page.locator('#filters').evaluate(el=>document.activeElement===el));
  await page.selectOption('#kind','rate');
  await page.fill('#q','AB 2025');await page.press('#q','Enter');
  assert.match(await txt('#list'),/No matches with these filters/);
  assert(await page.isDisabled('#csv'));
  await page.click('[data-widen]');
  assert.equal(await page.inputValue('#q'),'AB 2025');
  assert.equal(await txt('.bill'),'AB 2025');
  await page.selectOption('#kind','law');
  await page.click('[data-remove=kind]');
  assert.equal(await page.inputValue('#kind'),'');
  assert.equal(await txt('.bill'),'AB 2025');
  await page.click('[data-remove=q]');assert.equal(await txt('#total'),'1,013');
  await page.fill('#q','zxyxyzzy');await page.press('#q','Enter');await page.click('[data-edit]');
  assert(await page.locator('#q').evaluate(el=>document.activeElement===el&&el.selectionEnd===el.value.length&&el.selectionStart===0));
  await page.click('#clear');assert.equal(await txt('#total'),'1,013');
 }
 console.log('Skip link, persistent search, result range, full summaries and filter recovery OK');
 await page.setViewportSize({width:1280,height:875});
 assert.equal(await page.locator('#list .coverageLine').count(),12);
 const verified=await page.evaluate(()=>{
  const row=document.createElement('div');
  return records.filter(r=>{
   row.innerHTML=card(r);
   if(!r.plain||row.querySelector('.digestTag')||row.querySelector('p').textContent!==r.summary)return false;
   const sources=[...row.querySelectorAll('.coverageLine a')];
   if(!sources.length||sources.some(a=>a.protocol!=='https:'||a.target!=='_blank'||!a.relList.contains('noreferrer')))return false;
   const shown=row.querySelectorAll('.coverageLine .story').length;
   return shown===Math.min(2,coverage(r).stories.length);
  }).length;
 });
 assert.equal(verified,1013);
 await page.fill('#q','AB 1628 2026');await page.press('#q','Enter');
 const revised=require('../src/data.json').records.find(r=>r.id==='2026-AB1628');
 assert(revised.gemma&&revised.summary.includes('30 days'));
 await page.click('[data-details="2026-AB1628"]');
 if(process.env.QA_URL){
  assert.equal(new URL(page.url()).hash,'#law/2026-AB1628');
  assert(await page.locator('[data-copy]').isVisible());
 }else assert.equal(await page.locator('[data-copy]').count(),0);
 assert((await txt('#detail')).includes(revised.summary));
 assert.match(await txt('#detail'),/reviewed by GPT/);
 assert.match(await txt('#detail'),/does not provide legal advice/);
 await page.click('[data-credits]');await page.waitForSelector('#credits[open]');
 await page.keyboard.press('Escape');await credits.waitFor({state:'hidden'});
 assert(await page.locator('#detail').isVisible());
 if(process.env.QA_URL)assert.equal(new URL(page.url()).hash,'#law/2026-AB1628');
 assert.equal(await page.getAttribute('#detail a.primary','href'),revised.url);
 await page.click('#detail details summary');
 assert.equal(await page.locator('#detail .evidence').textContent(),revised.evidence);
 await closeDialog();await page.click('#brand');
 // Intercept the test click in the DOM to keep the browser offline.
 for(const w of [1280,375,320]){
  await page.setViewportSize({width:w,height:830});
  const card=page.locator('.record').filter({has:page.locator('[data-details="2025-AB435"]')});
  const cal=card.locator('.coverageLine a').first();
  assert.equal(await cal.textContent(),'CalMatters');
  assert.match(await cal.getAttribute('href'),/^https:\/\/calmatters\.org\//);
  assert.equal(await cal.getAttribute('target'),'_blank');
  await cal.evaluate(a=>a.addEventListener('click',e=>{e.preventDefault();a.dataset.clicked='yes'},{once:true}));
  await cal.click();
  assert.equal(await cal.getAttribute('data-clicked'),'yes');
  assert.equal(await page.locator('#detail[open]').count(),0);
  await card.locator('[data-coverage]').click();
  assert(await page.locator('#coverageTitle').evaluate(h=>{
   const r=h.getBoundingClientRect(),d=h.closest('dialog');
   return document.activeElement===h && r.top>=d.querySelector('.dialogHead').getBoundingClientRect().bottom-1 && r.bottom<=d.getBoundingClientRect().bottom && d.scrollWidth<=d.clientWidth;
  }));
  assert.match(await txt('.coverageDetail'),/booster seat/i);
  assert((await page.locator('.coverageDetail li').count())>=3);
  if(w!==320)await shot('coverage'+w);
  await closeDialog();
 }
 await page.setViewportSize({width:1280,height:875});
 for(const [q,session] of [['AB 2496 2022','20212022'],['AB 2496 2026','20252026']]){
  await page.fill('#q',q);await page.press('#q','Enter');
  await page.locator('[data-details]').first().click();
  assert.equal(await page.locator('.resources a').first().getAttribute('href'),'https://calmatters.digitaldemocracy.org/bills/ca_'+session+'0ab2496');
  assert.equal((await page.locator('.coverageDetail a[href*="abc7.com"]').count())>0,q.endsWith('2022'));
  await closeDialog();
 }
 await page.click('#brand');
 await page.fill('#q','AB 849 2025');await page.press('#q','Enter');
 const noStory=page.locator('.record').first();
 assert.equal(await noStory.locator('.story').count(),0);
 assert.match(await noStory.innerText(),/CalMatters tracker/);
 assert.match(await noStory.innerText(),/Find news/);
 await noStory.locator('a').first().click({trial:true});
 await noStory.locator('[data-details]').click();
 assert.match(await txt('.coverageDetail'),/No article linked yet/);
 await closeDialog();
 await page.fill('#q','AB 929 2026');await page.press('#q','Enter');
 assert.equal(await page.locator('.coverageLine a[href$=".pdf#page=96"]').count(),1);
 await page.click('#brand');
 console.log('Story links, focused coverage navigation, mobile, prior sessions and news search fallback OK');
 await page.click('[data-aud=r]');assert.equal(await txt('#total'),'27');await page.selectOption('#kind','law');
 console.log('renters laws',await txt('#total'));await page.click('button[data-reset]');
 for (const [q,bill] of [['Does my child need a booster seat?','AB 435'],['What is changing for renters?','AB 2025'],['can I use an AC unit in my condo?','AB 1684'],['Is my cat allowed in my rental?','SB 1296'],['AB 2025','AB 2025'],['SB 1296','SB 1296']]){
  await page.fill('#q',q);await page.press('#q','Enter');console.log(q,await txt('.bill'));assert.equal(await txt('.bill'),bill)
 }
 await page.click('[data-details]');assert.match(await txt('#detail'),/April 1/);await shot('detail');
 assert.equal(await page.locator('#detail .lawIcon use').getAttribute('href'),'#subject-paw-print');
 console.log('primary URL',await page.getAttribute('#detail a','href'));await page.click('#detail [data-save]');await closeDialog();await page.reload();
 await page.hover('#saved .ico');assert.deepEqual(await labels.allTextContents(),['Saved (1)']);
 await page.click('#saved .ico');assert.equal(await txt('#total'),'1');
 assert.equal(await css('#saved .ico','fill'),await css('#saved','color'));await page.click('.mark');
 assert.match(await txt('#list'),/No saved/);await page.click('#list [data-reset]');
 await page.selectOption('#kind','law');assert.equal(await txt('#total'),'915');
 await page.selectOption('#kind','provision');assert.equal(await txt('#total'),'97');
 const downloading=page.waitForEvent('download');await page.click('#csv');const file=await (await downloading).path();console.log('CSV rows',fs.readFileSync(file,'utf8').split('\r\n').length);
 const csv=fs.readFileSync(file,'utf8');assert.equal(csv.split('\r\n').length,98);
 assert.match(await txt('#toast'),/Exporting 97 changes/);
 assert(csv.includes('Independent coverage')&&csv.includes('Bill trackers and indexes')&&csv.includes('https://calmatters.org/')&&csv.includes('https://calmatters.digitaldemocracy.org/'));
 await page.click('button[data-page="2"]');assert.equal(await txt('[aria-current=page]'),'2');
 await page.selectOption('#kind','');await page.selectOption('#topic','T');await page.selectOption('#order','number');console.log('tech',await txt('#total'));
 await page.click('#settings .ico');await page.selectOption('#size','local');await page.click('#enable');assert.match(await txt('#mStatus'),/first/);
 assert.equal(await page.getAttribute('#file','aria-invalid'),'true');
 assert(await page.locator('#file').evaluate(el=>document.activeElement===el));
 await page.selectOption('#size','E2B');assert.equal(await page.getAttribute('#file','aria-invalid'),null);
 await closeDialog();
 await page.click('#sources .ico');assert(await page.locator('#about').isVisible());await closeDialog();await page.click('#brand');await page.fill('#q','zxyxyzzy');await page.press('#q','Enter');assert.match(await txt('#list'),/No close/);
 await page.setViewportSize({width:375,height:840});await page.click('#brand');await page.click('#moreAud');await page.click('[data-aud=v]');await page.click('[data-details]');await shot('mDetail');await closeDialog();
 await page.click('#brand');await page.click('[data-aud=p]');assert.equal(await txt('#total'),'18');assert.equal(await txt('.bill'),'AB 2604');
 await page.click('button[data-reset]');await page.fill('#q','AB 2074 2026');await page.press('#q','Enter');await page.click('[data-details]');assert.match(await txt('#detail'),/AB 2074/);await closeDialog();
 await page.fill('#q','<img onerror=alert(1)>');await page.press('#q','Enter');assert.equal(await page.locator('#applied img').count(),0);
 if(process.env.QA_URL){
  const root=new URL('/',process.env.QA_URL);
  const direct=await page.goto(new URL('#law/2025-AB435',root).href);
  if(direct)assert.equal(direct.status(),200);
  await page.waitForSelector('#detail[open]');
  assert.match(await txt('#detailTitle'),/booster seat/i);
  const bad=await page.goto(new URL('missing-page',root).href);
  assert.equal(bad.status(),404);
  await checkPalette();
  assert.equal(await page.getAttribute('link[rel="icon"]','href'),favicon);
  assert(await page.locator('header a svg').isVisible());
  await page.click('a.search');await page.waitForSelector('#q');
  assert(await page.locator('#q').evaluate(el=>document.activeElement===el));
  for(const name of ['src/data.json','training/benchmark.html','summaries/reviewed.jsonl','audit-2026.csv','build.py']){
   const res=await page.request.get(new URL(name,root).href);assert.equal(res.status(),404,name);
  }
  console.log('Hosted direct entry, 404 recovery and private build paths OK');
 }
 assert.equal(errs.length,0);console.log('QA OK')
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

// Run python3 build.py --vercel first. Faults are only injected on localhost.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http');
const data=require('../src/data.json');
const hosted=process.env.QA_URL;
const files=fs.readdirSync('dist').filter(f=>fs.statSync('dist/'+f).isFile());
let fault=null;
const server=http.createServer((req,res)=>{
 const path=req.url.split('?')[0];
 const name=path==='/'?'index.html':path.slice(1);
 if(typeof fault==='number'){res.writeHead(fault).end('Simulated failure');return}
 const exists=files.includes(name);
 const type=name.endsWith('.js')?'application/javascript':name.endsWith('.pdf')?'application/pdf':'text/html; charset=utf-8';
 res.writeHead(exists?200:404,{'content-type':type,'cache-control':'no-store'});
 const bytes=fs.readFileSync('dist/'+(exists?name:'404.html'));
 if(name!=='index.html'||!fault){res.end(bytes);return}
 const bad=fault==='startup'?bytes.toString().replace('const data=JSON.parse(', 'const data=JSON.parse("bad JSON"); // '):
  bytes.toString().replace('function ask(q){','function ask(q){throw Error("Broken search");');
 assert.notEqual(bad,bytes.toString());
 res.end(bad);
});

(async()=>{
 if(!hosted)await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const root=hosted?new URL(hosted).origin:'http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({channel:'chrome',headless:true,args:['--disk-cache-size=1048576','--disable-gpu']});
 try{
  const viewport={width:1100,height:795};
  const page=await browser.newPage({viewport});
  page.setDefaultTimeout(8000);
  const shot=async(name,width)=>page.screenshot({path:'recovery-'+name+'-'+width+'.png'});
  for(const name of ['404','law-not-found','500','502','503','504','offline','laws']){
   const res=await page.goto(root+(name==='404'?'/missing/nested/page':('/'+name+'.html')));
   assert.equal(res.status(),name==='404'?404:200,name);
   assert.equal(await page.locator('main h1').count(),1);
   assert.equal(await page.locator('script').count(),0);
   assert.equal(await page.locator('meta[name=robots]').getAttribute('content'),'noindex');
   for(const width of [1100,741,740,390,320]){
    await page.setViewportSize({width,height:795});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' at '+width);
    if(width===1100||width===390){
     assert.equal(await page.locator('header').count(),1);
     await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
     await shot(name,width);
    }
   }
   if(name==='404'){
    await page.click('.search');
    await page.waitForFunction(()=>document.activeElement===document.querySelector('#q'));
   }
  }
  const rows=await page.locator('article').evaluateAll(all=>Object.fromEntries(all.map(row=>[
   row.id,[row.querySelector('p:not(.note)').textContent,row.querySelector('a').getAttribute('href')]
  ])));
  assert.deepEqual(rows,Object.fromEntries(data.records.map(r=>[r.id,[r.summary,r.url]])));
  assert.equal(await page.locator('article').count(),data.records.length);
  assert.equal(await page.locator('nav a').count(),Object.keys(data.topics).length);
  assert(await page.evaluate(()=>[...document.querySelectorAll('a[href^="#"]')].every(a=>document.getElementById(a.hash.slice(1)))));
  console.log('Standalone pages, nested 404, search recovery and all 1,013 summaries and source links OK');

  const noscript=await browser.newPage({javaScriptEnabled:false,viewport:{width:320,height:740}});
  await noscript.goto(root+'/');
  assert(await noscript.locator('#startupFallback').isVisible());
  assert(!await noscript.locator('#ask').isVisible());
  const reader=await noscript.locator('#startupFallback a.primary').getAttribute('href');
  assert.equal(new URL(reader,root).pathname,'/laws.html');
  if(hosted)await noscript.click('#startupFallback a.primary');
  else await noscript.goto(root+'/laws.html');
  assert.equal(await noscript.locator('article').count(),data.records.length);
  await noscript.locator('nav a').first().click();
  assert(noscript.url().includes('#topic-'));
  await noscript.close();
  console.log('No-JavaScript navigation OK');

  await page.goto(root+'/#law/missing');
  await page.waitForURL(root+'/law-not-found.html');
  await page.click('.search');
  await page.waitForFunction(()=>document.activeElement===document.querySelector('#q'));
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  const stored=await page.evaluate(async()=>{
   const name=(await caches.keys()).find(n=>n.startsWith('ca-laws-to-know-recovery-'));
   return (await (await caches.open(name)).keys()).map(r=>new URL(r.url).pathname).sort();
  });
  assert.deepEqual(stored,files.filter(f=>f!=='index.html'&&/\.(html|pdf)$/.test(f)).map(f=>'/'+f).sort());
  assert.equal((await page.goto(root+'/missing-after-install')).status(),404);
  await page.context().setOffline(true);
  const offline=await page.goto(root+'/?test=offline');
  assert(offline.fromServiceWorker());
  assert.match(await page.locator('h1').innerText(),/reach the site/);
  await page.click('.primary');
  await page.waitForSelector('article');
  assert.equal(await page.locator('article').count(),data.records.length);
  await page.context().setOffline(false);
  await page.click('a.primary');
  await page.waitForSelector('#q');
  console.log('Missing-law route, saved public files, offline reading and reconnection OK');
  if(!hosted){
   for(const status of [500,502,503,504]){
    fault=status;
    const res=await page.goto(root+'/?failure='+status);
    assert.equal(res.status(),status);
    assert(res.fromServiceWorker());
    assert.equal(await page.locator('.code').innerText(),String(status));
    await page.click('.primary');
    assert.equal(await page.locator('article').count(),data.records.length);
   }
   for(const type of ['startup','runtime']){
    fault=type;
    const broken=await browser.newPage({viewport,serviceWorkers:'block'});
    broken.setDefaultTimeout(6000);
    await broken.goto(root+'/?fault='+type,{waitUntil:'commit'});
    if(type==='runtime'){await broken.fill('#q','AB 435');await broken.press('#q','Enter')}
    await broken.waitForURL(root+'/500.html');
    fault=null;
    await broken.getByRole('link',{name:'Try again'}).click();
    await broken.waitForSelector('#list article');
    await broken.close();
   }
   console.log('Simulated server errors retained status. Startup and runtime recovery plus retry OK');
  }
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1}).finally(()=>{if(server.listening)server.close()});

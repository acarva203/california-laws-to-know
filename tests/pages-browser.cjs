const {chromium}=require('playwright');
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs');
const {records}=require('../src/data.json');
const allowed=new Set(['/',...records.map(r=>'/laws/'+r.id.toLowerCase()+'/')]);
const server=http.createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(!allowed.has(path))return res.writeHead(404,{'Content-Type':'text/html'}).end(fs.readFileSync('dist/404.html'));
 res.setHeader('Content-Type','text/html; charset=utf-8');
 res.end(fs.readFileSync('dist'+path+'index.html'));
});
(async()=>{
 if(!process.env.QA_URL)await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const root=process.env.QA_URL?new URL(process.env.QA_URL).origin:'http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try{
  const page=await browser.newPage({javaScriptEnabled:false});
  const longest=records.reduce((a,b)=>a.title.length>b.title.length?a:b);
  for(const id of ['2025-AB435','2026-SB1296','2026-AB2496','2022-AB2496','2027-WAGE','2024-Prop35',longest.id]){
   const pathname='/laws/'+id.toLowerCase()+'/';
   const response=await page.goto(root+pathname);
   assert.equal(response.status(),200,pathname);
   assert.equal(new URL(page.url()).pathname,pathname);
   assert.equal(await page.locator('h1').innerText(),records.find(r=>r.id===id).title);
   assert.equal(await page.locator('script').count(),0);
   assert(await page.locator('aside svg').evaluate(icon=>icon.getBBox().width>0));
   for(const width of [1280,768,390,320]){
    await page.setViewportSize({width,height:940});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),id+' '+width);
    if(process.env.SHOTS&&[1280,390].includes(width)&&['2025-AB435','2026-SB1296'].includes(id)){
     await page.screenshot({path:process.env.SHOTS+'/'+id+'-'+width+'.png'});
    }
   }
  }
  assert.equal((await page.goto(root+'/laws/no-such-record/')).status(),404);
  const interactive=await browser.newPage();
  await interactive.goto(root+'/?ref=test#law/2026-SB1296');
  await interactive.locator('#detail[open]').waitFor({timeout:10000});
  await interactive.getByRole('link',{name:'Full page'}).click();
  await interactive.waitForURL(root+'/laws/2026-sb1296/');
  assert.match(await interactive.locator('h1').innerText(),/pet/i);
  await interactive.getByRole('link',{name:'Open in directory'}).click();
  await interactive.locator('#detail[open]').waitFor({timeout:10000});
  assert.equal(new URL(interactive.url()).hash,'#law/2026-SB1296');
  console.log('Browser checks passed for legacy links, standalone pages, missing IDs, small screens and script-free reading.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());

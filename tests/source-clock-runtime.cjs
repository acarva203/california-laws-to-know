// Test the actual Worker bundle in workerd, using only a fake secret and mocked origins.
// Run the Wrangler dry build in the same way as .github/workflows/cloudflare.yml.
const {createRequire}=require('node:module');
const {Miniflare,convertV4MiniflareOptions}=createRequire(require.resolve('../cloudflare/package.json'))('miniflare');
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const folder=path.resolve(process.argv[2]);
const calls=[];
const config=JSON.parse(fs.readFileSync('wrangler.jsonc','utf8'));
const mf=new Miniflare(convertV4MiniflareOptions({
 host:'127.0.0.1',workers:[{
  name:config.name, compatibilityDate:config.compatibility_date, modulesRoot:folder,
  bindings:{SOURCE_DISPATCH_TOKEN:'fixture-only'},
  modules:['worker.js',...fs.readdirSync(folder).filter(x=>/\.(pdf|html)$/.test(x))].map(file=>({
   type:file.endsWith('.pdf')?'Data':file.endsWith('.html')?'Text':'ESModule',path:path.join(folder,file)
  })),
  outboundService:async request=>{
   const url=new URL(request.url);
   calls.push([url.hostname,request.method]);
   if(url.hostname==='api.github.com'){
    assert.equal(request.headers.get('Authorization'),'Bearer fixture-only');
    if(request.method==='GET')return Response.json({workflow_runs:[]});
    assert.equal(url.pathname,'/repos/acarva203/california-laws-to-know/actions/workflows/sources.yml/dispatches');
    assert.deepEqual(await request.json(),{ref:'main',inputs:{timer:true}});
    return Response.json({workflow_run_id:123});
   }
   assert.equal(url.hostname,'california-laws-to-know.vercel.app');
   assert(!request.headers.has('Authorization'));
   return new Response('from website');
  }
 }]
}));
(async()=>{
 try{
  await mf.ready;
  const worker=await mf.getWorker(config.name);
  const result=await worker.scheduled({scheduledTime:new Date('2027-01-04T15:17:00Z'),cron:config.triggers.crons[0]});
  assert.equal(result.outcome,'ok');
  const response=await mf.dispatchFetch('https://test.example/__scheduled?cron=now');
  assert.equal(await response.text(),'from website');
  assert.deepEqual(calls,[['api.github.com','GET'],['api.github.com','POST'],['california-laws-to-know.vercel.app','GET']]);
  console.log('Worker runtime passed. Only a scheduled event can start a source review.');
 }finally{await mf.dispose()}
})().catch(error=>{console.error(error);process.exitCode=1});

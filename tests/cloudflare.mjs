// Run python3 build.py --vercel first. No network requests or public test routes.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {serve} from '../cloudflare/proxy.mjs';

const base = 'https://guide.example';
const vercel = 'https://california-laws-to-know.vercel.app';
const publicGuide = 'https://guide.california-laws-to-know.workers.dev';
const redirects = JSON.parse(readFileSync('vercel.json','utf8')).redirects;
// A bill URL such as /#law/2025-AB435 sends only "/" to Vercel.
// The generic wildcard misses directory-index paths that end in a slash.
assert.deepEqual(redirects.map(rule=>rule.source),['/','/laws/:record/','/:path*']);
for (const rule of redirects) {
  assert.equal(rule.destination,publicGuide+rule.source);
  assert.equal(rule.permanent,true);
  assert.deepEqual(rule.has,[{type:'host',value:new URL(vercel).hostname}]);
  assert.deepEqual(rule.missing,[{type:'header',key:'x-guide-origin',value:'cloudflare'}]);
}
const files = new Map(['404.html','500.html','502.html','503.html','504.html','offline.html',
  'law-not-found.html','laws.html','help.pdf'].map(name=>['/'+name,readFileSync('dist/'+name)]));
const check = (path,fetcher,options={},ms=500) => serve(new Request(base+path,options),files,fetcher,ms);
const fail = status => async () => new Response('platform error', {status,headers:{'Retry-After':'90'}});
const disconnected = async () => {throw Error('connection interrupted')};

// The same Vercel host redirects visitors and supplies the Worker's upstream.
for (const method of ['GET','HEAD']) {
  for (const path of ['/laws.html?source=old','/laws/2025-ab435/?from=reader']) {
    const response = await check(path,async (url,options) => {
      assert.equal(url,vercel+path);
      assert.equal(options.method,method);
      const [skip] = redirects[0].missing;
      assert.equal(options.headers.get(skip.key),skip.value);
      return new Response(null,{status:200});
    },{method});
    assert.equal(response.status,200);
    assert.equal(response.headers.get('Location'),null);
  }
}

for (const code of [404,500,502,503,504,507,520]) {
  const result = await check('/any-path?no=tracking',fail(code));
  const file = '/'+([507,520].includes(code) ? 503 : code)+'.html';
  assert.equal(result.status,code);
  assert.equal(result.headers.get('Cache-Control'),'no-store');
  assert.equal(result.headers.get('X-Guide-Recovery'),file.slice(1));
  assert.equal(result.headers.get('Retry-After'),code>=500 ? '90' : null);
  assert.equal(await result.text(),files.get(file).toString());
}
for (const [path,body] of files) {
  const result = await check(path+'?v=1',disconnected);
  assert.equal(result.status,200);
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),body);
  assert.match(result.headers.get('Content-Type'),path.endsWith('.pdf')?/^application\/pdf/:/^text\/html/);
  const head=await check(path,fail(503),{method:'HEAD'});
  assert.equal(head.status,200);
  assert.equal(head.body,null);
}
const gateway=await check('/',disconnected);
assert.equal(gateway.status,502);
assert.equal(await gateway.text(),files.get('/502.html').toString());
const timeout=await check('/',(_,options)=>new Promise((_,reject)=>{
  options.signal.addEventListener('abort',()=>reject(Error('aborted')));
}),{},5);
assert.equal(timeout.status,504);
assert.equal(await timeout.text(),files.get('/504.html').toString());

let calls=0;
const healthy = async (url,options) => {
  calls++;
  assert.equal(url,vercel+'//other.example/guide?x=123');
  assert.equal(options.redirect,'manual');
  assert.equal(options.headers.get('X-Guide-Origin'),'cloudflare');
  assert.equal(options.headers.get('Accept'),'text/html');
  assert.equal(options.headers.get('If-None-Match'),'"etag"');
  for (const name of ['Authorization','Cookie','X-Forwarded-Host','Referer']) assert.ok(!options.headers.has(name));
  return new Response('directory',{headers:{'X-Content-Type-Options':'nosniff','Set-Cookie':'test=1'}});
};
const good=await check('//other.example/guide?x=123',healthy,{headers:{
  'Accept':'text/html','If-None-Match':'"etag"','Authorization':'Bearer ignored','Cookie':'test=1',
  'X-Forwarded-Host':'third.example','Referer':'https://third.example/','X-Guide-Origin':'visitor',
}});
assert.equal(good.status,200);
assert.equal(good.headers.get('X-Content-Type-Options'),'nosniff');
assert.equal(good.headers.get('Set-Cookie'),null);
assert.equal(await good.text(),'directory');
const post=await check('/',healthy,{method:'POST'});
assert.equal(post.status,405);
assert.equal(calls,1);
const newer=await check('/laws.html',async()=>new Response('newer guide'));
assert.equal(await newer.text(),'newer guide');
for (const status of [204,304,403,429]) {
  const r=await check('/',async()=>new Response(null,{status}));
  assert.equal(r.status,status);
  assert.equal(r.body,null);
}
const head=await check('/',fail(504),{method:'HEAD'});
assert.equal(head.status,504);
assert.equal(head.body,null);
const redirect = location => async()=>new Response(null,{status:308,headers:{Location:location}});
const fromPublicSite=await check('/laws.html',redirect(publicGuide+'/laws.html'));
assert.equal(fromPublicSite.status,200);
assert.equal(fromPublicSite.headers.get('Location'),null);
assert.equal(fromPublicSite.headers.get('X-Guide-Recovery'),'laws.html');
assert.equal((await check('/',redirect(publicGuide+'/'))).status,502);
const canonical=await check('/index.html',redirect(vercel+'/?tab=a#law'));
assert.equal(canonical.headers.get('Location'),base+'/?tab=a#law');
assert.equal((await check('/',redirect('//third.example/'))).status,502);
console.log('Cloudflare proxy OK. Forwarding, redirects, first visits, timeouts, 404/5xx, reader and PDF passed.');

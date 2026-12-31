// Use a fresh local SQLite file. Never post fixtures to production.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {DatabaseSync} = require('node:sqlite');
const {localWorker} = require('./local-worker.cjs');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'guide-reports-'));
const requests = [];
const mf = localWorker(process.argv[2], request => {
  requests.push(request.url);
  return new Response(null, {status:404});
}, temp);
const origin = 'https://guide.example';
const base = origin + '/corrections';
const law = base + '?law=2025-ab435';
const detail = 'Local check of a date & the editor’s note.';
const link = 'https://example.org/state?source=official&law=435';

async function check() {
  await mf.ready;
  const get = async url => {
    const response = await mf.dispatchFetch(url);
    assert.equal(response.status,200);
    assert.match(response.headers.get('Cache-Control'),/no-store/);
    const text = await response.text();
    assert(!text.includes('fixture-only') && !text.includes(detail) && !text.includes('<script'));
    assert.match(text,/<form [^>]+method="post"/);
    return {text,ticket:text.match(/name="ticket" value="([^"]+)"/)[1]};
  };
  const {text,ticket} = await get(law);
  assert.match(text,/AB 435 \(2025\)/);
  assert.match(text,/When kids can ride without a booster seat/);
  assert(!text.includes('type="email"'));
  assert.match((await get(base+'?law=2027-wage')).text,/2027-wage/);
  assert.match((await get(base+'?law=2024-prop35')).text,/Prop 35/);
  assert.equal((await mf.dispatchFetch(base+'?law=bad-id')).status,404);
  assert.equal((await mf.dispatchFetch(law+'&law=2027-wage')).status,404);
  assert.equal((await mf.dispatchFetch(base,{method:'HEAD'})).body,null);
  const post = (values, url=law, headers={}) => mf.dispatchFetch(url,{
    method:'POST', headers:{Origin:origin,...headers},
    body:new URLSearchParams({ticket,description:detail,source:link,...values}),
  });
  assert.equal((await post({},law,{Origin:'https://elsewhere.example'})).status,403);
  assert.equal((await post({},law,{'Content-Type':'text/plain'})).status,415);
  assert.equal((await post({description:'  '})).status,422);
  assert.equal((await post({description:'a'.repeat(2001)})).status,422);
  assert.equal((await post({description:'a'.repeat(45000)})).status,413);
  const invalid = await post({source:'file:///example',description:'Keep this <note> & $&'});
  assert.equal(invalid.status,422);
  assert.match(await invalid.text(),/Keep this &lt;note&gt; &amp; \$&amp;/);
  for (let i=0;i<2;i++) {
    const result = await post({});
    assert.equal(result.status,200);
    const html = await result.text();
    assert.match(html,/Report received/);
    assert(!html.includes(detail) && !html.includes('example.org'));
  }
  const generic = await get(base);
  assert(!generic.text.includes('AB 435'));
  assert.equal((await post({ticket:generic.ticket,description:'Wrong link on Help',source:''},base)).status,200);
  // Two resubmissions reach the five-per-minute limit without extra records.
  for(let i=0;i<2;i++)assert.equal((await post({})).status,200);
  const limited=await post({});
  assert.equal(limited.status,429);
  assert.equal(limited.headers.get('Retry-After'),'60');
  assert.match(await limited.text(),/Local check of a date &amp;/);
  await get(law);
  assert.deepEqual(requests,[], 'The form must not contact GitHub, Vercel, or a submitted URL.');
}

async function run() {
  try { await check(); } finally { await mf.dispose(); }
  // Check the exact records on disk without introducing any public read endpoint.
  const rows=[];
  for (const file of fs.readdirSync(temp,{recursive:true}).filter(f=>f.endsWith('.sqlite'))) {
    const db = new DatabaseSync(path.join(temp,file),{readOnly:true});
    try {
      if(db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='reports'").get()) {
        rows.push(...db.prepare('SELECT * FROM reports ORDER BY rowid').all());
      }
    } finally { db.close(); }
  }
  assert.equal(rows.length,2);
  assert.equal(rows[0].description,detail);
  assert.equal(rows[0].source_url,link);
  assert.equal(rows[0].page_url,'https://guide.california-laws-to-know.workers.dev/laws/2025-ab435/');
  assert.match(rows[0].entry,/AB 435 \(2025\)/);
  assert.equal(rows[1].entry,'Directory');
  assert.equal(rows[1].source_url,'');
  assert.equal(rows[1].reviewed,0);
  console.log('Private corrections passed. Two local reports saved, one repeat ignored, no external requests.');
}
run().catch(error=>{console.error(error);process.exitCode=1})
  .finally(()=>fs.rmSync(temp,{recursive:true,force:true}));

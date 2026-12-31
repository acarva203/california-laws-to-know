// Run after python3 build.py --vercel. No browser dependencies in CI.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {records}=require('../src/data.json'),catalog=require('../src/coverage.json'),{events}=require('../src/upcoming.json');
const origin='https://guide.california-laws-to-know.workers.dev';
const read=path=>fs.readFileSync('dist/'+path,'utf8');
const escaped=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#x27;');
const paths=new Set(records.map(r=>'/laws/'+r.id.toLowerCase()+'/'));
assert.equal(paths.size,records.length);
const listed=[...read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m=>m[1]);
assert.deepEqual(listed,[origin+'/',...[...paths].sort().map(p=>origin+p)]);
assert(read('robots.txt').includes('Sitemap: '+origin+'/sitemap.xml'));
const reader=read('laws.html');
const form=origin+'/corrections';
assert(reader.includes('href="'+form+'"'));
assert(read('index.html').includes('href="'+form+'"'));
assert(read('404.html').includes('noindex'));
assert.equal(fs.readdirSync('dist/laws').length,records.length);
assert.equal(read('index.html'),fs.readFileSync('index.html','utf8'),'Regenerate the offline build as well.');
for(const r of records){
 const path='/laws/'+r.id.toLowerCase()+'/';
 const html=read(path.slice(1)+'index.html');
 assert(reader.includes('href="'+path+'"'),path);
 const correction='href="'+form+'?law='+r.id.toLowerCase()+'">Report a correction</a>';
 assert(reader.includes(correction),r.id+' missing a text directory correction link');
 assert(html.includes(correction)&&html.slice(html.indexOf('<footer>')).includes(correction),r.id);
 assert(!/noindex|<script|<!--(INDEXING|CONTENT|TITLE|LAYOUT)-->/.test(html),r.id);
 for(const part of ['rel="canonical" href="'+origin+path+'"','<title>'+r.bill+' ('+r.year+')',
   '<h1>'+escaped(r.title)+'</h1>',escaped(r.summary),'href="'+escaped(r.url)+'"',
   'href="/#law/'+r.id+'"','href="/laws.html#topic-'+r.topic+'"','does not provide legal advice']){
   assert(html.includes(part),r.id+' missing '+part);
 }
 for(const e of events.filter(e=>e.id===r.id)){
  assert(html.includes('datetime="'+e.date+'"')&&html.includes(escaped(e.section)),path);
 }
 for(const x of catalog.entries[r.id]||[]){
  const source=catalog.sources[x.ref];
  assert(html.includes('href="'+escaped(source.url))&&html.includes(escaped(source.title)),path);
 }
}
console.log('Permanent pages OK:',paths.size,'unique URLs with source links, correction forms, coverage, calendar, metadata, text index and sitemap.');

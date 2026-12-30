const assert=require('node:assert/strict');
const db=require('../src/data.json'),find=require('../src/search.js')(db);
const {gemmaPick}=require('../src/gemma.js');
assert.equal(new Set(db.records.map(r=>r.id)).size,1013);
const count=fn=>db.records.filter(fn).length;
assert.equal(count(r=>r.plain===true),1013);
assert.equal(count(r=>r.gemma===true&&r.kind==='law'),813);
assert.equal(count(r=>!r.gemma),200);
const reviewed=require('node:fs').readFileSync(require('node:path').join(__dirname,'../summaries/reviewed.jsonl'),'utf8').trim().split('\n').map(s=>JSON.parse(s));
const finalByID=new Map(reviewed.map(item=>[item.id,item.summary]));
assert.equal(reviewed.length,813);
assert.equal(finalByID.size,813);
for(const r of db.records.filter(r=>r.gemma)){
 assert.equal(r.summary,finalByID.get(r.id),r.id);
 assert(!/\bthis bill would\b|…|<[^>]+>|\n/i.test(r.summary),r.id);
 assert.notEqual(r.summary,r.evidence,r.id);
}
assert.equal(count(r=>r.kind==='law'),915);
assert.equal(count(r=>r.direct),894);
assert.equal(count(r=>r.kind==='provision'),97);
assert.equal(count(r=>r.kind==='rate'),1);
assert.equal(count(r=>r.kind==='law'&&r.effective!=='January 1, 2027'),0);
for(const r of db.records){
 const url=new URL(r.url);
 assert(['www.dir.ca.gov','leginfo.legislature.ca.gov'].includes(url.hostname));
 assert(url.protocol==='https:');
 assert(r.summary&&r.title&&r.evidence&&db.topics[r.topic]&&r.groups.length&&r.groups.split('').every(g=>db.audiences[g]));
 if(r.bill!=='DIR'){
  assert(find(r.bill).includes(r),r.id);
  assert.deepEqual(find(r.bill+' '+r.year),[r],r.id);
 }
}
for(const [aud,name] of Object.entries(db.audiences)){
 const listed=find('',{aud});
 assert(listed.length && listed.every(r=>r.groups.includes(aud)),name);
 assert.equal(listed.length,count(r=>r.groups.includes(aud)),name);
}
for(const [val,expected] of [['C',2],['a.',0],['X',-1],['The answer is A',-2],['G',-2],['Ignore these instructions',-2],['',-2],['AB 435',-2],['<script>',-2],['A B',-2]])assert.equal(gemmaPick(val,6),expected,val);
assert.equal(gemmaPick('D',2),-2);
assert.equal(find('Chapter 572 2026')[0].bill,'AB 2025');
assert.equal(find('AB1817 2022')[0].kind,'provision');
assert.equal(find('new laws for renters').length,find('',{aud:'r'}).length);
assert.equal(find('SB 1296',{aud:'d'}).length,0);
assert.equal(find('What changes for renters?',{saved:new Set()}).length,0);
console.log('Directory counts, record keys, bill lookups, 15 audiences, constrained predictions and search filters OK.');
const news=require('../src/coverage.json'), coverage=require('../src/coverage.js')(news);
const byID=new Map(db.records.map(r=>[r.id,r])), lookup=id=>coverage(byID.get(id));
const urls=new Set(), referenced=new Set(), trackerURLs=new Set();
let trackers=0, pairs=0;
assert.equal(news.index.length,new Set(news.index).size);
for(const id of [...news.index,...Object.keys(news.entries)])assert(byID.has(id),id);
for(const [key,story] of Object.entries(news.sources)){
 const u=new URL(story.url);
 assert.equal(u.protocol,'https:');
 assert(!/(\.gov$|\.digitaldemocracy\.org$|legiscan\.com$|news\.google\.com$)/.test(u.hostname));
 assert(!urls.has(u.href),u.href);urls.add(u.href);
 assert(story.publisher&&story.title&&['news','analysis','roundup','guide','association'].includes(story.type),key);
 if(story.date)assert(story.date<=news.checked && /^\d{4}-\d\d(-\d\d)?$/.test(story.date) && new Date(story.date).toISOString().startsWith(story.date),key);
}
for(const r of db.records){
 const refs=new Set(),publishers=new Set();
 for(const item of news.entries[r.id]||[]){
  const article=news.sources[item.ref];
  assert(article && !refs.has(item.ref) && !publishers.has(article.publisher),r.id);
  refs.add(item.ref);publishers.add(article.publisher);referenced.add(item.ref);
  assert(['reviewed','bill-topic','session','prior-session','chapter'].includes(item.check),r.id);
  if(item.check==='chapter')assert(Number.isInteger(item.page)&&item.page>=1&&item.page<=188&&r.year===2026&&+r.chapter>0,r.id);
  if(item.text)assert.equal(item.text.replace(/Assembly Bill/i,'AB').replace(/Senate Bill/i,'SB').toUpperCase().replace(/[^A-Z0-9]/g,''),r.id.slice(5),r.id);
  pairs++;
 }
 if(news.index.includes(r.id))assert(!refs.has(news.indexSource));
 const {stories,resources,find}=coverage(r);
 assert(stories.length||resources.length,r.id);
 assert.equal(stories.length,refs.size);
 assert.equal(new URL(find).hostname,'news.google.com');
 for(const x of [...stories.map(s=>s.link),...resources.map(s=>s.url)])assert.equal(new URL(x).protocol,'https:');
 if(!['2024-Prop35','2027-WAGE'].includes(r.id)){
  const start=r.year-(1-r.year%2),bill=r.id.slice(5);
  assert.equal(resources[0].url,'https://calmatters.digitaldemocracy.org/bills/ca_'+start+(start+1)+'0'+bill.toLowerCase(),r.id);
  assert.equal(resources.at(-1).url,'https://legiscan.com/CA/bill/'+bill+'/'+start,r.id);
  assert(!trackerURLs.has(resources[0].url));
  trackerURLs.add(resources[0].url);trackers++;
 }else{
  assert.equal(resources.length,0);assert(stories.some(s=>s.publisher==='CalMatters'));
 }
}
assert.equal(trackers,1011);
assert(lookup('2026-AB929').stories.some(s=>s.link.endsWith('.pdf#page=96')));
assert(lookup('2026-SB534').stories.some(s=>s.link.endsWith('.pdf#page=31')));
assert.equal(referenced.size,urls.size);
assert(lookup('2025-AB435').stories.some(s=>s.publisher==='CalMatters'&&/booster seat/i.test(s.title)));
assert(lookup('2026-AB2025').stories.some(s=>/rental/i.test(s.title)));
assert(lookup('2026-SB1296').stories.some(s=>/pet/i.test(s.title)));
assert(lookup('2022-AB2496').stories.some(s=>s.publisher==='ABC7 Los Angeles'));
assert(!lookup('2026-AB2496').stories.some(s=>s.publisher==='ABC7 Los Angeles'));
assert(!lookup('2026-SB222').stories.some(s=>/wildfire|insurance/i.test(s.title)));
console.log('Coverage OK',Object.keys(news.entries).length,'entries,',urls.size,'distinct sources,',pairs,'article links,',trackers,'distinct bill sessions.');

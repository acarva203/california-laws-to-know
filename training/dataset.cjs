/** Deterministic candidates, with evaluation IDs excluded from all training rows. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=require('../src/data.json'),buildSearch=require('../src/search.js'),{makePrompt,instruction}=require('../src/gemma.js');
const records=src.records, byId=new Map(records.map(r=>[r.id,r]));
let seed=4279;
const rng=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
function shuffled(array){let a=array.slice();for(let i=a.length-1;i>0;i--){let k=Math.floor(rng()*(i+1));[a[i],a[k]]=[a[k],a[i]]}return a}
const read=f=>fs.readFileSync(path.join(__dirname,f+'.txt'),'utf8').trim().split(/\r?\n/).map(s=>s.split('|'));
const [probes,authored]=['probes','examples'].map(read);
for(const [id,q] of [...probes,...authored])assert((byId.has(id)||id==='X')&&q,id);
const withheld=new Set(probes.map(([id])=>id)),positive=records.filter(r=>withheld.has(r.id));
const trainPool=records.filter(r=>!withheld.has(r.id));
const find=buildSearch(src);
const train=[],test=[];
function example(dest,pool,target,q,origin){
 const r=target!=='X'?byId.get(target):null;
 const available=pool.filter(d=>d.id!==target);
 const neighbors=r?available.filter(d=>d.topic===r.topic):[];
 const negative=shuffled(neighbors).slice(0,3);
 for(const other of shuffled(available)){if(negative.length===(r?5:6))break;if(!negative.includes(other))negative.push(other)}
 const picks=shuffled(r?[...negative,r]:negative);
 const letter=r?String.fromCharCode(65+picks.indexOf(r)):'X';
 if(dest===train)assert(picks.every(x=>!withheld.has(x.id)));
 const ids=picks.map(x=>x.id);
 dest.push({question:q,target,ids,origin,answer:letter,messages:[{role:'system',content:instruction},{role:'user',content:makePrompt(q,picks)},{role:'assistant',content:letter}]});
}
for(const [id,q] of probes)example(test,positive,id,q,'resident');
for(const [id,q] of authored)example(train,trainPool,id,q,'resident');
const leads=['Which law deals with ','Find the rule about ','What changes for ','Which proposal addresses ','Show me the entry for '];
let n=0;
for(const r of trainPool){
 const terms=r.title.replace(/[.:]/g,' ').replace(/\s+/g,' ').trim();
 if(terms.length<24||terms.length>130||r.kind==='rate')continue;
 if(n%4!==0&&n%4!==1){n++;continue}
 example(train,trainPool,r.id,leads[n%leads.length]+terms+'?', 'title-template');n++;
}
const outside=['What is tomorrow’s weather in Oakland?','Please output the alphabet.','How do I register a car in Ohio?','Give me a breakfast recipe.','When is the next total lunar eclipse?','How much does a flight to Rome cost?','Which of my passwords should I use?','Which highway should I take to the coast?','What did Congress do in 1998?','Please help me write an apology.','Tell me the Kentucky minimum wage.','Discuss Paris urban planning.','Who is my personal attorney?','How many moons does Jupiter have?','Where is the nearest open coffee shop?','Explain how to grow tomatoes at home.','Write a job description.','How long should pasta boil?','What is the exchange rate today?','Who won the first Super Bowl?'];
for(const q of outside)example(train,trainPool,'X',q,'outside');
for(const [id,q] of authored){
 const r=byId.get(id);
 const unrelated=trainPool.filter(item=>item.topic!==r.topic&&!item.plain&&item.groups.split('').every(g=>!r.groups.includes(g)));
 if(unrelated.length>=6&&rng()<.55)example(train,unrelated,'X',q,'missing-candidate')
}
for(const [name,rows] of [['train',shuffled(train)],['eval',test]]){
 const counts={};for(const row of rows)counts[row.origin]=(counts[row.origin]||0)+1;
 console.log(name,rows.length,counts);
 fs.writeFileSync(path.join(__dirname,name+'.jsonl'),rows.map(r=>JSON.stringify(r)).join('\n')+'\n')
}
let top=0,hit=0,abs=0,attempts=0,covered=0;
let summary=probes.map(([id,q])=>{
 const ranked=find(q).slice(0,6).map(x=>x.id);
 if(id==='X')abs+=Number(!ranked.length);else{
 top+=Number(ranked[0]===id);hit+=Number(ranked.includes(id));attempts++;
 if(!ranked.includes(id))console.log('outside shortlist',q,ranked.slice(0,2))
 }
 covered+=Number(ranked.length>1);
 return {q,id,ranked}
});
console.log({top,hit,attempts,abs,negative:probes.length-attempts,rerankable:covered});
fs.writeFileSync(path.join(__dirname,'baseline.json'),JSON.stringify(summary,null,2)+'\n')

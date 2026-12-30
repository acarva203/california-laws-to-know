const find=require('../src/search.js')(require('../src/data.json')),fs=require('fs');
let first=0,within=0,total=0,rejected=0,outside=0;
for(const line of fs.readFileSync(__dirname+'/fresh.txt','utf8').trim().split(/\r?\n/)){
 const [gold,q]=line.split('|'),ranked=find(q).slice(0,6).map(r=>r.id);
 if(gold==='X'){outside++;rejected+=Number(!ranked.length)}
 else{total++;first+=Number(ranked[0]===gold);within+=Number(ranked.includes(gold))}
 if((ranked[0]||'X')!==gold)console.log({gold,q,ranked});
}
console.log({first,within,total,rejected,outside});

'use strict';
// Use the official session identifier. Two different sessions can pass the same bill number.
function buildCoverage(catalog){
 const index=new Set(catalog.index);
 const fragment=(url,word)=>word?url+'#:~:text='+encodeURIComponent(word).replace(/-/g,'%2D'):url;
 const typeName={news:'Reporting',analysis:'Analysis',guide:'Guide',roundup:'Roundup',association:'Association guide'};
 const format=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
 const month=new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
 const entries=new Map();
 function lookup(r){
  if(entries.has(r.id))return entries.get(r.id);
  const stories=(catalog.entries[r.id]||[]).map(match=>{
   const source=catalog.sources[match.ref];
   const info=[source.publisher];
   if(source.date)info.push((source.date.length===7?month:format).format(new Date(source.date)));
   if(match.page)info.push('PDF page '+match.page);
   info.push(typeName[source.type]);
   if(match.earlier)info.push(r.id==='2024-Prop35'?'Before the vote':'Earlier proposal');
   return {...source,link:match.page?source.url+'#page='+match.page:fragment(source.url,match.text),info:info.join(' · '),earlier:!!match.earlier};
  });
  const bill=new URL(r.url).searchParams.get('bill_id');
  const resources=[];
  if(bill){
   resources.push({label:'CalMatters tracker',url:'https://calmatters.digitaldemocracy.org/bills/ca_'+bill.toLowerCase()});
   if(index.has(r.id))resources.push({label:'California Today index',url:fragment(catalog.sources[catalog.indexSource].url,r.bill)});
   resources.push({label:'LegiScan tracker',url:'https://legiscan.com/CA/bill/'+bill.slice(9)+'/'+bill.slice(0,4)});
  }
  // This query is derived from public record fields only.
  const query=bill?'California "'+r.bill+'" '+r.year+' '+r.official.split(/[.,:]/)[0].split(' ').slice(0,4).join(' '):
   r.kind==='rate'?'California minimum wage 2027':'California Proposition 35 Medi-Cal 2024';
  const find='https://news.google.com/search?q='+encodeURIComponent(query)+'&hl=en-US&gl=US&ceid=US:en';
  const info={stories,resources,find};
  entries.set(r.id,info);
  return info;
 }
 return lookup;
}
if(typeof module!=='undefined'&&module.exports)module.exports=buildCoverage;

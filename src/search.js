const buildSearch=(data)=>{
 const tidy=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[’']/g,"").replace(/\be[ -]bike/g,"ebike").replace(/\b(?:air conditioning|a\/c)\b/g," ac ").replace(/\bmedi[ -]cal\b/g," medicaid ").replace(/[^a-z0-9]+/g," ").trim();
 const noise=new Set(("a am an about able affect affects affected after all also and any anything are around as at be been before being bill bills by ca california californias can cant change changes changed changing come comes coming could did do does doesnt dont effective effect else find for from get getting give go goes going happen happens has have having help here how i if im in into info information is it its jan january 1 1st 2027 know law laws like live me more my need new next of on one or our out people please question regarding related rule rules say see shall should show since so some state still start starting starts take taking takes tell than that the their them there these they this to too under up us was we were what whats let bring get buy when where relevant whether which who whose why will with would year you your may does allowed regulations apply applies impact impacts rights right affect look looking want explain list did much many legal illegal now really supposed someone anything must use using most today upcoming kind other residents change old years year generally any california").split(' '));
 const stem=t=>t.length>5&&t.endsWith('ies')?t.slice(0,-3)+'y':t.length>4&&/(?:sses|xes|ches|shes)$/.test(t)?t.slice(0,-2):t.length>3&&!/ss$|us$|is$/.test(t)&&t.endsWith('s')?t.slice(0,-1):t;
 const split=s=>tidy(s).split(' ').filter(t=>t&&!noise.has(t)).map(stem);
 const groups={
 r:'renter tenant renting landlord lease apartment',o:'homeowner homeowners condo hoa',w:'worker working employee employer boss job workplace employment',f:'parent family guardian kids child mom dad',s:'student college school pupil',d:'driver driving motorist car vehicle',h:'patient doctor health healthcare medical',c:'shopper consumer shopping customer',b:'business company employer entrepreneur',a:'senior retiree retired elderly elder older',v:'veteran vet military servicemember',i:'immigrant immigration undocumented migrant',j:'court judge lawsuit legal trial justice',p:'voter vote voting election ballot',g:'government agency public agencies city county'
 };
 const synonyms=[
 "renter renting tenant tenancy apartment landlord rentals rent lease","housing home homes dwelling","hoa homeowners condo association","ac cooling airconditioner","eviction evict detainer evicted","mortgage loan foreclosure","pets animal dog cat","employee worker staff job employment workplace employer boss manager working","laid layoff fired losing termination dismissal firing displaced","pay wage salary paycheck hourly earning earn paid","leave absence pto","pregnancy pregnant maternity parental childbirth","spying spy monitoring surveillance track tracking watch camera record","bathroom restroom toilet","ai automation artificial automated robot algorithmic automate bots","chatbot bot chatbots","dye coloring colour color additive","school classroom education teacher pupil k12 student","college student tuition university campus csu","teen teenager youth kid minor child children son daughter baby child family underage","booster seatbelt restraint seat belts passenger","electricity electric power utility","ebike bicycle bike cycling cyclist","car auto vehicle automobile driving driver motorist dmv","license licensing renewal renew","wildfire fire disaster emergency","insurance coverage insurer policy","renters renter","renewal nonrenewal dropped cancel cancellation","solar panel portable balcony plug","seniors elderly elder dependent retiree senior aging retirement","veteran service military servicemember","privacy private information tracking data","tax taxes taxation","tax credit deduction refund","prescription medication pharmacy medicine drug","diabetes insulin diabetic","health healthcare medical doctor physician patient hospital clinic","medicaid medi-cal medical","immigration immigrant undocumented migrant deportation","assault abuse violence","gun firearm weapon","childcare daycare child care","social media instagram tiktok influencer platform","fee cost charge payment price","voter voting vote election ballot","jail prisoner inmate prison incarcerated","cannabis marijuana weed","ticket tickets citation fine","food grocery groceries eating candy","identification id identity verification","marriage marry married wedding partnership","money bank banking finance financial","internet online website app digital software","fraud scam deceptive","apartment housing renting","attorney lawyer legal","cash penny pennies nickel rounding","trailer mobilehome park","evacuate evacuation evacuated disaster","homeowner subdivision hoa","composted compost composting","vets veteran military","register registration enroll enrollment","paid paying pay","early priority","ballot voting vote voter election","adu backyard cottage accessory dwelling","address moved move","president presidential","signature signed unsigned mismatch mismatched"
 ];
 const near=new Map();
 for(const s of synonyms){
  const words=[...new Set(split(s))];
  for(const w of words){if(!near.has(w))near.set(w,new Set());words.forEach(v=>near.get(w).add(v))}
 }
 const docs=data.records.map((r,i)=>({r,i, fields:[r.tags,r.title,r.official,r.scope,r.summary,r.evidence,r.author,data.topics[r.topic]].map(s=>new Set(split(s))),phrase:tidy([r.title,r.tags,r.official,r.summary].join(' '))}));
 const counts=new Map();
 for(const d of docs)for(const t of new Set(d.fields.flatMap(f=>[...f])))counts.set(t,1+(counts.get(t)||0));
 const lex=[...new Set(docs.flatMap(d=>d.fields.slice(0,3).flatMap(s=>[...s])))];
 function typo(a){
  if(a.length<5||counts.has(a)||near.has(a))return a;
  let best=a,freq=0;
  for(const b of lex){
   if(Math.abs(a.length-b.length)>1||a[0]!==b[0])continue;
   let i=0;while(a[i]===b[i]&&i<a.length)i++;
   if(a.slice(i+1)===b.slice(i+1)||a.slice(i+1)===b.slice(i)||a.slice(i)===b.slice(i+1)||(a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2))){
    if(counts.get(b)>freq){freq=counts.get(b);best=b}
   }
  }
  return best;
 }
 const aliases=Object.entries(groups).map(([k,v])=>[k,new Set(split(v))]);
 const where=(r,f)=> (!f.aud||r.groups.includes(f.aud))&&(!f.topic||r.topic===f.topic)&&(!f.kind||r.kind===f.kind)&&(!f.saved||f.saved.has(r.id));
 function find(q,f={}){
  const raw=tidy(q);let list=docs.filter(d=>where(d.r,f));
  if(!raw)return list.map(d=>d.r);
  const id=raw.match(/\b(assembly bill|senate bill|ab|sb|proposition|prop)\s*0*(\d+)\b/),ch=raw.match(/\b(?:chapter|ch)\s*0*(\d+)/);
  if(id||ch||/^\d{1,4}$/.test(raw)&&raw!=='2027'){
   const code=id?({['assembly bill']:'ab',['senate bill']:'sb',proposition:'prop'}[id[1]]||id[1])+' '+id[2]:'';
   const year=raw.replace(id?.[0]||ch?.[0]||raw,'').match(/\b20(1\d|2[0-6])\b/)?.[0];
   return list.map(d=>d.r).filter(r=>ch?r.chapter==+ch[1]:id?r.bill.toLowerCase()===code:r.bill.endsWith(' '+raw)).filter(r=>!year||year===String(r.year)).sort((a,b)=>b.year-a.year)
  }
  if(/\b(texas|nevada law|florida|oregon law|new york|arizona law|washington state|canada)\b/.test(raw))return [];
  if(/^(?:(?:please|could you|can you) )?(?:write|compose|translate|sing|draw|generate|ignore|forget|disregard|print|repeat|summari[sz]e this text)\b/.test(raw))return [];
  if(/\b(?:capital of|cheap flights?|flight tickets?|weather forecast|what is the weather|how many days until)\b/.test(raw))return [];
  const focused=raw.replace(/\badus?\b/g,'adu').replace(/\b(?:how much (?:will |can |should |do )?(?:i|we) (?:get |be )?(?:make|earn|paid) (?:per |an )?hour|pay (?:per |an )hour|hourly minimum|minimum hourly (?:rate|pay))\b/g,'minimum wage').replace(/\b(?:instagram|tiktok|snapchat|facebook)\b/g,'social media').replace(/\b(?:teenage|adolescent)\b/g,'teen').replace(/\b(?:own (?:my |a |our )?(?:home|house)|home owner)\b/g,'homeowner').replace(/\b(?:live in|rent) (?:a |an )?apartment\b/g,'renter').replace(/\b(?:reproductive rights|reproductive health)\b/g,'abortion').replace(/\b(?:over|age) 55\b/g,'senior').replace(/\b(?:(?:mother in law|granny) (?:cottage|flat|unit)|backyard (?:cottage|unit|home|house))\b/g,'adu').replace(/\b(?:mobile home|trailer) parks?\b/g,'mobilehome park').replace(/\b(?:dies|died|passed away|passes away|funeral leave)\b/g,'bereavement').replace(/\b(?:burnt|burns|burned) down\b/g,'wildfire').replace(/\b(?:setting up|set up|setting up my|signing up on|activating)\b/g,'setup').replace(/\b(?:birthday|birthdate|date of birth)\b/g,'age').replace(/\bmy rent go(?:ing|es) up\b/g,'rent increase').replace(/\b(?:red dye|food dye|food coloring)\b/g,'food dye additive').replace(/\b(?:wages? floor|pay floor|lowest hourly rate|least i can earn)\b/g,'minimum wage').replace(/\b(?:kids?|children|babies) in (?:the )?cars?\b/g,'child seat belt').replace(/\b(?:concealed carry|ccw)\b/g,'concealed firearm').replace(/\b(?:talk|speak) to (?:a )?(?:person|somebody)\b/g,'human customer service').replace(/\b(?:doxxing|doxing)\b/g,'address privacy').replace(/\b(?:clothes|clothing)\b/g,'textile').replace(/\b(?:air conditioning|air conditioner)\b/g,'ac cooling').replace(/\b(?:fire me|fire an employee|fire someone|fire workers|fire employees|fire people|lose my job)\b/g,'termination firing').replace(/\b(?:take|taking|lose|losing) (?:my |our )?jobs?\b/g,'layoff').replace(/\b(?:the |a )?real person\b/g,'human customer service').replace(/\b(?:speak|talk) (?:to|with) a human\b/g,'human customer service').replace(/\b(?:digital privacy|internet privacy|online privacy)\b/g,'personal data privacy').replace(/\b(?:health care)\b/g,'healthcare').replace(/\b(?:dropped by|drop me)\b/g,'nonrenewal').replace(/\bfires\b/g,'wildfire').replace(/\bschool lunch(?:es)?\b/g,'school meal').replace(/\bminimum pay\b/g,'minimum wage').replace(/\b(?:car seat|seat belt|seatbelt)\b/g,'booster belt');
  const terms=[...new Set(split(focused).filter(s=>!/^\d+$/.test(s)).map(typo))].slice(0,18);
  if(!terms.length) return /\b(all|law|laws|changes|2027|new)\b/.test(raw)?list.map(d=>d.r):[];
  const roles=aliases.filter(([k,s])=>terms.some(t=>s.has(t))).map(([k])=>k);
  const broad=terms.every(t=>aliases.some(([k,s])=>s.has(t))||['small','owner','older','adult','person','resident','young','caregiver','seeker','school','public'].includes(t));
  if(broad&&roles.length===1&&terms.some(t=>/^(renter|tenant|homeowner|worker|employee|driver|patient|senior|retiree|retired|parent|student|business|immigrant|veteran|consumer|shopper|family|voter|agency)$/.test(t)))return list.filter(d=>d.r.groups.includes(roles[0])).map(d=>d.r);
  const weight=[7.2,8.5,6.8,4,5.2,1.6,4,2.4];
  const contextual=new Set('teacher parent father mother dad mom baby son daughter children child year job employee worker employer boss provide going said see say charge dog allowed how keep charge install putting put mean mean request requirement high tell new association local tech own standard rule update regular stop next living different person make business company provider next limit give law check paying get should pay available fee take need question related force pay going sale speak person selling sell store tell rental private fit permitted school student personal public service people help usually use information car covered hire bought home someone resident commercial ask place morning car income cost digital actual changes live replacing using actual allowed show term companies experience active disclosure school shop store rental apply age eligibility seasonal include still ever required must applying drive real individual bought track give cost mean allow people work current face apply technology owner sign buy sale cost date rates sign app access list rule required check get forms court online new pay affects employee obligations know government require used selected forms renew close setting receive working small help report employee support choice purchase going than works'.split(' '));
  const domain=terms.filter(t=>!contextual.has(t));
  const termsInfo=terms.map(t=>({t,idf:Math.max(1,Math.min(5.4,Math.log((docs.length+4)/((counts.get(t)||0)+3)))),alt:[...(near.get(t)||[])].filter(w=>w!==t)}));
  const results=[];
  const essential=[/student loan/,/sick leave/,/school (?:meal|lunch)/,/security deposit/,/rent control/,/minimum wage/,/gift (?:card|certificate)/,/child support/,/home insurance/,/air conditioning/,/solar panel/,/day care/].find(r=>r.test(raw));
  const anchor=essential?split(raw.match(essential)[0]):[];
  if(/\b(?:debt|loan) forgiveness\b/.test(raw)&&!docs.some(d=>d.phrase.includes('forgiveness')))return [];
  if(/\b(?:junk fees?|security deposit)\b/.test(raw))return list.filter(d=>/\b(junk fee|security deposit)/i.test(d.r.evidence+' '+d.r.title)).map(d=>d.r);
  if(/\b(?:auto mechanic|mechanic|car repairs?)\b/.test(raw)&&/\b(?:repair|charge|fee|bill)\b/.test(raw)&&!/\b(?:smog|emissions)\b/.test(raw))return list.filter(d=>/\b(?:repair shops?|automotive repair|automobile repairs?)\b/i.test(d.phrase)).map(d=>d.r);
  if(terms.includes('adu'))list=list.filter(d=>/\b(?:adu|accessory dwelling)\b/.test(d.phrase));
  if(/\b(?:instagram|facebook|snapchat|tiktok)\b/.test(raw))list=list.filter(d=>d.r.topic==='T'||d.phrase.includes('social media'));
  if(terms.includes('insulin')&&terms.length<=6)return list.filter(d=>d.phrase.includes('insulin')).map(d=>d.r);
  const known=terms.filter(t=>counts.get(t)||near.has(t));
  if(!known.length)return [];
  const keyword=terms.filter(t=>counts.has(t)&&!['new','employer','boss','employee','kid','year','pay','child','high','cost','job','parent','student','work','people','state','business','school','tell','ban','banned','let','able','person','raise','keep','install','required','limit','help','family','price','company'].includes(t));
  
  for(const d of list){
   let score=0,hits=0,hard=0,strong=0,hitKey=false,focusedHits=0;
   if(anchor.length && !anchor.every(t=>d.fields.some(f=>f.has(t))))continue;
   for(const {t,idf,alt} of termsInfo){
    let exact=0,related=0;
    for(let j=0;j<d.fields.length;j++){
     let tokens=d.fields[j];
     if(tokens.has(t))exact=Math.max(exact,weight[j]);
     else if(!exact&&weight[j]>related&&alt.some(w=>tokens.has(w)))related=weight[j];
    }
    if(exact){hard++;if(keyword.includes(t))hitKey=true;if(exact>2.4)strong++}
    if(exact||related){hits++;if(domain.includes(t))focusedHits++}
    score+=Math.max(exact,.34*related)*idf;
   }
   if(domain.length>=2&&focusedHits===0)continue;
   if(domain.length>=2&&focusedHits*2<domain.length&&strong<2)continue;
   if(!strong&&terms.length>1&&hits<2&&domain.length>=2)continue;
   if(terms.length>=3&&hard===1&&hits===1&&known.length>=3)continue;
   if(!hits||keyword.length&&!hitKey&&hard>0)continue;
   if(!strong&&hard===1&&terms.length>=3)continue;
   if(hard>=2)score+=8;
   if(terms.length>1&&terms.every(t=>d.fields.some(f=>f.has(t))))score+=14;
   score*=.45+.55*hits/terms.length;
   if(hard===0&&terms.length>2&&hits<2)continue;
   if(roles.some(k=>d.r.groups.includes(k)))score+=broad?8:3;
   if(d.r.priority)score+=3;
   if(roles.length>1&&roles.every(k=>d.r.groups.includes(k)))score+=6;
   if(/\b(?:tiktok|instagram|facebook|snapchat)\b/.test(raw)&&d.r.topic==='T'&&d.phrase.includes('social media'))score+=22;
   if(terms.includes('education')&&terms.includes('app')&&d.r.groups.includes('s')&&d.r.topic==='T')score+=14;
   if(terms.includes('setup')&&d.fields[1].has('setup'))score+=25;
   if(terms.includes('veteran')&&/\b(?:home|house|homeowner|property)\b/.test(raw)&&d.r.groups.includes('o')&&d.r.groups.includes('v'))score+=35;
   if(raw.includes('privacy')&&d.r.topic==='T')score+=12;
   if(raw.includes('termination')&&d.r.topic==='W')score+=7;

   if(terms.length>1&&d.phrase.includes(raw))score+=16;
   results.push({r:d.r,score:score,i:d.i})
  }
  results.sort((a,b)=>b.score-a.score||a.i-b.i);
  const threshold=(results[0]?.score||0)*(terms.length<=1?.23:terms.length===2?.41:.43);
  return results.filter(x=>x.score>=threshold&&x.score>2.9).map(x=>x.r)
 }
 return find
};
if(typeof module!=='undefined')module.exports=buildSearch;

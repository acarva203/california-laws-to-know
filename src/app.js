'use strict';
const $=id=>document.getElementById(id), all=(sel,root=document)=>[...root.querySelectorAll(sel)];
const data=JSON.parse($('data').textContent), {audiences,records,topics}=data, byId=new Map(records.map(r=>[r.id,r]));
const lawIcons=JSON.parse($('lawIcons').textContent);
const audienceIcons=JSON.parse($('audienceIcons').textContent);
const iconPaths={
bookmark:'M6 21V4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4Z',
x:'M5 5L19 19M5 19 19 5',
down:'M6 9l6 6 6-6',
left:'M15 5l-7 7 7 7',
right:'M9 5l7 7-7 7',
link:'M14 4h6v6m0-6L10 14M10 5H5q-1 0-1 1v13q0 1 1 1h13q1 0 1-1v-5',
};
function ic(name,cl=''){return '<svg class="ico '+cl+'" aria-hidden="true" focusable="false" viewBox="0 0 24 24"><path d="'+iconPaths[name]+'"/></svg>'}
const esc=v=>String(v).replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const count=n=>n.toLocaleString('en-US');
all('[data-icon]').forEach(b=>b.insertAdjacentHTML('afterbegin',ic(b.dataset.icon)));
all('[data-lucide]').forEach(b=>b.insertAdjacentHTML('afterbegin',glyph(b.dataset.lucide)));
$('saved').setAttribute('aria-label','View saved changes');
$('sources').setAttribute('aria-label','Sources and scope');
// Show only the most recently pointed-to or keyboard-focused label.
const menu=document.querySelector('header nav');
function showMenuLabel(item){
 menu.querySelector('.showLabel')?.classList.remove('showLabel');
 item?.classList.add('showLabel');
}
for(const item of menu.children){
 item.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')showMenuLabel(item)});
 item.addEventListener('focus',()=>{if(item.matches(':focus-visible'))showMenuLabel(item)});
 for(const event of ['pointerleave','blur','click'])item.addEventListener(event,()=>item.classList.remove('showLabel'));
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')showMenuLabel(null)});
all('.select').forEach(h=>h.insertAdjacentHTML('beforeend','<span class="measure" aria-hidden="true"></span>'+ic('down')));
Object.entries(topics).sort((a,b)=>a[1].localeCompare(b[1])).forEach(([k,v])=>$('topic').add(new Option(v,k)));
function glyph(name,cl=''){
 return '<svg class="ico '+cl+'" aria-hidden="true" focusable="false" viewBox="0 0 24 24"><use href="#subject-'+esc(name)+'"/></svg>';
}
const setScope=(id,txt)=>'<button class="audBtn" data-aud="'+id+'" aria-pressed="false">'+glyph(audienceIcons[txt],'audIcon')+'<span>'+esc(txt)+'</span></button>';
$('groups').innerHTML=setScope('','Everyone')+Object.entries(audiences).map(([k,v])=>setScope(k,v)).join('');
$('moreAud').textContent='All groups';
$('moreAud').setAttribute('aria-expanded','false');
// Keep the original storage key so existing bookmarks survive the rename.
const search=buildSearch(data),per=12,storageKey='golden-state-guide-2027-saved-v1';
let marks=new Set(),persist=true;
try{marks=new Set(JSON.parse(localStorage.getItem(storageKey)||'[]').filter(id=>byId.has(id)))}catch{persist=false}
let state={q:'',aud:'',topic:'',kind:'',order:'',page:1,book:false},results=[], toastTimer, loadController, rankController, engine=null, size='', mode='off', selected=null;
function toast(s){$('toast').textContent=s;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2400)}
function updateMarks(){
 $('nSaved').textContent=marks.size;
 all('[data-save]').forEach(b=>{
  let saved=marks.has(b.dataset.save),r=byId.get(b.dataset.save);b.setAttribute('aria-pressed',saved);b.title=saved?'Remove from saved':'Save for later';b.setAttribute('aria-label',(saved?'Unsave ':'Save ')+r.bill+' '+r.title);
  if(b.classList.contains('light'))b.innerHTML=ic('bookmark')+(saved?'Saved':'Save')
 })
}
function save(id){
 const active=marks.has(id);if(active)marks.delete(id);else marks.add(id);
 try{localStorage.setItem(storageKey,JSON.stringify([...marks]))}catch{persist=false}
 if(state.book)render();else updateMarks();
 if(!$('detail').open)toast((active?'Removed from saved':'Saved')+(persist?'':' for this tab only'));
}
function show(d){$('toast').hidden=true;d.showModal();d.scrollTop=0;d.querySelector('[data-close]').focus({preventScroll:true})}
function label(r){return r.kind==='law'?'New law':r.kind==='rate'?'Rate update':'Earlier law'}
function meta(r){
 const icon=glyph(lawIcons[r.id],'lawIcon');
 return '<div class="meta"><span class="bill">'+icon+esc(r.bill)+'</span><span class="subject">'+esc(topics[r.topic])+'</span><span class="mode">'+label(r)+(r.kind==='provision'?' · '+r.year:'')+'</span></div>'
}
const tabLink=(url,txt)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(txt)+'</a>';
const reporting=JSON.parse($('reporting').textContent), coverage=buildCoverage(reporting);
const linked=Object.values(reporting.entries), publishers=new Set(Object.values(reporting.sources).map(x=>x.publisher));
const hasReporting=s=>s.type==='news'||s.type==='roundup';
const coveredBy=test=>count(linked.filter(refs=>refs.some(x=>test(reporting.sources[x.ref]))).length);
$('coverageCount').textContent=count(linked.length)+' of '+count(records.length)+' changes link to reporting, analysis or guides from '+publishers.size+' publishers. '+coveredBy(hasReporting)+' have news coverage, including '+coveredBy(s=>s.publisher==='CalMatters'&&hasReporting(s))+' with CalMatters reporting. Some stories cover several laws.';
const shortName={
 'WilmerHale via Legal 500':'Legal 500','League of California Cities':'Cal Cities report','Environmental Science Associates':'ESA',
 'The San Joaquin Valley Sun':'San Joaquin Valley Sun',
 'The Source on Healthcare Price & Competition':'The Source','Government Technology':'GovTech','San Francisco Chronicle':'SF Chronicle','Los Angeles Times':'LA Times',
 'California Consortium for Independent Study':'CCIS guide','California State Association of Counties':'CSAC guide',
 'California School Boards Association':'CSBA guide','Academy of Managed Care Pharmacy':'AMCP guide',
 'Automobile Club of Southern California':'AAA guide','UC Berkeley Terner Center':'Terner Center',
 'Mortgage Professional America':'MPA','Courthouse News Service':'Courthouse News'
};
// Keep the current search, page and filters open. Only the public law ID travels.
function correctionLink(r){
 const url=new URL($('reportCorrection').href);
 url.searchParams.set('law',r.id.toLowerCase());
 return '<a class="correction" href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">Report a correction<span class="sr"> for '+esc(r.bill)+' ('+r.year+'), opens in a new tab</span></a>';
}
function coverageLine(r){
 const {stories,resources,find}=coverage(r);
 let links=[];
 if(stories.length){
  links=stories.slice(0,2).map(s=>{
   const desc=s.info+' — '+s.title;
   return '<a class="story" target="_blank" rel="noopener noreferrer" title="'+esc(desc)+'" aria-label="'+esc(desc)+'" href="'+esc(s.link)+'">'+esc(shortName[s.publisher]||s.publisher)+(s.earlier?(r.id==='2024-Prop35'?' (before vote)':' (proposal)'):'')+'</a>';
  });
  if(stories.length===1&&resources.length&&stories[0].publisher!=='CalMatters')links.push(tabLink(resources[0].url,resources[0].label));
  if(stories.length>2)links.push('<button data-coverage="'+r.id+'" aria-label="See all '+stories.length+' sources for '+esc(r.bill)+'">'+(stories.length-2)+' more</button>');
 }else{
  links=resources.slice(0,2).map(t=>tabLink(t.url,t.label));
  links.push(tabLink(find,'Find news'));
 }
 const label=!stories.length?'Bill info':stories.some(hasReporting)?'Coverage':stories.every(s=>s.type==='analysis')?'Analysis':(stories.length>1?'Guides':'Guide');
 return '<div class="coverageLine"><span>'+label+'</span>'+links.join('')+correctionLink(r)+'</div>';
}
function coverageDetail(r){
 const {stories,resources,find}=coverage(r);
 const items=stories.map(s=>'<li><div class="small">'+esc(s.info)+'</div>'+tabLink(s.link,s.title)+'</li>').join('');
 const related=resources.map(t=>tabLink(t.url,t.label));
 related.push(tabLink(find,'Find news'));
 return '<section class="coverageDetail" aria-labelledby="coverageTitle"><h3 tabindex="-1" id="coverageTitle">Coverage and guides</h3>'+
 (items?'<ul>'+items+'</ul>':'<p class="small">No article linked yet.</p>')+
 (stories.some(s=>s.earlier)?'<p class="small">Earlier coverage may describe a draft. Check the official text for what passed.</p>':'')+
 '<div class="resources small">'+related.join('')+'</div></section>';
}
// A URL can identify a public record. Search text, filters and bookmarks stay local.
const hosted=location.protocol==='https:'||location.protocol==='http:';
if(hosted)$('textVersion').href='/laws.html';
const lawHash=id=>'#law/'+id;
const lawPath=id=>'/laws/'+id.toLowerCase()+'/';
// Only reviewed provisions belong here. A date mentioned in a digest may
// refer to a proposal, a different law or a condition that has not been met.
const calendar=JSON.parse($('dates').textContent);
calendar.events.sort((a,b)=>a.date.localeCompare(b.date));
const californiaDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'});
const dateLabel=new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'});
const dateText=iso=>dateLabel.format(new Date(iso+'T00:00:00Z'));
const eventTime=item=>'<time datetime="'+item.date+'">'+item.type+' '+dateText(item.date)+'</time>';
let lastDay='';
function renderCalendar(){
 const today=lastDay=californiaDay.format(new Date());
 // Add civil days in UTC to the California date, including today as day one.
 const end=new Date(today+'T00:00:00Z');
 end.setUTCDate(end.getUTCDate()+90);
 const cutoff=end.toISOString().slice(0,10);
 const ids=new Set(results.map(r=>r.id));
 const upcoming=calendar.events.filter(e=>e.date>=today&&ids.has(e.id));
 const allDates=$('dateRange').value==='all';
 const items=allDates?upcoming:upcoming.filter(e=>e.date<cutoff);
 const eventCount=n=>count(n)+(n===1?' event':' events');
 $('dateCount').textContent=items.length
  ? (allDates?eventCount(items.length):count(items.length)+' in the next 90 days')
  : (upcoming.length?eventCount(upcoming.length)+' later':'None listed');
 let note='Selected dates and deadlines · Checked '+dateText(calendar.checked);
 if(!items.length){
  note=upcoming.length?'No matching dates in the next 90 days. Choose “All upcoming dates” to see changes from '+dateText(upcoming[0].date)+'.':
   results.length<records.length?'No upcoming dates listed for these results. Try a different filter.':'No later dates are listed yet. Browse the January 1 guide below.';
 }
 $('dateNote').textContent=note;
 $('calendar').innerHTML=items.map(e=>'<li><button type="button" data-event="'+e.id+'" aria-haspopup="dialog">'+
  eventTime(e)+'<span class="eventText">'+esc(e.text)+'</span><span class="eventBill">'+esc(byId.get(e.id).bill)+'</span></button></li>').join('');
}
function setDatesOpen(open){
 $('datePanel').hidden=!open;
 $('toggleDates').setAttribute('aria-expanded',String(open));
 if(!open&&location.hash==='#upcoming'&&hosted)history.replaceState(null,'',location.pathname+location.search);
}
function followCalendarLink(){
 if(location.hash==='#upcoming')setDatesOpen(true);
}
$('toggleDates').onclick=()=>setDatesOpen($('datePanel').hidden);
$('dateRange').onchange=renderCalendar;
window.addEventListener('hashchange',followCalendarLink);
followCalendarLink();
function checkDay(){if(lastDay!==californiaDay.format(new Date()))renderCalendar()}
window.addEventListener('pageshow',checkDay);
document.addEventListener('visibilitychange',checkDay);
setInterval(checkDay,60000);
function calendarDetails(r){
 const events=calendar.events.filter(e=>e.id===r.id);
 const fullDate=new Intl.DateTimeFormat('en-US',{dateStyle:'long',timeZone:'UTC'});
 const other=r.dates.filter(d=>!events.some(e=>fullDate.format(new Date(e.date))===d));
 return events.map(e=>'<p><strong>'+eventTime(e)+'</strong><br>'+esc(e.text)+'<br><span class="small">'+esc(e.section)+'</span></p>').join('')+
  (other.length?'<p>Other dates mentioned in the digest include '+esc(other.join(' · '))+'. These can be deadlines, start dates or expirations.</p>':'');
}
function openLaw(id,focusCoverage){
 if(hosted)history.pushState({fromDirectory:true},'',lawHash(id));
 view(byId.get(id),focusCoverage);
}
// A close event is queued. Back, Forward and Escape can all run before it
// arrives. Only a user dismissal should cause another history traversal.
let historyCloses=0;
function readLawLink(){
 if(!hosted&&!$('helpGuide').open)return;
 if(hosted&&(location.hash==='#law'||location.hash.startsWith('#law/'))){
  const r=byId.get(location.hash.slice(5));
  if(r){view(r);return}
  location.replace('/law-not-found.html');
  return;
 }
 if($('detail').open){historyCloses++;$('detail').close()}
}
$('detail').addEventListener('close',()=>{
 if(historyCloses){historyCloses--;return}
 if(!hosted||$('detail').open||!location.hash.startsWith('#law/'))return;
 if(history.state?.fromDirectory)history.back();
 else history.replaceState(null,'',location.pathname+location.search);
});
window.addEventListener('hashchange',readLawLink);
async function copyLaw(id){
 const url=location.origin+lawPath(id);
 const status=$('copyStatus');
 try{
  await navigator.clipboard.writeText(url);
  status.textContent='Link copied';
 }catch{
  status.innerHTML='<label>Copy this link<input readonly type="text"></label>';
  const field=status.querySelector('input');
  field.value=url;field.focus();field.select();
 }
}
const lawNotes=JSON.parse($('lawNotes').textContent);
function view(r,focusCoverage=false){
 const detail=$('detail');const law=r.kind==='law';const money=r.kind==='rate';
 let evidence=law?'Legislative Counsel’s digest':money?'State wage announcement':r.codes.length?'January provisions in the state code':'Legislative Counsel’s digest';
 let cited=r.codes.slice(0,6).map(s=>{const [c,v]=s.split(' ');return tabLink('https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode='+c+'&sectionNum='+v+'.',c+' § '+v)}).join(' · ');
 const when=law?'Effective January 1, 2027':money?'New rate on January 1, 2027':'January 1, 2027 provision';
 const detailText=law?((r.direct?'The state code records this effective date.':'The chapter record and the regular state schedule give this date.')+' Individual requirements may start later.'):money?'Check local and industry rates for your workplace.':'The law took effect on '+r.effective+'. A specific rule or transition is tied to January 1, 2027. Check the text for conditions.';
 const extra=lawNotes[r.id]||{
 '2026-SB122':'See the '+tabLink('https://cdtfa.ca.gov/industry/retailers-and-purchasers-of-digital-products/','state guide to digital products')+' for examples and exemptions.',
 '2026-AB2646':'The '+tabLink('https://www.dir.ca.gov/DIRNews/2026/2026-106.html','state wage announcement')+' explains which agricultural jobs qualify.'
 }[r.id];
 detail.innerHTML='<div class="dialogHead">'+meta(r)+'<button data-close class="close" aria-label="Close">'+ic('x')+'</button></div><div class="inside prose">'+
 '<h2 id="detailTitle">'+esc(r.title)+'</h2>'+
 '<p>'+esc(r.summary)+'</p>'+(extra?'<p>'+extra+'</p>':'')+
 (r.gemma?'<p class="small">Gemma draft reviewed by GPT against the Legislative Counsel’s digest.</p>':'')+
 '<div class="detailActions"><a class="primary link" href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">'+(money?'State announcement':r.bill==='Prop 35'?'Read state code':'Official bill text')+ic('link')+'</a><button class="light" data-save="'+r.id+'"></button>'+
 (hosted?'<a class="action" href="'+lawPath(r.id)+'">Full page</a><button class="action" data-copy="'+r.id+'">Copy link</button>':'')+'<button class="action" data-discuss="'+r.id+'">Ask Gemma</button></div>'+
 '<div class="small" id="copyStatus" role="status"></div>'+
 '<div class="small reportLine">'+correctionLink(r)+'</div>'+
 '<div class="facts"><p><strong>'+when+'</strong><br>'+esc(detailText)+'</p>'+
 calendarDetails(r)+
 '<p><b>'+esc(r.author)+'</b>'+(r.chapter?' · Chapter '+r.chapter+', Statutes of '+r.year:'')+'</p>'+
 (r.title!==r.official?'<p>'+esc(r.official)+'</p>':'')+
 '<p>'+r.groups.split('').map(k=>audiences[k]).join(' · ')+'</p></div>'+
 coverageDetail(r)+
 (cited?'<p class="small">Related code sections &nbsp; '+cited+'</p>':'')+
 ((r.evidence===r.summary&&!r.context)?'':'<details><summary>'+evidence+' · excerpt</summary>'+(r.context?'<p class="small">Background at passage</p><p>'+esc(r.context)+'</p>':'')+
 '<p class="evidence">'+esc(r.evidence)+'</p></details>')+'<p class="small" style="margin-top:22px">This summary does not provide legal advice. Check the official text for exceptions and later changes. <button class="inlineLink" data-credits>About this guide</button></p></div>';
 updateMarks();show(detail);
 if(focusCoverage){
  const heading=$('coverageTitle');
  heading.focus({preventScroll:true});
  detail.scrollTop+=heading.getBoundingClientRect().top-detail.querySelector('.dialogHead').getBoundingClientRect().bottom-20;
 }
}
function card(r){return '<article class="record">'+meta(r)+'<h3><button data-details="'+r.id+'">'+esc(r.title)+'</button></h3><p>'+esc(r.summary)+'</p>'+coverageLine(r)+'<button class="mark" data-save="'+r.id+'">'+ic('bookmark')+'</button></article>'}
const bar=document.querySelector('.searchBar');
new ResizeObserver(()=>document.documentElement.style.setProperty('--search-height',bar.offsetHeight+'px')).observe(bar);
function move(){
 const top=$('browse').getBoundingClientRect().top;
 const inset=getComputedStyle(bar).position==='sticky'?bar.offsetHeight:0;
 if(top<inset||top>innerHeight*.45)$('browse').scrollIntoView({block:'start'});
}
function focusResults(){
 $('browse').focus({preventScroll:true});move();
}
function pageLink(p,txt,desc){return '<button class="page" data-page="'+p+'" aria-label="'+(desc||'Page '+p)+'"'+(state.page===p?' aria-current="page"':'')+'>'+txt+'</button>'}
function emptyResults(){
 const {q,aud,topic,kind,book}=state;
 const outside=q&&(aud||topic||kind||book)?search(q).length:0;
 let title='No close matches',message='Try a shorter question, a topic like rent or a bill number like AB 2025.',action='edit',cta='Edit search';
 if(outside){
  title='No matches with these filters';
  message='Your search matches '+count(outside)+(outside===1?' change':' changes')+' in the full directory.';
  action='widen';cta='Search all changes';
 }else if(book&&!marks.size&&!q){
  title='No saved changes yet';message='Use the bookmark on any entry to keep it here on this device.';
  action='reset';cta='Browse all changes';
 }else if(!q){
  title='No matches with these filters';message='Remove a filter above or browse the full directory.';
  action='reset';cta='Browse all changes';
 }
 return '<div class="empty"><h3>'+title+'</h3><p>'+message+'</p><button class="primary" data-'+action+'>'+cta+'</button></div>';
}
function paint(){
 let pages=Math.ceil(results.length/per);state.page=Math.max(1,Math.min(state.page,pages));
 const offset=(state.page-1)*per;
 const range=count(offset+1)+'–'+count(Math.min(offset+per,results.length))+' of '+count(results.length);
 $('total').textContent=count(results.length);
 $('csv').disabled=results.length===0;
 $('list').innerHTML=results.length?results.slice(offset,offset+per).map(card).join(''):emptyResults();
 $('announcement').textContent=results.length?'Showing '+range+'. Page '+state.page+' of '+pages+'.':$('list').querySelector('h3').textContent+'. '+$('list').querySelector('p').textContent;
 let buttons='';
 if(pages>1){
  buttons='<span class="range">'+range+'</span>';
  if(state.page>1)buttons+=pageLink(state.page-1,ic('left'),'Previous page');
  let last=0;
  const from=Math.max(1,Math.min(pages-3,state.page-1));
  for(let i=1;i<=pages;i++){
   if(i!==1&&i!==pages&&(i<from||i>from+3))continue;
   if(last&&i-last>1)buttons+='<span>…</span>';buttons+=pageLink(i,i);last=i;
  }
  if(state.page<pages)buttons+=pageLink(state.page+1,ic('right'),'Next page')
 }
 $('pages').innerHTML=buttons;updateMarks();
}
function hint(s){$('modelNote').textContent=s;$('modelNote').hidden=!s}
function render(){
 rankController?.abort();selected=null;hint('');
 const {q,aud,topic,kind,order,book}=state;
 all('.audBtn').forEach(b=>b.setAttribute('aria-pressed',b.dataset.aud===aud));
 $('saved').setAttribute('aria-pressed',book);$('saved').setAttribute('aria-label',book?'Show all changes':'View saved changes');
 $('order').options[0].textContent=q?'Best match':'Featured';
 for(const name of ['topic','kind','order']){
  const s=$(name);s.value=state[name];s.parentElement.classList.toggle('sel',!!s.value);
  s.parentElement.querySelector('.measure').textContent=s.selectedOptions[0].textContent;

 }

 $('rName').textContent=book?'Saved changes':q?'Search results':aud?audiences[aud]:kind?$('kind').selectedOptions[0].textContent:topic?topics[topic]:'All changes';
 $('clear').hidden=!$('q').value;
 const active=[['q',q&&'“'+q+'”'],['book',book&&'Saved only'],['aud',audiences[aud]],['topic',topics[topic]],['kind',kind&&$('kind').selectedOptions[0].textContent]].filter(([,label])=>label);
 $('applied').hidden=!active.length&&!order;
 $('applied').innerHTML=active.map(([key,label])=>'<button data-remove="'+key+'"><span class="sr">Remove </span><span>'+esc(label)+'</span>'+ic('x')+'</button>').join('')+
  '<button class="action" data-reset>Reset all</button>'+(q?'<button class="action" data-ask-query>Ask Gemma</button>':'');
 results=search(q,{aud,topic,kind,saved:book?marks:null});
 renderCalendar();
 if(order==='alpha')results.sort((a,b)=>a.title.localeCompare(b.title));
 if(order==='number')results.sort((a,b)=>a.bill.localeCompare(b.bill,'en',{numeric:true})||b.year-a.year);
 if(order==='chapter')results.sort((a,b)=>b.year-a.year||a.chapter-b.chapter);
 paint();
 if(!engine||!q||order||results.length<2||/\b(?:ab|sb|ch|chapter|assembly bill|senate bill)\s*\d/i.test(q))return;
 const batch=results.slice(0,6),ctrl=rankController=new AbortController();
 hint('Gemma 4 is checking the closest matches on your device…');
 chooseLaw(engine,q,batch,ctrl.signal).then(index=>{
  if(ctrl.signal.aborted)return;
  if(index>=0){
   selected=batch[index];results=[selected,...results.filter(r=>r!==selected)];
   paint();hint('Gemma 4 picked '+selected.bill+' from '+batch.length+' local matches. Check the source for details.');
  }else hint(index===-1?'Gemma did not find a close fit. Showing related results.':'Showing the original search results. Gemma returned no usable selection.')
 }).catch(()=>{if(!ctrl.signal.aborted)hint('Gemma could not rank this search. The regular results are available below.')})
}
function change(next,scroll=false){state={...state,...next,page:1};render();if(scroll)move()}
function reset(){ $('q').value='';$('dateRange').value='90';change({q:'',aud:'',topic:'',kind:'',order:'',book:false}) }
function ask(q){q=q.trim();$('q').value=q;change({q,order:''});focusResults()}
$('ask').onsubmit=e=>{e.preventDefault();ask($('q').value)};
$('q').oninput=()=>{$('clear').hidden=!$('q').value;if(!$('q').value&&state.q)change({q:''})};
$('clear').onclick=()=>{$('q').value='';change({q:''});$('q').focus()};
$('moreAud').onclick=()=>{let more=$('groups').classList.toggle('all');$('moreAud').textContent=more?'Show fewer':'All groups';$('moreAud').setAttribute('aria-expanded',more)};
$('brand').onclick=e=>{e.preventDefault();setDatesOpen(false);reset();window.scrollTo(0,0)};
$('sources').onclick=$('scopeBottom').onclick=$('creditSources').onclick=()=>show($('about'));
function linkDialog(hash,dialog){
 function sync(){
  if(location.hash===hash){
   if(!dialog.open)show(dialog);
  }else if(dialog.open)dialog.close();
 }
 window.addEventListener('hashchange',sync);
 dialog.addEventListener('close',()=>{
  if(!dialog.open&&location.hash===hash)history.replaceState(null,'',location.href.split('#')[0]);
 });
 sync();
}
// Show a real result over Help without resetting the reader’s search or filters.
$('helpExample').onclick=()=>view(byId.get('2025-AB435'));
if(!hosted)$('helpPDF').href='data:application/pdf;base64,/*PRINTABLE_HELP*/';
$('chatCredits').onclick=()=>{
 show($('credits'));
 const note=$('chatHow');
 note.focus({preventScroll:true});
 $('credits').scrollTop+=note.getBoundingClientRect().top-$('credits').querySelector('.dialogHead').getBoundingClientRect().bottom-18;
};
$('settings').onclick=()=>openChat();
$('saved').onclick=()=>{$('q').value='';change({q:'',aud:'',kind:'',topic:'',order:'',book:!state.book},true)};
for(const id of ['order','kind','topic'])$(id).onchange=()=>change({[id]:$(id).value});
document.addEventListener('click',e=>{
 const el=e.target.closest('button');if(!el)return;
 const d=el.dataset;
 if('close' in d)el.closest('dialog').close();
 if('credits' in d)show($('credits'));
 if('reset' in d){reset();$('filters').focus({preventScroll:true});$('filters').scrollIntoView({block:'start'})}
 if('edit' in d){$('q').focus();$('q').select()}
 if('widen' in d){$('q').value=state.q;change({aud:'',topic:'',kind:'',book:false});focusResults()}
 if(d.remove){
  if(d.remove==='q')$('q').value='';
  change({[d.remove]:d.remove==='book'?false:''});focusResults();
 }
 if('aud' in d){change({aud:state.aud===d.aud?'':d.aud});if($('groups').classList.contains('all')&&innerWidth<=740)move()}
 if(d.page){state.page=+d.page;paint();focusResults()}
 if(d.save)save(d.save);
 if(d.copy)copyLaw(d.copy);
 if(d.discuss)openChat(byId.get(d.discuss));
 if('askQuery' in d)openChat(null,state.q);
 if(d.details||d.coverage||d.event)openLaw(d.details||d.coverage||d.event,!!d.coverage);
});
all('dialog').forEach(el=>el.addEventListener('click',e=>{if(e.target===el&&e.target.getBoundingClientRect){const b=el.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)el.close()}}));
$('csv').onclick=()=>{
 const cell=v=>{let s=String(v);if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
 const lines=[['Record','Type','Effective date of law or rate','January 2027 entry','Plain-language summary','Topic','Audiences','Chapter','Source year','Author or source','Official subject','Official link','Independent coverage','Bill trackers and indexes'],...results.map(r=>[r.bill,label(r),r.effective,r.title,r.summary,topics[r.topic],r.groups.split('').map(k=>audiences[k]).join(', '),r.chapter||'',r.year,r.author,r.official,r.url,
  coverage(r).stories.map(s=>s.info+' — '+s.title+' '+s.link).join(' | '),
  coverage(r).resources.map(s=>s.label+' '+s.url).join(' | ')])];
 const url=URL.createObjectURL(new Blob(['\ufeff'+lines.map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8;'}));
 const a=document.createElement('a');a.href=url;a.download='california-laws-to-know-2027-'+results.length+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
 toast('Exporting '+count(results.length)+(results.length===1?' change':' changes')+' to CSV');
};
function gpuUI(v,msg){
 mode=v;$('chatIntro').hidden=v!=='off';$('loading').hidden=v!=='loading';$('mStatus').textContent=msg;
 $('sName').textContent=v==='loading'?'Loading Gemma':'Ask Gemma';
 $('settings').classList.toggle('on',v!=='off');
 syncChat();
}
function clearFileError(){
 if($('file').hasAttribute('aria-invalid')){
  $('file').removeAttribute('aria-invalid');$('mStatus').textContent='Offline search is active.';
 }
}
$('file').onchange=clearFileError;
$('size').onchange=()=>{clearFileError();$('fileRow').hidden=$('size').value!=='local';$('remember').hidden=$('size').value==='local'};
$('enable').onclick=async()=>{
 if(mode==='loading'){loadController.abort();gpuUI('off','Loading cancelled. Offline search is active.');return}
 if(engine){
  rankController?.abort();clearChat();const prior=engine;engine=null;
  $('file').value='';gpuUI('off','Offline search is active.');render();
  try{await gpuJobs.get(prior);await prior.close()}catch{}return
 }
 let file=$('size').value==='local'?$('file').files[0]:null;
 if($('size').value==='local'&&(!file||!file.name.toLowerCase().endsWith('.litertlm'))){
  gpuUI('off','Select a .litertlm model file first.');$('file').setAttribute('aria-invalid','true');$('file').focus();return
 }
 size=file?'Local':$('size').value;
 const c=loadController=new AbortController();$('loading').removeAttribute('value');
 gpuUI('loading','Preparing WebGPU. You can keep browsing.');
 try{
  const e=await gemmaLoad(file?'E2B':size,c.signal,p=>{if(c.signal.aborted)return;$('loading').value=p;$('mStatus').textContent=p>=100?'Starting Gemma on the GPU…':'Loading Gemma · '+p+'%. You can keep browsing.'},file,$('cache').checked);
  if(c.signal.aborted){await e.close();return}
  engine=e;gpuUI('ready',size+' is active on this device.');
  if(!$('prefs').open){render();toast('Gemma is ready')}
  else if($('question').value.trim())sendQuestion();
  else $('question').focus();
 }catch(err){
  if(c.signal.aborted)return;
  const why=/adapter|HTTPS|WebGPU browser/i.test(err.message)?err.message.slice(0,115):'Check your connection, available memory and WebGPU support.';
  gpuUI('off','Gemma could not start. '+why+' Offline search still works.');
  if(!$('prefs').open)toast('Gemma could not start. Offline search is available.')
 }
};
const fit=()=>{$('q').placeholder=innerWidth<=360?'What about renters?':innerWidth<=480?'What changes for renters?':'Does my child need a booster seat?'};
fit();window.addEventListener('resize',fit);render();readLawLink();initChat();
linkDialog('#about-this-guide',$('credits'));
linkDialog('#help',$('helpGuide'));
document.documentElement.setAttribute('data-ready','');

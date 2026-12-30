"""Rebuild src/data.json from the December 2026 snapshot and editorial notes."""
import re,collections,json,datetime,gzip,os,hashlib
from pathlib import Path
os.chdir(Path(__file__).resolve().parent)
with gzip.open('source.json.gz','rt',encoding='utf-8') as f:
    data=json.load(f)
chapters=data['chapters']
laws=data['laws']
meta={(y,c):record for y,c,*record in data['meta']}
facts={(y,c):s for y,c,s in data['facts']}
db=data['digests']
def apply_reviews(records):
 """Refuse missing, duplicate or stale reviews. Preserve the source excerpts."""
 pending={r['id']:r for r in records if not r['plain']}
 if len(pending)!=813:
  raise ValueError('Unexpected set of unedited laws. Check the snapshot and review list.')
 for line in Path('../summaries/reviewed.jsonl').read_text(encoding='utf-8').splitlines():
  review=json.loads(line)
  key=review['id']
  if key not in pending:
   raise ValueError('Duplicate or unexpected review for '+key)
  record=pending.pop(key)
  clauses=db[key.split('-',1)[1]][1]
  digest=hashlib.sha256('\n'.join(clauses).encode()).hexdigest()
  if digest!=review['sourceHash']:
   raise ValueError('Legislative digest changed. Review again for '+key)
  text=review['summary']
  if (not text.strip() or review['decision'] not in ('edited','accepted')
      or not review['reviewer'] or not review['draftHash']):
   raise ValueError('Incomplete review for '+key)
  record.update(plain=True,gemma=True,summary=text)
 if pending:
  raise ValueError('Missing reviews for '+', '.join(pending))

start=re.compile(r'(?i)\b(?:operative(?: on)?|commenc(?:e|es|ing)(?: on)?|starting(?: on)?|as of|(?:and|or) after|beginning(?: on)?|effective(?: on)?|from) January 1, 2027')
def load_notes(name):
 d={}
 for line in open(name+'.txt'):
  key,*values=line.strip().split('|');assert key not in d;d[key]=values
 return d
hot=load_notes('featured');old=load_notes('earlier')
topics=dict(H='Housing & rent',W='Work & pay',D='Driving & transit',M='Health care',T='Technology & privacy',C='Business & shopping',F='Money & taxes',E='Schools & education',J='Courts & rights',B='Family & benefits',N='Environment & energy',S='Safety & emergencies',G='Government & elections')
aud=dict(r='Renters',o='Homeowners',w='Workers',f='Parents',s='Students',d='Drivers',h='Patients',c='Consumers',b='Business owners',a='Seniors',v='Veterans',i='Immigrants',p='Voters',j='People in court',g='Public agencies')
trules={
 'T':r'artificial intelligence|chatbot|deepfake|privacy|social media|digital replica|data broker|biometric|surveillance|cybersecurity|internet web|data center|online platform|personal information|algorithm',
 'F':r'tax(?:es|ation|payer|able| credit| law|:| rate| refund)|financial institution|banking|lending|loans?|debt|credit report|financial services|credit union|mortgages|securities|investments|budget act|cash payment|financial regulation|retirement savings|money trans',
 'H':r'housing|rentals?|common interest|tenan|real (?:property|estate)|land use|zoning|mobilehome|subdivision|apartment|density bonus|condomin|shelter|homeless|residential propert|homeowner|building standard|dwelling|accessory unit|development project|planning and zoning|surplus land',
 'W':r'employ|labor|wages|professions and vocations|workers|retirement|overtime|workplace|workforce|collective bargaining|unemployment|workweek|job training|apprentice',
 'E':r'educat|school|pupil|colleges?|teach|university|student|curricul|course of study|intercollegiate|kindergarten',
 'M':r'health|healing arts|medi-cal|clinical|drugs?|dental|medical|patients?|physician|hospice|pharmac|hospital|cancer|controlled substances|nursing|disease|abortion|insulin|dentist|ambulance|therapy|vaccine|prescription|first aid|surgeon|substance use|treatment|birth center|opioid|psycholog|emergency med|care facilities|nutrition|care providers|obstetric|chiropract',
 'D':r'vehicles?|traffic|air mobility|highways?|parking|bicycle|transportation|tolls?|transit|streets|railroad|drivers?|roadway|airport|buses|freeway|rail |vessels|bikeway|motorcycle',
 'S':r'firearm|wildfire|emergency|emergencies|disaster|fire (?:safe|protect|prevent|depart)|peace officer|law enforcement|gun |body-worn|missing persons|public safety|police|firefight|911|ammunition|state fire|explosives|weapons',
 'N':r'environment|energy|electric|water|pollution|air quality|climate|forestry|waste|public resour|fish|wildlife|coastal|solid waste|conserv|natural (?:gas|resource)|park[s :]|animals?|oil and gas|beaches|pesticides|flood|recycling|utilities|carbon|renewable|agriculture|solar|biodiversity|state lands|hazardous|habitat|nature|delta|landfill|irrigation|marine|mining|weed management|hydrogen|municipal utility|sanitation|ecological|wild |river|forest|groundwater|organic',
 'B':r'veteran|military|CalWORKs|CalFresh|social services|human services|disability|child care|foster|dependent child|family|families|child support|child welfare|youth|children|parent|child protection|caregiver|elder|childcare|public benefit|public assistance|immigra|food assistance|aging|in-home support|child day care',
 'J':r'penal|juvenile|attorney|prosecut|jury|incarcerat|warrant|custody|victim|lawyer|defendan|crime|false or forged|grand jur|judiciary|criminal|civil action|civil procedure|civil right|civil liability|domestic violence|civil proceedings|civil law|discrimination|evidence|prison|sentenc|bail |detention|probation|parole|correction|homicide|judicial|restraining order|protective order|court|theft|legal service|assault|sexual|offens|abuse|adoption|trial|probate|appeal|justice|felon|misdemeanor|offender|diversion|dissolution|marriage|tort |habeas|conservator|guardianship|fine[s :]|state bar|testimony|lawsuit|judgment|trusts|arbitration|hate |coroner|process server',
 'C':r'beverage|insurance|business|contractors|veterinary|consumer|seller|product|real estate|commerce|trades?|merchant|food|tobacco|cannabis|commercial|franchise|alcohol|market|licens|gambling|manufactur|retail|alcoholic|barber|cosmet|cemeter|funeral|professional |restaurants|store[s :]|corporation|partnerships|subscription|company|companies|labels|advertising|sales|events|pet |broker|horse racing|vape|contract[s :]|service provider'}
arules={
'r':r'\btenant[s’ ]|tenancy|landlord|lessees?|rental (?:housing|unit|property|agreement|application|home|listing)|renters?|mobilehome|evict|rent increase|rent cap|unlawful detainer|residential rent|residential lease|monthly rent|housing voucher',
'o':r'homeowners?|property owners?|homebuyer|mortgage|foreclosure|home insurance|common interest development|accessory dwelling|owner-occupied|condominiums?|residential real property|residential property insurance|residential structures?|residential solar|home hardening|home improvement|single.family (?:home|residence|dwelling)|property tax|primary residence|fire perimeter|lot split',
'w':r'employees?|employers?|workers?|workplace|labor contractor|wages?|jobseek|job applicant|employment|retirement benefits|overtime|apprentice|collective bargaining|contractor.s license|paid leave|workforce|independent contractor|trade union|health care practitioners?|school staff|teacher credential',
'f':r'\bparent|pregnan|\bchild(?:ren|care|hood)?\b|foster youth|minor[s ]|guardian|kindergarten|public school|pupils?|families|family law|youth sports|juvenile|dependent adult|day care|maternal|childbirth|infant|newborn|custody of|breastfeed|\bteen|school district|early education|adoption of a child',
's':r'students?|pupil[s ]|school[s ]|university|college|classroom|campus|tuition|curriculum|education[ :]|credential|scholarship|academic',
'd':r"driver|motor vehicles?|motorist|driving|DMV|car dealer|motorcycle|e-bike|electric bicycl|traffic|pedestrian|cyclist|parking|vehicle registration|car insurance|automobile|license plate|freeways?|tow truck|electric vehicle|rideshare|toll[s ]",
'h':r'patients?|medical care|hospital|doctors?|health care|health insurance|medication|Medi-Cal|Medicare|prescription|health plan|disabilit|mental health|pharmacy|dental|care services|substance use|emergency medical|reproductive|treatment|enrollee|surgery|insulin|nursing facilities|contracepti|hospice|screening|immuniz|clinic[s ]',
'c':r'consumer|customer|goods or services|merchandise|ticket seller|retailer|subscriber|purchaser|advertis|product safety|personal information|private information|data broker|policyholder|loans?|debt collection|grocery|products?|subscription|warranty|refund|insurer|utility rates|ratepayer|retail sale|borrower|gift card',
'b':r'\bbusiness|employer|\bcompan(?:y|ies)|commercial |contractor|retail|selling|seller|sale of|manufacturer|corporation|partnership|supplier|entrepreneur|limited liability|provider of|distributor|restaurant|licensee|insurers?|advertiser|online platform|retailer|small business|enterprise|franchise|operator of|\bvendor|\bfirm[s ]',
'a':r'elderly|elder abuse|elders\b|older (?:adults?|californians?)|senior (?:citizen|center|living)|long.term care|nursing home|residential care facilit|dementia|alzheimer|aging\b|65 years of age|medicare|retired person|retirees?|dependent adult|adult day',
'v':r'veteran|military|armed forces|service members?|servicemember|national guard|active duty|prisoner of war|\bGI Bill\b',
'i':r'immigra|refugee|asylum|undocumented|citizenship status|noncitizen|deportation|english learners?|language access|limited english|migrant |united states citizenship',
'g':r'local agenc|local government|state agenc|governmental|city or county|cities and counties|city council|public entit|public agenc|local authorit|county of |school district|governing board|board of supervisors|special district|public officer|state department|city of |municipal|public bodies|public works|public contracts?|election|state board|local educational agencies'}
def guess(title,scope,body):
 def match(p,s):return re.search(r'\b(?:'+p+')',s,re.I)
 topic=next((k for s in (scope,title) for k,p in trules.items() if match(p,s)),'G')
 group=''.join(k for k,p in arules.items() if match(p,title+' '+scope+' '+body[:1050]))
 if topic=='W' and 'w' not in group:group+='w'
 if topic=='E' and 's' not in group:group+='s'
 if not group:group={'M':'h','C':'bc','H':'og','T':'c','D':'d','F':'b'}.get(topic,'g')
 return topic,group
def truncate(s,n=340):
 if len(s)<=n:return s
 return s[:n].rsplit(' ',1)[0].rstrip(' ,:;.')+'…'
def excerpt(clauses):
 keep=[]
 for s in clauses:
  m=re.search(r'\b(?:[Tt]his|[Tt]he) bill\b(?= (?:would|instead|also|further|prohibits|provides)|,)',s)
  if not m:continue
  if m.start()>0 and re.match(r'(?:\(\d+\) )?Existing law',s) and s[m.start()-2:m.start()]=='. ':s=s[m.start():]
  s=re.sub(r'^\(\d+\) ','',s)
  if 'Commission on State Mandates determines' in s[:155] or re.match(r'(?:This|The) bill would (?:incorporate additional|make (?:other |a |certain )?(?:technical|conforming|legislative findings)|declare that it|provide that no reimbursement)',s):continue
  if not s in keep:keep.append(s)
 if not keep:keep=clauses[1:] or clauses
 return keep
def getbrief(items):
 s=items[0]
 for c in items:
  if re.search(r'\b(?:This|The) bill (?:would|,)',c) and not c.startswith('Existing law') and len(c)>70:
   s=c;break
 m=re.search(r'(?<!U\.S)(?<!Gov)(?<!No)(?<!Inc)\.(?= [A-Z(]|$)',s)
 if m and m.end()>=66:s=s[:m.end()]
 return truncate(s)
def main():
 out=[];extra={**{k:v for k,v in facts.items() if meta[k][0] not in {'SB626','SB679','SB862','SB1055'}},('2026','619'):[]}
 normal={('2026',str(ch)):[] for id,(ch,d,e) in chapters.items() if not e}
 assert len(normal)==915 and not set(normal)&set(extra)
 normalkeys=set(k for k,val in chapters.items() if not val[2])
 secnotes=collections.defaultdict(list)
 for l in laws:
  if l[3]=='2026' and l[6].startswith('2027-01-01'):secnotes[l[4]].append(l)
 for key,sections in {**normal,**extra}.items():
  k,title,author=meta[key];yr,ch=key
  year=int(yr);session=year-(1-year%2)
  c=int(ch) if ch.isdigit() else 0
  kind='law' if key in normal else 'provision'
  isnew=year>=2025
  item=dict(id=yr+'-'+k,bill=re.sub(r'(?<=[a-zA-Z])(?=\d)',' ',k),year=year,chapter=c,kind=kind,author=author,official=title)
  if k=='Prop35':url='https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=WIC&sectionNum=14199.108.'
  else:url=f'https://leginfo.legislature.ca.gov/faces/billTextClient.xhtml?bill_id={session}{session+1}0{k}'
  item['url']=url
  top=k in hot and (isnew or k not in normalkeys)
  sc,clauses,act=(db[k] if isnew else ('',[],''))
  paragraphs=excerpt(clauses) if clauses else []
  item['scope']=sc
  if kind=='law':
   item['evidence']=truncate('\n\n'.join(paragraphs),4850)
   if re.search(r"these provisions|that prohibition|this provision|those provisions|that requirement|above.described|that authorization|the definition of|that definition|that provision|repeal that|this requirement",paragraphs[0][:230],re.I) and clauses[0] not in paragraphs:
    item['context']=truncate(clauses[0],1300)
   item['dates']=list(dict.fromkeys(re.findall(r'\b(?:January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, 20(?:2[7-9]|3\d|4\d|50)\b',' '.join(paragraphs))))
   item['dates']=[s for s in item['dates'] if s!='January 1, 2027'][:6]
   item['effective']='January 1, 2027'
   item['direct']=bool(secnotes.get(ch))
   item['codes']=list(dict.fromkeys(l[1]+' '+l[2].rstrip('.') for l in secnotes.get(ch,[])))[:5]
  else:
   item['dates']=[]
   codes=list(dict.fromkeys(v[1]+' '+v[2].rstrip('.') for v,s in sections))
   item['codes']=codes
   snippets=[]
   for v,s in sections:
    m=start.search(s) or re.search(r'January 1, 2027',s)
    j=m.start();l=s.rfind('. ',0,j)+2 if j>=200 else 0
    if l==1 or j-l>380:l=max(0,s.rfind(' ',0,max(j-260,0))+1)
    part=s[l:]
    if part.startswith('This section shall become operative') and l>1:part=truncate(s,245)+' '+part
    elif l and s[l-2:l]!='. ':part='…'+part
    snippets.append(v[1]+' § '+v[2].rstrip('.')+'  ·  '+truncate(part,630))
   if not snippets:snippets=[p for p in paragraphs if 'January 1, 2027' in p]
   item['evidence']='\n\n'.join(snippets[:4])
   item['effective']=datetime.datetime.strptime(sections[0][0][6][:10] if sections else '2026-09-27','%Y-%m-%d').strftime('%B %-d, %Y')
   item['direct']=False
  if top or kind=='provision':
   t,groups,name,summary,*tags=hot[k] if top else old[k]
   item.update(title=name,summary=summary,topic=t,groups=groups,tags=' '.join(tags),plain=True)
  else:
   snippet=getbrief(paragraphs);assert snippet,(key,k)
   t,groups=guess(title,sc,' '.join(paragraphs));item.update(title=title,summary=snippet,topic=t,groups=groups,tags='',plain=False)
  if kind=='law' and not top:
   if re.search('election|voter|ballot|polling|vote by mail',title,re.I):item['groups']+='p'

   fixes={'SB1030':'fg','AB2278':'whag','SB1099':'ig','AB2047':'cb','AB1948':'cg','SB948':'cg','AB1615':'bc','SB1220':'cj','AB2263':'wg','SB971':'asg','AB1693':'bg','AB817':'bw','SB804':'bg','SB691':'g','AB1821':'g','AB2052':'g','SB1434':'c','AB2418':'bg','AB1912':'g','AB2706':'bc','SB1306':'hg','AB1778':'hg','AB1551':'b','AB1848':'b','SB932':'g','AB2326':'b','SB561':'ag','SB1150':'h','AB2542':'bc','SB1349':'g','SB1274':'g','AB1836':'g','AB2795':'bc','AB2496':'fg','AB2050':'o'}
   if k in fixes:item['groups']=fixes[k]
   if re.search("common interest development|homeowners’ association|homeowners association",title,re.I):item['tags']+=" HOA condo homeowners association"
   if re.search("court|judicial|prison|conviction|misdemeanor|attorneys|defendant|trial|sentenc|criminal|parole|bail|juvenile|prosecut|legal services|civil procedure|jury|justice|victims|violence|diversion|lawsuits|litigation",title+' '+sc,re.I) or item['topic']=='J':
    item['groups']+='j'
    if item['groups']=='gj' and not re.search('agenc|county|court staff|judicial council|public office|public entit',snippet,re.I):item['groups']='j'
  if item['topic']=='J' and 'j' not in item['groups']:item['groups']+='j'
  if top:item['priority']=list(hot).index(k)+1
  out.append(item)
 k='WAGE';t,group,name,summary,tags=hot[k]
 out.append(dict(id="2027-WAGE",bill='DIR',year=2027,chapter=0,kind='rate',author='Department of Industrial Relations',official='California minimum wage for 2027',url='https://www.dir.ca.gov/DIRNews/2026/2026-106.html',evidence='The California Department of Industrial Relations announced the statewide hourly rate for 2027. Higher local or industry minimums may apply. The department also lists specific conditions for agricultural workers and the salary threshold for certain overtime exemptions.',dates=[],codes=['LAB 1182.12'],scope='minimum wage',effective='January 1, 2027',direct=False,title=name,summary=summary,topic=t,groups=group,tags=tags,priority=3,plain=True))
 apply_reviews(out)
 out.sort(key=lambda x:(x.get('priority',999),x['title'].lower()))
 assert len(set(x['id'] for x in out))==len(out)
 for r in out:
  assert r['evidence'] and set(r['groups'])<=set(aud) and r['topic'] in topics and r['groups'],r
 print(len(out),sum(i['direct'] for i in out),[k for k in hot if k!='WAGE' and not any(i['bill'].replace(' ','')==k and 'priority' in i for i in out)])
 print(collections.Counter(r['topic'] for r in out),collections.Counter(''.join(r['groups'] for r in out)))
 data=dict(records=out,topics=topics,audiences=aud)
 Path('../src/data.json').write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
if __name__=='__main__':main()

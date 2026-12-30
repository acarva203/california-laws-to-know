"""Build one Gemma prompt per unedited law from the chaptered digest snapshot."""
import json, gzip, re, sys, hashlib
from pathlib import Path
base=Path(__file__).resolve().parents[1]
rules="""Write one short plain-English sentence for a California resident explaining the main change in an enacted law. Use 20 to 32 words and active verbs. Name the affected person or organization. Use present tense. Keep key limits, locations, start dates and exceptions for that change. Distinguish permission from a requirement. Describe only a change supported by the excerpt, not the background. No speculation, introduction, bill number, markdown or legal advice. Do not begin with 'This bill' or 'This law'. Return only the sentence."""
def crop(text,limit):
    if len(text)<=limit:return text
    segment=text[:limit]
    stop=segment.rfind('. ')
    if stop>=limit*.55:return segment[:stop+1]
    return segment.rsplit(' ',1)[0]+'…'
def compile_excerpt(r,clauses):
    # Limit new-law context to the first substantive change and its supporting paragraph.
    change=r['evidence'].split('\n\n')[0]
    change=re.sub(r' By (?:imposing|requiring|expanding|creating|changing) [^.]{1,215}?state-mandated local program\.', '',change)
    idx=next((i for i,c in enumerate(clauses) if change[:60] in c),0)
    prev=[t for t in clauses[:idx] if not re.search(r'\bbill would\b|Commission on State Mandates',t,re.I)]
    bg=prev[-1] if prev else r.get('context','')
    if len(bg)>960:
        sentences=re.split(r'(?<=\.) (?=[A-Z])',bg)
        bg=(crop(sentences[0],360)+' '+crop(sentences[-1],550)) if len(sentences)>1 else crop(bg,930)
    if len(change)<230 and len(r['evidence'].split('\n\n'))>1:
        nxt=r['evidence'].split('\n\n')[1]
        if re.search('also|additionally|further|these|contain|exception|instead',nxt[:120],re.I):change+=' '+nxt
    change=crop(change,1510)
    q='Subject: '+r['official']+('\nPrior rule for context: '+bg if bg else '')+'\nWhat changes: '+change+'\nPlain English:'
    return q
def inputs():
    d=json.loads((base/'src/data.json').read_text())
    with gzip.open(base/'data/source.json.gz','rt') as f: digest=json.load(f)['digests']
    for entry in d['records']:
        if entry['plain'] and not entry.get('gemma'):continue
        key=entry['id'].split('-')[1]
        _,clauses,_=digest[key]
        message=compile_excerpt(entry,clauses)
        yield dict(id=entry['id'],prompt=message,sourceHash=hashlib.sha256(('\n'.join(clauses)).encode()).hexdigest(),promptHash=hashlib.sha256((rules+'\n'+message).encode()).hexdigest())
if __name__=='__main__':
    records=list(inputs())
    assert len(records)==813
    print(json.dumps(dict(rules=rules,records=records),ensure_ascii=False))

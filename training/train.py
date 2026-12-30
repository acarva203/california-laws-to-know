"""Gemma 4 QLoRA experiment. Requires a CUDA machine. Use --check to validate on CPU."""
from pathlib import Path
import json, argparse, random, re
ROOT=Path(__file__).parent
def read(name):
    return [json.loads(l) for l in (ROOT/f'{name}.jsonl').read_text().splitlines()]

def check(train,test):
    registry={r['id'] for r in json.loads((ROOT.parent/'src/data.json').read_text())['records']}
    assert not ({i for r in train for i in r['ids']}&{i for r in test for i in r['ids']})
    assert not ({r['question'] for r in train}&{r['question'] for r in test})
    for row in train+test:
        m=row['messages']
        assert [t['role'] for t in m]==['system','user','assistant']
        assert len(set(row['ids']))==len(row['ids'])==6 and set(row['ids'])<=registry
        i=row['answer']
        assert m[2]['content']==i
        assert re.fullmatch('[A-FX]',i)
        assert row['target'] not in row['ids'] if i=='X' else row['ids'][ord(i)-65]==row['target']
    print(f'Validated {len(train)} training rows and {len(test)} evaluation rows. Candidate IDs are disjoint.')

def run(args):
    train=read('train');test=read('eval');check(train,test)
    if args.check:return
    from importlib.metadata import version
    import torch
    import torch.nn.functional as F
    from transformers import AutoProcessor, AutoModelForMultimodalLM, BitsAndBytesConfig
    from peft import LoraConfig, get_peft_model, prepare_model_for_kbit_training, PeftModel
    if not torch.cuda.is_available() or not torch.cuda.is_bf16_supported():
        raise RuntimeError('Use a CUDA GPU with bfloat16 support for this experiment.')
    mid='google/gemma-4-'+args.size+'-it'
    out=args.dir or Path('run-'+args.size)
    seed=4279
    random.seed(seed);torch.manual_seed(seed)
    processor=AutoProcessor.from_pretrained(mid)
    tokenizer=processor.tokenizer
    if args.merge:
        if not (out/'adapter/adapter_config.json').is_file():raise SystemExit('Train or supply the adapter first.')
        if (out/'merged_model').exists():raise SystemExit('Choose a new output directory to avoid replacing a merged model.')
        base=AutoModelForMultimodalLM.from_pretrained(mid,dtype=torch.bfloat16,device_map='auto')
        model=PeftModel.from_pretrained(base,str(out/'adapter')).merge_and_unload(safe_merge=True)
        model.save_pretrained(out/'merged_model',safe_serialization=True,max_shard_size='2GB')
        processor.save_pretrained(out/'merged_model')
        return
    out.mkdir(exist_ok=False,parents=True)
    (out/'versions.txt').write_text('\n'.join(f'{k}=={version(k)}' for k in ['torch','peft','transformers','accelerate','bitsandbytes']))
    def encode(r):
        prompt=processor.apply_chat_template(r['messages'][:2],add_generation_prompt=True,enable_thinking=False,tokenize=False)
        prefix=tokenizer.encode(prompt,add_special_tokens=False)
        end=tokenizer.convert_tokens_to_ids('<turn|>')
        if end is None or end==tokenizer.unk_token_id:raise ValueError('Gemma turn token missing')
        label=tokenizer.encode(r['answer'],add_special_tokens=False)+[end]
        if len(prefix)+len(label)>2048:raise ValueError('Longer than app context. Shorten the candidate list.')
        return prefix,label
    encoded=[encode(x) for x in train]; held=[encode(x) for x in test]
    bnb=BitsAndBytesConfig(load_in_4bit=True,bnb_4bit_use_double_quant=True,bnb_4bit_quant_type='nf4',bnb_4bit_compute_dtype=torch.bfloat16,bnb_4bit_quant_storage=torch.bfloat16)
    base=AutoModelForMultimodalLM.from_pretrained(mid,device_map={'':0},dtype=torch.bfloat16,quantization_config=bnb)
    base.config.use_cache=False
    base=prepare_model_for_kbit_training(base,use_gradient_checkpointing=True,gradient_checkpointing_kwargs={'use_reentrant':False})
    config=LoraConfig(r=8,lora_alpha=16,lora_dropout=0.05,bias='none',task_type='CAUSAL_LM',
        target_modules=['q_proj','v_proj','o_proj'],exclude_modules=r'.*(vision_tower|audio_tower|multi_modal_projector|embed_audio|embed_vision).*')
    model=get_peft_model(base,config)
    model.print_trainable_parameters()
    trainables=[(n,p) for n,p in model.named_parameters() if p.requires_grad]
    assert trainables and all(('lora_' in n and 'self_attn' in n) for n,p in trainables)
    def tensor(ids):return torch.tensor([ids],dtype=torch.long,device='cuda')
    @torch.no_grad()
    def evaluate(tag):
        model.eval();rows=[]
        for r,(src,target) in zip(test,held):
            ids=tensor(src)
            pred=model.generate(input_ids=ids,attention_mask=torch.ones_like(ids),max_new_tokens=8,do_sample=False,use_cache=True,pad_token_id=tokenizer.pad_token_id)
            text=tokenizer.decode(pred[0,len(src):],skip_special_tokens=True).strip()
            parsed=re.fullmatch(r'([A-FX])[.]?',text,re.I)
            got=parsed.group(1).upper() if parsed else None
            rows.append({'question':r['question'],'gold':r['answer'],'chosen':got,'correct':got==r['answer']})
        stats={'correct':sum(r['correct'] for r in rows),'total':len(rows),'malformed':sum(r['chosen'] is None for r in rows),'correct_rejections':sum(r['correct'] and r['gold']=='X' for r in rows)}
        print(tag,stats,flush=True)
        (out/f'{tag}.json').write_text(json.dumps(dict(model=mid,stats=stats,rows=rows),indent=2))
    if not args.smoke:evaluate('base')
    model.train()
    params=[p for _,p in trainables];optimizer=torch.optim.AdamW(params,lr=args.lr,weight_decay=0.01)
    random.shuffle(encoded)
    if args.smoke:encoded=encoded[:2]
    accum=8
    for at in range(0,len(encoded),accum):
        batch=encoded[at:at+accum];optimizer.zero_grad(set_to_none=True);running=0
        for prefix,label in batch:
            # Predict only the chosen letter and end-of-turn. No prompt-token loss.
            ids=tensor(prefix+label[:-1])
            with torch.autocast('cuda',dtype=torch.bfloat16):
                logits=model(input_ids=ids,attention_mask=torch.ones_like(ids),use_cache=False,logits_to_keep=len(label)).logits
                loss=F.cross_entropy(logits[0,-len(label):].float(),tensor(label)[0])
            if not torch.isfinite(loss):raise RuntimeError('Non-finite loss')
            (loss/len(batch)).backward();running+=loss.item()
        torch.nn.utils.clip_grad_norm_(params,1.,error_if_nonfinite=True);optimizer.step()
        print(at+len(batch),len(encoded),'loss',round(running/len(batch),4),flush=True)
    if args.smoke:
        print('Smoke run completed. No training checkpoint saved.');return
    model.save_pretrained(out/'adapter',safe_serialization=True)
    processor.save_pretrained(out/'adapter');evaluate('adapter')

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--size',choices=['E2B','E4B'],default='E2B')
    p.add_argument('--dir',type=Path)
    p.add_argument('--lr',type=float,default=0.0001)
    mode=p.add_mutually_exclusive_group()
    for name in ('check','smoke','merge'):mode.add_argument('--'+name,action='store_true')
    run(p.parse_args())

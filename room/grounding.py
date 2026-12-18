"""Local human command encoder. Its output is a hypothesis, never a motor command."""
from pathlib import Path
from functools import lru_cache
import re
from threading import Lock
CLASSES=('other','You','friend','red','blue','yellow','board','stand','sit','stop','relative','fingers')
lock=Lock()
def base():
    from transformers import AutoTokenizer, AutoModel
    p=Path.home()/'.cache/huggingface/hub/models--sentence-transformers--all-MiniLM-L6-v2/snapshots/1110a243fdf4706b3f48f1d95db1a4f5529b4d41'
    return AutoTokenizer.from_pretrained(p,local_files_only=True),AutoModel.from_pretrained(p,local_files_only=True).eval()

@lru_cache(maxsize=1)
def load():
    import torch
    from safetensors.torch import load_file
    torch.set_num_threads(3)
    tokenizer,model=base()
    w=load_file(str(Path(__file__).with_suffix('.safetensors')))
    if w['head.weight'].shape[0]!=len(CLASSES):
        raise ValueError("Command weights do not match the current label set")
    model.encoder.layer[-1].load_state_dict({k[6:]:v for k,v in w.items() if k.startswith('block.')})
    model.eval()
    return tokenizer,model,w['head.weight'],w['head.bias']

def address(message):
    # Separate explicit addressees from the request for both listeners.
    names=r'(Leo|Nia)\b'
    match=re.match(r'^(?:(?:hey|hi|ok|okay|please)[,!\s]+)?'+names+
                   r'(?:[\s,&]+(?:and\s+)?'+names+r')?[,!:\s]*',message.strip(),re.I)
    if match:
        return [n.lower() for n in match.groups() if n],message.strip()[match.end():]
    tail=re.search(r'(?:,\s*|\b(?:here|me|over|please|up|down)\s+)'+names+r'[\s!?.]*$',message,re.I)
    if tail:return [tail[1].lower()],message[:tail.start(1)].strip(' ,')
    return [],message.strip()

def normalize(message, name):
    friend='Nia' if name=='Leo' else 'Leo'
    _,query=address(message)
    query=re.sub(r'\b'+friend+r'\b','your friend',query,flags=re.I)
    return query

def classify(message,name):
    import torch
    query=normalize(message,name)
    with lock,torch.inference_mode():
        tok,model,w,b=load()
        x=tok(query,return_tensors='pt',truncation=True,max_length=48)
        probs=(model(**x).last_hidden_state.mean(1)@w.T+b).softmax(-1)[0]
        idx=int(probs.argmax())
        return CLASSES[idx],round(float(probs[idx]),4)


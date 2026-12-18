"""CPU counterfactual trials over abstract room outcomes, separate from the actual physical tests.
Sample one feasible change at a time. Value is progress in observed goals, no text,
no target action labels, and no hard-coded demonstrations supplied to either resident.
"""
import os
os.environ.update(CUDA_VISIBLE_DEVICES='-1',OMP_NUM_THREADS='2',OPENBLAS_NUM_THREADS='1',MKL_NUM_THREADS='1')
from pathlib import Path
import random,json,sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from decision import ROOT,features,model,rank
from gpu_budget import Nvidia,LIMIT,RESERVE
from sklearn.tree import DecisionTreeRegressor
from sklearn.metrics import mean_absolute_error

items=('pen','ball','spray','eraser','apple')
def scene(r,peer):
    visit=r.choice([None,None,'You',peer])
    item=r.choice([None,None,*items,'apple','apple'])
    recipient=r.choice([None,peer]) if item or not visit else None
    kind=r.choice(['task']*10+['cancel','question','negative','other'])
    if kind!='task':visit=item=recipient=None
    held=r.choice([None,None,None,item,'apple',r.choice(items)])
    goals=dict(kind=kind,visit=visit,item=item,recipient=recipient,confidence=r.choice([.38,1,1,1,1,1,1,1,1,1]))
    senses=dict(right=dict(grip=bool(held),holding=held),visible={r.choice(['You',peer,*items]):{}},blocked=r.random()<.1)
    events=[]
    if r.random()<.43:events.append(dict(type='approach',target=visit or peer,ok=True))
    actions=[dict(type=x) for x in ['wait','stop','defer']]
    actions.extend(dict(type='approach',target=x) for x in ['You',peer,r.choice(items),'blue'])
    if not held:actions.extend(dict(type='pickup',target=x) for x in items)
    if held=='apple':actions.append(dict(type='offer',target=peer,item=held))
    if r.random()<.40:
        # Cluster misses by attempted skill and target. Uniform sampling across
        # individual candidates made several consecutive failures extremely rare.
        option=r.choice([a for a in actions if a['type'] in ('approach','pickup','offer')])
        for _ in range(r.randint(1,3)):
            events.append(dict(**option,ok=False))
    return goals,senses,events,actions

def score(s,b,e,a):
    # Abstract effects describe skills, not paths or movements. The only reward
    # for a task comes from changing requested predicates in the right order.
    k,t=a['type'],a.get('target')
    old=b['right']['holding']
    held=old
    places={y.get('target') for y in e if y['type']=='approach' and y['ok']}
    before=places.copy()
    transferred=None
    if k=='pickup':held=t
    if k=='approach':places.add(t)
    if k=='offer':transferred=t
    kind=s['kind']
    if s['confidence']<.6 or kind=='other':return float(k=='defer')
    if kind in ('question','negative','cancel'):
        return float(k==('stop' if kind=='cancel' else 'wait'))
    visit,item,to=s['visit'],s['item'],s['recipient']
    def progress(visited,grip,given):
        reached=visit is None or visit in visited
        acquired=grip==item if item else bool(grip) or not to
        delivered=given==to if to else False
        return int(reached)+int(reached and acquired)+int(reached and acquired and delivered)
    value=progress(places,held,transferred)-progress(before,old,None)
    failures=sum(1 for y in e if y['type']==k and y.get('target')==t and not y['ok'])
    if k=='defer':return .24
    if k in ('stop','wait'):return 0.
    return min(1,value)-.11-.35*failures

def export(tree):
    tr=tree.tree_
    return [[-1,round(float(tr.value[i,0,0]),6)] if f<0 else
        [int(f),round(float(tr.threshold[i]),4),int(tr.children_left[i]),int(tr.children_right[i])]
        for i,f in enumerate(tr.feature)]

def fit(name,peer,seed,d):
    r=random.Random(seed)
    X=[];y=[]
    for trial in range(20000):
        if trial%500==0 and d.used()>=LIMIT-RESERVE:raise RuntimeError('whole-device memory reserve')
        s,b,e,menu=scene(r,peer)
        for a in menu:
            X.append(features(s,b,e,a))
            y.append(score(s,b,e,a))
    tree=DecisionTreeRegressor(max_depth=18,min_samples_leaf=4,random_state=seed).fit(X,y)
    (ROOT/('decisions-'+name+'.json')).write_text(json.dumps([export(tree)],separators=(',',':')),encoding='utf8')
    model.cache_clear()
    hits=0;count=0
    for j in range(1000):
        s,b,e,menu=scene(r,peer)
        values=rank(name,s,b,e,menu[:-1] if menu[-1]['type']=='defer' else [x for x in menu if x['type']!='defer'])
        score_best=max(score(s,b,e,a) for a in menu)
        hits+=int(score(s,b,e,values[0][1])>=score_best-1e-6)
        count+=1
    print(name,'20000 abstract contexts',len(y),'candidate transitions, validation',hits,'/',count,flush=True)
if __name__=='__main__':
    gpu=Nvidia()
    try:
        fit('Leo','Nia',7211,gpu);fit('Nia','Leo',7212,gpu)
    finally:gpu.close()


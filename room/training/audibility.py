"""CPU extension for failed communication. Learn the change in value when
contact with a requested recipient has been lost. No positions at inference."""
from decisions import export, random, json, ROOT, features, DecisionTreeRegressor, Nvidia, LIMIT, RESERVE
from decision import predict
import math

def sample(r,peer):
    item=r.choice(['apple','ball','eraser','pen','spray'])
    held=r.choice([item,item,item,None,'apple','ball'])
    intent=dict(kind='task',item=item,recipient=peer,visit=r.choice(['You',None]),confidence=.98)
    b=dict(right=dict(holding=held,grip=bool(held)),visible={r.choice(['You',peer,'red']):{}})
    e=[dict(type='approach',target='You',ok=True),dict(type='offer',target=peer,code='unheard',ok=False)]
    # Simulated receiver beyond the acoustic radius. Score possible changes to
    # reachability, with the previous policy supplying all ordinary task values.
    far=r.uniform(8.2,12)
    def point(dist):
        a=r.uniform(0,2*math.pi)
        return dist*math.cos(a),dist*math.sin(a)
    pos={peer:point(far),'You':point(r.uniform(.7,3.7)),'red':point(r.uniform(.6,4.8))}
    actions=[dict(type=k) for k in ('wait','defer','stop')]
    actions.extend(dict(type='approach',target=t) for t in pos)
    if held:actions.append(dict(type='offer',target=peer,item=held))
    else:actions.append(dict(type='pickup',target=item))
    for a in actions:
        q=(0,0)
        if a['type']=='approach':
            dest=pos[a['target']]
            q=tuple(v*(1-min(1,1.2/math.hypot(*dest))) for v in dest)
        contact=math.dist(q,pos[peer])<=8
        attempted=a['type']=='offer'
        predicted=int(attempted and a.get('target')==peer)
        received=int(predicted and contact)
        delta=received-predicted+.94*int(contact)
        yield features(intent,b,e,a),delta if item==held else 0.

def fit(name,peer,seed,gpu):
    r=random.Random(seed)
    X=[];y=[]
    for i in range(3000):
        if i%300==0 and gpu.used()>=LIMIT-RESERVE:raise RuntimeError('GPU reserve')
        for x,v in sample(r,peer):
            X.append(x);y.append(v)
    trees=[export(DecisionTreeRegressor(max_depth=10,min_samples_leaf=8,random_state=seed).fit(X,y))]
    count=hits=0
    for i in range(500):
        for x,v in sample(r,peer):
            hits+=int(abs(predict(trees,x)-v)<.12)
            count+=1
    print(name,len(X),'transitions, validation delta within .12', hits,'/',count)
    (ROOT/('audibility-'+name+'.json')).write_text(json.dumps(trees,separators=(',',':')),'utf8')

if __name__=='__main__':
    gpu=Nvidia()
    try:
        fit('Leo','Nia',444,gpu)
        fit('Nia','Leo',445,gpu)
    finally:gpu.close()

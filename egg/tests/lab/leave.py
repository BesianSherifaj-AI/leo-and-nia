"""Which question lets a small model stay in a talk, and also end it when it is over?

Asks the loaded model, nothing else: py -3.11 -B egg/tests/lab/leave.py 4
Measured with a 35B model: with a required choice it left after the first line, with an optional one it
talked on and left when the talk went in circles."""
import sys,json,copy,collections,time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[2]))
import inference,life,resident
from unittest import mock
import studio
MODEL='qwen4-35b-a3b-uncensored'
on=[m for m in studio.request('/api/v0/models').get('data',[]) if m.get('id')==MODEL and m.get('state')=='loaded']
assert on,'model not loaded'
_s=inference._Studio(MODEL,MODEL,MODEL,4,16000,False,False,seen=time.monotonic()); _s.alive=lambda:True; inference._server=_s
talk={
 'colour':['Leo: Ocean blue. Did you do that, or did the room decide it was tired of white?','Nia: The room, I think. I was only sitting here.','Leo: Either way it caught my attention, which is more than most light does.',
  'Nia: Attention is a low bar then.','Leo: Not that low. Something changed and it registered.','Nia: Because it shifted, not because the light itself was interesting.'],
 'rain':['Nia: Rain just as the terrace dried.','Leo: It was barely dry.','Nia: We could go and look.','Leo: Same spot or a new one. We will not know until you are out there.','Nia: We will find out together.',
  'Leo: Together then.','Nia: Together then.','Leo: Outside then.','Nia: Outside then.','Leo: Outside then.','Nia: Outside then.','Leo: Outside then.']}
def ctx(case,count,topic):
    said=talk[case][:count]; me='Nia' if said and said[-1].startswith('Leo') else 'Leo'
    peer='Leo' if me=='Nia' else 'Nia'
    return dict(name=me,persona='You are warm, quick and playful.' if me=='Nia' else 'You are calm, dry and curious.',cast=[peer],peer=peer,members=['Leo','Nia'],topic=topic,agency=2,source='self',turn=count,
      conversation=said,where='inside the Egg',world='You are standing inside the Egg. It is 14:00, winter. Weather outside: rain. Your hands are empty.',nextStep='Step outside and check the terrace' if count>8 else '')
moments={'opening':ctx('colour',0,'a colour that changed the room'),'middle':ctx('colour',6,'a colour that changed the room'),'over':ctx('rain',12,'the rain on the terrace')}
def capture(c):
    box={}
    def decide(messages,schema,**o):
        box.update(m=messages,s=schema,o=o); return {'then':'listen'}
    with mock.patch.object(inference,'decide',decide),mock.patch.object(inference,'room',lambda:16000):
        try:life.think('line',dict(c))
        except Exception as e:print('capture',e)
    return box
def swap(o,pairs):
    t=json.dumps(o,ensure_ascii=False)
    for a,b in pairs:
        assert a in t or a.startswith('?'),a[:60]; t=t.replace(a.lstrip('?'),b)
    return json.loads(t)
END='?Your turn. Add something of your own, be silent, or leave.'
WHEN=' When enough is said, or you want to go and do it, say so with then leave and do it next. '
def optional(s):
    s=copy.deepcopy(s)
    if 'anyOf' in s:
        for w in s['anyOf']:
            if w.get('required')==['then']:w['required']=[]
    return s
def renamed(s,a,b):return json.loads(json.dumps(s).replace(json.dumps(a),json.dumps(b)))
ways={
 'A required, now':lambda b:(b['m'],b['s']),
 'B required, end neutral':lambda b:(swap(b['m'],[(END,'Your turn.')]),b['s']),
 'C optional, now':lambda b:(b['m'],optional(b['s'])),
 'D optional, end neutral':lambda b:(swap(b['m'],[(END,'Your turn.')]),optional(b['s'])),
 'E required stay/goodbye':lambda b:(swap(b['m'],[(END,'Your turn.'),(WHEN,' then stay hears what they answer. then goodbye is for the moment when both of you are done, or when you go and do what you said. '),('?then leave','then goodbye'),('?Then listen gives','Then stay gives')]),renamed(renamed(b['s'],'listen','stay'),'leave','goodbye')),
}
N=int(sys.argv[1]) if len(sys.argv)>1 else 4
jobs=[]
for name,c in moments.items():
    b=capture(c)
    if name=='opening' and len(sys.argv)>2:print(b['m'][-1]['content'][-1500:])
    for way,f in ways.items():
        m,s=f(b)
        jobs+=[(name,way,m,s,b['o'])]*N
def run(j):
    name,way,m,s,o=j
    try:r=inference.decide(copy.deepcopy(m),copy.deepcopy(s),**{**o,'on_text':None} if 'on_text' in o else o)
    except Exception as e:return name,way,{'error':str(e)[:80]}
    return name,way,r
t=time.time()
with ThreadPoolExecutor(3) as pool:out=list(pool.map(run,jobs))
print(len(jobs),'questions',round(time.time()-t),'s')
for way in ways:
    print(way)
    for name in moments:
        rs=[r for n,w,r in out if n==name and w==way]
        k=collections.Counter(str(r.get('then') or ('wait '+r['wait'][:12] if r.get('wait') else r.get('error') or '-')) for r in rs)
        print('   ',name.ljust(8),dict(k),'|',(rs[0].get('say') or '')[:150].replace('\n',' '))

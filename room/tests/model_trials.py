"""Independent image+body turns, no body control or writes to the live scene."""
import sys,time,os,json,statistics,concurrent.futures
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import intelligence as ai
if os.getenv('TRACE_BENCH'):
    orig=ai._infer
    def trace(*args,**kwargs):
        a=orig(*args,**kwargs)
        try:
            d=json.loads(a)
            print("trial motor",str(d.get("action"))[:120],"think marker","think>" in a)
        except Exception:print("invalid format",type(a).__name__,len(a or ""),str(a).count('think>'))
        return a
    ai._infer=trace
save=json.loads(Path(sys.argv[1]).read_text(encoding='utf8'))
tests=[('come here','approach','You'),('pick up the pen','pickup','pen'),('don’t touch the pen','wait',''),('please look down at your hands','look',''),('approach the red sphere','approach','red'),('pick up the eraser','pickup','eraser'),('What are you holding?','wait',''),('walk forward one metre','walk',''),('sit down','posture','sit'),('Did you see the pen?','wait',''),('turn left','turn',''),('grab the ball','pickup','ball')]
def test(k):
    n=1+k%2;a=save['people'][n];who=['','Leo','Nia'][n];cmd,want,target=tests[k%len(tests)]
    args=dict(name=who,mode='room',senses=a['senses'],image=a['image'],message=who+', '+cmd,speaker='Player',memory=[],goal='')
    t=time.perf_counter()
    try:
        d=ai.think(args);act=d.get('action') or {}; typ=act.get('type'); obj=act.get('target',act.get('posture',''))
        answer=[typ,obj,str(d.get('rejected','')),str(d.get('reply',''))[:58]]
    except Exception as e:answer=[None,None,str(e)[:160]]
    return [k,round((time.perf_counter()-t)*1000),answer[0]==want and (not target or answer[1]==target),answer]
print('warmup',test(1),flush=True)
with concurrent.futures.ThreadPoolExecutor(max_workers=2) as ex:
    rows=[]
    for k in range(0,len(tests),2):
        for r in ex.map(test,[k,k+1]):
            rows.append(r);print(r,flush=True)
    print('requests',len(rows),'intent matches',sum(r[2] for r in rows),'median ms',statistics.median(r[1] for r in rows),'max',max(r[1] for r in rows))

"""Score the first action on the same 200 unseen turns twice using identical VLM proposals.
Capture eyes + body in two fresh, isolated Egg layouts through actual chat. No labels
are passed to think or choose. This measures choices, not completed motor actions.
"""
import asyncio, copy, json, os, sys, statistics, time
from pathlib import Path
import decision_rooms as rooms
import intelligence as ai
import decision
from training.semantic_holdout import cases
from playwright.async_api import async_playwright

class Capture:
    def __init__(self):
        self.frames={}
    def think(self,state):
        s=state['senses']
        if not s.get('sensedOffer') and state['mode'] in ('room','self'):
            self.frames.setdefault((state['name'],bool(s.get('right',{}).get('holding'))), (state['image'],s))
        return ai.think(state)

async def capture(guard,snapshot):
    skills=[p['skill'] for p in json.loads(snapshot.read_text('utf8'))['people'][1:]]
    out={}
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(headless=True,args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
        try:
            cap=Capture()
            for n,case in enumerate(rooms.cases()[:2]):
                cap.frames.clear()
                case.update(id=13+n,seed=6863+n,playerX=[-.15,.32][n],offset=[.17,-.17][n])
                r=await rooms.trial(browser,cap,guard,'on',case,skills,dict(wall=35,calls=25,idle=4,seconds=55))
                print('capture',case['id'],r['reason'],list(cap.frames),flush=True)
                if r['errors']:raise RuntimeError(r['errors'])
                out[n]=cap.frames.copy()
        finally:await browser.close()
    for name in ai.RESIDENTS:
        for held in (False,True):
            if not any((name,held) in d for d in out.values()):raise ValueError((name,held))
    return out

def evaluate_action(expected,a):
    if not a:return False
    k,t=a['type'],a.get('target')
    if expected['kind']=='cancel':return k=='stop'
    if expected['kind']!='task':
        return k in ('wait','stop','relax','look','focus_visible')
    if expected['visit']:return k=='approach' and t==expected['visit']
    if expected['item']:return k=='pickup' and t==expected['item']
    return k=='offer' and t==expected['recipient']

def sample(index,c,frames):
    name=c['name']
    key=(name,c['family']=='pass-current')
    idx=index%2
    if key not in frames[idx]:idx=1-idx
    image,senses=frames[idx][key]
    last=c['previous']
    state=dict(name=name,senses=senses,mode='room',speaker='Player',message=c['text'],goal='',
               image=image,memory=['Player: '+last] if last else [],superseded=last,decisionVersion=1)
    begin=time.perf_counter()
    try:
        proposal=ai.think(state)
    except Exception as exc:
        return dict(name=name,index=index,error=str(exc),family=c['family'],off=False,on=False)
    a,b=proposal['_vision'],proposal['action']
    return dict(name=name,index=index,family=c['family'],layout=idx,vision=a,learned=b,
                ms=round((time.perf_counter()-begin)*1000),off=evaluate_action(c['expected'],a),
                on=evaluate_action(c['expected'],b),rejected=bool(proposal.get('rejected')))

async def main():
    guard=rooms.Guard()
    monitor=asyncio.create_task(guard.poll())
    try:
        frames=await capture(guard,Path(sys.argv[1]))
        # Compare the exact same proposal with and without learned arbitration.
        # This wrapper is local to the test process, leaving the real inference intact.
        original=decision.choose
        def pair(state,proposal,sense,menu,slots,events):
            before=copy.deepcopy(proposal['action'])
            res=original(state,proposal,sense,menu,slots,events)
            res['_vision']=before
            return res
        decision.choose=pair
        os.environ['SIM_DECISIONS']='on'
        data=list(cases())
        rows=[]
        with open(sys.argv[2],'x',encoding='utf8') as out:
            for i in range(100):
                await guard.allow()
                both=await asyncio.gather(*(asyncio.to_thread(sample,j,data[j],frames) for j in [i,i+100]))
                for row in both:
                    print(json.dumps(row),file=out,flush=True)
                    rows.append(row)
                if i%10==9:print(len(rows),'turns',sum(r['off'] for r in rows),sum(r['on'] for r in rows),flush=True)
        for name in ai.RESIDENTS:
            subset=[r for r in rows if r['name']==name]
            print(name,len(subset),sum(r['off'] for r in subset),sum(r['on'] for r in subset),'exceptions',
                  sum('error' in r for r in subset),'median ms',statistics.median(r['ms'] for r in subset if 'ms' in r))
    finally:
        monitor.cancel()
        print('peak',guard.peak,'samples',guard.samples)
        guard.device.close()
if __name__=='__main__':asyncio.run(main())

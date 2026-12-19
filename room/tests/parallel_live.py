"""Read-only LM Studio probe. No traffic to either room or changes to a save."""
from agency_brain import sample,ai
from concurrent.futures import ThreadPoolExecutor
import threading
import time
import json

def run():
    lock=threading.Lock()
    simultaneous={n:0 for n in ai.RESIDENT_MODELS.values()}
    peak=dict(simultaneous)
    total=0
    complete=ai._completion
    def timed(payload,**kw):
        nonlocal total
        alias=payload['model']
        with lock:
            simultaneous[alias]+=1
            peak[alias]=max(peak[alias],simultaneous[alias])
            total=max(total,sum(simultaneous.values()))
        try:
            return complete(payload,**kw)
        finally:
            with lock:
                simultaneous[alias]-=1
    ai._completion=timed
    def act(name):
        frame=sample(name,'self')
        instance=ai.RESIDENT_MODELS[name]
        frame.update(profile=dict(thinking=instance,vision=instance),
            roleMemory=dict(owner=name,private=False,turn=1,notes={k:[] for k in ai.parallel.ROLES}))
        start=time.monotonic()
        answer=ai.think(frame)
        result=answer.get('consultation')
        assert result and result['model']==instance and answer.get('action'),answer
        roles=result['roles']
        assert len(roles)==4 and all(0<v['tokens']<result['budget']-result['reserve'] for v in roles.values())
        return dict(name=name,action=answer['action']['type'],seconds=round(time.monotonic()-start,3),
                    usage={k:[r['tokens'],r['ms']] for k,r in roles.items()})
    try:
        with ThreadPoolExecutor(2) as pool:
            answers=list(pool.map(act,ai.RESIDENT_MODELS))
        print(json.dumps(dict(answers=answers,peak=peak,total=total)))
        assert total==8 and list(peak.values())==[4,4]
    finally:
        ai._completion=complete

if __name__=='__main__':run()

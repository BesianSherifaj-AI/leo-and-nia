"""Real resident decisions on the disposable port. No automatic movement or scripted answers."""
from shared import *
import math
from pathlib import Path
import sys

async def play():
    assert url=='http://127.0.0.1:18743'
    async with ClientSession() as c:
        ws=await join(c)
        f=await until(ws,lambda x:x['type']=='full')
        if f['paused']:f=await change(ws,{'type':'pause','value':False},lambda x:not x['paused'])
        f=await reset(ws,'all',f['session'])
        results=[]
        async def say(name,text,goal=''):
            nonlocal f
            wanted=[name] if name else ['Leo','Nia']
            done=set()
            t=time.monotonic()
            await ws.send_json(dict(type='chat',to=name,text=text))
            while len(done)<len(wanted):
                f=await until(ws,lambda x:True,8)
                assert time.monotonic()-t<17,'No decision in time'
                for who,p in zip(('Leo','Nia'),f['people'][1:]):
                    b=p['brain']
                    if who not in wanted or who in done or b['context'].get('message')!=text:continue
                    done.add(who)
                    assert b['context']['mode']==('private' if name else 'room')
                    reply=next((e['text'] for e in reversed(b['history']) if e['kind']=='chat' and e['from']==who and e['at']>=b['receivedAt']),'')
                    r=dict(name=who,mode=b['context']['mode'],text=text,ms=round((time.monotonic()-t)*1000),infer=b['latency'],
                         command=b['action'],reply=reply,expired=b['expired'])
                    if goal:
                        s0=p
                        f=await until(ws,lambda x:x['now']>=b['receivedAt']+.86)
                        p=f['people'][1 if who=='Leo' else 2]
                        movement=math.dist((s0['x'],s0['z']),(p['x'],p['z']))
                        dx,dz=p['x']-s0['x'],p['z']-s0['z']
                        sn,cs=math.sin(s0['angle']),math.cos(s0['angle'])
                        r['actual']=dict(forward=round(dx*sn+dz*cs,3),lateral=round(dz*sn-dx*cs,3),posture=p['posture'],pitch=round(math.degrees(p['pitch'])),walk=round(movement,2),
                            turn=round(math.degrees(math.remainder(s0['angle']-p['angle'],2*math.pi))),fingers=p['hands']['right']['fingers'])
                        r['met']={'look':abs(r['actual']['pitch']+45)<=10,'sit':p['posture']=='sit','stand':p['posture']=='stand',
                           'walk':.32<=r['actual']['forward']<=.58 and abs(r['actual']['lateral'])<.1,
                           'turn':abs(r['actual']['turn']-45)<=12,
                           'index':p['hands']['right']['fingers'][1]>.5 and max(v for j,v in enumerate(p['hands']['right']['fingers']) if j!=1)<.4}[goal]
                        r['met']=r['met'] and (r['command'] or {}).get('type')=={'look':'look','sit':'posture','stand':'posture','walk':'walk','turn':'turn','index':'hand'}[goal]
                    print(who,r['ms'],r['command'],reply[:80],r.get('met',''),flush=True)
                    results.append(r)
        await say('',"Hi, both of you. Tell me your name in one short sentence.")
        await say('Leo','Please remember our private passphrase, cobalt lighthouse. Repeat it once to me.')
        await say('Nia','Please remember our private passphrase, silver willow. Repeat it once to me.')
        for person,task,goal in [
         ('Leo','Look down 45 degrees toward your hands.','look'),
         ('Nia','Sit down now, please.','sit'),
         ('Nia','Please stand up.','stand'),
         ('Leo','Curl only the index finger of your right hand. Keep the others open.','index'),
         ('Nia','Please turn your body 45 degrees to your right.','turn'),
         ('Leo','Please walk forward half a metre.','walk')]:
            await say(person,task,goal)
        for who,word in [('Leo','cobalt lighthouse'),('Nia','silver willow')]:
            await say(who,'What was our private passphrase? Please repeat the two words.')
            results[-1]['recall']=word in results[-1]['reply'].lower()
        await say('','What object do you see right now?')
        f=await change(ws,dict(type='pause',value=True),lambda s:s['paused'] and s['type']=='full')
        for who,p,hidden in [('Leo',one(f),'silver willow'),('Nia',two(f),'cobalt lighthouse')]:
            assert hidden not in json.dumps(p['brain']).lower(), 'private data crossed residents'
            for word in ('silver willow','cobalt lighthouse'):
                assert word not in json.dumps(p['brain']['context']).lower()
        print('Score',len(results),'turns',sum(bool(r['reply']) for r in results),'spoken',sum(r.get('met',0) for r in results),'/6 physical',sum(r.get('recall',0) for r in results),'/2 recall',statistics.median(r['ms'] for r in results),'median ms')
        if len(sys.argv)>1:Path(sys.argv[1]).write_text(json.dumps(results,indent=1),'utf8')
        await ws.close()
if __name__=='__main__':asyncio.run(play())
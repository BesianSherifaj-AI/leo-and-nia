"""Run on disposable cloud rooms only. Check observed effects via the public viewer protocol."""
import argparse,asyncio,json,math,time
from pathlib import Path
import aiohttp

arena={'jump':'jump','salute':'salute','wave':'wave','point':'point','push':'push the crate',
       'climb':'climb the steps','grip_bars':'grip the parallel bars'}
requests={**arena,'carry':'pick up the pen and walk backward','drop':'pick up the apple and then drop the apple',
          'pen':'pick up the pen','apple':'pick up the apple','cancel':'go to the whiteboard',
          'floor':'pick up the apple and then drop the apple','button':'press the button'}
fixtures={**{k:'arena-'+k for k in arena},'carry':'view-pen','pen':'view-pen','drop':'view-apple','floor':'floor-apple','apple':'view-apple'}
clock=time.monotonic
def direction(h):return [h[k].get('holding') for k in ('left','right') if h[k].get('grip')]
def person(x,owner):return next(p for p in x['people'] if p['owner']==owner)
def height(x,key):return next(o['p'][1] for o in x['physics']['bodies'] if o['key']==key)
def stats(a):
    b=a['brain']
    return dict(stale=b['stale'],expired=b['expired'],distance=round(a['distance'],3),status=b['status'],
                action=(b.get('action') or {}).get('type') if isinstance(b.get('action'),dict) else None)
def objective(a):
    b=a['brain']
    return ((b.get('experience') or {}).get('private') or {}).get('objective') or (b['objective'] if b['secret'] else None) or {}
async def frame(ws):
    while True:
        x=await ws.receive_json(timeout=8)
        if x['type'] in ('full','frame'):return x
        if x['type']=='offline':raise RuntimeError('offline')

async def run(port,owners,args):
    async with aiohttp.ClientSession() as session,session.ws_connect('http://127.0.0.1:'+str(port)+'/sync',max_msg_size=33554432) as ws:
        await ws.send_json(dict(type='viewer'))
        x=await frame(ws)
        assert x.get('solo')==(owners[0] if len(owners)==1 else None)
        await ws.send_json(dict(type='pause',value=False))
        for index,group in enumerate(args.cases.split(',')):
            tests=group.split('+')
            if len(tests)==1:tests*=len(owners)
            assert len(tests)==len(owners)
            fixture=fixtures.get(tests[0],'open') if len(owners)==1 else ''
            old=x['session']
            await ws.send_json(dict(type='reset',scope='room',fixture=fixture,fresh=True,variation=args.layout))
            async with asyncio.timeout(10):
                while x['session']<=old or x['type']!='full':x=await frame(ws)
            if fixture:assert x['loadedFixture']==[fixture,args.layout],x.get('loadedFixture')
            await ws.send_json(dict(type='speed',value=args.speed))
            start=clock()
            base=x['now']
            records={}
            for owner,test in zip(owners,tests):
                a=person(x,owner)
                msg=owner+', please '+requests[test]+'.'
                p=(a.get('practice') or {})
                records[owner]=dict(name=owner,task=test,request=msg,prior=p.get(test,{}).get('passed',0),
                    imported=p.get('imported',{}).get('skills',[]),before=stats(a),events=[],latencies=[],errors=[],
                    peakY=0,carry=0,drop=0,success=False,peakLoad=0,rate=args.speed,layout=args.layout,port=port)
                await ws.send_json(dict(type='chat',to=owner,text=msg))
            seen=set()
            while clock()-start<args.timeout:
                x=await frame(ws)
                for owner,r in records.items():
                    if r.get('done'):continue
                    test=r['task']
                    a=person(x,owner)
                    b=a['brain']
                    hands=direction(a['hands'])
                    s=a['senses'].get('movementSkill') or {}
                    r['peakLoad']=max(r['peakLoad'],s.get('supportN',0))
                    r['peakY']=max(r['peakY'],round(a.get('y',.016)-.016,3))
                    r['end']=stats(a)
                    r['held']=hands
                    r['actualRate']=x['rate']
                    r['simSec']=round(x['now']-base,2)
                    r['wallSec']=round(clock()-start,2)
                    stamp=(owner,b['receivedAt'])
                    if b['latency'] and stamp not in seen and b['receivedAt'] is not None and b['receivedAt']>=base:
                        seen.add(stamp)
                        r['latencies'].append(b['latency'])
                    for e in b['history']:
                        if e['at']>=base and e['kind']=='error' and e not in r['errors']:r['errors'].append(e)
                    o=objective(a)
                    if o.get('request')==r['request']:
                        r.update(events=o['events'],verified=bool(o.get('verified')),reason=o.get('reason'),closed=o['closed'])
                    if test=='cancel' and not r.get('stop') and (a.get('motion') or a.get('navigation') or r['wallSec']>4):
                        await ws.send_json(dict(type='chat',to=owner,text='Stop now.'))
                        r['stop']=r['wallSec']
                    if test=='cancel':
                        if r.get('stop') and b['status']=='stop' and not a.get('motion') and not a.get('velocity'):
                            r.update(done=True,success=True)
                        continue
                    if 'pen' in hands:
                        first=r.setdefault('grasp',[a['x'],a['z']])
                        r['carry']=max(r['carry'],round(math.hypot(a['x']-first[0],a['z']-first[1]),3))
                    if 'apple' in hands:r['heldY']=max(r.get('heldY',0),height(x,'apple'))
                    elif r.get('heldY'):r['drop']=max(r['drop'],round(r['heldY']-height(x,'apple'),3))
                    if not r.get('closed'):continue
                    measured=(a.get('practice') or {}).get(test,{}).get('passed',0)>r['prior'] if test in arena else True
                    if test=='carry':measured='pen' in hands and r['carry']>.12
                    if test in ('drop','floor'):measured='apple' not in hands and r['drop']>.1
                    if test in ('pen','apple'):measured=test in hands
                    if test=='grip_bars':measured=measured and r['peakLoad']>400
                    if test=='jump':measured=measured and r['peakY']>.14 and a['y']<.02
                    if r['verified'] and measured:r.update(done=True,success=True)
                    elif r['wallSec']-r.setdefault('closedAt',r['wallSec'])>1.5:r['done']=True
                if all(r.get('done') for r in records.values()):break
            for r in records.values():
                with args.out.open('a') as fp:fp.write(json.dumps(r)+'\n')
                print(r['name'],r['task'],r['success'],r['wallSec'],r.get('actualRate'),r.get('events',[])[-1:],flush=True)
        await ws.send_json(dict(type='pause',value=True))
        await frame(ws)

async def main():
    cli=argparse.ArgumentParser()
    cli.add_argument('--first',type=int,required=True)
    cli.add_argument('--pair',action='store_true')
    cli.add_argument('--speed',type=int,choices=[1,2],default=1)
    cli.add_argument('--layout',type=int,default=2)
    cli.add_argument('--timeout',type=int,default=22)
    cli.add_argument('--out',type=Path,required=True)
    cli.add_argument('--cases',default='salute,jump,wave,point,grip_bars,climb,push')
    args=cli.parse_args()
    args.out.touch(exist_ok=False)
    if args.pair:await run(args.first,['Leo','Nia'],args)
    else:await asyncio.gather(run(args.first,['Leo'],args),run(args.first+1,['Nia'],args))
if __name__=='__main__':asyncio.run(main())

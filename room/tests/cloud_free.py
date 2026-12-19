"""Observe six disposable pairs, with no player input after a fresh reset."""
import argparse
import asyncio
import json
from pathlib import Path
import time

import aiohttp
from cloud_live import frame, person

NAMES=('Leo','Nia')

async def observe(client,room,dest,seconds):
    base=f'http://127.0.0.1:{18800+room}/sync'
    async with client.ws_connect(base,max_msg_size=33554432) as ws:
        await ws.send_json(dict(type='viewer'))
        initial=await frame(ws)
        assert not initial.get('solo')
        try:
            await ws.send_json(dict(type='pause',value=True))
            for scope in ('minds','room'):
                await ws.send_json(dict(type='reset',scope=scope))
            await ws.send_json(dict(type='pause',value=False))
            async with asyncio.timeout(15):
                while True:
                    x=await frame(ws)
                    if x['session']>=initial['session']+2 and x['type']=='full':break
            session=x['session']
            begin=x['now']
            start=time.monotonic()
            actions={name:[] for name in NAMES}
            origin={name:person(x,name)['distance'] for name in NAMES}
            seen=set()
            public=[]
            errors=[]
            turns=[]
            processed=set()
            serial=0
            while time.monotonic()-start<seconds:
                x=await frame(ws)
                assert x['session']==session
                for e in x['log']:
                    if e['id']<=serial:continue
                    serial=e['id']
                    assert e['from']!='You'
                    if e['from'] not in NAMES or e.get('to') or e['at']<begin:continue
                    b=person(x,e['from'])['brain']
                    ctx=b.get('context') or {}
                    peer=ctx.get('mode')=='peer' and e['at']==b.get('receivedAt')
                    prompt=ctx.get('message') if peer else None
                    heard_at=ctx.get('heardAt')
                    source=next((p for p in reversed(public) if peer and p['name']!=e['from'] and
                                 p['text']==prompt and (heard_at is None or p['at']==round(heard_at-begin,2))),None)
                    public.append(dict(id=e['id'],name=e['from'],at=round(e['at']-begin,2),text=e['text'],
                                       heard=prompt,reply=bool(source),parent=source['id'] if source else None,
                                       wall=round(time.monotonic()-start,3),ms=b.get('latency')))
                for name in NAMES:
                    b=person(x,name)['brain']
                    ctx=b.get('context') or {}
                    received=b.get('receivedAt')
                    if received is not None and received>=begin and (name,received) not in processed:
                        processed.add((name,received))
                        heard_at=ctx.get('heardAt')
                        turns.append(dict(name=name,mode=ctx.get('mode'),heard=ctx.get('message'),
                            heardAt=round(heard_at-begin,2) if heard_at is not None else None,
                            started=round(b['capturedAt']-begin,2),finished=round(received-begin,2),
                            latency=b.get('latency'),expired=b.get('expired'),stale=b.get('stale'),
                            spoke=any(e['from']==name and e['at']==received for e in x['log'])))
                    for e in b['history']:
                        key=(e['at'],name,e['kind'],e['text'])
                        if e['at']<begin or key in seen:continue
                        seen.add(key)
                        if e['kind']=='error':errors.append([name,e['text']])
                        if e['kind']=='intent':
                            a=json.loads(e['text'])
                            actions[name].append(dict(at=round(e['at']-begin,2),action=a))
            result=dict(room=room,actions=actions,public=public,turns=turns,errors=errors,wall=round(time.monotonic()-start,2),
                        simulated=round(x['now']-begin,2),
                        distance={n:round(person(x,n)['distance']-origin[n],2) for n in NAMES})
        finally:
            await ws.send_json(dict(type='pause',value=True))
            async with asyncio.timeout(10):
                while not (await frame(ws)).get('paused'):pass
        (dest/f'room{room}.json').write_text(json.dumps(result,indent=2))
        print(room,[len(a) for a in actions.values()],len(public),len(errors),flush=True)

async def main(args):
    args.dest.mkdir(parents=True,exist_ok=False)
    async with aiohttp.ClientSession() as client:
        await asyncio.gather(*(observe(client,i,args.dest,args.seconds) for i in range(6)))

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('dest',type=Path)
    p.add_argument('--seconds',type=int,default=90)
    asyncio.run(main(p.parse_args()))

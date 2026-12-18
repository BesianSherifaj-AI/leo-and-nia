"""Visible real-time audit. Sends only chat, with an explicit --live opt-in.
Stop on interference, lost GPU headroom or paused simulation. Does not move the viewer.
"""
import json, time, math, argparse, asyncio
import aiohttp
from decision_budget import Nvidia, check

async def run(opts):
    gpu=Nvidia()
    check(gpu,0)
    async with aiohttp.ClientSession() as client, client.ws_connect('http://127.0.0.1:18742/sync',max_msg_size=33554432) as ws:
        await ws.send_json({'type':'viewer'})
        started=time.perf_counter()
        sent=False
        follow=False
        peak=0
        last=None
        records=0
        oldExchange=None
        sawOffer=False
        first=None
        while time.perf_counter()-started<opts.seconds:
            f=await ws.receive_json(timeout=6)
            if f.get('type')=='offline':raise RuntimeError('Engine offline')
            if not sent and f.get('type')!='full' or 'people' not in f:continue
            peak=max(peak,gpu.used())
            check(gpu,0)
            x=f.get('exchange') or {}
            who=1 if opts.giver=='Leo' else 2
            b=f['people'][who]['brain']
            obj=b.get('objective') or {}
            people=f['people']
            dist=lambda p:round(math.hypot(p['x']-people[0]['x'],p['z']-people[0]['z']),2)
            if f['paused']:raise RuntimeError('Paused')
            if not sent:
                if x.get('active') or f.get('challenge') or any(p['study'].get('active') for p in people[1:]):raise RuntimeError('Room in use')
                if not opts.direct and dist(people[who])>8:raise RuntimeError('Out of range')
                before=obj.get('id',0)
                base=f['serial']
                oldExchange=x
                start=f['now']
                started=time.perf_counter()
                await ws.send_json(dict(type='chat',text=opts.prompt,to=opts.giver if opts.direct else ''))
                sent=True
                print(json.dumps(dict(text=opts.prompt,base=base,rate=f['rate'],start=start)),flush=True)
            wall=round(time.perf_counter()-started,3)
            if any(m['from']=='You' and m['id']>base and m['text'] not in (opts.prompt,opts.follow) for m in f.get('log',[])):
                print('{"stopped":"other human input"}');break
            active=bool(obj.get('id',0)>before)
            if active and first is None:first=wall
            if opts.follow and active and not follow and wall-first>=.35:
                follow=True
                if not opts.direct and dist(people[who])>8:raise RuntimeError('Out of range for correction')
                await ws.send_json(dict(type='chat',text=opts.follow,to=opts.giver if opts.direct else ''))
                print(json.dumps(dict(text=opts.follow,wall=wall)),flush=True)
            if x.get('mode')=='ordinary' and x.get('giver')==opts.giver and x!=oldExchange:sawOffer=True
            hands=[p['hands']['right'] for p in people[1:]]
            actors=[(p['brain'].get('action') or {}).get('type') for p in people[1:]]
            events=obj.get('events',[]) if active else []
            slots=obj.get('slots') if active else None
            row=dict(wall=wall,sim=round(f['now']-start,3),actions=actors,metres=dist(people[who]),
                     grips=[h.get('holding') if h.get('grip') else None for h in hands],
                     left=[p['hands']['left'].get('holding') if p['hands']['left'].get('grip') else None for p in people[1:]],slots=slots,
                     outcomes=events,closed=obj.get('closed') if active else None,verified=obj.get('verified') if active else None,
                     repairs=b.get('verifiedRepairs'),code=x.get('code') if sawOffer else None,
                     shared=x.get('shared') if sawOffer else None,solo=x.get('solo') if sawOffer else None,
                     ok=x.get('ok') if sawOffer else None,peak=peak)
            sig=[row[k] for k in ('actions','grips','left','slots','outcomes','closed','repairs','code','ok')]+[bool(row['shared']),bool(row['solo'])]
            if last!=sig or wall>=records:
                print(json.dumps(row,ensure_ascii=False),flush=True)
                last=sig;records=wall+3
            if active and obj.get('closed') and (not opts.follow or follow and obj.get('latest')==opts.follow):
                if opts.follow or not sawOffer or not x.get('active'):break
        print(json.dumps(dict(first=first,finished=wall,verified=row['verified'],peak=peak)),flush=True)
    gpu.close()

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--live',action='store_true',required=True)
    p.add_argument('--giver',choices=('Leo','Nia'),required=True)
    p.add_argument('--prompt',required=True)
    p.add_argument('--follow')
    p.add_argument('--direct',action='store_true')
    p.add_argument('--seconds',type=int,default=90)
    asyncio.run(run(p.parse_args()))

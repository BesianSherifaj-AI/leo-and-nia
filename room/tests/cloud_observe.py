"""Watch voluntary decisions and test delivery to a free-to-decline partner in a disposable pair."""
import argparse,asyncio,json,time
from pathlib import Path
import aiohttp
from cloud_live import frame,person,objective,direction

async def trial(cli):
    path=cli.dest
    path.mkdir(parents=True,exist_ok=False)
    async with aiohttp.ClientSession() as c,c.ws_connect('http://127.0.0.1:'+str(cli.port)+'/sync',max_msg_size=33554432) as ws:
        await ws.send_json(dict(type='viewer'))
        x=await frame(ws)
        assert not x['solo']
        await ws.send_json(dict(type='pause',value=False))
        for label in cli.cases.split(','):
            old=x['session']
            await ws.send_json(dict(type='reset',scope='room'))
            while old==x['session'] or x['type']!='full':x=await frame(ws)
            start=x['now']
            t=time.monotonic()
            out=dict(test=label,session=x['session'],start=start)
            names=['Leo','Nia']
            if label!='explore':
                giver,item=label.split('-')
                receiver=next(p for p in names if p!=giver)
                request=f'{giver}, please pick up the {item} and give it to {receiver}.'
                await ws.send_json(dict(type='chat',to=giver,text=request))
                out.update(request=request,success=False)
            log={name:[] for name in names}
            seen=set()
            while time.monotonic()-t<(cli.seconds if label=='explore' else 54):
                x=await frame(ws)
                for name in names:
                    a=person(x,name)
                    for e in a['brain']['history']:
                        if e['at']<start or e['kind'] not in ('intent','outcome','error'):continue
                        key=(name,e['at'],e['kind'],e['text'])
                        if key in seen:continue
                        seen.add(key)
                        log[name].append([round(e['at']-start,2),e['kind'],e['text'][:170]])
                if label!='explore':
                    g,b=person(x,giver),person(x,receiver)
                    o=objective(g)
                    if o.get('request')!=request:continue
                    out.update(events=o['events'],giver=direction(g['hands']),receiver=direction(b['hands']))
                    if o.get('closed'):
                        out.update(reason=o.get('reason'),success=bool(o.get('verified') and
                            item in out['receiver'] and item not in out['giver']))
                        break
            out.update(log=log,simulated=round(x['now']-start,2),wall=round(time.monotonic()-t,2),
                distance={n:round(person(x,n)['distance'],2) for n in names})
            (path/(label+'.json')).write_text(json.dumps(out,indent=2))
            print(label,out.get('success'),out.get('reason'),out['distance'],out['wall'],flush=True)
        await ws.send_json(dict(type='pause',value=True))
        await frame(ws)

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('port',type=int)
    p.add_argument('dest',type=Path)
    p.add_argument('--seconds',type=int,default=75)
    p.add_argument('--cases',default='explore,Leo-pen,Nia-apple')
    asyncio.run(trial(p.parse_args()))

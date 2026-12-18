"""Ask in chat on isolated port. Both model decisions must come from LM Studio."""
from shared import *
import sys
async def run():
    async with ClientSession() as client:
        ws=await join(client)
        f=await until(ws,lambda f:f['type']=='full')
        if f['paused']:
            await change(ws,{'type':'pause','value':False},lambda x:not x['paused'])
        msg=sys.argv[1] if len(sys.argv)>1 else 'Leo, go grab the apple and give it to Nia.'
        await ws.send_json(dict(type='chat',to='Leo',text=msg))
        seen=set()
        async def consume():
            prev=None
            async for m in ws:
                f=m.json()
                if f['type'] not in ['frame','full']:continue
                for p in f['people'][1:]:
                    b=p['brain']
                    c=b.get('context') or {}
                    if c.get('name') in seen:continue
                    if c.get('message')==msg or c.get('invitation')=='handoff':
                        seen.add(c['name'])
                        print(c['name'],b['action'],b['goal'],c.get('lessons'),flush=True)
                        if (b.get('action') or {}).get('type') not in ['offer_apple','receive_apple']:return False
                s=f.get('exchange')
                if not s or 'Leo' not in seen:continue
                if s['status']!=prev:
                    prev=s['status']
                    print(round(f['now'],1),s['status'],s.get('shared'),s.get('solo'),flush=True)
                if not s['active']:
                    return s['ok'] and s['shared'] and s['solo']>=60 and two(f)['hands']['right'].get('holding')=='apple' and len(seen)==2
        result=await asyncio.wait_for(consume(),90)
        await ws.close()
        assert result
asyncio.run(run())
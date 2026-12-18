"""Record what the two local models actually chose. No success inferred from chat."""
from shared import *
async def main():
    async with ClientSession() as client:
        ws=await join(client)
        f=await until(ws,lambda f:f['type']=='full')
        await ws.send_json({'type':'pause','value':False})
        for name,p,question in [
            ('Nia',two,'Look down at your hands. What can you see?'),
            ('Leo',one,'Can you lift your right hand and bend just your index finger?'),
            ('Leo',one,'Please offer the red apple to Nia.'),
            ('Nia',two,'Can you kick the green ball?'),
            ('Leo',one,'Please pick up the pen and draw something on the board.'),
            ('Nia',two,'What can you actually see on the board now?')]:
            await ws.send_json({'type':'chat','to':name,'text':question})
            f=await until(ws,lambda f:p(f)['brain']['context'].get('message')==question)
            b=p(f)['brain']
            print(name,question,b['action'],b['latency'],'ms',flush=True)
            f=await until(ws,lambda x:x['now']>f['now']+5)
            s=p(f)['senses']
            print('  physical',s['posture'],s['pitch'],'finger flex',s['right']['fingers'],'grip',s['right']['grip'],s['left']['grip'],'ink',f['physics']['inkVersion'],'block',s['blocked'],flush=True)
        await ws.close()
asyncio.run(main())
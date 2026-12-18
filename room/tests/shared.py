"""Integration checks on an isolated disposable local server, never on the player's egg."""
import asyncio, time, json, statistics, uuid
from aiohttp import ClientSession
url='http://127.0.0.1:18743'
async def join(client):
    ws=await client.ws_connect(url+'/sync',max_msg_size=32*1024**2)
    await ws.send_json({'type':'viewer'})
    return ws
async def until(ws,fn,t=20):
    async with asyncio.timeout(t):
        async for m in ws:
            frame=m.json()
            if frame['type'] in ['frame','full'] and fn(frame):
                return frame
    raise AssertionError('socket closed')
def one(f):return f['people'][1]
def two(f):return f['people'][2]
async def change(ws,cmd,check):
    await ws.send_json(cmd)
    return await until(ws,check)
async def reset(ws,scope,old):
    return await change(ws,{'type':'reset','scope':scope},lambda f:f['session']>old and f['type']=='full')
async def rates(ws,rate):
    f=await change(ws,{'type':'speed','value':rate},lambda f:f['rate']==rate)
    start=time.monotonic()
    times=[{},{}]
    ages=[{},{}]
    def sample(frame):
        for i,p in enumerate(frame['people'][1:]):
            b=p['brain']
            if b['capturedAt'] and b['capturedAt']>f['now']:
                times[i][b['capturedAt']]=b['latency']
                ages[i][b['capturedAt']]=b['receivedAt']-b['capturedAt']
        return time.monotonic()-start>=12
    end=await until(ws,sample,25)
    elapsed=time.monotonic()-start
    actual=(end['now']-f['now'])/elapsed
    print('Speed',rate,round(actual,2),'decisions',list(map(len,times)),'median ms',[statistics.median(t.values()) if t else None for t in times], 'simulated age median seconds',[round(statistics.median(t.values()),3) if t else None for t in ages], 'expired',[a['brain']['expired'] for a in end['people'][1:]],flush=True)
    assert actual>rate*.72 and all(times)
    return end
async def main():
    async with ClientSession() as client:
        ws=await join(client)
        begin=await until(ws,lambda f:f['type']=='full')
        if begin['paused']:
            await change(ws,{'type':'pause','value':False},lambda f:not f['paused'])
        f=await reset(ws,'all',begin['session'])
        assert all(p['skill']['version']==0 for p in f['people'][1:])
        tag=uuid.uuid4().hex[:10]
        f=await change(ws,{'type':'chat','to':'Leo','text':'Remember the private code '+tag+' and wait for a moment.'},
            lambda f:one(f)['brain']['context'].get('mode')=='private')
        print('Private decision',one(f)['brain']['action'],flush=True)
        assert tag in str(one(f)['brain']) and tag not in str(two(f)['brain'])
        f=await change(ws,{'type':'pause','value':True},lambda f:f['paused'])
        await ws.send_json({'type':'practice','name':'Leo'})
        await until(ws,lambda f:one(f)['motor']['running'])
        f=await until(ws,lambda f:one(f)['motor']['report'] and not one(f)['motor']['running'],65)
        print('Practice',one(f)['motor']['phase'],one(f)['motor']['version'],one(f)['motor']['report']['after'],flush=True)
        if one(f)['motor']['version']==0:
            await ws.send_json({'type':'pause','value':False})
            await until(ws,lambda f:one(f)['motor']['version']==1)
            f=await change(ws,{'type':'pause','value':True},lambda f:f['paused'])
        previous=one(f)['motor']['version']
        assert previous>0 and two(f)['motor']['version']==0
        f=await reset(ws,'room',f['session'])
        assert tag in str(one(f)['brain']) and tag not in str(two(f)['brain']) and one(f)['motor']['version']==previous
        f=await reset(ws,'minds',f['session'])
        assert tag not in str(f) and one(f)['motor']['version']==previous and f['log']==[]
        await ws.send_json({'type':'practice','name':'Nia'})
        await until(ws,lambda f:two(f)['motor']['running'])
        f=await reset(ws,'skills',f['session'])
        assert both_reset(f)
        await ws.send_json({'type':'assist','value':True})
        f=await until(ws,lambda f: f['assist'] and 'proximity' in one(f)['senses'])
        f=await reset(ws,'all',f['session'])
        assert not f['assist'] and 'proximity' not in one(f)['senses'] and f['serial']==0
        await ws.send_json({'type':'pause','value':False})
        f=await until(ws,lambda f:f['now']>3 and not f['paused'] and one(f)['brain']['receivedAt'])
        assert both_reset(f)
        print('Reset and isolation checks passed',flush=True)
        second=await join(client)
        f=await until(second,lambda f:f['type']=='full')
        other=await until(ws,lambda x:x['now']>=f['now'])
        assert abs(f['now']-other['now'])<.22 and one(f)['brain']['historyCount']==one(other)['brain']['historyCount']
        await second.close()
        await ws.close()
        t=time.monotonic()
        print('No viewers for one minute',flush=True)
        await asyncio.sleep(60)
        ws=await join(client)
        again=await until(ws,lambda f:f['type']=='full')
        elapsed=time.monotonic()-t
        print('Reconnect',round(again['now']-f['now'],2),'in',round(elapsed,2),'seconds',flush=True)
        assert again['now']-f['now']>elapsed*.88
        for a in (one,two):
            assert a(again)['brain']['capturedAt']>a(f)['brain']['capturedAt']+30
        assert both_reset(again)
        for rate in (1,2):
            await rates(ws,rate)
        await ws.send_json({'type':'speed','value':1})
        await ws.close()
def both_reset(f):
    return all(p['motor']['version']==0 and not p['motor']['running'] for p in f['people'][1:])
if __name__=='__main__':asyncio.run(main())

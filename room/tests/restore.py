"""Restart test on the disposable SIM_DATA/trial-18743 server. Run prepare, restart it, then verify."""
import sys, hashlib
from pathlib import Path
from shared import *
from playwright.async_api import async_playwright

stamp=Path(__file__).resolve().parents[2]/'SIM-data/trial-18743/restart.json'

def fingerprint(f):
    pick=lambda p:[p['x'],p['z'],p['posture'],p['skill'],p['brain']['history'],p['brain']['goal']]
    state=[f['session'],f['now'],f['log'],f['physics'],pick(one(f)),pick(two(f))]
    return hashlib.sha256(json.dumps(state,sort_keys=True).encode()).hexdigest()

async def run(prepare):
    async with ClientSession() as client:
        ws=await join(client)
        f=await until(ws,lambda x:x['type']=='full')
        if prepare:
            assert stamp.with_name('egg-v1.json').exists()
            await ws.send_json({'type':'pause','value':False})
            f=await reset(ws,'all',f['session'])
            tag=uuid.uuid4().hex[:10]
            f=await change(ws,{'type':'chat','to':'Leo','text':'Remember the private code '+tag+' and wait.'},
                           lambda x:tag in one(x)['brain']['context'].get('message',''))
            await change(ws,{'type':'pause','value':True},lambda x:x['paused'])
            await ws.send_json({'type':'practice','name':'Leo'})
            f=await until(ws,lambda x:x['type']=='full' and one(x)['skill']['version']>0,55)
            assert tag in str(one(f)['brain']) and tag not in str(two(f)['brain'])
            stamp.write_text(json.dumps([fingerprint(f),tag]))
            print('Prepared paused isolated world, memory and verified skill.',f['now'],one(f)['skill']['version'])
        else:
            digest,tag=json.loads(stamp.read_text())
            assert f['paused'] and tag in str(one(f)['brain']) and tag not in str(two(f)['brain'])
            assert one(f)['skill']['version']>0 and two(f)['skill']['version']==0
            print('Persisted private memory, skills and clock',f['now'],flush=True)
            assert fingerprint(f)==digest, 'state digest mismatch'
            await change(ws,{'type':'pause','value':False},lambda x:not x['paused'])
            async with async_playwright() as pw:
                browser=await pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
                pages=[await browser.new_page() for _ in range(2)]
                for p in pages:
                    await p.goto(url)
                    await p.locator('#labButton').click()
                    await p.wait_for_selector('#clockFace b')
                def seconds(label):
                    h,m,s=map(int,label.split(':'))
                    return 3600*h+60*m+s
                async def check():
                    times=[seconds(await p.locator('#clockFace b').first.inner_text()) for p in pages]
                    assert abs(times[1]-times[0])<=1
                    return times
                start=await check()
                await asyncio.sleep(4)
                end=await check()
                print('Two Chromium tabs at 1x',start,end)
                assert 3<=end[0]-start[0]<=5
                await browser.close()
        await ws.close()
if __name__=='__main__':
    assert sys.argv[1] in ('prepare','verify')
    asyncio.run(run(sys.argv[1]=='prepare'))

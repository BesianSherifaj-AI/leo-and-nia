"""One chat submission per launch. Does not control either resident or reset the room."""
import sys,json,time
from pathlib import Path
from playwright.sync_api import sync_playwright
port=int(sys.argv[1])
assert port==18743 or (port==18742 and '--live' in sys.argv)
live=port==18742
folder=Path(__file__).resolve().parent/'evidence'/time.strftime('apple-%Y%m%d-%H%M%S')
folder.mkdir(parents=True,exist_ok=False)
print(folder,flush=True)
msg='Leo, go grab the apple and give it to Nia.'
if '--floor' in sys.argv:msg='Leo, bend down, pick up the apple from the floor and give it to Nia.'
if '--knock' in sys.argv:
    assert not live
    msg='Leo, go grab the apple and give it to Nia. If you drop it, pick it back up.'
seen=set()
shots=set()
samples=[]
state={}
def frame(raw):
    f=json.loads(raw)
    if f.get('type') not in ('full','frame'):return
    a,b=f['people'][1:]
    state.update(paused=f['paused'],now=f['now'],agents=[a,b],exchange=f.get('exchange'))
    if 'base' not in state or f['now']<=state['base']:return
    for name,p in zip(['Leo','Nia'],[a,b]):
        brain=p['brain']
        context=brain.get('context') or {}
        if name in seen or (brain.get('capturedAt') or -1)<state['base']:continue
        if context.get('message')!=msg and context.get('invitation')!='handoff':continue
        action=(brain.get('action') or {}).get('type')
        seen.add(name)
        state[name]=action
        print(name,action,'after',brain['latency'],'ms',flush=True)
    s=f.get('exchange') or {}
    if s.get('active'):state['started']=True
    if not state.get('started'):return
    apple=next(o['p'] for o in f['physics']['bodies'] if o['key']=='apple')
    row=dict(t=round(f['now']-state['base'],3),status=s.get('status'),apple=apple,
             hands=[p['hands']['right'].get('holding') for p in (a,b)],
             force=[p['hands']['right']['pressure'] for p in (a,b)],
             visible=['apple' in p['senses']['visible'] for p in (a,b)],
             knee=a['joints'][2],drops=s.get('drops',0),lifts=s.get('lifts',0),shared=s.get('shared',0),solo=s.get('solo',0),carried=s.get('carried',0))
    if not samples or row['status']!=samples[-1]['status']:
        print(row['t'],row['status'],row['hands'],row['carried'],flush=True)
    samples.append(row)
    if not s.get('active'):state['done']=True
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-background-timer-throttling'])
    size={'width':1366,'height':768}
    ctx=b.new_context(viewport=size,record_video_dir=str(folder),record_video_size=size)
    p=ctx.new_page()
    p.on('pageerror',lambda e:print('ERROR',e.stack))
    p.on('websocket',lambda s:s.on('framereceived',frame))
    p.goto('http://127.0.0.1:'+str(port)+'/')
    p.wait_for_timeout(1300)
    if state['paused']:
        assert not live,'Live room is paused'
        p.click('#live')
        p.wait_for_function("document.querySelector('#live').getAttribute('aria-label')==='Pause simulation'",timeout=6000)
    assert not (state.get('exchange') or {}).get('active')
    assert not any(p['hands']['right']['grip'] or (p.get('study') or {}).get('active') for p in state['agents'])
    p.click('#Leo')
    p.fill('#message',msg)
    state['base']=state['now']
    p.press('#message','Enter')
    start=time.monotonic()
    while time.monotonic()-start<160:
        p.wait_for_timeout(60)
        if state.get('done') or 'Leo' in seen and state['Leo']!='offer_apple':break
        if state['now']-state['base']>14 and not state.get('started'):break
        if not samples:continue
        row=samples[-1]
        shot='carry' if row['carried']>1 and not row['shared'] else 'receive' if row['solo']>10 else 'reach' if row['status']=='Reaching for apple' else None
        if row['knee']>2.15 and row['apple'][1]<.18:shot='grasp' if row['hands'][0]=='apple' else 'bend'
        if row['knee']>.8 and .48<row['apple'][1]<.79 and row['hands'][0]=='apple':shot='lift'
        if shot and shot not in shots:
            shots.add(shot)
            p.screenshot(path=str(folder/(shot+'.jpg')),type='jpeg',quality=90)
    p.wait_for_timeout(850)
    p.screenshot(path=str(folder/'finish.jpg'),type='jpeg',quality=90)
    ctx.close()
    p.video.save_as(folder/'handoff.webm')
    if Path(p.video.path()).name!='handoff.webm':p.video.delete()
    b.close()
summary=dict(message=msg,Leo=state.get('Leo'),Nia=state.get('Nia'),exchange=state.get('exchange'),samples=len(samples))
(folder/'results.json').write_text(json.dumps(dict(summary=summary,samples=samples)),'utf8')
print(summary,flush=True)
assert summary['Leo']=='offer_apple' and summary['Nia']=='receive_apple'
assert any(s['visible'][0] for s in samples) and any(s['visible'][1] for s in samples)
assert any(s['apple'][1]>1.19 and s['hands']==['apple',None] for s in samples)
assert samples[-1]['shared']>=1 and samples[-1]['solo']>=60 and samples[-1]['hands']==[None,'apple']
assert summary['exchange']['ok'] and samples[-1]['apple'][1]>1.18
if '--knock' in sys.argv or '--floor' in sys.argv:
    assert any(s['knee']>2 and s['visible'][0] and s['apple'][1]<.13 for s in samples)
    assert any(s['knee']>1.9 and s['hands'][0]=='apple' and s['apple'][1]<.24 for s in samples)
    assert any(s['knee']<.01 and s['lifts'] and s['hands'][0]=='apple' and s['apple'][1]>1.18 for s in samples)
    if '--knock' in sys.argv:
        assert any(s['hands'][0]=='apple' and s['apple'][1]>1.18 and not s['drops'] for s in samples)
        assert any(s['drops'] and s['apple'][1]<.1 and not any(s['hands']) for s in samples)

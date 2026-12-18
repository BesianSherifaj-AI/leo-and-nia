"""Opt-in chat trial. Only ordinary viewer messages, no resets or injected actions."""
import sys, time, json
from pathlib import Path
from playwright.sync_api import sync_playwright

if sys.argv[1:] not in (['--live'],['--live','Leo'],['--live','Nia']):
    raise SystemExit('Specify --live and optionally a single name for chat requests in the running room')
requests=[(i,n,key) for i,n,key in [(1,'Leo','pen'),(2,'Nia','eraser')] if len(sys.argv)==2 or sys.argv[2]==n]
folder=Path(__file__).resolve().parent/'evidence'/time.strftime('pickup-%Y%m%d-%H%M%S')
folder.mkdir(parents=True,exist_ok=False)
print(folder,flush=True)
state={}
events=[]
def frame(raw):
    f=json.loads(raw)
    if f.get('type') not in ('full','frame'):return
    state.update(f)
    if not state.get('msg'):return
    a=f['people'][state['index']]
    key=state['key']
    b=a['brain']
    if (b.get('capturedAt') or -1)>=state['base'] and (b.get('context') or {}).get('message')==state['msg']:
        state['action']=b.get('action') or {}
    s=a.get('study') or {}
    if not state.get('action') or s.get('object')!=key:return
    obj=next(o for o in f['physics']['bodies'] if o['key']==key)
    hand=a['hands']['right']
    e=dict(t=round(f['now'],3),name=state['name'],item=key,action=state['action'],status=s.get('status'),
        lifts=s.get('lifts'),knee=round(a['joints'][2],3),pressure=hand.get('pressure'),held=hand.get('holding'),
        height=round(obj['p'][1],4),seen=key in a['senses']['visible'])
    if not events or e['status']!=events[-1]['status']:print(e,flush=True)
    events.append(e)
    if s.get('active'):state['began']=True
    elif state['began']:state['done']=True

with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-background-timer-throttling'])
    size={'width':1366,'height':768}
    ctx=b.new_context(viewport=size,record_video_dir=str(folder),record_video_size=size)
    p=ctx.new_page()
    p.on('pageerror',lambda e:print('ERROR',e.stack))
    p.on('websocket',lambda s:s.on('framereceived',frame))
    p.goto('http://127.0.0.1:18742/?board')
    p.wait_for_timeout(1400)
    try:
        for i,name,key in requests:
            assert not state['paused'] and not state.get('challenge') and not (state.get('exchange') or {}).get('active')
            assert not any((a.get('study') or {}).get('active') or a['brain'].get('queued') for a in state['people'][1:])
            a=state['people'][i]
            assert not any(a['hands'][side]['grip'] for side in ('left','right'))
            y=next(o for o in state['physics']['bodies'] if o['key']==key)['p'][1]
            assert y<.08
            msg=f'{name}, please pick up the {key} from the floor and hold it.'
            p.click('#'+name)
            p.fill('#message',msg)
            state.update(index=i,key=key,name=name,base=state['now'],msg=msg,began=False,done=False,action=None)
            p.press('#message','Enter')
            start=time.monotonic()
            photo=False
            while time.monotonic()-start<115:
                p.wait_for_timeout(75)
                if state['done'] or state['paused']:break
                if not state['began'] and state['now']-state['base']>14:break
                if events and events[-1]['item']==key and events[-1]['held']==key and events[-1]['knee']>1 and not photo:
                    p.screenshot(path=str(folder/(name+'-lifting.jpg')),type='jpeg',quality=92)
                    photo=True
            p.wait_for_timeout(700)
            print(name,state['action'],state['done'],flush=True)
            state['msg']=None
    finally:
        (folder/'results.json').write_text(json.dumps(events),'utf8')
        ctx.close()
        p.video.save_as(folder/'recovery.webm')
        b.close()
for _,_,key in requests:
    seq=[e for e in events if e['item']==key]
    assert any(e['seen'] and e['height']<.08 for e in seq)
    assert any(e['held']==key and e['pressure']>0 and e['knee']>2 for e in seq)
    assert any(e['lifts'] and e['height']>1 and e['knee']<.01 and e['held']==key for e in seq)
    print('Confirmed',key,'floor sight, crouched grip, standing lift')

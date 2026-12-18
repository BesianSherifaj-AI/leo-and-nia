"""Observe real viewer frames. The only input is a chat message, never a movement."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import time,sys,json,statistics
port=int(sys.argv[1])
assert port in (18746,18747,18742)
if port==18742: assert '--live' in sys.argv
msg=sys.argv[2]
out=Path(sys.argv[3]);out.mkdir(exist_ok=True,parents=True)
duration=int(sys.argv[4])
events=[];samples=[];info={}; start=None; state={}; views=[]; errors=[]
def frame(raw):
    global state
    f=json.loads(raw)
    if f.get('type') not in ('frame','full'):return
    state=f
    if start is None:return
    t=round(time.monotonic()-start,3)
    for i,a in enumerate(f['people'][1:]):
        b=a['brain']; c=b.get('context',{}); s=a.get('study') or {};act=b.get('action') or {}
        if c.get('message')==msg and b.get('receivedAt',0)>info['base']:
            info.setdefault('decision'+str(i),[t,act.get('type'),act.get('target'),b['latency']])
        k=(b.get('receivedAt'),s.get('status'),a['hands']['right'].get('holding'),a['posture'])
        if samples and samples[-1][i]==k:continue
        e=[t,i,act.get('type'),s.get('status'),a['posture'],a['hands']['right'].get('holding'),round(a['joints'][2],2),b.get('latency'),b['expired']]
        if not events or events[-1]!=e:events.append(e);print(e,flush=True)
    samples.append([((a['brain'].get('receivedAt')),(a.get('study') or {}).get('status'),a['hands']['right'].get('holding'),a['posture']) for a in f['people'][1:]])
with sync_playwright() as pw:
    br=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
    p=br.new_page(viewport={'width':1366,'height':768})
    p.on('pageerror',lambda e: errors.append(str(e)))
    p.on('websocket',lambda s:s.on('framereceived',frame))
    p.goto(f'http://127.0.0.1:{port}/')
    for i in range(70):
        if state:break
        p.wait_for_timeout(150)
    assert state and not state['paused'],errors
    p.locator('#room').click()
    p.locator('#message').fill(msg)
    info['base']=state['now'];info['before']=[a['brain']['historyCount'] for a in state['people'][1:]]
    start=time.monotonic(); p.locator('#message').press('Enter')
    while time.monotonic()-start<duration:
        p.wait_for_timeout(125)
        view=p.evaluate("['walk','top','board','overview','cut'].filter(id=>document.getElementById(id)?.getAttribute('aria-pressed')==='true').join(' ')")
        if not views or views[-1][1]!=view:views.append([round(time.monotonic()-start,3),view])
        if len(views)==2 and not (out/'changed.jpg').exists():p.screenshot(path=str(out/'changed.jpg'))
    info.update(views=views,rate=state['actual'],errors=errors,frames=len(samples))
    p.screenshot(path=str(out/'finish.jpg'))
    print(info)
    (out/'summary.json').write_text(json.dumps(dict(info=info,events=events)))
    br.close()

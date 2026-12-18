"""Click the ordinary viewer invitation. Never send movement, model choices, resets or ink."""
import base64,sys,time,json,math
from pathlib import Path
from playwright.sync_api import sync_playwright
port=int(sys.argv[1])
assert port==18743
live=port==18742
folder=Path(__file__).parent/'evidence'/time.strftime('%Y%m%d-%H%M%S')
folder.mkdir(parents=True,exist_ok=True)
print(folder,flush=True)
t0=time.monotonic()
events=[]
last={}
state={}
photos=set()
def frame(raw):
    f=json.loads(raw)
    if f.get('type') not in ['full','frame']:return
    if 'ink' in f['physics']:state['ink']=f['physics']['ink']
    state['challenge']=f.get('challenge')
    if state['challenge']:state['started']=True
    state['now']=f['now']
    state['paused']=f['paused']
    state['agents']=f['people'][1:]
    for a,name in zip(state['agents'],['Leo','Nia']):
        s=a.get('study') or {}
        b=a['brain']
        if not state.get('started'):continue
        key=(s.get('status'),b.get('action',{}).get('type') if b.get('action') else None)
        if last.get(name)==key:continue
        last[name]=key
        row=dict(at=round(f['now'],2),name=name,action=key[1],status=key[0],walk=s.get('walk'),contact=s.get('contact'),
                 grip=a['hands']['right']['grip'],ink=len(state.get('ink',[])),lifts=s.get('lifts'),drops=s.get('drops'),held=a['hands']['right'].get('holding'),knee=round(a['joints'][2],2))
        events.append(row)
        if len(events)<56:print(row,flush=True)
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11','--disable-background-timer-throttling'])
    size={'width':1366,'height':768}
    ctx=b.new_context(viewport=size,record_video_dir=str(folder),record_video_size=size)
    p=ctx.new_page()
    p.on('pageerror',lambda e:print('ERROR',e.stack))
    p.on('websocket',lambda s:s.on('framereceived',frame))
    p.goto('http://127.0.0.1:'+str(port)+'/?board')
    p.wait_for_timeout(1450)
    assert state.get('agents')
    if state['paused']:
        assert not live,'Player paused the live room'
        p.click('#live')
        # Wait for the host frame to confirm resume before checking the invitation.
        p.wait_for_function("document.querySelector('#live').getAttribute('aria-label')==='Pause simulation'",timeout=6000)
    p.click('#labButton')
    if p.locator('#challenge').is_disabled():
        reason=p.locator('#challengeState').inner_text()
        ctx.close()
        b.close()
        raise SystemExit('No invitation sent. '+reason)
    if any(v[0]==0 for v in state.get('ink',[])):
        ctx.close()
        b.close()
        raise SystemExit('The board has earlier marks. Use a fresh trial to measure the new circle.')
    p.click('#challenge',timeout=6000)
    base=state['now']
    while time.monotonic()-t0<168:
        p.wait_for_timeout(150)
        if not state.get('started'):
            if state['now']-base>6:break
            continue
        for name,a in zip(['Leo','Nia'],state['agents']):
            s=a.get('study') or {}
            if not s:continue
            mode=s['status']
            shot='approach' if mode=='Approaching pen' and s['walk']>2 else 'draw' if mode=='Drawing' and s['contact']>140 else 'circle' if mode=='Blue ink seen' else 'wipe' if mode=='Wiping ink' and s['contact']>=24 else 'clean' if mode=='No blue ink seen' else None
            if mode=='Lifting '+s.get('object','') and a['joints'][2]>1.35:shot=name+'-lifting'
            if shot and shot not in photos:
                photos.add(shot)
                p.screenshot(path=str(folder/(shot+'.jpg')),type='jpeg',quality=91)
                if shot in ['draw','wipe']:
                    img=p.locator('#retina').get_attribute('src')
                    if img:(folder/(name+'.jpg')).write_bytes(base64.b64decode(img.split(',')[1]))
        if state.get('started') and not state.get('challenge') and not any((a.get('study') or {}).get('active') for a in state['agents']):break
        if state['now']-base>145:break
    p.wait_for_timeout(850)
    p.screenshot(path=str(folder/'finish.jpg'),type='jpeg',quality=91)
    rows=state.get('ink',[])
    # Independent scoring. No reference to these rows is given to the residents.
    evaluation=p.evaluate("""async rows=>{
        const {makeBoard}=await import('./board.js');
        const k=makeBoard({add(){}}),paper=k.board.group.children.find(o=>o.geometry.type==='PlaneGeometry').material.map.image;
        const count=()=>{let blue=0;const px=paper.getContext('2d').getImageData(0,0,1536,768).data;
          for(let i=0;i<px.length;i+=4)if(px[i]<160&&px[i+2]>px[i+1])blue++;return blue;};
        const idx=rows.findIndex(r=>r[1]===2);
        k.load(idx<0?rows:rows.slice(0,idx),1);const before=count();
        k.load(rows,2);
        return {before,after:count()};
    }""",rows)
    xy=[(v[4],v[5]) for v in rows if v[1]==1 and v[0]==0]
    if xy:
        u,v=[sum(x)/len(x) for x in zip(*xy)]
        radii=[math.hypot(x-u,y-v)*2380/1536 for x,y in xy]
        r=sum(radii)/len(radii)
        bins=len({int((math.atan2(y-v,x-u)+math.pi)*36/(2*math.pi))%36 for x,y in xy})
        evaluation.update(radius_mm=round(r,2),rms_mm=round((sum((d-r)**2 for d in radii)/len(radii))**.5,2),
            gap_mm=round(math.dist(xy[0],xy[-1])*2380/1536,2),coverage=bins,marks=len(xy),wipes=sum(x[1]==2 for x in rows))
    evaluation['seconds']=round(state['now']-base,2)
    print(evaluation,flush=True)
    (folder/'results.json').write_text(json.dumps(dict(evaluation=evaluation,events=events,ink=rows)),'utf8')
    ctx.close()
    p.video.save_as(folder/'recovery.webm')
    print(folder,flush=True)
    b.close()
    from verify_board import check
    check(evaluation,events)
    for who,tool,working in [('Leo','pen','Drawing'),('Nia','eraser','Wiping ink')]:
        seq=[e for e in events if e['name']==who]
        lift=next(e for e in seq if e['status']=='Lifting '+tool and e['held']==tool and e['knee']>1)
        assert lift['contact'] and lift['drops']
        assert any(e['at']>lift['at'] and e['lifts'] and e['status']==working and e['contact']>lift['contact'] and e['held']==tool for e in seq)
        print('Verified',who,'resumed',working,'after drop at sample',lift['contact'])
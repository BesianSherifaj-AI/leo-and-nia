"""Read fresh cloud saves without joining rooms or sending commands. Private static HTML."""
from pathlib import Path
import time,json,re,sys,html,subprocess
work=Path.cwd()
out=work/'results'/'watch.html'
def h(s):return html.escape(str(s))
def page():
    rooms={}
    for source in sorted((work/'app'/'trials').glob('*/egg-v1.json'),key=lambda p:p.stat().st_mtime):
        state=json.loads(source.read_text())
        for a in state['people'][1:]:
            if state.get('solo') and state['solo']!=a['owner']:continue
            rooms[a['owner']]=source,state,a
    gpus=subprocess.check_output(['nvidia-smi','--query-gpu=utilization.gpu,memory.used','--format=csv,noheader,nounits'],text=True).splitlines()
    cards=''
    for i,name in enumerate(('Leo','Nia')):
        source,x,a=rooms[name]
        b=a['brain']
        eye=a.get('image') or ''
        if not re.fullmatch(r'data:image/jpeg;base64,[a-zA-Z0-9=/+]+',eye):eye=''
        events=[e for e in b['history'] if e['kind'] in ('outcome','intent','error','chat') and not e.get('secret')]
        rows=''
        for e in events[-4:][::-1]:
            detail=e['text']
            if e['kind']=='intent':
                try:
                    cmd=json.loads(detail)
                    detail=' '.join(str(cmd[k]) for k in ('type','target','side') if cmd.get(k))
                except ValueError:continue
            rows+=f'<li><small>{int(e["at"])}s · {h(e["kind"])}</small>{h(detail[:108])}</li>'
        pct,mb=gpus[i].split(',')
        status='Private turn' if b.get('secret') else b['status']
        cards+=f"""<article><header><h2>{name}</h2><b>{h(status)}</b></header>
        <img alt="Stereo vision" src="{eye}"><p>{h(source.parent.name)} &nbsp; / &nbsp; {x['now']:.0f}s &nbsp; / &nbsp; {x['actual']:.2f}×</p>
        <section><div>GPU {i} · 4090<strong>{pct}%</strong></div><div>VRAM<strong>{int(mb)/1024:.1f} GB</strong></div>
        <div>Last reply<strong>{b['latency']/1000:.2f}s</strong></div><div>Travel<strong>{a['distance']:.1f} m</strong></div></section>
        <h3>Public activity</h3><ul>{rows}</ul></article>"""
    return f"""<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width"><meta http-equiv=refresh content=7>
    <title>Leo & Nia · Cloud trials</title><style>
    *{{box-sizing:border-box}}body{{font:15px/1.45 system-ui;background:#10161d;color:#eaf1f6;max-width:1190px;margin:auto;padding:4vh 4vw}}
    main{{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(340px,100%),1fr));gap:20px}}
    header,section{{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}}
    h1,h2{{font-weight:570;margin:0;letter-spacing:-.04em}}article{{background:#1b242f;padding:22px;border-radius:18px;border:1px solid #304050}}
    h1{{font-size:clamp(24px,3vw,40px)}}h2{{font-size:27px}}img{{display:block;width:100%;margin:20px 0 10px;border-radius:8px;min-height:80px;background:#0d1118}}
    p,div,small{{color:#a7b5c4;font-size:13px}}b,h3{{color:#85ddcb}}article:first-child b,article:first-child h3{{color:#8ec4ff}}
    ul{{padding:0;list-style:none}}li{{padding:9px 0;border-top:1px solid #33414e}}small,strong{{display:block}}strong{{font-size:18px;color:white;font-weight:520}}
    section{{padding:12px 0}}h3{{font-size:13px;letter-spacing:.07em;text-transform:uppercase;margin:10px 0}}
    </style><header><h1>Leo &amp; Nia</h1><b>Cloud trials · {time.strftime('%H:%M:%S',time.gmtime())} UTC</b></header>
    <p>Read-only stereo views from the rental. Each card shows the most recent save for that resident. Private dialogue stays hidden.</p>
    <main>{cards}</main><p>Snapshot every 7 seconds while connected. A stationary timestamp means the feed has stopped.</p>"""
while True:
    try:
        tmp=out.with_suffix('.part')
        tmp.write_text(page())
        tmp.replace(out)
    except (KeyError,ValueError,FileNotFoundError):pass
    if '--once' in sys.argv:break
    time.sleep(5)

"""Independent, read-only local movie renderer. The actual room and its viewers
keep their own cameras. Only the viewer handshake reaches the local server.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
from decision_budget import Nvidia,check
import time,sys,threading,queue,asyncio,aiohttp
ROOT=Path(__file__).resolve().parents[1]
folder=Path(sys.argv[1]).resolve()
folder.mkdir(exist_ok=True)
gpu=Nvidia()
check(gpu,0)
scene=(ROOT/'scene.js').read_text('utf8').replace("switchView(location.search.includes('board')?'board':'walk')","switchView('overview')")
scene=scene.replace('if(!eye&&!walking)orbit.update();',"""
  const p=window.movieFocus==='Nia'?sims[1]:sims[0],other=p===sims[0]?sims[1]:sims[0];
  const delta=other.pos.clone().sub(p.pos),d=delta.length();
  const aim=p.pos.clone().addScaledVector(delta,Math.max(0,.5-d*.075));aim.y=.86;
  const dist=Math.min(6.4,3.4+d*.84);
  const inward=aim.clone().multiplyScalar(-1);inward.y=0;
  const face=new THREE.Vector3(-.70,0,-1);
  if(inward.length()>2.8)face.lerp(inward.normalize(),.68);
  if(d<3&&d>.1){
    const side=new THREE.Vector3(delta.z,0,-delta.x).normalize();
    if(side.dot(face)<0)side.multiplyScalar(-1);
    face.normalize().lerp(side,Math.min(.87,(3-d)*.65));
  }
  face.normalize();face.y=.52+Math.min(.54,d*.07);face.setLength(dist);
  orbit.target.lerp(aim,.10);canvasView.position.lerp(aim.clone().add(face),.10);
  canvasView.lookAt(orbit.target);
""")
entry=(ROOT/'index.html').read_text('utf8').replace('setTimeout(checkVersion, 900);','')
entry=entry.replace('</head>',"""<style>body > :not(canvas,#labels,#tape){display:none!important}
#tape{position:fixed;bottom:18px;left:22px;background:#0e242be6;color:#fff;font:500 19px/1.4 Segoe UI,sans-serif;padding:13px 22px;border-radius:14px;max-width:90%}
#tape b{color:#86f1c6;font:700 12px Segoe UI,sans-serif;letter-spacing:.16em;display:block;margin-bottom:4px}
#tape small{color:#c3dbe6;font-size:14px;margin-top:5px;display:block}</style></head>""").replace('</body>',"""<div id="tape"><b>EGG ROOM &nbsp; / &nbsp; LIVE CHAT</b><span id="ask">Leo and Nia</span><small id="grips"></small></div></body>""")
init="""
const W=class {};
let serial=null;
window.WebSocket=class extends W{
  constructor(...args){super(...args);
    window.feed=data=>{this.onmessage({data}); const event={data};
      const f=JSON.parse(event.data);
      if(!f.people)return;
      if(serial===null)serial=f.serial;
      for(const m of f.log||[]){
        if(m.id>serial&&m.from==='You'&&!m.to){
          window.movieFocus=m.text.startsWith('Nia')?'Nia':'Leo';
          document.getElementById('ask').textContent=m.text;
        }
      }
      serial=f.serial;
      const h=f.people.slice(1).map((p,i)=>{
        const loads=['left','right'].filter(s=>p.hands[s].grip&&p.hands[s].holding).map(s=>s+' '+p.hands[s].holding);
        return (i?'Nia':'Leo')+' | '+(loads.join(', ')||'hands free');
      });
      const x=f.exchange;
      if(x?.mode==='ordinary'&&x.active)h.push(x.status);
      else if(x?.mode==='ordinary'&&x.ok&&h.some(label=>label.startsWith(x.receiver)&&label.includes('apple')))h.push(x.status);
      document.getElementById('grips').textContent=h.join('     /     ');
      window.movieReady=true;
    };
  }
  send(){}
};
"""
frames=queue.Queue(4)
async def relay():
    async with aiohttp.ClientSession() as s,s.ws_connect('http://127.0.0.1:18742/sync',max_msg_size=33554432) as sock:
        await sock.send_json(dict(type='viewer'))
        async for m in sock:
            if m.type==aiohttp.WSMsgType.TEXT and '"people":' in m.data:frames.put(m.data)
def show(page):
    page.evaluate('frame=>window.feed(frame)',frames.get(timeout=6))
with sync_playwright() as pw:
    browser=pw.chromium.launch(headless=True,args=['--use-angle=d3d11','--enable-webgl','--ignore-gpu-blocklist','--disable-background-timer-throttling'])
    size={'width':1280,'height':720}
    ctx=browser.new_context(viewport=size,record_video_dir=str(folder),record_video_size=size)
    page=ctx.new_page()
    page.on('pageerror',lambda e:print('Render error',e,flush=True))
    page.route('http://127.0.0.1:18742/',lambda r:r.fulfill(content_type='text/html; charset=utf-8',body=entry))
    page.route('**/scene.js',lambda r:r.fulfill(content_type='application/javascript',body=scene))
    page.add_init_script(init)
    page.goto('http://127.0.0.1:18742/')
    page.wait_for_function('!!window.feed',timeout=7000)
    threading.Thread(target=lambda:asyncio.run(relay()),daemon=True).start()
    show(page)
    page.wait_for_timeout(1250)
    page.screenshot(path=str(folder/'preview.jpg'),type='jpeg')
    print('ready',gpu.used(),time.time(),flush=True)
    start=time.monotonic()
    try:
        while time.monotonic()-start<230 and not (folder/'done').exists():
            check(gpu,0)
            show(page)
    finally:
        ctx.close()
        print('saved',page.video.path(),gpu.used(),time.time(),flush=True)
        browser.close();gpu.close()

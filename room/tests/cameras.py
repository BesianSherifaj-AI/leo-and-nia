"""Run the real viewer with recorded room frames. No connection to the live host."""
from isolated import fixture,root
from playwright.sync_api import sync_playwright
import sys,json
from pathlib import Path
snapshot=json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
def serve(route):
    if route.request.url.endswith('/runtime.js'):
        return route.fulfill(path=root/'runtime.js',content_type='application/javascript')
    return fixture(route)
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--enable-webgl','--use-angle=d3d11','--ignore-gpu-blocklist'])
    p=b.new_page(viewport={'width':1340,'height':810})
    errors=[]
    p.on('pageerror',lambda e:errors.append(e.stack))
    p.route('**/*',serve)
    p.add_init_script("""window.WebSocket=class{constructor(){this.readyState=1;window.feed=f=>this.onmessage({data:JSON.stringify(f)});}send(){}}""")
    p.goto('http://sim.test/')
    p.wait_for_function('window.feed!==undefined',timeout=6000)
    p.evaluate('(f)=>{window.state=f;feed(f);}',snapshot)
    control="""() => [document.body.classList.contains('sight'),...['walk','overview','top','cut','board'].map(x=>document.getElementById(x).ariaPressed==='true')]"""
    for selector in (None,'#overview','#top','#cut','#board','[data-person=Leo]','#back','[data-person=Nia]'):
        if selector: p.locator(selector).click(timeout=2000)
        start=p.evaluate(control)
        p.evaluate("""() => {const f=structuredClone(window.state); f.log=f.log.slice(-20);
            f.log.push({id:99999,from:'You',text:'Leo, pick up the pen',to:'',meta:'1 in range',at:f.now});
            f.challenge={name:'Leo',skill:'draw_circle'};feed(f);
            f.challenge=null;f.exchange={active:true,giver:'Leo',receiver:'Nia',status:'Waiting for Nia'};feed(f);
            feed(window.state);}""")
        p.wait_for_timeout(90)
        assert start==p.evaluate(control),(selector,start,p.evaluate(control))
        if selector and 'data-person' in selector:assert start[0]
        print(selector,start)
    assert not errors,errors
    b.close()

"""Render a pickup behind the red marker using the isolated solver and a separate viewer."""
from playwright.sync_api import sync_playwright
from isolated import fixture,root
import json
with sync_playwright() as pw:
    browser=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
    engine=browser.new_page()
    engine.route('**/*',fixture)
    engine.add_init_script("window.__SIM_ENGINE='isolated'")
    engine.goto('http://sim.test/')
    state=engine.evaluate("""grips=>{
      const {people,sims,advance,objects,body,world,command,snapshot}=rig;
      command({type:'restore'});
      people.forEach((p,i)=>{
        const [x,z,yaw]=[[2.639,-.120,2.929],[1.936,-2.233,1.571],[5.697,1.75,1.571]][i];
        p.pos.set(x,.016,z);p.angle=yaw;body.pose(p,0);
      });
      objects.find(o=>o.key==='apple').pos.set(4.458,.092,2.190);
      sims.forEach((p,i)=>p.motor.load(grips[i]));
      for(let i=0;i<5;i++)advance(1/60);
      world.act(sims[0],{type:'offer_apple'});world.act(sims[1],{type:'receive_apple'});
      for(let i=0;i<4200;i++){
        advance(1/60);
        if(sims[0].sensation.right.holding==='apple'&&sims[0].joints[2]>2){
          const f=snapshot(true);
          return f;
        }
      }
    }""",json.loads((root/'training/grips.json').read_text()))
    assert state and state['exchange']['active']
    page=browser.new_page(viewport={'width':1366,'height':768})
    def viewer(route):
        if route.request.url.endswith('/scene.js'):
            return route.fulfill(content_type='application/javascript',body=(root/'scene.js').read_text(encoding='utf8')+'\nwindow.testView.camera=canvasView;')
        if route.request.url.endswith('/runtime.js'):
            return route.fulfill(content_type='application/javascript',body=(root/'runtime.js').read_text().replace('  connect();','  window.testView={load,objects:env.objects};'))
        return fixture(route)
    page.route('**/*',viewer)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto('http://sim.test/')
    page.evaluate("f=>testView.load(f)",state)
    page.wait_for_timeout(1500)
    opacity="testView.objects.find(o=>o.key==='red').mesh.material.opacity"
    print('Spectator marker opacity',page.evaluate(opacity),errors)
    path=root/'tests/evidence'
    path.mkdir(exist_ok=True)
    page.screenshot(path=str(path/'behind-marker.jpg'),quality=90)
    assert page.evaluate(opacity)<.12 and not errors
    # A nearby recipient between the normal camera and the giver.
    leo,nia=state['people'][1:]
    apple=next(x['p'] for x in state['physics']['bodies'] if x['key']=='apple')
    dx,dz=apple[0]-leo['x'],apple[2]-leo['z']
    distance=(dx*dx+dz*dz)**.5
    nx,nz=-dz/distance,dx/distance
    nia.update(x=leo['x']+.5*dx+nx,z=leo['z']+.5*dz+nz)
    page.evaluate("f=>testView.load(f)",state)
    page.wait_for_timeout(1350)
    x,z=page.evaluate('[testView.camera.position.x,testView.camera.position.z]')
    assert (x-leo['x'])*nx+(z-leo['z'])*nz<0
    page.screenshot(path=str(path/'behind-peer.jpg'),quality=90)
    page.click('[data-person=Leo]',timeout=4000)
    page.wait_for_timeout(400)
    assert page.evaluate(opacity)==1 and not errors
    print('Eye and physics retain opaque marker')
    browser.close()

"""Record controlled demonstrations from the real physics loop in the cloud test renderer."""
import base64,json,subprocess,sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from isolated import root,fixture
sys.path.insert(0,str(root))
from cloud_browser import browser_args

def route(r):
    if r.request.url.endswith('/scene.js'):
        return r.fulfill(content_type='application/javascript',body=(root/'scene.js').read_text()+
                         '\nwindow.show={renderer,THREE,shell};')
    return fixture(r)

setup="""({reports,grips})=>{
  Object.assign(window,{__SIM_MOVEMENT:reports,__SIM_GRIPS:grips});
  const {renderer,THREE,shell}=show,{sims,scene,objects,world,command,advance}=rig;
  const [leo,nia]=sims,crate=objects.find(o=>o.key==='crate'),cam=new THREE.PerspectiveCamera(36,16/9,.02,80);
  renderer.setPixelRatio(1);renderer.setSize(1280,720,false);
  const tick=n=>{for(let i=0;i<n;i++)advance(1/60);scene.updateMatrixWorld(true)};
  const pose=(a,x,z,yaw=0,tilt=-.15)=>{a.pos.set(x,.016,z);a.angle=yaw;a.tilt=tilt;a.aim=0};
  command({type:'restore'});tick(30);
  let from,to,eye,tasks;
  window.stage=k=>{
    command({type:'reset',scope:'room'});tick(15);
    crate.mass=21;shell(k===0);
    if(k===0){
      from=[14,16,21];to=[9,15,24];eye=[0,.15,0];tasks=[];
    }else if(k===1){
      pose(leo,-4.25,4.75,.12);pose(nia,-2.95,4.75,-.12);
      from=[-4,1.42,8.45];to=[-3.12,1.24,8.18];eye=[-3.6,.97,4.75];
      tasks=[[leo,'salute'],[nia,'wave']];
    }else if(k===2){
      pose(nia,-3.6,4.5);pose(leo,-5.14,5.3,1.9);
      from=[-.55,1.25,7.15];to=[.13,1.1,6.7];eye=[-3.85,1.1,4.8];
      tasks=[[nia,'jump'],[leo,'point']];
    }else if(k===3){
      pose(nia,4.8,-3.11,Math.PI,-.75);
      from=[1.0,1.65,-6.18];to=[.64,1.63,-4.9];eye=[4.8,1.12,-4.04];tasks=[[nia,'climb']];
    }else if(k===4){
      pose(leo,-5.7,-2.27,Math.PI,-.35);
      from=[-2.9,1.51,-6.72];to=[-3.7,1.55,-6.98];eye=[-5.7,1.0,-3.45];tasks=[[leo,'grip_bars']];
    }else{
      crate.mass=40;pose(leo,-.39,3.76,0,-.4);pose(nia,.39,3.76,0,-.4);
      from=[3.28,2.32,2.43];to=[3.68,1.67,4.51];eye=[0,.86,4.52];tasks=[[leo,'push'],[nia,'push']];
    }
    tick(44);
  };
  window.draw=([i,n])=>{
    if(i===8)for(const [a,type] of tasks){
      world.act(a,{type});if(!a.challengeMove)throw Error(type+' did not start');
    }
    tick(2);
    const p=.5-.5*Math.cos(Math.PI*(i+.5)/n);
    cam.position.set(...from.map((x,j)=>x+(to[j]-x)*p));cam.lookAt(...eye);
    renderer.render(scene,cam);
    return renderer.domElement.toDataURL('image/jpeg',.94).split(',')[1];
  };
  window.checkShot=()=>tasks.map(([a,type])=>{
    if(!a.practice?.[type]?.passed||a.challengeMove)throw Error(type+' incomplete '+JSON.stringify(a.practice?.last));
    return [a.name,type,a.practice.last];
  });
}"""
if __name__=='__main__':
    dest=Path(sys.argv[1]).resolve()
    dest.mkdir(exist_ok=True,parents=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(args=browser_args())
        page=browser.new_page(viewport={'width':1280,'height':720})
        errors=[]
        page.on('pageerror',lambda e:errors.append(e.stack))
        page.add_init_script("window.__SIM_ENGINE='isolated'")
        page.route('**/*',route)
        page.goto('http://sim.test/')
        page.evaluate(setup,dict(reports={n:json.loads((root/'training'/f'motion-{n}.json').read_text())
                                         for n in ('Leo','Nia')},grips=json.loads((root/'training/grips.json').read_text())))
        with subprocess.Popen(['ffmpeg','-loglevel','error','-y','-f','image2pipe','-framerate','30',
                '-vcodec','mjpeg','-i','-','-c:v','libx264','-preset','fast','-crf','17','-pix_fmt',
                'yuv420p','-movflags','+faststart',str(dest/'movement.mp4')],stdin=subprocess.PIPE) as encoder:
            for k,n in enumerate((60,105,105,143,157,124)):
                page.evaluate('n=>stage(n)',k)
                for i in range(n):
                    frame=base64.b64decode(page.evaluate('v=>draw(v)',[i,n]))
                    if i==(27 if k==2 else n//2):
                        (dest/f'shot-{k}.jpg').write_bytes(frame)
                    encoder.stdin.write(frame)
                print(k,page.evaluate('()=>checkShot()'),flush=True)
            encoder.stdin.close()
            assert encoder.wait()==0
        assert not errors,errors
        browser.close()

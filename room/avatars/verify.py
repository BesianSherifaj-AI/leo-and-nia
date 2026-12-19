"""Check both exported residents in the isolated renderer. No local model calls."""
from pathlib import Path
import base64
import json
import sys
import tempfile
from playwright.sync_api import sync_playwright

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tests'))
from isolated import fixture, root

def route(r):
    if r.request.url.endswith('/scene.js'):
        src=(root/'scene.js').read_text(encoding='utf8')
        return r.fulfill(content_type='application/javascript',body=src+'\nwindow.preview={renderer,THREE};')
    return fixture(r)

with sync_playwright() as pw:
    browser=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
    p=browser.new_page()
    errors=[]
    p.on('pageerror',lambda e:errors.append(e.stack))
    p.add_init_script("window.__SIM_ENGINE='isolated'")
    p.route("**/*",route)
    p.goto('http://sim.test/')
    assert not errors,errors
    result=p.evaluate("""()=>{
      const {renderer,THREE}=preview,{sims,player,body,scene,world,capture,advance}=rig;
      let out={};
      player.pos.set(3,.016,-1.8);
      for(const [i,a] of sims.entries()){
        a.pos.set(i?.42:-.42,.016,0);
        a.angle=i?-.21:.21;a.pitch=0;a.neck=0;a.aim=0;a.tilt=0;
        body.pose(a,0);
        a.express(0);
        const eye=a.eye.position;
        const frame=capture(a);
        const animated=[];
        a.person.traverse(o=>{if(o.isMesh&&o.name.startsWith(a.name+' / '))animated.push(o)});
        const eyeMesh=animated.find(o=>o.name.endsWith(' / eye1'));
        const lip=animated.find(o=>o.name.endsWith(' / lip'));
        const neutral=lip.position.y;
        a.speakingUntil=1;
        let minLid=1,maxLipTravel=0;
        for(let frame=1;frame<=360;frame++){
          a.express(frame/60);
          minLid=Math.min(minLid,eyeMesh.scale.y);
          maxLipTravel=Math.max(maxLipTravel,neutral-lip.position.y);
        }
        const quiet=lip.position.y===neutral;
        a.speakingUntil=0;
        const tip=a.arms.left.pads.find(p=>p.index===1&&p.tip);
        const digit=tip.node.getWorldPosition(new THREE.Vector3());
        const arm=a.arms.left;
        const before=arm.lower.position.clone();
        a.sensation.contacts.push({part:'left forearm',pressure:.72});
        a.express(.05);
        const [dx,dz,load]=arm.lower.morphTargetInfluences;
        const gravity=Math.hypot(dx,dz),stable=before.equals(arm.lower.position);
        a.sensation.contacts.pop();
        a.express(.10);
        const unloaded=arm.lower.morphTargetInfluences[2]===0;
        arm.pose(0,{...arm.state,fingers:[.4,.7,.1,.3,.4]},[0,1,0,0,0]);
        const change=digit.distanceTo(tip.node.getWorldPosition(new THREE.Vector3()));
        const compressed=tip.node.scale.x;
        arm.pose(0,{...arm.state,fingers:[0,0,0,0,0]},[0,0,0,0,0]);
        out[a.name]={minLid,maxLipTravel,quiet,gravity,stable,load,unloaded,version:a.visualVersion,parts:animated.length,eyes:eye.toArray(),
          nonempty:frame.length>3000,curl:change,pressure:compressed<tip.node.scale.x,
          finite:animated.every(o=>o.matrixWorld.elements.every(Number.isFinite))};
      }
      renderer.setSize(1100,1000);
      const cam=new THREE.PerspectiveCamera(38,1.1,.005,100);
      const shot=(x,y,z,atX,atY,atZ=0)=>{
        cam.position.set(x,y,z);cam.lookAt(atX,atY,atZ);
        renderer.render(scene,cam);
        return renderer.domElement.toDataURL('image/jpeg',.95);
      };
      // Clear the studio camera line only for the two-resident portraits.
      const props=rig.objects.filter(x=>['stand','apple'].includes(x.key));
      for(const prop of props)prop.group.visible=false;
      out.views=[shot(0,1.14,3.02,0,.98),shot(0,1.63,1.86,0,1.48),
        shot(-.45,1.58,.83,-.42,1.58),shot(.39,1.6,.83,.42,1.58)];
      // Exercise the independent wrist poses and open fingers from the front.
      for(const [i,a] of sims.entries()){
        const sign=i?1:-1;
        const arm=sign>0?a.arms.left:a.arms.right;
        const down=sign>0?a.arms.right:a.arms.left;
        down.pose(0,{...down.state,y:.77,roll:.57*sign,fingers:[.55,.28,.35,.4,.47]});
        arm.pose(0,{...arm.state,x:.46*sign,y:1.42,z:.25,pitch:-1.32,
                    yaw:0,roll:1.15*sign,fingers:[.57,.04,.08,.14,.19]});
        a.express(.15);
      }
      out.views.push(shot(0,1.26,3.09,0,.97));
      for(const prop of props)prop.group.visible=true;
      for(const a of sims)body.act(a,{type:'posture',posture:'crouch'});
      for(let i=0;i<110;i++)advance(1/60);
      for(const a of sims)a.express(world.clock());
      out.views.push(shot(.72,1.15,2.75,0,.69));
      return out;
    }""")
    folder=Path(tempfile.gettempdir())/'adaptive-residents-preview'
    folder.mkdir(exist_ok=True)
    for index,url in enumerate(result.pop('views')):
        (folder/f'{index}.jpg').write_bytes(base64.b64decode(url.split(',')[1]))
    print(folder,json.dumps(result))
    assert not errors,errors
    for person in result.values():
        assert person['parts']>=19 and person['nonempty'] and person['finite']
        assert person['curl']>.05 and person['pressure']
        assert person['minLid']<.20 and person['maxLipTravel']>.006 and person['quiet']
        assert 0<person['gravity']<=1 and person['stable']
        assert person['load']==.72 and person['unloaded']
        assert person['eyes']==[0,.123,.148]
    browser.close()

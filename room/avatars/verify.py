"""Check both exported residents in the isolated renderer. No local model calls."""
from pathlib import Path
import base64
import json
import os
import sys
import tempfile
from playwright.sync_api import sync_playwright

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tests'))
from isolated import fixture, root
sys.path.insert(0,str(root))
from cloud_browser import browser_args

def route(r):
    if r.request.url.endswith('/scene.js'):
        src=(root/'scene.js').read_text(encoding='utf8')
        return r.fulfill(content_type='application/javascript',body=src+"""
          import {gestureHand as auditGesture} from './hands.js';
          window.preview={renderer,THREE,gestureHand:auditGesture};""")
    return fixture(r)

with sync_playwright() as pw:
    browser=pw.chromium.launch(args=browser_args())
    p=browser.new_page()
    errors=[]
    p.on('pageerror',lambda e:errors.append(e.stack))
    p.add_init_script("window.__SIM_ENGINE='isolated'")
    p.route("**/*",route)
    p.goto('http://sim.test/')
    assert not errors,errors
    result=p.evaluate("""()=>{
      const {renderer,THREE,gestureHand}=preview,{sims,player,body,scene,world,capture,advance}=rig;
      const gl=renderer.getContext(),debug=gl.getExtension('WEBGL_debug_renderer_info');
      const out={renderer:gl.getParameter(debug?debug.UNMASKED_RENDERER_WEBGL:gl.RENDERER)};
      function measure(a,side){
        const sign=side==='left'?1:-1;
        const arm=a.arms[side],V=THREE.Vector3;
        const local=node=>a.person.worldToLocal(node.getWorldPosition(new V()));
        const tip=i=>local(arm.pads.find(p=>p.index===i&&p.tip).node);
        const initial=structuredClone(arm.state);
        const sleeve=a.person.getObjectByName(a.name+' / shoulder'+sign);
        const positions=sleeve.geometry.attributes.position;
        const rest=positions.array.slice();
        let lengthError=0;
        function sample(goal){
          arm.pose(0,goal);
          const upper=arm.elbow.position.distanceTo(arm.shoulder);
          const lower=arm.elbow.position.distanceTo(local(arm.joint));
          lengthError=Math.max(lengthError,Math.abs(upper-.304),Math.abs(lower-.268));
          return tip(1);
        }
        const salute=sample(gestureHand('salute',side));
        a.express(sign<0 ? .12 : .13);
        const sleeveTravel=positions.array.reduce((m,x,i)=>Math.max(m,Math.abs(x-rest[i])),0);
        const brow=salute.distanceTo(new V(sign*.08,1.65,.135));
        const face=salute.distanceTo(new V(0,1.625,0));
        const reach=sample(gestureHand('point',side)).z;
        const pointGap=reach-Math.max(tip(2).z,tip(3).z,tip(4).z);
        const high=sample(gestureHand('wave',side,1/6));
        const low=sample(gestureHand('wave',side,.5));
        const waveSpan=sign*(high.x-low.x);
        // Aim along the elbow pole. A zero-length normal here used to
        // collapse both links, even with the wrist well inside its reach.
        const parallel=new V(sign*.26,-1,-.72).normalize().multiplyScalar(.39)
          .add(arm.shoulder).sub(new V(sign*.047,0,-.084));
        sample({...initial,x:parallel.x,y:parallel.y,z:parallel.z,pitch:0,yaw:0,roll:0});
        arm.pose(0,initial);
        const leg=a.bones['leg'+sign],shin=a.bones['shin'+sign],foot=a.bones['foot'+sign];
        const knee=leg.position.x+shin.position.x;
        const ankle=knee+foot.position.x;
        const bindError=Math.max(Math.abs(knee-.118*sign),Math.abs(ankle-.134*sign));
        return {side,brow,face,reach,pointGap,waveSpan,sleeveTravel,lengthError,bindError};
      }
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
        const checks=['right','left'].map(side=>measure(a,side));
        a.express(.14);
        out[a.name]={minLid,maxLipTravel,quiet,gravity,stable,load,unloaded,checks,version:a.visualVersion,parts:animated.length,eyes:eye.toArray(),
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
      function gesture(name,t){
        for(const [i,a] of sims.entries()){
          const side=i?'left':'right';
          a.arms[side].pose(0,gestureHand(name,side,1/6));
          a.express(t);
        }
      }
      gesture('wave',.15);
      out.views.push(shot(0,1.26,3.09,0,.97));
      gesture('salute',.16);
      const salute=shot(0,1.55,2.21,0,1.46);
      gesture('point',.17);
      const point=shot(-1.47,1.63,2.14,0,1.32,.26);
      for(const prop of props)prop.group.visible=true;
      for(const a of sims)body.act(a,{type:'posture',posture:'crouch'});
      for(let i=0;i<110;i++)advance(1/60);
      for(const a of sims)a.express(world.clock());
      out.views.push(shot(.72,1.15,2.75,0,.69),salute,point);
      return out;
    }""")
    folder=Path(os.environ.get('SIM_PREVIEW_DIR',Path(tempfile.gettempdir())/'adaptive-residents-preview'))
    folder.mkdir(parents=True,exist_ok=True)
    for index,url in enumerate(result.pop('views')):
        (folder/f'{index}.jpg').write_bytes(base64.b64decode(url.split(',')[1]))
    print(folder,json.dumps(result))
    result.pop('renderer')
    assert not errors,errors
    assert set(result)=={'Leo','Nia'}
    for name,person in result.items():
        assert person['version']=='adaptive-rig-v3'
        for c in person['checks']:
            assert c['lengthError']<.00001 and c['bindError']<.00001,(name,c)
            assert c['brow']<.09 and c['face']>.154,(name,c)
            assert c['reach']>.68 and c['pointGap']>.065,(name,c)
            assert c['waveSpan']>.14 and c['sleeveTravel']>.005,(name,c)
        assert person['parts']>=19 and person['nonempty'] and person['finite']
        assert person['curl']>.05 and person['pressure']
        assert person['minLid']<.20 and person['maxLipTravel']>.006 and person['quiet']
        assert 0<person['gravity']<=1 and person['stable']
        assert person['load']==.72 and person['unloaded']
        assert person['eyes']==[0,.123,.148]
    browser.close()

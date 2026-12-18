"""Exercise the real body and senses offline, with no model calls."""
from pathlib import Path
import os, json, base64
from playwright.sync_api import sync_playwright
from isolated import fixture
with sync_playwright() as pw:
    browser=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
    p=browser.new_page()
    p.on('pageerror',lambda e: print(e.stack))
    p.add_init_script("window.__SIM_ENGINE='isolated'")
    p.route("**/*",fixture)
    p.goto('http://sim.test/')
    result=p.evaluate("""async()=>{
      const {people,sims,player,physical,body,advance,capture,objects,scene,world,kit}=window.rig;
      const [a,b]=sims,dt=1/60;
      const steps=n=>{for(let i=0;i<n;i++)advance(dt);scene.updateMatrixWorld();};
      const cmd=c=>body.act(a,c);
      const out={};
      a.angle=0;a.pos.set(0,.016,0);player.pos.set(0,.016,2.4);b.pos.set(1.8,.016,1);
      steps(2);
      body.sense(a);
      out.open=a.sight.You?.eyes;
      cmd({type:'wait'});steps(80);
      out.wait=a.angle===0&&a.pos.x===0&&a.pos.z===0;
      cmd({type:'hand',side:'left',x:.062,y:1.613,z:.17,pitch:0,yaw:-Math.PI/2,roll:0,fingers:[0,.2,.4,.6,.8]});
      steps(60);body.sense(a);
      out.cover=a.sight.You?.eyes;
      out.fingers=[...a.arms.left.state.fingers];
      out.eyes=capture(a);
      cmd({type:'hand',side:'left',x:.225,y:.704,z:.065,pitch:1.38,yaw:0,roll:0,fingers:[0,0,0,0,0]});
      steps(50);body.sense(a);
      out.uncover=a.sight.You?.eyes;
      out.postures=[];
      for(const posture of ['sit','stand','lie','stand','bend','crouch','stand']){
        cmd({type:'posture',posture});steps(110);
        const v=a.eye.getWorldPosition(a.pos.clone());
        out.postures.push([a.posture,Number(v.y.toFixed(2))]);
      }
      out.blocked=[];
      for(const side of [1,-1]){
        a.pos.set(0,.016,0);b.pos.set(.44*side,.016,.9);steps(2);
        cmd({type:'walk',forward:1,right:0});steps(65);
        out.blocked.push([a.block?.limb,a.pos.z]);
      }
      a.pos.set(0,.016,0);b.pos.set(-1.5,.016,-2);
      cmd({type:'look',yaw:0,pitch:-65});
      cmd({type:'hand',side:'right',x:-.18,y:1.16,z:.33,pitch:0,yaw:0,roll:0,fingers:[0,1,0,.5,0]});
      steps(60);body.sense(a);
      out.hand=a.sight.rightHand?.eyes;
      out.pitch=body.senses(a).pitch;
      out.assisted='proximity' in body.senses(a);
      const ball=objects.find(o=>o.key==='ball');
      ball.pos.set(0,1.4,-.8);steps(54);
      out.sounds=a.brain.snapshot().history.filter(e=>e.kind==='sound').length;
      out.floor=body.senses(a).contacts.filter(c=>c.material==='floor').length;
      return out;
    }""")
    Path(os.environ['TEMP'],'egg-occlusion.jpg').write_bytes(base64.b64decode(result.pop('eyes').split(',')[1]))
    print(json.dumps(result,indent=1))
    assert result['open']==result['uncover']=='LR' and result.get('cover')=='R'
    assert result['wait'] and not result['assisted'] and result['pitch']==-65
    assert result.get('hand') and len(set(result['fingers']))>=4
    assert [s for s,y in result['postures']]==['sit','stand','lie','stand','bend','crouch','stand']
    assert [s for s,y in result['blocked']]==['Left shin','Right shin']
    assert result['floor']==2 and result['sounds']>0
    import sys
    if '--stress' in sys.argv:
        report=p.evaluate("""()=>{
          const {people,sims,player,physical,body,advance,objects,scene,world,kit,canStand}=window.rig;
          const start=performance.now();
          let seed=28142;
          const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
          const range=(a,b)=>a+(b-a)*rand();
          const base={seed,steps:0,actions:0,blocked:0,contacts:0,minDistance:10,maxReach:0,errors:[]};
          people.forEach(body.home);physical.reset();
          let k=0;
          for(let j=0;j<512;j++){
            for(const a of sims){
              const side=rand()<.5?'left':'right';
              const f=()=>Array.from({length:5},rand);
              const c=[
               {type:'walk',forward:range(-2,2),right:range(-2,2)},
               {type:'turn',yaw:range(-180,180)},
               {type:'posture',posture:['stand','bend','crouch','sit','lie'][Math.floor(rand()*5)]},
               {type:'kick',side},
               {type:'look',pitch:range(-79,67),yaw:range(-75,75)},
               {type:'hand',side,x:range(-.8,.8),y:range(.1,1.9),z:range(-.4,.95),fingers:f(),pitch:range(-2,2),yaw:range(-2,2),roll:range(-2,2)},
               {type:'posture',posture:'stand'},
               {type:'walk',forward:range(-1,1),right:range(-1,1)},
               {type:'stop'},
               {type:'stroke',side,points:[[range(-.5,.5),range(.8,1.5),.4],[0,1.2,.5]]}
              ][Math.floor(rand()*10)];
              body.act(a,c);base.actions++;
            }
            const n=Math.floor(range(7,52));
            for(let i=0;i<n;i++){
              advance(1/60);base.steps++;
              if(i%8!==0)continue;
              for(const a of sims){
                if(a.block)base.blocked++;
                base.contacts+=a.sensation.contacts.length;
                const b=sims.find(x=>x!==a);
                base.minDistance=Math.min(base.minDistance,Math.hypot(a.pos.x-b.pos.x,a.pos.z-b.pos.z));
                for(const side of ['left','right']){
                  const arm=a.arms[side];
                  const w=a.person.worldToLocal(arm.joint.getWorldPosition(a.pos.clone()));
                  const d=Math.hypot(w.x-(side==='left'?.202:-.202),w.y-1.316,w.z);
                  base.maxReach=Math.max(base.maxReach,d);
                  if(!Number.isFinite(d)||d>.574)base.errors.push(['invalid reach',j,d]);
                }
              }
              for(const o of objects.filter(o=>o.movable)){
                if(!o.pos.toArray().every(Number.isFinite)||o.pos.y<0)base.errors.push(['object',j,o.key,o.pos.toArray()]);
              }
              if(base.errors.length>10)return base;
            }
            if(j%8===0){
              scene.updateMatrixWorld();
              for(const a of sims)body.sense(a);
            }
          }
          base.elapsed=(performance.now()-start)/1000;
          base.multiplier=base.steps/60/base.elapsed;
          return base;
        }""")
        print('Stress',json.dumps(report),flush=True)
        assert not report['errors'] and report['minDistance']>=.679 and report['actions']==1024
    browser.close()




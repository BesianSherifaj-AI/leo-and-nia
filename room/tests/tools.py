"""Isolated, accelerated trials. Only the starting drop and intent are supplied."""
import json,sys,os
from pathlib import Path
from playwright.sync_api import sync_playwright
from isolated import fixture,root
grips=json.loads((root/'training/grips.json').read_text())
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
    page=b.new_page()
    page.add_init_script("window.__SIM_ENGINE='isolated'")
    page.route('**/*',fixture)
    page.on('pageerror',lambda e:print(e.stack,flush=True))
    failed=[]
    start=int(os.environ.get("EGG_TRIAL_START",0))
    for trial in range(start,start+(int(sys.argv[1]) if len(sys.argv)>1 else 2)):
        for key in sys.argv[2:] or ['pen','eraser','ball','spray','apple']:
            page.goto('http://sim.test/')
            result=page.evaluate("""([key,k,grips,walk])=>{
              const {sims,physical,advance,world,objects}=rig,a=sims[k%2];
              a.motor.load(grips[k%2]);
              const item=objects.find(o=>o.key===key);
              const t=k*2.3;
              item.pos.set(.82*Math.cos(t),key==='ball'?.16:.36,.82*Math.sin(t));
              if(!['apple','ball'].includes(key))item.group.rotation.set(1.03+k*.31,t,.11,'YXZ');
              for(let i=0;i<110;i++)advance(1/60);
              const start=item.pos.toArray();
              world.act(a,{type:'pickup',target:key});
              let bend=0,old='',trace=[];
              for(let i=0;i<3900&&a.study.active;i++){
                advance(1/60);
                const s=a.study.status();
                bend=Math.max(bend,a.joints[2]);
                if(s.status!==old||i%600===0){
                  trace.push([i,s.status,...[a.pos.x,a.pos.z,a.angle,...item.pos.toArray()].map(x=>+x.toFixed(2)),!!a.sight[key]]);
                  old=s.status;
                }
              }
              for(let i=0;i<45;i++)advance(1/60);
              const s=a.study.status(),h=physical.state(a);
              const ok=s.lifts===1&&bend>2&&a.joints[2]<.01&&h.right.holding===key&&item.pos.y>1.05&&(key!=='ball'||h.left.holding===key);
              const scores=Object.values(a.motor.save().lowSkills||{});
              if(ok&&(!scores.some(v=>v.lifts>0&&v.rate>.5)||
                scores.reduce((n,v)=>n+v.misses,0)>s.misses))throw Error('Lift result missing or extra failure');
              if(walk&&ok){
                const options=Array.from({length:24},(_,i)=>i*Math.PI/12);
                const dir=options.find(t=>[.2,.45,.7].every(l=>rig.canStand(a,a.pos.x+l*Math.sin(t),a.pos.z+l*Math.cos(t))));
                world.act(a,{type:'walk',forward:.7*Math.cos(dir-a.angle),right:-.7*Math.sin(dir-a.angle)});
                const {goal}=a.carry;
                for(let i=0;i<16;i++)advance(1/60);
                if(!a.carry)throw Error('Carry stopped before interruption');
                const state=physical.snapshot(false),b=state.bodies.find(b=>b.key===key);
                const speed=key==='pen'?7.1:4.6;
                b.v=[speed*Math.sin(a.angle),-.21,speed*Math.cos(a.angle)];
                physical.restore(state);
                let low=99,flex=0;
                for(let i=0;i<6200&&(a.motion||a.study.active||a.carry);i++){
                  advance(1/60);
                  low=Math.min(low,item.pos.y);flex=Math.max(flex,a.joints[2]);
                }
                const r=a.study.status(),d=Math.hypot(a.pos.x-goal.x,a.pos.z-goal.z);
                const end=physical.state(a);
                return {key,actor:a.name,ok:low<.2&&flex>2&&!!r.drops&&!!r.lifts&&d<.005&&r.status==='Arrived with '+key&&end.right.holding===key&&(key!=='ball'||end.left.holding===key),
                  low,flex,gap:d,misses:r.misses,status:r.status,drops:r.drops};
              }
              return {key,actor:a.name,ok,learned:a.motor.save().lowSkills,frames:s.frames,misses:s.misses,...(!ok?{trace,start,end:s.status}:{})};
            }""",[key,trial,grips,bool(os.environ.get("KNOCK_WALK"))])
            print(trial,json.dumps(result),flush=True)
            if not result['ok']:failed.append((trial,key))
    b.close()
    assert not failed,failed

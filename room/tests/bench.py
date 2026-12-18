"""Isolated deterministic frame, eye, snapshot and memory workloads. No external save."""
from isolated import fixture,root
from playwright.sync_api import sync_playwright
import json,time,sys
with sync_playwright() as pw:
 b=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
 p=b.new_page()
 p.add_init_script("window.__SIM_ENGINE='isolated'")
 p.route('**/*',fixture)
 p.goto('http://sim.test/')
 stats=p.evaluate("""async()=>{
 const {sims,people,player,scene,body,physical,world,advance,capture,snapshot}=rig;
 const m={},dt=1/60;
 const now=()=>performance.now();
 const bench=(name,n,fn)=>{
  const a=[];
  for(let j=0;j<6;j++){
   const t=now();for(let i=0;i<n;i++)fn(i);
   if(j)a.push((now()-t)/n);
  }
  m[name]=+a.sort((x,y)=>x-y)[2].toFixed(4)
 };
 for(let i=0;i<300;i++)advance(dt);
 bench('physics_ms',350,()=>advance(dt));
 bench('two_senses_ms',60,()=>{scene.updateMatrixWorld(); for(const a of sims)body.sense(a)});
 bench('stereo_ms',4,i=>capture(sims[i%2]));
 for(let i=0;i<600;i++) for(const a of sims){
   a.brain.listen(player,'Example '+i+' - I noticed a change in the blue object by the whiteboard',true);
   a.brain.event('Fingertips sensed a different object '+i)
 }
 for(const a of sims){
    const snap=a.brain.snapshot();snap.inbox=[];a.brain.restore(snap);a.lastEye=capture(a);
 }
 snapshot(true);
 bench('frame_ms',200,()=>JSON.stringify(snapshot(false)));
 bench('save_ms',12,()=>JSON.stringify(snapshot(true)));
 m.frame_bytes=JSON.stringify(snapshot(false)).length;
 m.save_bytes=JSON.stringify(snapshot(true)).length;
 world.request=async()=>({action:{type:'wait'},reply:''});
 world.capture=()=>sims[0].lastEye;
 world.senses=()=>({});
 const a=sims[0];a.task=false;
 let start=now();
 for(let i=0;i<200;i++){
   a.brain.listen(player,'What changed by the blue object on the whiteboard?',true);
   a.brain.tick();await Promise.resolve();await Promise.resolve();
 }
 m.recall_ms=+((now()-start)/200).toFixed(4);
 return m
 }""")
 b.close()
 print(json.dumps(stats))

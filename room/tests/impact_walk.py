"""Drop the apple behind Leo after a repeatable pen pickup. Never drive Nia.
The control uses wait. --live sends actual stereo and proprioception to the local model.
"""
import argparse
import json
import os
from pathlib import Path
import sys
import threading
from playwright.sync_api import sync_playwright
import isolated

parser = argparse.ArgumentParser()
parser.add_argument('--live',action='store_true')
parser.add_argument('--reference',type=Path)
args = parser.parse_args()
if args.reference:
    assert not args.live
    isolated.root = args.reference.resolve(strict=True)
skills=json.loads((isolated.root/'training/grips.json').read_text())
stop=threading.Event()
memory=[]
def watch():
    gpu=gpu_budget.Nvidia()
    try:
        while not stop.is_set():
            memory.append(gpu.used())
            stop.wait(.05)
    finally:
        gpu.close()
if args.live:
    os.environ['SIM_MODEL']='egg-awareness'
    sys.path.insert(0,str(isolated.root))
    import gpu_budget
    from intelligence import think
    monitor=threading.Thread(target=watch,daemon=True)
    monitor.start()
    def query(state):
        assert state['name']=='Leo'
        assert memory and 0<max(memory)<gpu_budget.LIMIT-gpu_budget.RESERVE
        return think(state)

experiment="""async ([skills,audible,live])=>{
 const {sims,objects,body,scene,advance,world,command}=rig,a=sims[0],step=()=>advance(1/60);
 command({type:'restore'});
 a.motor.load(skills[0]);sims[1].pos.set(100,.016,100);sims[1].person.visible=false;sims[1].brain.suspend();
 for(let i=0;i<90;i++)step();
 world.act(a,{type:'pickup',target:'pen'});
 for(let i=0;i<4300&&a.study.active;i++)step();
 const initial=a.sensation.right.holding,old=a.pos.clone();
 const fruit=objects.find(o=>o.key==='apple');
 fruit.pos.set(old.x-1.5*Math.sin(a.angle),.092,old.z-1.5*Math.cos(a.angle));
 for(let i=0;i<60;i++)step();
 const started=world.clock(),t=()=>+(world.clock()-started).toFixed(3),calls=[],actions=[];
 const walk={type:'walk',forward:-1},goal='Walk one metre backwards holding the pen';
 a.brain.restore({goal,savedAt:started,action:walk,context:{private:false},receivedAt:started});
 const play=world.act.bind(world);
 world.act=(p,c)=>{actions.push([t(),c.type]);return play(p,c)};
 world.emit=()=>{};
 world.request=async(_,s)=>{
   const entry={t:t(),heard:s.sounds,attention:s.attention,active:!!a.task,grip:s.senses.right.grip,held:s.senses.right.holding,view:Object.keys(s.senses.visible),goal:s.goal,stereo:!!s.image};
   calls.push(entry);
   const r=live?await window.localDecision(s):{action:{type:'wait'},goal:'keep'};
   entry.at=t();entry.activeOnReturn=!!a.task;entry.choice=structuredClone(r.action);entry.reply=r.reply;entry.see=r.see;
   return r;
 };
 scene.updateMatrixWorld();body.sense(a);
 a.brain.observe?.(a.sensation);
 if(audible)fruit.pos.y=.48;
 world.act(a,walk);let lost=false,ended=null;
 const start=performance.now();
 for(let i=0;i<165;i++){
   if(live&&i%3===0)await new Promise(resolve=>setTimeout(resolve,Math.max(0,start+i*1000/60-performance.now())));
   step();
   if(i%9===0){scene.updateMatrixWorld();body.sense(a);}
   if(a.task)a.brain.tick();
   await Promise.resolve();
   if(!a.task&&ended===null)ended=t();
   if(!a.sensation.right.holding)lost=true;
 }
 for(let i=0;i<100&&a.brain.busy;i++)await new Promise(r=>setTimeout(r,50));
 const b=a.brain.snapshot();
 return {audible,initial,calls,actions,lost,ended,d:old.distanceTo(a.pos),held:a.sensation.right.holding||null,goal:b.goal,stale:b.stale||0,latency:b.latency,expired:b.expired,errors:b.history.filter(e=>e.kind==='error'),sounds:b.history.filter(e=>e.kind==='sound')};
}"""
results=[]
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
        for audible in (False,True):
            page=browser.new_page()
            page.add_init_script("window.__SIM_ENGINE='isolated'")
            page.route('**/*',isolated.fixture)
            if args.live:
                page.expose_function('localDecision',query)
            page.goto('http://sim.test/')
            row=page.evaluate(experiment,[skills,audible,args.live])
            results.append(row)
            page.close()
        browser.close()
finally:
    stop.set()
    if args.live: monitor.join()
print(json.dumps(dict(live=args.live,source=str(isolated.root),peakBytes=max(memory,default=None),runs=results),indent=2))
for r in results:
    assert r['initial']=='pen' and not r['errors'] and not r['expired'],r
    assert bool(r['sounds'])==r['audible'],r
    if r['audible'] and not args.reference:
        c=r['calls'][0]
        assert c['active'] and c['grip'] and c['held']=='pen' and 'behind' in c['heard'][0][1],c
        assert c['stereo'] and 'apple' not in c['view'] and c['t']<.5,c
    else:
        assert not r['calls'],r
    if not args.live or not r['audible']:
        assert not r['lost'] and abs(r['d']-1)<.01,r
if args.live:
    assert 0<max(memory)<gpu_budget.LIMIT

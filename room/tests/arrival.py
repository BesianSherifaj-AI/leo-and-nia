"""Accelerated production physics and stereo vision. In --lm mode Qwen chooses whether to act."""
import sys,json,os
from pathlib import Path
from isolated import fixture,root
from playwright.sync_api import sync_playwright
sys.path.insert(0,str(root))
live='--lm' in sys.argv
default=root.parent/'before/egg-v1.json'
if not default.exists():default=root.parent/'SIM-data/egg-v1.json'
restore=Path(os.environ.get('EGG_SNAPSHOT',default))
save=json.loads(restore.read_text('utf8'))
if live:
    import grounding
    from intelligence import think
    grounding.classify("hello","Leo")
with sync_playwright() as pw:
    browser=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
    p=browser.new_page()
    p.on('pageerror',lambda e:print(e.stack,flush=True))
    p.add_init_script("window.__SIM_ENGINE='isolated'")
    p.route('**/*',fixture)
    if live:p.expose_function('localThink',think)
    p.goto('http://sim.test/')
    p.evaluate("save=>{window.testSave=save}",save)
    trials=[['leo come to me','You',0],['Nia come here','You',1],['come both to me','You',2],
            ['Leo go to blue triangle','blue',0],['Nia walk over to the yellow cube','yellow',1],
            ['Leo, go next to the red sphere','red',0],['Leo, get close to Nia','Nia',0],
            ['Nia go to the whiteboard','board',1],['Could you come stand beside me?','You',0],
            ['can you get up and come over here','You',1]]
    if not live:trials=trials*3
    results=[]
    for i,(msg,target,n) in enumerate(trials):
        r=p.evaluate(r"""async ([i,msg,target,n,live])=>{
            const {sims,people,player,body,scene,advance,command,world,objects}=rig;
            const tick=()=>advance(1/60);
            const save=structuredClone(testSave);
            save.paused=false;
            for(const a of save.people.slice(1)){a.brain.inbox=[];a.brain.attempt=null;a.navigation=a.motion=a.kick=a.path=null;}
            command({type:'restore',state:save});
            const actors=n===2?sims:[sims[n]];
            const start=actors.map(a=>a.distance);
            const obj=people.find(x=>x.name===target)||objects.find(o=>o.key===target);
            const dist=a=>Math.hypot(a.pos.x-obj.pos.x,a.pos.z-obj.pos.z);
            if(i>=8){
              let seed=33+i*413;
              const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2**32);
              for(const a of people){
                let x,z;
                do{x=9*rng()-4.5;z=9*rng()-4.5}while(!rig.canStand(a,x,z));
                a.pos.set(x,.016,z);a.angle=rng()*6.28;
              }
              for(const a of actors)body.act(a,{type:'posture',posture:['lie','sit','crouch','stand'][i%4]});
              for(let t=0;t<65;t++)tick();
            }
            const initial=actors.map(a=>[+dist(a).toFixed(2),a.posture]);
            const begin=world.clock();
            let decisions=[];
            if(live){
              world.request=async(_,data)=>{
                const result=await localThink(data);
                decisions.push([data.name,result.action,result.reply,result.interpretation?.decision]);return result;
              };
              command({type:'chat',text:msg,to:i<2||i>=8?actors[0].name:''});
              for(const a of sims)if(a.brain.snapshot().queued)a.brain.tick();
              while(sims.some(a=>a.brain.busy))await new Promise(r=>setTimeout(r,15));
            }else{
              // This motor-only test supplies both actions normally selected
              // by the planner. Navigation cannot stand up on anyone's behalf.
              for(const a of actors)if(a.posture!=='stand')world.act(a,{type:'posture',posture:'stand'});
              for(const a of actors)world.act(a,{type:'approach',target});
            }
            const otherMoved=sims.some(a=>!actors.includes(a)&&!!(a.nav.active||a.motion||a.study.active));
            let worst=99,t=0;
            while(t++<1630&&actors.some(a=>a.nav.active)){
              tick();
              for(const a of actors){
                for(const b of people)if(b!==a)worst=Math.min(worst,Math.hypot(a.pos.x-b.pos.x,a.pos.z-b.pos.z));
              }
            }
            return {i,msg,decisions,initial,otherMoved,t,closest:+worst.toFixed(3),agents:actors.map((a,j)=>{
                const b=a.brain.snapshot();
                body.sense(a);
                const last=b.history.filter(x=>x.at>=begin&&['feedback','outcome'].includes(x.kind)&&/confirmed by sight|could not|obstructed|no room/i.test(x.text)).at(-1);
                return {name:a.name,walk:+(a.distance-start[j]).toFixed(2),d:+dist(a).toFixed(2),pose:a.posture,
                 feedback:last?.text,ok:a.posture==='stand'&&dist(a)<1.54&&last?.text.includes('confirmed by sight')&&!!a.sight[target]};
            })};
        }""",[i,msg,target,n,live])
        ok=not r['otherMoved'] and r['closest']>=.678 and all(a['ok'] for a in r['agents'])
        print('PASS' if ok else 'MISS', r if (live or not ok) else (i,r['initial'],r['t']),flush=True)
        results.append(dict(r,success=ok))
    browser.close()
    print(sum(r['success'] for r in results),'/',len(results),flush=True)
    if not all(r['success'] for r in results):sys.exit(1)


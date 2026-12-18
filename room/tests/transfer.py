"""Isolated motor tests, with model choices supplied at the boundary only."""
import sys,os,json
from playwright.sync_api import sync_playwright
from isolated import fixture,root

with sync_playwright() as pw:
    browser=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
    p=browser.new_page()
    p.on('pageerror',lambda e:print(e.stack))
    p.add_init_script("window.__SIM_ENGINE='isolated'")
    p.route('**/*',fixture)
    grips=json.loads((root/'training/grips.json').read_text())
    failures=[]
    scenario=os.environ.get('EGG_SCENARIO','stand')
    assert scenario in ('stand','floor','drop','second','knock')
    live=json.loads((root/'tests'/'floor_start.json').read_text()) if scenario!='stand' else None
    start=int(os.environ.get('EGG_TRIAL_START',0))
    indices=os.environ.get('EGG_CASES')
    for trial in (map(int,indices.split(',')) if indices else range(start,start+(int(sys.argv[1]) if len(sys.argv)>1 else 2))):
        p.goto('http://sim.test/')
        res=p.evaluate("""async ([trial,grips,debug,scenario,live])=>{
          const {sims,people,advance,scene,physical,body,world,snapshot}=rig;
          const fruit=rig.objects.find(o=>o.key==='apple');
          if(trial===1){
            const poses=[[2.639,-.12,2.93],[5.79977,-1.35459,1.5708],[5.61986,-.69867,1.5708]];
            people.forEach((a,i)=>{a.pos.set(poses[i][0],.016,poses[i][1]);a.angle=poses[i][2]});
          }else if(trial>1){
            let seed=533+trial*1717;
            const rand=()=>{seed=seed*16807%2147483647;return seed/2147483647;};
            for(const a of sims){
              let x,z;
              do{x=rand()*9-4.5;z=rand()*8-4;}while(!rig.canStand(a,x,z));
              a.pos.set(x,.016,z);a.angle=rand()*6.28;
            }
          }
          for(const [i,a] of sims.entries()){
            if(!a.motor.load(grips[i]))throw Error('No skills');
          }
          const ground=scenario==='floor'||scenario==='second';
          if(ground){
            if(trial===1){
              people.forEach((a,i)=>{const [x,z,angle]=live.actors[i];a.pos.set(x,.016,z);a.angle=angle});
              fruit.pos.fromArray(live.fruit);
            }else{
              let seed=3709+trial*7603;
              const u=()=>{seed=seed*16807%2147483647;return seed/2147483647;};
              do{fruit.pos.set((u()-.5)*9,.092,(u()-.5)*8);}
              while(!rig.canStand(sims[0],fruit.pos.x,fruit.pos.z)||fruit.pos.distanceTo(sims[0].pos)<.67);
            }
          }
          if(scenario==='second')sims[0].motor.learnReach(sims[0].motor.prefer((await import('/floorPolicy.js')).floorPolicy).seed,false);
          for(const a of people)body.pose(a,0);
          for(let i=0;i<5;i++)advance(1/60);
          const [a,b]=sims;
          world.act(a,{type:'offer_apple'});world.act(b,{type:'receive_apple'});
          let status='',trace=[],both=0,solo=0,lift=0,first=false,walk=0,seen=false,eyes=false,old=a.distance,at;
          const sample=p=>[p.pos.x,p.pos.z,p.angle,p.sensation.right.grip,+p.sensation.right.pressure,p.block?.at||0].map(x=>+Number(x).toFixed(3));
          let landed=false,bent=0,below=false,lowGrip=false,rose=false,dropped=false,retries=0,lifts=0,drops=0,strategy=null;
          for(let j=0;j<8950;j++){
            advance(1/60);
            const h=a.sensation.right,q=b.sensation.right;
            if(dropped&&fruit.pos.y<.097)landed=true;
            bent=Math.max(bent,a.joints[2]);
            if(fruit.pos.y<.11&&a.sight.apple&&a.joints[2]>1.9)below=true;
            if(fruit.pos.y<.17&&h.holding==='apple'&&a.joints[2]>1.9)lowGrip=true;
            if(lowGrip&&h.holding==='apple'&&fruit.pos.y>1.15&&a.joints[2]<.01)rose=true;
            if((scenario==='drop'||scenario==='knock')&&!dropped&&fruit.pos.y>1.26&&h.holding==='apple'){
              // Single outward knock in isolated physics only. No position or grip edit.
              const state=physical.snapshot(false),v=state.bodies.find(o=>o.key==='apple').v;
              const theta=a.angle+(scenario==='drop'?.52:1.45)*Math.sin(trial*2.4);
              v[0]-=4.3*Math.cos(theta);v[2]+=4.3*Math.sin(theta);
              physical.restore(state);dropped=true;
            }
            if(!first&&a.sight.apple)seen=true;
            if(!q.grip&&b.sight.apple)eyes=true;
            if(h.holding==='apple'){
              first=true;lift=Math.max(lift,fruit.pos.y-1.094);walk+=a.distance-old;
              if(q.holding==='apple')both++;
            }
            old=a.distance;
            if(both&&q.holding==='apple'&&!h.grip&&fruit.pos.y>1.1)solo++;else solo=0;
            if(j%5===0){
              const info=snapshot(false).exchange;
              ({retries,lifts,drops,strategy}=info||{});
              if(debug&&(status!==info?.status||j%300===0)&&trace.length<35)trace.push([j,info?.status,sample(a),sample(b),fruit.pos.toArray().map(x=>+x.toFixed(3)),a.sight.apple?.point,b.sight.apple?.point]);
              status=info?.status;
              if(!info?.active){at=j;break;}
            }
          }
          return {status,at,knock:dropped,landed,bent:+bent.toFixed(2),below,lowGrip,rose,retries,lifts,drops,strategy,seen,eyes,first,lift:+lift.toFixed(3),walk:+walk.toFixed(3),both,solo,trace};
        }""",[trial,grips,len(sys.argv)<3,scenario,live])
        if not (res['first'] and res['seen'] and res['eyes'] and res['lift']>.1 and res['both'] and res['solo']>=57 and 'handed' in res['status'] and (scenario not in ('drop','knock') or res['knock']) and (scenario=='stand' or scenario=='knock' and not res['landed'] or (res['below'] and res['lowGrip'] and res['rose'] and res['lifts'] and (scenario!='drop' or res['drops'])))):
            failures.append(trial)
        if len(sys.argv)<3:
            for row in res.pop('trace'):print(*row)
        print(trial,json.dumps(res),flush=True)
    browser.close()
    assert not failures, f'Failed pairs {failures}'


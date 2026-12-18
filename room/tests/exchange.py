"""Failure paths use the isolated renderer. The live room is never connected."""
from playwright.sync_api import sync_playwright
from isolated import fixture,root
import json
with sync_playwright() as pw:
    b=pw.chromium.launch(args=['--enable-webgl','--ignore-gpu-blocklist','--use-angle=d3d11'])
    p=b.new_page()
    p.route('**/*',fixture)
    p.add_init_script("window.__SIM_ENGINE='isolated'")
    p.goto('http://sim.test/')
    p.evaluate("""async grips=>{
      const {floorPolicy}=await import('/floorPolicy.js');
      const {sims,advance,body,world,command,snapshot,objects}=rig;
      const [a,b]=sims;
      command({type:'restore'});
      const step=n=>{for(let i=0;i<n;i++)advance(1/60);};
      const check=(value,msg)=>{if(!value)throw Error(msg)};
      const apple=objects.find(x=>x.key==='apple');
      const start=apple.pos.clone();
      const offer=()=>world.act(a,{type:'offer_apple'});
      const agree=()=>world.act(b,{type:'receive_apple'});
      const reset=scope=>command({type:'reset',scope});
      const state=()=>snapshot(false).exchange;
      offer();
      check(!state(),'Untrained offer ran');
      sims.forEach((p,i)=>p.motor.load(grips[i]));
      step(5);b.study.start(null,null,'erase_ink',true);offer();agree();
      check(b.study.active&&state().status.includes('finish at the board'),'Interrupted busy recipient');
      b.study.finish('Done');step(2);
      check(state().status==='Waiting for Nia'&&!state().seen,'No invitation after board work');
      world.onAnswer(b,{type:'wait'});
      check(!state().active&&!state().ok,'Deferred refusal ignored');
      reset('room');step(5);offer();step(120);
      check(!a.distance&&!b.distance&&!a.sensation.right.grip,'Moved before consent');
      world.onAnswer(b,{type:'wait'});step(20);
      check(!state().active&&!state().ok&&apple.pos.distanceTo(start)<.005,'Refusal ignored');
      reset('room');step(5);offer();agree();step(65);
      const halt=a.pos.clone();
      command({type:'stopStudy'});step(90);
      check(a.pos.equals(halt)&&!state().active&&!state().ok,'Moved after stop');
      reset('room');step(5);
      const sense=body.sense;
      body.sense=p=>{sense(p);delete p.sight.apple;};
      offer();agree();step(470);
      check(!state().seen&&!state().grasp&&!a.sensation.right.grip,'Reached invisible fruit');
      // Keep the apple occluded for 55 simulated seconds in total.
      step(55*60-470);
      check(state().active&&!state().grasp,'Search ended early');
      body.sense=sense;
      for(let j=0;j<4700&&state().active;j++)step(1);
      check(state().ok&&state().solo>=60,'Long search consumed delivery time');
      reset('room');step(5);offer();agree();
      for(let i=0;i<400&&!a.sensation.right.holding;i++)step(1);
      check(a.sensation.right.holding==='apple','No initial grip');
      // Fault injection only. Simulate the fruit being knocked free.
      apple.pos.x+=.34;step(20);
      check(state().active&&state().drops===1&&a.motor.carryGain<1,'Miss not learned');
      const gain=a.motor.carryGain;
      for(let j=0;j<4900&&state().active;j++)step(1);
      check(state().ok&&state().lifts>=1&&state().solo>=60,'Same offer not recovered');
      // A second attempt loses visual contact at the bottom of the squat.
      // The next attempt should prefer a different verified grip.
      reset('room');step(5);
      apple.pos.set(.12,.092,.09);step(5);
      const first=a.motor.prefer(floorPolicy).seed;
      body.sense=p=>{sense(p);if(p===a&&p.joints[2]>.7)delete p.sight.apple;};
      offer();agree();
      for(let i=0;i<2400&&!state().retries;i++)step(1);
      check(state().retries===1&&!state().grasp&&state().active,'Lost sight ignored');
      body.sense=sense;
      const second=a.motor.prefer(floorPolicy).seed;
      check(first!==second,'Failed reach repeated');
      for(let i=0;i<4400&&state().active;i++)step(1);
      check(state().strategy===second&&state().ok,'Alternative reach not completed');
      const learned=a.motor.save();
      check(learned.lowSkills[first].misses&&learned.lowSkills[second].lifts,'No skill credit');
      reset('minds');check(a.motor.carryGain===gain&&a.motor.prefer(floorPolicy).seed===second,'Minds cleared motor learning');
      reset('skills');check(a.motor.carryGain===1&&!a.motor.save().lowSkills,'Skill reset left motor learning');
      check(a.motor.load(learned)&&a.motor.carryGain===gain&&a.motor.prefer(floorPolicy).seed===second,'Skills failed to reload');
      reset('all');check(!state()&&!a.motor.status().version,'Reset failed');
    }""",json.loads((root/'training/grips.json').read_text()))
    print('Skill gate, consent, refusal, stop, visual occlusion, drop learning, persistence and resets passed')
    b.close()
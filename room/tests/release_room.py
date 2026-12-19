"""Verify spontaneous support, voluntary withdrawal, gravity and landing in a pair."""
import json
import sys
from playwright.sync_api import sync_playwright
from isolated import fixture,root
sys.path.insert(0,str(root))
from cloud_browser import browser_args

test="""skills=>{
  const {sims,objects,world,advance,command,snapshot,scene}=rig;
  const tick=n=>{for(let i=0;i<n;i++)advance(1/60);scene.updateMatrixWorld(true)};
  const apple=objects.find(o=>o.key==='apple');
  const out=[];
  const check=(v,msg)=>{if(!v)throw Error(msg+' '+JSON.stringify(out))};
  command({type:'restore'});
  for(const [name,setup,side] of [
      ['Nia','floor','right'],['Leo','floor','right'],
      ['Nia','cradle','right'],['Leo','cradle','left']]){
    command({type:'reset',scope:'all'});
    const a=sims.find(p=>p.name===name);
    for(const p of sims)check(p.motor.load(skills.find(s=>s.owner===p.name)),'grip policy');
    const actual=()=>a.arms[side].state,sensed=()=>a.sensation[side];
    const raw={type:'hand',side,fingers:[0,0,0,0,0]};
    if(setup==='floor'){
      apple.pos.set(.19,.092,-.37);tick(90);
      world.act(a,{type:'pickup',target:'apple'});
      for(let i=0;i<4300&&a.study.active;i++)advance(1/60);
      tick(60);
    }else{
      // A reproducible preloaded contact, independent of which grasp the
      // pickup controller chose. Match Nia's recorded wrist and mirror it
      // for Leo. Only seed pose and fruit coordinates. No grip flag, force,
      // joint constraint or contact is injected, even during initialization.
      const sign=side==='right'?-1:1;
      a.pos.set(1.9*sign,.016,-2.85);a.angle=0;
      world.act(a,{...raw,x:.269*sign,y:1.239,z:.429,pitch:.445,yaw:-.115*sign,roll:-.2*sign});
      tick(90);
      const seed=JSON.parse(JSON.stringify(snapshot(true)));
      const fruit=seed.physics.bodies.find(b=>b.key==='apple');
      const center=a.arms[side].hand.localToWorld(apple.pos.clone().set(.012*sign,.061,.013));
      fruit.p=center.toArray();fruit.v=[0,0,0];fruit.w=[0,0,0];
      command({type:'restore',state:seed});
      tick(45);
      check(apple.pos.distanceTo(center)<.01&&sensed().loadKg>.15&&sensed().pads[0]>.1&&sensed().pads[1]>.1,
        'No measured stationary thumb/index support '+name+' '+JSON.stringify(sensed()));
    }
    check(sensed().holding==='apple',setup+' '+name+' '+(a.study.status()?.status||'idle')+
      ' '+JSON.stringify(sensed()));
    const initial=JSON.parse(JSON.stringify(snapshot(true)));
    const wrist={...actual()};
    world.act(a,raw);tick(90);
    const manualHolding=sensed().holding||null;
    check(!a.hands[side].releaseMotion&&Math.abs(actual().roll-wrist.roll)<.03,'manual opening caused withdrawal');
    check(actual().fingers.every(x=>x===0),'failed to extend');
    out.push({name,setup,side,manualHolding,wrist:[wrist.x,wrist.y,wrist.z,wrist.pitch,wrist.yaw,wrist.roll]});
    if(setup==='cradle')check(manualHolding==='apple'&&sensed().loadKg>.15,
      'manual zero-finger command must leave this open palm loaded');
    if(!manualHolding){command({type:'restore',state:initial});tick(12);}
    const start=apple.pos.clone(),outcomes=[],original=a.brain.outcome;
    a.brain.outcome=(text,ok,kind,code)=>{
      if(kind==='hand')outcomes.push({text,ok,code,holding:sensed().holding,touching:sensed().touching});
      original(text,ok,kind,code);
    };
    world.act(a,{...raw,releaseIntent:true});
    check(apple.pos.distanceTo(start)===0&&!!a.hands[side].releaseMotion,'dispatch moved object');
    let maxStep=0,roll=0,withdraw=0;
    for(let i=0;i<180;i++){
      const prev=apple.pos.clone();
      advance(1/60);maxStep=Math.max(maxStep,apple.pos.distanceTo(prev));
      roll=Math.max(roll,Math.abs(actual().roll-wrist.roll));
      withdraw=Math.max(withdraw,wrist.z-actual().z);
    }
    a.brain.outcome=original;
    Object.assign(out.at(-1),{finalHeight:apple.pos.y,drop:start.y-apple.pos.y,maxStep,roll,withdraw,outcomes});
    check(!sensed().holding&&!sensed().touching?.includes('apple')&&!a.hands[side].releaseMotion,'contact persisted');
    check(start.y-apple.pos.y>.65&&apple.pos.y<.16&&maxStep<.14,'missing gravity-driven landing');
    check(outcomes.length===1&&outcomes[0].ok&&outcomes[0].code==='released'&&!outcomes[0].holding&&
      !outcomes[0].touching?.includes('apple'),'unmeasured or duplicate result');
    if(manualHolding)check(roll>.05&&withdraw>.005,'open palm did not roll and withdraw');
    if(setup==='cradle')check((actual().roll-wrist.roll)*(side==='right'?-1:1)>0,'palm rolled inward');
  }
  return out;
}"""

if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(args=browser_args())
        page=browser.new_page()
        page.on('pageerror',lambda e: print(e.stack,flush=True))
        page.add_init_script("window.__SIM_ENGINE='isolated'")
        page.route('**/*',fixture)
        page.goto('http://sim.test/')
        print(json.dumps(page.evaluate(test,json.loads((root/'training/grips.json').read_text()))))
        browser.close()

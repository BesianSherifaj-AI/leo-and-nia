"""Exercise actual rig contacts and actuation in the isolated browser fixture."""
from pathlib import Path
import json
import sys
from playwright.sync_api import sync_playwright
from isolated import fixture
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from cloud_browser import browser_args

test="""async () => {
  const {sims,objects,advance,command,world,scene,snapshot,canStand}=rig;
  const [leo,nia]=sims,byKey=k=>objects.find(o=>o.key===k);
  const steps=byKey('steps'),bars=byKey('bars'),crate=byKey('crate');
  const tick=n=>{for(let i=0;i<n;i++)advance(1/60);scene.updateMatrixWorld(true)};
  const check=(flag,msg)=>{if(!flag)throw Error(msg)};
  const log=[];
  function face(a,x,z,angle=0,tilt=-.4){
    a.pos.set(x,.016,z);a.angle=angle;a.tilt=tilt;a.aim=0;
    tick(40);return world.senses(a);
  }
  function trial(a,type){
    const prev=a.practice?.[type]?.passed||0;
    const sensory=world.senses(a);
    world.act(a,{type});
    check(a.challengeMove,type+' refused '+JSON.stringify([a.practice?.last,sensory.visible]));
    let load=0,rise=0,pressure=0,both=0,stepsTaken=0;
    for(let i=0;i<840&&a.challengeMove;i++){
      advance(1/60);
      const m=a.challengeMove;
      load=Math.max(load,m?.supportN||0);
      rise=Math.max(rise,a.pos.y-.016);
      const {left,right}=a.sensation;
      pressure=Math.max(pressure,(left.pushN||0)+(right.pushN||0));
      if(left.onRail&&right.onRail&&left.underRail&&right.underRail)both++;
      if(m?.legs)stepsTaken=Math.max(stepsTaken,Math.round((a.pos.y-.016)/.16));
    }
    const result={name:a.name,type,last:a.practice?.last,skill:a.practice?.[type],rise,load,both,pressure};
    log.push(result);
    check(!a.challengeMove&&result.skill?.passed===prev+1,JSON.stringify(result));
    if(type==='jump')check(rise>.20&&a.pos.y===.016,'bad landing');
    if(type==='climb')check(stepsTaken===3&&Math.abs(a.pos.y-.496)<.01,'failed climb');
    if(type==='push')check(pressure>62&&result.skill.distance>.34,'no measurable push');
    if(type==='grip_bars')check(both>25&&load>500&&rise>.07,'no loaded grip');
    tick(45);
  }
  command({type:'restore'});tick(20);
  check(!canStand(leo,crate.pos.x,crate.pos.z),'walk through crate');
  check(!canStand(nia,steps.pos.x,steps.pos.z),'walk through steps');
  world.act(leo,{type:'climb'});
  check(!leo.challengeMove&&!leo.practice?.climb,'unexpected distant climb');
  for(const a of sims){
    face(a,-3.6,4.5);
    for(const type of ['salute','wave','point','jump','jump'])trial(a,type);
    check(a.practice.jump.launch>2.26,'practice did not adapt take-off');
    face(a,steps.pos.x,steps.pos.z+1.34,Math.PI,-.75);
    trial(a,'climb');
    face(a,bars.pos.x,bars.pos.z+1.53,Math.PI,-.35);
    trial(a,'grip_bars');
    face(a,crate.pos.x,crate.pos.z-1.17);
    trial(a,'push');
    face(a,a===leo?1.12:-1.12,.46);
  }
  const saved=JSON.parse(JSON.stringify(snapshot(true)));
  const z=crate.pos.z;crate.pos.z=2;
  command({type:'restore',state:saved});tick(4);
  check(Math.abs(crate.pos.z-z)<.01&&leo.practice.jump.attempts===2,'restore of mass or practice');
  // Heavy load needs both people on the same face. The first attempt alone
  // must stall without passing. Starting together must add their forces.
  crate.mass=40;
  face(leo,crate.pos.x-.39,z-1.04);face(nia,crate.pos.x+.39,z-1.04);
  world.act(leo,{type:'push'});tick(175);
  check(!leo.challengeMove&&Math.abs(crate.pos.z-z)<.01&&leo.practice.push.passed===1,'solo moved heavy load');
  world.act(leo,{type:'push'});world.act(nia,{type:'push'});tick(225);
  check(crate.pos.z-z>.4&&leo.practice.push.passed===2&&nia.practice.push.passed===2,
    'team failed '+JSON.stringify([leo.practice,nia.practice,crate.pos.z-z]));
  face(leo,-3.6,4.5);world.act(leo,{type:'jump'});tick(25);
  check(leo.pos.y>.1,'not airborne');
  const airborne=JSON.parse(JSON.stringify(snapshot(true)));
  tick(8);const expected=[leo.pos.y,leo.pos.z,leo.flight?.vy];
  command({type:'restore',state:airborne});tick(8);
  check(Math.max(...[leo.pos.y,leo.pos.z,leo.flight?.vy].map((n,i)=>Math.abs(n-expected[i])))<1e-6,
    'mid-flight restore changed trajectory');
  world.act(leo,{type:'stop'});tick(60);
  check(!leo.flight&&!leo.challengeMove&&leo.pos.y===.016,'interrupted jump suspended');
  face(nia,bars.pos.x,bars.pos.z+1.48,Math.PI,-.37);
  world.act(nia,{type:'grip_bars'});
  let frames=0;
  while((nia.challengeMove?.loaded||0)<.22&&++frames<300)advance(1/60);
  check(nia.challengeMove?.supportN>400,'missing loaded grip before restore');
  const hanging=JSON.parse(JSON.stringify(snapshot(true)));tick(185);
  const terminal=JSON.stringify(nia.practice.grip_bars);
  command({type:'restore',state:hanging});tick(185);
  check(!nia.challengeMove&&terminal===JSON.stringify(nia.practice.grip_bars),'rail restore lost load or learned twice');
  return {log,teamDistance:crate.pos.z-z,interruption:'grounded',reloaded:['airborne','under load']};
}"""

if __name__ == '__main__':
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=browser_args())
        page = browser.new_page()
        page.on('pageerror', lambda error: print(error.stack, flush=True))
        page.add_init_script("window.__SIM_ENGINE='isolated'")
        page.route('**/*', fixture)
        page.goto('http://sim.test/')
        print(json.dumps(page.evaluate(test)))
        browser.close()

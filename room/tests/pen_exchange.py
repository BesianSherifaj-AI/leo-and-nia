"""Physical handoffs through the ordinary action API in a fully local browser.

Neither resident nor pen is repositioned.  Test commands supply choices only.
"""
import json
from explore_awareness import root, run

EXERCISE = """([skills,giver])=>{
  const {sims,advance,world,snapshot,physical}=rig;
  const a=sims.find(p=>p.name===giver), b=sims.find(p=>p!==a);
  const check=(ok,msg)=>{if(!ok)throw new Error(msg+' '+JSON.stringify(status()))};
  const status=()=>snapshot(false).exchange;
  const act=(p,type,item='pen')=>world.act(p,{type,target:(p===a?b:a).name,item});
  const wait=n=>{for(let i=0;i<n;i++)advance(1/60)};
  const held=p=>p.sensation.right.grip&&p.sensation.right.holding==='pen';
  const poses=()=>JSON.stringify(sims.map(p=>[p.pos.toArray(),p.angle]));
  for(const [i,p] of sims.entries())check(p.motor.load(skills[i]),'No grip');
  wait(90);
  check(!act(a,'offer')&&!a.study.active,'Empty hand offered or fetched');
  world.act(a,{type:'pickup',target:'pen'});
  for(let i=0;i<4300&&a.study.active;i++)wait(1);
  wait(25);
  check(!a.study.active&&held(a)&&!world.senses(b).sensedOffer,'Unexpected pickup outcome');
  const before=poses(), hearing=b.profile.hearingRange;
  b.profile.hearingRange=0;
  check(!act(a,'offer')&&status().code==='unheard','Hearing setting ignored');
  b.profile.hearingRange=hearing;
  check(!act(a,'offer','apple')&&act(a,'offer'),'Mismatched offer');
  check(!act(b,'accept','apple')&&!act(b,'decline','apple'),'Wrong object response');
  world.onAnswer(b,{type:'wait'});
  wait(90);
  check(!b.task&&a.task&&world.senses(b).sensedOffer?.item==='pen','No pending pen');
  check(act(b,'decline')&&status().code==='declined'&&!act(b,'accept'),'Decline invalid');
  wait(30);
  check(held(a)&&!held(b)&&before===poses()&&!world.senses(b).sensedOffer,'Refusal changed pose or grip');
  check(act(a,'offer')&&act(b,'accept'),'Interrupt setup');
  wait(24);
  world.act(b,{type:'stop'});
  wait(30);
  check(!status().active&&!status().ok&&!a.task&&!b.task&&held(a)&&!held(b),'Stop ignored');

  function pass(from,to,block=false){
    let both=0,solo=0,releases=0,seen=false,mutual=false;
    const control=physical.control;
    physical.control=(p,c,...rest)=>{
      if(p===from&&c.fingers?.every(f=>f===0)){
        check(both&&held(from)&&held(to),'Release without shared support');
        releases++;
      }
      // Simulate a hand that cannot flex. The donor must keep their grip.
      if(block&&p===to&&c.fingers?.some(f=>f>0))return;
      return control(p,c,...rest);
    };
    check(act(from,'offer')&&act(to,'accept'),'Offer or acceptance rejected');
    for(let i=0;i<4050;i++){
      wait(1);
      if(to.sight.pen?.depth)seen=true;
      if(to.sight[from.name]&&from.sight[to.name])mutual=true;
      if(held(from)&&held(to)&&from.sensation.right.shared===to.name&&to.sensation.right.shared===from.name)both++;
      solo=held(to)&&!held(from)?solo+1:0;
      if(i%10===0&&!status().active)break;
    }
    physical.control=control;
    const result=status();
    check(!result.active&&!world.senses(to).sensedOffer&&seen&&mutual,'Timeout or invisible');
    if(block){
      check(!releases&&!result.ok&&!both&&held(from)&&!held(to)&&result.status.includes('independent'),'Forced handoff');
      return 'held';
    }
    check(releases===1&&result.ok&&both>0&&result.shared===both&&solo>=60,'Unconfirmed handoff');
    const evidence=from.evolution.snapshot(true).episodes;
    check(evidence.some(e=>e.kind==='release'&&e.item==='pen'&&e.partner===to.name),'Missing deliberate release');
    check(!evidence.some(e=>e.kind==='contact lost'&&e.item==='pen'),'Release misclassified as contact loss');
    wait(180);
    check(held(to)&&!held(from)&&!a.task&&!b.task,'Unstable transfer');
    return {both,solo};
  }
  return {out:pass(a,b),back:pass(b,a),blocked:pass(a,b,true)};
}"""

if __name__ == '__main__':
    skills = json.loads((root / 'training/grips.json').read_text())
    for giver in ('Leo','Nia'):
        print(giver, run(EXERCISE, [skills, giver]), flush=True)

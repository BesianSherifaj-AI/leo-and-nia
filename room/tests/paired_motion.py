"""Second-hand pickup, small finger motion and concurrent movement with real contacts."""
from explore_awareness import run,root
import json

test="""(skills)=>{
  const {command,sims,advance,world,kit}=rig;
  const check=(ok,msg)=>{if(!ok)throw new Error(msg)};
  const tick=(n,monitor)=>{for(let i=0;i<n;i++){advance(1/60);monitor?.()}};
  const reset=()=>{
    command({type:'reset',scope:'all'});
    for(const p of sims)check(p.motor.load(skills.find(r=>r.owner===p.name)),'compatible grip');
    tick(30);
  };
  command({type:'restore'});
  const trials=[];
  for(const a of sims)for(const side of ['right','left']){
    reset();
    const r=side==='left'?1:-1,o=kit.pen;
    // Place the resident next to the tray. The object remains unaltered.
    a.angle=Math.PI/2;a.pos.set(5.74,.016,o.pos.z+.24*r);
    tick(50);
    const target=a.person.worldToLocal(o.pos.clone());
    const part=()=>a.sensation[side];
    const trace=[];
    function hand(pose,n){
      world.act(a,{type:'hand',side,...pose});
      tick(n);
      trace.push([part().holding||'-',+o.pos.y.toFixed(3),part().pads.map(x=>+x.toFixed(2))]);
    }
    hand({x:target.x,y:target.y,z:.21,pitch:0,yaw:0,roll:0,fingers:Array(5).fill(0)},45);
    hand({z:target.z},28);
    hand({fingers:Array(5).fill(1)},35);
    hand({y:target.y+.25},50);
    hand({fingers:[1,.96,1,1,1]},30);
    check(!a.hands[side].releasing&&a.hands[side].opening[1],'one finger adjustment');
    hand({z:target.z-.06},40);
    const support=()=>check(part().holding==='pen'&&part().grip,a.name+' '+side+' lost grip '+JSON.stringify(trace));
    support();
    const start=a.pos.clone(),angle=a.angle;
    world.act(a,{type:'walk',forward:-.65});tick(135,support);
    world.act(a,{type:'turn',yaw:40});tick(180,support);
    const turn=Math.abs(a.angle-angle),walk=a.pos.distanceTo(start);
    check(turn>.68&&walk>.63,'turn and step');
    const b=sims.find(p=>p!==a),free=side==='right'?'left':'right';
    const sleeve=a.arms[free].upper.getWorldPosition(a.pos.clone());
    const outward=a.person.localToWorld(a.pos.clone().set(-r,0,0)).sub(a.pos).normalize();
    b.pos.copy(sleeve).addScaledVector(outward,.50);b.pos.y=.016;
    b.angle=Math.atan2(-outward.x,-outward.z);
    tick(20,support);
    const dest=b.person.worldToLocal(sleeve.clone());
    world.act(b,{type:'hand',side:'right',x:dest.x+.04,y:dest.y-.03,z:dest.z-.15,pitch:0,yaw:0,roll:0,fingers:[0,0,0,0,0]});
    let touched=0;
    tick(40,()=>{
      support();
      const felt=a.sensation.contacts.some(c=>[free+' upper arm',free+' arm'].includes(c.part)&&c.material==='skin');
      const cloth=b.sensation.contacts.some(c=>c.part.startsWith('right ')&&c.material==='cloth');
      if(felt&&cloth&&part().pads.some(v=>v>0))touched++;
    });
    check(touched>=1,'sleeve and finger pressure must coexist '+touched);
    world.act(b,{type:'relax'});tick(40,support);
    const before=o.pos.y;
    hand({fingers:Array(5).fill(0)},30);
    check(!part().holding&&o.pos.y<before-.2,'deliberate release');
    tick(210);
    check(!part().holding&&Math.abs(o.pos.y-.041)<.005,'pen settled on floor');
    trials.push([a.name,side,+walk.toFixed(2),Math.round(turn*180/Math.PI),+o.pos.y.toFixed(3),touched]);
  }
  reset();
  const start=sims.map(a=>a.pos.clone());
  for(const a of sims)world.act(a,{type:'walk',forward:-.75});
  let parallel=0;
  tick(95,()=>{if(sims.every(a=>a.velocity>0))parallel++});
  check(parallel>15&&sims.every((p,i)=>p.pos.distanceTo(start[i])>.72),'parallel walking '+parallel);
  return {trials,parallel};
}"""
if __name__=='__main__':
    print(run(test,json.loads((root/'training/grips.json').read_text())))

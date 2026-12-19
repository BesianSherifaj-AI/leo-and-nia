"""Replay a long, loaded walk from a real tray pickup and inspect both hands."""
import json
from explore_awareness import run,root

route="""skills=>{
  const {sims,body,physical,world,advance,command}=rig, results=[];
  command({type:'restore'});
  for(const name of ['Leo','Nia']){
    command({type:'reset',scope:'all'});
    const a=sims.find(p=>p.name===name),peer=sims.find(p=>p!==a);
    for(const p of sims)if(!p.motor.load(skills.find(s=>s.owner===p.name)))throw Error('grip');
    a.pos.set(5.72,.016,-.95);
    a.angle=Math.PI/2;a.pitch=a.tilt=-.9;
    body.pose(a,0);rig.scene.updateMatrixWorld();
    const tick=()=>{advance(1/60);rig.scene.updateMatrixWorld()};
    const held=()=>a.sensation.right.holding==='pen'&&a.sensation.right.grip;
    const rows=[],out=[];
    a.brain.outcome=(...args)=>out.push(args);
    for(let i=0;i<90;i++)tick();
    world.act(a,{type:'pickup',target:'pen'});
    for(let i=0;i<3900&&a.study.active;i++)tick();
    if(!held())throw Error(name+' pickup '+JSON.stringify(out.slice(-3)));
    const start=a.distance;let frame=0;
    const sample=()=>{
      const h=a.sensation.right;
      return [frame,+(a.distance-start).toFixed(2),a.motion?.turn!==undefined?'turn':a.motion?'walk':'idle',
              h.holding||null,...[h.strain,h.slipSpeed,a.velocity,a.pos.x,a.pos.z].map(x=>+Number(x||0).toFixed(3))];
    };
    const follow=(limit,moving)=>{
      let history=[];
      for(let i=0;i<limit;i++){
        tick();frame++;
        history.push(sample());if(history.length>12)history.shift();
        if(!held())return history;
        if(!moving())break;
      }
      return null;
    };
    for(const target of [peer.name,'apple','You']){
      world.act(a,{type:'approach',target});
      const loss=follow(2600,()=>a.nav.active);
      rows.push({target,sample:sample(),outcome:out.at(-1),loss});
      if(loss)break;
    }
    if(held())rows.push({target:'rest',loss:follow(900,()=>true),sample:sample()});
    const point=['x','y','z'].map(k=>a.arms.right.state[k]);
    if(!a.motor.reach({hand:'right',point,kind:'board',grip:false}))throw Error('reach rejected');
    for(let i=0;i<110;i++)tick();
    const reach=out.at(-1);
    if(!held()||reach?.[1]!==false||reach?.[2]!=='reach')throw Error(name+' false touch '+JSON.stringify(reach));
    const watch={};
    for(const angle of [0,.85,1.57,2.45,3.14,4,4.7,5.5]){
      peer.pos.set(a.pos.x+Math.sin(angle)*1.65,.016,a.pos.z+Math.cos(angle)*1.65);
      peer.angle=angle+Math.PI;peer.aim=peer.neck=0;peer.pitch=peer.tilt=-.38;
      body.pose(peer,0);rig.scene.updateMatrixWorld();body.sense(peer);
      if(peer.sight.pen?.nearHand===name){watch.angle=angle;break;}
    }
    if(watch.angle===undefined)throw Error('No sight of pen beside '+name+' hand');
    peer.angle+=Math.PI;body.pose(peer,0);rig.scene.updateMatrixWorld();body.sense(peer);
    if(peer.sight.pen?.nearHand)throw Error('Recognized invisible hand');
    results.push({name,rows,held:!!held(),distance:a.distance-start,seconds:frame/60,reach,watch});
    a.nav.end('End test navigation');
  }
  return results;
}"""

if __name__=='__main__':
    rows=run(route,json.loads((root/'training/grips.json').read_text()))
    print(json.dumps(rows),flush=True)
    assert len(rows)==2 and all(r['held'] and r['distance']>7 and len(r['rows'])==4 and
        all(step['outcome'][1] for step in r['rows'][:3]) for r in rows)

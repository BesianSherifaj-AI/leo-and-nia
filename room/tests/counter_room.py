"""Interactive counter, sensors, profile transactions and reload in isolated WebGL."""
from explore_awareness import run

test="""async () => {
  const {sims,station,world,command,body,advance,scene,snapshot,objects}=rig;
  const tick=n=>{for(let i=0;i<n;i++)advance(1/60)};
  const check=(flag,msg)=>{if(!flag)throw Error(msg)};
  command({type:'restore'});scene.updateMatrixWorld(true);tick(20);
  const [leo,nia]=sims;
  const saved=JSON.parse(JSON.stringify(snapshot(true)));
  function apply(a,values,rev=a.revision){
    command({type:'profile',name:a.name,revision:rev,request:'test',
      settings:{...a.profile,...values},catalog:{'egg-awareness':true,'text-only':false}});
    return a.profileResult.ok;
  }
  check(apply(leo,{guidance:'You can ignore this suggestion.',visionRange:1,hearingRange:0}),'edit');
  check(!apply(leo,{thinking:'missing'})&&!apply(leo,{vision:'text-only'}),'bad aliases');
  check(!apply(leo,{touchThreshold:-1})&&!apply(leo,{hearingRange:4},0),'range and stale revision');
  check(leo.profile.thinking==='egg-awareness'&&leo.profile.vision==='egg-awareness','working aliases retained');
  const reload=JSON.parse(JSON.stringify(snapshot(true)));
  command({type:'restore',state:reload});tick(25);
  check(leo.profile.guidance.includes('ignore')&&nia.profile.guidance===''&&nia.profile.hearingRange===8,'ownership');
  leo.brain.sound(nia,'Muted test',12);
  check(!leo.brain.snapshot().history.some(e=>e.text.includes('Muted test')),'hearing');
  const face=(a,x=-2.98,angle=-Math.PI/2)=>{
    a.pos.set(x,.016,-1.6);a.angle=angle;a.aim=0;a.tilt=-.33;
    tick(40);scene.updateMatrixWorld(true);return world.senses(a).console;
  };
  check(!face(leo,-1.8),'vision limit');
  const results=[];
  for(const [i,a] of sims.entries()){
    command({type:'restore',state:structuredClone(saved)});tick(10);
    const side=i?'left':'right';
    check(!face(a,-4.6,Math.PI/2),'behind display');
    check(!world.act(a,{type:'press_button',side}),'cannot press from behind');
    check(face(a,-1.8)?.display==='Press count 0','readable from front');
    const blocker=objects.find(o=>o.key==='yellow'),start=blocker.pos.clone();
    blocker.pos.set(-2.75,.94,-1.6);scene.updateMatrixWorld(true);
    check(!world.senses(a).console,'opaque obstacle hides screen');
    blocker.pos.copy(start);scene.updateMatrixWorld(true);
    check(face(a)?.reachable,'near button');
    world.act(a,{type:'hand',side,x:0,y:1.34,z:.39,pitch:0,yaw:0,roll:0,fingers:[0,0,0,0,0]});tick(55);
    check(station.state().count===0,'miss has no effect');
    check(world.act(a,{type:'press_button',side}),'issue reach');tick(90);
    check(station.state().count===1&&station.state().down,'single physical press');
    check(a.sensation.contacts.some(c=>c.material==='button'&&c.location.length===3)&&a.sensation[side].pressure>0,'felt switch');
    check(!a.sensation.contacts.some(c=>c.part===side+' palm'&&c.material==='painted surface'),'palm cannot feel a distant casing');
    check(world.senses(a).console.display==='Press count 1','visible change');
    const persisted=JSON.parse(JSON.stringify(snapshot(true)));
    command({type:'restore',state:persisted});tick(20);
    check(station.state().count===1,'reload held button');
    world.act(a,{type:'relax'});tick(55);
    check(!station.state().down,'release');
    world.act(a,{type:'press_button',side});tick(60);
    check(station.state().count===2,'press after withdrawal');
    results.push(a.name+' '+side+' presses '+station.state().count);
  }
  return results;
}"""
if __name__=='__main__':
    print('PASS settings, model availability, hearing, sight, obstruction, missed and held button, save and reload',run(test))

"""Two real eye views of a relocated apple, plus a fixed-response pickup."""
import json
from explore_awareness import run
from isolated import root

views = run("""()=>{
 const {body,sims,objects,advance,scene,command,world,snapshot}=rig,[a,b]=sims;
 command({type:'restore'});
 const fruit=objects.find(o=>o.key==='apple');
 const look=(p,dir)=>{p.angle=dir;p.aim=p.neck=0;p.tilt=p.pitch=-.55;body.pose(p,0)};
 const sense=()=>{scene.updateMatrixWorld();for(const p of sims)body.sense(p)};
 const places=()=>sims.map(p=>{const b=p.brain.snapshot();return {seen:!!p.sight.apple,place:b.places.find(e=>e.id==='apple'),xyz:b.spatial.lanes[0].find(e=>e.id==='apple')?.pos}});
 a.pos.set(1,.016,-1);b.pos.set(3,.016,-1);look(a,0);look(b,0);
 fruit.pos.set(1,.092,1.3);
 for(let i=0;i<80;i++)advance(1/60);
 for(const p of sims)p.brain.reset();
 sense();const first=places();
 look(a,Math.PI);fruit.pos.set(3,.092,1.3);
 for(let i=0;i<120;i++)advance(1/60);
 sense();const changed=places();
 command({type:'pause',value:true});const frame=JSON.parse(JSON.stringify(snapshot(true)));
 [frame.people[1],frame.people[2]]=[frame.people[2],frame.people[1]];command({type:'restore',state:frame});
 const saved=places();
 command({type:'pause',value:false});look(a,-.45);sense();const empty=places();
 look(a,Math.atan2(2,2.3));sense();const found=places();
 return {first,changed,saved,empty,found};
}""")
assert all(e['seen'] for e in views['first'])
a,b=views['changed']
assert a['xyz']==views['first'][0]['xyz'] and not a['seen']
assert b['seen'] and b['xyz']!=a['xyz'] and b['place']['confidence']>a['place']['confidence']
assert views['saved']==views['changed']
empty=views['empty'][0]
assert not empty['seen'] and empty['place']['clue']=='checked empty'
assert empty['place']['confidence']<a['place']['confidence']
assert views['found'][0]['place']['confidence']==100 and views['found'][0]['xyz']==b['xyz']
pickup=run("""async skills=>{const {sims,body,world,advance,scene}=rig,a=sims[0];
a.motor.load(skills[0]);
for(let i=0;
i<90;
i++)advance(1/60);
a.brain.reset();
let wake=[],start=world.clock();
world.request=async (_,s)=>{wake.push([+(world.clock()-start).toFixed(2),s.senses.activity,s.attention?.changes]);
return {action:{type:'wait'},goal:'keep'}};
 world.capture=()=>'';
world.act(a,{type:'pickup',target:'pen'});
for(let i=0;
i<4300&&a.study.active;
i++){advance(1/60);
if(i%9===0){scene.updateMatrixWorld();
body.sense(a)}if(a.task)a.brain.tick();
await Promise.resolve()}return {wake,held:a.sensation.right.holding}}""", json.loads((root/'training/grips.json').read_text()))
assert pickup['held']=='pen' and not pickup['wake'],pickup
print(json.dumps(dict(views=views,pickup=pickup),indent=2))

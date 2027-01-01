import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade,tick,enqueue,halt,housing,move} from '../web/engine.js'
import {addResident,removeResident} from '../web/cast.js'
import {place,cell,B} from '../web/grid.js'
import {pond,pitch,land,trees,lots,landmarks} from '../web/places.js'
import {zone} from '../web/nav.js'
import {removeThing} from '../web/open.js'
import {spawnThing} from '../web/kits.js'
const world=()=>{const s=createWorld();s.people.You.away=true;return s}
const go=(s,t)=>{let n=Math.round(t*30);while(n--)tick(s,1/30)}
const until=(s,n,limit=60)=>{const from=s.minds[n].results||0,t0=s.time;while(s.time-t0<limit&&((s.minds[n].results||0)===from||s.people[n].action||s.people[n].queue.length))tick(s,1/30);return s.minds[n].result}
const does=(s,n,steps,limit)=>{enqueue(s,n,steps);return until(s,n,limit)}
const near=(p,x,z)=>Math.hypot(p.x-x,p.z-z)
const cart={name:'Red Car',size:'ride',does:['drive','light'],parts:[{name:'body',shape:'box',at:[5,3,5],size:[5,2,9]},{name:'seat',shape:'box',at:[5,4,6],size:[3,1,3]},...[[2,2],[8,2],[2,8],[8,8]].map(([x,z])=>({name:'wheel',shape:'wheel',at:[x,1.5,z],size:[1,3,3],moves:'roll'}))]}
const step=(...list)=>list,pondR=pond.r

test('A resident walks out of the door, across the land and back in',()=>{
  const s=world()
  for(const place of ['pond','field','quarry','pitch','campfire','hilltop','blue goal']){
    const r=does(s,'Leo',step({op:'go',to:place,run:true}),90);assert.ok(r.ok,place+': '+r.result);assert.equal(zone(s.people.Leo),'out')
  }
  const r=does(s,'Leo',step({op:'station',target:'piano'}),90);assert.ok(r.ok,r.result);assert.equal(zone(s.people.Leo),'in')
})
test('Follow keeps up with a person who walks away, and stops when told',()=>{
  const s=world();enqueue(s,'Nia',[{op:'follow',to:'Leo'}]);const r=does(s,'Leo',step({op:'go',to:'pitch'}),60);assert.ok(r.ok);go(s,4)
  assert.ok(near(s.people.Nia,s.people.Leo.x,s.people.Leo.z)<2.2);assert.equal(s.people.Nia.action.op,'follow');halt(s,'Nia');assert.equal(s.people.Nia.action,null)
})
test('Circling counts whole rounds around furniture, people and trees',()=>{
  const s=world();let r=does(s,'Leo',step({op:'circle',to:'Nia',times:3}),60);assert.ok(r.ok,r.result);assert.match(r.result,/3/)
  r=does(s,'Leo',step({op:'circle',to:'table',times:2}),90);assert.ok(r.ok,r.result)
  r=does(s,'Leo',step({op:'circle',to:'pond',times:1,run:true}),90);assert.ok(r.ok,r.result)
})
test('Pointing stretches the arm exactly towards the target',()=>{
  const s=world();enqueue(s,'Leo',[{op:'point',to:'Nia',seconds:3}]);go(s,2)
  const p=s.people.Leo,q=s.people.Nia,hand=p.pointing&&(p.action.side==='left'?p.left:p.hand),ax=hand.x-p.x,az=hand.z-p.z,bx=q.x-p.x,bz=q.z-p.z
  const cos=(ax*bx+az*bz)/Math.hypot(ax,az)/Math.hypot(bx,bz);assert.ok(cos>.9,'cos '+cos);assert.ok(until(s,'Leo',10).ok)
})
test('A handshake needs two people who both want it',()=>{
  const s=world();let r=does(s,'Leo',step({op:'greet',to:'Nia',kind:'handshake',seconds:3}),30);assert.equal(r.ok,false);assert.match(r.result,/did not return/);assert.equal(s.minds.Nia.asks[0].kind,'handshake')
  for(const kind of ['handshake','high five','fist bump','hug']){
    enqueue(s,'Leo',[{op:'greet',to:'Nia',kind}]);enqueue(s,'Nia',[{op:'greet',to:'Leo',kind}]);let touch=9
    for(let i=0;i<360;i++){tick(s,1/30);const a=s.people.Leo,b=s.people.Nia;if(a.action?.joined!==undefined&&b.action?.joined!==undefined)touch=Math.min(touch,Math.hypot(a.hand.x-b.hand.x,a.hand.y-b.hand.y,a.hand.z-b.hand.z))}
    assert.ok(s.minds.Leo.result.ok&&s.minds.Nia.result.ok,kind+' '+s.minds.Leo.result.result);if(kind!=='hug')assert.ok(touch<(kind==='handshake'?.08:.06),kind+' '+touch) // the palms of a clasp lie side by side along the reach; tests/contact-handshake.test.mjs measures the skin
  }
})
test('Free body poses follow the joint limits and end neutral',()=>{
  const s=world(),r=does(s,'Nia',step({op:'body',frames:[{time:.4,joints:{leftShoulder:400,rightElbow:90},crouch:.3},{time:.4,joints:{leftShoulder:0},turn:90},{time:.3,joints:{},jump:true}]}),20)
  assert.ok(r.ok);assert.deepEqual(s.people.Nia.joints,{});assert.equal(s.people.Nia.y,0)
})
test('A real ball is kicked, scores and returns to the middle',()=>{
  const s=world();let goals=0
  for(let i=0;i<12&&!goals;i++){const r=does(s,'Leo',step({op:'dribble',to:'blue goal',near:3.4},{op:'kick',to:'blue goal',power:60}),80);go(s,3);goals=s.soccer.red}
  assert.ok(goals>0,'no goal after twelve tries');assert.equal(s.soccer.goal?.by??'Leo','Leo');go(s,5);assert.ok(Math.abs(s.items.football.x)<1)
})
test('A ball can be picked up, thrown to a person and stays on the land',()=>{
  const s=world();let r=does(s,'Leo',step({op:'go',to:'football'},{op:'take',target:'football',hand:'right'}),60);assert.equal(s.people.Leo.held,'football',r.result)
  r=does(s,'Leo',step({op:'toss',to:'pond'}),30);assert.ok(r.ok);go(s,6);const b=s.items.football;assert.ok(Math.hypot(b.x,b.z)<land.edge)
})
test('Blocks are placed by hand within reach, and stairs can be climbed',()=>{
  const s=world(),x=-38,z=4;const list=[];for(let i=0;i<4;i++)for(let y=0;y<=i;y++)list.push([x+i,y,z,'stone'],[x+i,y,z+1,'stone'])
  let r=does(s,'Nia',step({op:'blocks',list}),200);assert.ok(r.ok,r.result);assert.equal(cell(s,x+3,3,z)[0],'stone')
  r=does(s,'Nia',step({op:'go',to:{x:(x+3.5)*B,z:(z+1)*B},near:.3}),60);assert.ok(r.ok,r.result);assert.ok(s.people.Nia.y>1.9,'height '+s.people.Nia.y)
  r=does(s,'Nia',step({op:'go',to:'pitch'}),60);assert.ok(r.ok,r.result);go(s,1);assert.equal(s.people.Nia.y,0)
  r=does(s,'Nia',step({op:'blocks',list:[[x,0,z,'']]}),60);assert.ok(r.ok);assert.equal(cell(s,x,0,z),undefined)
})
test('Nobody gets stuck at an edge: from 60 tight places around the garden board, the pond and the fire',()=>{
  const s=world(),p=s.people.Leo;let tight=0
  for(const [cx,cz,r] of [[-6.2,11.4,3],[landmarks.pond.x,landmarks.pond.z,pondR+.3],[landmarks.campfire.x,landmarks.campfire.z,1.1]])for(let i=0;i<20;i++){
    const a=i*Math.PI/10,goal={x:cx-Math.sin(a)*(r+2.5),z:cz-Math.cos(a)*(r+2.5)};if(Math.hypot(goal.x,goal.z)<9.6||Math.hypot(cx+Math.sin(a)*r,cz+Math.cos(a)*r)<9.6)continue
    Object.assign(p,{x:cx+Math.sin(a)*r,z:cz+Math.cos(a)*r,y:0,action:null,queue:[]})
    // First pressed against the thing itself, then across to the other side.
    for(let k=0;k<200;k++)if(!move(s,'Leo',(cx-p.x)*.01,(cz-p.z)*.01))break
    const t=s.time,q=does(s,'Leo',step({op:'go',to:goal,near:.4,run:true}),40);tight++
    assert.ok(q.ok,[cx,cz,i,q.result,p.touch].join(' '));assert.ok(s.time-t<14,'slow '+(s.time-t))
  }
  assert.ok(tight>=36,String(tight))
})
test('Every parked car gets away: 24 tight places, pointing anywhere',()=>{
  const slow=[],lost=[];let n=0
  for(const [x,z] of [[-.64,11.96],[1.2,12.2],[-4.4,13.4],[pond.x+pondR+1.3,pond.z],[landmarks.campfire.x+1.9,landmarks.campfire.z],[-9.9,3]])for(let i=0;i<4;i++){
    const s=world(),t=spawnThing(s,cart,{x,z,y:0},i*Math.PI/2);s.flag={x:-14,z:4};n++
    Object.assign(s.people.Nia,{x:3.6,z:13.8,y:0});const t0=s.time
    does(s,'Nia',step({op:'ride',id:t.id}),40);const r=does(s,'Nia',step({op:'drive',to:'flag'}),90)
    if(!r.ok||near(t,-14,4)>4)lost.push([x,z,i,r.result,t.x.toFixed(1),t.z.toFixed(1)].join(' '));else if(s.time-t0>45)slow.push([x,z,i,(s.time-t0).toFixed(0)].join(' '))
  }
  assert.equal(lost.length,0,lost.join('; '));assert.ok(slow.length<3,slow.join('; '))
})
test('A car is built where it can drive away, also next to the terrace',()=>{
  for(const [x,z] of [[.47,10.54],[0,0],[-8,12.6]]){
    const s=world(),p=s.people.Nia;Object.assign(p,{x,z,y:0});let r=does(s,'Nia',step({op:'make',thing:cart}),120);assert.ok(r.ok,r.result)
    r=does(s,'Nia',step({op:'ride',id:s.things[0].id},{op:'drive',to:'pitch'}),120);assert.ok(r.ok,[x,z,r.result,s.things[0].x,s.things[0].z].join(' '))
  }
})
test('A block that cannot be replaced stays where it was',()=>{
  const s=world(),x=-38,z=4;for(const [a,y] of [[0,0],[0,1],[1,1]])assert.equal(place(s,x+a,y,z,'stone'),'')
  const r=does(s,'Nia',step({op:'blocks',list:[[x+1,1,z,'plate',0,0]],force:true}),60);assert.equal(r.ok,false);assert.match(r.result,/needs a block under it/);assert.equal(cell(s,x+1,1,z)?.[0],'stone')
})
test('Somebody on top of a wall can still do everything',()=>{
  for(const [name,ops] of [['sit',[{op:'sit',target:'sofa'}]],['table',[{op:'station',target:'piano'}]],['take',[{op:'approach',target:'apple'},{op:'take',target:'apple',hand:'right'}]],['jump',[{op:'jump'}]],['wave',[{op:'emote',target:'wave'}]],['rest',[{op:'sitdown'}]]]){
    const s=world(),p=s.people.Leo,x=-38,z=4;for(let i=0;i<4;i++)for(let y=0;y<=i;y++)for(const d of [0,1])assert.equal(place(s,x+i,y,z+d,'stone'),'')
    let r=does(s,'Leo',step({op:'go',to:{x:(x+3.5)*B,z:(z+1)*B},near:.3}),60);assert.ok(r.ok&&p.y>1.9,r.result);go(s,.5);assert.ok(!p.air)
    r=does(s,'Leo',ops,90);assert.ok(r.ok,name+': '+r.result)
  }
})
test('Someone presses a lever and the lamp comes on',()=>{
  const s=world(),x=-36,z=10;for(const [i,k] of ['lever','wire','wire','lamp'].entries())assert.equal(place(s,x+i,0,z,k),'')
  const r=does(s,'Leo',step({op:'go',to:'field'},{op:'press',at:[x,0,z]}),60);assert.ok(r.ok,r.result);go(s,1);assert.equal(cell(s,x+3,0,z)[2],1)
})
const blaster={name:'Foamy',size:'hand',does:['foam'],parts:[{name:'body',shape:'box',at:[5,5,5],size:[2,3,8],color:'#ff8a3c'}]}
test('A gadget is made, held and used on a target',()=>{
  const s=world();let r=does(s,'Leo',step({op:'make',thing:blaster}),60);assert.ok(r.ok,r.result);const t=s.things[0];assert.ok(s.items[t.id])
  r=does(s,'Leo',step({op:'go',to:t.id},{op:'take',target:t.id,hand:'right'}),30);assert.equal(s.people.Leo.held,t.id,r.result)
  r=does(s,'Leo',step({op:'fire',to:'Nia'}),30);assert.ok(r.ok,r.result);assert.match(r.result,/foam/);go(s,2);assert.match(s.people.Nia.touch,/foam/)
  removeThing(s,t.id);assert.equal(s.people.Leo.held,null)
})
test('A car is built, ridden and driven to a place, and stops for people',()=>{
  const s=world();let r=does(s,'Nia',step({op:'go',to:'pitch'},{op:'make',thing:cart}),90);assert.ok(r.ok,r.result);const t=s.things[0];assert.equal(t.big>2,true)
  r=does(s,'Nia',step({op:'ride',id:t.id},{op:'drive',to:'field'},{op:'off'}),150);assert.ok(r.ok,r.result);assert.ok(near(t,landmarks.field.x,landmarks.field.z)<5,'car at '+t.x+','+t.z);assert.equal(s.people.Nia.ride,null)
})
test('Twenty residents live together, one can leave, and the world keeps running fast',()=>{
  const s=world();for(let i=0;i<20;i++)addResident(s,'Bot '+String.fromCharCode(65+i),{at:{x:-6+(i%7)*2,z:14+Math.floor(i/7)*2}},housing(s))
  assert.equal(Object.keys(s.minds).length,22);assert.throws(()=>addResident(s,'leo',{},housing(s)),/already/);assert.throws(()=>addResident(s,'<b>',{},housing(s)),/letter/)
  const places=['pond','field','quarry','campfire','hilltop','piano'];Object.keys(s.minds).forEach((n,i)=>enqueue(s,n,[{op:i%6===5?'station':'go',...(i%6===5?{target:'stage'}:{to:places[i%5]})}]))
  const t=performance.now();go(s,40);const ms=performance.now()-t;console.log('22 residents, 40 s of life in',Math.round(ms),'ms');assert.ok(ms<16000)
  const ok=Object.values(s.minds).filter(m=>m.result?.ok).length;assert.ok(ok>=18,'arrived '+ok)
  removeResident(s,'Bot A',housing(s));assert.equal(s.people['Bot A'],undefined);go(s,1);JSON.stringify(s)
})
test('An older save opens with everything that was in it',()=>{
  const s=createWorld();for(const k of ['cast','grid','things','soccer','album','boards','open'])delete s[k];delete s.items.pen2;s.minds.Leo.persona='You love trains.'
  upgrade(s);assert.equal(s.cast.Leo.persona,'You love trains.');assert.ok(s.items.pen2&&s.items.football);go(s,1)
  assert.ok(trees.length>100);for(const l of lots)for(const t of trees)assert.ok(near(t,l.x,l.z)>5)
})
test('Whoever sits on the ground stays down, and hands come along when a resident is moved',()=>{
  const s=world(),{Leo}=s.people;assert.ok(does(s,'Leo',step({op:'go',to:'campfire'},{op:'sitdown'}),60).ok);go(s,3);assert.ok(Leo.ground&&Leo.crouch>.6)
  assert.ok(does(s,'Leo',step({op:'getup'}),9).ok);go(s,1);assert.ok(!Leo.ground&&Leo.crouch<.01)
  const name=addResident(s,'Mira',{at:{x:20,z:0}},housing(s)),p=s.people[name];assert.ok(near(p.hand,p.x,p.z)<.6&&near(p.left,p.x,p.z)<.6)
})

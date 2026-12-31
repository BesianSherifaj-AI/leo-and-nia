// Free time, creations and audience input. No model, browser or server.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade,tick,enqueue,halt} from '../web/engine.js'
import {activityRequest,goalFor} from '../web/life.js'
import {drawings,builds} from '../web/library.js'
import {strokes} from '../web/drawing.js'
import {expand,settle} from '../web/build.js'
import {compose,styleNames} from '../web/music.js'
import {pianoReady} from '../web/fingering.js'
import {lots,stations,solids} from '../web/places.js'
import {between} from '../web/remote.js'
import {createDirector,hidden} from '../web/director.js'
import {goalOf} from '../web/goals.js'
import {reflex} from '../web/reflex.js'
import {rig} from './life-rig.js'

test('a wish for a building waits while the other one is still planning theirs',async()=>{
  const {s,life,run}=rig();s.settings.auto=false
  life.direct('Leo',goalFor('build','a mushroom house',{host:true}));await run(.5);assert.equal(s.plot,null)
  life.direct('Nia',goalFor('build','a lighthouse',{host:true}));await run(700)
  assert.deepEqual(s.world.map(w=>w.name),['Mushroom Inn','Harbour Light'])
})
test('a late model answer cannot override a newer host command',async()=>{
  let release;const wait=new Promise(r=>release=r)
  const {s,life,run}=rig({brain:async kind=>{await wait;return kind==='choose'?{do:'nap',idea:'',say:'late'}:{say:'',gesture:'none',moves:[{move:'spin',tenths:9}],then:'keep going'}}})
  await run(1);life.direct('Leo',goalFor('dance','robot'))
  release();await run(3)
  assert.equal(s.minds.Leo.doing.kind,'dance')
  assert.ok(!s.chat.some(c=>c.from==='Leo'&&c.text==='late'))
})
test('private conversation never becomes a caption',async()=>{
  const {s,life,run,spoken}=rig({brain:async(kind,c)=>kind==='reply'?{say:c.private?'private words':'public words'}:{do:'nothing',minutes:9,idea:'',say:''}})
  s.chat.push({id:'1',channel:'Leo',from:'You',text:'hi',at:0})
  life.converse('Leo','Leo','hi');life.converse('Nia','Room','hi');await run(20)
  assert.ok(s.chat.some(c=>c.channel==='Leo'&&c.text==='private words'))
  assert.ok(spoken.some(c=>c.text==='public words')&&!spoken.some(c=>c.text==='private words'))
  assert.ok(!JSON.stringify(life.facts('Nia')).includes('private words'))
})
test('an interrupted recital goes silent',()=>{
  const {s}=rig();Object.assign(s.people.Leo,pianoReady(s))
  enqueue(s,'Leo',[{op:'perform',text:'x',notes:compose('calm').notes}]);tick(s,.9);tick(s,.9)
  assert.ok(s.tune&&!s.tune.over);halt(s,'Leo');assert.ok(s.tune.over)
})
test('host sentences reach the right path',()=>{
  assert.deepEqual(activityRequest('Nia, draw a purple dragon!'),{kind:'draw',idea:'a purple dragon'})
  assert.equal(activityRequest('can you build a castle')?.kind,'build')
  assert.equal(activityRequest('did you draw that?'),null)
  assert.equal(activityRequest('do not build anything'),null)
  assert.equal(activityRequest('I love you two'),null)
  assert.deepEqual(reflex(goalOf('Leo, sit down','Leo','Room',{}),'Leo, sit down',{}),[{op:'sit',target:'bench'}])
  assert.equal(reflex(null,'tell me a joke',{}),null)
})
test('every built-in design is valid and every lot is free of its neighbours',()=>{
  for(const d of drawings){const k=strokes(d.parts);assert.ok(k.length>2,d.title);for(const t of k)for(const [x,y] of t.points)assert.ok(x>=0&&x<=1&&y>=0&&y<=1,d.title)}
  for(const b of builds){const c=expand(b);assert.ok(c.length>=60&&c.length<=430,b.name);assert.ok(c.some(v=>v[1]===0),b.name+' floats')}
  for(const a of lots)for(const b of lots)if(a!==b)assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>7.4)
  for(const [name,list] of Object.entries(stations))for(const t of list)for(const o of Object.values(solids))assert.ok(Math.abs(t.x-o.x)>o.rx+.1||Math.abs(t.z-o.z)>o.rz+.1,name)
})
test('designs with hostile numbers are bounded',()=>{
  const c=expand({parts:[{shape:'box',x:-9,y:0,z:0,w:99,h:99,d:99,color:'nope'}]})
  assert.throws(()=>expand({parts:[{shape:'box',x:NaN,y:1,z:1,w:2,h:2,d:2,color:'red'}]}),/number/)
  assert.ok(c.length<=430&&c.every(v=>v.slice(0,3).every(n=>n>=0&&n<10)))
  for(const k of styleNames){const t=compose(k);assert.ok(t.notes.length>20&&t.notes.every(n=>n.every(Number.isFinite)))}
})
test('400 finished pieces survive a full valley',()=>{
  const s=createWorld()
  for(let i=0;i<400;i++)settle(s,{id:i,name:'b'+i,by:'Leo',cells:[[0,0,0,'#ffffff']],at:i})
  assert.equal(s.world.length,lots.length);assert.equal(new Set(s.world.map(w=>w.lot)).size,lots.length)
  assert.equal(s.history.length,0)
  assert.equal(s.modelLibrary.length,400-lots.length)
  const all=[...s.world,...s.modelLibrary]
  for(let i=0;i<400;i++){
    assert.equal(all[i].id,i)
    assert.deepEqual(all[i].cells,[[0,0,0,'#ffffff']])
  }
})
test('an older save opens without losing anything',()=>{
  const s=createWorld()
  for(const k of ['plot','world','history','gallery','garden','basket','game','hoops','tune','notes2','events','heavy','sky'])delete s[k]
  for(const m of Object.values(s.minds)){delete m.mood;delete m.recent}
  s.chat.push({id:'x',channel:'Room',from:'You',text:'remember me',at:1})
  upgrade(s);tick(s,.5)
  assert.equal(s.chat[0].text,'remember me');assert.ok(s.sky&&s.minds.Leo.mood)
})
test('nobody sees or serves a host who has left',()=>{
  const s=createWorld();s.people.You.away=true;s.people.Leo.held='apple'
  tick(s,.3);assert.equal(s.minds.Nia.seen.You,undefined);assert.equal(s.minds.Leo.seen.You,undefined)
  enqueue(s,'Leo',[{op:'give',target:'You'}]);tick(s,.2)
  assert.equal(s.people.Leo.offer,null);assert.equal(s.people.Leo.held,'apple')
})
test('windows draw smoothly between two snapshots and never slide a teleport',()=>{
  const a={time:1,people:{Leo:{x:0,y:0,z:0,yaw:3.1,hand:{x:0,y:1,z:0},action:{op:'walk'}}},items:{ball:{x:0,y:0,z:0}}}
  const b={time:2,people:{Leo:{x:.4,y:0,z:0,yaw:-3.1,hand:{x:.4,y:1,z:0},action:{op:'look'}}},items:{ball:{x:5,y:0,z:0}}}
  const m=between(a,b,.5)
  assert.ok(Math.abs(m.people.Leo.x-.2)<1e-9&&Math.abs(Math.abs(m.people.Leo.yaw)-Math.PI)<.01)
  assert.equal(m.people.Leo.action.op,'look');assert.equal(m.items.ball.x,5);assert.equal(m.time,1.5)
})
test('the automatic camera never films the back of the whiteboard',()=>{
  const {s}=rig(),d=createDirector();class V{constructor(x,y,z){Object.assign(this,{x,y,z})}}
  assert.ok(hidden(s,[-.1,1.5,-4.85],[-.2,1.2,-3.4]));assert.ok(!hidden(s,[1,1.6,-1],[-.2,1.2,-3.4]))
  s.plot={at:1,done:10,cells:Array.from({length:10},(_,y)=>[5,y,5])};const post=[-3,1.4,3.2]
  assert.ok(hidden(s,[post[0],1.4,post[2]+2],[post[0],1.2,post[2]-2]));s.plot=null
  let shots=0
  for(let i=0;i<900;i++){
    // Everything people do close to the board, besides drawing itself.
    for(const [n,x] of [['Leo',-1.6+i%33/10],['Nia',1.7-i%29/10]]){Object.assign(s.people[n],{x,z:-3.44+i%5*.15,yaw:i%7-3});s.minds[n].doing={kind:['draw','rest','talk','gallery','watch'][(i+(n==='Leo'))%5]}}
    d.next();const view=d.update(s,.05,({pos,target,kind})=>{shots++;if(kind==='Live')assert.ok(!hidden(s,[pos.x,pos.y,pos.z],[target.x,target.y,Math.max(-3.7,target.z)]),JSON.stringify([pos,target]))},V)
    // Without a clear place for a camera the free view is shown, never what a resident sees.
    assert.ok(['Live','Orbit'].includes(view),view)
  }
  assert.ok(shots>800)
})
test('the automatic camera never stands in the wall and always has a picture',async()=>{
  const {s,run}=rig({seed:4}),d=createDirector();class V{constructor(x,y,z){Object.assign(this,{x,y,z})}}
  let shots=0
  await run(900,()=>{
    const view=d.update({...s,minds:s.minds},.05,shot=>{
      shots++;const {pos,target,kind}=shot
      assert.ok([pos.x,pos.y,pos.z,target.x,target.y,target.z,shot.fov].every(Number.isFinite))
      const r=Math.hypot(pos.x,pos.z);if(kind==='Live')assert.ok(r<6.3&&pos.y<4||r>7.8,'the camera stands in the wall at '+r)
    },V)
    assert.ok(['Live','Orbit'].includes(view),view)
  })
  assert.ok(shots>10000)
})
test('two builders on the rug make room, so the plan can be laid down',async()=>{
  const {s,run}=rig({seed:3}),at=s.time
  Object.assign(s.people.Leo,{x:-1.89,z:1.91});Object.assign(s.people.Nia,{x:-2.37,z:1.59})
  s.minds.Leo.doing={kind:'build',at:at-1,fails:0,step:0,by:'demo'}
  s.minds.Nia.doing={kind:'build',at:at-2,fails:0,step:0,by:'demo',title:'Low wall',cells:[[2,0,4,'#a3a8a6'],[3,0,4,'#a3a8a6']]}
  let began=0
  await run(40,()=>{if(s.plot)began||=s.time})
  assert.ok(began,'the plan never reached the rug')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {createEvents} from '../web/thoughtEvents.js'
import {put} from '../web/grid.js'
import {h} from '../web/item-spec.js'
import {feelIt,freshBody} from '../web/senses.js'

function room(){
  const s=createWorld(),p=s.people.Leo,q=s.people.Nia,m=s.minds.Leo
  Object.assign(p,{x:0,z:1.5,yaw:0,pitch:-.32})
  Object.assign(q,{x:0,z:-1,yaw:Math.PI,pitch:0})
  p.sense=freshBody();q.sense=freshBody()
  p.sense.body={contacts:[]};q.sense.body={contacts:[]}
  s.sky.hour=12;s.people.You.away=true;s.time=2
  const apple=s.items.apple,ball=s.items.ball
  Object.assign(apple,{x:.4,z:-.5,y:.8});Object.assign(ball,{x:-.5,z:-.7,y:.16})
  const e=createEvents(s),n='Leo'
  return {s,p,q,m,n,apple,ball,e,mark:()=>e.mark(n),after:t=>e.since(n,t),sample:(dt=.25)=>{s.time+=dt;return e.sample(n)}}
}
const step=(do_,args={})=>({steps:[{do:do_,...args}]})
const lines=r=>r.lines.join('\n')

test('overlapping captions record the resident’s own speech onset once',()=>{
  const {s,mark,after,sample}=room(),at=mark()
  s.caption={who:'Nia',at:s.time,text:'First',other:{who:'Leo',at:s.time+.1,text:'Second'}}
  sample(.1);sample(.1);s.caption=s.caption.other;sample(.1)
  assert.equal(after(at).lines.filter(line=>line.endsWith('You started speaking.')).length,1)
})
test('a visible pickup, release and fall use observed hand, time and distance',()=>{
  const {s,q,apple,mark,sample,after}=room(),at=mark()
  q.heldLeft='apple';apple.y=1+h.apple;sample(.5)
  assert.match(lines(after(at)),/Nia picked up the apple \(left hand\)/)
  q.heldLeft=null;apple.y=h.apple;sample(.5)
  const r=after(at)
  assert.equal(r.important,true)
  assert.match(r.critical,/fell 1.0 m/)
  assert.match(lines(r),/0.5s ago .*Nia picked up/)
  assert.match(lines(r),/released the apple/)
  assert.match(lines(r),/fell 1.0 m to the floor/)
  assert.match(r.stale(step('take',{what:'apple'})),/moved/)
  sample(.5)
  assert.match(lines(after(at)),/0.5s ago .*fell/)
  assert.equal(s.people.Leo.action,null)
})
test('continuous movement coalesces and camera motion alone does not move the ball',()=>{
  const {p,ball,mark,sample,after}=room(),at=mark()
  for(let i=0;i<20;i++){ball.x+=.05;sample(.15)}
  const r=after(at)
  assert.equal(r.lines.length,1)
  assert.match(lines(r),/basketball moved 1.0 m right/)
  assert.match(r.stale(step('take',{what:'basketball'})),/moved/)
  const newAt=mark()
  p.joints.headYaw=10
  assert.equal(sample().motion,true);assert.equal(sample(.001).motion,true)
  assert.doesNotMatch(lines(after(newAt)),/moved/)
  assert.equal(sample(.8).motion,false)
})
test('entry into view differs from moving through the open door',()=>{
  const {p,q,mark,sample,after}=room()
  Object.assign(p,{yaw:Math.PI,z:4,pitch:0})
  Object.assign(q,{away:true,x:0,z:8.3})
  const at=mark()
  q.away=false;sample()
  assert.match(lines(after(at)),/Nia came into view/)
  q.z=6.4;sample()
  assert.match(lines(after(at)),/Nia entered the Egg/)
  q.away=true;sample()
  assert.match(lines(after(at)),/Nia left view/)
})
test('the body records a repeated left lift and never supplies an interpretation',()=>{
  const {p,mark,sample,after}=room(),at=mark()
  for(const arm of ['right','left','left','left']){
    p.joints[arm+'Shoulder']=83
    assert.equal(sample(.5).motion,true)
    p.joints[arm+'Shoulder']=0;sample(.5)
  }
  const r=after(at)
  assert.match(r.lines[0],/time order: 1 right .*2 left .*3 left .*4 left/)
  assert.deepEqual(r.lines.filter(t=>t.includes('raised')).map(t=>t.match(/Your (\w+) arm raised \(shoulder 83°\)/)[1]),['right','left','left','left'])
  assert.doesNotMatch(lines(r),/should |mistake|wrong/)
  assert.equal(r.important,false)
})
test('a single-frame partner touch, hand contact and an impact survive throttling',()=>{
  const {p,q,s,mark,after,sample}=room()
  q.z=.8
  const at=mark()
  q.sense.body.contacts=[{part:'right hand',other:'Leo’s side'}]
  assert.equal(sample(.01).important,true)
  assert.equal(sample(.01).important,false)
  q.sense.body.contacts=[];sample(.01)
  p.sense.body.contacts=[{part:'left hand',other:'Nia’s right hand'}]
  q.sense.body.contacts=[{part:'right hand',other:'Leo’s left hand'}]
  sample(.01)
  p.sense.body.impact={other:'ball',part:'left arm',forceN:21.6,at:s.time}
  assert.equal(sample(.01).important,true)
  const seen=after(at)
  assert.equal(seen.important,true)
  assert.equal(seen.lines.length,3)
  assert.match(lines(seen),/your side and Nia’s right hand/)
  assert.match(lines(seen),/your left hand and Nia’s right hand/)
  assert.match(lines(seen),/ball hit your left arm .*22 N/)
  assert.match(seen.critical,/ball hit your left arm/)
  assert.equal(after(mark()).important,false)
})
test('only local perceptions and addressed host markers cross the boundary',()=>{
  const {s,m,p,n,e,mark,sample,after}=room()
  const at=mark(),privateText='not for Leo'
  s.minds.Nia.thought=privateText
  s.minds.Nia.doing={secret:true,idea:privateText}
  s.minds.Nia.heard.push({what:privateText,at:s.time})
  s.chat.push({channel:'Nia',from:'You',text:privateText})
  s.people.Nia.sense.body.contacts=[{part:'right hand',other:privateText}]
  m.heard.push({at:s.time,what:'Nia said: “Hello.”'})
  feelIt(s,n,'cold breeze')
  m.results=1;m.result={ok:false,op:'take',result:privateText}
  const prev=structuredClone(s)
  e.noteHost(n)
  assert.deepEqual(s,prev)
  sample(.3)
  const r=after(at)
  assert.equal(r.important,true)
  assert.match(lines(r),/Nia said: “Hello.”/)
  assert.match(lines(r),/Your host addressed you/)
  assert.match(r.critical,/Your host addressed you/)
  assert.match(lines(r),/cold breeze/)
  assert.match(lines(r),/take action failed/)
  assert.ok(!lines(r).includes(privateText))
  assert.deepEqual(p.queue,[])
  m.hearing=false
  assert.doesNotMatch(lines(after(at)),/Hello/)
  assert.equal(e.since('Nia').important,false)
})
test('eyes, ears, closed lids, solid walls, pockets and sleep gate both movement and interrupts',()=>{
  for(const reason of ['blind','turned','blink','wall','pocket','sleep']){
    const {s,m,p,q,apple,sample,mark,after}=room()
    m.hearing=false
    if(reason==='blind')m.vision=false
    if(reason==='turned')p.yaw=Math.PI
    if(reason==='blink')p.face={v:{eyeBlinkLeft:1,eyeBlinkRight:1}}
    if(reason==='wall')for(let x=-2;x<=2;x++)for(let y=0;y<5;y++)put(s,x,y,1,['stone'])
    if(reason==='pocket')q.pocket='apple'
    if(reason==='sleep')p.asleep=true
    const at=mark()
    apple.y=.11;m.heard.push({at:s.time,what:'private'})
    if(reason!=='pocket')q.x=.5
    sample()
    assert.deepEqual(after(at).lines,[],reason)
    if(reason==='sleep'){
      assert.equal(after().important,false)
      assert.equal(after().critical,'')
      assert.equal(after().stale(step('jump')),'')
    }
  }
})
test('only changed preconditions invalidate a pending physical choice',()=>{
  const {s,p,q,apple,mark,after}=room()
  const at=mark()
  assert.equal(after(at).stale(step('take',{what:'apple'})),'')
  p.held='orange'
  assert.match(after(at).stale(step('drop')),/hands changed/)
  assert.equal(after(at).stale(step('say',{text:'apple'})),'')
  assert.equal(after(at).stale(step('drop'),{targetsOnly:true}),'')
  p.x=.5
  assert.match(after(at).stale(step('walk',{forward:1})),/position/)
  assert.equal(after(at).stale(step('walk',{forward:1}),{targetsOnly:true}),'')
  p.x=0;p.held=null;q.x=.7
  assert.equal(after(at).stale(step('follow',{who:'Nia'})),'')
  q.away=true
  assert.match(after(at).stale(step('follow',{who:'Nia'})),/available/)
  assert.match(after(at).stale({edits:[{focus:'person:Nia'}]}),/in view/)
  s.items.apple={...apple}
  assert.match(after(at).stale(step('take',{what:'apple'})),/same visible/)
  assert.match(after(at).stale({edits:[{focus:'thing:apple'}]}),/no longer/)
  s.items.apple=apple;p.held='apple'
  assert.equal(after(at).stale(step('examine',{what:'apple'}),{targetsOnly:true}),'')
})
test('a selected control must still exist and be free, distance is no obstacle, and workbench version belongs to its author',()=>{
  const {s,mark,after}=room(),at=mark()
  assert.match(after(at).stale(step('control',{thing:'gone',part:'slider'})),/gone/)
  s.things=[...(s.things||[]),{v:2,id:'t9',name:'Far',parts:[{id:'slider',kind:'slider',at:[0,0,0]}],links:[],done:1,big:0,x:6,y:0,z:6,yaw:0}]
  assert.equal(after(at).stale(step('control',{thing:'t9',part:'slider'})),'')
  assert.match(after(at).stale(step('control',{thing:'t9',part:'knob'})),/gone/)
  s.people.Nia.held='t9';assert.match(after(at).stale(step('control',{thing:'t9',part:'slider'})),/Someone else holds/);s.people.Nia.held=null
  const cmd={workshop:{rev:4}}
  s.work={rev:4}
  assert.equal(after(at).stale(cmd),'')
  s.work.rev++
  assert.match(after(at).stale(cmd),/changed/)
  s.work.drafts={Nia:{rev:3},Leo:{rev:4}}
  assert.equal(after(at).stale(cmd),'')
  s.work.drafts.Leo.rev++
  assert.match(after(at).stale(cmd),/changed/)
})
test('bounded output, time rewind, forgotten resident, separate viewers and reset',()=>{
  const {s,m,n,e,mark,sample,after}=room()
  const at=mark()
  for(let i=0;i<140;i++){
    m.heard=[{what:'tap '+i,at:s.time}];sample(.1)
  }
  const r=after(at)
  assert.equal(r.lines.length,8);assert.match(lines(r),/tap 139/)
  assert.deepEqual(e.since('Nia').lines,[])
  assert.deepEqual(e.since('Nia',at).lines,[])
  assert.ok(e.since('Nia',at).stale(step('jump')))
  sample(34)
  assert.equal(after(at).lines.length,0)
  s.time=0;assert.ok(after(at).stale(step('jump')))
  let old=mark();e.forget(n);assert.ok(after(old).stale(step('jump')))
  old=mark();e.reset();assert.ok(after(old).stale(step('jump')))
  assert.equal(JSON.stringify(at).includes('Nia'),false)
})
test('real simulation steps alone cannot invent an interaction',()=>{
  const s=createWorld(),e=createEvents(s),n='Leo',at=e.mark(n)
  for(let i=0;i<120;i++){tick(s,1/60);e.sample(n)}
  assert.doesNotMatch(lines(e.since(n,at)),/said|your host addressed|Contact: your/i)
})
test('a real pickup and drop are perceived by a witness without reading the actor’s queue',()=>{
  const s=createWorld(),e=createEvents(s)
  Object.assign(s.items.apple,{x:.6,y:.11,z:1.6})
  Object.assign(s.people.Leo,{x:-2.5,z:1.5,yaw:Math.PI/2,pitch:-.33})
  const at=e.mark('Leo')
  enqueue(s,'Nia',[{op:'approach',target:'apple'},{op:'take',target:'apple'},{op:'drop'}])
  assert.deepEqual(e.since('Leo',at).lines,[])
  for(let i=0;i<450;i++){tick(s,1/60);e.sample('Leo')}
  const r=e.since('Leo',at)
  assert.deepEqual(s.minds.Nia.practice.map(row=>row.ok),[true,true,true])
  assert.match(lines(r),/Nia picked up the apple \(right hand\)/)
  assert.match(lines(r),/Nia released the apple/)
  assert.match(lines(r),/Heard apple impact/)
  assert.match(r.critical,/apple fell .* to the floor/)
})

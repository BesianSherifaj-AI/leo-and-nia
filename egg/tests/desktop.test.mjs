import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {runComputer,deskInput,stepProgram,restoreProgram,saveFile,connectDisplay} from '../web/deskprogram.js'
import {editSource,deskAction,startTyping,hostDesk,openApp,takePhoto} from '../web/deskedit.js'
import {keyPosition,typingKey} from '../web/deskkeys.js'
import {sourceNow} from '../web/apps/code.js'
import {createWorld,tick,enqueue,snapPose} from '../web/engine.js'
import {stations} from '../web/places.js'
import {deskSpot,seatPC,withDesk} from '../web/deskstations.js'
import {playHands} from '../web/motion/keys.js'
import {personSnapshot,serializeSnapshot} from '../web/snapshot.js'
import {publicView} from '../web/public-view.js'
const state=()=>({time:0,files:{}})
const advance=(s,n=1)=>{for(let i=0;i<n;i++){s.time+=1/60;stepProgram(s,1/60)}}
const source=`screen.size(400, 240)
piece = screen.image(["a.", ".a"], {"a": "#dec"})
x = 0
def frame(dt):
    global x
    if key("right"):
        x += 1
    screen.clear("navy")
    screen.pixel(0, 2, "black")
    screen.line(1,2,3,4,"red")
    screen.rect(5,6,7,8,"gold",False)
    screen.circle(x,20,4,"white")
    screen.sprite(12, 13, piece, 3)
    screen.text(3, 40, str(mouse()["x"]), "white", 20)
`
test('a frame is a continuation, input crosses once and reload never chooses to run',()=>{
  const s=state()
  assert.ok(runComputer(s,'Nia',source).ok)
  assert.ok(deskInput(s,{type:'key',key:'ArrowRight',down:true}))
  deskInput(s,{type:'pointer',x:93,y:58,down:true})
  advance(s);assert.equal(s.monitor.frames,0)
  advance(s);assert.equal(s.monitor.frames,1,s.monitor.error)
  assert.equal(s.monitor.ops[3][1],1)
  assert.equal(s.monitor.ops.at(-1)[3],'93')
  assert.equal(s.monitor.ops.length,6)
  const visual=s.monitor.visual
  deskInput(s,{type:'release'});advance(s,58)
  assert.equal(s.monitor.frames,30,s.monitor.error)
  assert.equal(s.monitor.visual,visual)
  assert.equal(s.monitor.ops[3][1],1)
  s.paused=true;advance(s,5);assert.equal(s.monitor.frames,30)
  const back=JSON.parse(JSON.stringify(s));restoreProgram(back)
  assert.equal(back.monitor.running,false)
  assert.ok(s.monitor.running)
})
test('bounded display list, sound, cooperative frame watchdog, diagnostics and persistence',()=>{
  const s=state()
  assert.ok(runComputer(s,'Leo','save("n","9")\nsound.tone(200,0.1)').ok)
  assert.equal(s.monitor.tones.length,1)
  assert.equal(runComputer(s,'Leo','print(load("n"))').out,'9')
  assert.match(runComputer(s,'Leo','screen.size(3000, 12)').error,/1920/)
  assert.match(runComputer(s,'Leo','for x in range(513):\n    screen.pixel(x,0)').error,/512/)
  runComputer(s,'Leo','def frame(dt):\n    v = 0\n    print(4/v)')
  advance(s,2);assert.match(s.monitor.error,/line 3.*ZeroDivision/);assert.match(s.monitor.error,/"v":"0"/)
  runComputer(s,'Leo','def frame(dt):\n    while True:\n        pass')
  advance(s,20);assert.match(s.monitor.error,/budget/);assert.equal(s.monitor.running,false)
})
test('line edits, unique replacements, test runs, versions and undo leave unrelated text alone',()=>{
  const s=state(),a={name:'f',program:'a=1\nb=2'},say=msg=>{a.result=msg}
  const action=r=>deskAction(s,'Leo',a,r,say)
  action({do:'edit lines',name:'2',program:'b=7'})
  assert.equal(a.program,'a=1\nb=7')
  action({do:'replace',program:'a=1\n---\na=9'});assert.equal(a.program,'a=9\nb=7')
  action({do:'test',program:'assert a + b == 16'});assert.match(a.result,/completed/)
  action({do:'undo'});assert.equal(a.program,'a=1\nb=7')
  assert.throws(()=>editSource('xx',{do:'replace',program:'x\n---\ny'}),/unique/)
  assert.throws(()=>saveFile(s,'f','\n'.repeat(400),'Leo'),/400/)
  saveFile(s,'f','1','Leo');saveFile(s,'f','2','Nia')
  assert.equal(s.files.f.history[0].text,'1')
  assert.ok(hostDesk(s,'open','','f').text);assert.equal(s.screen.program,'2')
  assert.throws(()=>saveFile(s,'__proto__','d','Leo'))
  assert.equal(openApp(s,'Leo','calculator','17*23'),'391')
  openApp(s,'Leo','calculator','sin(x)');assert.equal(s.desk.doc.samples.length,121)
  assert.match(takePhoto(s,'Leo','pic',()=>null),/usable/)
})
test('mechanical key and visible caret advance through the actual changed span',()=>{
  const s=state()
  startTyping(s,'Nia',{program:'a=1\nb=2'},{do:'edit lines',name:'2',program:'b=20'})
  s.time=.17
  const cap=typingKey(s),ref=keyPosition('0')
  assert.equal(cap.name,ref.name);assert.ok(cap.y<ref.y);assert.ok(cap.depth<=.0035)
  assert.equal(sourceNow({...s.desk.doc,at:0},.36).source,'a=1\nb=20')
  assert.equal(keyPosition('?').name,keyPosition('/').name)
})
test('the scene depresses and releases the actual cap using only the seated pose',()=>{
  for(const name of ['Leo','Nia']){
    const s=createWorld(),p=s.people[name],pc=name.toLowerCase()
    s.people.You.away=s.people[name==='Leo'?'Nia':'Leo'].away=true
    Object.assign(p,deskSpot(pc,s));snapPose(s,name)
    const text='egg-snapshot-private-text'
    enqueue(s,name,[{op:'sit',target:pc==='leo'?'computer':'nia computer'},{op:'type',pc,text}])
    const snap=()=>JSON.parse(serializeSnapshot(publicView('A',{snap:{
      time:s.time,pcs:s.pcs,cast:s.cast,people:{[name]:{...personSnapshot(p),deskPC:seatPC(p)}}
    }}))).snap
    let key
    for(let i=0;i<180;i++){
      tick(s,1/60);key=p.action?.lastKey
      if(key?.depth>.003)break
    }
    assert.equal(key?.key,'e')
    const frame=snap(),visible=typingKey(frame,pc,true)
    assert.ok(!JSON.stringify(frame).includes(text))
    assert.equal(visible?.name,key.name)
    assert.ok(Math.abs(visible.depth-key.depth)<.0001)
    for(let i=0;i<20&&p.action?.lastKey?.depth>0;i++)tick(s,1/60)
    assert.equal(typingKey(snap(),pc,true),null)
  }
})
test('desk seat uses the real station and releases both feet on standing',()=>{
  const s=createWorld(),p=s.people.Nia
  Object.assign(p,stations.computer[0]);snapPose(s,'Nia')
  enqueue(s,'Nia',[{op:'sit',target:'computer'},{op:'type',seconds:1}])
  tick(s,1);tick(s,.6);assert.equal(p.seated,'computer');assert.equal(p.seatContact.y,.465)
  // Both palms and the resting fingertip targets stay above the caps.
  for(const [side,hand,key] of [['right',p.hand,'k'],['left',p.left,'d']]){
    const cap=keyPosition(key),pad=p.motor[side].hover.middle
    assert.ok(hand.y-cap.y>.030&&hand.y-cap.y<.041)
    assert.ok(Math.hypot(pad.x-cap.x,pad.z-cap.z)<.002&&pad.y>cap.y&&pad.y-cap.y<=.02)
  }
  assert.ok(p.feet.left.x<p.x)
  tick(s,1);enqueue(s,'Nia',[{op:'stand'}]);tick(s,1)
  assert.equal(p.seated,null);assert.equal(p.sitProgress,0)
})
test('the desk chair makes room for somebody who stands and waits under somebody who sits',()=>{
  const s=createWorld(),p=s.people.Nia,at=stations.computer[0]
  s.people.Leo.away=s.people.You.away=true
  assert.equal(chairWish(s.people),0,'nobody there')
  Object.assign(p,at);snapPose(s,'Nia');assert.equal(chairWish(s.people),1,'standing')
  enqueue(s,'Nia',[{op:'sit',target:'computer'}]);tick(s,.1);assert.equal(chairWish(s.people),0,'sitting down')
  tick(s,1);assert.equal(chairWish(s.people),0,'seated')
  enqueue(s,'Nia',[{op:'stand'}]);tick(s,.1);assert.equal(chairWish(s.people),0,'the seat still carries');tick(s,1);assert.equal(chairWish(s.people),1)
  // First back, then aside: while it passes beside the legs, its seat is behind them.
  for(let u=0;u<=1;u+=.02){const c=chairPlace(u);if(c.x>.1&&c.x<.46)assert.ok(c.z-.70>.28,'clear of the legs at '+u.toFixed(2)+', '+(c.z-.70).toFixed(2))}
})
test('a step that needs the legs starts with getting up from the desk chair',()=>{
  const s=createWorld(),p=s.people.Nia;s.people.Leo.away=s.people.You.away=true
  Object.assign(p,stations.computer[0]);snapPose(s,'Nia')
  enqueue(s,'Nia',[{op:'sit',target:'computer'}]);tick(s,1);assert.equal(p.seated,'computer')
  enqueue(s,'Nia',[{op:'wave'}]);tick(s,.2);assert.equal(p.seated,'computer','a wave needs no legs')
  for(let i=0;i<200&&p.action;i++)tick(s,.05)
  enqueue(s,'Nia',[{op:'go',to:'table'}]);tick(s,.2);assert.equal(p.action.op,'stand')
  for(let i=0;i<200;i++)tick(s,.05)
  assert.ok(Math.hypot(p.x-stations.computer[0].x,p.z-stations.computer[0].z)>2,p.touch);assert.equal(p.sitProgress,0)
})
test('typing on the feet keeps the seat free, typing on the chair does not',()=>{
  for(const standing of [true,false]){
    const s=createWorld(),p=s.people.Leo;s.people.Nia.away=s.people.You.away=true
    Object.assign(p,stations.computer[0]);snapPose(s,'Leo')
    enqueue(s,'Leo',[{op:'type',seconds:2,standing}]);for(let i=0;i<60;i++)tick(s,1/60)
    assert.equal(p.action.op,'type');assert.equal((p.motor.stool||0)>.9,!standing)
  }
})
// Standing palm targets, orientations, presses and hover positions sampled
// from the pre-repair worker, rounded to micrometres before fingerprinting.
for(const [name,baseline] of [
  ['Leo','14c7c99ede34f76bbf82abcfd7e1a578ef387cef188e9b045afc1cefd487e582'],
  ['Nia','d5170faa920009ab8236be784d07a821ccfa96f25b2343cf424e60a1545e6208']
])test(name+' standing keyboard motion is unchanged',()=>{
  const pc=name.toLowerCase()
  const s=createWorld(),p=s.people[name],dt=1/60
  Object.assign(p,deskSpot(pc,s));snapPose(s,name)
  const program='qweruiopasdfjklzxcvnm1234567890'
  const seconds=withDesk(s,pc,()=>startTyping(s,name,{},{do:'save it',program}))
  assert.equal(seconds,program.length/16)
  p.action={op:'type',pc,standing:true,on:0,t:0,seconds}
  const frames=[]
  for(let i=0;i<seconds/dt;i++){
    p.action.t=s.time=i*dt;playHands(s,name,dt)
    const hands=['right','left'].map(side=>{
      const h=p.motor[side]
      assert.ok(!h.seatedKeys)
      return [p[side==='left'?'left':'hand'],h.axis,h.keyNormal,h.pads,h.hover]
    })
    frames.push(hands)
  }
  const trace=JSON.stringify(frames,(_,v)=>typeof v==='number'?Math.round(v*1e6):v)
  assert.equal(createHash('sha256').update(trace).digest('hex'),baseline)
})
test('seated typing keeps short strokes and finishes long programs in order within 40 seconds',()=>{
  for(const [name,rate] of [['Leo',5.4],['Nia',4]])for(const size of [40,200,1200,3000]){
    const s=createWorld(),program='print(123)\n'.repeat(300).slice(0,size)
    s.people[name].seated='computer'
    const seconds=startTyping(s,name,{},{do:'save it',program})
    assert.ok(Math.abs(seconds-Math.min(40,.34+size/rate))<1e-8)
    const doc={...s.desk.doc,at:s.desk.at}
    let prev='',pressed=false,released=false
    for(let frame=0;frame/60<seconds;frame++){
      s.time=frame/60
      const part=sourceNow(doc,s.time).source,key=typingKey(s)
      assert.ok(part.startsWith(prev)&&program.startsWith(part))
      if(key?.depth>.002)pressed=true
      if(pressed&&key?.depth===0)released=true
      prev=part
    }
    assert.ok(released&&prev.length>0)
    assert.equal(sourceNow(doc,seconds).source,program)
  }
})
test('a long text typed standing finishes at the typing limit',()=>{
  const s=createWorld(),p=s.people.Leo,dt=1/60
  s.people.Nia.away=s.people.You.away=true
  Object.assign(p,deskSpot('leo',s));snapPose(s,'Leo')
  const program='print(1)\n'.repeat(150),seconds=withDesk(s,'leo',()=>startTyping(s,'Leo',{},{do:'save it',program}))
  assert.equal(seconds,40)
  assert.equal(s.desk.doc.typing.rate,program.length/40)
  assert.equal(startTyping(s,'Leo',{},{do:'open app',name:'files',program:'a'.repeat(800)}),40)
  s.minds.Leo.pace=1
  enqueue(s,'Leo',[{op:'type',pc:'leo',seconds,standing:true}])
  let time=0
  for(;time<seconds*2&&(p.action||p.queue.length);time+=dt)tick(s,dt)
  assert.ok(s.minds.Leo.result?.ok,s.minds.Leo.result?.result)
  assert.ok(time>=seconds-dt&&time<seconds+1,'finished after '+time+' s')
})
test('only a finished physical screen may be connected',()=>{
  const s=state()
  s.things=[{v:2,id:'t1',done:0,parts:[{kind:'screen',id:'p'}]}]
  assert.throws(()=>connectDisplay(s,'t1.p'))
  s.things[0].done=1;connectDisplay(s,'t1.p')
  assert.equal(s.displayLink,'t1.p');connectDisplay(s,'off');assert.equal(s.displayLink,undefined)
})
import {createLife} from '../web/life.js'
import {chairWish,chairPlace} from '../web/desk.js'
import {god} from '../web/god.js'
import {workContext} from '../web/workbench.js'
test('worker decisions, clock, eye context and studio all reach the same running program',async()=>{
  const s=createWorld(),who='Leo'
  Object.assign(s.people[who],stations.computer[0]);snapPose(s,who)
  s.settings={auto:false}
  const choices=[{do:'sit'},{do:'run',name:'Keys',program:'def frame(dt):\n    screen.clear()\n    screen.pixel(1 if key("left") else 0,2)'},{do:'key',name:'left'},{do:'leave'}]
  const asked=[]
  const life=createLife(s,{ready:()=>true,model:()=>({sees:false}),engaged:()=>false,changed(){},
    brain:async(kind,c)=>{asked.push(c.computer);return {...choices.shift(),say:''}}})
  await workContext(s,who)
  life.direct(who,{kind:'computer',host:true})
  let pressed=false
  for(let i=0;i<700&&choices.length;i++){
    tick(s,.05);life.step();await null
    if(s.monitor?.ops[0]?.[1]===1)pressed=true
  }
  assert.equal(choices.length,0,JSON.stringify({time:s.time,action:s.people[who].action?.op,result:s.minds[who].result}))
  assert.equal(asked[1].seated,true);assert.equal(asked[2].running,true)
  assert.ok(pressed)
  const host=god(s,life)
  host.program('input',{type:'release'});tick(s,.05)
  assert.equal(s.monitor.ops[0][1],0)
  host.program('input',{type:'key',key:'ArrowLeft',down:true});tick(s,.05)
  assert.equal(s.monitor.ops[0][1],1)
  host.program('stop');assert.equal(s.monitor.running,false)
})

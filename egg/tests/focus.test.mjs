import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick,reset} from '../web/engine.js'
import {put} from '../web/grid.js'
import {attention,applyAttention} from '../web/attention.js'
import {strength,stepFocus,eyeRequest,legend} from '../web/focus.js'
import {eyePoint,sightLine} from '../web/senses.js'
import {verticalField,eyeSheet} from '../web/sight.js'
import {PerspectiveCamera} from '../web/vendor/three.module.min.js'
import {createLife} from '../web/life.js'

function room(){
  const s=createWorld(),p=s.people.Leo,m=s.minds.Leo,b=s.people.Nia
  s.people.You.away=true
  Object.assign(p,{x:0,z:2,yaw:0,pitch:0})
  Object.assign(b,{x:0,z:-1,yaw:Math.PI,pitch:0})
  Object.assign(s.sky,{hour:14,sync:false})
  const view=()=>attention(s,'Leo',true)
  const act=cmd=>applyAttention(s,'Leo',[{eyes:cmd}],view(),enqueue)
  const see=cmd=>assert.deepEqual(act(cmd),[],cmd)
  const advance=t=>{for(let i=0;i<Math.round(t*60);i++){s.time+=1/60;stepFocus(s,'Leo',1/60)}}
  return {s,p,m,b,act,see,advance,view}
}
test('same optical centre and rectilinear 110 degree field, camera restored after failure',()=>{
  const {s,b}=room(),lens=sightLine(s,'Leo')
  b.away=true
  assert.ok(Math.abs(verticalField(110)*Math.PI/180-2*Math.atan(360/512*Math.tan(55*Math.PI/180)))<1e-10)
  for(const angle of [54.99,55.01,-54.99,-55.01]){
    const q={x:lens.eye.x+Math.tan(angle*Math.PI/180),y:lens.eye.y,z:lens.eye.z-1}
    assert.equal(lens.sees(q),Math.abs(angle)<55)
  }
  const camera=new PerspectiveCamera(70,512/360,.025,80)
  camera.position.set(1,2,3);camera.rotation.set(.1,.2,0,'YXZ')
  const before=camera.clone(),angles=[]
  globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){},drawImage(){}})})}
  try{
    assert.throws(()=>eyeSheet(camera,{view:'closer'},c=>{
      assert.deepEqual(c.position,before.position);angles.push(c.fov)
      if(angles.length===2)throw Error('readback')
    }),/readback/)
    assert.deepEqual(angles,[verticalField(110),verticalField(18)])
    assert.deepEqual(camera.projectionMatrix,before.projectionMatrix)
    assert.deepEqual(camera.position,before.position)
    assert.ok(camera.quaternion.angleTo(before.quaternion)<1e-6)
  }finally{delete globalThis.document}
})
test('eye contact follows measured poses, stops at cover, and recalls only dated evidence',()=>{
  const {s,b,m,p,see,advance,view}=room()
  see('contact Nia');b.x=.4;advance(.5)
  const lens=sightLine(s,'Leo'),{depth,right,up}=lens.project(eyePoint(s,'Nia'))
  assert.ok(Math.atan2(Math.hypot(right,up),depth)<Math.PI/180)
  assert.match(view().detail.join(),/Nia/)
  const last=p.face.gaze.x
  put(s,0,3,0,['stone']);b.x=.76;advance(.4)
  assert.equal(p.face.gaze.x,last)
  assert.ok(!p.face.gaze.peer)
  const info=view().detail.join()
  assert.match(info,/Last seen Nia.*0\.4/);assert.doesNotMatch(info,/0\.76/)
  s.time+=91;assert.doesNotMatch(view().detail.join(),/Last seen/)
  assert.ok(m.fixation.seen.length<=16)
  reset(s,'Environment');assert.ok(!m.fixation)
})
test('glancing and clearing a thought focus preserve physical lens zoom',()=>{
  const {s,m,p,see,advance,view}=room()
  see('look Nia zoom 3');see('stare Nia');advance(.5)
  const {label,zoom}=m.fixation
  assert.equal(zoom,3)
  see('glance Nia');advance(1.5)
  assert.equal(m.fixation.zoom,3);assert.equal(m.fixation.label,label)
  const {goal,hold}=m.fixation
  assert.deepEqual(applyAttention(s,'Leo',[{focus:''}],view(),enqueue),[])
  assert.equal(m.fixation.goal,goal);assert.equal(m.fixation.hold,hold)
  assert.equal(m.fixation.zoom,3);assert.ok(!p.face.gaze.peer)
})
test('a vertical look misses the ball, closed eyes drop labels, a note cannot smuggle a command',()=>{
  const {s,m,p,b,see,act,view}=room()
  b.away=true;Object.assign(s.items.ball,{x:.1,y:.16,z:-.5})
  see('look basketball')
  assert.match(view().detail.join(),/rubber/)
  see('ceiling')
  assert.ok(!view().targets.some(t=>t.id==='thing:ball'))
  assert.ok(act('follow basketball').length)
  see('close');assert.equal(sightLine(s,'Leo').open,false)
  assert.equal(view().targets.filter(t=>t.id.startsWith('thing:')).length,0)
  see('open');see('ahead')
  const old=structuredClone(p)
  assert.ok(applyAttention(s,'Leo',[{eyes:'away'},{slot:8,text:'bad'}],view(),enqueue).length)
  assert.deepEqual(p,old)
  m.vision=false;assert.ok(act('around').length)
})
test('focus responds to elapsed time and measured attention at any energy level',()=>{
  const {s,m,p,see,advance}=room()
  see('look Nia')
  const now=()=>strength(s,'Leo'),a=now()
  advance(6);assert.ok(now()<a)
  const v=now();m.mood.energy=0;assert.equal(now(),v,'zero energy does not weaken attention')
  const quiet=now()
  m.heard.push({at:s.time,level:.94,from:{x:3,y:1,z:1},what:'impact'})
  assert.ok(now()<quiet)
  advance(.14);assert.ok(p.face.gaze.reflex)
  advance(.45);assert.ok(!p.face.gaze.reflex)
  see('stare Nia');advance(.5)
  m.heard.push({at:s.time,level:1,from:{x:2,y:1,z:0},what:'impact'})
  advance(.15);assert.ok(!p.face.gaze.reflex)
  assert.ok(m.fixation.hold)
  see('glance Nia');advance(1.4);assert.ok(m.fixation.hold&&p.face.gaze.peer==='Nia')
  see('release');assert.ok(!p.face.gaze?.byEyes)
})
test('sharing uses visible eyes alone and never reads a hidden task',()=>{
  const {s,m,b,see,view,act}=room()
  Object.assign(s.items.apple,{x:.86,z:.85,y:1.34})
  b.face={gaze:{x:.86,z:.85,y:1.34}}
  s.minds.Nia.focus='thing:private';s.minds.Nia.thought='secret'
  see('share Nia');assert.equal(m.focus,'thing:apple')
  assert.doesNotMatch(JSON.stringify(view()),/private|secret/)
  see('ahead');b.face.lids=1
  assert.ok(act('share Nia').length)
  see('search pebble');assert.equal(eyeRequest(s,'Leo').view,'around')
  assert.match(legend('around'),/clockwise/)
})
test('back uses real motor movement, instrument requests validate their physical source',()=>{
  const {s,m,p,b,act,see}=room()
  b.away=true
  see('back big board')
  assert.equal(p.z,2)
  for(let i=0;i<30;i++)tick(s,.1)
  assert.ok(p.z>3.4&&p.z<3.6)
  assert.ok(act('telescope').length);assert.ok(act('phone').length);assert.ok(act('mirror').length)
  p.phone={lens:{x:0,y:1.4,z:3,yaw:0,pitch:0}}
  see('phone');assert.equal(eyeRequest(s,'Leo').optic.y,1.4)
  delete p.phone;assert.equal(eyeRequest(s,'Leo'),null)
  const a=eyePoint(s,'Leo')
  p.mirror={x:a.x,y:a.y,z:a.z-.5,yaw:Math.PI,width:.5,height:.7}
  see('mirror');const opt=eyeRequest(s,'Leo').optic
  assert.ok(opt.mirror&&Math.abs(opt.z-a.z+1)<.001&&opt.near>.5)
  assert.equal(m.fixation.view,'mirror')
})
test('arbitrary aim survives a zoom and a held fixation resists sudden movement',()=>{
  const {s,m,p,see,act,advance}=room()
  see('aim 15 -20');see('read')
  const lens=sightLine(s,'Leo')
  assert.ok(Math.abs(lens.yaw-Math.PI/12)<1e-6&&Math.abs(lens.pitch+Math.PI/9)<1e-6)
  assert.equal(eyeRequest(s,'Leo').field,12)
  assert.ok(act('aim 1000 12').length)
  advance(.6)
  Object.assign(s.items.ball,{x:.2,y:1.2,z:.6,vx:5})
  advance(.15);assert.ok(p.face.gaze.reflex)
  advance(.3);see('hold the screen');advance(1)
  assert.ok(m.fixation.hold&&!p.face.gaze.reflex)
})
test('explicit lens zoom follows a visible target and stays on later looks',()=>{
  const {s,m,see,act}=room()
  see('look Nia zoom 3')
  assert.equal(m.focus,'person:Nia')
  assert.equal(m.fixation.zoom,3)
  assert.equal(eyeRequest(s,'Leo').zoom,3)
  see('zoom in')
  assert.equal(m.fixation.zoom,3.75)
  see('zoom out Nia')
  assert.equal(m.fixation.zoom,3)
  see('ahead')
  assert.equal(eyeRequest(s,'Leo').zoom,3)
  assert.match(act('zoom 9')[0],/Zoom is 1 to 8/)
  see('zoom 0.7')
  assert.equal(eyeRequest(s,'Leo').zoom,.7)
})
test('idle worlds send no frames, then one per decision, including a chosen close look',async()=>{
  const {s,m}=room(),calls=[],shots=[]
  for(const q of Object.values(s.minds))q.initiative=false
  const life=createLife(s,{model:()=>({ready:true,sees:true,room:16000}),ready:()=>true,demo:()=>false,
    brain:async(k,c)=>{calls.push(c);return calls.length===1?{mode:'later',seconds:1,edits:[{eyes:'closer Nia'}]}:{mode:'pass'}},
    eyes:async(n,scope,req)=>{shots.push(req);return 'data:image/jpeg;base64,AA=='},engaged:()=>false,changed(){},speak(){}})
  const go=async t=>{for(let i=0;i<t*10;i++){s.time+=.1;life.step(.1);await new Promise(r=>setImmediate(r))}}
  await go(5);assert.equal(shots.length,0)
  life.hear('Leo','Room','Can you see it?')
  await go(4);assert.equal(calls.length,2);assert.equal(shots.length,2)
  assert.equal(shots[1].view,'closer');assert.equal(m.focus,'person:Nia')
  assert.match(calls[1].motion.legend,/magnifies/);assert.equal(calls[1].image,'data:image/jpeg;base64,AA==')
  assert.doesNotMatch(JSON.stringify(s),/data:image/)
})

// The known fault of the first live hours: Leo held the computer and Nia held Leo in focus for
// hours, and every question of that time went to the model without an eye picture.
function watch(s,answer=()=>({mode:'pass'})){
  const calls=[],shots=[]
  for(const q of Object.values(s.minds))q.initiative=false
  const life=createLife(s,{model:()=>({ready:true,sees:true,room:16000}),ready:()=>true,demo:()=>false,
    brain:async(k,c)=>{calls.push([k,c]);return answer(k,c,calls.length)},
    eyes:async(n,scope,req)=>{shots.push({n,...req});return 'data:image/jpeg;base64,AA=='},engaged:()=>false,changed(){},speak(){}})
  const go=async t=>{for(let i=0;i<t*10;i++){s.time+=.1;life.step(.1);tick(s,.1);await new Promise(r=>setImmediate(r))}}
  return {life,calls,shots,go}
}
test('a person or a thing held in focus stays the centre of the eye picture on every later decision',async()=>{
  for(const [command,focus] of [['look Nia','person:Nia'],['look big board','thing:place:big board']]){
    const {s,m,b,see}=room()
    if(focus.startsWith('thing:'))b.away=true
    see(command);assert.equal(m.focus,focus)
    const {life,calls,shots,go}=watch(s)
    for(const words of ['What do you see?','And now?','Still the same?']){life.hear('Leo','Room',words);await go(3)}
    assert.equal(calls.length,3,focus);assert.equal(shots.length,3,focus)
    assert.equal(m.fixation.requested,undefined)
    for(const [kind,c] of calls){
      assert.equal(kind,'hear');assert.equal(c.attention.focus,focus)
      assert.equal(c.image,'data:image/jpeg;base64,AA==',focus+' keeps its picture')
      assert.match(c.motion.legend,/magnifies/)
    }
    assert.ok(shots.every(q=>q.n==='Leo'&&q.view==='wide'))
    assert.doesNotMatch(JSON.stringify(s),/data:image/)
  }
})
test('a focus on a sound, the body or a thought still goes without a room picture, and shut eyes get none',async()=>{
  const {s,m,see}=room()
  see('look Nia')
  const {life,calls,shots,go}=watch(s)
  m.focus='body:rightHand'
  life.hear('Leo','Room','What do you feel?');await go(3)
  assert.equal(calls.length,1);assert.equal(calls[0][1].image,undefined)
  m.focus='person:Nia';m.vision=false
  life.hear('Leo','Room','And with shut eyes?');await go(3)
  assert.equal(calls.length,2);assert.equal(calls[1][1].image,undefined)
  // The eye command of the first line asked for one look. Nothing else reached the camera.
  assert.ok(shots.length<=1)
})
test('a look step of an order moves the eyes there, and the next question shows what was looked at',async()=>{
  const {s,m,p,b,see}=room()
  b.away=true
  // Hours ago they chose the cube. Now the host asks for the board.
  see('look cube');assert.equal(m.focus,'thing:cube')
  delete m.fixation.requested
  const {life,calls,shots,go}=watch(s,(kind,c,i)=>kind==='hear'?{kind:'order',task:'look at the big board',steps:[{do:'look',at:'big board'}],finished:false}:
    {steps:[],then:'finished',think:'seen'})
  life.hear('Leo','Room','Look at the big board and tell me what is on it.',null,{must:true})
  await go(6)
  const act=calls.find(([kind])=>kind==='act')
  assert.ok(act,'the order asks again after its look step')
  assert.equal(m.focus,'thing:place:big board')
  assert.equal(act[1].attention.focus,'thing:place:big board')
  assert.equal(act[1].image,'data:image/jpeg;base64,AA==')
  assert.match(act[1].done.join('\n'),/look at big board: Looked at/)
  // The eyes point at the board, at the height where it hangs.
  assert.ok(Math.abs(p.face.gaze.x)<.01&&Math.abs(p.face.gaze.z+4.1)<.01&&p.face.gaze.y>1.5)
  assert.equal(m.fixation.requested,undefined)
  assert.doesNotMatch(JSON.stringify(s),/data:image/)
})
test('a look step at something out of sight leaves the eyes where the body turned',async()=>{
  const {s,m,p,see}=room()
  see('look Nia')
  delete m.fixation.requested
  // Nia stands between Leo and the board, so the board is hidden behind her.
  const {life,calls,go}=watch(s,kind=>kind==='hear'?{kind:'order',task:'look at the big board',steps:[{do:'look',at:'big board'}],finished:false}:
    {steps:[],then:'finished',think:'seen'})
  life.hear('Leo','Room','Look at the big board.',null,{must:true})
  await go(6)
  const act=calls.find(([kind])=>kind==='act')
  assert.ok(act)
  assert.equal(m.focus,null,'no hidden thing becomes the focus')
  assert.equal(p.face.gaze,null,'the old fixation let go of the eyes')
  assert.equal(act[1].image,'data:image/jpeg;base64,AA==')
})

// The first live hours: Nia wrote a fifth private note beside her answer. Her panel showed
// it to the host as a problem, and nothing told her at work that the note was gone.
test('a note that finds every private slot full is not kept, and the rest of the answer still counts',()=>{
  const {s,m,view}=room(),four=['one','two','three','four']
  m.working=[...four]
  // Without a listener the caller gets the notice back, after everything else was applied.
  const told=applyAttention(s,'Leo',[{eyes:'look cube'},{note:'a fifth thought'}],view(),enqueue)
  assert.equal(told.length,1)
  assert.match(told[0],/^All four private slots are full, so that note was not kept\. To replace one, begin note with its number and a space\.$/)
  assert.equal(m.focus,'thing:cube','the eyes moved although the note was refused')
  assert.deepEqual(m.working,four)
  // With a listener it is a notice to its owner and no issue of the answer.
  const heard=[]
  assert.deepEqual(applyAttention(s,'Leo',[{eyes:'look bench'},{note:'a sixth thought'}],view(),enqueue,t=>heard.push(t)),[])
  assert.equal(heard.length,1);assert.equal(m.focus,'thing:place:bench');assert.deepEqual(m.working,four)
  // A note that is already there asks for nothing, and naming a slot replaces its note.
  assert.deepEqual(applyAttention(s,'Leo',[{note:'two'}],view(),enqueue),[])
  assert.deepEqual(applyAttention(s,'Leo',[{slot:1,text:'a fifth thought'}],view(),enqueue),[])
  assert.deepEqual(m.working,['one','a fifth thought','three','four'])
  // A malformed edit still stops all of them, as before.
  const before=m.focus
  assert.ok(applyAttention(s,'Leo',[{eyes:'look cube'},{slot:8,text:'bad'}],view(),enqueue).length)
  assert.equal(m.focus,before)
})
test('a refused note reaches only its owner: the host panel shows no problem and the next question says it',async()=>{
  // Outside work: the answer is delivered, the eyes move, and the next question carries the notice once.
  {
    const {s,m}=room()
    m.working=['one','two','three','four']
    const {life,calls,go}=watch(s,(k,c,i)=>i===1?{kind:'talk',reply:'I see the cube.',steps:[],edits:[{eyes:'look cube'},{note:'a fifth thought'}]}:{kind:'talk',reply:'',steps:[]})
    life.hear('Leo','Room','What is on the table?');await go(3)
    // A words-only answer to an order gets its one receipt question. That one carries the notice.
    assert.equal(calls.length,2)
    assert.equal(calls[0][1].feedback,'')
    assert.equal(calls[1][1].wordsOnly,'I see the cube.')
    assert.equal(calls[1][1].feedback,'All four private slots are full, so that note was not kept. To replace one, begin note with its number and a space.')
    assert.equal(m.focus,'thing:cube');assert.deepEqual(m.working,['one','two','three','four'])
    assert.equal(m.error||'','','nothing is reported to the host as a problem')
    assert.equal(m.notice,undefined,'told once')
    assert.ok(s.chat.some(row=>row.text==='I see the cube.'),'the reply was delivered')
    life.hear('Leo','Room','Sure?');await go(3)
    assert.equal(calls[2][1].feedback,'')
  }
  // At work it is one of the results of that work.
  {
    const {s,m}=room()
    m.working=['one','two','three','four'];s.settings={...s.settings,auto:false,manner:'order',voice:false}
    const {life,calls,go}=watch(s,(k,c,i)=>k==='hear'?{kind:'order',task:'look',steps:[{do:'look',at:'big board'}],finished:false}:
      calls.filter(q=>q[0]==='act').length===1?{steps:[{do:'jump',times:1}],then:'keep going',edits:[{note:'a fifth thought'}]}:{steps:[],then:'finished'})
    life.hear('Leo','Room','Look at the board and jump.');await go(12)
    const acts=calls.filter(q=>q[0]==='act').map(q=>q[1])
    assert.equal(acts.length,2)
    assert.ok(acts[1].done.some(row=>/that note was not kept/.test(row)),acts[1].done.join('\n'))
    assert.ok(acts[1].done.some(row=>/jump 1 times/.test(row)),'the step beside the note ran')
    assert.equal(m.error||'','');assert.equal(m.notice,undefined)
    assert.deepEqual(m.working,['one','two','three','four'])
  }
})

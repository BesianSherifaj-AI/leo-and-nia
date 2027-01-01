// What Leo and Nia are told about their own body, compared with the body itself.
// "Told" is the text that every decision carries without asking: place and arms (whereText), the visible face and
// hands (selfText), the short line of face and hands (expressionState) and the measured contacts (contactFacts).
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,snapPose,tick,upgrade} from '../web/engine.js'
import {compile,peopleLines,whereText} from '../web/agent.js'
import {attention} from '../web/attention.js'
import {bodyNow} from '../web/bodynow.js'
import {armsText} from '../web/heldarms.js'
import {resolve} from '../web/cues.js'
import {expressionResult,expressionState,restHands,seenText,selfText,start,step} from '../web/express.js'
import {createLife} from '../web/life.js'
import {posture} from '../web/open.js'
import {initPhysics} from '../web/physics.js'
import {createQuick} from '../web/quickturn.js'
import {borne,contactFacts} from '../web/resident-contact.js'

const dt=1/60,names=['Leo','Nia']
const peer=n=>n==='Leo'?'Nia':'Leo',palm=(p,side)=>side==='left'?p.left:p.hand
const high=(p,side)=>palm(p,side).y>p.y+1.6
const fresh=()=>{const s=createWorld();s.people.You.away=true;return s}
// The worker's order: the face first, then the body.
function advance(s,seconds,each){for(let i=0;i<Math.round(seconds/dt);i++){step(s,dt);tick(s,dt);each?.(i)}}
const command=(s,n,row)=>enqueue(s,n,compile(s,n,row).ops)
// Start a pose on the host's word. It stays when it is done.
function order(s,n,pose){
  const m=s.minds[n],before=m.doing
  m.doing={kind:'task',host:true,data:{text:'Take this pose.'}}
  command(s,n,{do:'body',host:true,poses:[pose]})
  return ()=>{m.doing=before}
}
function hold(s,n,pose,seconds=3){const end=order(s,n,pose);advance(s,seconds);end()}
function face(s,n,fields){
  const by=compile(s,n,{do:'express',...fields}).expression
  start(s,n,resolve(s,n,by.express).cues)
}
const result=(s,n)=>s.minds[n].result?.result||''
const told=(s,n)=>[whereText(s,n),selfText(s,n,false),expressionState(s.people[n]),...contactFacts(s,n)].join('\n')
const focused=(s,n,id)=>{s.minds[n].focus=id;return attention(s,n).detail.join(' ')}
const reload=s=>{const r=JSON.parse(JSON.stringify(s));upgrade(r);restHands(r);return r}
// Tolerant about the wording of a later line, strict about the side.
const raised=side=>new RegExp('\\b(?:'+side+' (?:arm|hand)|(?:both|your) arms)\\b[^.\\n]*\\b(?:up|raised|above|overhead)\\b','i')
const armMentioned=side=>new RegExp('\\b'+side+' (?:arm|elbow|shoulder|hand)\\b[^.;\\n]*\\b(?:up|raised|forward|out|bent|lifted|°)','i')
// The two stand face to face, Nia allows the touch.
function pair(distance=.67){
  const s=fresh(),{Leo:p,Nia:q}=s.people
  Object.assign(p,{x:0,z:2,yaw:Math.PI});Object.assign(q,{x:0,z:2+distance,yaw:0})
  for(const n of names)snapPose(s,n)
  return s
}
const allow=s=>{command(s,'Nia',{do:'contact stance',who:'Leo',mode:'yield',tension:0});advance(s,.1)}
function guided(){
  const s=pair();allow(s)
  command(s,'Leo',{do:'guide resident',who:'Nia',part:'right arm',angle:60,secondary:30});advance(s,5)
  assert.ok(Math.abs(s.people.Nia.joints.rightShoulder-60)<1,'the arm was really moved')
  return s
}
// A wall is ahead: the big board and its tray.
function atBoard(){
  const s=fresh(),p=s.people.Leo
  Object.assign(p,{x:0,z:-4,yaw:0});snapPose(s,'Leo')
  return s
}

// ---------- Told truthfully today ----------
test('a raised arm is told on its own side only, for both residents, and the other one is not told it as his own',()=>{
  for(const n of names)for(const side of ['right','left']){
    const s=fresh(),p=s.people[n],other=side==='right'?'left':'right'
    hold(s,n,{[side+'_arm']:'up'})
    assert.ok(high(p,side)&&!high(p,other),'measured palms')
    assert.match(told(s,n),raised(side))
    assert.doesNotMatch(told(s,n),raised(other))
    for(const k of ['right','left'])assert.doesNotMatch(told(s,peer(n)),raised(k))
  }
})

test('one raised eyebrow is told on the side whose muscle is raised, and only to its owner as his own',()=>{
  for(const n of names)for(const side of ['left','right']){
    const s=fresh(),p=s.people[n],other=side==='left'?'right':'left',key=k=>'browOuterUp'+k[0].toUpperCase()+k.slice(1)
    face(s,n,{moves:[{part:side+' brow up',amount:.8}],seconds:0});advance(s,1)
    assert.ok(p.face.pulls[key(side)]>.5&&!(p.face.pulls[key(other)]>.1))
    for(const text of [selfText(s,n,false),expressionState(p)]){
      assert.match(text,new RegExp(side+' brow up'))
      assert.doesNotMatch(text,new RegExp(other+' brow up|brows up'))
    }
    assert.doesNotMatch(told(s,peer(n)),/brow/)
  }
})

test('an ordered eyebrow through the real order line is told while it shows and no longer after it faded',()=>{
  const s=fresh(),life=createLife(s,{ready:()=>false,demo:()=>false,changed(){}})
  life.act('Leo',[{do:'express',moves:[{part:'right brow up'}]}])
  advance(s,.7)
  assert.match(life.facts('Leo').expressionState,/right brow up/)
  advance(s,2)
  assert.ok(!(s.people.Leo.face.pulls.browOuterUpRight>.03))
  assert.match(life.facts('Leo').expressionState,/your face: at rest/)
  assert.doesNotMatch(told(s,'Leo'),/brow/)
})

test('a face that replaced the eyebrow is told instead of it',()=>{
  const s=fresh()
  face(s,'Leo',{moves:[{part:'left brow up'}],seconds:0});advance(s,1)
  face(s,'Leo',{moves:[{part:'relax'}]});face(s,'Leo',{moves:[{part:'smile'}],seconds:0});advance(s,1)
  assert.doesNotMatch(told(s,'Leo'),/brow/)
  assert.match(expressionState(s.people.Leo),/your face: smile/)
})

test('a face that was not added is reported as such and is not told as shown',()=>{
  const s=fresh(),p=s.people.Leo
  for(const part of ['smile','left squint','nose wrinkled','left brow up'])face(s,'Leo',{moves:[{part}],seconds:5})
  advance(s,1)
  assert.ok(!(p.face.pulls.browOuterUpLeft>.1))
  assert.match(expressionResult(p),/this face movement was not added/)
  assert.doesNotMatch(told(s,'Leo'),/brow/)
})

test('a hand stopped by the board is told as blocked, at the place it reached',()=>{
  const s=atBoard(),p=s.people.Leo
  face(s,'Leo',{right:{shape:'open',at:[.2,.1,.55]},seconds:0});advance(s,2)
  assert.equal(p.motor.right.blocked,'board')
  assert.match(expressionState(p),/right hand: [^;]*arm blocked/)
  assert.match(selfText(s,'Leo',false),new RegExp('right hand gesture blocked, touching board at world \\('+p.hand.x.toFixed(2).replace('.','\\.')))
})

test('a joint sent past its limit reports the angle it reached and what is missing',()=>{
  const s=fresh(),p=s.people.Leo
  enqueue(s,'Leo',[{op:'pose',joint:'leftElbow',amount:200}]);advance(s,3)
  assert.equal(Math.round(p.joints.leftElbow),150)
  assert.match(result(s,'Leo'),/leftElbow at 150° \(50\.0 degrees short at the joint limit\)/)
})

test('a refused pose is reported, and the arms are not told as up afterwards',()=>{
  const s=fresh(),p=s.people.Leo
  command(s,'Leo',{do:'take',what:'cube'});advance(s,8)
  assert.equal(p.brace,'left')
  hold(s,'Leo',{both_arms:'up'})
  assert.equal(s.minds.Leo.result.ok,false)
  assert.match(result(s,'Leo'),/Both hands support the cube/)
  assert.ok(!high(p,'right')&&!high(p,'left'))
  for(const side of ['right','left'])assert.doesNotMatch(told(s,'Leo'),raised(side))
})

test('an arm that an ordered step took over is not told as up any more',()=>{
  const s=fresh(),p=s.people.Leo
  hold(s,'Leo',{right_arm:'up'})
  s.minds.Leo.doing={kind:'task',host:true,data:{text:'Take the apple.'}}
  command(s,'Leo',{do:'take',what:'apple'});advance(s,15)
  assert.equal(p.held,'apple')
  assert.ok(!high(p,'right'))
  assert.doesNotMatch(told(s,'Leo'),raised('right'))
  assert.match(told(s,'Leo'),/hold the apple in your right hand/)
})

test('a guided arm is reported to its owner with the measured angles, while the touch is fresh',()=>{
  const s=guided()
  assert.match(contactFacts(s,'Nia').join('\n'),/Leo guided your right arm to 59\.\d°, 30\.0°/)
})

test('looking at one’s own hand, head or trunk gives the real joint angles, also of an arm somebody else moved',()=>{
  let s=guided()
  advance(s,20);s=reload(s);advance(s,.5)
  assert.match(focused(s,'Nia','body:rightHand'),/rightShoulder 59°, rightElbow 30°/)
  assert.doesNotMatch(focused(s,'Nia','body:leftHand'),/°/)
  enqueue(s,'Nia',[{op:'pose',joint:'torsoYaw',amount:90}]);advance(s,3)
  assert.match(focused(s,'Nia','body:torso'),/torsoYaw 35°/)
})

test('the heading after a turn is the heading of the body',()=>{
  const s=fresh(),p=s.people.Leo
  command(s,'Leo',{do:'turn',degrees:90});advance(s,3)
  const heading=p.yaw*180/Math.PI
  assert.ok(Math.abs(Number(result(s,'Leo').match(/Turned to (-?[\d.]+)°/)[1])-heading)<.1)
  assert.match(focused(s,'Leo','body:head'),new RegExp('Base heading '+Math.round(heading)+'°'))
})

test('sitting down and standing up are told from the body',()=>{
  const s=fresh(),p=s.people.Leo
  command(s,'Leo',{do:'sit'});advance(s,12)
  assert.ok(p.seated)
  assert.match(whereText(s,'Leo'),/^You are sitting on the bench/)
  command(s,'Leo',{do:'stand'});advance(s,5)
  assert.ok(!p.seated)
  assert.match(whereText(s,'Leo'),/^You are standing/)
})

test('after saving and loading the raised arm and the eyebrow are still there, and still told on the right side',()=>{
  let s=fresh()
  hold(s,'Leo',{left_arm:'up'});face(s,'Leo',{moves:[{part:'right brow up'}],seconds:0});advance(s,1)
  s=reload(s);advance(s,.5)
  const p=s.people.Leo
  assert.ok(high(p,'left')&&p.face.pulls.browOuterUpRight>.5)
  assert.match(told(s,'Leo'),raised('left'));assert.doesNotMatch(told(s,'Leo'),raised('right'))
  assert.match(told(s,'Leo'),/right brow up/);assert.doesNotMatch(told(s,'Leo'),/left brow up/)
})

test('the other one sees the eyebrow that is really raised, by eye, and nothing with closed eyes',()=>{
  const s=pair(1.5)
  face(s,'Leo',{moves:[{part:'left brow up'}],seconds:0});advance(s,1)
  assert.match(seenText(s,'Nia','Leo'),/left brow up/)
  face(s,'Nia',{moves:[{part:'eyes closed'}],seconds:0});advance(s,1)
  assert.equal(seenText(s,'Nia','Leo'),'')
})

// ---------- Told from the body since bodynow.js ----------
test('an arm still on its way up is not told as up',()=>{
  const s=fresh(),p=s.people.Leo,end=order(s,'Leo',{right_arm:'up',tenths:20})
  let early=0,rising=0
  advance(s,4,()=>{
    if(!high(p,'right')&&/right arm is up/i.test(whereText(s,'Leo')))early++
    if(/Your right arm: asked up, now at (hip|chest|shoulder|head) height, rising\./.test(whereText(s,'Leo')))rising++
  })
  end()
  assert.ok(high(p,'right'))
  assert.equal(early,0,early+' ticks told as up with the palm below the head')
  assert.ok(rising>20,'the way up is told '+rising)
  assert.match(whereText(s,'Leo'),/Your right arm is up and stays so, for \d+ s now\./)
})

test('an arm that sinks for the next step is not told as up and staying',()=>{
  const s=fresh(),p=s.people.Leo
  hold(s,'Leo',{right_arm:'up'})
  command(s,'Leo',{do:'greet',who:'Nia',how:'high five'})
  let wrong=0,down=0
  advance(s,1.2,()=>{
    if(palm(p,'right').y<p.y+1&&/right arm is up/i.test(whereText(s,'Leo')))wrong++
    if(/Your right arm: asked up, now [^.]*, going down\./.test(whereText(s,'Leo')))down++
  })
  assert.equal(wrong,0,wrong+' ticks told as up with the palm at the hip')
  assert.ok(down>5,'the way down is told '+down)
})

test('an arm pressed down by the other one is told where it is, not where it was asked to be',async()=>{
  const s=pair(.94),q=s.people.Nia
  const ph=await initPhysics(s)
  try{
    hold(s,'Nia',{both_arms:'forward'});allow(s)
    const from=q.hand.y
    command(s,'Leo',{do:'push resident',who:'Nia',part:'right hand',direction:'down',strength:.6})
    let low=from,said=''
    advance(s,6,()=>{if(q.hand.y<low){low=q.hand.y;said=whereText(s,'Nia')}})
    assert.ok(from-low>.2,'the press moved the hand '+(from-low))
    assert.doesNotMatch(said,/arms are stretched forward and stay so/)
    assert.match(said,/Your right arm: asked forward, now at (hip|chest) height, pressed by Leo\./,said)
  }finally{ph?.dispose?.()}
})

test('lying on the floor is told as lying',()=>{
  const s=fresh()
  command(s,'Leo',{do:'lie down'});advance(s,8)
  assert.ok(s.people.Leo.recline>.9)
  assert.equal(posture(s,s.people.Leo),'lying down')
  assert.match(whereText(s,'Leo'),/^You are lying/)
})

test('a body in the air is not told as standing',()=>{
  const s=fresh(),p=s.people.Leo,said=[]
  command(s,'Leo',{do:'jump'})
  advance(s,2,()=>{if(p.air)said.push(whereText(s,'Leo').slice(0,16))})
  assert.ok(said.length>5)
  assert.ok(!said.includes('You are standing'))
})

test('somebody who is carried is not told to be standing',()=>{
  const s=pair();allow(s)
  command(s,'Leo',{do:'lift resident',who:'Nia'});advance(s,5)
  assert.ok(borne(s.people.Nia))
  assert.match(contactFacts(s,'Nia').join('\n'),/Carried by Leo/)
  assert.doesNotMatch(whereText(s,'Nia'),/^You are standing/)
})

test('the quick turn does not say that a lifted arm hangs at rest',()=>{
  const s=guided(),p=s.people.Nia
  assert.ok(p.hand.y>p.y+1.2)
  assert.doesNotMatch(createQuick(s).facts('Nia',[{text:'Hello.',at:0}]).body,/(?:Both arms hang|Right arm hangs) at rest/)
})

test('a step into the board that moved nothing is not reported as done',()=>{
  const s=atBoard(),p=s.people.Leo,from={x:p.x,z:p.z}
  command(s,'Leo',{do:'body',poses:[{legs:'step forward'}]});advance(s,3)
  assert.ok(Math.hypot(p.x-from.x,p.z-from.z)<.05)
  assert.equal(result(s,'Leo'),'The movement was not complete. My step went 0 of 45 cm, the tray was in the way.')
  s.people.Nia.away=true;p.z=0;snapPose(s,'Leo')
  command(s,'Leo',{do:'body',poses:[{legs:'step back'}]});advance(s,3)
  assert.equal(result(s,'Leo'),'Did the movement, 1 poses.')
})

test('a leg that hits the tray is not reported as lifted',()=>{
  const s=atBoard(),p=s.people.Leo
  command(s,'Leo',{do:'body',poses:[{legs:'lift left',tenths:20}]})
  let hit=''
  advance(s,5,()=>{hit||=p.motor?.left?.legBlock||''})
  assert.equal(hit,'tray')
  assert.equal(result(s,'Leo'),'The movement was not complete. My left leg was stopped by the tray.')
})

test('a crouch asked of somebody who sits is not reported as done',()=>{
  const s=fresh(),p=s.people.Leo
  command(s,'Leo',{do:'sit'});advance(s,12)
  const bend=p.crouch
  let most=0
  command(s,'Leo',{do:'body',poses:[{legs:'crouch'}]});advance(s,3,()=>{most=Math.max(most,Math.abs(p.crouch-bend))})
  assert.ok(most<.02)
  assert.equal(result(s,'Leo'),'The movement was not complete. My legs did not do their part, I am sitting.')
})

// ---------- Told without asking ----------
test('an arm raised by own choice is told while it is up',()=>{
  const s=fresh(),p=s.people.Nia
  command(s,'Nia',{do:'body',poses:[{left_arm:'up',tenths:10}]})
  let text=''
  advance(s,4,()=>{if(high(p,'left')&&p.left.y>p.y+1.9)text||=told(s,'Nia')})
  assert.ok(text,'the arm was up')
  assert.match(text,raised('left'));assert.doesNotMatch(text,raised('right'))
})

test('a pose that went back to rest by itself says so',()=>{
  const s=fresh(),p=s.people.Nia
  command(s,'Nia',{do:'body',poses:[{left_arm:'up'}]});advance(s,4)
  assert.ok(!high(p,'left'))
  assert.equal(result(s,'Nia'),'Did the movement, 1 poses. My left arm is back down.')
})

test('an arm that the other one moved is still told after the touch is forgotten, also after loading',()=>{
  let s=guided()
  for(const load of [false,true]){
    if(load)s=reload(s)
    advance(s,20)
    assert.ok(s.people.Nia.joints.rightShoulder>55)
    assert.match(told(s,'Nia'),armMentioned('right'))
    assert.doesNotMatch(told(s,'Nia'),armMentioned('left'))
  }
})

test('a strongly bent elbow is told on its side',()=>{
  const s=fresh()
  enqueue(s,'Leo',[{op:'pose',joint:'leftElbow',amount:200}]);advance(s,3)
  assert.match(told(s,'Leo'),armMentioned('left'))
  assert.doesNotMatch(told(s,'Leo'),armMentioned('right'))
})

test('a twisted trunk is told with its side',()=>{
  for(const [amount,word] of [[90,'right'],[-90,'left']]){
    const s=fresh(),p=s.people.Leo
    enqueue(s,'Leo',[{op:'pose',joint:'torsoYaw',amount}]);advance(s,3)
    assert.equal(Math.round(Math.abs(p.joints.torsoYaw)),35)
    assert.match(told(s,'Leo'),new RegExp('(?:trunk|torso|chest|upper body|waist)[^.\\n]*(?:'+word+')','i'))
  }
})

test('a head turned by the joints is told like one turned by an expression',()=>{
  const s=fresh(),p=s.people.Leo
  enqueue(s,'Leo',[{op:'gaze',amount:60}]);advance(s,2)
  assert.ok(p.joints.headYaw>30)
  assert.match(told(s,'Leo'),/head[^.\n]*(?:right|turn)/i)
})

test('a crouching body is told as crouching',()=>{
  const s=fresh(),p=s.people.Leo
  command(s,'Leo',{do:'body',poses:[{legs:'crouch',tenths:20}]})
  let text=''
  advance(s,4,()=>{if(p.crouch>.4)text||=told(s,'Leo')})
  assert.ok(text,'the body was down')
  assert.match(text,/crouch|knees bent/i)
})

test('the other one in view is described with the arm that is really up',()=>{
  const s=pair(1.5)
  hold(s,'Leo',{right_arm:'up'})
  const line=peopleLines(s,'Nia').find(t=>t.startsWith('Leo'))
  assert.match(line,/in view/)
  assert.match(line,/hands empty, right arm raised$/)
  s.people.Nia.yaw+=Math.PI;snapPose(s,'Nia')
  assert.doesNotMatch(peopleLines(s,'Nia').find(t=>t.startsWith('Leo')),/arm/)
})

// ---------- Short, silent at rest, and only a description ----------
test('a resting, walking, seated or working body adds no words about its limbs',()=>{
  const s=fresh(),p=s.people.Leo,tail=()=>whereText(s,'Leo').split(/Your hands are empty\.|hand\./).at(-1)
  for(const row of [{do:'walk',forward:1.5},{do:'take',what:'apple'},{do:'drop'},{do:'sit'}]){
    command(s,'Leo',row);advance(s,10,()=>assert.equal(tail(),'',row.do))
  }
  assert.ok(p.seated)
})

test('the limbs never add more than 160 characters, and the line changes nothing in the body',()=>{
  const s=fresh(),p=s.people.Leo
  let most=''
  const angles={Shoulder:[0,40,90,168],ShoulderOut:[0,88],Elbow:[0,120]}
  for(const a of angles.Shoulder)for(const b of angles.ShoulderOut)for(const c of angles.Elbow)for(const turn of [-34,34]){
    p.joints={rightShoulder:a,rightShoulderOut:b,rightElbow:c,leftShoulderOut:88,leftHip:68,leftKnee:76,torsoPitch:-32,torsoYaw:turn,headYaw:-turn,headPitch:-28}
    const before=JSON.stringify(p),text=bodyNow(p)
    assert.equal(JSON.stringify(p),before)
    assert.ok(text.length<=160,text)
    assert.doesNotMatch(text,/\d|NaN|undefined|should|please/)
    if(text.length>most.length)most=text
  }
  assert.ok(most.length>120,most)
})

test('“already so” counts for a lifted arm only when the arm really hangs',()=>{
  const s=guided(),q=createQuick(s)
  assert.equal(q.isSo('Nia',{right_arm:'rest'}),false)
  assert.equal(q.isSo('Nia',{left_arm:'rest'}),true)
})

// ---------- The line of ordered arms ----------
test('the told height of a held hand is the height of the palm',()=>{
  for(const pose of ['up','forward','side','bent']){
    const s=fresh(),p=s.people.Leo,end=order(s,'Leo',{both_arms:pose,tenths:20}),seen={}
    advance(s,4,()=>{
      const at=/now (at \w+ height|above the head)/.exec(whereText(s,'Leo'))?.[1]
      if(at)(seen[at]??=[]).push(palm(p,'right').y-p.y)
    })
    end()
    const bounds={'at hip height':[.5,1.12],'at chest height':[.9,1.45],'at shoulder height':[1.2,1.65],'at head height':[1.4,1.95],'above the head':[1.6,2.3]}
    assert.ok(Object.keys(seen).length,pose)
    for(const [at,list] of Object.entries(seen))
      assert.ok(Math.min(...list)>=bounds[at][0]&&Math.max(...list)<=bounds[at][1],pose+' '+at+' '+Math.min(...list)+' to '+Math.max(...list))
  }
})

test('arms that are on their way never make the line longer than 160 characters',()=>{
  const names=['up','forward','side','bent','on hip','to face','to head','behind back','point ahead','other'],levels=[0,40,80,120,170]
  let longest=''
  for(const r of names)for(const l of names)for(const a of levels)for(const b of levels)for(const press of [false,true]){
    const s=fresh(),p=s.people.Leo
    const arm=(side,name)=>({name,at:0,persist:true,goal:{[side+'Shoulder']:name==='up'?170:90},now:{}})
    p.armsHeld={right:arm('right',r),left:arm('left',l)};p.joints={rightShoulder:a,leftShoulder:b};s.time=12345
    if(press)s.people.Nia.action={op:'contact',to:'Leo',inContact:true,press:{side:'right'}}
    const line=bodyNow(p,{held:armsText(s,'Leo')})
    if(/: asked/.test(line)&&line.length>longest.length)longest=line
  }
  assert.ok(longest.length>100&&longest.length<=160,longest.length+' '+longest)
})

test('somebody who lies on the floor is not seen as sitting',()=>{
  const s=pair(1.5)
  command(s,'Nia',{do:'sit on the ground'});advance(s,6)
  assert.match(focused(s,'Leo','person:Nia'),/Sitting on the ground/)
  command(s,'Nia',{do:'lie down'});advance(s,8)
  assert.ok(s.people.Nia.recline>.9)
  assert.match(focused(s,'Leo','person:Nia'),/Lying on the ground/)
  assert.doesNotMatch(focused(s,'Leo','person:Nia'),/Sitting/)
})

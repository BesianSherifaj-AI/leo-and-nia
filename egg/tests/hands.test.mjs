import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue,halt,owner,snapPose,move,createStage,reviewMove} from '../web/engine.js'
import {surfaces,solids} from '../web/places.js'
import {chestOffset,chestPoint,restPalm,solveHands} from '../web/hands.js'

const dt=1/60,gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const near=(a,b,tol=1e-6)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
const step=(s,frames,check)=>{for(let i=0;i<frames;i++){tick(s,dt);check?.(i)}}
const cue=(at,palm='up')=>({at,palm,fingers:[0,.2,.43,.67,1],spread:.51})
const turn=(yaw,[r,u,f])=>({x:Math.cos(yaw)*r+Math.sin(yaw)*f,y:u,z:Math.sin(yaw)*r-Math.cos(yaw)*f})
const point=(p,[r,u,f])=>{
  const q=turn(p.yaw,[r,u,f])
  return {x:p.x+q.x,y:p.y+1.305-p.crouch+u,z:p.z+q.z}
}

for(const yaw of [0,Math.PI/2])for(const side of ['right','left']){
  const key=side==='right'?'hand':'left',sign=key==='hand'?1:-1
  test(side+' at yaw '+yaw+' reaches with independent curls, turns, retargets and releases',()=>{
    const s=createWorld(true),p=s.people.Leo
    p.yaw=yaw;halt(s,'Leo');step(s,80)
    const rest=p[key],g=cue([.27*sign,.19,.39],'in')
    let previous=rest,top=0
    const measure=()=>{
      const speed=gap(p[key],previous)/dt
      top=Math.max(top,speed);previous=p[key]
      const normal=p.motor[side].normal
      near(Math.hypot(normal.x,normal.y,normal.z),1)
    }
    p.gesture={[side]:g,ease:1}
    step(s,30,measure);assert.ok(gap(p[key],point(p,g.at))>.12)
    step(s,35,measure);near(gap(p[key],point(p,g.at)),0)
    for(const [i,d] of ['thumb','index','middle','ring','pinky'].entries())near(p.motor[side].curl[d],g.fingers[i])
    near(p.motor[side].spread,g.spread)
    near(gap(p.motor[side].normal,turn(yaw,[-sign,0,0])),0)
    g.palm='out';p.gesture.ease=0;step(s,20,measure)
    near(gap(p.motor[side].normal,turn(yaw,[sign,0,0])),0)
    g.at=[sign*.26,.5,.2];g.palm=[0,1,1];step(s,9,measure)
    g.at=[sign*.33,.08,.42];step(s,65,measure)
    near(gap(p[key],point(p,g.at)),0)
    near(gap(p.motor[side].normal,turn(yaw,[0,Math.SQRT1_2,Math.SQRT1_2])),0)
    const at=p[key];g.at[0]=NaN;step(s,15,measure);near(gap(p[key],at),0)
    p.gesture[side]=null;step(s,70,measure);near(gap(p[key],rest),0)
    assert.ok(top>1&&top<=2+1e-7,'Peak speed '+top)
  })
  test(side+' at yaw '+yaw+' stops at the torso and furniture',()=>{
    const s=createWorld(),p=s.people.Leo,t=surfaces.table
    const r=turn(yaw,[sign*.28,0,.22])
    Object.assign(p,{yaw,x:t.x-r.x-(yaw?t.rx:0),z:t.z-r.z+(yaw?0:t.rz),crouch:.19})
    halt(s,'Leo');step(s,80)
    p.gesture={[side]:cue([.28*sign,-.54,.42])}
    step(s,90,()=>{
      const q=p[key]
      assert.ok(Math.abs(q.x-t.x)>=t.rx+.041||Math.abs(q.z-t.z)>=t.rz+.041||q.y>=t.top+.041)
    })
    assert.equal(p.motor[side].blocked,'table')
    assert.ok(p.sense.body.contacts.some(q=>q.other==='table'&&q.part===side+' hand'))
    p.gesture[side]=null;step(s,65)
    p.gesture[side]=cue([0,0,0]);step(s,90)
    assert.equal(p.motor[side].blocked,'torso')
    assert.ok(gap(p[key],point(p,[0,0,0]))>.16)
  })
}

test('a pen stays at the working palm, the other gesture continues and release resumes smoothly',()=>{
  const s=createWorld(),p=s.people.Leo
  p.gesture={right:cue([.3,.3,.4]),left:cue([-.3,.26,.4])}
  enqueue(s,'Leo',[{op:'approach',target:'pen'},{op:'take',target:'pen'},{op:'approach',target:'board'},
    {op:'draw',target:'board',points:[[.42,.33],[.48,.38],[.53,.38]]},{op:'drop'}])
  let previous=p.hand,stroke=false
  step(s,840,()=>{
    const m=p.motor
    if(p.held){
      assert.equal(owner(s,p.held),'Leo');near(gap(p.hand,s.items.pen),0)
      near(m.right.load,.045);assert.equal(m.right.busy,true)
    }
    if(p.action?.op==='draw'){
      assert.equal(m.left.busy,false);near(m.left.curl.pinky,1)
      if(s.lines.length){stroke=true;near(m.right.nib.tip.z,-4.25,.002)}
    }
    if(s.lines.length&&!m.right.busy)assert.ok(gap(p.hand,previous)<=dt*2+1e-6)
    previous=p.hand
  })
  assert.ok(stroke);assert.equal(owner(s,'pen'),null)
  // The cue is relative to the shifted chest after the high reach.
  near(gap(p.hand,chestPoint(p,p.gesture.right.at)),0)
})

test('an explicit overhead raise holds priority, then returns to a gesture',()=>{
  const s=createWorld(true),p=s.people.Leo
  p.gesture={left:cue([-.26,.12,.32]),right:cue([.3,.16,.41])}
  step(s,60);enqueue(s,'Leo',[{op:'raise',target:'left',amount:1.97}])
  let high=0
  step(s,190,()=>{high=Math.max(high,p.left.y);near(gap(p.hand,point(p,p.gesture.right.at)),0)})
  near(high,1.97);near(gap(p.left,point(p,p.gesture.left.at)),0)
})

test('a jump loads before launch and reports landing speed once',()=>{
  const s=createWorld(true),p=s.people.Leo
  enqueue(s,'Leo',[{op:'jump'}])
  step(s,5);assert.ok(p.crouch>.07);near(p.y,0)
  const impacts=[];let launch=0
  step(s,75,()=>{launch=Math.max(launch,p.vy);if(p.motor.landing)impacts.push(p.motor.landing)})
  near(launch,3.95);assert.equal(impacts.length,1);near(impacts[0],3.95,.2)
})

test('walking towards furniture leaves a reaching palm on its near face',()=>{
  const s=createWorld(),p=s.people.Leo,b=solids.piano
  Object.assign(p,{x:-5.6,z:2.6,yaw:0});snapPose(s,'Leo')
  p.gesture={right:cue([.21,-.33,.37],'down')}
  step(s,60);enqueue(s,'Leo',[{op:'walk',amount:.6}])
  step(s,100,()=>{
    if(p.hand.y<b.top+.042)assert.ok(p.hand.z>=b.z+b.rz+.041)
  })
  near(p.z,2);assert.equal(p.motor.right.blocked,'piano')
  near(p.hand.z,b.z+b.rz+.042,.001)
  enqueue(s,'Leo',[{op:'walk',amount:-.6}]);step(s,100)
  assert.equal(p.motor.right.blocked,null)
  near(gap(p.hand,point(p,p.gesture.right.at)),0,.001)
})

test('a prop transfers its measured change of momentum to the contacted body',()=>{
  const s=createWorld(),p=s.people.Leo
  Object.assign(p,{x:0,z:0,yaw:0});snapPose(s,'Leo')
  // Catch the forearm below the elbow of the hanging arm.
  const ball=Object.assign(s.items.ball,{x:.35,y:1.10,z:0,vx:-2,vy:0,vz:0})
  tick(s,dt)
  const hit=p.sense.body.contacts.find(q=>q.part==='body'&&q.other==='ball')
  near(hit.forceN,(ball.vx+2)*.38/dt,.051)
  assert.ok(p.gait.balance.x<0)
  assert.equal(p.motor.right.part,'forearm')
})

test('free arms swing opposite their advancing feet and settle when walking ends',()=>{
  const s=createWorld(true),p=s.people.Leo
  enqueue(s,'Leo',[{op:'walk',amount:2}])
  let arms=0,legs=0,cross=0
  step(s,145,i=>{
    if(i<14||i>=75)return
    const a=p.left.z-p.hand.z,b=p.feet.left.z-p.feet.right.z
    arms+=a*a;legs+=b*b;cross+=a*b
  })
  assert.ok(cross/Math.sqrt(arms*legs)<-.5)
  for(const [sign,q] of [[1,p.hand],[-1,p.left]]){
    near(gap(q,restPalm(p,sign)),0,.002)
    assert.ok(q.y>.77&&q.y<.84&&p.z-q.z>.02&&p.z-q.z<.08)
  }
})

test('chest and world coordinates round trip through torso, balance, advance and fall',()=>{
  const s=createWorld(true),p=s.people.Leo
  Object.assign(p,{x:.24,z:-1.42,y:.18,yaw:1.17,crouch:.28,joints:{torsoPitch:-17,torsoYaw:22}})
  Object.assign(p.motor,{lean:.13,turn:.08,shift:.11,advance:.09,drop:.06,fallRoll:-.31})
  for(const a of [[0,0,0],[-.24,.31,.27],[.34,-.27,-.16]]){
    const b=chestOffset(p,chestPoint(p,a))
    a.forEach((x,i)=>near(b[i],x))
  }
  delete p.motor
  for(const x of Object.values(restPalm(p,-1)))assert.ok(Number.isFinite(x))
})

test('world goals track samples, keep fingers independent and yield to working hands',()=>{
  const s=createWorld(true),p=s.people.Leo
  p.joints={rightShoulder:32}
  p.gesture={right:cue([.37,.08,.23]),left:cue([-.22,.12,.4])}
  const right={x:.32,y:1.29,z:-.36,palm:'down',fingers:[.6,.2,.3,.5,.9],spread:.8,ease:0}
  p.goals={right}
  const h=p.motor.right
  for(let i=0;i<90;i++){
    const prev=p.hand
    right.x=.31+.065*Math.sin(.13*i)
    solveHands(s,'Leo',dt)
    near(h.error,gap(p.hand,right));assert.ok(gap(p.hand,prev)<=dt*2+1e-7)
    if(i>55)near(h.error,0)
  }
  near(h.normal.y,-1,.001);near(h.curl.thumb,.6);near(h.curl.pinky,.9);near(h.spread,.8)
  near(gap(p.left,chestPoint(p,p.gesture.left.at)),0)
  const grip=p.hand={x:.27,y:1.15,z:-.35}
  p.held='pen';solveHands(s,'Leo',dt)
  assert.equal(h.clipped,'working');assert.equal(p.hand,grip);near(h.error,gap(right,grip))
  p.held=null;p.joints={};delete p.goals
  for(let i=0;i<75;i++)solveHands(s,'Leo',dt)
  near(gap(p.hand,chestPoint(p,p.gesture.right.at)),0)
  assert.equal(h.clipped,null);near(h.error,0)
})

test('a world elbow guides a bounded arm, and reports incompatible targets and obstructions',()=>{
  const s=createWorld(true),p=s.people.Leo,h=p.motor.right
  Object.assign(p.motor,{turn:0,lean:0,shift:0,drop:0})
  const run=()=>{for(let i=0;i<80;i++)solveHands(s,'Leo',dt)}
  const shoulder={x:.21,y:1.415,z:0}
  const pole={x:.21+.29*.6,y:1.415-.29*.8,z:0},hand={...pole,z:-.29}
  p.goals={right:hand,rightElbow:pole};run()
  near(h.error,0);near(h.elbowError,0);near(gap(shoulder,p.elbows.right),.29)
  near(gap(p.elbows.right,p.hand),.29)
  p.goals.rightElbow={x:.7,y:1.6,z:-.2};run()
  near(h.error,0);near(h.elbowError,gap(p.goals.rightElbow,p.elbows.right))
  assert.equal(h.clipped,'elbow')
  delete p.goals.rightElbow
  p.goals.right={x:.26,y:2.46,z:-.15};run()
  near(gap(shoulder,p.hand),.58);near(h.error,gap(p.goals.right,p.hand))
  assert.equal(h.clipped,'reach')
  // A reach down from overhead first encounters the head.
  p.goals.right={x:0,y:1.29,z:0};run()
  assert.equal(h.clipped,'head');assert.ok(h.error>.16)
  const safe=p.hand;p.goals.right={x:NaN,y:.95,z:0};run()
  near(gap(p.hand,safe),0);assert.equal(h.clipped,'invalid')
})

test('an elbow can lead without fixing the palm and a free hand braces during a fall',()=>{
  const s=createWorld(true),p=s.people.Leo
  p.goals={leftElbow:{x:-.49,y:1.22,z:-.14}}
  for(let i=0;i<80;i++)solveHands(s,'Leo',dt)
  assert.ok(p.elbows.left.x<-.38&&p.left.y<p.elbows.left.y-.25)
  near(p.motor.left.elbowError,gap(p.goals.leftElbow,p.elbows.left))
  delete p.goals
  Object.assign(p,{ground:true,crouch:.62,fall:{phase:'down'}})
  Object.assign(p.motor,{fall:1,fallSide:.85,fallForward:.53,fallRoll:.357,lean:.54,drop:.247,shift:.051})
  for(let i=0;i<80;i++)solveHands(s,'Leo',dt)
  near(p.hand.y,.042,.004);assert.ok(p.left.y>p.hand.y+.1)
  near(p.motor.right.normal.y,-1);assert.ok(p.motor.right.curl.middle<.08)
  delete p.fall
  Object.assign(p.motor,{fall:0,fallRoll:0,shift:0,lean:.22})
  for(let i=0;i<80;i++)solveHands(s,'Leo',dt)
  near(p.hand.y,.042,.002);near(p.left.y,.042,.002)
})

test('an authored sweep crosses in front of the ribs at limited speed, on either side',()=>{
  for(const [name,side,sign,key] of [['Nia','right',1,'hand'],['Leo','left',-1,'left']]){
    const s=createWorld(),p=s.people[name]
    Object.assign(p,{x:0,z:2.2,yaw:.96});snapPose(s,name)
    const keys=[
      {t:0,values:{torsoYaw:-18*sign,torsoPitch:6,[side]:[-.18*sign,.08,.28],soft:.65}},
      {t:.45,values:{torsoYaw:12*sign,torsoPitch:-2,[side]:[.32*sign,.2,.38],soft:.55}},
      {t:.9,values:{torsoYaw:22*sign,torsoPitch:0,[side]:[.45*sign,.28,.42],soft:.5}}
    ]
    enqueue(s,name,[{op:'move',name:'sweep',keys}])
    let previous=p[key]
    step(s,170,()=>{
      assert.ok(gap(p[key],previous)<=dt*2+1e-7)
      previous=p[key]
      const [x,y,z]=chestOffset(p,p[key])
      assert.ok((x/.211)**2+((y+.39)/.22)**2+(z/.185)**2>=1)
      assert.ok((x/.222)**2+((y+.105)/.302)**2+(z/.191)**2>=1)
      assert.equal(p.motor[side].blocked,null)
    })
    const {report}=reviewMove(s,name)
    assert.ok(report.ok&&report.samples.length===3&&report.maxMiss<.015,report.text)
  }
})

test('stage hold, retarget, inspect and release use the physical hand',()=>{
  const s=createWorld(true),p=s.people.Leo,stage=createStage(s)
  const at={x:.31,y:1.32,z:-.37,palm:'up',spread:.64}
  stage.hold('Leo','right',at);step(s,60)
  near(gap(p.hand,at),0);near(stage.inspect('Leo','right').error,0)
  near(p.motor.right.spread,.64);near(p.motor.right.normal.y,1)
  const high={...at,y:2.46}
  stage.hold('Leo','right',high);step(s,60)
  const status=stage.inspect('Leo','right')
  near(status.error,gap(high,p.hand));assert.equal(status.reason,'reach')
  stage.release('Leo','right');step(s,95)
  assert.equal(stage.inspect('Leo','right').active,false)
  near(gap(p.hand,restPalm(p,1)),0,.002)
})

for(const yaw of [0,Math.PI/2])test('at '+yaw+' the cube stays between two palms through lift, travel, save and drop',()=>{
  let s=createWorld(),p=s.people.Leo
  Object.assign(p,{x:0,z:0,yaw})
  Object.assign(s.people.Nia,{x:-1.7,z:1.6});snapPose(s,'Nia')
  Object.assign(s.items.cube,turn(yaw,[0,.26,.54]))
  snapPose(s,'Leo')
  p.gesture={right:cue([.28,.33,.38]),left:cue([-.28,.25,.35])}
  enqueue(s,'Leo',[{op:'take',target:'cube'},{op:'walk',amount:.55},{op:'turn',amount:90},{op:'drop'}])
  let lift=false,travel=false,released=false
  step(s,80)
  assert.equal(owner(s,'cube'),'Leo')
  s=JSON.parse(JSON.stringify(s));p=s.people.Leo
  let previous={...s.items.cube}
  step(s,210,()=>{
    const b=s.items.cube
    if(p.brace){
      assert.equal(p.held,'cube');assert.equal(p.brace,'left');assert.equal(p.heldLeft,null)
      for(const k of ['x','y','z'])near((p.hand[k]+p.left[k])/2,b[k])
      for(const q of [p.hand,p.left])near(Math.max(Math.abs(q.x-b.x),Math.abs(q.z-b.z)),.26)
      for(const side of ['left','right']){assert.ok(p.motor[side].busy);near(p.motor[side].load,1.4)}
      assert.ok(gap(b,previous)<.04)
      if(b.y>1.12)lift=true
      if(gap(p,{x:0,y:0,z:0})>.5)travel=true
    }else{released=true;assert.equal(owner(s,'cube'),null)}
    previous={...b}
  })
  assert.ok(lift&&travel&&released)
  near(s.items.cube.y,.26)
  assert.match(p.touch,/both hands.*floor/)
})

test('the cube rejects a one-handed lift and a second object, and stops short of another person',()=>{
  const s=createWorld(),p=s.people.Leo
  Object.assign(p,{x:0,z:0,yaw:0});Object.assign(s.items.cube,{x:0,y:.26,z:-.54});snapPose(s,'Leo')
  for(const hand of ['left','right']){
    enqueue(s,'Leo',[{op:'take',target:'cube',hand}]);tick(s,dt)
    assert.equal(owner(s,'cube'),null);assert.match(p.touch,/both hands/)
  }
  enqueue(s,'Leo',[{op:'take',target:'cube'}]);step(s,100)
  assert.equal(p.held,'cube')
  const start={...s.items.cube}
  enqueue(s,'Leo',[{op:'take',target:'apple',hand:'left'}]);tick(s,dt)
  assert.equal(p.heldLeft,null);assert.equal(p.brace,'left')
  Object.assign(s.people.Nia,{x:0,z:-1.5});snapPose(s,'Nia')
  assert.equal(move(s,'Leo',0,-.65),false);near(gap(start,s.items.cube),0)
  assert.match(p.touch,/Blocked by Nia/)
})

test('a gesture survives passing an apple to another resident',()=>{
  const s=createWorld(),p=s.people.Leo,q=s.people.Nia
  p.gesture={right:cue([.31,.3,.38]),left:cue([-.3,.1,.28])}
  enqueue(s,'Leo',[{op:'approach',target:'apple'},{op:'take',target:'apple'},{op:'give',target:'Nia'}])
  let asked=false
  step(s,1050,()=>{
    if(p.offer&&!asked){
      asked=true;enqueue(s,'Nia',[{op:'accept',target:'Leo'}])
    }
    if(p.held)near(gap(s.items.apple,p.hand),0)
    if(q.held)near(gap(s.items.apple,q.hand),0)
  })
  assert.ok(asked);assert.equal(q.held,'apple');near(gap(p.hand,point(p,p.gesture.right.at)),0)
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue,halt,owner,snapPose,move} from '../web/engine.js'
import {surfaces,solids} from '../web/places.js'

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
      if(s.lines.length){stroke=true;near(p.hand.z,-4.1,.002)}
    }
    if(s.lines.length&&!m.right.busy)assert.ok(gap(p.hand,previous)<=dt*2+1e-6)
    previous=p.hand
  })
  assert.ok(stroke);assert.equal(owner(s,'pen'),null)
  near(gap(p.hand,point(p,p.gesture.right.at)),0)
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
  const ball=Object.assign(s.items.ball,{x:.39,y:1.32,z:0,vx:-2,vy:0,vz:0})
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
  near(p.hand.z,p.z-.12,.002);near(p.left.z,p.z-.12,.002)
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

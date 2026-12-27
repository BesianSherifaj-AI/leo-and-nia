import {test} from 'node:test'
import assert from 'node:assert/strict'
import {applyImpulse,createStage,createWorld,enqueue,move,setPosture,snapPose,tick} from '../web/engine.js'
import {feelText,requestRise,stepTouch} from '../web/touch.js'
import {put} from '../web/grid.js'
import {footLevel} from '../web/stride.js'

const name='Leo',dt=1/60
const sample=(s,frames,check)=>{for(let i=0;i<frames;i++){tick(s,dt);check?.(s.people[name],i)}}
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const setup=()=>{
  const s=createWorld(true)
  return {s,p:s.people[name],stage:createStage(s)}
}
const impulse=(s,x,z=0)=>applyImpulse(s,name,{x,y:0,z})

test('pressure follows chosen stance and measured mass, preserving total weight',()=>{
  const {s,p}=setup()
  for(const weight of [-1,1]){
    setPosture(s,name,{weight,lean:0,relax:.72})
    tick(s,1)
    const b=p.sense.body
    const force=side=>b.contacts.find(c=>c.part===side+' foot').forceN
    assert.ok(weight*(force('right')-force('left'))>250)
    assert.ok(Math.abs(force('left')+force('right')-70*9.81)<.11)
    assert.ok(b.margin>0&&weight*(b.com.x-p.x)>.05)
    assert.ok(Math.hypot(b.velocity.x,b.velocity.z)<.001)
    assert.equal(feelText(s,name),'')
  }
  const old=p.sense.body.com
  p.held='cube';p.brace='left'
  p.left.z=p.hand.z=-.65
  stepTouch(s,dt)
  const b=p.sense.body
  assert.ok(b.com.z<old.z-.02)
  const support=b.contacts.filter(c=>c.part.endsWith(' foot')).reduce((a,c)=>a+c.forceN,0)
  assert.ok(Math.abs(support-72.8*9.81)<.11)
})

test('intentional gait leans with travel, unloads the swing and compresses both legs after landing',()=>{
  const {s,p}=setup()
  enqueue(s,name,[{op:'walk',amount:1.4},{op:'jump'}])
  let lean=0,air=false,landed=0,bend=0
  sample(s,192,()=>{
    const b=p.sense.body
    if(b.velocity.z<-.8)lean=Math.max(lean,p.motor.lean)
    if(p.air){
      air=true
      assert.equal(b.margin,null)
      assert.ok(!b.contacts.some(c=>c.part.endsWith(' foot')))
    }
    if(p.motor.landing)landed++
    if(landed)bend=Math.max(bend,p.motor.drop)
    assert.equal(b.balance,'stable')
  })
  assert.ok(lean>.04&&air&&landed===1&&bend>.07)
  assert.ok(p.motor.drop<.01)
})

test('lost footing on a narrow tread gets one tandem step, then a supported stance',()=>{
  const s=createWorld(),p=s.people[name]
  Object.assign(p,{x:0,z:15.25,y:.5,yaw:0})
  put(s,-1,0,30,['stone',0]);snapPose(s,name)
  let attempts=0,prev
  sample(s,120,()=>{
    const a=p.gait.swing
    if(a&&a!==prev)attempts++
    prev=a
    assert.ok(!p.fall)
  })
  assert.equal(attempts,1)
  for(const foot of Object.values(p.feet)){
    assert.equal(foot.support,1)
    assert.equal(foot.y,footLevel(s,p,foot))
  }
  assert.ok(p.sense.body.margin>0)
})

test('the same disturbance is caught when rested and can exceed fatigued leg capacity',()=>{
  for(const rest of [true,false]){
    const {s,p}=setup()
    if(!rest){
      p.crouch=.65
      for(let i=0;i<140;i++)stepTouch(s,.5)
      p.crouch=0
      assert.match(feelText(s,name),/thigh is tiring/)
    }
    impulse(s,109)
    tick(s,dt)
    if(rest){
      assert.equal(p.sense.body.balance,'correcting')
      assert.equal(p.gait.swing.side,'right')
      tick(s,1)
      assert.equal(p.sense.body.balance,'stable')
    }else assert.equal(p.fall.phase,'falling')
  }
})

for(const op of ['stand','getup'])test('a fall stays down until '+op+' is chosen, including after JSON restore',()=>{
  const {s,p}=setup()
  assert.equal(requestRise(p),false)
  assert.equal(impulse(s,185,-80),true)
  sample(s,10,()=>{
    assert.equal(p.sense.body.balance,'lost')
    assert.equal(requestRise(p),false)
    assert.ok(p.feet.left.support||p.feet.right.support)
  })
  const copy=JSON.parse(JSON.stringify(s))
  sample(s,50);sample(copy,50)
  const q=copy.people[name]
  assert.deepEqual(q.fall,p.fall)
  assert.equal(q.motor.fall,1);assert.equal(q.fall.phase,'down')
  assert.ok(q.sense.body.contacts.some(c=>c.part==='hips'&&c.other==='ground'))
  assert.match(feelText(copy,name),/fell/)
  assert.equal(move(copy,name,.2,0),false)
  enqueue(copy,name,[{op:'walk',amount:1}]);tick(copy,1);tick(copy,1)
  assert.ok(q.ground&&q.fall.phase==='down'&&q.z===0)
  enqueue(copy,name,[{op}])
  let rising=false
  sample(copy,120,()=>{
    rising||=q.fall?.phase==='rising'
    assert.ok(q.feet.left.support||q.feet.right.support)
  })
  assert.ok(rising&&!q.fall&&!q.ground&&!q.crouch&&!q.action)
  assert.equal(q.sense.body.balance,'stable')
})

test('world hand goals yield a lean, a catch step or a fall from the moving trunk',()=>{
  for(const [reach,expected] of [[.8,'stable'],[1,'correcting'],[1.5,'down']]){
    const {s,p,stage}=setup()
    stage.hold(name,'rightHand',[.21,1.4,-reach])
    const phases=new Set()
    sample(s,90,()=>phases.add(p.sense.body.balance))
    assert.ok(phases.has(expected))
    if(expected==='stable')assert.equal(phases.size,1)
    if(expected==='correcting')assert.ok(!p.fall&&p.sense.body.margin>0)
    if(expected==='down')assert.equal(p.fall.cause,'overreach')
    stage.release(name,'rightHand')
    tick(s,1)
    assert.equal(!!p.fall,expected==='down')
  }
})

test('live leg goals respect the support leg, ground, step speed and attainable length',()=>{
  const {s,p,stage}=setup()
  stage.hold(name,'rightFoot',[.12,.35,-.50])
  let prev=p.feet.right
  sample(s,55,()=>{
    assert.ok(gap(prev,p.feet.right)<=3.5*dt+.00001)
    assert.equal(p.feet.left.support,1)
    prev=p.feet.right
  })
  assert.ok(stage.inspect(name,'rightFoot').error<.001)
  stage.hold(name,'leftFoot',[-.12,.28,-.3]);tick(s,1)
  assert.equal(p.feet.left.support+p.feet.right.support,1)
  assert.match(stage.inspect(name,'leftFoot').reason,/support/)
  assert.ok(stage.inspect(name,'rightFoot').error<.001)
  stage.release(name)
  tick(s,1)
  stage.hold(name,'rightKnee',[.025,.63,-.29]);tick(s,1)
  assert.ok(stage.inspect(name,'rightKnee').error<.01)
  stage.release(name)
  stage.hold(name,'rightFoot',[.25,-.4,-.25]);tick(s,1)
  assert.ok(p.feet.right.y>=0)
  assert.equal(stage.inspect(name,'rightFoot').reason,'ground')
  stage.hold(name,'rightFoot',[10,12,-4]);tick(s,1)
  assert.ok(stage.inspect(name,'rightFoot').error>10)
  assert.ok(gap(p.feet.right,p.knees.right)<.51)
})

test('isolated ankle keys rock about a fixed heel or ball, then return to the original footprint',()=>{
  const {s,p}=setup(),start=p.feet.right
  for(const degrees of [25,-28,0]){
    p.joints.rightAnkle=degrees
    sample(s,32,()=>{
      const f=p.feet.right,t=Math.min(20,degrees)*Math.PI/180
      assert.equal(f.support,1)
      assert.ok(Math.abs(f.roll-t)<1e-9)
      const advance=f.pivot*(1-Math.cos(t))
      assert.ok(Math.abs(f.x-start.x-Math.sin(f.yaw)*advance)<1e-9)
      assert.ok(Math.abs(f.z-start.z+Math.cos(f.yaw)*advance)<1e-9)
      assert.ok(Math.abs(f.y+f.pivot*Math.sin(t))<1e-9)
    })
  }
  assert.ok(gap(p.feet.right,start)<1e-9)
})

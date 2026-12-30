import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue,halt,move,owner,snapPose} from '../web/engine.js'
import {h} from '../web/item-spec.js'
import {put} from '../web/grid.js'

const advance=(s,t)=>{for(let i=0;i<Math.round(t*60);i++)tick(s,1/60)}
const run=(s,n,a,t=14)=>{enqueue(s,n,a);advance(s,t)}
const gap=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)
const collect=[{op:'approach',target:'apple'},{op:'take',target:'apple'}]

test('an overlapping pair can only step apart, inside or outside',()=>{
  for(const z of [2,9]){
    const s=createWorld(),{Leo:p,Nia:q}=s.people
    Object.assign(s,{open:true,locked:false})
    Object.assign(p,{x:0,z,pass:100});Object.assign(q,{x:.35,z})
    assert.equal(move(s,'Leo',.06,0),false)
    assert.equal(move(s,'Leo',-.06,0),true)
    assert.ok(gap(p,q)>.35)
  }
})

test('opposing trips through the Egg doorway keep their distance and both finish',()=>{
  const s=createWorld(),{Leo:p,Nia:q}=s.people
  Object.assign(s,{open:true,locked:false})
  s.people.You.away=true
  Object.assign(p,{x:0,z:5.8,yaw:Math.PI});Object.assign(q,{x:0,z:8,yaw:0})
  snapPose(s,'Leo');snapPose(s,'Nia')
  enqueue(s,'Leo',[{op:'go',to:{x:0,z:8},near:.19}])
  enqueue(s,'Nia',[{op:'go',to:{x:0,z:5.8},near:.19}])
  let clear=Infinity
  for(let i=0;i<600&&(i===0||p.action||q.action);i++){
    tick(s,1/60)
    clear=Math.min(clear,Math.hypot(p.x-q.x,p.z-q.z))
  }
  assert.ok(clear>=.58-1e-8,'minimum separation '+clear)
  for(const n of ['Leo','Nia']){
    const {x,z,touch,action}=s.people[n]
    assert.ok(s.minds[n].result?.ok,JSON.stringify({n,x,z,touch,action,result:s.minds[n].result}))
  }
})
function flight(s,id,x,y,z,vx,vy,vz){
  return Object.assign(s.items[id],{x,y,z,vx,vy,vz})
}

for(const n of ['Leo','Nia']){
  const peer=n==='Leo'?'Nia':'Leo'
  test(n+' lifts and passes the apple continuously with no teleport or duplicate ownership',()=>{
    let s=createWorld()
    // Start with the apple on the floor, so the pickup needs a full crouch.
    Object.assign(s.items.apple,{x:.6,y:h.apple,z:1.6})
    let prev={...s.items.apple},lowGrip=false,transferred=false,restored=false
    enqueue(s,n,[...collect,{op:'approach',target:peer},{op:'give',target:peer}])
    let accepted=false
    for(let i=0;i<1500;i++){
      tick(s,1/60)
      const p=s.people[n],q=s.people[peer],b=s.items.apple
      const who=owner(s,'apple')
      if(who)assert.ok(gap(b,s.people[who].hand)<1e-6)
      if(who===n&&b.y<.14)lowGrip=true
      assert.ok(gap(prev,b)<.085,'item discontinuity at time '+s.time)
      assert.ok(!p.held||!q.held)
      if(!accepted&&p.offer===peer){
        accepted=true
        assert.ok(Math.abs(gap(p.hand,{...q,y:1.12})-gap(p.hand,{...p,y:1.12}))<.001)
        enqueue(s,peer,[{op:'accept',target:n}])
      }
      if(who===peer&&!transferred){
        transferred=true
        assert.ok(gap(p.hand,q.hand)<.015)
      }
      if(q.action?.lift&&!restored){
        s=JSON.parse(JSON.stringify(s));restored=true
      }
      prev={...b}
    }
    assert.ok(lowGrip&&transferred&&restored)
    assert.equal(s.people[peer].held,'apple')
    assert.equal(s.skills[peer].accept.ok,1)
    assert.equal(s.people[n].offer,null)
  })
  test(n+' withdrawal during reach cancels transfer and keeps original grip',()=>{
    const s=createWorld()
    run(s,n,[...collect,{op:'approach',target:peer},{op:'give',target:peer}])
    run(s,peer,[{op:'accept',target:n}],.3)
    halt(s,n);advance(s,1)
    assert.equal(owner(s,'apple'),n)
    assert.equal(s.people[peer].held,null)
    assert.equal(s.skills[peer].accept.fail,1)
  })
  for(const [target,top] of [['bench',.5],['tray',.72]]){
    test(n+' places on a clear section of the '+target+' inside arm reach',()=>{
      const s=createWorld(),p=s.people[n],b=s.items.apple
      run(s,n,[...collect,{op:'approach',target},{op:'place',target}])
      assert.equal(s.skills[n].place?.ok,1)
      assert.equal(owner(s,'apple'),null)
      assert.ok(Math.abs(b.y-top-h.apple)<.001)
      assert.ok(Math.hypot(b.x-p.x,b.z-p.z)<.91)
      for(const id of ['pen','eraser','spray'])assert.ok(gap(b,s.items[id])>.19)
      const held={...b}
      advance(s,2)
      assert.deepEqual(b,held)
    })
  }
}

test('a fast loose ball rebounds from the board and the bench side instead of passing through',()=>{
  const s=createWorld()
  const ball=flight(s,'ball',.75,1.4,-3.9,0,0,-9)
  tick(s,.05)
  assert.ok(ball.z>=-4.09&&ball.vz>0)
  flight(s,'ball',-3,h.ball,-.7,0,0,-9)
  tick(s,.05)
  assert.ok(ball.z>=-1.005&&ball.vz>0&&ball.y===h.ball)
})

test('a fast ball transfers lateral momentum to a lighter loose apple',()=>{
  const s=createWorld()
  const a=flight(s,'apple',0,h.apple,-1.2,0,0,0)
  const ball=flight(s,'ball',-.45,h.ball,-1.2,9,0,0)
  tick(s,.045)
  assert.ok(a.vx>1&&a.x>0)
  assert.ok(ball.vx<8&&ball.x+h.ball+h.apple-.001<=a.x)
  assert.ok(s.minds.Leo.heard.some(x=>x.what.includes('hit')))
})

test('a loose apple comes to rest on a cube without penetrating it',()=>{
  const s=createWorld(),c=s.items.cube
  const a=flight(s,'apple',c.x,1.45,c.z,0,0,0)
  advance(s,3)
  assert.ok(Math.abs(a.y-2*h.cube-h.apple)<.001&&Math.abs(c.y-h.cube)<.001)
  assert.equal(a.vy,0)
})

test('a ball impacts a resident and the collision is felt and heard',()=>{
  const s=createWorld(),p=s.people.Nia
  const ball=flight(s,'ball',p.x,1,p.z-1,0,0,9)
  tick(s,.15)
  assert.ok(ball.vz<0&&ball.z<p.z)
  assert.equal(p.touch,'ball contact')
  assert.ok(s.minds.Leo.heard.some(x=>x.what==='ball impact'))
  assert.equal(s.minds.Leo.perception.kind,'heard')
  assert.equal(s.minds.Leo.perception.text,'ball impact')
  assert.ok(s.minds.Leo.perception.at>0)
})

test('the shell preserves tangential velocity and the path stops a rolling ball',()=>{
  const s=createWorld();s.open=false
  const b=flight(s,'ball',6.88-h.ball,1,0,8,0,2)
  tick(s,.02)
  assert.ok(b.vx<0&&b.vz>0)
  flight(s,'ball',0,h.ball,8.8,0,0,7)
  tick(s,.2)
  assert.ok(b.z<=9.1&&b.vz<0)
})

test('a long step cannot tunnel through a person or the bench',()=>{
  const s=createWorld(),p=s.people.You
  Object.assign(p,{x:1.35,z:1.5})
  assert.equal(move(s,'You',0,-2),false)
  assert.match(p.touch,/Nia/)
  Object.assign(p,{x:-3,z:0})
  assert.equal(move(s,'You',0,-3),false)
  assert.match(p.touch,/bench/)
})

test('a jump onto the bench lands on the seat, then stepping off resumes gravity',()=>{
  const s=createWorld(),p=s.people.You
  Object.assign(p,{x:-3,z:-.8})
  run(s,'You',[{op:'jump'}],.37)
  assert.ok(move(s,'You',0,-.6))
  advance(s,1)
  assert.equal(p.y,.5)
  assert.ok(move(s,'You',0,.8))
  advance(s,1)
  assert.equal(p.y,0)
})

test('a 192-point path reaches the motor queue without losing its endpoint',()=>{
  const s=createWorld(),points=Array.from({length:192},(_,i)=>[.1+i/240,.45])
  enqueue(s,'Leo',Array.from({length:24},()=>({op:'draw',target:'board',points})))
  assert.equal(s.people.Leo.queue.length,24)
  assert.deepEqual(s.people.Leo.queue[23].points,points)
})
for(const n of ['Leo','Nia']){
  test(n+' lifts the tip between strokes and hits each measured endpoint without jumping',()=>{
    const s=createWorld(),p=s.people[n],pen=s.items.pen
    run(s,n,[{op:'look',target:'tray'},{op:'approach',target:'pen'},{op:'take',target:'pen'},{op:'approach',target:'board'}])
    assert.equal(owner(s,'pen'),n)
    const paths=[[[.15,.9],[.2,.51],[.32,.3]],[[.72,.87],[.815,.65],[.83,.4]]]
    enqueue(s,n,paths.map(points=>({op:'draw',target:'board',points})))
    let prev={...pen},retracted=false
    for(let i=0;i<850;i++){
      const count=s.lines.length
      tick(s,1/60)
      assert.ok(gap(prev,pen)<.09,'pen jumped at '+s.time)
      prev={...pen}
      const tip=p.motor.right.nib?.tip
      if(s.skills[n].draw?.ok===1&&tip?.z> -4.25+.2)retracted=true
      if(count===s.lines.length)continue
      const [u,v,x,y]=s.lines.at(-1)
      assert.ok(Math.hypot(4*(u-x),2*(v-y))<=.05)
      assert.ok(tip&&gap({x:4*(x-.5),y:2.65-y*2,z:-4.25},tip)<.001)
    }
    assert.equal(s.skills[n].draw.ok,2)
    assert.ok(retracted)
    for(const [u,v] of paths.flat())assert.ok(s.lines.some(([, ,x,y])=>Math.hypot((u-x)*4,(v-y)*2)<.001))
  })
}

test('throw winds up with the item attached and releases from the hand',()=>{
  const s=createWorld(),p=s.people.Leo,b=s.items.apple
  run(s,'Leo',collect)
  run(s,'Leo',[{op:'throw',amount:5}],.25)
  assert.ok(p.held==='apple'&&gap(p.hand,b)<.001&&b.y>1.4)
  for(let i=0;i<22&&p.held;i++)tick(s,1/60)
  assert.equal(owner(s,'apple'),null)
  assert.ok(gap(p.hand,b)<.12&&b.vy>2&&Math.hypot(b.vx,b.vz)>4.9)
})

function greetingPair(x,z,d){
  const s=createWorld()
  s.people.You.away=true;s.open=true;s.locked=false
  Object.assign(s.people.Leo,{x,z,yaw:Math.PI})
  Object.assign(s.people.Nia,{x,z:z+d,yaw:0})
  for(const n of ['Leo','Nia'])snapPose(s,n)
  return s
}
function shake(s){
  enqueue(s,'Leo',[{op:'greet',kind:'handshake',to:'Nia'}])
  enqueue(s,'Nia',[{op:'greet',kind:'handshake',to:'Leo'}])
}
for(const door of ['locked','closed'])test('reciprocal handshake stops at the '+door+' Egg door',()=>{
  const s=greetingPair(0,6.29,.97)
  if(door==='locked')s.locked=true
  else s.open=false
  shake(s);advance(s,3)
  for(const n of ['Leo','Nia']){
    assert.equal(s.minds[n].result?.ok,false)
    assert.match(s.minds[n].result.result,/door|ended the handshake/i)
  }
})
test('a solid wall blocks a reciprocal handshake',()=>{
  const s=greetingPair(.2,15.8,1)
  put(s,0,2,32,['brick'])
  shake(s);advance(s,3)
  for(const n of ['Leo','Nia']){
    assert.equal(s.minds[n].result?.ok,false)
    assert.match(s.minds[n].result.result,/wall|ended the handshake/i)
  }
})
test('closing a door through joined hands releases both residents',()=>{
  const s=greetingPair(0,6.29,.97)
  shake(s);advance(s,.8)
  assert.ok(s.people.Leo.action?.joined)
  s.locked=true;advance(s,.1)
  for(const n of ['Leo','Nia']){
    assert.equal(s.minds[n].result?.ok,false)
    assert.equal(s.people[n].motor.right.gripAxis,undefined)
  }
})
for(const distance of [.52,1.12])test('reciprocal handshake corrects a small spacing error at '+distance+' m',()=>{
  const s=greetingPair(0,16,distance),{Leo:p,Nia:q}=s.people
  shake(s);advance(s,5)
  for(const n of ['Leo','Nia'])assert.equal(s.minds[n].result?.ok,true)
  assert.ok(Math.abs(p.z-16)<=.18&&Math.abs(q.z-16-distance)<=.18)
  assert.ok(gap(p,q)>=.645&&gap(p,q)<=1.02)
})
test('an occupied destination yields or gives a bounded response without pacing',()=>{
  const s=greetingPair(0,16,2),{Leo:p,Nia:q}=s.people
  enqueue(s,'Nia',[{op:'hold',amount:10}])
  enqueue(s,'Leo',[{op:'go',to:{x:0,z:18},near:.12}])
  let travelled=0
  for(let i=0;i<600&&(!i||p.action);i++){
    const at={...p}
    advance(s,1/60)
    travelled+=gap(p,at)
    assert.ok(gap(p,q)>=.58)
  }
  assert.ok(travelled<3,'excess distance '+travelled)
  assert.equal(p.action,null)
  assert.deepEqual([q.x,q.z],[0,18])
  const r=s.minds.Leo.result
  if(r?.ok)assert.ok(gap(p,q)<=.72)
  else assert.match(r?.result||'',/the place is taken/i)
})

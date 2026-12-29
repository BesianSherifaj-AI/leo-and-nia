import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,upgrade,tick,enqueue,move,snapPose,halt,reset} from '../web/engine.js'
import {rail,cols,clothSnapshot,clothTopology,stepCloth,newCloth} from '../web/cloth-panel.js'
import {serializeSnapshot} from '../web/snapshot.js'
import {createClothView} from '../web/cloth-view.js'
import {Scene,Vector3,Raycaster} from '../web/vendor/three.module.min.js'

function fixture(x=3.32,pitch=.12,z=-3.4,name='You'){
  const s=createWorld(),p=s.people[name]
  Object.assign(p,{x,z,yaw:0,pitch})
  snapPose(s,name)
  return {s,p,c:s.clothPanel}
}
function use(s,name='You'){
  halt(s,name)
  enqueue(s,name,[{op:'fire',id:name==='You'?null:'cloth',to:''}])
  tick(s,.8)
}
function pull(s,frames,dz=.035){
  for(let i=0;i<frames;i++){
    assert.ok(move(s,'You',0,dz))
    tick(s,1/60)
  }
}
const zAt=(c,i)=>c.pos[3*i+2]

test('palm must reach intact cloth before it can grip, including after an interrupted reach',()=>{
  const distant=fixture(3.32,0,-2)
  use(distant.s)
  assert.equal(distant.c.grip,null)
  const {s,p,c}=fixture()
  enqueue(s,'You',[{op:'fire'}]);tick(s,.16)
  assert.equal(c.grip,null)
  halt(s,'You')
  p.yaw=Math.PI
  use(s)
  assert.equal(c.grip,null)
  assert.deepEqual(c.broken,[])
  p.yaw=0
  p.held='pen'
  enqueue(s,'You',[{op:'fire',id:'cloth'}]);tick(s,.5)
  assert.equal(c.grip,null)
  assert.equal(p.held,'pen')
})

test('short pull moves the gripped node with the palm, then relaxes without tearing',()=>{
  for(const pitch of [-.34,0,.12,.38]){
    const {s,p,c}=fixture(3.32,pitch)
    use(s)
    const i=c.grip.index,before=zAt(c,i)
    pull(s,3)
    assert.ok(zAt(c,i)>before+.085)
    assert.ok(Math.abs(zAt(c,i)-p.hand.z)<.005)
    assert.deepEqual(c.broken,[])
    halt(s,'You')
    enqueue(s,'You',[{op:'drop',hand:'right'}]);tick(s,.5)
    stepCloth(s,3)
    assert.equal(c.grip,null)
    assert.deepEqual(c.broken,[])
    assert.ok(Math.abs(zAt(c,i)-rail.z)<.05)
  }
})

test('different tensile strengths withstand different amounts of the same pull',()=>{
  const result=[]
  for(const strength of [.55,1,2.5]){
    const {s,c}=fixture()
    c.strength=strength
    use(s)
    const counts=[]
    for(let i=1;i<=22;i++){
      pull(s,1)
      if([6,10,22].includes(i))counts.push(c.broken.length>0)
    }
    result.push(counts)
    assert.equal(new Set(c.broken).size,c.broken.length)
  }
  assert.deepEqual(result,[[true,true,true],[false,true,true],[false,false,true]])
})

test('tear locations follow the grip across the hanging panel, with fixed rail pins',()=>{
  const torn=[]
  for(const x of [2.95,3.7]){
    const {s,c}=fixture(x)
    use(s)
    const grip=c.grip.index
    const before=clothTopology(c).indices
    pull(s,18)
    const after=clothTopology(c).indices
    assert.ok(after.length<before.length)
    const remaining=new Set()
    for(let j=0;j<after.length;j+=3)remaining.add(after.slice(j,j+3).join())
    const removed=[]
    for(let j=0;j<before.length;j+=3){
      const triangle=before.slice(j,j+3)
      if(!remaining.has(triangle.join()))removed.push(...triangle)
    }
    // Strain can split the row above the grip, leaving a grasped flap.
    const centre=removed.reduce((sum,i)=>sum+i%cols,0)/removed.length
    assert.ok(Math.abs(centre-grip%cols)<1)
    assert.ok(removed.some(i=>Math.abs(i-grip)<=1||Math.abs(i-grip)===cols))
    assert.deepEqual(c.pos.slice(0,3*cols),newCloth().pos.slice(0,3*cols))
    torn.push(c.broken)
  }
  assert.ok(torn[0].every(i=>!torn[1].includes(i)))
})

test('collision alone deflects fabric at walking speed and tears it at running speed',()=>{
  for(const velocity of [.035,.076]){
    const {s,c}=fixture(3.5)
    pull(s,Math.ceil(1/velocity),-velocity)
    assert.equal(c.grip,null)
    assert.ok(c.pos.some((v,i)=>i%3===2&&v<rail.z-.15))
    assert.equal(c.broken.length>0,velocity>.05)
  }
})

test('two residents share the grip and cannot steal it, teleport releases safely',()=>{
  const {s,c}=fixture(3.32,.12,-3.4,'Leo')
  use(s,'Leo')
  assert.equal(c.grip?.name,'Leo')
  Object.assign(s.people.Nia,{x:3.68,z:-4.28,yaw:Math.PI,pitch:0})
  snapPose(s,'Nia')
  use(s,'Nia')
  assert.equal(c.grip?.name,'Leo')
  assert.match(s.people.Nia.touch,/holding/)
  s.people.Leo.x=0
  snapPose(s,'Leo')
  tick(s,.1)
  assert.equal(c.grip,null)
  assert.deepEqual(c.broken,[])
})

test('stationary grip sleeps, survives a save and wakes on the next pull',()=>{
  const {s,c}=fixture()
  use(s)
  stepCloth(s,5)
  const rev=c.rev
  stepCloth(s,.2)
  assert.equal(c.rev,rev)
  const restored=upgrade(JSON.parse(JSON.stringify(s)))
  tick(restored,.25)
  assert.deepEqual(restored.clothPanel.grip,c.grip)
  pull(restored,18)
  assert.ok(restored.clothPanel.broken.length)
  assert.deepEqual(c.broken,[])
})

test('20 whole-world JSON save and upgrade cycles preserve damage and Verlet state',()=>{
  let {s,c}=fixture()
  use(s)
  pull(s,10)
  assert.ok(c.broken.length)
  const initial=c.broken.slice()
  for(let i=0;i<20;i++){
    const serialized=JSON.stringify(s)
    s=upgrade(JSON.parse(serialized))
    assert.deepEqual(s.clothPanel,c)
    tick(s,1/60)
    c=s.clothPanel
    assert.deepEqual(c.broken.slice(0,initial.length),initial)
    assert.ok([...c.pos,...c.prev].every(Number.isFinite))
    assert.equal(clothTopology(c).indices.length%3,0)
  }
  reset(s,'Minds')
  assert.deepEqual(s.clothPanel.broken.slice(0,initial.length),initial)
  reset(s,'Environment')
  assert.deepEqual(s.clothPanel,newCloth())
})

test('old and malformed states recover, practice room and dormant cloth stay idle',()=>{
  const s=createWorld({practiceRoom:true})
  tick(s,.1)
  assert.equal(s.clothPanel,undefined)
  const world=createWorld()
  delete world.clothPanel
  upgrade(world)
  assert.deepEqual(world.clothPanel,newCloth())
  world.clothPanel.pos[10]=NaN
  upgrade(world)
  assert.deepEqual(world.clothPanel,newCloth())
  stepCloth(world,5)
  const rev=world.clothPanel.rev
  stepCloth(world,1)
  assert.equal(world.clothPanel.rev,rev)
})

test('independent scene meshes and compact broadcast show the same physical opening from both sides',()=>{
  const {s,c}=fixture()
  const resources=[],keep=o=>{resources.push(o);return o}
  const front=createClothView(new Scene(),keep),back=createClothView(new Scene(),keep)
  const hits=(view,side,x,y)=>new Raycaster(new Vector3(x,y,rail.z+side*2),new Vector3(0,0,-side)).intersectObject(view.mesh).length
  front.update(c);back.update(clothSnapshot(c))
  const total=front.mesh.geometry.drawRange.count
  assert.ok(hits(front,1,rail.x,1.4)&&hits(back,-1,rail.x,1.4))
  use(s);pull(s,18)
  stepCloth(s,3)
  const before=JSON.stringify(c)
  const packet=JSON.parse(serializeSnapshot(clothSnapshot(c)))
  assert.deepEqual(Object.keys(packet).sort(),['broken','pos','rev'])
  front.update(c);back.update(packet)
  const a=front.mesh.geometry,b=back.mesh.geometry
  assert.notEqual(a,b)
  assert.ok(a.drawRange.count<total)
  assert.deepEqual(a.drawRange,b.drawRange)
  assert.deepEqual(a.index.array,b.index.array)
  assert.ok(a.attributes.position.array.every((x,i)=>Math.abs(x-b.attributes.position.array[i])<.0001))
  assert.ok(a.attributes.normal.array.every(Number.isFinite))
  let through=0
  for(let x=3.3;x<3.7;x+=.02)for(let y=1.18;y<1.58;y+=.02)
    if(!hits(front,1,x,y)&&!hits(back,-1,x,y))through++
  assert.ok(through>5)
  assert.equal(JSON.stringify(c),before)
  front.update(null)
  assert.equal(front.mesh.parent.visible,false)
  for(const r of resources)r.dispose()
})

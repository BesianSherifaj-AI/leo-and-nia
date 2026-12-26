// No renderer or saved state. Check the director against independent Three.js mesh hits.
import test from 'node:test'
import assert from 'node:assert/strict'
import {BoxGeometry,DoubleSide,Euler,Mesh,MeshBasicMaterial,PerspectiveCamera,Raycaster,Vector3} from '../web/vendor/three.module.min.js'
import {barred,createDirector,hidden,lensOf} from '../web/director.js'
import {body,protectedAreas} from '../web/framing.js'
import {fixture} from './lab/film-state.mjs'
import {boardSpots,gallerySlots,lots} from '../web/places.js'

function box(x,y,z,w,h,d,yaw=0){
  const m=new Mesh(new BoxGeometry(w,h,d),new MeshBasicMaterial({side:DoubleSide}))
  m.position.set(x,y,z);m.rotation.y=yaw;m.updateMatrixWorld()
  return m
}
const board=box(0,1.65,-4.49,4.32,2.34,.26)
function hits(pos,p,objects){
  const r=new Euler((p.joints?.torsoPitch||0)*Math.PI/180,-p.yaw-(p.joints?.torsoYaw||0)*Math.PI/180,0,'YXZ')
  const hip=new Vector3(p.x,p.y+.925-(p.crouch||0),p.z)
  return [[0,.675,.08],[-.196,.462,0],[.196,.462,0]].map(v=>{
    const d=new Vector3(...v).applyEuler(r).add(hip).sub(pos)
    return new Raycaster(pos,d.clone().normalize(),0,d.length()).intersectObjects(objects).length>0
  })
}
function start(t,x,z,kind='watch'){
  t.mock.method(Math,'random',()=>.5)
  const p={x,y:0,z,yaw:Math.PI-.3},s={people:{Leo:p},minds:{Leo:{doing:{kind}}}}
  const d=createDirector()
  function frame(){
    let result
    assert.equal(d.update(s,.05,shot=>result=shot,Vector3),'Live')
    return result
  }
  frame();d.next() // Leave the establishing shot.
  return {s,p,frame,d}
}
const clear=[false,false,false]
for(const sign of [-1,1])test('board edge hides only the '+(sign>0?'left':'right')+' shoulder',t=>{
  const {p,frame}=start(t,sign*2.26,-3.25)
  const old=frame().pos
  p.z=-5.03;p.yaw=0
  assert.deepEqual(hits(old,p,[board]),[false,sign>0,sign<0])
  assert.deepEqual(hits(frame().pos,p,[board]),clear)
})
test('a new rug block obscures just the face during a shot',t=>{
  const {p,s,frame}=start(t,-3.22,1.6)
  const old=frame().pos,block=box(-3.22,1.56,2.02,.24,.24,.24)
  p.yaw=0;s.plot={done:1,cells:[[4,6,0]]}
  assert.deepEqual(hits(old,p,[block]),[true,false,false])
  assert.deepEqual(hits(frame().pos,p,[block]),clear)
})
test('a fixed drawing angle cannot see through the board',t=>{
  const {p,frame}=start(t,.3,-5.22,'draw')
  const {pos}=frame()
  assert.ok(pos.z<-4.62)
  assert.deepEqual(hits(pos,p,[board]),clear)
})
test('a seated resident stays visible over or around furniture',t=>{
  const {p,frame}=start(t,4.97,.35)
  const machine=box(5.95,.75,1.25,.8,1.5,1)
  p.seated=true;p.crouch=.4;p.joints={torsoPitch:8,torsoYaw:23}
  assert.equal(hidden({},[5.9,1.72,3],[5.9,1.02,.3]),true)
  assert.equal(hidden({},[5.9,2,3],[5.9,1.9,.3]),false)
  for(let i=0;i<100;i++){
    p.x=4.97+i*.011
    assert.deepEqual(hits(frame().pos,p,[machine]),clear)
  }
})
test('exterior shots avoid the shell, angled garden board and a newly built wall',t=>{
  assert.ok(barred({},[10,1,0],[-10,1,0]))
  assert.ok(barred({blocks:{'30,3,23':['wood']}},[15.49,1.6,12.01],[15.51,1.6,11.5]))
  const b=boardSpots[1],c=Math.cos(b.yaw),u=Math.sin(b.yaw)
  const panel=box(b.x+.39*u,1.65,b.z-.39*c,4.32,2.34,.26,-b.yaw)
  const {p,s,frame,d}=start(t,15.25,11,'site')
  const old=frame().pos,wall=box(15.25,2,12.25,2.5,4,.5)
  s.blocks={}
  for(let x=28;x<=32;x++)for(let y=0;y<8;y++)s.blocks[[x,y,24]]=['wood']
  assert.deepEqual(hits(old,p,[wall]),[true,true,true])
  assert.deepEqual(hits(frame().pos,p,[wall]),clear)
  Object.assign(p,{x:b.x-.45*u,z:b.z+.45*c,yaw:b.yaw})
  for(let i=0;i<40;i++){
    d.next();p.yaw+=.16
    assert.deepEqual(hits(frame().pos,p,[panel]),clear)
  }
})
test('the gallery is seen from beside the board, including the two inner frames',t=>{
  const {s,frame}=start(t,0,0)
  for(let slot=0;slot<gallerySlots.length;slot++){
    s.gallery=[{slot}];s.events=[{kind:'gallery',id:slot+1}]
    let shot
    for(let j=0;j<46;j++)shot=frame()
    const {pos,target}=shot,{x,z}=gallerySlots[slot]
    assert.equal(target.x,x);assert.equal(target.z,z)
    const d=target.clone().sub(pos)
    assert.equal(new Raycaster(pos,d.clone().normalize(),0,d.length()).intersectObject(board).length,0)
  }
})
test('a thin rotated wall and a finished building block exterior rays',()=>{
  const forms=[{shape:'box',x:14,y:1.5,z:12,w:3,h:3,d:.015,turn:35}]
  assert.ok(barred({forms},[14,1,11],[14,1,13]))
  assert.ok(!barred({forms},[14,4,11],[14,4,13]))
  const {x,z,yaw}=lots[0],c=Math.cos(yaw+Math.PI),u=Math.sin(yaw+Math.PI)
  const at=v=>[x+.372*c+v*u,1,z-.372*u+v*c]
  assert.ok(!barred({},at(-1),at(1)))
  assert.ok(barred({world:[{lot:0,cells:[[5,1,5]]}]},at(-1),at(1)))
})

function frameAt(d,s,dt=1/60){
  let v
  assert.equal(d.update(s,dt,a=>v=a,Vector3),'Live')
  return v
}

test('the view is read only, film lenses respect working distance and focus can be disabled',()=>{
  const s=fixture('talk')(0),copy=structuredClone(s),d=createDirector({focus:'off'})
  const first=frameAt(d,s)
  assert.equal(first.type,'two')
  d.next()
  const v=frameAt(d,s)
  assert.equal(v.type,'close')
  assert.equal(v.blur,0);assert.ok(v.focus>=1.2)
  assert.ok(v.mm>=70&&v.mm<=85)
  assert.ok(v.pos.distanceTo(new Vector3(...body(s,v.subject).eye))>=1.2)
  const cam=new PerspectiveCamera(v.fov,16/9,.04,320)
  cam.position.copy(v.pos);cam.lookAt(v.target);cam.updateMatrixWorld()
  const pt=new Vector3(...body(s,v.subject).eye).project(cam)
  assert.ok(pt.y>.18&&pt.y<.43)
  assert.deepEqual(s,copy)
})

test('stay on the same side, react in a gap and leave a beginning gesture intact',()=>{
  const d=createDirector(),step=fixture('talk')
  let last,side,react=false,at=0
  for(let i=0;i<1800;i++){
    const t=i/60,s=step(t),c=s.caption
    if(t>=5.2&&t<5.8)s.people.Leo.gesture={kind:'wave',at:5.2}
    const v=frameAt(d,s),sign=Math.sign(1.74*v.pos.z-.21*(v.pos.x+.87))
    assert.equal(sign,side??sign);side=sign
    if(v.cut!==last){
      if(last)assert.ok(t-at>=2.5)
      if(c)assert.ok(!c.words.some(w=>w.start<c.elapsed&&c.elapsed<w.end))
      assert.ok(t<5.2||t>5.7)
      if(c&&c.who!==v.subject&&c.seconds-c.elapsed>=.3&&c.seconds-c.elapsed<=.8)react=true
      at=t;last=v.cut
    }
  }
  assert.ok(react)
})

test('public state yields real screen, keyboard, artwork, nozzle and crane coverage',()=>{
  for(const [k,need] of Object.entries({computer:['screen','keys'],draw:['paper','hands'],print:['nozzle','layers'],music:['keys','above'],build:['crane','wide'],group:['group']})){
    const d=createDirector(),step=fixture(k),found=new Set()
    for(let i=0;i<1250;i++){
      const v=frameAt(d,step(i*.05),.05)
      assert.ok(v.mm>=24&&v.mm<=85);found.add(v.type)
    }
    for(const name of need)assert.ok(found.has(name),k+' missing '+name)
  }
})
test('camera focus moves between people without snapping and protected areas follow seated eyes',()=>{
  const s=fixture('talk')(0),d=createDirector(),v=frameAt(d,s)
  assert.equal(v.blur,1)
  s.caption.who='Nia'
  const start=frameAt(d,s)
  assert.equal(start.focus,v.focus)
  let end
  for(let i=0;i<60;i++)end=frameAt(d,s)
  assert.ok(Math.abs(start.focus-end.focus)>.001)
  const seated=fixture('computer')(0)
  const areas=protectedAreas(seated,(x,y)=>({x:.5,y:1-y/2}))
  assert.ok(areas.length===3&&areas[0][1]<.39&&areas[0][3]>.39)
  assert.deepEqual(protectedAreas(seated,()=>null),[])
})
test('styles change hold times and only a live stargazer borrows the telescope',()=>{
  const step=fixture('build')
  function untilCut(style){
    const d=createDirector({style})
    for(let i=0;i<300;i++)if(frameAt(d,step(i*.05),.05).cut>1)return i
  }
  assert.ok(untilCut('calm')>untilCut('lively'))
  const s={time:2,minds:{Nia:{doing:{kind:'stargaze'}}},scope:{at:1,by:'Nia'}}
  assert.equal(lensOf(s,'Live','Nia'),'Scope')
  assert.equal(lensOf(s,'Leo','Nia'),'Leo')
  assert.equal(lensOf({},'Scope'),'Orbit')
})

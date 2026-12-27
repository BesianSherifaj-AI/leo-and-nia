import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3,PerspectiveCamera} from '../web/vendor/three.module.min.js'
import {body,eyesClear,hidden,protectedAreas,side} from '../web/framing.js'
import {createDirector} from '../web/director.js'
import {stirPot} from '../web/motion/stir.js'
import {activity} from './lab/movement-live.mjs'
import {streamWorld} from './lab/stream-world.mjs'

test('one blocked eye rejects a shot even though the centre ray clears the block',()=>{
  const s={people:{Leo:{x:.01,y:0,z:1.6,yaw:0}},blocks:{'-1,3,1':['wood']}}
  const b=body(s,'Leo'),lens=[.01,1.57,-.65]
  assert.equal(hidden(s,lens,b.eye),false)
  assert.deepEqual(b.eyes.map(e=>hidden(s,lens,e)),[true,false])
  assert.equal(eyesClear(s,b,lens),false)
  delete s.blocks['-1,3,1']
  assert.ok(eyesClear(s,b,lens))
})

test('the projected crown and hands remain protected at a steep lens angle',()=>{
  const a=activity('cook')
  a.step(125)
  const b=body(a.s,a.n),camera=new PerspectiveCamera(46,16/9,.03,300)
  camera.position.set(b.eye[0],3.5,b.eye[2]-.1)
  camera.lookAt(...b.eye);camera.updateMatrixWorld()
  function project(...pt){
    const p=new Vector3(...pt).project(camera)
    return {x:(1+p.x)/2,y:(1-p.y)/2}
  }
  const areas=protectedAreas(a.s,project,16/9)
  for(const p of [b.points[6],b.eye,b.left,b.hand]){
    const {x,y}=project(...p)
    assert.ok(areas.some(([l,t,r,d])=>x>l&&x<r&&y>t&&y<d))
  }
})

test('kitchen, desk and piano face views are low and clear',()=>{
  for(const k of ['cook','computer','piano','drums']){
    const a=activity(k),d=createDirector({focus:false,aspect:16/9})
    a.step(140)
    for(let i=0;i<60;i++){
      a.step(2)
      let shot
      d.update(a.s,1/30,v=>shot=v,Vector3)
      assert.ok(shot?.cast.includes(a.n),k)
      const delta=shot.pos.clone().sub(shot.target)
      assert.ok(shot.pos.y<=1.65&&Math.asin(delta.y/delta.length())<12*Math.PI/180,k)
      assert.ok(shot.mm>=35&&shot.mm<=70,k)
      assert.ok(eyesClear(a.s,body(a.s,a.n),shot.pos.toArray()),k)
    }
  }
})

test('the two-shot and reverses hold the conversation line for five seconds per cut',()=>{
  const {s,step}=streamWorld(),d=createDirector({focus:false,aspect:16/9})
  const seen=new Set()
  let last,at,sign
  for(let i=0;i<30*26;i++){
    step()
    let v
    d.update(s,1/30,shot=>v=shot,Vector3)
    const current=Math.sign(side(s.people.Leo,s.people.Nia,v.pos.toArray()))
    sign??=current
    assert.equal(current,sign)
    if(last!==v.cut){
      if(last)assert.ok(i-at>=150)
      at=i;last=v.cut;seen.add(v.type)
    }
  }
  assert.ok(seen.has('two')&&seen.has('reverse'))
})

test('the kitchen exchange includes both faces and then the cook and pot',()=>{
  const {s,step}=streamWorld('evening'),d=createDirector({focus:false,aspect:16/9})
  for(let i=1;i<=480;i++){
    step()
    let v
    d.update(s,1/30,shot=>v=shot,Vector3)
    assert.ok(v?.cast.length)
    if(i===240)assert.equal(v.subject,'Nia')
    if(i!==120&&i!==480)continue
    if(i===120)assert.deepEqual(new Set(v.cast),new Set(['Leo','Nia']))
    else assert.equal(v.subject,'Leo')
    for(const n of v.cast)assert.ok(eyesClear(s,body(s,n),v.pos.toArray()))
    const cam=new PerspectiveCamera(v.fov,16/9,.04,320)
    cam.position.copy(v.pos);cam.lookAt(v.target);cam.updateMatrixWorld()
    const hand=s.people.Leo.hand
    const q=new Vector3(hand.x,hand.y,hand.z).project(cam)
    assert.ok(Math.max(Math.abs(q.x),Math.abs(q.y))<1)
    if(i===480){
      const rim=new Vector3(stirPot.x,stirPot.y+.11,stirPot.z).project(cam)
      assert.ok(Math.max(Math.abs(rim.x),Math.abs(rim.y))<1)
    }
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Scene,Vector3} from '../web/vendor/three.module.min.js'
import {stageCamera,stageShot} from '../web/stagecast.js'
import {createStageView} from '../web/stageview.js'

const person=(x,z=9.18)=>({x,y:0,z,feet:{left:{x:x-.13,y:0,z},right:{x:x+.13,y:0,z}}})
const state=()=>({
  time:0,people:{Leo:person(-.59),Nia:person(.59)},
  stage:{active:true,camera:'orbit',people:{Leo:{on:true},Nia:{on:true}},chat:{}}
})
function lens(s,aspect,mode,graphics=true){
  const shot=stageShot(s,aspect,mode,graphics)
  assert.equal(shot.kind,'Stage')
  // Mirror the Live camera's portrait adjustment in scene.view.
  const c=new PerspectiveCamera(shot.fov*(aspect<1?1.45:1),aspect,shot.near,320)
  c.position.copy(shot.pos);c.lookAt(shot.target);c.updateMatrixWorld()
  return {shot,project:(x,y,z)=>new Vector3(x,y,z).project(c)}
}

test('only the automatic director and explicit stage links follow the show',()=>{
  const s=state()
  for(const cam of ['auto','stage'])assert.equal(stageCamera(s,cam),'orbit')
  for(const mode of ['full','close','orbit'])assert.equal(stageCamera(s,'stage-'+mode),mode)
  for(const cam of ['Leo','wide','stage-other'])assert.equal(stageCamera(s,cam),null)
  s.stage.active=false
  for(const cam of ['auto','stage','stage-close'])assert.equal(stageCamera(s,cam),null)
  assert.equal(stageCamera({},'auto'),null)
})

test('full and orbit clear the rails and fit both bodies at the centre and rim',()=>{
  const s=state()
  for(const aspect of [16/9,9/16])for(const mode of ['full','orbit']){
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6
      s.people.Leo=person(1.18*Math.cos(a),9.18+1.18*Math.sin(a))
      s.people.Nia=person(-s.people.Leo.x,18.36-s.people.Leo.z)
      for(s.time of [0,10,30]){
        const {shot,project}=lens(s,aspect,mode)
        assert.ok(Math.abs(shot.pos.x)<1.5&&shot.pos.z>10.95)
        for(const p of Object.values(s.people)){
          for(const dx of [-.28,.28])for(const dz of [-.22,.22])for(const y of [0,1.86]){
            const q=project(p.x+dx,y,p.z+dz)
            assert.ok(Math.abs(q.x)<(aspect>1?.52:.93))
            assert.ok(q.y<(aspect>1?.9:.65)&&q.y>(aspect>1?-.75:-.51))
            assert.ok(q.z>-1&&q.z<1)
            // A hypothetical opaque wall just beyond the reserved terrace.
            if(shot.pos.z>12){
              const ray=new Vector3(p.x+dx,y,p.z+dz)
              ray.lerp(shot.pos,(12-ray.z)/(shot.pos.z-ray.z))
              assert.ok(project(ray.x,ray.y,ray.z).z< -1)
            }
          }
        }
        for(let t=0;t<6.28;t+=.2)assert.ok(project(1.55*Math.sin(t),0,9.18+1.55*Math.cos(t)).z> -1)
      }
    }
  }
})

test('camera follows the resolved hand, jump and body scale without changing the snapshot',()=>{
  const s=state()
  s.people.Nia.y=.4;s.cast={Nia:{look:{size:1.2}}}
  s.people.Nia.hand={x:1.53,y:2.8,z:9.33}
  const before=structuredClone(s)
  for(const aspect of [16/9,9/16]){
    const {project}=lens(s,aspect,'full',{top:.26,bottom:.36,caption:.19})
    const hand=project(1.53,2.8,9.33)
    assert.ok(hand.x<(aspect<1?.95:.52))
    assert.ok(hand.y<(aspect<1?.48:.88))
    assert.ok(project(.59,.4+1.86*1.2,9.18).y<.9)
  }
  assert.deepEqual(s,before)
})

test('close-up frames the addressed face or current speaker and ignores an absent person',()=>{
  const s=state()
  s.caption={until:4,who:'Leo'};s.stage.chat.current={who:'Nia'}
  for(const aspect of [16/9,9/16]){
    const {shot,project}=lens(s,aspect,'close')
    assert.equal(shot.target.x,.59)
    assert.ok(Math.abs(project(.59,1.61,9.2).y)<.54)
    assert.ok(project(.59,0,9.18).y< -1)
    assert.ok(project(-.21,1.32,9.18).x< -1)
  }
  s.people.Nia.away=true
  assert.equal(stageShot(s,16/9,'close').target.x,-.59)
  s.people.Leo.away=true
  assert.equal(stageShot(s,16/9,'close').target.z,9.18)
})

test('close-up preserves headroom on a crouch and a jump across the allowed sizes',()=>{
  const s=state()
  for(const size of [.7,1,1.2])for(const crouch of [0,.8])for(const aspect of [9/16,16/9]){
    s.cast={Leo:{look:{size}}}
    const y=crouch?0:.48
    Object.assign(s.people.Leo,{y,crouch,yaw:Math.PI})
    const {project,shot}=lens(s,aspect,'close')
    const z=9.18-(crouch?.194*size:0)
    const eye=y+(1.6-crouch)*size
    assert.ok(Math.abs(shot.pos.y-eye)<.06)
    for(const h of [1.45,1.83]){
      const q=project(-.59,y+(h-crouch)*size,z)
      assert.ok(q.y>-.58&&q.y<.89&&Math.abs(q.z)<1)
    }
  }
})

test('the orbit follows simulation time and cannot move during a pause',()=>{
  const s=state(),a=stageShot(s,9/16)
  s.time+=8
  const b=stageShot(s,9/16)
  assert.ok(Math.abs(a.pos.x-b.pos.x)>1)
  s.paused=true
  assert.deepEqual(stageShot(s,9/16),b)
})

test('terrace resources are lazy, reusable, bounded and released',t=>{
  // The browser checks the paintings. Here only resource and mesh behaviour
  // matter, so a canvas stub keeps the check runnable with stock Node.
  const old=globalThis.document
  t.after(()=>{if(old)globalThis.document=old;else delete globalThis.document})
  const pen=new Proxy({},{get:()=>()=>({addColorStop(){}})})
  globalThis.document={createElement:()=>({getContext:()=>pen})}
  const scene=new Scene(),view=createStageView(scene),camera={position:{y:1.4,z:14}}
  const s=state()
  view.update({},camera,false,false);view.update(s,camera,false,true)
  assert.equal(scene.children.length,0)
  s.stage.beat=true;s.stage.bpm=120
  view.update(s,camera,true,false)
  for(let i=0;i<300&&!view.ready();i++)view.update(s,camera,true,false)
  assert.equal(view.ready(),true)
  const root=scene.children[0],meshes=root.children.filter(m=>m.isMesh)
  assert.ok(meshes.length<=6)
  const triangles=meshes.reduce((sum,m)=>sum+(m.geometry.index||m.geometry.attributes.position).count*(m.count||1)/3,0)
  assert.ok(triangles<=1100)
  assert.equal(meshes.find(m=>m.isInstancedMesh).count,4)
  const screen=meshes.find(m=>m.material.map?.image.width===2048)
  const original=screen.material.map
  const rim=meshes.find(m=>m.material.color.getHex()===0x342c27)
  const peak=rim.material.emissive.r
  assert.ok(Math.abs(peak-2.28)<1e-6)
  s.time=.25
  view.update(s,camera,true,false)
  assert.ok(Math.abs(peak-rim.material.emissive.r-1.3)<1e-6)
  assert.equal(screen.material.map,original)
  s.stage.backdrop='tide'
  let disposed=false
  original.addEventListener('dispose',()=>disposed=true)
  view.update(s,camera,true,false)
  for(let i=0;i<300&&!view.ready();i++)view.update(s,camera,true,false)
  assert.equal(view.ready(),true)
  assert.ok(disposed);assert.notEqual(screen.material.map,original)
  s.stage.backdrop='open';view.update(s,camera,true,false)
  assert.equal(screen.visible,false)
  s.stage.active=false;view.update(s,camera,false,false)
  assert.equal(root.visible,false)
  view.dispose();assert.equal(scene.children.length,0)
  const eyes=createStageView(scene,true)
  s.stage.active=true;s.stage.backdrop='dusk'
  eyes.update(s,camera,false,false)
  for(let i=0;i<300&&!eyes.ready();i++)eyes.update(s,camera,false,false)
  assert.equal(eyes.ready(),true)
  for(const m of scene.children[0].children){
    const map=m.material?.map
    if(map)assert.ok(Math.max(map.image.width,map.image.height)<=512)
  }
  eyes.dispose()
})

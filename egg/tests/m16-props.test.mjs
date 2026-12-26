import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {handheld,readingAndWater,regulationHoop,counters,dressFlag,picnicBasket} from '../web/accessories.js'
import {cropGeometry,cropStage} from '../web/crops.js'
import {seeds,hoop,surfaces} from '../web/places.js'
import {width,h,depth} from '../web/item-spec.js'
const keep=x=>x
const size=o=>new T.Box3().setFromObject(o).getSize(new T.Vector3())
const check=o=>o.traverse(m=>{
  if(!m.isMesh)return
  const g=m.geometry
  assert.ok(g.attributes.position.count)
  for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite))
  if(m.material.vertexColors)assert.equal(g.attributes.color.count,g.attributes.position.count)
})

test('portable props preserve their rest envelope, paint targets and drawing axis',()=>{
  for(const id of ['pen','pen2','pen3','eraser','eraser2','spray','block']){
    const g=new T.Group(),surface=new T.Mesh(),o={g,surface}
    g.add(surface);handheld({[id]:o},keep)
    assert.ok(g.children.includes(o.surface));assert.ok(o.surface.material.vertexColors);check(g)
    if(id.startsWith('pen')){
      const bounds=new T.Box3().setFromObject(g)
      assert.ok(Math.abs(bounds.min.y+.06)<.00001)
      g.rotation.z=Math.PI/2
    }
    const d=size(g)
    for(const [j,r] of [width[id],h[id],depth[id]].entries())assert.ok(Math.abs(d.getComponent(j)-2*r)<.003,id)
  }
})
test('the regulation rim and rope are attached, and the table pieces rest on the cloth',()=>{
  const ring=new T.Group(),net=regulationHoop(ring,keep,hoop.r)
  check(ring);assert.equal(net.parent,ring);assert.ok(size(net).y>.38)
  for(const o of counters(keep)){
    check(o)
    assert.ok(Math.abs(.775+new T.Box3().setFromObject(o).min.y-.7625)<.001)
  }
  const can=new T.Group(),book=new T.Group()
  readingAndWater(can,book,keep);check(can);check(book)
  assert.ok(Math.abs(size(book).x-.3)<.002)
})
test('growth has four visible stages for all seeds and remains deterministic',()=>{
  assert.deepEqual([0,.33,.63,1].map(cropStage),[0,1,2,3])
  for(const seed of seeds){
    const stages=[0,.33,.63,1].map(t=>cropGeometry(seed,t))
    for(const g of stages){
      assert.ok(g.index.count/3<25000,seed)
      for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite),seed)
    }
    assert.ok(stages[0].index.count<stages[3].index.count,seed)
    assert.deepEqual(stages[3].attributes.position.array,cropGeometry(seed).attributes.position.array)
  }
})
test('flag remains on its pole in different winds',()=>{
  const site=new T.Group(),pole=new T.Group()
  site.add(pole);pole.add(new T.Mesh(new T.CylinderGeometry(.028,.035,2.1,8)),new T.Mesh(new T.PlaneGeometry(.92,.56,14,4)))
  const update=dressFlag(site,keep),banner=pole.children.at(-1)
  for(const t of [0,1,22]){
    update(t);check(site)
    assert.ok(size(banner).z>.07);assert.ok(size(banner).x<.92)
  }
})

test('the picnic set fits underneath the existing bench and clear of its central stretcher',()=>{
  const b=surfaces.bench,group=picnicBasket(new T.Group(),keep,b)
  const bounds=new T.Box3().setFromObject(group)
  check(group)
  assert.ok(bounds.min.y>=0&&bounds.max.y<b.top-.069)
  assert.ok(bounds.max.z<b.z+b.rz&&bounds.min.z>b.z+.041)
  assert.ok(bounds.min.x>b.x-.65&&bounds.max.x<b.x+.65)
})

test('food and robot detail install once, stay local and do not alter world data',async()=>{
  const {personalDetails}=await import('../web/accessories.js')
  const {gadgets}=await import('../web/kits.js')
  const {checkThing}=await import('../web/things.js')
  const toy={...checkThing(gadgets.robot),id:'t1'}
  const soup={id:'t2',food:{parts:['carrot','tomato','basil','corn'],state:'cooked'},parts:[{shape:'dome'},{name:'food',at:[5,3.1,5],color:'#d8553c'}]}
  const state=[toy,soup],snapshot=structuredClone(state)
  const body=new T.Group(),meal=new T.Group(),moving=[1,2,3].map(k=>{
    const g=new T.Group(),q=toy.parts[k]
    g.position.set(q.at[0]-5,q.at[1],q.at[2]-5);body.add(g)
    return {g,k,q,lens:k!==1}
  })
  const models=new Map([['t1',{body,moving}],['t2',{body:meal}]])
  const dress=personalDetails(keep)
  dress(state,models);dress(state,models);check(body);check(meal)
  assert.equal(meal.children.length,1)
  assert.equal(moving[0].g.children.length,2)
  const eye=moving[1].g.getWorldPosition(new T.Vector3())
  assert.ok(eye.distanceTo(new T.Vector3(-.8,7.4,-1.6))<1e-6)
  assert.deepEqual(state,snapshot)
})

test('the basketball pebble normal is perturbed after Three declares it',async()=>{
  const {finishProps}=await import('../web/house-details.js')
  const surface=new T.Mesh()
  finishProps({ball:{r:h.ball,surface}},keep)
  const shader={...T.ShaderLib.standard}
  surface.material.onBeforeCompile(shader)
  const setup=shader.fragmentShader.indexOf('#include <normal_fragment_begin>')
  assert.ok(setup>0&&shader.fragmentShader.indexOf('dFdx(relief)')>setup)
})

test('the two sloping clock supports end behind the dial',async()=>{
  const {porchFrame}=await import('../web/house-details.js')
  const porch=new T.Group(),frame=new T.Object3D()
  frame.position.set(0,3.72,6.55);frame.rotation.set(.2,Math.PI,0,'YXZ')
  frame.updateMatrixWorld(true)
  const local=frame.matrixWorld.clone().invert(),p=new T.Vector3()
  porchFrame(porch,{keep,mesh:()=>({})},null)
  let inCase=0
  porch.traverse(o=>{
    if(!o.isMesh)return
    const a=o.geometry.attributes.position
    for(let i=0;i<a.count;i++){
      p.fromBufferAttribute(a,i).applyMatrix4(local)
      if(Math.hypot(p.x,p.y)>.355)continue
      assert.ok(p.z<0,'support passes through the dial')
      if(p.z>-.06)inCase++
    }
  })
  assert.ok(inCase>0,'supports must reach the back of the clock')
})

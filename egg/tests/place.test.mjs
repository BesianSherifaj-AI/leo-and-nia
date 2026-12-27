import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {h} from '../web/item-spec.js'
import {seeds,land,solids} from '../web/places.js'
import {shellPoint,curtainMesh,shellBatches} from '../web/conservatory.js'
import {cropGeometry,makePlanter} from '../web/crops.js'
import {altitude,foothills,meadowTile} from '../web/land.js'
import {finishProps} from '../web/house-details.js'

test('shell sections meet and leave the existing walking radius clear',()=>{
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12,[x,y,z]=shellPoint(a,-2.3)
    assert.ok(Math.abs(Math.hypot(x,z)-7)<1e-6)
    assert.equal(y,0)
    const [u,,v]=shellPoint(a,0,-.151)
    assert.ok(Math.hypot(u,v)>land.inner)
    assert.ok(Math.abs(shellPoint(a,1.34)[1]-7.606)<.01)
  }
  assert.ok(shellPoint(0,.166)[1]>3.14)
})

test('flat walkable area, then varied relief beyond the cypress stands',()=>{
  for(let i=0;i<24;i++)for(const r of [0,7,25,48,land.edge,land.edge+6])assert.equal(altitude(i/3,r),-.018)
  assert.ok(altitude(1,land.edge+33)>0)
  const heights=Array.from({length:24},(_,i)=>altitude(i*Math.PI/12,land.edge+59))
  assert.ok(Math.max(...heights)-Math.min(...heights)>.4)
  assert.ok(Math.abs(altitude(0,land.edge+66)-altitude(2*Math.PI,land.edge+66))<1e-7)
})

test('tuft geometry is deterministic, shared and firmly rooted',()=>{
  const a=meadowTile(),b=meadowTile()
  const v=a.attributes.position
  assert.deepEqual(v.array,b.attributes.position.array)
  assert.ok(v.count/3>11520)
  for(let i=0;i<11520*3;i+=3){
    assert.equal(v.getY(i),0);assert.ok(v.getY(i+2)>=.02999&&v.getY(i+2)<=.12001)
  }
  a.dispose();b.dispose()
})

test('all varieties grow from soil within their bed, without NaN vertices',()=>{
  const root=new T.Group()
  makePlanter(root,x=>x)
  const bounds=new T.Box3().setFromObject(root)
  assert.ok(Math.abs(bounds.max.y-solids.garden.top)<1e-5)
  assert.ok(Math.abs(bounds.max.x-solids.garden.rx)<1e-5)
  for(const seed of seeds){
    const geom=cropGeometry(seed)
    geom.computeBoundingBox()
    assert.ok(geom.index.count/3<25000,seed)
    assert.ok(geom.boundingBox.min.y<=.005&&geom.boundingBox.max.y>.09,seed)
    assert.ok(geom.boundingBox.max.y<1.12,seed)
    for(const attr of Object.values(geom.attributes))assert.ok(attr.array.every(Number.isFinite),seed)
    geom.dispose()
  }
})

test('the rolling and paintable ball surfaces match the physics radii',()=>{
  for(const id of ['football','ball']){
    const surface=new T.Mesh(),r=h[id]
    finishProps({[id]:{r,surface}},x=>x)
    surface.geometry.computeBoundingSphere()
    assert.ok(Math.abs(surface.geometry.boundingSphere.radius-r)<1e-6)
    const {position,color}=surface.geometry.attributes
    assert.equal(position.count,color.count)
    assert.equal(surface.material.vertexColors,true)
  }
})

test('fruit rests on its support and stays paintable at the original grip',()=>{
  for(const id of ['orange','apple']){
    const surface=new T.Mesh(),r=h[id]
    finishProps({[id]:{r,surface}},x=>x)
    const g=surface.geometry
    g.computeBoundingBox()
    assert.ok(Math.abs(g.boundingBox.min.y+r)<1e-6)
    assert.ok(g.boundingBox.max.y<r*1.35&&g.boundingBox.max.y>r)
    assert.ok(g.boundingBox.max.x<r*1.15)
    assert.equal(g.attributes.position.count,g.attributes.color.count)
    for(const attr of Object.values(g.attributes))assert.ok(attr.array.every(Number.isFinite))
    g.dispose();surface.material.dispose()
  }
})

test('the outer ground extends beyond 250 metres and closes at each ring',()=>{
  const g=foothills(),p=g.attributes.position
  const n=g.parameters.widthSegments,m=g.parameters.heightSegments
  let r=0
  for(let row=0;row<=m;row++){
    const i=row*(n+1),a=new T.Vector3().fromBufferAttribute(p,i),b=new T.Vector3().fromBufferAttribute(p,i+n)
    assert.ok(a.distanceTo(b)<.0001)
    assert.ok(Math.hypot(a.x,a.z)>r)
    r=Math.hypot(a.x,a.z)
  }
  assert.ok(r>=250&&r<320)
  g.dispose()
})

test('linen panels share ring height, widen at the hem and clear the floor',()=>{
  for(const side of [-1,1]){
    const g=curtainMesh(side),p=g.attributes.position,uv=g.attributes.uv
    const top=[],hem=[]
    for(let i=0;i<p.count;i++){
      assert.ok(p.getY(i)>.01)
      if(uv.getY(i)===1){
        assert.ok(Math.abs(p.getY(i)-2.157)<1e-5)
        top.push(p.getX(i))
      }
      if(uv.getY(i)===0)hem.push(p.getX(i))
    }
    assert.ok(Math.max(...hem)-Math.min(...hem)>Math.max(...top)-Math.min(...top)+.3)
    g.dispose()
  }
})

test('batched ribs follow each cutaway and leave stable frames untouched',()=>{
  const root=new T.Group(),spans=[],batch=shellBatches(root,r=>r,spans)
  const geometry=new T.BoxGeometry(),finish=new T.MeshStandardMaterial()
  for(let i=0;i<24;i++){
    const g=new T.Group()
    g.rotation.y=i*Math.PI/12
    spans.push({g});batch.add(g,geometry,finish)
  }
  batch.sync()
  const m=root.children[0]
  assert.equal(m.count,24)
  for(const {g} of spans)g.visible=false
  batch.sync();assert.equal(m.count,0)
  spans[7].g.visible=true;batch.sync();assert.equal(m.count,1)
  const matrix=new T.Matrix4()
  m.getMatrixAt(0,matrix)
  matrix.elements.forEach((v,i)=>assert.ok(Math.abs(v-spans[7].g.matrix.elements[i])<1e-6))
  const version=m.instanceMatrix.version
  batch.sync();assert.equal(m.instanceMatrix.version,version)
  m.dispose();geometry.dispose();finish.dispose()
})

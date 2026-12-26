import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {h} from '../web/item-spec.js'
import {seeds,land,solids} from '../web/places.js'
import {shellPoint} from '../web/conservatory.js'
import {cropGeometry,makePlanter} from '../web/crops.js'
import {altitude,meadowTile} from '../web/land.js'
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
  for(let i=0;i<24;i++)for(const r of [0,7,25,48,land.edge,68])assert.equal(altitude(i/3,r),-.018)
  assert.ok(altitude(1,95)>0)
  assert.ok(Math.abs(altitude(2,121)-altitude(1,121))>.4)
  assert.ok(Math.abs(altitude(0,128)-altitude(2*Math.PI,128))<1e-7)
})

test('tuft geometry is deterministic, shared and firmly rooted',()=>{
  const a=meadowTile(),b=meadowTile()
  const v=a.attributes.position
  assert.deepEqual(v.array,b.attributes.position.array)
  assert.ok(v.count/3>11520)
  for(let i=0;i<11520*3;i+=3){
    assert.equal(v.getY(i),0);assert.ok(v.getY(i+2)>0)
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

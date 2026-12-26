import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {blockGeometry,createBlocks} from '../web/blocks.js'
import {carvedGeometry,architecture,splitFaces} from '../web/masonry.js'
import {kinds,freshGrid} from '../web/grid.js'
import {saveBlock} from '../web/blockkit.js'

test('A printable indexed model exists for every old and new kind',()=>{
  for(const name of Object.keys(kinds)){
    const g=blockGeometry(name)
    assert.ok(g.index.count>0,name)
    for(const a of ['position','normal','uv'])assert.ok(g.attributes[a].array.every(Number.isFinite),name+' '+a)
    assert.ok(g.index.array.every(i=>i<g.attributes.position.count),name)
    g.dispose()
  }
})
test('Carving removes internal faces and preserves six independent surface directions',()=>{
  const g=carvedGeometry('1'.repeat(512))
  assert.equal(g.index.count,36)
  const faces=splitFaces(g,{north:1,east:2,south:3,west:4,up:5,down:6})
  assert.equal(faces.length,6)
  for(const [side] of faces)assert.equal(side.index.count,6)
  const cut=carvedGeometry('0'.repeat(511)+'1')
  cut.computeBoundingBox()
  assert.deepEqual(cut.boundingBox.min.toArray(),[.375,.375,.375])
  assert.deepEqual(cut.boundingBox.max.toArray(),[.5,.5,.5])
})
test('Joined glass drops internal walls, fence rails reach the next cell',()=>{
  const pane=mask=>architecture(kinds.pane,true,mask).find(([m])=>m==='glass')[1]
  assert.equal(pane(2).index.count,pane(0).index.count-6)
  const fence=architecture(kinds.fence,true,2)[0][1]
  fence.computeBoundingBox()
  assert.equal(fence.boundingBox.max.x,.5)
  assert.ok(fence.boundingBox.min.x>-.1)
})
test('Updates reveal hidden cells and render a reactive custom cube without a machine template',()=>{
  const s={grid:freshGrid(),news:{n:1,all:true},blocks:{}},p=new T.Group()
  const a=saveBlock(s,'You',{name:'Quiet glass',material:'plaster',rules:['when powered: glow 2 s']})
  for(let x=-1;x<=1;x++)for(let y=0;y<=2;y++)for(let z=-1;z<=1;z++)s.blocks[[x,y,z]]=['stone',0,0,0]
  s.blocks['3,1,0']=[a.id,0,1,0]
  const view=createBlocks(p,{texture:()=>new T.Texture(),keep:x=>x})
  const instances=()=>p.children.reduce((n,m)=>n+(m.count||0),0)
  for(let i=0;i<4;i++)view.animate(s,.01,0)
  assert.equal(view.size,28);assert.equal(instances(),27);assert.ok(view.glows.has('3,1,0'))
  delete s.blocks['0,2,0']
  s.news={n:2,list:['0,2,0']}
  view.animate(s,.01,0)
  assert.equal(view.size,27);assert.equal(instances(),27)
  view.dispose()
})

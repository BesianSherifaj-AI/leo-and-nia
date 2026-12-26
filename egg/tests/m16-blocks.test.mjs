import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {kinds,palette} from '../web/grid.js'
import {blockGeometry,createBlocks,machineGeometry} from '../web/blocks.js'
import {useBlockMaterials} from '../web/blockfinish.js'
import * as surfaces from '../web/materials.js'

function checkGeometry(g,label){
  assert.ok(g.index.count>0&&g.index.count%3===0,label)
  for(const [name,a] of Object.entries(g.attributes)){
    assert.equal(a.count,g.attributes.position.count,label+' '+name)
    assert.ok(a.array.every(Number.isFinite),label+' '+name)
  }
  assert.ok(g.index.array.every(i=>i<g.attributes.position.count),label)
  g.computeBoundingBox()
  assert.ok(!g.boundingBox.isEmpty(),label)
  g.dispose()
}
test('Catalogue and printable variants have finite, indexed meshes',()=>{
  assert.ok(palette.length>=145)
  for(const k of Object.values(kinds)){
    for(const lod of ['near','far'])checkGeometry(blockGeometry(k.name,lod),k.name+' '+lod)
    if(k.part&&k.form==='cube')checkGeometry(machineGeometry(k.name,true),k.name+' on')
  }
})

function fixture(blocks){
  const parent=new T.Group(),state={news:{n:1,all:true},blocks}
  const view=createBlocks(parent,{texture:()=>new T.Texture(),keep:x=>x})
  let time=0
  function frame(dt=.016){time+=dt;view.animate(state,dt,time,new T.Vector3(0,1,0))}
  const visible=()=>parent.children.filter(m=>m.isInstancedMesh&&m.visible&&m.count)
  function change(next){
    state.news={n:state.news.n+1,list:Object.keys(next)}
    for(const [k,c] of Object.entries(next))if(c)blocks[k]=c;else delete blocks[k]
    frame()
  }
  frame()
  for(let i=0;i<100&&view.size<Object.keys(blocks).length;i++)frame()
  assert.equal(view.size,Object.keys(blocks).length)
  return {parent,view,frame,visible,change}
}

test('Catalogue reuses shared surfaces and instanced geometry within the buffer budget',()=>{
  const cells={}
  for(const [i,k] of Object.keys(kinds).entries()){
    const x=i%13-6,z=Math.floor(i/13)-6
    cells[[x,0,z]]=[k,0,0,0]
    if(kinds[k].part)cells[[x,2,z]]=[k,0,1,0]
  }
  useBlockMaterials(surfaces)
  try{
    const {parent,view}=fixture(cells)
    const buffers=new Set(),layers=new Set()
    for(const m of parent.children)if(m.isInstancedMesh){
      const g=m.geometry
      layers.add(m.material.name)
      for(const a of [g.index,...Object.values(g.attributes),m.instanceMatrix,m.instanceColor])if(a)buffers.add(a.array.buffer)
    }
    const bytes=[...buffers].reduce((n,a)=>n+a.byteLength,0)
    assert.ok(bytes<10e6,bytes+' bytes')
    console.log(bytes+' bytes of geometry and instance buffers')
    for(const layer of ['oak','stone','copper','steel','linen','grass'])assert.ok(layers.has('Surface / '+layer),layer)
    view.dispose()
  }finally{useBlockMaterials(null)}
})

test('Power moves each control smoothly in both directions without mutating its input',()=>{
  for(const kind of ['lever','door','button','piston','sticky','lamp','fan','belt','motor']){
    const k='0,0,0',front='0,0,-1'
    const cells={[k]:Object.freeze([kind,0,0,0])}
    const {visible,change,frame,view}=fixture(cells)
    const sample=()=>visible().map(m=>[...m.instanceMatrix.array.slice(0,16),...m.instanceColor.array.slice(0,3)])
    const start=sample(),on=Object.freeze([kind,0,1,0]),next={[k]:on}
    if(kind==='piston'||kind==='sticky')next[front]=Object.freeze(['head',0,kind==='sticky'?1:0,0])
    change(next)
    const a=sample()
    frame(.021)
    const b=sample()
    assert.notDeepEqual(a,b,kind+' must move')
    assert.equal(cells[k],on)
    frame(.4)
    const end=sample()
    assert.notDeepEqual(b,end,kind+' reaches a different end stop')
    if(!['fan','belt','motor'].includes(kind)){
      frame(.1)
      assert.deepEqual(sample(),end,kind+' settles')
    }
    change({[k]:[kind,0,0,0],[front]:null})
    frame(.4)
    assert.deepEqual(sample(),start,kind+' returns to its exact rest pose')
    view.dispose()
  }
})

test('A moving piston has one paired head and follows the commanded axis',()=>{
  const {view,visible,change,frame}=fixture({'0,0,0':['sticky',4,0,0]})
  change({'0,0,0':['sticky',4,1,0],'0,1,0':['head',4,1,0]})
  frame(.3)
  assert.equal(view.size,2)
  assert.equal(visible().length,2)
  assert.deepEqual(visible().map(m=>m.instanceMatrix.array[13]).sort(),[.25,.75])
  view.dispose()
})

test('Clear, frosted, smoked and frozen surfaces have separate finishes and preserve opacity',()=>{
  useBlockMaterials(surfaces)
  try{
    const {visible,view}=fixture({'0,0,0':['glass'],'2,0,0':['frosted glass'],'4,0,0':['smoked glass'],'6,0,0':['ice'],'8,0,0':['cool light']})
    const mats=visible().map(m=>m.material)
    for(const [name,opacity] of [['glass',.32],['frosted',.65],['smoked',.36],['ice',.72]]){
      const m=mats.find(m=>m.name==='Surface / '+name)
      assert.equal(m?.opacity,opacity,name)
      assert.ok(m.transparent&&!m.depthWrite,name)
    }
    for(const m of mats){
      const shader={...T.ShaderLib.standard,uniforms:{}}
      m.onBeforeCompile(shader)
      assert.match(shader.vertexShader,/instanceMatrix\[3\]\.xyz/)
      assert.match(shader.fragmentShader,/uniform float blockRain/)
      assert.match(shader.fragmentShader,m.transparent?/float rim=/:/totalEmissiveRadiance\*=diffuseColor.rgb/)
    }
    view.dispose()
  }finally{useBlockMaterials(null)}
})

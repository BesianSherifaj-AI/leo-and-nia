import assert from 'node:assert/strict'
import {impact} from '../web/material-impact.js'
import * as T from '../web/vendor/three.module.min.js'
import {catalogueIds,lookup,substance,surface,mass,materialCommand,treat,useMaterials} from '../web/substances.js'
import {material,layer,disposeMaterials,batchMaterial,batchGeometry,writeSurface} from '../web/materials.js'
import {checkAssembly} from '../web/circuits.js'
import {machineView} from '../web/workview.js'
import {createBlocks} from '../web/blocks.js'
import {resolveBlock} from '../web/blockkit.js'
import {kinds} from '../web/grid.js'
import {checkForm} from '../web/forms.js'
import {compile} from '../web/agent.js'
import {createWorld,enqueue,tick} from '../web/engine.js'

assert.ok(catalogueIds.length>=120)
for(const id of catalogueIds){
  const d=substance(id)
  assert.equal(d.id,id)
  assert.equal(d.floats,d.density<998)
  assert.equal(d.conducts,d.conductivity>=1)
  assert.equal(d.slippery,d.friction<.3)
  for(const key of ['density','strength','heat','conductivity','friction','rough','metal','glow','grain','scale','clear']){
    assert.ok(Number.isFinite(d[key])&&d[key]>=0,id+' '+key)
  }
  assert.ok(d.sound&&d.mode&&d.texture)
  const wave=impact(d,12000)
  assert.ok(wave.every(x=>Number.isFinite(x)&&Math.abs(x)<1)&&wave.some(x=>Math.abs(x)>.01))
  assert.match(d.color,/^#[a-f0-9]{6}$/)
  assert.deepEqual(d,JSON.parse(JSON.stringify(d)))
  const m=surface(T,id)
  assert.ok(m.isMeshPhysicalMaterial)
  assert.equal(m.userData.surface,layer(id))
  assert.equal(m.clone().surfaceUniforms,m.surfaceUniforms)
}
assert.equal(mass('copper',.001),8.96)
assert.equal(substance('aluminium').density,2700)
assert.equal(substance('stainless steel').id,'stainless')
assert.equal(layer('white brick'),13)
assert.ok(surface(T,'glass').transmission>.9)
assert.ok(surface(T,'velvet').sheen>.5)
assert.ok(surface(T,'brushed steel').anisotropy>.8)
assert.ok(surface(T,'opal').iridescence>.5)
assert.ok(surface(T,'lacquer').clearcoat>.5)
assert.ok(surface(T,'signal').emissiveIntensity>0)
assert.equal(treat('copper','alloy','tin',.12).base,'bronze')
assert.equal(treat('copper','alloy','zinc',.3).base,'brass')
assert.throws(()=>treat('lead','alloy','gold',.2))
assert.throws(()=>treat('oak','rust'))
assert.equal(treat('iron','rust',null,1).metal,0)
assert.ok(treat('oak','burn').strength<100)
assert.equal(treat('clay','glaze').base,'terracotta')
assert.ok(treat('steel','sand').rough>treat('steel','polish').rough)
assert.equal(treat('silk','dye','#334455',1).color,'#334455')
assert.ok(treat('maple','lacquer').coat>.25)
const s={people:{Leo:{},Nia:{},You:{}},grid:{cells:{}}}
assert.match(materialCommand(s,'Leo','help').text,/alloy/)
assert.equal(s.materials,undefined)
const cmd={action:'save',base:'oak',name:'Red rings',color:'#983822',grain:70,pattern:'sin(3*x-2*y)',ink:'#e5c6ad',layers:[{color:'#88a3cc',amount:.2}]}
for(const bad of [{base:'missing'},{name:'__proto__'},{name:'iron'},{name:'constructor'},{scale:0},{grain:NaN},{pattern:'alert(1)'},{drawing:['#','..']},{rough:-1},{color:'fff'},{layers:[{}]}]){
  assert.equal(materialCommand(s,'Leo',{...cmd,...bad}).ok,false,JSON.stringify(bad))
}
assert.equal(s.materials,undefined)
assert.equal(materialCommand(s,'Leo',{...cmd,action:'sample'}).ok,true)
assert.equal(s.materials,undefined)
assert.equal(materialCommand(s,'Leo',cmd).id,'redrings')
assert.equal(materialCommand(s,'Nia',cmd).ok,false)
assert.equal(materialCommand(s,'Leo',{action:'give',name:cmd.name,to:'Nia'}).ok,true)
assert.deepEqual(s.materials.redrings.givenTo,['Nia'])
assert.equal(lookup('red rings',{}),undefined)
assert.equal(lookup('redrings',s).color,'#983822')
assert.equal(resolveBlock(s,'Red rings'),'~redrings')
assert.equal(kinds['~redrings'].material,'redrings')
const restored=JSON.parse(JSON.stringify(s))
useMaterials(restored)
assert.equal(surface(T,'redrings').surfaceUniforms.surfacePattern.value.z,-2)
assert.equal(checkForm({shape:'box',w:1,h:1,d:1,x:10,y:1,z:1,mat:'redrings'}).mat,'redrings')
assert.equal(materialCommand(s,'Leo',{...cmd,name:'Weave',drawing:['#.','.#']}).ok,true)
assert.equal(material('weave').surfaceUniforms.surfaceDrawing.value.image.width,2)
const drawn=new T.InstancedMesh(batchGeometry(new T.BoxGeometry(),1),batchMaterial(),1)
writeSurface(drawn,0,'weave')
const masks=drawn.material.surfaceUniforms.surfaceMasks.value.image
assert.equal(masks.data[0],0)
assert.equal(masks.data[31],255)
drawn.geometry.dispose();drawn.material.dispose();drawn.dispose()
const built=checkAssembly({size:'table',parts:[{id:'light',kind:'lamp',material:'red rings'}],links:[]})
assert.equal(built.parts[0].material,'redrings')
const preview=machineView(new T.Group(),built)
assert.equal(preview.records.get('light').mesh.material.userData.substance,'redrings')
preview.dispose()
const group=new T.Group(), view=createBlocks(group,{keep:x=>x,texture:()=>new T.Texture()})
const blocks=Object.fromEntries(catalogueIds.filter(id=>!lookup(id).clear).slice(0,40).map((id,i)=>[i+',0,0',['~'+id]]))
const state={...s,blocks,news:{n:1,all:true}}
for(let i=0;i<10;i++)view.animate(state,0,0,{x:1,y:1,z:1})
assert.equal(view.size,40)
const batches=group.children.filter(o=>o.geometry?.attributes.aMatChart&&o.visible)
assert.ok(batches.length<=2)
assert.equal(batches.reduce((sum,o)=>sum+o.count,0),40)
const first=batches.find(o=>o.count>32),rec=first.geometry.attributes.aMatChart.data.array
const last=rec[(first.count-1)*28]
delete blocks['0,0,0']
state.news={n:2,list:['0,0,0']}
view.animate(state,0,0)
assert.equal(rec[0],last)
view.dispose()
const world=createWorld()
const action=compile(world,'Leo',{do:'material',recipe:JSON.stringify(cmd)})
enqueue(world,'Leo',action.ops)
for(let i=0;i<6;i++)tick(world,.1)
assert.equal(world.materials.redrings.by,'Leo')
assert.ok(materialCommand(world,'Leo',{action:'tap',name:'red rings'}).ok)
assert.equal(world.grid.shots.at(-1).value.sound,'knock')
disposeMaterials()
console.log(catalogueIds.length+' materials, recipes, engine step and mixed blocks passed')

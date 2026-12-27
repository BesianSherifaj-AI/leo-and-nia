import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {material,markTimber,setSurfaceWeather,setMaterialQuality,batchGeometry,batchMaterial,writeSurface} from '../web/materials.js'
import {workshop} from '../web/joinery-parts.js'
import {substance,opticalBatch} from '../web/material-data.js'
import {glassVessel,glassPane} from '../web/glassware.js'

const oak=material('oak')
assert.equal(oak.clone().defines.TIMBER,1)
assert.equal(material('windowglass').clone().defines.WINDOW_PANE,1)
const root=new T.Group(),tools=workshop(root,x=>x)
const direction=g=>new T.Vector3().fromBufferAttribute(g.getAttribute('timberCut'),0)
for(const [size,expected] of [[[2,.1,.2],[1,0,0]],[[.04,2,.04],[0,1,0]],[[.3,.2,2],[0,0,1]]]){
  const g=tools.box(oak,0,1,2,...size,.003)
  assert.deepEqual(direction(g).toArray(),expected)
}
const strut=tools.rod(oak,[0,0,0],[1,2,3],.05)
assert.ok(direction(strut).distanceTo(new T.Vector3(1,2,3).normalize())<1e-6)
tools.finish()
assert.equal(root.children.length,1)
assert.equal(root.children[0].geometry.attributes.timberCut.count,root.children[0].geometry.attributes.position.count)
const other=new T.BoxGeometry(1,.1,.1)
markTimber(other,material('iron'))
assert.equal(other.attributes.timberCut,undefined)
const tinted=material('tinted glass'),windowPane=material('window glass')
assert.equal(windowPane.transmission,0)
assert.ok(windowPane.transparent&&!windowPane.depthWrite)
assert.ok(material('frosted').roughness>tinted.roughness+.3)
assert.equal(substance('bottle').id,'bottleglass')
assert.ok(material('bottle').thickness>windowPane.thickness)
for(const id of ['bottle','drinking glass','clear glass','windowglass','temperedglass','water','smoked']){
  const m=material(id)
  assert.equal(opticalBatch(substance(id)),'thin')
  assert.equal(m.clone().defines.THIN_GLASS,1)
  assert.equal(m.transmission,0)
  assert.ok(m.transparent&&!m.depthWrite&&!m.forceSinglePass)
}
assert.ok(material('glass block').transmission>.9)
assert.ok(material('frosted').transmission>0)
assert.equal(material('glass',{thin:true}).transmission,0)
assert.equal(material('glass').defines.THIN_GLASS,undefined)
assert.equal(batchMaterial('thin').transmission,0)
assert.equal(batchMaterial(true).transmission,1)
const shader={...T.ShaderLib.physical,uniforms:{}}
material('lens').clone().onBeforeCompile(shader)
assert.match(shader.fragmentShader,/float chord=/)
const jar=glassVessel('jar',{fill:.55,liquid:'juice',segments:16})
assert.deepEqual(jar.children.map(o=>o.renderOrder),[1,2,3,4,5])
assert.deepEqual(jar.children.map(o=>o.material.side),[T.BackSide,T.BackSide,T.DoubleSide,T.FrontSide,T.FrontSide])
const [rear,inside,drink,,front]=jar.children
assert.equal(drink.material.surfaceUniforms.glassStyle.value,6)
assert.equal(material('water').surfaceUniforms.glassStyle.value,4)
assert.equal(inside.geometry.attributes.glassEdge.getZ(0),1)
assert.equal(front.geometry,rear.geometry)
assert.ok(front.material.defines.GLASS_FOOT&&!rear.material.defines.GLASS_FOOT)
assert.equal(material('drinking glass').defines.GLASS_SHELL,undefined)
assert.equal(glassVessel('bottle').children[0].material.blendDst,T.SrcColorFactor)
assert.equal(glassPane(.12,.16).children[0].material.transmission,0)
for(const shape of ['tumbler','wine','bottle','jar']){
  const node=glassVessel(shape,{segments:12,fill:.5,contact:true})
  for(const child of node.children){
    for(const attr of Object.values(child.geometry.attributes))assert.ok(attr.array.every(Number.isFinite))
    assert.equal(child.material.transmission||0,0)
  }
}
const metals=['steel','brass','copper','bronze','aluminium','gold','chrome','cast iron'].map(id=>material(id))
assert.equal(new Set(metals.map(m=>m.color.getHex())).size,8)
assert.ok(metals[6].roughness<metals[4].roughness&&metals[7].roughness>metals[4].roughness)
const batch=new T.InstancedMesh(batchGeometry(other,2),batchMaterial(),2)
writeSurface(batch,0,'oak')
writeSurface(batch,1,'bronze')
assert.equal(batch.geometry.attributes.aMatFinish.getW(0),4)
assert.equal(batch.geometry.attributes.aMatFinish.getW(1),7)
setSurfaceWeather(1,true,4.5)
assert.equal(batch.material.surfaceUniforms.surfaceSeconds.value,4.5)
assert.equal(material('clay',{indoor:true}).surfaceUniforms.surfaceRain.value,0)
setSurfaceWeather(0,false,NaN)
assert.equal(oak.surfaceUniforms.surfaceSeconds.value,0)
const gl={isWebGLRenderer:true}
for(const quality of ['low','medium','cinema','high']){
  await setMaterialQuality(quality,gl)
  assert.ok(gl.transmissionResolutionScale>=.25&&gl.transmissionResolutionScale<=.30)
}
console.log('Timber axes, 8 metals, optical depth, batch modes and precipitation passed')

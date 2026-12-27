import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {material,markTimber,setSurfaceWeather,setMaterialQuality,batchGeometry,batchMaterial,writeSurface} from '../web/materials.js'
import {workshop} from '../web/joinery-parts.js'
import {substance} from '../web/material-data.js'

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
assert.ok(material('bottle').thickness>material('glass').thickness)
assert.equal(substance('bottle').id,'bottleglass')
assert.equal(material('bottleglass').depthWrite,true)
const shader={...T.ShaderLib.physical,uniforms:{}}
material('bottleglass').clone().onBeforeCompile(shader)
assert.match(shader.fragmentShader,/float chord=/)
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
await setMaterialQuality('high',gl)
assert.ok(gl.transmissionResolutionScale*4>=1)
console.log('Timber axes, 8 metals, optical depth, batch modes and precipitation passed')

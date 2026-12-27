import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import * as T from '../web/vendor/three.module.min.js'
import {loadHuman} from '../web/human.js'
import {compactBody} from '../web/body-atlas.js'

const request=globalThis.fetch
globalThis.self=globalThis
globalThis.ProgressEvent??=class{constructor(type,data){Object.assign(this,data)}}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
globalThis.fetch=async r=>{
  const url=new URL(r.url||r)
  if(url.protocol==='blob:')return request(r)
  assert.equal(url.protocol,'file:')
  return new Response(await readFile(url))
}
const empty=()=>({meshes:[]})
const load=who=>loadHuman(who,{},{createHead:empty,createHair:empty,skinMaterial:null})
function compile(m){
  const lib=m.isMeshDepthMaterial?T.ShaderLib.depth:T.ShaderLib.standard
  const shader={...lib,uniforms:{}}
  m.onBeforeCompile(shader)
  return shader
}

// Decode both sparse spans independently. Every nonzero vector, including
// normal-only samples, must retain its exact weight index and vertex.
function verify(map,g){
  const {data,width}=map.image
  const value=map.type===T.HalfFloatType?i=>T.DataUtils.fromHalfFloat(data[i]):i=>data[i]
  let cursor=g.attributes.position.count
  for(let v=0;v<g.attributes.position.count;v++){
    assert.equal(value(4*v)+width*value(4*v+1),cursor)
    for(const [kind,list] of [[2,g.morphAttributes.position],[3,g.morphAttributes.normal||[]]]){
      const end=cursor+value(4*v+kind)
      for(let t=0;t<list.length;t++){
        if(kind===3&&list[t]===g.attributes.normal)continue
        const a=list[t].array,j=3*v
        if(!a[j]&&!a[j+1]&&!a[j+2])continue
        assert.equal(value(4*cursor+3),t)
        for(let k=0;k<3;k++){
          const x=a[j+k]
          assert.ok(Math.abs(value(4*cursor+k)-x)<=3e-8+.00049*Math.abs(x))
        }
        cursor++
      }
      assert.equal(cursor,end)
    }
  }
}

for(const who of ['leo','nia'])test(who+' Studio body palettes preserve morphs and isolate wearers',async()=>{
  const b=await load(who),other=await load(who)
  try{
    const meshes=b.meshes.filter(o=>/_(Arms|Shirt)$/.test(o.name))
    assert.equal(meshes.length,6)
    for(const mesh of meshes){
      const peer=other.model.getObjectByName(mesh.name)
      const {geometry:g,material:src,morphTargetInfluences:w}=mesh
      w.forEach((_,i)=>w[i]=(i+1)/w.length)
      const before=mesh.getVertexPosition(121,new T.Vector3())
      const atlas=await compactBody(mesh,who==='leo'?()=>Promise.resolve():undefined)
      assert.ok(atlas)
      assert.equal(peer.geometry,g)
      assert.deepEqual(mesh.geometry.morphAttributes,{})
      assert.deepEqual(mesh.getVertexPosition(121,new T.Vector3()),before)
      const s=compile(mesh.material),d=compile(mesh.customDepthMaterial)
      assert.match(s.vertexShader,/objectNormal\+=bodyDelta\(true\)/)
      assert.match(d.vertexShader,/transformed\+=bodyDelta\(false\)/)
      assert.equal(d.fragmentShader,T.ShaderLib.depth.fragmentShader)
      if(mesh.name.startsWith('Far'))assert.equal(s.uniforms.foldMap,undefined)
      else for(const pass of [s,d]){
        assert.match(pass.vertexShader,/transformed\+=fold.xyz/)
        assert.equal(pass.uniforms.foldActive,mesh.userData.armFold.active)
        assert.equal(pass.uniforms.foldMap,mesh.userData.armFold.texture)
        assert.notEqual(pass.uniforms.foldMap,peer.userData.armFold.texture)
        assert.equal(pass.uniforms.foldActive.value,false)
        assert.equal(pass.uniforms.foldMap.value,null)
      }
      if(src.userData.fibreSkin)assert.equal(d.uniforms.tension.value,s.uniforms.tension.value)
      assert.equal(s.uniforms.bodyWeights.value,w)
      const map=s.uniforms.bodyAtlas.value
      assert.equal(map,d.uniforms.bodyAtlas.value)
      assert.equal(atlas.bytes,map.image.data.byteLength)
      assert.ok(atlas.bytes<g.attributes.position.count*w.length*8)
      verify(map,g)
      if(mesh.name==='Near_Shirt'){
        const trim=mesh.getObjectByName('Near_Hem').material
        assert.equal(Object.getPrototypeOf(trim),src)
        assert.notEqual(trim.id,src.id)
        assert.equal(compile(trim).uniforms.bodyAtlas,undefined)
        assert.match(compile(trim).vertexShader,/bindingShade=returnShade/)
        assert.equal(compile(src).uniforms.bodyAtlas,undefined)
      }
      const next=mesh.material=new T.MeshStandardMaterial()
      next.onBeforeCompile=shader=>{shader.uniforms.newTone={value:1}}
      atlas.refresh()
      assert.equal(compile(mesh.material).uniforms.newTone.value,1)
      const second=compactBody(peer),p=compile(peer.material)
      assert.equal(p.uniforms.bodyAtlas.value,map)
      assert.notEqual(p.uniforms.bodyWeights.value,w)
      let drops=0
      map.addEventListener('dispose',()=>drops++)
      atlas.dispose();atlas.dispose()
      assert.equal(mesh.geometry,g)
      assert.equal(mesh.material,next)
      assert.equal(mesh.customDepthMaterial,undefined)
      assert.equal(drops,0)
      second.dispose()
      assert.equal(drops,1)
      next.dispose()
    }
  }finally{b.dispose();other.dispose()}
})

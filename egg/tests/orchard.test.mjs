import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {createOrchard} from '../web/orchard.js'
import {trees,land} from '../web/places.js'

const key=(x,z)=>Math.fround(x)+','+Math.fround(z)
const ids=new Map(trees.map(({x,z},i)=>[key(x,z),i]))
const matrix=new T.Matrix4()
for(const quality of ['high','medium','low']){
  const parent=new T.Group(),kept=[]
  const before=performance.now()
  const orchard=createOrchard({parent,quality,keep:r=>{kept.push(r);return r}})
  const build=performance.now()-before
  const meshes=parent.children[0].children
  assert.ok(meshes.length<=13)
  const textures=new Set(),resources=new Set()
  let bytes=0
  for(const m of meshes){
    assert.ok(m.isInstancedMesh)
    resources.add(m);resources.add(m.geometry);resources.add(m.material)
    if(m.customDepthMaterial)resources.add(m.customDepthMaterial)
    textures.add(m.material.map)
    const g=m.geometry
    for(const attr of Object.values(g.attributes)){
      assert.equal(attr.count,g.attributes.position.count)
      assert.ok(attr.array.every(Number.isFinite))
      bytes+=attr.array.byteLength
    }
    assert.ok(g.index.array.every(i=>i<g.attributes.position.count))
    bytes+=g.index.array.byteLength+m.instanceMatrix.array.byteLength
    if(m.customDepthMaterial)bytes+=m.instanceMatrix.count*12
    if(m.material.alphaTest){
      const shader={uniforms:{},...T.ShaderLib.lambert}
      m.material.onBeforeCompile(shader)
      assert.equal(m.material.alphaToCoverage,quality!=='low')
      assert.equal(m.material.map.minFilter,T.LinearMipmapLinearFilter)
      assert.equal(shader.uniforms.silver.value,m.name.startsWith('olive')?1:0)
      assert.ok(shader.vertexShader.includes('flutter'))
      assert.ok(shader.fragmentShader.includes('texture2D( map, vMapUv, .48 )'))
      if(m.name.includes(' near sprays')&&!m.name.startsWith('cypress')){
        assert.ok(g.attributes.uv.array.includes(.5))
        assert.ok(g.attributes.normal.array.every(v=>Number.isFinite(v)&&Math.abs(v)<=1))
      }
      assert.ok(shader.fragmentShader.includes('float back ='))
      assert.ok(!shader.fragmentShader.includes('normal *= faceDirection;'))
      const depth={...T.ShaderLib.depth,uniforms:{}}
      m.customDepthMaterial.onBeforeCompile(depth)
      assert.ok(depth.vertexShader.includes('flutter'))
      assert.equal(shader.uniforms.orchardTime,depth.uniforms.orchardTime)
    }
  }
  assert.equal(textures.size,5)
  for(const texture of textures){
    resources.add(texture)
    const {width,height,data}=texture.image
    assert.ok(width<=512&&height<=512&&texture.generateMipmaps)
    bytes+=Math.ceil(data.byteLength*4/3)
    if(texture.wrapS!==T.RepeatWrapping&&width>32){
      let covered=0
      for(let i=3;i<data.length;i+=4)covered+=data[i]>0
      assert.ok(covered>width*height*.25&&covered<width*height*.72)
    }
  }
  function active(){
    const visible=new Set()
    let stands=0,bushes=0,near=0,triangles=0
    for(const m of meshes){
      assert.equal(m.visible,m.count>0)
      triangles+=m.count*m.geometry.index.count/3
      if(!m.name.endsWith(' wood'))continue
      const canopy=meshes.find(other=>other.name===m.name.replace(' wood',' sprays'))
      assert.equal(m.count,canopy.count)
      for(let i=0;i<m.count;i++){
        m.getMatrixAt(i,matrix)
        const e=matrix.elements
        assert.ok(e.every(Number.isFinite))
        assert.ok(matrix.determinant()>0)
        assert.deepEqual(canopy.instanceMatrix.array.subarray(i*16,i*16+16),m.instanceMatrix.array.subarray(i*16,i*16+16))
        const x=e[12],y=e[13],z=e[14],r=Math.hypot(x,z)
        if(y<-.1){bushes++;continue}
        if(r>land.edge){
          assert.ok(r<land.edge+6&&m.name.startsWith('cypress'))
          stands++;continue
        }
        const id=ids.get(key(x,z))
        assert.ok(id!==undefined&&!visible.has(id))
        visible.add(id)
        if(m.name.includes('near'))near++
      }
    }
    const shadow=meshes.find(m=>m.name==='Root shade')
    assert.equal(shadow.count,visible.size+stands+bushes)
    for(let i=0;i<shadow.count;i++){
      shadow.getMatrixAt(i,matrix)
      const e=matrix.elements,id=ids.get(key(e[12],e[14]))
      if(id!==undefined)assert.ok(visible.has(id))
    }
    return {visible,stands,bushes,near,triangles}
  }
  const all=active()
  assert.equal(all.visible.size,trees.length)
  assert.ok(all.stands>0&&all.bushes>0)
  const cut=[1,8,13]
  orchard.update(cut,null,1,1)
  assert.equal(active().visible.size,trees.length-3)
  cut[0]=0
  orchard.update(cut,null,2,0)
  const edited=active()
  assert.ok(edited.visible.has(1)&&!edited.visible.has(0))
  orchard.update(trees.map((_,i)=>i),null,3,0)
  assert.equal(active().visible.size,0)
  orchard.update([],null,4,0)
  assert.deepEqual(active(),all)
  const camera=new T.PerspectiveCamera(48,16/9,.05,land.edge*3)
  camera.position.set(trees[0].x,1.65,trees[0].z+4)
  camera.lookAt(trees[0].x,1.65,trees[0].z)
  orchard.update([],camera,5,0)
  const close=active()
  assert.ok(close.near>0&&close.visible.has(0)&&close.visible.size<trees.length)
  const versions=meshes.map(m=>m.instanceMatrix.version)
  orchard.update([],camera,6,.7)
  assert.deepEqual(meshes.map(m=>m.instanceMatrix.version),versions)
  camera.position.set(0,10,land.edge+40)
  camera.lookAt(0,2,0)
  orchard.update([],camera,7,.2)
  const far=active()
  assert.ok(far.visible.has(0)&&far.near===0)
  const disposed=new Set()
  for(const item of resources)item.addEventListener('dispose',()=>disposed.add(item))
  orchard.dispose()
  for(const r of kept)r.dispose()
  assert.equal(parent.children.length,0)
  assert.equal(disposed.size,resources.size)
  console.log(quality,'build',build.toFixed(1),'ms, estimated GPU buffers and maps',bytes,'bytes, close view',close.triangles,'triangles')
}
console.log('orchard fail 0')

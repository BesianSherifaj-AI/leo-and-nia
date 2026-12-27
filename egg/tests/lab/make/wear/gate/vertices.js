// Float readback of the actual shader after pose, corrective fields and coverage.
// Each point occupies one texel. No camera, colour pass or screen-space tolerance.
import * as T from '../../../../../web/vendor/three.module.min.js'
import {fixture,cases,pose} from '../../gate2-poses.mjs'
import {motionMap} from '../../../../../web/wearMotion.js'

const renderer=new T.WebGLRenderer({antialias:false}),camera=new T.Camera(),scene=new T.Scene()
const size=256
const target=new T.WebGLRenderTarget(size,size,{type:T.FloatType,depthBuffer:false})
renderer.setRenderTarget(target)
renderer.debug.onShaderError=(gl,p,v,f)=>{throw Error(gl.getShaderInfoLog(v)+gl.getShaderInfoLog(f))}
const source=new WeakMap()
async function send(key,data){
  const response=await fetch('/measure/'+key,{method:'POST',body:data})
  if(!response.ok)throw Error('Missing measurement '+key)
}
function sample(o){
  const a=o.geometry.attributes,n=a.position.count
  if(n>size*size)throw Error('Readback size')
  const geo=new T.BufferGeometry()
  for(const [key,attr] of Object.entries(a))geo.setAttribute(key,attr)
  geo.morphAttributes=o.geometry.morphAttributes
  geo.morphTargetsRelative=o.geometry.morphTargetsRelative
  let material=source.get(o.material)
  if(!material){
    material=o.material.clone()
    material.onBeforeCompile=(s,r)=>{
      o.material.onBeforeCompile(s,r)
      const open=s.vertexShader.includes('varying float wearOpening;')?'wearOpening':'1.'
      s.vertexShader='varying vec4 samplePosition;\n'+s.vertexShader.replace(/}\s*$/, `
        samplePosition=vec4(transformed,${open});
        vec2 pixel=vec2(gl_VertexID%256,gl_VertexID/256);
        gl_Position=vec4((pixel+.5)/128.-1.,0.,1.);
        gl_PointSize=1.;
      }`)
      s.fragmentShader='varying vec4 samplePosition; void main(){gl_FragColor=samplePosition;}'
    }
    material.customProgramCacheKey=()=>o.material.customProgramCacheKey()+'-vertex-measure'
    source.set(o.material,material)
  }
  const points=new T.SkinnedMesh(geo,material)
  points.isMesh=false;points.isPoints=true;points.frustumCulled=false
  points.skeleton=o.skeleton
  points.bindMatrix.copy(o.bindMatrix)
  points.bindMatrixInverse.copy(o.bindMatrixInverse)
  // A new detached mesh would replace the inverse with the identity.
  // Keep the live mesh's inverse so the shader runs in its own model space.
  points.updateMatrixWorld=()=>{}
  points.morphTargetInfluences=o.morphTargetInfluences
  scene.add(points)
  renderer.render(scene,camera)
  const data=new Float32Array(size*Math.ceil(n/size)*4)
  renderer.readRenderTargetPixels(target,0,0,size,Math.ceil(n/size),data)
  scene.remove(points)
  geo.dispose()
  if(!data.every(Number.isFinite)||data[3]===0&&data[7]===0)throw Error('Invalid vertex readback '+o.name)
  return data.subarray(0,n*4)
}
const fits=[['tee','jeans','sneakers'],['knit-top','slim-jeans','boots'],['pullover','chinos','sneakers'],
  ['hoodie','jeans','sneakers'],['training-shirt','training-shorts','sneakers'],['summer-dress','boots']]
async function main(){
  const pair=await fixture(new T.Scene(),'casual',{createHead:null,createHair:null})
  const info={issues:[]},done=new Set(),poses=[]
  const subset=new URLSearchParams(location.search).get('poses')
  const ids=subset?subset.split(',').map(Number):cases.map((_,i)=>i)
  const at=new T.Vector3()
  for(const [index,person] of pair.entries()){
    const {b}=person
    for(const i of ids){
      const p=pose(person,cases[i],index,info)
      const inverse=b.model.matrixWorld.clone().invert()
      const joints={}
      for(const name of ['upperarm','lowerarm','hand','middle_01','thigh','calf','foot','pelvis'])
        for(const side of name==='pelvis'?['']:['_l','_r']){
          const bone=b.bones[name+side]
          joints[name+side]=at.setFromMatrixPosition(bone.matrixWorld).applyMatrix4(inverse).toArray()
        }
      const prefix=b.who+'-'+i+'-'
      const seen=new Set()
      for(const [k,ids] of fits.entries()){
        if(!await b.wear.set(ids))throw Error('failed look '+ids)
        b.root.updateMatrixWorld(true)
        b.wear.update(0,p)
        const row=b.wear.meshes[0].geometry.attributes.seamAO.getX(0)>>8
        const start=motionMap.image.width*4*row
        const signal=Array.from(motionMap.image.data.subarray(start,start+12))
        if(k===0)poses.push({who:b.who,i,label:cases[i][0],joints,signal})
        for(const mesh of [...b.wear.meshes,b.model.getObjectByName('Near_Arms'),b.model.getObjectByName('Near_Shirt')]){
          const cloth=mesh.name.startsWith('Wear_')
          const id=cloth?mesh.name.slice(5):mesh.name+'-'+k
          if(seen.has(id))continue
          seen.add(id)
          const key=b.who+'-'+mesh.name
          if(!done.has(key)){
            done.add(key)
            const g=mesh.geometry
            await send(key+'.bind',g.attributes.position.array)
            await send(key+'.idx',new Uint32Array(g.index.array))
            if(cloth)await send(key+'.trim',g.attributes.trim.array)
            else await send(key+'.zone',g.attributes.wearZone.array)
          }
          await send(prefix+id+'.pos',sample(mesh))
        }
      }
    }
    b.dispose()
  }
  if(info.issues.length)throw Error(info.issues.join(', '))
  await send('poses.json',JSON.stringify(poses))
  target.dispose()
  renderer.dispose()
}
addEventListener('message',async e=>{
  if(e.source!==parent||e.data!=='capture')return
  try{
    const poses=new URLSearchParams(location.search).get('poses')||''
    if(poses.startsWith('film')){
      const {measure}=await import('./motionProbe.js')
      await measure(sample,send,poses.split('-').slice(1))
    }else await main()
  }
  catch(error){await send('failure.txt',String(error.stack||error))}
  parent.postMessage('done','*')
})
parent.postMessage('ready','*')

// Probe the current portrait GLBs, with --shared for the frozen replacements.
// These are wet-edge sentinels, not a whole-mesh intersection certificate.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {GLTFLoader} from '../../web/vendor/GLTFLoader.js'
import {createFaceMuscles,faceMuscles} from '../../web/facemuscle.js'
import {createFace} from '../../web/face.js'

async function portrait(name){
  const folder=process.argv.includes('--shared')?'../../../../share/person2/':'../../web/models/'
  const b=readFileSync(new URL(folder+'head-'+name+'.glb',import.meta.url))
  const size=b.readUInt32LE(12),doc=JSON.parse(b.toString('utf8',20,20+size))
  for(const m of doc.meshes){
    for(const [key,attr] of Object.entries(m.extras?.eggDeformations||{})){
      m.extras.targetNames.push(key)
      m.primitives[0].targets.push(attr)
      m.weights.push(0)
    }
    if(m.extras)delete m.extras.eggDeformations
  }
  doc.materials=doc.materials.map(({name})=>({name}))
  const src=JSON.stringify(doc)
  assert.ok(Buffer.byteLength(src)<=size)
  b.fill(32,20,20+size)
  b.write(src,20,size,'utf8')
  const {scene}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'')
  const parts=[]
  scene.traverse(m=>{if(m.name.startsWith('Near_')&&m.morphTargetDictionary)parts.push(m)})
  return parts
}

function sample(mesh,i){
  const g=mesh.geometry,p=g.attributes.position
  const y=1000*p.getY(i),x=1000*p.getX(i),z=1000*p.getZ(i)
  const delta={}
  for(const [k,j] of Object.entries(mesh.morphTargetDictionary))delta[k]=1000*g.morphAttributes.position[j].getY(i)
  return {x,y,z,delta}
}
function margins(parts){
  const points=[[],[],[]]
  for(const mesh of parts.filter(o=>o.material.name==='Head')){
    const p=mesh.geometry.attributes.position
    for(let i=0;i<p.count;i++){
      const x=1000*p.getX(i),y=1000*p.getY(i),z=1000*p.getZ(i)
      if(Math.abs(Math.abs(x)-30)<3.5&&Math.abs(y-1600)<7&&z>115)
        points[x>0?0:1].push(sample(mesh,i))
      if(Math.abs(x)<1.5&&Math.abs(y-1534)<5&&z>139)points[2].push(sample(mesh,i))
    }
  }
  return points.map((pts,i)=>{
    const key=['eyeBlinkLeft','eyeBlinkRight','viseme_PP'][i]
    if(i<2)pts.sort((a,b)=>a.delta[key]-b.delta[key])
    else pts.sort((a,b)=>a.y-b.y)
    const upper=i<2?pts[0]:pts.find(p=>p.delta.jawOpen>-3)
    const lower=i<2?pts.at(-1):pts.findLast(p=>p.delta.jawOpen<-15)
    assert.ok(upper&&lower,key)
    const ref=upper.y-lower.y+upper.delta[key]-lower.delta[key]
    // Full closure removes the contributions of opposing pulls at these
    // samples. Compare the compensated gap to the authored seal, not zero.
    function smooth(a,b,t){
      const u=Math.min(1,Math.max(0,(t-a)/(b-a)))
      return u*u*(3-2*u)
    }
    // Repeat the shader's spatial falloff on the actual sampled vertices,
    // including whether they fall inside the mask at all.
    const height=(p,v,project)=>{
      let y=p.y
      for(const k in v)y+=v[k]*(p.delta[k]||0)
      if(!project)return y
      const t=v[key],fit=p.y+p.delta[key]*t
      const radius=Math.hypot((Math.abs(p.x)-30)/17,(p.y-1600)/8)
      const mask=i<2?1-smooth(.94,1.66,radius):
        (1-smooth(11,23,Math.abs(p.x)))*(1-smooth(5,16,Math.abs(p.y-1534)))
      return y+(fit-y)*mask*t
    }
    const gap=(v,project)=>height(upper,v,project)-height(lower,v,project)
    return {key,ref,gap}
  })
}
for(const name of ['leo','nia']){
  const parts=await portrait(name),tests=margins(parts),v={}
  const face=createFace({bones:{},shapes:[...new Set(parts.flatMap(m=>Object.keys(m.morphTargetDictionary)))],
    shape:(k,x)=>v[k]=x},{name})
  const bank=createFaceMuscles(name)
  let cases=0,worst=0
  for(const key of Object.keys(faceMuscles)){
    bank.relax()
    bank.update(2)
    bank.set(key,'both',1)
    bank.set('zygomaticus major','both',.77)
    const pulls=bank.update(.4)
    const p={face:{pulls,lids:1}}
    face.update(p,{alive:false,mouth:{shapes:{viseme_PP:1}}})
    for(const test of tests){
      const closure=v[test.key]
      assert.equal(closure,1)
      const raw=test.gap(v)
      const projected=test.gap(v,true)
      worst=Math.max(worst,Math.abs(raw-test.ref))
      assert.ok(Math.abs(projected-test.ref)<.001)
      cases++
    }
  }
  console.log(name,cases,'central contacts, largest uncorrected departure',worst.toFixed(2),'mm')
}

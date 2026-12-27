// CPU fitting sweep. Rasterize both depths of each skinned piece, using real
// engine poses. This catches collapsed triangles and missing LODs. It does
// not stand in for a shaded frame or certify inter-layer collision.
import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {Scene,Vector3} from '../../../../web/vendor/three.module.min.js'
import {cases,fixture,pose} from '../gate2-poses.mjs'
import {garments} from '../../../../web/wardrobe.js'
import {motionMap} from '../../../../web/wearMotion.js'

const external=globalThis.fetch
globalThis.self=globalThis
globalThis.ProgressEvent??=class{}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
globalThis.fetch=async request=>{
  const url=new URL(request.url||request)
  if(url.protocol==='blob:')return external(request)
  assert.equal(url.protocol,'file:')
  return new Response(await readFile(url))
}

const rows=[],list=garments(),range=cases.map((_,i)=>i)
const info={contact:{},peaks:{},issues:[]},maxBySlot={},v=new Vector3()
const pair=await fixture(new Scene(),'casual',{createHair:null})
const dir=new URL('../../../../../work/wear/',import.meta.url)
await mkdir(dir,{recursive:true})
function raster(mesh,side,scale){
  const g=mesh.geometry,a=g.attributes,tri=g.index.array
  const size=scale*3,depth=new Float32Array(size*size).fill(Infinity)
  const xyz=new Float32Array(a.position.count*3)
  for(let i=0;i<a.position.count;i++){
    mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld)
    assert.ok(Number.isFinite(v.x+v.y+v.z)&&v.length()<3,mesh.name+' escaped the rig')
    xyz[i*3]=(1.5+side*v.x)*scale;xyz[i*3+1]=(2.75-v.y)*scale;xyz[i*3+2]=side*v.z
  }
  let visible=0,sum=0
  for(let j=0;j<tri.length;j+=3){
    const a=tri[j]*3,b=tri[j+1]*3,c=tri[j+2]*3
    const x=xyz[a],y=xyz[a+1],z=xyz[a+2],bx=xyz[b]-x,by=xyz[b+1]-y,cx=xyz[c]-x,cy=xyz[c+1]-y
    const area=bx*cy-by*cx
    if(Math.abs(area)<1e-7)continue
    const x1=Math.max(0,Math.ceil(x+Math.min(0,bx,cx))),x2=Math.min(size-1,x+Math.max(0,bx,cx))
    const y1=Math.max(0,Math.ceil(y+Math.min(0,by,cy))),y2=Math.min(size-1,y+Math.max(0,by,cy))
    for(let row=y1;row<=y2;row++)for(let col=x1;col<=x2;col++){
      const u=((col-x)*cy-(row-y)*cx)/area,w=((row-y)*bx-(col-x)*by)/area
      if(u<0||w<0||u+w>1)continue
      const k=col+size*row,d=z+(xyz[b+2]-z)*u+(xyz[c+2]-z)*w
      if(depth[k]===Infinity)visible++
      if(d<depth[k])depth[k]=d
    }
  }
  for(const z of depth)if(z!==Infinity)sum+=z
  return [visible,+(sum/Math.max(1,visible)).toFixed(4)]
}
for(const [i,person] of pair.entries()){
  const b=person.b
  if(process.argv.includes('--locked')){
    assert.ok(b.model.getObjectByName('Near_Shirt').geometry.hasAttribute('_shorts'))
    for(const [outfit,id] of [['sporty','training-shirt'],['evening',i?'summer-dress':'pullover'],['casual',i?'knit-top':'tee']]){
      b.setLook({outfit})
      assert.ok(await b.wear.ready)
      assert.equal(b.wear.meshes[0].name,'Wear_'+id)
    }
  }
  // The folded trim is still driven by the body, but cannot draw over
  // the replacement pocket or through the skirt.
  const binding=b.model.getObjectByName('Near_Hem')
  if(binding&&b.wear.meshes.length)assert.equal(binding.geometry.drawRange.count,0)
  // A pending live compile must leave the previous visible set attached.
  const before=b.wear.meshes.slice()
  let unlock
  b.wear.setPreparation(()=>new Promise(resolve=>{unlock=resolve}))
  const changing=b.wear.set(['tee','chinos','sneakers'])
  for(let step=0;step<200&&!unlock;step++)await new Promise(r=>setTimeout(r,2))
  assert.equal(typeof unlock,'function')
  assert.ok(before.every(m=>m.parent&&m.visible))
  unlock()
  assert.ok(await changing)
  b.wear.setPreparation(null)
  assert.ok(before.every(m=>!m.parent))
  for(const index of range){
    await b.wear.set([])
    b.setDetail('near')
    pose(person,cases[index],i,info)
    b.root.position.set(0,0,0)
    b.root.quaternion.identity()
    b.root.updateMatrixWorld(true)
    for(const level of ['near','far']){
      b.setDetail(level)
      for(const g of list){
        assert.ok(await b.wear.set([g.id]))
        b.root.updateMatrixWorld(true)
        const m=b.wear.meshes.find(m=>m.name==='Wear_'+g.id),geo=m.geometry
        const bytes=[geo.index,...Object.values(geo.attributes)].reduce((s,a)=>s+a.array.byteLength,0)
        const k=g.kinds[0]
        maxBySlot[k]=Math.max(maxBySlot[k]||0,bytes)
        for(const side of [1,-1]){
          const [pixels,z]=raster(m,side,level==='near'?160:80)
          rows.push([b.who,g.id,cases[index][0],level,side===1?'front':'back',pixels,z,geo.index.count/3,bytes])
        }
      }
    }
  }
  for(const g of list){
    b.setDetail('mid')
    assert.ok(await b.wear.set([g.id]))
    assert.ok(b.wear.meshes[0].geometry.index.count>0)
  }
  b.dispose()
}
const empty=rows.filter(r=>!r[5])
// Conservative upper bound includes incompatible slots, mipmapped weave,
// two printed overlays and one 256-square RGBA shadow allocation.
const bytes=motionMap.image.data.byteLength+Object.values(maxBySlot).reduce((a,b)=>a+b,0)+Math.ceil((256*256+384*256*2)*4*4/3)+256*256*4
const summary={views:rows.length,empty:empty.length,bytes,maxBySlot,issues:info.issues.slice(0,5)}
await writeFile(new URL('matrix.json',dir),JSON.stringify({summary,rows}))
console.log(summary)
assert.equal(rows.length,range.length*list.length*2*2*2)
assert.ok(bytes<35000000)
assert.equal(empty.length,0)
assert.deepEqual(info.issues,[])

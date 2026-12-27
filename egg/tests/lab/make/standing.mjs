// Export a relaxed frame of the actual movement solver for offline tailoring.
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {Scene,Matrix4,Mesh,Vector3} from '../../../web/vendor/three.module.min.js'
import {fixture,pose} from './pose-set.mjs'
const request=globalThis.fetch
globalThis.self=globalThis
globalThis.ProgressEvent??=class{}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
globalThis.fetch=async r=>{
  const url=new URL(r.url||r)
  if(url.protocol==='blob:')return request(r)
  if(url.protocol!=='file:')throw Error('Only files in the project')
  return new Response(await readFile(url))
}
const root='work/v2'
await mkdir(root,{recursive:true})
const group=await fixture(new Scene(),'casual',{createHair:null,createHead:null,skinMaterial:null})
for(const [index,person] of group.entries()){
  const {n,b}=person,report={contact:{palm:0,sole:0},issues:[],peaks:{}}
  const floor=process.argv[2]==='floor'
  pose(person,floor?['Floor',80,'sitdown']:['Standing',Number(process.argv[2]||63)],index,report,false)
  b.root.updateMatrixWorld(true)
  const inv=b.root.matrixWorld.clone().invert()
  const joints={},matrices={},parts={}
  for(const [i,bone] of b.skeleton.bones.entries()){
    const m=new Matrix4().multiplyMatrices(inv,bone.matrixWorld)
    joints[bone.name]=new Vector3().setFromMatrixPosition(m).toArray()
    matrices[bone.name]=m.multiply(b.skeleton.boneInverses[i]).toArray()
  }
  for(const mesh of b.meshes){
    if(!/^Near_(Arms|Pants|Shirt|Shoulders|Legs|Nails)$/.test(mesh.name))continue
    const {position,_musclea:a,_muscleb:c}=mesh.geometry.attributes
    const p=new Vector3(),delta=p.clone(),out=[]
    for(let i=0;i<position.count;i++){
      Mesh.prototype.getVertexPosition.call(mesh,i,p)
      for(const attr of [a,c])if(attr)p.addScaledVector(delta.fromBufferAttribute(attr,i),b.muscles.values[attr.getW(i)])
      mesh.applyBoneTransform(i,p).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv)
      out.push(p.toArray())
    }
    parts[mesh.name.slice(5)]=out
  }
  const d=(a,b)=>new Vector3().fromArray(joints[a+'_l']).sub(new Vector3().fromArray(joints[b+'_l']))
  const arm=d('lowerarm','upperarm'),fore=d('hand','lowerarm')
  const deg=180/Math.PI
  const angles={out:Math.atan2(Math.abs(arm.x),-arm.y)*deg,bend:arm.angleTo(fore)*deg,forward:Math.atan2(-fore.z,-fore.y)*deg}
  console.log(n,angles,...['upperarm','lowerarm','hand','thigh','calf','foot'].map(k=>joints[k+'_l'].map(x=>Math.round(1000*x))))
  await writeFile(root+'/'+(floor?'floor-':'')+b.who+'.json',JSON.stringify({joints,matrices,parts,angles}))
  b.dispose()
}

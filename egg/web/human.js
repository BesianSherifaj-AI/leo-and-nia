// A realistic body: one skinned model with named bones and face shapes. Owner: team 2.
// It only holds the body. motion.js moves the bones, face.js the face, soft.js the soft tissue.
import * as T from './vendor/three.module.min.js'
import {GLTFLoader} from './vendor/GLTFLoader.js'
import {clone} from './vendor/SkeletonUtils.js'

const files=new Map(),load=url=>{if(!files.has(url))files.set(url,new GLTFLoader().loadAsync(url));return files.get(url)}
const base=new URL('./models/',import.meta.url).href
// `who` picks the body: leo (man) or nia (woman). `look` holds the colours a host can change.
export async function loadHuman(who,look={},{quality='high',from=base}={}){
  const file=await load(from+who+'.glb'),model=clone(file.scene),root=new T.Group()
  // The file faces +Z. Inside the Egg a body with yaw 0 looks down -Z, and its right hand is at +X.
  model.rotation.y=Math.PI;root.add(model);root.updateMatrixWorld(true)
  const bones={},rest={},faces=[],meshes=[]
  model.traverse(o=>{
    if(o.isBone){bones[o.name]=o;rest[o.name]={p:o.position.clone(),q:o.quaternion.clone(),at:root.worldToLocal(o.getWorldPosition(new T.Vector3()))}}
    if(o.isSkinnedMesh){o.castShadow=o.receiveShadow=true;o.frustumCulled=false;meshes.push(o);if(o.morphTargetDictionary&&Object.keys(o.morphTargetDictionary).length)faces.push(o)}
  })
  return {who,root,model,bones,rest,faces,meshes,
    shapes:[...new Set(faces.flatMap(m=>Object.keys(m.morphTargetDictionary)))],
    shape(name,value){for(const m of faces){const i=m.morphTargetDictionary[name];if(i!==undefined)m.morphTargetInfluences[i]=value}},
    setLook(next){look={...look,...next}},setDetail(){},dispose(){root.removeFromParent()}}
}

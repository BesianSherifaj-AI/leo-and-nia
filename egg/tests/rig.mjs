// Read the same bind transforms as the viewer, without loading textures or starting WebGL.
import {readFile} from 'node:fs/promises'
import * as T from '../web/vendor/three.module.min.js'

export async function loadRig(who,from=new URL('../web/models/',import.meta.url)){
  const bytes=await readFile(new URL(who+'.glb',from))
  const glb=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
  const scene=glb.scenes[glb.scene??0],root=new T.Group(),model=new T.Group()
  root.add(model);model.rotation.y=Math.PI
  const bones={},rest={},skin=new Set(glb.skins.flatMap(s=>s.joints))
  function add(i,parent){
    const n=glb.nodes[i],o=skin.has(i)?new T.Bone():new T.Group()
    o.name=n.name;parent.add(o)
    if(n.matrix)new T.Matrix4().fromArray(n.matrix).decompose(o.position,o.quaternion,o.scale)
    if(n.translation)o.position.fromArray(n.translation)
    if(n.rotation)o.quaternion.fromArray(n.rotation)
    if(n.scale)o.scale.fromArray(n.scale)
    if(o.isBone)bones[n.name]=o
    for(const k of n.children||[])add(k,o)
  }
  for(const i of scene.nodes)add(i,model)
  root.updateMatrixWorld(true)
  for(const [name,b] of Object.entries(bones))rest[name]={p:b.position.clone(),q:b.quaternion.clone(),at:new T.Vector3().setFromMatrixPosition(b.matrixWorld)}
  return {who,root,model,bones,rest,marks:scene.extras?.marks||{},meshes:[],faces:[]}
}

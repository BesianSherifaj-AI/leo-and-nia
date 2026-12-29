// World-space geometry for both sides of the same mounted panel.
import * as T from './vendor/three.module.min.js'
import {clothTopology,cols,rows,rail} from './cloth-panel.js'

function weave(){
  const size=256,data=new Uint8Array(size*size*4)
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=Math.min(x,size-1-x),v=Math.min(y,size-1-y),hem=Math.min(u,v)
    const diamond=Math.abs(x%32-15.5)+Math.abs(y%32-15.5)
    const gold=hem<3||v>21&&v<25||v>34&&v<37
    const cream=hem===6||hem===7||v>=26&&v<=32&&diamond<10||diamond<2
    const dye=gold?[232,157,59]:cream?[255,231,185]:hem<10||v>19&&v<39?[22,58,75]:[32,123,133]
    const light=(((x+y)&1)?6:-6)+3*Math.sin(x*.8)+3*Math.cos(2*y)
    const a=(y*size+x)*4
    for(let j=0;j<3;j++)data[a+j]=Math.min(255,dye[j]+light)
    data[a+3]=255
  }
  const texture=new T.DataTexture(data,size,size)
  texture.colorSpace=T.SRGBColorSpace
  texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter
  texture.generateMipmaps=true;texture.needsUpdate=true
  return texture
}

export function createClothView(scene,keep){
  const root=new T.Group()
  root.name='Hanging fabric';root.visible=false;scene.add(root)
  const wood=keep(new T.MeshStandardMaterial({color:0x724630,roughness:.6}))
  const brass=keep(new T.MeshStandardMaterial({color:0xd79c55,roughness:.38,metalness:.5}))
  const rod=keep(new T.CylinderGeometry(1,1,1,16))
  const mount=new Map([[wood,[]],[brass,[]]])
  function part(x,y,r,h,mat,across=false){
    const transform=new T.Matrix4().makeRotationZ(across?Math.PI/2:0)
    transform.scale(new T.Vector3(r,h,r)).setPosition(rail.x+x,y,rail.z)
    mount.get(mat).push(transform)
  }
  for(const side of [-1,1]){
    const x=side*(rail.width/2+.072)
    part(x,.026,.14,.052,wood)
    part(x,rail.y/2,.024,rail.y,wood)
    part(x,.103,.036,.11,brass)
    part(x,rail.y,.036,.107,brass)
  }
  part(0,rail.y,.028,rail.width+.28,wood,true)
  for(let i=0;i<cols;i+=2)part(rail.width*(i/(cols-1)-.5),rail.y,.033,.028,brass,true)
  for(const [material,parts] of mount){
    const pieces=keep(new T.InstancedMesh(rod,material,parts.length))
    parts.forEach((matrix,i)=>pieces.setMatrixAt(i,matrix))
    pieces.receiveShadow=pieces.castShadow=true
    root.add(pieces)
  }

  const geometry=keep(new T.BufferGeometry())
  const positions=new T.BufferAttribute(new Float32Array(cols*rows*3),3).setUsage(T.DynamicDrawUsage)
  const index=new T.BufferAttribute(new Uint16Array((cols-1)*(rows-1)*6),1)
  const uv=[]
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++)uv.push(x/(cols-1),1-y/(rows-1))
  geometry.setAttribute('position',positions)
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setIndex(index)
  const material=keep(new T.MeshStandardMaterial({map:keep(weave()),roughness:.95,side:T.DoubleSide}))
  const mesh=new T.Mesh(geometry,material)
  mesh.castShadow=mesh.receiveShadow=true
  mesh.userData.clothPanel=true
  root.add(mesh)

  let previous,revision,cuts
  function update(c){
    root.visible=!!c
    if(!c||c===previous&&revision===c.rev)return
    positions.array.set(c.pos);positions.needsUpdate=true
    const key=c.broken.join(',')
    if(key!==cuts){
      const {indices}=clothTopology(c)
      // Zero the unused tail too. Three computes normals over the entire index.
      index.array.set(indices);index.array.fill(0,indices.length);index.needsUpdate=true
      geometry.setDrawRange(0,indices.length)
      cuts=key
    }
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()
    previous=c;revision=c.rev
  }
  return {update,mesh}
}

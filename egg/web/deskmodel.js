import * as T from './vendor/three.module.min.js'

// The second copy shares the GLB maps and keeps the visible geometry in eight
// draws. Merge the untextured hardware, leaving the chair and keybed movable.
export function compactDesk(source,keep){
  const root=new T.Group(),nodes={...source.nodes},tint=new T.Color('#d68a79'),fabric=new T.Color('#3f3a39')
  const material=keep(new T.MeshStandardMaterial({vertexColors:true,roughness:.64,metalness:.22}))
  const point=new T.Vector3(),normal=new T.Vector3(),matrix=new T.Matrix3(),transform=new T.Matrix4()
  function batch(meshes,parent,inRoot){
    const p=[],n=[],c=[],ids=[]
    for(const mesh of meshes){
      const offset=p.length/3,{position,normal:directions}=mesh.geometry.attributes
      if(inRoot)transform.multiplyMatrices(mesh.parent.matrix,mesh.matrix);else transform.copy(mesh.matrix)
      matrix.getNormalMatrix(transform)
      const name=mesh.material.name,color=name==='woven'?fabric:['lathe brass','activity'].includes(name)?tint:mesh.material.color
      for(let i=0;i<position.count;i++){
        point.fromBufferAttribute(position,i).applyMatrix4(transform);p.push(point.x,point.y,point.z)
        normal.fromBufferAttribute(directions,i).applyNormalMatrix(matrix);n.push(normal.x,normal.y,normal.z)
        c.push(color.r,color.g,color.b)
      }
      const index=mesh.geometry.index
      if(index)for(const i of index.array)ids.push(offset+i)
      else for(let i=0;i<position.count;i++)ids.push(offset+i)
    }
    const g=keep(new T.BufferGeometry())
    for(const [key,data] of [['position',p],['normal',n],['color',c]])g.setAttribute(key,new T.Float32BufferAttribute(data,3))
    g.setIndex(ids)
    const mesh=new T.Mesh(g,material)
    mesh.receiveShadow=true;parent.add(mesh)
  }
  const fixed=[]
  for(const name of ['workstation','fan_0','fan_1','fan_2']){
    const node=nodes[name]
    for(const mesh of node.children){
      if(mesh.material.name==='rift oak'||mesh.material.transparent){
        const copy=new T.Mesh(mesh.geometry,mesh.material)
        copy.applyMatrix4(transform.multiplyMatrices(node.matrix,mesh.matrix));copy.receiveShadow=true;root.add(copy)
      }else fixed.push(mesh)
    }
  }
  batch(fixed,root,true)
  const chair=new T.Group(),base=nodes.chair
  chair.position.copy(base.position);chair.quaternion.copy(base.quaternion);root.add(chair)
  batch(base.children.filter(mesh=>!mesh.material.map),chair,false)
  for(const mesh of base.children)if(mesh.material.map){
    const copy=new T.Mesh(mesh.geometry,mesh.material)
    copy.receiveShadow=true;chair.add(copy)
  }
  nodes.chair=chair
  for(const name of ['screen','portrait']){
    nodes[name]=nodes[name].clone();root.add(nodes[name])
  }
  return {root,nodes}
}

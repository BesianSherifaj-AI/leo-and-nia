import * as T from './vendor/three.module.min.js'
import {relative} from './vehicle.js'

// Short lived marks belong to the viewer. The dent depth belongs to the save.
export function vehicleEffects(parent,root,m){
  const group=new T.Group();parent.add(group)
  const cap=84,wake=m.kind==='boat'
  const marks=new T.InstancedMesh(new T.PlaneGeometry(wake?.12:.162,.36).rotateX(-Math.PI/2),
    new T.MeshBasicMaterial({color:wake?0xc1e2dc:0x19171a,transparent:true,opacity:wake?.41:.34,depthWrite:false}),cap)
  const dust=new T.InstancedMesh(new T.IcosahedronGeometry(.1,0),
    new T.MeshBasicMaterial({color:wake?0xc0d5d8:0xbeaa89,transparent:true,opacity:.097,depthWrite:false}),32)
  const d=new T.Object3D(),track=[],cloud=[]
  for(const mesh of [marks,dust]){mesh.frustumCulled=false;mesh.count=0;group.add(mesh)}
  const lights=new T.Mesh(new T.PlaneGeometry(6,9).rotateX(-Math.PI/2),new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:'varying vec2 v; void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 v;
      void main(){
        vec2 q=vec2(abs(v.x-.5)-.098,v.y);
        float cone=1.-smoothstep(.012,.071+q.y*.37,abs(q.x));
        gl_FragColor=vec4(.93,.88,.7,cone*.17*smoothstep(.0,.11,q.y)*(1.-smoothstep(.06,.97,q.y)));
      }`}))
  lights.position.set(0,.03,-m.length/2-4.29);root.add(lights)
  let last=null
  function update(q,time){
    lights.visible=!!q.lights&&!wake
    if(last==null||Math.abs(q.turned-last)>.29){
      last=q.turned
      if(Math.abs(q.v)>.9)for(const s of [-1,1]){
        const pt=relative(q,s*(m.width*.5-.13),m.base*.5)
        if(wake||q.brake||Math.abs(q.roll)>.032)track.push({...pt,at:time,yaw:q.yaw})
        if(wake||Math.abs(q.v)>3)cloud.push({...pt,at:time,side:s})
      }
    }
    while(track.length>cap||track.length&&track[0].at<time-(wake?.8:16))track.shift()
    while(cloud.length>32||cloud.length&&cloud[0].at<time-.78)cloud.shift()
    for(const [list,mesh] of [[track,marks],[cloud,dust]]){
      mesh.count=list.length
      for(let i=0;i<list.length;i++){
        const a=list[i],t=time-a.at
        if(mesh===marks){d.position.set(a.x,.027,a.z);d.rotation.set(0,-a.yaw,0);d.scale.set(1,1,1)}
        else{
          d.position.set(a.x+.27*t*a.side,.12+.44*t,a.z+.12*Math.sin(t*3+i))
          d.scale.setScalar(2.8*Math.sin(Math.PI*t/.78));d.rotation.set(i,t*2,0)
        }
        d.updateMatrix();mesh.setMatrixAt(i,d.matrix)
      }
      if(list.length)mesh.instanceMatrix.needsUpdate=true
    }
  }
  function dispose(){
    for(const o of [dust,marks]){o.dispose();o.material.dispose();o.geometry.dispose()}
    group.removeFromParent()
  }
  return {update,dispose}
}
export function dents(p,damage,mat,m){
  if((p.damage||0)===(damage||0))return
  p.damage=damage
  for(const mesh of p.coach.children)if(mesh.material===mat.paint){
    const g=mesh.geometry,a=g.attributes.position
    const base=mesh.userData.rest??=a.array.slice()
    for(let i=0;i<a.count;i++){
      const [x,y,z]=[base[3*i],base[3*i+1],base[3*i+2]]
      const d=((x+.27)/.3)**2+((y-.48)/.28)**2+((z+m.length/2)/.34)**2
      a.setZ(i,z+.25*damage*Math.exp(-d*1.38))
    }
    a.needsUpdate=true;g.computeVertexNormals()
  }
}

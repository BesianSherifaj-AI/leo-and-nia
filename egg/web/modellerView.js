import * as T from './vendor/three.module.min.js'
import {shade} from './modellerMesh.js'

// Distance to the two nearest cells. The thin boundary is crazing in the glaze.
const glaze=`
  vec3 glazePoint=2.1*q+.06*vec3(sin(q.y*8.),sin(q.z*8.),sin(q.x*8.));
  vec3 glazeCell=floor(glazePoint),glazeUV=fract(glazePoint);
  float near1=10.,near2=10.;
  for(int k=-1;k<=1;k++)for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
    vec3 cell=vec3(float(i),float(j),float(k));
    vec3 seed=fract((glazeCell+cell)*vec3(.1031,.11369,.13787));
    seed+=dot(seed,seed.yzx+19.19);
    vec3 delta=cell+.13+.74*fract((seed.xxy+seed.yzz)*seed.zyx)-glazeUV;
    float dist2=dot(delta,delta);
    near2=min(near2,max(near1,dist2));near1=min(near1,dist2);
  }
  float gap=near2-near1;
  float crackle=1.-smoothstep(.003,.024+fwidth(gap)*.35,gap);
  diffuseColor.rgb*=1.+.13*(near1-.35)-.19*crackle;
`

// Each hinge rotates about a point in design space. Far copies keep the same finish.
export function modelObject(parent,model,span,id,keep=x=>x){
  const object=new T.Group(),joints=[],surfaces=new Map()
  object.scale.setScalar(span/model.box.span)
  const centre=new T.Vector3(...model.box.center);centre.y=model.box.lo[1]
  object.position.copy(centre).multiplyScalar(-object.scale.x)
  parent.add(object)
  for(const p of model.parts){
    const f=p.finish,j=p.joint
    let mat=surfaces.get(p.material)
    if(!mat){
      const lit=p.material==='opal light'||!!f.glow,glassy=p.material==='glass'||!!f.clear
      mat=keep(new T.MeshStandardMaterial({color:f.color,roughness:f.rough,metalness:f.metal,transparent:glassy,
        opacity:glassy?.48:1,depthWrite:!glassy,emissive:lit?f.color:0,emissiveIntensity:lit?1.3:0}))
      if(/walnut|wood|oak|terracotta|stone|jade|brass/.test(p.material)){
        const wood=/walnut|wood|oak/.test(p.material)
        mat.onBeforeCompile=shader=>{
          shader.vertexShader='varying vec3 modelPos;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nmodelPos=position;')
          shader.fragmentShader='varying vec3 modelPos;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
            vec3 q=modelPos*${(28/model.box.span).toFixed(6)};
            float pores=fract(sin(dot(floor(q*41.), vec3(15.2,72.6,13.8)))*6523.43);
            float grain=sin(19.*q.x+3.*sin(.7*q.y+q.z)+1.6*sin(7.*q.z+q.y));
            ${p.material==='brass'?'diffuseColor.rgb*=1.+.049*sin(68.*length(q.xyz));':''}
            ${p.material==='jade'?glaze:''}
            ${p.material==='terracotta'?'diffuseColor.rgb*=1.+.26*(pores-.5)+.045*grain;':''}
            float wave=sin(q.x*3.8+2.2*sin(.28*q.y+.41*q.z)+.14*grain);
            diffuseColor.rgb*=1.+(pores-.5)*.12+${wood?'(.085*grain+.12*wave)':'.025*wave'};
          `)
        }
        mat.customProgramCacheKey=()=>p.material+'_'+model.box.span
      }
      surfaces.set(p.material,mat)
    }
    function mesh(far){
      const m=shade(p,far),g=new T.BufferGeometry(),uv=new Float32Array(m.positions.length*2/3)
      for(let i=0;i<m.positions.length;i+=3){
        const a=Math.abs(m.normals[i]),b=Math.abs(m.normals[i+1]),c=Math.abs(m.normals[i+2])
        const axis=a>b&&a>c?0:b>c?1:2
        uv[i/3*2]=m.positions[i+(axis+1)%3]/20;uv[i/3*2+1]=m.positions[i+(axis+2)%3]/20
      }
      g.setAttribute('position',new T.BufferAttribute(m.positions,3));g.setAttribute('normal',new T.BufferAttribute(m.normals,3))
      g.setAttribute('uv',new T.BufferAttribute(uv,2));g.setIndex(new T.BufferAttribute(m.indices,1))
      const node=new T.Mesh(g,mat)
      node.castShadow=node.receiveShadow=true;node.userData.thing=id
      return node
    }
    let node=mesh(false)
    if(p.far){
      const lod=new T.LOD()
      lod.addLevel(node,0);lod.addLevel(mesh(true),10,.12)
      lod.update=function(camera){
        this.levels[1].distance=Math.max(2,14*model.box.span*this.matrixWorld.getMaxScaleOnAxis())
        T.LOD.prototype.update.call(this,camera)
      }
      node=lod
    }
    if(j){
      const pivot=new T.Group(),axis=new T.Vector3(...j.axis)
      pivot.position.fromArray(j.pivot);node.position.copy(pivot.position).negate()
      const swing=j.degrees*Math.PI/180
      pivot.add(node);object.add(pivot)
      joints.push(t=>pivot.setRotationFromAxisAngle(axis,swing?Math.sin(t)*swing:t))
    }else object.add(node)
  }
  return {object,pose:t=>{for(const turn of joints)turn(t)}}
}

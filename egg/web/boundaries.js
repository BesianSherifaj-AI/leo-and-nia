import {oldLots} from './valley.js'
// Display only. The host toolbar owns the tool, the engine owns the action.
// The stream and the residents' eyes have no toolbar.
import * as T from './vendor/three.module.min.js'
import {makers,lots,onArena} from './places.js'
import {B} from './grid.js'

export function guideLines(host,people){
  const lines=[]
  function square(x,z,n){
    const h=n*B
    for(let j=-n;j<=n;j++){
      const v=j*B
      lines.push(x+v,0,z-h,x+v,0,z+h,x-h,0,z+v,x+h,0,z+v)
    }
  }
  if(host)square(makers.x,makers.z,makers.half/B)
  else for(const p of Object.values(people)){
    if(!p.away&&p.action?.op==='blocks')square(Math.round(p.x/B)*B,Math.round(p.z/B)*B,5)
  }
  return lines
}

export function boundaries(parent,make){
  const {keep,group,box,bake}=make
  // A short peg with a pale cut end and a single sagging cord per side.
  const template=group(parent),h=3.85
  for(let i=0;i<4;i++){
    const side=group(template);side.rotation.y=i*Math.PI/2
    box(side,0x936542,h,.083,h,.044,.22,.044)
    box(side,0xe1c490,h,.17,h,.046,.018,.046)
    box(side,0xbb956f,h,.198,h,.044,.011,.044)
    for(let j=0;j<6;j++){
      const y=k=>.153-.092*Math.sin(k*Math.PI/6)
      const piece=box(side,0xd2bb8a,h,(y(j)+y(j+1))/2,h*(j-2.5)/3,.006,.007,h/3+.003)
      piece.rotation.x=Math.atan((y(j)-y(j+1))*3/h)
    }
  }
  const frame=bake(template,false)
  template.removeFromParent()
  const stakes=keep(new T.InstancedMesh(frame.geometry,frame.material,lots.length+1))
  const transform=new T.Matrix4()
  let lastSite
  function updateStakes(s){
    const a=s.arenaSite,key=a?a.x+','+a.z:''
    if(lastSite===key)return
    lastSite=key
    let count=0
    // These are survey cords, independent from all models, signs and buildings.
    for(const l of [...lots.slice(0,oldLots),makers]){
      const f=l===makers?makers.half/h:1
      if(onArena(s,l.x,l.z,h*f*Math.SQRT2))continue
      transform.makeRotationY(l.yaw||0).scale(new T.Vector3(f,1,f)).setPosition(l.x,0,l.z)
      stakes.setMatrixAt(count++,transform)
    }
    stakes.count=count;stakes.instanceMatrix.needsUpdate=true
  }
  stakes.receiveShadow=true;stakes.frustumCulled=false;parent.add(stakes)
  const g=keep(new T.BufferGeometry()),attr=new T.Float32BufferAttribute(23*44*3,3).setUsage(T.DynamicDrawUsage)
  g.setAttribute('position',attr);g.setDrawRange(0,0)
  const mat=keep(new T.LineBasicMaterial({color:0xfff2cd,opacity:.295,transparent:true,depthWrite:false}))
  const guide=new T.LineSegments(g,mat)
  guide.position.y=-.009;guide.name='Block grid';parent.add(guide)
  let previous='',button
  return s=>{
    updateStakes(s)
    const people=s.people
    if(!button?.isConnected)button=document.getElementById('tools')?.querySelector('button[value="build"]')
    const host=button?.getAttribute('aria-pressed')==='true'
    let key=host?'field':''
    if(!host)for(const name in people){
      const p=people[name]
      if(!p.away&&p.action?.op==='blocks')key+=Math.round(p.x/B)+','+Math.round(p.z/B)+'/'
    }
    guide.visible=!!key
    if(key===previous)return
    previous=key
    const points=guideLines(host,people)
    attr.array.set(points);attr.needsUpdate=true;g.setDrawRange(0,points.length/3)
    if(points.length){
      const box=new T.Box3(),v=new T.Vector3()
      for(let i=0;i<points.length;i+=3)box.expandByPoint(v.fromArray(points,i))
      g.boundingSphere=box.getBoundingSphere(new T.Sphere())
    }
  }
}

// Viewer-only. Each hand follows its actual published pose, even on a failed attempt.
import * as T from './vendor/three.module.min.js'
import {kinds,B} from './grid.js'

export function createBuildFX(parent,keep,geometry){
  const hands=[],dust=[],particle=new T.Object3D(),tint=new T.Color()
  const box=keep(new T.BoxGeometry(B,B,B)),wire=keep(new T.EdgesGeometry(box))
  const chips=new T.InstancedMesh(keep(new T.IcosahedronGeometry(.014,0)),keep(new T.MeshStandardMaterial({roughness:.92})),96)
  chips.count=0;chips.frustumCulled=false;parent.add(keep(chips))
  function pair(){
    const line=new T.LineSegments(wire,keep(new T.LineBasicMaterial({transparent:true,opacity:.65,depthWrite:false})))
    const held=new T.Mesh(box,keep(new T.MeshStandardMaterial({roughness:.72})))
    parent.add(line,held)
    return {line,held}
  }
  const shapes=new Map()
  function shape(id,k){
    if(!k||k.form==='cube'&&!k.part)return [box,wire]
    if(!shapes.has(id)){
      const g=keep(geometry(id,'far').scale(B,B,B))
      shapes.set(id,[g,keep(new T.EdgesGeometry(g,28))])
    }
    return shapes.get(id)
  }
  let last=0
  return s=>{
    let i=0
    for(const p of Object.values(s.people||{})){
      const a=p.action?.piece
      if(!a||p.away||!p.hand)continue
      const {line,held}=hands[i]??=pair()
      i++;line.visible=true;line.position.set(a.x,a.y,a.z)
      line.material.color.set(a.invalid?0xe78662:0x7ee4cc)
      held.visible=!!a.kind&&!p.held
      if(!held.visible){line.geometry=wire;line.rotation.y=0;continue}
      const k=kinds[a.kind],u=a.u||0
      const [piece,edges]=shape(a.kind,k)
      line.geometry=edges;held.geometry=piece
      line.rotation.y=a.dir<4?-a.dir*Math.PI/2:0
      held.material.color.set(k?.color||'#ad9468')
      held.material.metalness=k?.family==='metal'?.74:0
      held.position.copy(p.hand)
      const reach=held.position.distanceTo(line.position)
      // Where the arm cannot reach, retain a small sample in the palm.
      if(reach<.6)held.position.lerp(line.position,u*u)
      const r=.24+(reach<.6?.74*u*u:0)
      held.scale.setScalar(r)
      held.rotation.y=line.rotation.y-(1-u)*p.yaw
    }
    for(;i<hands.length;i++)hands[i].line.visible=hands[i].held.visible=false
    for(const q of s.shots||[])if(q.block&&q.id>last){
      last=q.id;dust.push(q);if(dust.length>12)dust.shift()
    }
    if(!dust.length&&!chips.count)return
    let n=0
    for(let j=dust.length-1;j>=0;j--){
      const q=dust[j],t=s.time-q.at
      if(t>.38||t<-.25){dust.splice(j,1);continue}
      const k=kinds[q.block]
      tint.set(k?.color||'#ae9a83').multiplyScalar(1.2)
      for(let b=0;b<8;b++){
        const a=q.id*17+b*2.4,r=.23+t*(.22+b*.055)
        particle.position.set(q.x+Math.cos(a)*r,q.y+.19+(.38+b*.15)*t-4.9*t*t,q.z+Math.sin(a)*r)
        particle.scale.setScalar(Math.max(.01,1-t/.38)*(k?.family==='nature'?1.4:.8))
        particle.rotation.set(a,t*8,a*t);particle.updateMatrix()
        chips.setMatrixAt(n,particle.matrix);chips.setColorAt(n++,tint)
      }
    }
    chips.count=n;chips.instanceMatrix.needsUpdate=true
    if(chips.instanceColor)chips.instanceColor.needsUpdate=true
  }
}

// Measure rays from the actual loaded eye bones, removing their bind axes.
// Use the other rig's measured midpoint as the goal, just like bodies.update.
import {Vector3,Quaternion} from '../../web/vendor/three.module.min.js'
import {stepFocus} from '../../web/focus.js'
import {attention,applyAttention} from '../../web/attention.js'
import {snapPose} from '../../web/engine.js'

function probes(body){
  return ['eye_l','eye_r','head'].map(k=>{
    const b=body.bones[k],bind=new Quaternion()
    for(let a=b;a&&a!==body.root;a=a.parent)bind.premultiply(body.rest[a.name]?.q||a.quaternion)
    bind.invert()
    return {at:()=>b.getWorldPosition(new Vector3()),ray:()=>new Vector3(0,0,-1).applyQuaternion(b.getWorldQuaternion(new Quaternion()).multiply(bind))}
  })
}
const degrees=180/Math.PI
export function measure({s,people,step,camera,scene,picture}){
  if(people.length!==2)throw Error('Use who=both')
  const sensors=people.map(o=>probes(o.body)),result={}
  const midpoint=([a,b])=>a.at().lerp(b.at(),.5)
  s.people.You.away=true
  for(const [i,{n}] of people.entries()){
    const p=s.people[n]
    Object.assign(p,{x:i?.32:-.32,z:i?.35:2.2,yaw:i?Math.PI:0,pitch:0})
    snapPose(s,n)
  }
  step(0)
  for(const [i,{n}] of people.entries()){
    const other=people[1-i].n
    const issue=applyAttention(s,n,[{eyes:'contact '+other}],attention(s,n,true))
    if(issue.length)throw Error(issue.join())
  }
  const start=sensors.map(eyes=>eyes.map(e=>e.ray()))
  for(let frame=1;frame<=72;frame++){
    s.time+=1/60
    for(const [i,{n,motion,face}] of people.entries()){
      const p=s.people[n],info={name:n,dt:1/60,alive:true,s,t:s.time}
      stepFocus(s,n,1/60)
      const at=midpoint(sensors[1-i])
      const q={...p,face:{...p.face,gaze:{...p.face.gaze,point:at}}}
      motion.update(q,info);face.update(q,info)
      if(frame===4)result[n+' travel at 67ms']=sensors[i].map((e,k)=>+(e.ray().angleTo(start[i][k])*degrees).toFixed(3))
    }
  }
  for(const [i,{n}] of people.entries()){
    result[n+' error deg']=sensors[i].slice(0,2).map(e=>+(e.ray().angleTo(midpoint(sensors[1-i]).sub(e.at()))*degrees).toFixed(3))
  }
  camera.position.set(2.85,1.6,.52);camera.lookAt(0,1.52,1.25);camera.fov=29
  camera.updateProjectionMatrix()
  window.lab.step=()=>picture.render(scene,camera,0)
  window.lab.step()
  return result
}

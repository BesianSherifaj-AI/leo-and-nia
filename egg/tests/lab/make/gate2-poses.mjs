// Offline, dressed lab fixtures only. Neither the viewer nor a save imports these.
import {Quaternion,Vector3} from '../../../web/vendor/three.module.min.js'
import {createWorld,enqueue,snapPose,tick} from '../../../web/engine.js'
import {createMotion} from '../../../web/motion.js'
import {createFace} from '../../../web/face.js'
import {createSoft} from '../../../web/soft.js'
export {fixture} from './pose-set.mjs'

export const cases=[
  ['Arms down',12,'down'],['Forward',15,'forward'],['Side',15,'side'],['Overhead',15,'overhead'],
  ['Across chest',18,'across'],['Hands on hips',18,'hips'],['Elbow 90',18,'curl',90],['Elbow 140',18,'curl',140],
  ['Deep squat',60,'crouch'],['Sitting',90,'sit'],['Lying',170,'lie'],['Kneeling',18,'kneel'],
  ['Walking',49,'walk'],['Running',39,'run'],['Piano',90,'keys'],['Hug',53,'greet']
]
const dt=1/60,rad=Math.PI/180
function world(n,op){
  const s=createWorld(),p=s.people[n],bench=op==='sit'||op==='keys'
  for(const [name,q] of Object.entries(s.people))q.away=name!==n
  if(op==='greet'){
    for(const name of ['Leo','Nia']){
      const sign=name==='Leo'?-1:1
      Object.assign(s.people[name],{away:false,x:.297*sign,z:0,yaw:-sign*Math.PI/2})
      snapPose(s,name)
    }
    for(const name of ['Leo','Nia'])enqueue(s,name,[{op,kind:'hug',to:name==='Leo'?'Nia':'Leo'}])
    return s
  }
  Object.assign(p,bench?{x:-3,z:-.835,yaw:Math.PI}:{x:0,z:2,yaw:0})
  snapPose(s,n)
  if(bench)enqueue(s,n,[{op:'sit',target:'bench'}])
  if(op==='lie')enqueue(s,n,[{op:'sitdown'},{op:'lie'}])
  if(op==='walk')enqueue(s,n,[{op,amount:2}])
  if(op==='run')enqueue(s,n,[{op:'go',to:{x:0,z:-2.5},run:true}])
  if(op==='crouch')enqueue(s,n,[{op,amount:.62}])
  return s
}

// Targets use the same world-space palm, knee and elbow hints as the renderer.
export function targets(p,op,angle,b){
  if(!['forward','side','overhead','across','hips','curl','kneel','keys','greet'].includes(op))return p
  const q={...p,motor:{...p.motor},elbows:{}}
  const c=Math.cos(p.yaw),s=Math.sin(p.yaw)
  const point=(x,y,z)=>({x:p.x+c*x+s*z,y:p.y+y,z:p.z+s*x-c*z})
  if(op==='kneel'){
    q.crouch=b.rest.pelvis.at.y-(b.who==='leo'?.496:.458)
    q.motor={lean:.08,advance:.194*q.crouch/.64}
    q.feet={};q.knees={}
  }
  for(const sign of [-1,1]){
    const side=sign===1?'right':'left',hand=sign===1?'hand':'left'
    const at=(x,y,z)=>point(x*sign,y,z)
    const k='_'+side[0]
    const shoulder=b.rest['upperarm'+k].at,h=shoulder.y
    const upper=b.rest['lowerarm'+k].p.length(),fore=b.rest['hand'+k].p.length()
    const palm=new Vector3().fromArray(b.marks['palm'+k]).length()
    const length=upper+fore+palm,wide=Math.abs(shoulder.x)
    const norm={x:-sign*c,y:0,z:-sign*s}
    q.motor[side]={busy:true,normal:norm}
    if(op==='forward')q[hand]=at(wide,h,length+.028)
    if(op==='side'){
      q[hand]=at(wide+length-.002,h,.018)
      q.motor[side].normal={x:0,y:-1,z:0}
    }
    if(op==='overhead')q[hand]=at(wide+.043,h+length+.039,.036)
    if(op==='across'){
      q[hand]=at(-.157,h-(sign===1?.105:.215),.337)
      q.elbows[side]=at(.292,h-.197,.386)
      q.motor[side].normal={x:0,y:0,z:1}
    }
    if(op==='hips'){
      q[hand]=at((b.who==='leo'?.225:.217)+.024*sign,b.rest.pelvis.at.y+.053,.100)
      q.elbows[side]=at(.36,h-.259,-.115)
      q.motor[side].normal={x:-.86*sign*c-.51*s,y:0,z:-.86*sign*s+.51*c}
      q.motor[side].musicAim={x:-.446*sign*c+.752*s,y:-.484,z:-.446*sign*s-.752*c}
    }
    if(op==='curl'){
      const a=angle*rad
      q[hand]=at(wide+.032,h-upper-.011-(fore+palm)*Math.cos(a),.006+(fore+palm)*Math.sin(a))
      q.elbows[side]=at(wide+.031,h-upper,.002)
    }
    if(op==='kneel'){
      q.feet[side]={...at(.12,.18,b.who==='leo'?-.545:-.497),yaw:0,roll:-1.83}
      q.knees[side]=at(.117,.053,.03)
      q[hand]=at(.31,h-q.crouch-.503,.151)
    }
    if(op==='greet'){
      // Work around the other person's ribs, below the chin. The crossed
      // elbows take different heights as they would in a real embrace.
      const tall=b.who==='leo'
      q[hand]=at(.119,tall?1.25:1.095,.664)
      q.elbows[side]=at(.431,tall?1.172:1.013,.292)
      q.motor[side].normal={x:-s,y:0,z:c}
      q.motor[side].musicAim={x:-sign*c,y:-.075,z:-sign*s}
    }
    if(op==='keys'){
      q[hand]=at(.163,.81,.435)
      q.motor[side]={busy:true,normal:{x:0,y:-1,z:0},keyed:1,axis:{x:s,y:0,z:-c}}
    }
  }
  return q
}

// A palm target alone cannot guarantee the requested joint angle on both rigs.
// Keep the solved hinge plane and forearm roll, rotate by the measured residual.
function flex(b,angle){
  for(const side of ['_l','_r']){
    const mid=b.bones['lowerarm'+side],tip=b.bones['hand'+side]
    const a=mid.position.clone().normalize(),d=tip.position.clone().normalize().applyQuaternion(mid.quaternion)
    const axis=new Vector3().crossVectors(a,d).normalize()
    mid.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis,angle*rad-a.angleTo(d)))
  }
}
export function controller({n,b}){
  b.root.position.set(0,0,0)
  b.root.quaternion.identity()
  for(const [key,bone] of Object.entries(b.bones)){
    bone.position.copy(b.rest[key].p)
    bone.quaternion.copy(b.rest[key].q)
    bone.scale.copy(b.rest[key].scale)
  }
  for(const k of b.shapes)b.shape(k,0)
  b.root.updateMatrixWorld(true)
  const motion=createMotion(b),face=createFace(b,{name:n}),soft=createSoft(b,{firm:n==='Leo'})
  return (p,info,angle)=>{
    motion.update(p,info)
    if(angle)flex(b,angle)
    face.update(p,info)
    soft.update(info.dt,p,info)
    b.update(info.dt,p,info)
    b.root.updateMatrixWorld(true)
  }
}
export function pose(person,entry,index,report={issues:[]}){
  const {n,b,prop,seat}=person,[label,count,op,angle]=entry
  const s=world(n,op),p=s.people[n],update=controller(person)
  for(let k=0;k<count;k++){
    tick(s,dt)
    update(targets(p,op,angle,b),{t:s.time,dt,alive:true,s,name:n},angle)
  }
  if(op==='greet'&&!p.action?.joined||op==='lie'&&!(p.recline>=.99)||
    (op==='sit'||op==='keys')&&!p.seated||op==='run'&&!(p.action?.runSpeed>2.8)||
    op==='crouch'&&p.crouch<.61)report.issues.push(n+' missed '+label)
  for(const bone of Object.values(b.bones))if(!bone.matrixWorld.elements.every(Number.isFinite))
    throw Error(n+' '+label+' '+bone.name)
  if(prop)prop.visible=false
  if(seat)seat.visible=false
  return p
}

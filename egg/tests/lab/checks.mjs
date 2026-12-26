import './lab.js'
import {enqueue,halt,tick,snapPose} from '../../web/engine.js'
import {start as startCues,step as stepCues} from '../../web/express.js'
import {mouthAt} from '../../web/sound.js'
import {contacts,clothing} from './measure.mjs'

const lab=window.lab,{T,s,scene,camera}=lab,o=lab.people[0],{body,n}=o,p=s.people[n]
const q=new URLSearchParams(location.search),task=q.get('task')||'portrait'
const events=JSON.parse(q.get('track')||'[]'),speech=[],probe=contacts(body)
const actions=[],timeline=JSON.parse(q.get('timeline')),cues=JSON.parse(q.get('cues'))
let cube
if(task==='carry'){
  Object.assign(p,{x:0,z:0,yaw:0})
  Object.assign(s.items.cube,{x:0,y:.26,z:-.54})
  cube=new T.Mesh(new T.BoxGeometry(.52,.52,.52),new T.MeshStandardMaterial({color:0xcb904b}))
  cube.castShadow=cube.receiveShadow=true;scene.add(cube)
  actions.push({op:'take',target:'cube'},{op:'walk',amount:1.5})
}
if(task==='hug'){
  if(lab.people.length!==2)throw Error('A hug requires who=both')
  for(const {n} of lab.people){
    const sign=n==='Leo'?-1:1
    Object.assign(s.people[n],{x:.297*sign,z:0,yaw:-sign*Math.PI/2})
    snapPose(s,n)
  }
}
if(task==='sit'){
  Object.assign(p,{x:-3,z:-.835,yaw:Math.PI})
  const seat=new T.Mesh(new T.BoxGeometry(2.4,.09,.6),new T.MeshStandardMaterial({color:0x79503a}))
  seat.position.set(-3,.455,-1.5);seat.receiveShadow=true;scene.add(seat)
  actions.push({op:'sit',target:'bench'})
}
if(task==='walk')actions.push({op:'walk',amount:2})
if(task==='pose')for(const [joint,amount] of [['leftElbow',82],['rightElbow',95],['leftHip',42],['leftKnee',70],
  ['leftKnee',0],['leftHip',0],['rightHip',42],['rightKnee',70]])actions.push({op:'pose',joint,amount})
halt(s,n);snapPose(s,n);tick(s,1/60)
if(actions.length)enqueue(s,n,actions)
if(task==='hug')for(const {n} of lab.people)enqueue(s,n,[{op:'greet',kind:'hug',to:n==='Leo'?'Nia':'Leo'}])
if(cues)startCues(s,n,cues)
body.root.scale.setScalar(s.cast[n].look.size)
body.setDetail('near')
const start=p.z
let swing=false,cloth,frames=0

// Track the strongest actual vowel vertex in head space, independently of output weights.
function lipPoint(){
  let best=0,point
  for(const m of body.faces){
    const g=m.geometry,idx=m.morphTargetDictionary.viseme_aa
    const a=g.morphAttributes.position?.[idx]
    if(!a||!/skin|face|head|lip/i.test(m.material.name+' '+m.name))continue
    const d=new T.Vector3(),base=new T.Vector3()
    for(let i=0;i<a.count;i++){
      d.fromBufferAttribute(a,i)
      if(!g.morphTargetsRelative)d.sub(base.fromBufferAttribute(g.attributes.position,i))
      if(d.lengthSq()<=best)continue
      best=d.lengthSq()
      point=()=>body.bones.head.worldToLocal(m.getVertexPosition(i,new T.Vector3()).applyMatrix4(m.matrixWorld))
    }
  }
  return point
}
const point=(events.length||timeline)&&lipPoint()
const update=o.motion.update.bind(o.motion)
o.motion.update=(state,info)=>{
  if(cues)stepCues(s,info.dt)
  if(timeline){
    info.mouth=mouthAt(timeline,info.t)
    state.speaking=!!info.mouth
  }else if(events.length){
    const e=events.findLast(([at])=>at<=info.t*1000)
    state.speaking=!!e&&e[1]!=='sil'
    info.mouth=state.speaking?{shapes:{['viseme_'+e[1]]:1}}:null
  }
  update(state,info)
}
const weight=id=>Math.max(0,...body.faces.map(m=>m.morphTargetInfluences[m.morphTargetDictionary[id]]||0))
scene.onBeforeRender=()=>{
  if(cube){cube.position.copy(s.items.cube);cube.updateMatrixWorld()}
  if(task==='hug'){
    camera.position.set(.78,1.35,-3.9)
    camera.lookAt(0,.92,0);camera.updateMatrixWorld()
  }else if(task==='portrait'||task==='speech'||task==='smile'){
    const eye=body.bones.eye_l.getWorldPosition(new T.Vector3()).lerp(body.bones.eye_r.getWorldPosition(new T.Vector3()),.5)
    eye.y-=.018;eye.z+=.065
    const side=q.get('cam')==='side'
    camera.position.copy(eye).add(side?new T.Vector3(.86,.01,-.02):new T.Vector3(0,.01,-.83))
    camera.lookAt(eye);camera.updateMatrixWorld()
  }else{
    const sign=task==='sit'?1:-1
    camera.position.set(p.x+2.25,1.18,p.z+sign*3.75)
    camera.lookAt(p.x,.92,p.z);camera.updateMatrixWorld()
  }
  if(task==='portrait')return
  const t=lab.clock.t
  if(events.length||timeline){
    const at=Math.round(t*1000)
    if(Math.abs(at-Number(q.get('at')))<220){
      const v=point?.()
      speech.push([at,+weight('viseme_PP').toFixed(3),+weight('viseme_aa').toFixed(3),...(v?v.toArray().map(x=>Math.round(x*10000)/10):[])])
    }
  }else if(t>0){
    frames++;probe.sample(p,t);swing||=!!p.gait?.swing
  }
}
const advance=lab.step
lab.step=seconds=>{
  advance(seconds)
  if(['walk','pose','sit','rest'].includes(task)){
    const now=clothing(body)
    if(now&&(!cloth||now.pairs>cloth.pairs))cloth={...now,t:+lab.clock.t.toFixed(3)}
  }
}
lab.check=()=>{
  // After the vowel screenshot, allow for a late response on the same clock.
  if(task==='speech'){advance(.12);return {task,speech}}
  if(task==='smile')return {task,corners:['Left','Right'].map(k=>weight('mouthSmile'+k))}
  if(task==='hug')return {task,contact:lab.people.map(({n})=>!!s.people[n].action?.contact)}
  if(task==='carry')return {task,held:p.held,brace:p.brace,travel:Math.abs(start-p.z),...probe.result()}
  if(task==='portrait')return {task}
  return {task,frames,swing,travel:Math.abs(start-p.z),seated:!!(p.seated&&p.seatContact),cloth:cloth??null,...probe.result()}
}
document.title='ready'

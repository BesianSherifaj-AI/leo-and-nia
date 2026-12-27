// Sample the same rig and joint limits as the viewer. Poses never enter a save.
import {loadRig} from '../../rig.mjs'
import {createMotion} from '../../../web/motion.js'
import {createCorrectives,fitStature} from '../../../web/human.js'
import {createWorld,enqueue,tick,snapPose} from '../../../web/engine.js'
import {Matrix4} from '../../../web/vendor/three.module.min.js'

const who=process.argv[2],name=who==='leo'?'Leo':'Nia'
const poses={stand:[],lift:['leftShoulder',163],reach:['leftShoulder',92],across:['leftShoulderOut',-27],
  curl:['leftElbow',130],sit:['sit'],step:['walk',1.4],fold:['crouch',.51],waist:['torsoPitch',-39],raised:['leftHip',93]}
const result={}
if(process.argv[3])poses.overhead=[]
for(const [key,[op,amount]] of Object.entries(poses)){
  const body=await loadRig(who),{root,model,bones,rest}=body
  const inverse={},m=new Matrix4(),s=createWorld(),p=s.people[name]
  for(const [k,b] of Object.entries(bones))inverse[k]=b.matrixWorld.clone().invert().multiply(model.matrixWorld)
  const overhead=key==='overhead'
  if(overhead){
    fitStature(model,JSON.parse(process.argv[3]))
    root.updateMatrixWorld(true)
    for(const [k,b] of Object.entries(bones)){
      rest[k].p.copy(b.position)
      rest[k].at.setFromMatrixPosition(b.matrixWorld)
    }
  }
  const solve=createMotion(body),correct=createCorrectives(bones,rest,[])
  Object.assign(p,key==='sit'?{x:-3,z:-.835,yaw:Math.PI}:{x:0,z:2,yaw:0})
  for(const [n,r] of Object.entries(s.people))if(n!==name)r.away=true
  snapPose(s,name)
  const action=op?.startsWith('left')||op==='torsoPitch'?{op:'pose',joint:op,amount}:{op,amount,target:'bench'}
  if(op)enqueue(s,name,key==='across'?[{op:'pose',joint:'leftShoulder',amount:66},action]:[action])
  for(let i=0;i<(key==='step'?16:key==='sit'||key==='across'?98:63);i++){
    tick(s,1/60)
    if(overhead)for(const [hand,sign] of [['left',-1],['hand',1]])
      p[hand]={x:sign*.27,y:1.95,z:1.94}
    solve.update(p,{s,name,t:s.time,dt:1/60,alive:true})
    correct('casual')
    root.updateMatrixWorld(true)
  }
  const local=model.matrixWorld.clone().invert()
  result[key]={}
  for(const [k,b] of Object.entries(bones))
    result[key][k]=m.multiplyMatrices(local,b.matrixWorld).multiply(inverse[k]).toArray()
}
process.stdout.write(JSON.stringify(result))

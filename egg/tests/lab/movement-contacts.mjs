// Compare the displayed bones against the actual worker goals, every frame.
// A goal error measures IK, not the gap between two skinned surfaces.
import {activity,jobs} from './movement-live.mjs'
import {movementRig} from './movement-rig.mjs'
import {createMotion} from '../../web/motion.js'
import {Vector3} from '../../web/vendor/three.module.min.js'

const mm=m=>Number((m*1000).toFixed(2)),v=new Vector3()
for(const job of process.argv.length>2?process.argv.slice(2):jobs){
  const {s,p,n,step}=activity(job),body=await movementRig(n),motion=createMotion(body)
  const info={dt:1/60,t:0,alive:true,name:n,s}
  const last={},plant={}
  let slide=0,error=0,peak=0,where='',active=0,head=0
  for(let i=0;i<=1200;i++){
    if(i)step(1)
    info.t=s.time
    motion.update(p,info);body.settle(p)
    body.root.updateMatrixWorld(true)
    for(const k of ['head','pelvis','foot_l','foot_r','hand_l','hand_r','calf_l','calf_r','lowerarm_l','lowerarm_r']){
      v.setFromMatrixPosition(body.bones[k].matrixWorld)
      if(!Number.isFinite(v.lengthSq()))throw Error(job+' '+k+' '+i)
      if(i){
        const d=v.distanceTo(last[k])
        if(peak<d){peak=d;where=k+'@'+i}
        if(k==='head')head=Math.max(head,d)
      }
      ;(last[k]??=new Vector3()).copy(v)
    }
    for(const [side,k,hand] of [['left','_l',p.left],['right','_r',p.hand]]){
      if(p.motor[side].busy){
        v.fromArray(body.marks['palm'+k]).applyMatrix4(body.bones['hand'+k].matrixWorld)
        error=Math.max(error,v.distanceTo(hand))
        active++
      }
      if(!p.feet[side].support){delete plant[k];continue}
      v.fromArray(body.marks['sole'+k]).applyMatrix4(body.bones['foot'+k].matrixWorld)
      const from=plant[k]??=v.clone()
      slide=Math.max(slide,Math.hypot(from.x-v.x,from.z-v.z))
    }
  }
  console.log(job,n,'slide',mm(slide),'peak',mm(peak),where,'head',mm(head),'busy',active,'target',active?mm(error):'-')
}

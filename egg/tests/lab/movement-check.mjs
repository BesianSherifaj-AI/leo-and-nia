import {tick,jointLimits} from '../../web/engine.js'
import {movementRig} from './movement-rig.mjs'
import {scenes,scenario} from './movement-scenes.mjs'
import {Vector3} from '../../web/vendor/three.module.min.js'
import {segmentDistance2} from '../../web/limits.js'
import {createMotion} from '../../web/motion.js'
import {createFace} from '../../web/face.js'

const names=['head','pelvis',...['l','r'].flatMap(k=>['foot','calf','thigh','upperarm','lowerarm','hand'].map(part=>part+'_'+k))]
const dt=1/60,mm=x=>+(x*1000).toFixed(2)
for(const key of process.argv.length>2?process.argv.slice(2):Object.keys(scenes)){
  for(const name of ['Leo','Nia']){
    const {s,p,frames}=scenario(key,name),b=await movementRig(name),m=createMotion(b)
    b.shapes=[]
    const face=createFace(b,{name}),last={},plant={},peak={},rate={}
    let slide=0,limit=0,sink=0,flight=0,depth=0,hit,elbow=0,knee=0
    for(let i=0;i<=frames;i++){
      if(i)tick(s,dt)
      const info={s,name,dt:i?dt:0,t:i*dt,alive:true}
      m.update(p,info);face.update(p,info);b.settle(p);b.root.updateMatrixWorld(true)
      for(const k of names){
        const v=new Vector3().setFromMatrixPosition(b.bones[k].matrixWorld)
        if(!Number.isFinite(v.length()))throw Error(key+' '+k)
        if(i){
          const dx=v.distanceTo(last[k])
          if(dx>(peak[k]||0)){peak[k]=dx;rate[k]=i}
        }
        last[k]=v
      }
      // Independent checks of the FK output. Radii are inner proxies and
      // don't include cloth, individual finger pads, the jaw or the soles.
      const test=(a,b,c,d,r)=>{
        const pen=r-Math.sqrt(segmentDistance2(last[a],last[b],last[c],last[d]))
        if(pen>depth){depth=pen;hit=a+'/'+c+'@'+i}
      }
      last.chest=new Vector3().setFromMatrixPosition(b.bones.spine_03.matrixWorld)
      const flex=(a,b,c)=>last[b].clone().sub(last[a]).angleTo(last[c].clone().sub(last[b]))*180/Math.PI
      for(const k of ['_l','_r']){
        const e='lowerarm'+k,h='hand'+k
        elbow=Math.max(elbow,flex('upperarm'+k,e,h))
        knee=Math.max(knee,flex('thigh'+k,'calf'+k,'foot'+k))
        test(h,e,'head','head',.125)
        test(h,e,'pelvis','chest',.153)
        for(const side of ['_l','_r']){
          test(h,e,'thigh'+side,'calf'+side,.093)
          test(h,e,'calf'+side,'foot'+side,.079)
        }
      }
      test('hand_l','lowerarm_l','hand_r','lowerarm_r',.074)
      test('foot_l','calf_l','foot_r','calf_r',.087)
      for(const [k,v] of Object.entries(p.joints||{}))if(jointLimits[k])limit=Math.max(limit,v-jointLimits[k][1],jointLimits[k][0]-v)
      if(!p.feet.left.support&&!p.feet.right.support)flight++
      for(const [k,side] of [['_l','left'],['_r','right']]){
        const f=p.feet[side],foot=b.bones['foot'+k]
        const v=new Vector3().fromArray(b.marks['sole'+k]).applyMatrix4(foot.matrixWorld)
        if(f.support){
          const base=plant[k]??=v
          slide=Math.max(slide,Math.hypot(v.x-base.x,v.z-base.z))
        }else delete plant[k]
        for(const mark of ['heel','sole','ball','toe'])if(b.marks[mark+k])
          sink=Math.max(sink,-new Vector3().fromArray(b.marks[mark+k]).applyMatrix4((mark==='toe'||mark==='ball'?b.bones['ball'+k]:foot).matrixWorld).y)
      }
    }
    const max=Object.keys(peak).sort((a,b)=>peak[b]-peak[a])[0]
    console.log(key,name,'slide',mm(slide),'sink',mm(sink),'joint',limit,'flight',flight,'peak',mm(peak[max]),max,rate[max],'head',mm(peak.head),'hip',mm(peak.pelvis),'elbow',Math.round(elbow),'knee',Math.round(knee),'cut',mm(depth),hit||'-')
  }
}

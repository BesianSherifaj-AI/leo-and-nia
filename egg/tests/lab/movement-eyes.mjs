import {pathToFileURL} from 'node:url'
const root=process.argv[2],at=f=>import(pathToFileURL(root+'/'+f))
const {activity,jobs}=await at('tests/lab/movement-live.mjs'),{movementRig}=await at('tests/lab/movement-rig.mjs')
const {createMotion}=await at('web/motion.js'),{Vector3}=await at('web/vendor/three.module.min.js')
const {eyePoint}=await at('web/senses.js'),F=await at('web/framing.js')
const v=new Vector3(),cm=x=>String(Math.round(x*100)).padStart(4)
console.log('job          real head x,y,z      eye point off by (cm)   camera off by (cm)')
await Promise.all([...jobs,'lie'].map(async job=>{
  const {s,p,n,step}=activity(job),b=await movementRig(n),m=createMotion(b),info={dt:1/60,t:0,alive:true,name:n,s};let line=''
  for(let i=0;i<=900;i++){if(i)step(1);info.t=s.time;m.update(p,info);b.settle(p)
    if([300,600,900].includes(i)){b.root.updateMatrixWorld(true);v.setFromMatrixPosition(b.bones.head.matrixWorld);v.y+=.09
      const e=eyePoint(s,n),c=F.body(s,n).eye
      line+=`  [${v.x.toFixed(2)} ${v.y.toFixed(2)} ${v.z.toFixed(2)}] eye ${cm(Math.hypot(e.x-v.x,e.z-v.z))}/${cm(e.y-v.y)} cam ${cm(Math.hypot(c[0]-v.x,c[2]-v.z))}/${cm(c[1]-v.y)}`}}
  console.log(job.padEnd(10),line)
}))

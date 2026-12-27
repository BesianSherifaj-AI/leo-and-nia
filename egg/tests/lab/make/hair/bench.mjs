import {readFileSync} from 'node:fs'
import {performance} from 'node:perf_hooks'
import * as T from '../../../../web/vendor/three.module.min.js'
import {grow,readGroom} from '../../../../web/hair-worker.js'
import {hairMotion} from '../../../../web/hair-motion.js'

const pair=['nia','leo'].map(who=>{
  const g=readGroom(Uint8Array.from(readFileSync(new URL('../../../../web/models/hair-'+who+'.bin',import.meta.url))).buffer)
  const style=who==='nia'?'long':'short',b=grow(g,{style})
  const model=new T.Group(),bone=new T.Group(),chest=new T.Group(),left=new T.Group(),right=new T.Group()
  model.add(chest,left,right);chest.add(bone)
  left.position.set(.32,-.64,.11);right.position.set(-.31,-.64,-.07)
  const head={model,bone,bones:{hand_l:left,hand_r:right,spine_03:chest}}
  const map={image:{data:new Float32Array(144*8*4)}}
  const sim=hairMotion(head,bone,b.rest,map,style)
  const triangles=b.rim.index.length/3+b.clusters*2*Math.min(b.k-1,style==='long'?14:10)+1408+b.strands*4*(b.k-1)+b.fly*14
  console.log(who,triangles,'triangles',b.rest.length/24,'chains')
  return {sim,bone,rest:b.rest,offset:map.image.data}
})
const actor={x:9,z:0},info={alive:true,wind:.53}
function tick(i){
  for(const {sim,bone} of pair){
    bone.rotation.y=.34*Math.sin(i/34);bone.rotation.x=.18*Math.sin(i/38)
    bone.position.y=.008*Math.sin(i/7)
    sim.update(1/60,actor,info)
  }
}
function stretch({rest,offset}){
  let worst=0,excess=0
  for(let i=1;i<rest.length/3;i++){
    if(i%8===0)continue
    const a=3*i,b=4*i
    const x=rest[a]-rest[a-3],y=rest[a+1]-rest[a-2],z=rest[a+2]-rest[a-1]
    const len=Math.hypot(x,y,z)
    const actual=Math.hypot(x+offset[b]-offset[b-4],y+offset[b+1]-offset[b-3],z+offset[b+2]-offset[b-2])
    worst=Math.max(worst,actual-len);excess+=Math.max(0,actual-len)
  }
  return [worst,excess/(rest.length/24)]
}
for(let i=0;i<380;i++)tick(i)
const ms=[]
for(let n=0;n<16;n++){
  const t=performance.now()
  for(let i=0;i<100;i++)tick(i+n*100)
  ms.push((performance.now()-t)/100)
}
console.log('Motion pair moving, ms mean',ms.reduce((a,b)=>a+b)/ms.length,'median of 100-frame blocks',ms.sort((a,b)=>a-b)[8])
console.log('Final frame worst segment and mean positive excess per chain, mm',pair.map(p=>stretch(p).map(v=>+(1000*v).toFixed(2))))

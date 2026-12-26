// The real scene of the Egg, photographed from any place. Nothing here belongs to the Egg.
// ../tools/shot.py . work/a.jpg --size 1280x720 --page tests/lab/room.html "pos=0,1.7,5&at=0,1.2,0&fov=50&hour=14"
// pos, at = camera and target in metres   fov   hour=0..24   weather=clear|rain|snow|…   quality=…
// series=room,table,board,piano@0,1,2,3 selects static test views. mode=Orbit|Top|Leo|Live  kind=Live|Stage|Valley
// put={"Leo":[x,z,yaw],"Nia":[x,z,yaw]}   act={"Leo":[engine actions]}   set={"grid":{…}} deep-merged into the world
// setup=<module next to this file> exports default (s,tools)=>{} and may prepare anything.   Times after @ run the world.
import * as engine from '../../web/engine.js'
import {createScene} from '../../web/scene.js'
import {Vector3} from '../../web/vendor/three.module.min.js'
const get=window.fetch
window.fetch=(url,...a)=>get(typeof url==='string'&&url.startsWith('/models/')?new URL('../../web'+url,import.meta.url):url,...a)
const q=new URLSearchParams(location.search),json=(k,d)=>{try{return JSON.parse(q.get(k))??d}catch{return d}},three=(k,d)=>(q.get(k)||d).split(',').map(Number)
const s=engine.createWorld(),report={},voices={}
s.people.You.away=true
Object.assign(s.sky,{hour:Number(q.get('hour')??14),sync:false,rate:0,weather:q.get('weather')||'clear'})
s.show={bodies:'real'}
const deep=(a,b)=>{for(const k in b)b[k]&&typeof b[k]==='object'&&!Array.isArray(b[k])?deep(a[k]??={},b[k]):a[k]=b[k]}
deep(s,json('set',{}))
if(q.has('practice'))s.practiceRoom=true
for(const [n,[x,z,yaw=Math.PI]] of Object.entries(json('put',{}))){Object.assign(s.people[n],{x,z,yaw});engine.snapPose(s,n)}
for(const [n,list] of Object.entries(json('act',{})))engine.enqueue(s,n,list)
const series=q.get('series')?.split(',')
let index=0,views
if(series){
  const review=await import('./room-review.mjs')
  review.fixture(s,series,engine)
  views=review.views
}
const bytes=q.has('memory')?(await import('./room-memory.mjs')).ledger(document.querySelector('canvas')):null
const room=createScene(document.querySelector('canvas'),()=>{},false,null,{ratio:1,eyes:q.has('eyes'),tags:q.has('tags'),quality:q.get('quality')||'high',autoQuality:false,preserve:true,curve:q.get('curve'),mouth:n=>voices[n],bubbles:()=>false})
function shot(){
  const [pos,target,fov,kind]=series?views[series[index]]:[three('pos','0,1.9,5.6'),three('at','0,1.1,0'),Number(q.get('fov')||50),q.get('kind')||'Live']
  room.setShot({pos:new Vector3(...pos),target:new Vector3(...target),fov,kind})
}
if(q.get('setup'))await (await import('./'+q.get('setup').replace(/[^\w.-]/g,''))).default(s,{engine,room,voices,report,query:q})
Object.assign(s,{blocks:s.grid.cells,news:{n:1,all:true},notes:s.notes||{},gear:s.gear||{},shots:s.shots||[],sheets:{wall:s.lines,garden:s.boards.garden.lines}})
const draw=dt=>{s.sky.light=s.sky.hour;shot();room.render(s,q.get('mode')||'Live',dt)}
await room.ready
// Start loads before the warm-up timer. Slow shader compilation must never
// turn a real-body comparison into a picture of the temporary figures.
draw(1/60)
await room.picture.settled()
const start=performance.now(),until=start+Number(q.get('wait')||450)
const ready=()=>!!s.practiceRoom||Object.keys(s.people).every(n=>s.people[n].away||room.bodyReady(n))
for(let i=0;i<150;i++){
  if(i>=7&&!ready())await new Promise(resolve=>setTimeout(resolve,38))
  await new Promise(requestAnimationFrame)
  draw(1/60)
  if(i>=7&&performance.now()>until&&(ready()||performance.now()>start+18000))break
}
const samples=q.has('glide')?await (await import('./room-samples.mjs')).glide(room,s,series[0],voices):null
window.lab={s,room,engine,samples,profile:async()=>(await import('./room-samples.mjs')).drawProfile(room,draw),info:()=>({...report,bodiesReady:ready(),bytes:bytes?.(),picture:room.picture.info(),...room.info().render,memory:room.info().memory}),step(t){
    if(series){
      if(t){index=Math.min(series.length-1,index+1);room.picture.light.cut()}
      draw(1/60)
      return
    }
    for(let i=0;i<Math.round(t*60);i++)engine.tick(s,1/60)
    draw(t||1/60)
  },
  sweep:async()=>(await import('./room-review.mjs')).sweep(room,s,Vector3),
  capture:async()=>(await import('./room-review.mjs')).checkCapture(room,s),
  speed:n=>room.picture.speed(draw,n),
  tracking:async n=>{
    if(!series)throw Error('Tracking needs a named view')
    const [p,t,fov,kind]=views[series[index]]
    const pos=new Vector3(...p),target=new Vector3(...t)
    let frame=0
    try{
      return await room.picture.speed(dt=>{
        // 14.4 cm across 24 frames crosses several visibility and shadow updates.
        pos.x=p[0]+.006*++frame
        room.setShot({pos,target,fov,kind})
        room.render(s,'Live',dt)
      },n)
    }finally{draw(1/60)}
  }}
document.title='ready'

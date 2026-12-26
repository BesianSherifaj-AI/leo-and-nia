// shot.py . work/talk.jpg --size 1152x648 --page tests/lab/film.html "scene=talk@0,1,2,3"
import {createWorld,snapPose} from '../../web/engine.js'
import {createScene} from '../../web/scene.js'
import {createDirector} from '../../web/director.js'
import {Vector3} from '../../web/vendor/three.module.min.js'
import {scenes,fixture} from './film-state.mjs'

const get=window.fetch
window.fetch=(url,...a)=>get(typeof url==='string'&&url.startsWith('/models/')?new URL('../../web'+url,import.meta.url):url,...a)
const query=new URLSearchParams(location.search),k=query.get('scene')||'talk',step=fixture(k)
const d=createDirector(),edits=[],s=createWorld(),sample=step(0)
for(let i=0;i<scenes[k]*60;i++){
  d.update(step(i/60),1/60,v=>{
    if(edits.at(-1)?.v.cut!==v.cut)edits.push({v,t:i/60})
  },Vector3)
}
const take=fixture(k)
s.show={bodies:'real',names:false}
s.people.You.away=true
for(const n of ['Leo','Nia'])s.people[n].away=!sample.people[n]
for(const n in sample.people){
  s.people[n]??=structuredClone(s.people.Leo)
  s.cast[n]??=structuredClone(s.cast[Object.keys(sample.people).indexOf(n)%2?'Nia':'Leo'])
  Object.assign(s.people[n],sample.people[n],{away:false})
  snapPose(s,n)
}
const room=createScene(document.querySelector('canvas'),()=>{},false,null,{ratio:1,tags:false,quality:query.get('quality')||'high',autoQuality:false,preserve:true,bubbles:()=>false})
let i=Number(query.get('start')||0)
function draw(){
  const {v,t}=edits[Math.min(i,edits.length-1)],a=take(t)
  Object.assign(s,{time:t,minds:a.minds,caption:a.caption,blocks:a.blocks,news:{n:i+1,all:true},gear:{},shots:[],sheets:a.sheets,lines:a.sheets.wall,desk:a.desk})
  for(const n in a.people){
    const p=s.people[n],pose=a.people[n]
    Object.assign(p,pose)
    if(k==='build'){
      // Each edit teleports the fixture. Stale foot contacts force the
      // real skeleton to crouch even though the test snapshot is standing.
      delete p.feet
      snapPose(s,n);Object.assign(p,pose)
      Object.assign(s.items.block,p.hand)
    }
  }
  if(k==='print'){
    s.fabrication={...a.fabrication,spools:[12,12],capacity:20}
    s.printPiece={block:'wood',count:4,span:.38}
  }
  Object.assign(s.sky,{hour:Number(query.get('hour')||14),sync:false,rate:0,weather:query.get('weather')||'clear'})
  s.sky.light=s.sky.hour
  room.setShot(v);room.render(s,'Live',1/60)
}
await room.ready
draw()
for(let j=0;j<90;j++){
  if(j>5&&Object.keys(sample.people).every(n=>room.bodyReady(n)))break
  await new Promise(resolve=>setTimeout(resolve,55))
  draw()
}
function eye(){
  let result
  room.people.Nia?.root.parent.traverse(o=>{
    if(o.userData.name==='Nia'&&o.name==='eye_l'){
      const pt=o.getWorldPosition(new Vector3())
      result={y:pt.y,uv:room.project(pt.x,pt.y,pt.z)}
    }
  })
  return result
}
window.lab={s,room,info:()=>({edits:edits.map(e=>e.v.type),ready:Object.keys(sample.people).map(n=>room.bodyReady(n)),eye:eye(),focus:room.picture.info().post.focus}),
  step(t){if(t)i++;room.picture.light.cut();draw()}}
document.title='ready'

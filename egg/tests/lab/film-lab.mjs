// shot.py . work/talk.jpg --size 1152x648 --page tests/lab/film.html "scene=talk@0,1,2,3"
import {createWorld,snapPose} from '../../web/engine.js'
import {createScene} from '../../web/scene.js'
import {createDirector} from '../../web/director.js'
import {Vector3} from '../../web/vendor/three.module.min.js'
import {scenes,fixture} from './film-state.mjs'

const get=window.fetch
window.fetch=(url,...a)=>get(typeof url==='string'&&url.startsWith('/models/')?new URL('../../web'+url,import.meta.url):url,...a)
const query=new URLSearchParams(location.search),k=query.get('scene')||'talk',step=fixture(k)
const review=query.has('review'),hours=review?[15,17.5,21.5]:[Number(query.get('hour')||15)]
const edits=[],s=createWorld(),sample=fixture(k)(0)
for(const hour of hours){
  const d=createDirector({aspect:innerWidth/innerHeight*(query.has('pair')?2:1)}),take=fixture(k),marks=[]
  const rate=review?20:60
  for(let i=0;i<(review?150:scenes[k]||85)*rate;i++){
    const a=take(i/rate);a.sky.hour=hour
    d.update(a,1/rate,v=>{if(marks.at(-1)?.v.cut!==v.cut)marks.push({v,t:i/rate,hour})},Vector3)
    if(review&&marks.length===8)break
  }
  if(review&&marks.length!==8)throw Error('Missing cuts for '+k+' at '+hour)
  edits.push(...marks)
}
let take=fixture(k)
s.show={bodies:'real',names:false}
s.people.You.away=true
for(const n of ['Leo','Nia'])s.people[n].away=!sample.people[n]
for(const n in sample.people){
  s.people[n]??=structuredClone(s.people.Leo)
  s.cast[n]??=structuredClone(s.cast[Object.keys(sample.people).indexOf(n)%2?'Nia':'Leo'])
  Object.assign(s.people[n],sample.people[n],{away:false})
  snapPose(s,n)
}
const source=document.querySelector('canvas')
const pair=query.has('pair')&&document.createElement('canvas')
if(pair){
  // The photo service caps a strip at 16 captures. Stack the two rows
  // of a lighting setup, preserving all eight native 1280 by 720 frames.
  source.style.cssText='position:absolute;height:50vh;visibility:hidden'
  pair.width=innerWidth;pair.height=innerHeight
  document.body.append(pair)
}
const room=createScene(source,()=>{},false,null,{ratio:1,tags:false,quality:query.get('quality')||'high',autoQuality:false,preserve:true,bubbles:()=>false})
let i=Number(query.get('start')||0)
function draw(){
  const {v,t,hour}=edits[Math.min(i,edits.length-1)]
  if(!t||pair)take=fixture(k)
  const a=take(t)
  Object.assign(s,{time:t,minds:a.minds,caption:a.caption,blocks:a.blocks,news:{n:i+1,all:true},gear:{},shots:[],sheets:a.sheets,lines:a.sheets.wall,desk:a.desk})
  for(const n in a.people){
    const p=s.people[n],pose=a.people[n]
    Object.assign(p,pose)
    if(['build','walk','football'].includes(k)){
      // Each edit teleports the fixture. Stale foot contacts force the
      // real skeleton to crouch even though the test snapshot is standing.
      delete p.feet
      snapPose(s,n);Object.assign(p,pose)

    }
  }
  for(const [id,item] of Object.entries(a.items))Object.assign(s.items[id]??={},item)
  if(a.instruments)s.instruments=a.instruments
  if(k==='print'){
    s.fabrication={...a.fabrication,spools:[12,12],capacity:20}
    s.printPiece={block:'wood',count:4,span:.38}
  }
  Object.assign(s.sky,{hour,sync:false,rate:0,weather:query.get('weather')||'clear'})
  s.sky.light=s.sky.hour
  room.setShot(v);room.render(s,'Live',1/60)
}
await room.ready
draw()
for(let j=0;j<220;j++){
  if(j>5&&Object.keys(sample.people).every(n=>room.bodyReady(n)))break
  await new Promise(resolve=>setTimeout(resolve,55))
  draw()
}
await room.picture.settled()
draw()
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
let column=0
function renderPair(){
  const ctx=pair.getContext('2d')
  for(let row=0;row<2;row++){
    i=Math.floor(column/4)*8+column%4+row*4
    room.picture.light.cut();draw()
    ctx.drawImage(source,0,row*pair.height/2,pair.width,pair.height/2)
  }
}
if(pair)renderPair()
window.lab={s,room,info:()=>({aspect:source.clientWidth/source.clientHeight,edits:edits.map(e=>e.v.type),ready:Object.keys(sample.people).map(n=>room.bodyReady(n)),eye:eye(),focus:room.picture.info().post.focus}),
  step(t){if(pair){if(t)column++;renderPair();return}if(t)i++;room.picture.light.cut();draw()}}
document.title='ready'

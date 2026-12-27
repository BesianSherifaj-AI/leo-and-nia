// Exercise the real viewer, Studio and worker in one offline document.
// Packets travel only between these modules. No server, model, or existing save.
import {fullValley} from './valley.mjs'
import {createWorld} from '../../web/engine.js'
import {Vector3} from '../../web/vendor/three.module.min.js'

const q=new URLSearchParams(location.search),studio=q.has('studio'),report={errors:[]}
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function until(fn){
  for(let i=0;i<450;i++){if(fn())return;await pause(50)}
  throw Error('Timed out '+fn)
}
const root=new URL('../../web/',import.meta.url)
const fixture=fullValley(createWorld())
fixture.people.You.away=true
fixture.time=80
Object.assign(fixture.sky,{sync:false,hour:15,rate:0})
let writer,reader,saved
const original=window.fetch.bind(window)
window.fetch=async(url,args)=>{
  if(String(url).startsWith('/models/'))return original(new URL(url.slice(1),root),args)
  if(!String(url).startsWith('/api/'))return original(url,args)
  const path=url.slice(5)
  if(path==='save')saved=JSON.parse(args.body).state
  return Response.json(path==='connect'?{url:'viewer',role:studio?'host':'stream'}:
    path==='load'?{state:fixture,revision:0}:path==='save'?{revision:1}:
    {ready:false,sees:false,demo:false,installed:false,windows:{},memory:{ram:0,ramLimit:40},audience:{},stage:{},voices:[]})
}
window.WebSocket=class {
  constructor(address){
    if(address==='worker')writer=this
    else reader=this
    this.readyState=1;this.bufferedAmount=0
    setTimeout(()=>this.onopen?.(),0)
  }
  send(text){
    if(this===writer){
      if(text[0]==='A'||studio&&text[0]==='H')reader.onmessage({data:text.slice(1)})
    }else writer.onmessage({data:text[0]==='['?text:'["attach"]'})
  }
  close(){this.readyState=3}
}
async function run(){
  const page=await (await original(new URL(studio?'index.html':'live.html',root))).text()
  const doc=new DOMParser().parseFromString(page,'text/html')
  for(const l of doc.querySelectorAll('link[rel=stylesheet]')){
    l.href=new URL(l.getAttribute('href').slice(1),root)
    document.head.append(l)
  }
  doc.querySelectorAll('script').forEach(e=>e.remove())
  document.body.replaceWith(doc.body)
  const eye=document.createElement('canvas')
  eye.id='eyes';eye.hidden=true;eye.width=512;eye.height=360;document.body.append(eye)
  await import('../../web/worker.js')
  await window.boot('offline','worker')
  if(studio)await import('../../web/app.js')
  else await import('../../web/live.js')
  await until(()=>window.egg?.room?.s?.people)
  const {scene,room,app}=window.egg
  report.first=room.s.arenaSite
  report.saved=saved?.arenaSite
  report.version=saved?.landVersion
  report.lots=room.s.world.length
  if(studio){
    document.querySelector('#tabs [value=more]').click()
    document.querySelector('#panel [value=arena]').click()
    await pause(300)
    const click=name=>{
      const item=[...document.querySelectorAll('#panel button[data-en-label]')].find(b=>b.dataset.enLabel===name)
      if(!item||item.disabled)throw Error('Button unavailable: '+name)
      item.click()
    }
    click('Arena camera')
    await until(()=>app.view==='Arena')
    await until(()=>scene.bodyReady('Nia')&&scene.bodyReady('Leo'))
    await pause(500)
    click('Invite both')
    await until(()=>room.s.arena?.match&&room.h.arenaDesk)
    report.accepted=room.h.arenaDesk.accepted
    report.players=room.s.arena.match.players
    click('End');await pause(120);click('End match?')
    await until(()=>room.s.arena?.match?.phase!=='invited')
    report.ended=room.s.arena.match?.phase||'closed'
    await pause(500)
    window.lab.editor=async()=>{
      click('Move in world editor');await pause(300)
      return document.querySelector('#panel').dataset.id
    }
    return
  }
  const name=q.get('meter'),road=room.s.roads.find(r=>r.id==='outer').points
  const draw=scene.render.bind(scene),xyz=(x,y,z)=>new Vector3(x,y,z)
  let distance=0,capture=false
  const frames=[]
  const shot=name==='above'?{pos:xyz(0,285,5),target:xyz(0,0,0),fov:51}:
    {pos:xyz(-19,1.7,10),target:xyz(-17,1,-10),fov:65}
  scene.render=(s,lens,dt)=>{
    if(name==='car'){
      const q=distance*.29+9,i=Math.floor(q),k=q-i
      const [x,z]=road[i],[u,v]=road[i+1],[a,b]=road[i+3]
      shot.pos.set(x+(u-x)*k,1.45,z+(v-z)*k);shot.target.set(a,1.21,b)
      if(capture)distance+=Math.min(.04,dt)*10
    }
    scene.setShot(shot)
    const start=performance.now()
    draw(s,'Live',dt)
    if(capture)frames.push([start,performance.now()-start,scene.info().render.calls])
  }
  await until(()=>scene.bodyReady('Nia')&&scene.bodyReady('Leo'))
  await scene.picture.settled()
  await pause(1800)
  capture=true
  await until(()=>frames.length>=200)
  capture=false
  const gaps=frames.slice(1).map((f,i)=>f[0]-frames[i][0]).sort((a,b)=>a-b)
  const cpu=frames.map(f=>f[1]).sort((a,b)=>a-b)
  const calls=frames.map(f=>f[2]).sort((a,b)=>a-b)
  const {quality,gpuMs}=scene.picture.info(),canvas=scene.picture.gl.domElement
  Object.assign(report,{name,size:[canvas.width,canvas.height],fps:1000*(frames.length-1)/(frames.at(-1)[0]-frames[0][0]),
    p95:gaps[190],max:gaps.at(-1),cpu95:cpu[190],calls:calls[100],quality,gpuMs,distance})
}
window.lab={info:()=>report,step(){}}
window.addEventListener('error',e=>{if(report.errors.length<2)report.errors.push(e.message)})
try{await run()}catch(e){report.errors.push(e.stack?.slice(0,400)||String(e))}
document.title='ready'

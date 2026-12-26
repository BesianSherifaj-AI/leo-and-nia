// Exercise the production worker and renderer over an in-memory connection.
// No save, voice service or language model is contacted.
import '../../web/worker.js'
import {createScene} from '../../web/scene.js'
import {createSound} from '../../web/sound.js'
import {snapPose} from '../../web/engine.js'
import {start} from '../../web/express.js'
import {Vector3} from '../../web/vendor/three.module.min.js'

const assert=(x,message)=>{if(!x)throw Error(message)}
function failed(error){
  if(window.lab)return
  window.lab={info:()=>({error:String(error?.stack||error).slice(0,600)})}
  document.title='ready'
}
window.addEventListener('error',e=>failed(e.error))
window.addEventListener('unhandledrejection',e=>failed(e.reason))
const next=()=>new Promise(r=>requestAnimationFrame(r))
const till=async f=>{
  const until=performance.now()+12000
  while(!f()){if(performance.now()>until)throw Error('Timeout waiting for '+f);await next()}
}
const original=window.fetch,packets=[],host={},timeline={seconds:8,words:[[0,0,5]],shapes:[[0,1],[7.5,0]]}
let wire,apiCalls=0,hud
window.fetch=async (url,opts)=>{
  if(typeof url==='string'&&url.startsWith('/models/'))return original(new URL('../../web'+url,import.meta.url),opts)
  if(typeof url==='string'&&url.startsWith('/api/')){
    if(url==='/api/speak'){apiCalls++;return Response.json({ok:true,timeline})}
    if(url==='/api/load')return Response.json({state:null,revision:0})
    if(url==='/api/status')return Response.json({ready:false,demo:false,memory:{gpu:null,ram:1,ramLimit:40}})
    if(url==='/api/connect')return Response.json({url:'offline',role:new URLSearchParams(location.search).get('viewer')==='journal'?'stream':'host'})
    throw Error('Unexpected request '+url)
  }
  if(typeof url==='string'&&url.startsWith('/voice/'))return Response.json(timeline)
  return original(url,opts)
}
window.WebSocket=class{
  constructor(){wire=this;this.readyState=1;this.bufferedAmount=0}
  send(text){
    if(text[0]==='A')packets.push(JSON.parse(text.slice(1)))
    if(text[0]==='H'){Object.assign(host,JSON.parse(text.slice(1)).host);hud=host.hud}
    if(text[0]==='T')throw Error('Unexpected thought')
  }
  receive(...args){this.onmessage({data:JSON.stringify(args)})}
}
await window.boot('test','offline')
const {s,life}=window.egg
for(const [name,x] of [['Leo',-.56],['Nia',.56]]){
  Object.assign(s.people[name],{x,y:0,z:1.7,yaw:Math.PI})
  snapPose(s,name)
}
s.cast.Leo.look.size=1.1;s.cast.Nia.look.size=.9
window.egg.host.give('Leo','apple')
wire.receive('peek','Leo')
life.tell('Leo','Hello')
start(s,'Nia',[{at:'start',after:.06,moves:[{part:'mouth corners up',amount:.72}]}])
wire.receive('attach')
await till(()=>packets.length>=3&&packets.at(-1).snap.caption?.elapsed>.35)
const moving=packets.filter(q=>q.snap.caption)
assert(moving.length>1&&moving.every(q=>!q.snap.caption.timeline)&&apiCalls===1,'Caption delivery')
const last=moving.at(-1).snap
assert(last.people.Nia.face.v.mouthSmileLeft>.7&&last.people.Leo.speaking,'Concurrent cues')
assert(last.people.Leo.motor.right.busy&&hud.touch.some(t=>t.includes('right hand touches apple')),'Measured touch missing from HUD')
wire.receive('pause',true)
await till(()=>packets.at(-1).snap.paused)
const state=Object.assign({},...packets.map(q=>q.snap),{sheets:{wall:[],garden:[]},lines:[]})
const elapsed=state.caption.elapsed
wire.receive('detach')
const sound=createSound('test')
sound.update(state)
await till(()=>sound.mouth('Leo'))
assert(!sound.mouth('Nia'),'Wrong speaker')
let scene,camera
const room=createScene(document.querySelector('#world'),()=>{},false,ctx=>{
  scene=ctx.scene
  return {stale(){},draw(cam){camera=cam},dispose(){}}
},{mouth:sound.mouth})
const close={pos:new Vector3(0,1.48,5.1),target:new Vector3(0,1.12,1.7),fov:41}
room.setShot(close)
const render=(mode='Live')=>room.render(state,mode,1/60)
const meshes=name=>{
  const out=[]
  scene.traverseVisible(m=>{if(m.isSkinnedMesh&&m.userData.name===name)out.push(m)})
  return out
}
render()
await till(()=>{render();return meshes('Leo').length&&meshes('Nia').length})
const face=name=>meshes(name).find(m=>m.material.name==='Head'&&m.morphTargetDictionary?.jawOpen!=null)
const weight=(name,key)=>face(name).morphTargetInfluences[face(name).morphTargetDictionary[key]]
const report={elapsed,packets:moving.length,smile:weight('Nia','mouthSmileLeft'),vowel:weight('Leo','viseme_aa')}
assert(report.smile>.7&&report.vowel>.3,'Face or voice did not reach the mesh')
const first=face('Nia')
state.cast.Nia.look.shirt='#ab2328';render()
assert(face('Nia')===first,'A tint replaced the loaded model')
render('Leo')
report.eyeHeight=camera.position.y
assert(!face('Leo')&&meshes('Leo').length&&face('Nia')&&report.eyeHeight>1.7,
  'First-person visibility or scale '+JSON.stringify([report,meshes('Leo').map(m=>m.material.name),face('Leo')?.material.name,face('Nia')?.material.name]))
scene.onBeforeRender=()=>{report.capture=!face('Nia')&&!!face('Leo')&&meshes('Nia').some(m=>m.material.name==='Neck')}
const photo=room.capture(state,'Nia')
scene.onBeforeRender=()=>{}
assert(photo.startsWith('data:image/jpeg')&&report.capture&&face('Nia')&&!face('Leo'),'Resident capture or viewer restoration')
room.setShot({pos:new Vector3(0,2,12),target:new Vector3(0,1,1.7),fov:39})
render()
assert(!face('Nia')&&meshes('Nia').length,'Distance detail')
room.setShot(close)
render()
assert(face('Leo')&&state.caption.elapsed===elapsed&&Math.abs(s.caption.elapsed-elapsed)<.0001,'Pause or LOD recovery')
state.show.bodies='simple';render()
assert(!meshes('Nia').length&&room.people.Nia.root.layers.mask===1,'Simple fallback')
state.show.bodies='real'
await till(()=>{render();return face('Nia')&&face('Leo')})
report.restored=true
wire.receive('reset','Everything')
assert(!s.caption&&!s.expressions&&!s.people.Nia.face,'Old choices survived a reset')
report.touch=report.reset=true
const viewer=new URLSearchParams(location.search).get('viewer')
if(viewer==='studio'||viewer==='stream'||viewer==='journal'){
  room.dispose()
  const studio=viewer==='studio',page=studio?'index':'live'
  const html=await (await original(new URL('../../web/'+page+'.html',import.meta.url))).text()
  const doc=new DOMParser().parseFromString(html,'text/html')
  doc.querySelectorAll('script').forEach(node=>node.remove())
  document.body.replaceWith(doc.body)
  const css=doc.head.querySelector('link[rel=stylesheet]')
  css.href=new URL('../../web/'+css.getAttribute('href').slice(1),import.meta.url)
  document.head.append(css)
  window.WebSocket=class{
    constructor(){
      this.readyState=1
      queueMicrotask(()=>{
        this.onopen()
        const deliver=q=>this.onmessage({data:JSON.stringify(q)})
        if(studio)deliver({host})
        for(const packet of packets)deliver(packet)
      })
    }
    send(){}
  }
  await import(studio?'../../web/app.js':viewer==='journal'?'../../web/journal.js':'../../web/live.js')
  const q=new URLSearchParams(location.search)
  await till(()=>window.egg.room?.live&&(q.get('ui')==='none'&&!studio?document.getElementById('ui').hidden:
    document.getElementById('caption').textContent.includes('Hello')))
  if(studio){
    window.egg.app.select('Leo')
    assert(document.getElementById('side').textContent.includes('Right hand Apple'),'Studio hand status')
  }else{
    await till(()=>window.egg.sound.mouth('Leo'))
    assert(!window.egg.sound.running,'Muted stream started audio')
  }
  await till(()=>window.egg.scene.people.Leo?.root.layers.mask===2&&window.egg.scene.people.Nia?.root.layers.mask===2)
  if(viewer==='journal'){
    const panel=()=>document.querySelector('[data-egg-journal]')
    const keys=['chronicle','clips','together','creations','following'].filter(k=>q.get(k)!=='0')
    if(q.get('journal')==='0'||(q.get('ui')||'full')!=='full'||!keys.length){
      await new Promise(resolve=>setTimeout(resolve,300))
      assert(!panel(),'Journal appeared when disabled')
      report.journal='off'
    }else{
      await till(()=>panel()&&!panel().hidden)
      const root=panel().shadowRoot
      root.querySelector('.launch').click()
      root.querySelector('.intro button').click()
      await till(()=>root.querySelector('[role=tab]'))
      report.tabs=[...root.querySelectorAll('[role=tab]')].map(b=>b.id.slice(4))
      assert(report.tabs.join()===keys.join(),'Journal ignored feature switches')
      if(keys.includes('following')){
        root.querySelector('#tab-following').click()
        await till(()=>root.querySelector('select')?.textContent.includes('Nia'))
        report.journal='public roster received'
      }else report.journal='on'
      assert(!window.egg.sound.running,'Journal unmuted viewer')
    }
  }
  report.viewer=viewer
}
window.lab={info:()=>report,step:()=>{if(!viewer)render()}}
document.title='ready'

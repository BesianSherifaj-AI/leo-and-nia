// Exercise the production room, wardrobe, pose and lighting without a live resident.
import {createWorld,snapPose,tick} from '../../../web/engine.js'
import {createScene} from '../../../web/scene.js'
import {Vector3} from '../../../web/vendor/three.module.min.js'
// As in integration.mjs, the photo service serves the checkout below /web/.
const local=window.fetch
window.fetch=(url,opts)=>local(typeof url==='string'&&url.startsWith('/models/')?
  new URL('../../../web'+url,import.meta.url):url,opts)
const q=new URLSearchParams(location.search),who=q.get('who'),s=createWorld()
const [time,lights]=({day:[11,'day'],warm:[17.25,'cozy'],night:[20,'day']})[q.get('light')||'day']
const hour=+(q.get('hour')??time)
Object.assign(s.sky,{hour,light:hour,lights})
s.show={...s.show,bodies:'real'}
s.sheets={wall:[],garden:[]}
s.people.You.away=true
for(const [name,x] of [['Leo',-.395],['Nia',.395]]){
  const p=s.people[name]
  Object.assign(p,{x,y:0,z:1.7,yaw:Math.PI})
  if(q.has('outfit'))s.cast[name].look.outfit=q.get('outfit')
  snapPose(s,name)
}
tick(s,1/60)
// Optional A/B fixture for evaluating hands.resting and initial pitch. Default is unmodified.
if(q.has('relaxed'))for(const name of ['Leo','Nia']){
  const p=s.people[name]
  for(const [side,hand] of [[1,p.hand],[-1,p.left]])
    Object.assign(hand,{x:p.x-side*.238,y:.837,z:p.z+.054})
  p.pitch=-.045
}
let scene,gl
const room=createScene(document.querySelector('canvas'),()=>{},false,ctx=>{
  scene=ctx.scene
  gl=ctx.gl
  return {stale(){},draw(){},dispose(){}}
},{ratio:1})
const x=who==='leo'?-.395:who==='nia'?.395:0
const full=q.get('cam')==='body'
const [h,d,fov]=full?[.91,3.64,31]:who?[1.55,.84,29]:[1.31,2.17,38]
const pos=new Vector3(x+(who?.13:0),full?1.2:1.54,1.7+d)
room.setShot({pos,target:new Vector3(x,h,1.7),fov})
// Only an explicit lab pose requests a head angle and a fixation point.
if(q.has('fixate'))for(const name of ['Leo','Nia']){
  const p=s.people[name]
  p.pitch=-.025
  p.face={...p.face,gaze:{x:pos.x+Number(q.get('fixate')),y:pos.y,z:pos.z},blink:false}
}
if(q.has('face')){
  const name=who==='nia'?'Nia':'Leo',p=s.people[name],raw=q.get('face')
  p.face={...p.face,...JSON.parse(raw.startsWith('%')?decodeURIComponent(raw):raw)}
}
const draw=()=>room.render(s,'Live',1/60)
function info(){
  const visible={}
  scene.traverseVisible(o=>{
    if(o.isSkinnedMesh&&o.name==='Near_Head')visible[o.userData.name]=o.morphTargetInfluences.length
  })
  return {visible,hour,lights,size:[gl.domElement.width,gl.domElement.height],error:gl.getContext().getError()}
}
const limit=performance.now()+12000
do {
  await new Promise(requestAnimationFrame)
  draw()
}while(Object.keys(info().visible).length!==2&&performance.now()<limit)
function cost(){
  const g=gl.getContext(),px=new Uint8Array(4)
  const drain=()=>g.readPixels(0,0,1,1,g.RGBA,g.UNSIGNED_BYTE,px)
  for(let i=0;i<24;i++)draw()
  drain()
  const ms=[]
  for(let batch=0;batch<3;batch++){
    const start=performance.now()
    for(let i=0;i<90;i++){tick(s,1/60);draw()}
    drain()
    ms.push((performance.now()-start)/90)
  }
  return {...info(),ms,fps:1000/[...ms].sort((a,b)=>a-b)[1]}
}
// Probe both cheeks in the real framebuffer, relative to the posed eye centres.
function hours(){
  const g=gl.getContext(),w=g.drawingBufferWidth,h=g.drawingBufferHeight
  const heads={},result={}
  scene.traverseVisible(o=>{
    if(o.isSkinnedMesh&&o.name==='Near_Head')heads[o.userData.name]=o.skeleton
  })
  for(let t=0;t<24;t++){
    s.sky.hour=s.sky.light=t
    draw()
    const row=result[t]={}
    for(const [key,sk] of Object.entries(heads)){
      const sample=[]
      for(const side of ['l','r']){
        const p=sk.getBoneByName('eye_'+side).getWorldPosition(new Vector3())
        const at=room.project(p.x,p.y-.028,p.z+.009),r=Math.max(2,Math.round(w*.005))
        if(!at||at.x<.02||at.x>.98)continue
        const data=new Uint8Array(16*r*r)
        g.readPixels(Math.round(w*at.x)-r,Math.round(h*(1-at.y))-r,2*r,2*r,g.RGBA,g.UNSIGNED_BYTE,data)
        for(let i=0;i<data.length;i+=4)sample.push(.2126*data[i]+.7152*data[i+1]+.0722*data[i+2])
      }
      if(sample.length)row[key]=Math.round(sample.sort((a,b)=>a-b)[sample.length>>1])
    }
  }
  s.sky.hour=s.sky.light=hour
  draw()
  return {result,...info()}
}
window.lab={info,step:draw,cost,hours}
document.title='ready'

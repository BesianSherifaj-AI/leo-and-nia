const query=new URLSearchParams(location.search)
const port=Number(query.get('port'))
if(port>=49152&&port<=65535){
  const origin='http://127.0.0.1:'+port
  const studio=document.getElementById('studio')
  addEventListener('message',e=>{
    if(e.origin!==origin||e.source!==studio.contentWindow)return
    window.result=e.data
    document.title='ready'
  })
  studio.src=origin+'/runner.html?outer='+encodeURIComponent(location.origin)+(query.has('stream')?'&stream=1':'')
  await new Promise(()=>{})
}
if(query.has('stream'))document.body.className='stream'
const [key,secret,socket,view]=await (await fetch('/fixture')).json()
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const logs=[],errors=[]
window.result={logs,errors,passed:false}
async function frame(id,url) {
  const f=document.getElementById(id)
  await new Promise(resolve=>{f.onload=resolve;f.src=url})
  const w=f.contentWindow
  if(!w.labErrors)throw Error('Missing startup monitor on '+id)
  for(const level of ['warn','log']){
    const original=w.console[level].bind(w.console)
    w.console[level]=(...args)=>{
      original(...args)
      const line=[id,level,...args.map(x=>String(x).slice(0,250))]
      if(logs.length<24)logs.push(line)
    }
  }
  return w
}
async function sampleFrames(view){
  const source=[...view.document.querySelectorAll('canvas')].sort((a,b)=>b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight)[0]
  const c=document.createElement('canvas')
  c.width=96;c.height=64
  const ctx=c.getContext('2d',{willReadFrequently:true})
  let prev,peak=0
  const means=[]
  for(let i=0;i<12;i++){
    await new Promise(resolve=>view.requestAnimationFrame(resolve))
    ctx.drawImage(source,0,0,c.width,c.height)
    const data=ctx.getImageData(0,0,c.width,c.height).data
    let sum=0,changed=0
    for(let j=0;j<data.length;j+=4){
      sum+=data[j]+data[j+1]+data[j+2]
      if(prev&&Math.abs(data[j]-prev[j])+Math.abs(data[j+1]-prev[j+1])+Math.abs(data[j+2]-prev[j+2])>420)changed++
    }
    means.push(Math.round(sum/(3*c.width*c.height)))
    peak=Math.max(peak,changed/(c.width*c.height));prev=data
  }
  logs.push({means,peak})
  if(Math.min(...means)<3||Math.max(...means)>252||peak>.2)throw Error('Blank or flashing canvas')
}
async function until(fn) {
  const end=performance.now()+30000
  while(!fn()){if(performance.now()>end)throw Error('Timeout: '+fn);await wait(100)}
}
try{
  const engine=await frame('engine','/worker.html')
  await engine.boot(secret,socket)
  const s=engine.egg.s
  Object.assign(s.settings,{voice:false,speed:10,auto:false})
  Object.assign(s.sky,{sync:false,hour:13,rate:0,weather:'clear'})
  for(const m of Object.values(s.minds))m.initiative=false
  logs.push({initial:{forms:s.forms?.length||0,prints:s.prints?.length||0,drafts:Object.keys(s.modelDrafts||{})}})
  const studio=await frame('studio','/#'+key)
  await until(()=>studio.egg?.room.live)
  const live=await frame('live','/live?cam=wide&quality=medium&sound=0&view='+view)
  await until(()=>live.egg?.room.live)
  const {begin}=await import('/agenda.js')
  begin(s,'Leo',{kind:'computer',mine:true,idea:'Work at the computer.'})
  await until(()=>studio.egg.room.s.forms?.some(f=>f.shape==='custom'&&f.by==='Leo'&&f.x===30&&f.z===30))
  const f=studio.egg.room.s.forms.find(f=>f.by==='Leo'&&f.shape==='custom')
  const d=s.modelDrafts.Leo
  if(!f.ref||f.ref!==d.edit.base||s.prints.length)throw Error('Wrong saved reference or still printing')
  const {fingerprint}=await import('/resident-geometry.js')
  const saved=s.work.shelf[f.ref].data
  result.model=await fingerprint(saved.edit.source,saved.model)
  logs.push({placed:f,triangles:d.model.triangles,saved:d.edit.base,queue:s.prints.length})
  await until(()=>live.egg.room.s.forms?.some(item=>item.id===f.id&&item.ref===f.ref))
  for(const page of [studio,live])page.console.log('Received placed form',f.id,f.ref,page.egg.room.role)
  engine.console.log('Completed placement',d.edit.base)
  if(live.egg.room.role!=='stream'||studio.egg.room.role!=='host')throw Error('Unexpected socket roles')
  studio.egg.app.goTo(f.x,f.z,3.3,f.y-1.15)
  live.egg.scene.lookAt(f.x,f.z,4.05,f.y-1.15)
  if(query.has('stream'))live.egg.scene.adjustCamera(105,20)
  // The offscreen viewer may not receive animation frames. Check the active lens.
  const visible=query.has('stream')?live:studio
  const focus=visible.egg.scene.focus
  await until(()=>Math.hypot(focus.x-f.x,focus.y-f.y,focus.z-f.z)<.05)
  await wait(1400)
  await sampleFrames(visible)
  for(const w of [studio,live,engine])errors.push(...w.labErrors)
  visible.console.log('Camera target',focus.x,focus.y,focus.z)
  result.passed=!errors.length
}catch(e){errors.push(String(e))}
parent.postMessage(window.result,new URLSearchParams(location.search).get('outer'))

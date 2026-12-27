// Production worker, Studio and reconnect loop. Only the server and the saved world are stand-ins.
import '../../web/worker.js'
import * as bench from '../../web/workshop.js'
import {workContext} from '../../web/workbench.js'
import {spawnThing} from '../../web/kits.js'
import {remoteData,batches} from '../rig.js'

const report={full:0,edits:0},assert=(ok,message)=>{if(!ok)throw Error(message)}
function finish(error){
  if(error)report.error??=String(error.stack||error).slice(0,500)
  window.lab={info:()=>report,step(){}}
  document.title='ready'
}
window.addEventListener('error',e=>finish(e.error||e.message))
window.addEventListener('unhandledrejection',e=>finish(e.reason))
async function until(check,label=check){
  const end=performance.now()+10000
  while(!check()){
    assert(performance.now()<end,'Timed out waiting for '+label)
    await new Promise(requestAnimationFrame)
  }
}
const local=window.fetch,web=path=>new URL('../../web/'+path,import.meta.url)
window.fetch=async (url,opts)=>{
  const path=new URL(url.url||url,location.href).pathname
  if(path==='/api/load')return Response.json({state:null,revision:0})
  if(path==='/api/save')return Response.json({revision:1})
  if(path==='/api/status')return Response.json({ready:false,demo:false,memory:{gpu:null,ram:1,ramLimit:40}})
  if(path==='/api/connect')return Response.json({url:'studio',role:'host'})
  if(path.startsWith('/models/'))return local(web(path.slice(1)),opts)
  if(path.startsWith('/api/'))throw Error('Unexpected API '+path)
  return local(url,opts)
}
let worker,studio
const input=(...args)=>worker.onmessage({data:JSON.stringify(args)})
window.WebSocket=class{
  constructor(url){
    this.readyState=1;this.bufferedAmount=0
    if(url==='worker')worker=this
    else {assert(url==='studio','Unexpected socket');studio=this;queueMicrotask(()=>this.onopen())}
  }
  send(data){
    if(this===worker){
      assert(data[0]==='A'||data[0]==='H','Unexpected model request')
      const payload=data.slice(1),packet=JSON.parse(payload)
      assert(!packet.error,packet.error)
      if(packet.full)report.full++
      studio.onmessage({data:payload})
    }else if(data[0]==='['){
      const args=JSON.parse(data)
      if(args[0]==='workshop')report.edits++
      input(...args)
    }else input('attach')
  }
  close(){this.readyState=3;input('detach');this.onclose()}
}

async function test(){
  await window.boot('test','worker')
  const {s}=window.egg
  Object.assign(s.people.Leo,{x:-5.22,z:-1.15})
  let result
  for(const ops of batches('Test radio',remoteData())){
    result=bench.apply(s,'Leo',{rev:s.work.drafts.Leo?.rev||0,ops})
    assert(result.ok,result.text)
  }
  const eyes=await workContext(s,'Leo',true),facts=await workContext(s,'Leo',false)
  assert(eyes.image?.startsWith('data:image/jpeg;base64,')&&eyes.image.length>3000,'No workbench picture')
  assert(!facts.image&&facts.workshop.summary===eyes.workshop.summary&&facts.workshop.summary.includes('joy'),'Resident facts differ')
  report.residentView=true
  const {id}=spawnThing(s,result.job.thing,{x:-2,z:1},0,'Leo')
  const html=await (await local(web('index.html'))).text()
  const doc=new DOMParser().parseFromString(html,'text/html')
  doc.querySelectorAll('script').forEach(el=>el.remove())
  document.body.replaceWith(doc.body)
  const css=doc.head.querySelector('link[rel=stylesheet]')
  css.href=web(css.getAttribute('href').slice(1))
  document.head.append(css)
  await import('../../web/app.js')
  const {room}=window.egg
  await until(()=>room.live&&room.h.work?.library.length)
  document.querySelector('#tabs [value="things"]').click()
  const panel=document.querySelector('#panel')
  assert(panel.dataset.id==='things'&&panel.textContent.includes('Workshop'),'Missing workshop')
  const preview=()=>panel.querySelector('canvas[aria-label="Workshop preview"]')
  async function clickEdit(label){
    const button=[...panel.querySelectorAll('button[data-en-label]')].find(b=>b.dataset.enLabel===label)
    assert(button&&!button.disabled&&button.getClientRects().length,'Unavailable button '+label)
    const rev=room.h.work.rev
    button.click()
    await until(()=>room.h.work.rev>rev,label)
  }
  function set(label,value){
    const el=panel.querySelector('[aria-label="'+label+'"]')
    assert(el?.getClientRects().length,'Missing field '+label)
    el.value=value
    assert(el.value===value,'Unavailable '+label+' option '+value)
    el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}))
  }
  set('Design name','Studio box')
  await clickEdit('New solid')
  assert(room.s.work.screen.kind==='solid'&&room.s.work.screen.by==='You','Missing solid draft')
  const blank=preview().toDataURL()
  await clickEdit('Add shape')
  await until(()=>room.s.work.solids.draft?.data.root&&preview().toDataURL()!==blank)
  await clickEdit('Save design')
  const saved=room.h.work.library.find(a=>a.name==='Studio box'&&a.by==='You')
  assert(saved?.kind==='solid'&&s.work.shelf[saved.ref]?.data.nodes.length,'Missing saved box')
  report.saved=saved.ref
  set('Design name','Box mount')
  await clickEdit('New assembly')
  set('Part type','frame')
  await clickEdit('Add part')
  set('Part type','custom')
  set('Library shape',saved.ref)
  set('Position','0, 0.0625, 0')
  await clickEdit('Add part')
  set('First plug','p1.mount')
  set('Second plug','p2.mount')
  await clickEdit('Connect')
  const mount=room.s.work.screen
  assert(mount.parts[1].ref===saved.ref&&mount.links[0]?.b==='p2.mount','Missing custom part or mount')
  await clickEdit('Save design')
  report.assembly=room.h.work.library.find(a=>a.name==='Box mount')?.ref
  assert(report.assembly,'Missing assembly in library')
  await clickEdit('Build')
  await until(()=>s.things.some(t=>t.ref===report.assembly&&t.by==='You'&&t.done===2),'Host fabrication')
  report.built=true
  const radio=room.h.work.library.find(a=>a.by==='Leo')
  const entry=[...panel.querySelectorAll('button[data-library-ref]')].find(b=>b.dataset.libraryRef===radio.ref)
  assert(entry&&entry.getClientRects().length,'Missing library entry')
  entry.click()
  await until(()=>room.h.work.screen.ref===radio.ref&&room.s.work.screen.by==='You')
  const screen=room.s.work.screen
  assert(screen.parts.some(p=>p.id==='joy'),'Wrong draft')
  assert(!room.s.work.drafts&&!room.s.work.shelf,'Private workshop data on viewer socket')
  report.opened=screen.name
  set('Built machine',id)
  await clickEdit('Inspect')
  assert(room.s.work.screen.mode==='pins'&&room.s.work.screen.thing===id,'Missing inspector')
  const pins=()=>panel.querySelector('pre.out').textContent
  const pad=()=>panel.querySelector('canvas[aria-label*="joystick"]')
  const gear=()=>room.s.gear[id]
  const key=code=>pad().dispatchEvent(new KeyboardEvent('keydown',{code,bubbles:true}))
  pad().focus();key('ArrowUp')
  await until(()=>gear().controls.joy?.y===1&&gear().signals.tx?.in===1)
  await until(()=>/^tx .*\bin 1\b/m.test(pins()))
  report.signal=gear().signals.tx.in
  studio.close()
  assert(!room.live&&bench.gear(s,id).controls.joy.y===0,'Worker retained host grip after detach')
  await until(()=>room.live&&report.full===2&&gear().signals.tx?.in===0)
  const output=()=>pad().parentElement.querySelector('output').textContent
  report.reconnected=output()
  assert(gear().controls.joy.y===0&&output().includes('Y 0.00'),'Joystick stayed pressed after reconnect')
  await until(()=>/^tx .*\bin 0\b/m.test(pins()))
  assert(room.h.work.library.some(a=>a.ref===saved.ref)&&room.s.work.screen.thing===id,'Lost work after reconnect')
  pad().focus();key('ArrowRight')
  await until(()=>gear().controls.joy.x===1)
  assert(gear().controls.joy.y===0,'Stale key after reconnect')
  pad().dispatchEvent(new KeyboardEvent('keyup',{code:'ArrowRight',bubbles:true}))
  await until(()=>gear().controls.joy.x===0&&gear().signals.tx.in2===0)
  await until(()=>/^tx .*\bin2 0\b/m.test(pins()))
  report.pins=pins().split('\n').find(v=>v.startsWith('tx '))
  preview().scrollIntoView({block:'center'})
  report.ok=true
}
test().then(()=>finish(),finish)

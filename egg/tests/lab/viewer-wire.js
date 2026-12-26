// Shim only the loopback transport. No host world, model or speech requests.
const worker=location.pathname==='/worker.html',studio=location.pathname==='/'
const channel=new BroadcastChannel('test'),originalFetch=window.fetch
const api={ready:false,demo:true,memory:{gpu:null,ram:1,ramLimit:40}}
let ledger
if(!worker){
  const source=window.HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext=function(type,...args){
    const gl=source.call(this,type,...args)
    if(!ledger&&type==='webgl2'&&this.id==='world'){
      ledger=()=>({})
      ledger=window.watchGraphics(this)
    }
    return gl
  }
}
window.fetch=async (url,...rest)=>{
  if(typeof url!=='string'||!url.startsWith('/api/'))return originalFetch(url,...rest)
  if(url==='/api/load'){
    const state=(await import('/tests/damaged-world.mjs')).damagedWorld()
    const {fixture}=await import('/tests/lab/room-review.mjs')
    fixture(state,['people'],await import('/web/engine.js'))
    state.settings.auto=false;state.v2=true
    return Response.json({state,revision:0})
  }
  if(url==='/api/connect')return Response.json({url:'mock',role:studio?'host':'stream'})
  if(url==='/api/status')return Response.json(api)
  if(url==='/api/save')return Response.json({revision:1})
  if(url==='/api/stagefeed')return Response.json({})
  throw Error('Unexpected API '+url)
}
window.WebSocket=class{
  constructor(){
    this.readyState=1;this.bufferedAmount=0
    const deliver=data=>this.onmessage?.({data})
    window.command=(...a)=>deliver(JSON.stringify(a))
    channel.onmessage=({data})=>{
      if(worker){if(data[0]==='[')deliver(data)}
      else if(data[0]==='A'||studio&&data[0]==='H')deliver(data.slice(1))
    }
    setTimeout(()=>this.onopen?.(),0)
  }
  send(data){
    if(worker){if(data.startsWith('H{"error"'))parent.issue('error',data);if('AH'.includes(data[0]))channel.postMessage(data)}
    else channel.postMessage(data[0]==='['?data:'["attach"]')
  }
}
window.vary=i=>{
  const {host}=egg
  host.sky({hour:[9,17,22,14][i%4],weather:['clear','rain','snow','clear'][i%4]})
  const pairs=[['computer','hoops'],['hoops','computer'],['garden','music'],['lights','draw'],['snack','gallery']]
  for(const [k,n] of ['Leo','Nia'].entries())command('direct',n,pairs[i%pairs.length][k],'')
  if(i&&i%5===0)host.give('Nia','ball')
}
window.measure=()=>{
  if(window.stats)return
  const {scene,room}=egg,start=performance.now(),draw=scene.render
  const seen=new Set()
  let last,first,both,frames=[],costs=[],draws=0
  scene.render=(...args)=>{
    const t=performance.now()
    if(window.closeShot){
      scene.setShot({pos:{x:0,y:1.57,z:1.83},target:{x:0,y:1.37,z:.15},fov:40})
      args[1]='Live'
    }
    const result=draw(...args)
    const s=args[0]
    if(s.people.Nia?.held==='ball')seen.add('ball')
    if(s.people.Leo?.seated==='computer')seen.add('desk')
    if(s.people.Nia?.held==='ball'&&s.people.Leo?.seated==='computer')seen.add('both')
    draws++
    first??=performance.now()
    if(!both&&scene.bodyReady('Leo')&&scene.bodyReady('Nia'))both=performance.now()
    if(t-start>10000&&last){frames.push(t-last);costs.push(performance.now()-t)}
    last=t
    return result
  }
  window.stats=()=>{
    const info=scene.picture.info(),s=room.s,c=document.querySelector('#world')
    const mean=a=>a.reduce((n,x)=>n+x,0)/(a.length||1)
    const result={seconds:Math.round((performance.now()-start)/1000),first,both,draws,world:s.time,seen:[...seen],
      valid:s.things.some(t=>t.v===2)&&s.things.some(t=>t.food)&&s.gallery[0]?.title==='Green'&&s.lines.length>0&&s.forms.length>0&&s.blocks['0,0,17']!==undefined,
      width:c.width,height:c.height,tier:info.quality,frames:frames.length,fps:1000/mean(frames),max:Math.max(...frames),over25:frames.filter(t=>t>25).length,
      renderMs:mean(costs),gpu:info.gpuMs,mem:ledger(),heap:performance.memory?.usedJSHeapSize,resources:scene.info().memory}
    frames=[];costs=[]
    return result
  }
}
if(!worker)addEventListener('DOMContentLoaded',()=>{if(window.egg)window.measure()})
for(const kind of ['warn','error']){
  const write=console[kind]
  console[kind]=(...a)=>{parent.issue(kind,location.pathname+' '+a.map(x=>x?.stack||x).join(' ').slice(0,2500));write(...a)}
}
addEventListener('error',e=>parent.issue('error',location.pathname+' '+(e.error?.stack||e.message)))
addEventListener('unhandledrejection',e=>parent.issue('error',location.pathname+' '+(e.reason?.stack||e.reason)))

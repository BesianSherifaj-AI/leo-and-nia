// The parent and all three pages share the test server's origin.
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const frame=()=>new Promise(requestAnimationFrame)
const report=async (name,value={})=>fetch(location.pathname+'/'+name,{method:'POST',body:JSON.stringify(value)})
async function openPage(address,w,h,visible){
  const panel=document.createElement('iframe')
  panel.style.cssText='position:absolute;inset:0;border:0;pointer-events:none;width:'+w+'px;height:'+h+'px;'+(visible?'z-index:2':'z-index:1')
  panel.src=address
  const loaded=new Promise(resolve=>panel.onload=resolve)
  document.body.append(panel)
  await loaded
  return panel.contentWindow
}
async function run(){
  // Chromium attributes long animation frames to the top window.
  const tasks=[]
  if(PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')){
    new PerformanceObserver(list=>{
      for(const entry of list.getEntries()){
        if(tasks.length===48)break
        tasks.push([Math.round(entry.startTime),Math.round(entry.duration),entry.scripts.map(s=>
          [s.sourceURL.split('?')[0].split('/').pop(),s.sourceFunctionName,Math.round(s.duration)]).slice(0,5)])
      }
    }).observe({type:'long-animation-frame'})
  }
  const settings=await (await fetch(location.pathname+'/config')).json()
  if(settings.memory)await report('baseline')
  const worker=await openPage('/worker.html',512,360,false)
  await worker.boot(settings.worker,settings.ws)
  if(settings.memory){await sleep(900);await report('worker')}
  const stream=await openPage(settings.live+'&sound=0',1280,720,true)
  const cold=stream.cold
  const begin=performance.now()
  while(!cold?.ready&&performance.now()-begin<61000)await frame()
  if(!stream.egg)throw Error('no live page')
  if(settings.memory)await report('stream')
  const start=cold.report()
  await report('start',start)
  for(const phase of ['tier','night','lamp','rain','blocks']){
    cold.next(phase)
    for(let i=0;i<180&&cold.frames()<18;i++)await frame()
  }
  for(let i=0;i<100&&stream.egg.scene.picture.info().preparing;i++)await frame()
  cold.next('profile')
  for(let i=0;i<180&&cold.frames()<48;i++)await frame()
  const data=cold.report()
  data.parentTasks=tasks
  await report('result',data)
  if(settings.memory){
    const studio=await openPage(settings.studio,1280,720,false)
    for(let i=0;i<600&&!(studio.egg?.scene.bodyReady('Leo')&&studio.egg.scene.bodyReady('Nia'));i++)await frame()
    await sleep(1500)
    await report('studio',{ready:studio.egg?.scene.bodyReady('Leo')&&studio.egg.scene.bodyReady('Nia'),info:studio.egg?.scene.picture.info()})
    await sleep(750)
    await report('steady')
    // Close only the two test views and sample while the service still
    // owns its slot, before another team's next photo can affect the total.
    const still=document.createElement('canvas'),image=cold.snapshot()
    still.width=1280;still.height=720;still.style.cssText='position:absolute;inset:0;z-index:3'
    still.getContext('2d').drawImage(image,0,0,1280,720)
    document.body.append(still)
    for(const w of [studio,stream]){
      w.egg.scene.picture.gl.forceContextLoss()
      w.frameElement.remove()
    }
    await sleep(950)
    await report('viewsClosed')
  }
  return [data.shown,data.people,data.programs.length,data.cached.length]
}
window.lab={step:()=>run().then(v=>window.result=v),info:()=>window.result}
document.title='ready'

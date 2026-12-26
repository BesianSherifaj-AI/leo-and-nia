const report=row=>fetch(location.pathname,{method:'POST',body:JSON.stringify(row)})
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
const events=new Set()
window.issue=(kind,msg)=>{
  if(events.has(msg)||events.size>=60)return
  events.add(msg);report({[kind]:msg})
}
async function openPage(path){
  const frame=document.createElement('iframe')
  frame.style.cssText='position:absolute;inset:0;width:1920px;height:1080px;border:0'
  const ready=new Promise(resolve=>frame.onload=resolve)
  frame.src=path;document.body.append(frame)
  await ready
  return frame.contentWindow
}
async function run(){
  const worker=await openPage('/worker.html')
  await worker.boot('lab','mock')
  const live=await openPage('/live?quality=high&sound=0'),studio=await openPage('/')
  studio.document.body.classList.add('clean')
  const pages={live,studio}
  const begin=performance.now()
  for(const w of Object.values(pages)){
    while(!w.egg?.room.live&&performance.now()-begin<30000)await sleep(100)
    if(!w.egg?.room.live)throw Error(w.location.pathname+' did not receive the first world')
    w.measure()
    w.egg.scene.setQuality(1,1920*1080,2048)
    w.closeShot=true
  }
  studio.egg.app.look('Live')
  const close=document.body.hasAttribute('data-close')
  const seconds=Number(new URLSearchParams(location.search).get('seconds')),start=performance.now()
  for(let i=0;i<seconds;i+=15){
    if(!close&&i===15){
      for(const w of Object.values(pages))w.closeShot=false
      worker.command('setting','auto',true)
      worker.vary(0)
    }else if(!close&&i>=45&&i%30===15)worker.vary((i-15)/30)
    await sleep(start+Math.min(seconds,i+15)*1000-performance.now())
    for(const [name,w] of Object.entries(pages)){
      const q=w.stats()
      await report({name,phase:!close&&i?'demo':'close',...q})
      if((!i&&!q.valid)||!q.draws||!q.both)throw Error(name+' failed to render both people and intact work')
    }
  }
  if(!studio.egg.room.h.damaged.some(k=>k.includes('12 Lost')))throw Error('Drawing loss not reported')
  const scale=Math.min(innerWidth/3840,innerHeight/1080)
  for(const [i,w] of Object.values(pages).entries()){
    w.frameElement.style.transformOrigin='0 0'
    w.frameElement.style.transform='translate('+1920*scale*i+'px,'+(innerHeight-1080*scale)/2+'px) scale('+scale+')'
  }
  worker.frameElement.style.visibility='hidden'
  await report({pass:true})
  return 'both viewers passed'
}
window.lab={step:async()=>{try{window.result=await run()}catch(e){window.result=e.stack;await report({error:e.stack})}},info:()=>window.result}
document.title='ready'

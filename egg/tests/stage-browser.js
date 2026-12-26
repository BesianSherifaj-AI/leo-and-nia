// The shared photo service serves this test as static files. Run the real worker
// and studio or stream in isolated frames. Only the relay, HTTP and mind are fakes.
const q=new URLSearchParams(location.search),role=q.get('surface')
const web=name=>new URL('../web/'+name,import.meta.url)
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function until(f,label){
  for(let i=0;i<140;i++){if(f())return;await delay(45)}
  throw Error('Waiting for '+label)
}
async function page(){
  const raw=await fetch(web(role==='host'?'index.html':role+'.html')).then(r=>r.text())
  const doc=new DOMParser().parseFromString(raw,'text/html')
  for(const link of doc.querySelectorAll('link[rel=stylesheet]')){
    link.href=web(link.getAttribute('href').slice(1))
    document.head.append(link)
  }
  doc.querySelector('script')?.remove()
  document.body.replaceChildren(...doc.body.children)
  for(const type of ['localStorage','sessionStorage'])
    Object.defineProperty(window,type,{value:{getItem(){return null},setItem(){}}})
  const real=window.fetch
  window.fetch=async(url,init)=>{
    if(typeof url!=='string')return real(url,init)
    if(url.startsWith('/models/'))return real(web(url.slice(1)),init)
    if(!url.startsWith('/api/'))return real(url,init)
    const data=parent.answer(role,url.slice(5),JSON.parse(init.body||'{}'))
    return new Response(JSON.stringify(data))
  }
  window.WebSocket=class{
    constructor(){this.readyState=1;setTimeout(()=>this.onopen(),1)}
    send(value){
      if(!this.joined){this.joined=true;parent.join(role,this)}
      else parent.pass(role,value)
    }
  }
  await import(web(role==='host'?'app.js':role+'.js'))
  if(role==='worker')await window.boot('fixture','fixture')
}
async function run(){
  const clients={},notes=[],decisions=[],seen=[]
  let offer=false
  const to=(role,data)=>clients[role]?.onmessage({data})
  const tell=(...args)=>to('worker',JSON.stringify(args))
  const command=(op,data)=>tell('stage',op,data)
  const wish={id:'fixture-1',user:'Aria',who:'both',mode:'ask',kind:'free',text:'Act like a pair of wind-up robots'}
  const poll={left:23,options:['Nia','Leo','both'].map((who,i)=>({who,text:['Spin','Wave','Dance'][i],votes:[71,27,102][i]}))}
  if(q.has('long')){
    wish.text='Move slowly like two wind-up robots trying to greet the audience from opposite sides of the same little stage.'
    for(const o of poll.options)o.text=wish.text
  }
  window.join=(role,socket)=>{clients[role]=socket;if(role!=='worker')tell('attach')}
  window.pass=(role,value)=>{
    if(role==='host')return to('worker',value)
    if(role!=='worker')return
    if(value[0]==='T'){
      const [id,kind,c]=JSON.parse(value.slice(1))
      if(kind==='hear')decisions.push([c.name,c.source,c.free,c.must,c.where.includes('cannot leave')])
      setTimeout(()=>tell('thought',id,kind==='hear'?{kind:'no'}:{mode:'pass'},null),10)
      return
    }
    const data=value.slice(1)
    if(value[0]==='H'){
      const m=JSON.parse(data)
      if(m.note||m.error)notes.push(m.note||m.error)
    }else if(data.includes('private test pose')||data.includes('private viewer ID'))throw Error('Private data reached the stream')
    to('host',data)
    if(value[0]==='A')to('live',data)
  }
  window.answer=(role,api,data)=>{
    if(api==='connect')return {url:'fixture',role}
    if(api==='status')return {ready:true,room:14000,minute:0,sees:false,device:'test',label:'Offline test',
      memory:{ram:3,ramLimit:22},stage:{enabled:true,cooldown:20,limit:2,seconds:30,queue:poll.options.map((o,i)=>({
        id:'fixture-'+(i+2),who:o.who,user:['Fern','Sky','Dara'][i],text:o.text,mode:'ask'})),
        modes:{wave:'ask',spin:'ask',dance:'ask',bow:'ask',clap:'ask',free:'ask'},private:'private viewer ID'}}
    if(api==='load')return {revision:0}
    if(api==='stagefeed')return {enabled:true,poll,delivery:!offer||data.ack||data.ready.length!==2?null:wish,current:data.ack?wish:null,
      thanks:q.has('thanks')?{user:'River'}:null}
    return {}
  }
  const host=q.has('studio'),tall=q.has('portrait')
  async function frame(surface,width,height){
    const f=document.createElement('iframe')
    f.width=width;f.height=height;f.src='stage-browser.html?surface='+surface+'&sound=0&cam=stage'
    if(surface==='worker')f.style.cssText='position:absolute;left:-600px;top:0'
    else f.style.transform='scale('+Math.min(innerWidth/width,innerHeight/height)+')'
    document.body.append(f)
    await until(()=>f.contentWindow.egg?.room?.live||surface==='worker'&&clients.worker,surface)
    return f.contentWindow
  }
  const worker=await frame('worker',512,360)
  worker.egg.s.settings.voice=false;worker.egg.s.sky.sync=false;worker.egg.s.sky.hour=14
  if(!host){
    command('bring',{who:'both'});command('keep',{who:'both'})
    command('set',{backdrop:q.get('set')||'tide',camera:q.get('lens')||'full'})
    offer=true
  }
  const view=await frame(host?'host':'live',host?1500:tall?1080:1920,host?940:tall?1920:1080)
  const room=view.egg.room,doc=view.document
  if(host){
    await until(()=>room.h.minds,'host snapshot')
    const click=label=>{
      const b=[...doc.querySelectorAll('button')].find(el=>el.getClientRects().length&&
        [el.getAttribute('aria-label'),el.textContent.trim()].includes(label))
      if(!b||b.disabled)throw Error('Missing or disabled button '+label)
      b.click();seen.push(label)
    }
    if(view.egg.app.view!=='Stage')click('Stage')
    click('Bring both on stage')
    await until(()=>room.s.stage.people.Nia.on,'both on stage')
    click('Keep here')
    await until(()=>room.s.stage.people.Leo.keep,'keep both')
    offer=true
    click('Enable controls')
    await until(()=>doc.querySelector('.stage-grips i[data-part=rightHand]'),'projected handles')
    const key=type=>doc.getElementById('world').dispatchEvent(new view.KeyboardEvent(type,{key:'d',code:'KeyD',bubbles:true,cancelable:true}))
    const before=worker.egg.s.people.Leo.x
    const uncaught=key('keydown');await delay(420);key('keyup')
    if(Math.abs(worker.egg.s.people.Leo.x-before)<.01)throw Error('Keyboard movement failed '+JSON.stringify({uncaught,view:view.egg.app.view,notes}))
    await delay(200)
    const handle=doc.querySelector('.stage-grips i[data-who=Leo][data-part=rightHand]')
    const b=handle.getBoundingClientRect(),hand=worker.egg.s.people.Leo.hand.y
    // Synthetic pointer events have no hardware pointer ID to capture.
    handle.setPointerCapture=()=>{}
    const drag=(type,y)=>handle.dispatchEvent(new view.PointerEvent(type,{pointerId:3,clientX:b.x,clientY:b.y+y,bubbles:true}))
    drag('pointerdown',0);drag('pointermove',-138)
    await until(()=>worker.egg.s.people.Leo.hand.y>hand+.25,'pull through projected handle')
    doc.getElementById('world').dispatchEvent(new view.KeyboardEvent('keydown',{code:'KeyF',bubbles:true}))
    drag('pointerup',-138)
    await until(()=>room.s.stage.people.Leo.frozen,'freeze')
    if(worker.egg.s.people.Leo.hand.y<hand+.24)throw Error('Freeze lost the held pose')
    command('savePose',{who:'both',name:'private test pose'})
    await until(()=>room.h.stage.poses.length,'host library')
    if(q.has('tab'))click(q.get('tab'))
  }
  await until(()=>room.s.stage.chat?.current,'public acknowledgement')
  if(q.has('long'))worker.egg.life.tell('Nia','Here is a full sentence to check the space for captions below our feet.')
  await delay(750)
  if(decisions.length!==2||decisions.some(r=>r.slice(1).join()!=='viewer,true,false,true'))throw Error('Wrong authority or stage evidence '+JSON.stringify(decisions))
  const canvas=doc.querySelector('canvas#world')
  window.metrics={seen,decisions,notes,viewport:[view.innerWidth,view.innerHeight],pixels:[canvas.width,canvas.height],
    handles:doc.querySelectorAll('.stage-grips i').length,hostFields:Object.keys(room.h).length,
    label:doc.querySelector('.stage-wish p')?.textContent,calls:view.egg.scene.info().render.calls}
  if(q.has('measure')){
    const frame=()=>new Promise(done=>view.requestAnimationFrame(done))
    for(let i=0;i<60;i++)await frame()
    let last=view.egg.scene.info().render.frame
    const times=[]
    for(let i=0;i<301;i++){
      const t=await frame(),n=view.egg.scene.info().render.frame
      if(n!==last)times.push(t)
      last=n
    }
    const samples=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b)
    metrics.fps=+(samples.length*1000/(times.at(-1)-times[0])).toFixed(1)
    metrics.p95=+samples[Math.floor(samples.length*.95)].toFixed(1)
    metrics.max=+samples.at(-1).toFixed(1)
    metrics.calls=view.egg.scene.info().render.calls
  }
  if(!host&&window.metrics.hostFields)throw Error('Host payload on stream')
}
if(role)await page()
else{
  try{await run()}catch(e){window.metrics={error:e.stack};console.error(e)}
  document.title='ready'
}

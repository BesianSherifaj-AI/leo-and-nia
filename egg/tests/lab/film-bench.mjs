// Run with film-live.html?bench=1 and window.lab.speed(). Advance the
// editor between cuts only. During each measured sequence use actual frames.
export async function speed({director,scene}){
  const update=director.update,render=scene.render,prepare=scene.setShot.prepare
  const stats=[],spikes=[],intervals=[],work=[],slow=[]
  const stamp=new PerformanceObserver(entries=>{
    for(const e of entries.getEntries())slow.push([e.startTime,e.duration])
  })
  stamp.observe({type:'longtask'})
  await scene.picture.settled()
  const requested=new URLSearchParams(location.search).get('quality')||'medium'
  scene.setQuality(requested)
  await new Promise(resolve=>setTimeout(resolve,600))
  const startQuality=scene.picture.info().quality
  let current,frame=6,cuts=0,prev,cpu,head=0,lead=-1,prepared=0
  let done
  const full=new Promise(r=>done=r)
  const round=n=>+n.toFixed(2)
  director.update=(s,dt,set,V)=>{
    const now=performance.now()
    if(frame<5){
      const elapsed=now-prev
      intervals.push(round(elapsed));work.push(round(cpu))
      if(elapsed>25)spikes.push([cuts,frame+1,round(elapsed),round(cpu),prev,scene.picture.info().render.calls])
      if(++frame===5&&cuts===60)done()
    }
    head++
    function send(v){
      if(current!==undefined&&current!==v.cut&&cuts<60){
        cuts++;frame=0
        if(lead>=0&&head>lead)prepared++
        stats.push(lead>=0?head-lead:0);lead=-1
      }
      current=v.cut;set(v)
    }
    send.prepare=v=>{lead=head;prepare(v)}
    prev=now
    // Keep the programme playing at the normal rate for five frames.
    return update(s,frame<5?dt:.45,send,V)
  }
  scene.render=(...args)=>{render(...args);cpu=performance.now()-prev}
  try{
    await full
    const values=intervals.slice().sort((a,b)=>a-b)
    const info=scene.picture.info()
    return {cuts,prepared,startQuality,lead:stats,quality:info.quality,n:values.length,median:values[150],p95:values[285],max:values.at(-1),
      over25:spikes.length,maxCPU:Math.max(...work),slow:spikes.slice(0,24).map(([cut,at,ms,cpu,start,calls])=>
        ({cut,at,ms,cpu,calls,longTask:slow.some(([t,d])=>t<start+ms&&t+d>start)})),intervals}
  }finally{director.update=update;scene.render=render;stamp.disconnect()}
}

// Every window plays every line by itself, so two open windows in one browser
// used to say each sentence twice. A sounding, visible studio speaks; guests stay silent meanwhile.
export function createFloor(role,{locks=globalThis.navigator?.locks,doc=globalThis.document}={}){
  if(!locks)return {want(){},mine:()=>true,dispose(){}}
  if(role==='guest'){
    let mine=true
    const poll=async()=>{
      try{
        mine=!(await locks.query()).held?.some(x=>x.name==='egg-voice')
      }catch{
        mine=true
      }
    }
    const timer=setInterval(poll,250)
    timer.unref?.()
    poll()
    return {want(){},mine:()=>mine,dispose(){clearInterval(timer)}}
  }
  let wished=false
  let held=false
  let unavailable=false
  let controller
  let release
  const visible=()=>!doc?.hidden
  const request=()=>{
    if(!wished||!visible()||controller||unavailable)return
    const active=new AbortController()
    controller=active
    locks.request('egg-voice',{mode:'exclusive',signal:active.signal},async lock=>{
      if(!lock)return
      if(controller!==active||!wished||!visible())return
      held=true
      await new Promise(resolve=>{release=resolve})
      held=false
      release=null
    }).catch(error=>{
      if(error.name!=='AbortError')unavailable=true
    }).finally(()=>{
      if(controller===active)controller=null
      if(wished&&visible()&&!unavailable)request()
    })
  }
  const withdraw=()=>{
    controller?.abort()
    release?.()
    held=false
  }
  const change=()=>{
    if(!visible())withdraw()
    else if(wished)request()
  }
  doc?.addEventListener('visibilitychange',change)
  return {want(on){
    wished=!!on
    if(wished)request()
    else withdraw()
  },mine:()=>held||unavailable,
  dispose(){
    wished=false
    withdraw()
    doc?.removeEventListener('visibilitychange',change)
  }}
}

export async function playOnce(id,play,{locks=globalThis.navigator?.locks,store}={}){
  if(!locks)return play()
  return locks.request('egg-note',{mode:'exclusive'},async()=>{
    let saved=store
    try{
      saved??=globalThis.localStorage
      if(saved?.getItem('egg-note')===id)return false
    }catch{}
    await play()
    try{
      saved??=globalThis.localStorage
      saved?.setItem('egg-note',id)
    }catch{}
    return true
  })
}

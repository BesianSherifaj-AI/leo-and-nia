// Only the computer needs the workshop. A world from before team 5's init has
// no work state and must not advertise a tool it cannot operate.
const adapters=new WeakMap()
export async function workContext(s,n,vision=false,workshop){
  if(s.desk?.app==='model'&&!workshop){
    const modelDraft=(await import('./modeller.js')).modelContext(s,n)
    if(vision&&typeof document!=='undefined')await (await import('./modellerPreview.js')).proof(s.desk.doc)?.done
    return {modelDraft,...(vision&&typeof document!=='undefined'?{image:(await import('./desktop.js')).desktopImage(s)}:{})}
  }
  if(!workshop&&!s.work)return {}
  try{
    const api=workshop||adapters.get(s)||await import('./workshop.js')
    let {image,...view}=api.context(s,n,vision&&!s.desk)
    if(image?.then)image=await image
    if(s.desk&&vision&&s.minds?.[n]?.vision!==false&&typeof document!=='undefined'){
      try{
        if(s.desk.app==='workshop'&&s.work&&api.view){
          const current=api.view(s)
          if(current)await (await import('./workview.js')).prepareWork(current)
        }
        image=(await import('./desktop.js')).desktopImage(s)
      }
      catch(e){view.summary+=' Picture unavailable. '+e.message}
    }
    if(!Number.isInteger(view?.rev)||typeof api.apply!=='function')throw Error('Missing revision or apply function')
    adapters.set(s,api)
    const displays=(s.things||[]).filter(t=>t.done===t.parts?.length).flatMap(t=>(t.parts||[]).filter(p=>p.kind==='screen').map(p=>t.id+'.'+p.id))
    const computer={camera:vision&&s.minds?.[n]?.vision!==false,running:!!s.monitor?.running,seated:s.people?.[n]?.seated==='computer',displays:displays.slice(0,12)}
    return {computer,workshop:structuredClone(view),...(vision&&image?{image}:{})}
  }catch(e){
    adapters.delete(s)
    return {workError:'Workshop unavailable: '+String(e.message).slice(0,180)}
  }
}

export function workApply(s,n,request){
  const api=adapters.get(s),fail=text=>({ok:false,text})
  if(!api)return fail('The workshop is not connected.')
  if(!Array.isArray(request?.ops)||!request.ops.length)return fail('No workshop operation was requested.')
  try{
    if(request.rev!==api.context(s,n).rev)return fail('The workbench changed. Read the current revision before editing.')
    // Pass only the checked operations. The worker supplies the actor independently.
    const result=api.apply(s,n,{rev:request.rev,ops:request.ops})
    if(typeof result?.ok==='boolean'&&typeof result.text==='string')return result
  }catch(e){
    // A failed call may already have edited the bench. Never replay it.
    return fail('Check the workbench before another edit. '+String(e?.message||e).slice(0,160))
  }
  return fail('No confirmed workshop result. Check the bench before another edit.')
}

// The shared monitor never serves a hidden picture, even to a host window.
export function frameKey(meta){
  if(meta.state!=='on'||meta.hidden||meta.installed===false||!Number.isSafeInteger(meta.n)||meta.n<=0)return null
  if(meta.epoch!==undefined&&(!Number.isSafeInteger(meta.epoch)||meta.epoch<0))return null
  return (meta.epoch??'legacy')+'/'+meta.n
}

// Only the operator panel supplies a preview callback. Stage, stream and eyes
// use the public path even when a window happens to have a host key.
export async function readFrame(pc,meta,previous,{request,options,preview}){
  if(meta.hidden&&preview&&meta.state==='on'&&meta.installed!==false){
    const prefix=(meta.epoch??'legacy')+'/private/'
    const prior=previous?.startsWith(prefix)?Number(previous.slice(prefix.length)):0
    const shot=await preview(pc,prior,options.signal)
    if(options.signal.aborted||!Number.isSafeInteger(shot.n)||shot.n<=0)return {}
    if(shot.n===prior)return {key:previous}
    const jpeg='data:image/jpeg;base64,'
    if(!shot.image?.startsWith(jpeg))return {}
    const bytes=Uint8Array.from(atob(shot.image.slice(jpeg.length)),c=>c.charCodeAt(0))
    return {key:prefix+shot.n,blob:new Blob([bytes],{type:'image/jpeg'})}
  }
  const key=frameKey(meta)
  if(!key||key===previous)return {key}
  const frame=await request('/pc/'+pc+'.jpg?n='+meta.n,options)
  if(options.signal.aborted||!frame.ok)return {}
  return {key,blob:await frame.blob()}
}

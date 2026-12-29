// Both viewers use public monitor metadata. No pixels are shared between them.
export function frameKey(meta){
  if(meta.state!=='on'||meta.hidden||meta.installed===false||!Number.isSafeInteger(meta.n)||meta.n<=0)return null
  if(meta.epoch!==undefined&&(!Number.isSafeInteger(meta.epoch)||meta.epoch<0))return null
  return (meta.epoch??'legacy')+'/'+meta.n
}

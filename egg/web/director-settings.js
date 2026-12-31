export const shotModes=['auto','follow','close','two','shoulder','gaze']
export const defaultShot={mode:'auto',primary:'',secondary:'',hold:false,rack:false,strength:1}

// Only references already present in the public picture may leave the host.
export function directorSettings(old=defaultShot,patch={},known=()=>true){
  const next={...defaultShot},ref=v=>typeof v==='string'&&(v===''||/^(person|item|thing):[^\x00-\x1f]{1,96}$/.test(v))
  for(const value of [old||{},patch||{}]){
    if(shotModes.includes(value.mode))next.mode=value.mode
    for(const k of ['primary','secondary'])if(ref(value[k])&&(value!==patch||value[k]===''||known(value[k])))next[k]=value[k]
    for(const k of ['hold','rack'])if(typeof value[k]==='boolean')next[k]=value[k]
    if(Number.isFinite(value.strength))next.strength=Math.max(0,Math.min(1,value.strength))
  }
  return next
}

export function cameraReference(s,ref){
  const j=ref.indexOf(':'),id=ref.slice(j+1)
  switch(ref.slice(0,j)){
    case 'person':return Object.hasOwn(s.minds||{},id)&&Object.hasOwn(s.people||{},id)
    case 'item':return Object.hasOwn(s.items||{},id)&&!s.items[id].hidden
    case 'thing':return !!s.things?.some(t=>t.id===id&&t.big)
    default:return false
  }
}

// A URL that pins a camera and a replay both own their own framing.
export const usesHostCamera=(cam,follow,replay)=>!follow&&!replay&&cam==='auto'

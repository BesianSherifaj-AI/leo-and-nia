// Host-side appearance fields. Never pass arbitrary save keys to a shader.
export const controls=['jaw','cheeks','nose','lips','eyes','spacing','brow','chin','age','tone','freckles','beard']
export const pigments=['lips','cheeks','lids']
const valid=c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)
const clamp=(v,min)=>Math.max(min,Math.min(1,Number.isFinite(v)?v:0))

export function portraitLook(look){
  const out={},face=look.face
  if(Array.isArray(face)&&face.length===controls.length)out.face=face.map(x=>clamp(x,0))
  else if(face&&typeof face==='object'&&!Array.isArray(face)){
    const pairs=controls.filter(k=>Number.isFinite(face[k])).map(k=>[k,clamp(face[k],-1)])
    if(pairs.length)out.face=Object.fromEntries(pairs)
  }
  if(valid(look.roots))out.roots=look.roots
  if(look.makeup){
    const palette={}
    for(const region of pigments){
      const colour=look.makeup[region]
      if(valid(colour))palette[region]=colour
    }
    if(Object.keys(palette).length)out.makeup=palette
  }
  return out
}

export function proportions(face,defaults){
  // The legacy cast generator supplies twelve unit samples. Named fitted
  // proportions are signed, with zero representing the neutral portrait.
  if(Array.isArray(face))return controls.map((key,i)=>{
    const value=clamp(face[i]??.5,0)
    if(key==='age')return value*.94
    if(key==='tone')return (value-.5)*.7
    return value*2-1
  })
  return controls.map(k=>clamp(face?.[k]??defaults?.[k],-1))
}

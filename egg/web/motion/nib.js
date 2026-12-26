// The worker publishes the same tip, grip and shaft direction used for drawing
// the prop. The palm remains the attachment point used by physics.
const profiles={
  marker:[.120,.008,.055],pencil:[.170,.004,.052],ink:[.143,.005,.054],
  brush:[.206,.005,.056],chalk:[.091,.006,.043],pastel:[.084,.006,.045],
  charcoal:[.139,.004,.052],knife:[.175,.006,.058],spray:[.155,.029,.058],
  eraser:[.068,.015,.041]
}
export function nibProfile(tool){
  if(['oil','watercolour','acrylic','wash'].includes(tool))tool='brush'
  const [length,radius,pinch]=profiles[tool]||profiles.ink
  return {length,radius,pinch}
}
const add=(a,b,d=1)=>({x:a.x+b.x*d,y:a.y+b.y*d,z:a.z+b.z*d})
const unit=a=>{const k=Math.hypot(a.x,a.y,a.z)||1;return {x:a.x/k,y:a.y/k,z:a.z/k}}
const cross=(a,b)=>unit({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x})
function local(yaw,r,y,f){
  return {x:r*Math.cos(yaw)+f*Math.sin(yaw),y,z:r*Math.sin(yaw)-f*Math.cos(yaw)}
}
// Horizontal sheets use a low hypothenar support. Hand and tip round-trip
// through this same offset, including the desk tablet rotated by 90 degrees.
export function paperPalm(tip,yaw){return add(tip,local(yaw,.059,.042,-.108))}
export function writingPose(p,action,weight){
  const flat=action?.nib==='down',low=flat&&action.paperGrip
  const yaw=p.yaw,tool=action?.medium||'marker',profile=nibProfile(tool)
  const tip=add(p.hand,low?local(yaw,-.059,-.042,.108):flat?{x:0,y:-.15,z:0}:local(yaw,0,0,.15))
  const axis=unit(low?local(yaw,.26,.84,-.48):flat?local(yaw,-.25,.95,-.14):local(yaw,-.30,.14,-.945))
  const forward=unit(low?local(yaw,-.24,-.12,1):flat?local(yaw,.09,-.96,.25):local(yaw,-.03,.31,.95))
  const face=low?local(yaw,-.76,-.65,-.11):flat?local(yaw,-.85,.04,-.4):local(yaw,-.8,-.55,.27)
  const normal=cross(cross(forward,face),forward)
  const span=profile.radius+.0065
  const side=cross(axis,forward),up=cross(side,axis)
  const pads={}
  for(const [name,x,y,along] of [['thumb',-.94,-.34,.007],['index',.29,.96,-.004],['middle',.77,-.64,-.007]]){
    // On older boards the wrist landmark is 150 mm from the surface.
    // The thumb supports the upper barrel behind the index fingertip.
    const distance=low?profile.pinch+along+(name==='thumb'?.018:0):name==='thumb'?.084:name==='index'?.060:.056
    const q=add(add(add(tip,axis,Math.min(profile.length-.004,distance)),side,x*span),up,y*span)
    pads[name]={...q,weight}
  }
  return {...profile,tip,axis,forward,normal,pads,weight,tool}
}

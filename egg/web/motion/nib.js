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
// For a high mark pivot the marker upward about the palm, retaining
// the same grip-to-tip length.
export const markerReach=(lift=0)=>.15*Math.cos(lift)
export const markerHeight=(lift=0)=>.15*Math.sin(lift)
export function writingPose(p,action,weight){
  const flat=action?.nib==='down',low=flat&&action.paperGrip
  const yaw=p.yaw,tool=action?.medium||'marker',profile=nibProfile(tool)
  const lift=action?.tipLift||0
  const tip=add(p.hand,low?local(yaw,-.059,-.042,.108):flat?{x:0,y:-.15,z:0}:local(yaw,0,markerHeight(lift),markerReach(lift)))
  if(!flat){
    // A tripod on the vertical surface. The thumb opposes the index and
    // middle finger from further up the barrel, across the thumb web.
    if(action?.gripShort==null){
      const axis=unit(local(yaw,-.222,.323*Math.cos(lift)-Math.sin(lift),-Math.cos(lift)-.323*Math.sin(lift)))
      const side=cross({x:0,y:1,z:0},axis),up=cross(axis,side)
      const height=Math.max(0,Math.min(1,(p.hand.y-p.y+(p.crouch||0)-1.48)/.5))
      const forward=unit(local(yaw,.06,.552+1.8*height,1))
      const normal=cross(cross(forward,local(yaw,-.8,-.521,.27)),forward)
      const pads={}
      for(const [name,x,y,d,r] of [['thumb',.993,.12,.087,.0099],['index',-.508,.862,.063,.0083],['middle',.071,-.997,.048,.010]]){
        const along=Math.min(profile.length-.004,d),span=profile.radius+r
        const q=add(add(add(tip,axis,along),side,x*span),up,y*span)
        pads[name]={...q,weight}
      }
      return {...profile,tip,axis,forward,normal,pads,weight,tool,board:true}
    }
    // Keep the pen's tripod geometry in one rotating frame. Board height
    // changes the pitch of the whole grip while the finger offsets stay fixed.
    const pitch=(r,y,f)=>local(yaw,r,y*Math.cos(lift)+f*Math.sin(lift),f*Math.cos(lift)-y*Math.sin(lift))
    const shaft=unit({x:-.222,y:.323,z:1})
    const transverse=cross({x:0,y:1,z:0},shaft)
    const binormal=cross(shaft,transverse)
    const axis=unit(pitch(shaft.x,shaft.y,-shaft.z))
    const side=pitch(transverse.x,transverse.y,-transverse.z)
    const up=pitch(binormal.x,binormal.y,-binormal.z)
    const short=action?.gripShort??0
    const r=.29-.03*short,height=.23-.11*short,f=Math.sqrt(1-r*r-height*height)
    const forward=unit(pitch(r,height,f))
    const normal=unit(pitch(-f,0,r))
    const pads={}
    // Offsets include the soft pads between the tip bones and the shaft.
    const long=1-short
    for(const [name,x,y,d,r,turn,shift,pad] of [
      ['thumb',.993,.12,.087,.0099,.34,0,0],
      ['index',-.508,.862,.063,.0083,0,-.008,.0007],
      ['middle',.071,-.997,.048,.010,.32,.014,-.002]
    ]){
      const along=Math.min(profile.length-.004,d+long*shift),span=profile.radius+r+long*pad
      const angle=Math.atan2(y,x)+long*turn
      const q=add(add(add(tip,axis,along),side,Math.cos(angle)*span),up,Math.sin(angle)*span)
      pads[name]={...q,weight}
    }
    return {...profile,tip,axis,forward,normal,pads,weight,tool,board:true,upright:true}
  }
  const axis=unit(low?local(yaw,.26,.84,-.48):local(yaw,-.25,.95,-.14))
  const forward=unit(low?local(yaw,-.24,-.12,1):local(yaw,.09,-.96,.25))
  const face=low?local(yaw,-.76,-.65,-.11):local(yaw,-.85,.04,-.4)
  const normal=cross(cross(forward,face),forward)
  const span=profile.radius+.0065
  const side=cross(axis,forward),up=cross(side,axis)
  const pads={}
  for(const [name,x,y,along] of [['thumb',-.94,-.34,.007],['index',.29,.96,-.004],['middle',.77,-.64,-.007]]){
    // The thumb supports the upper barrel behind the index fingertip.
    const distance=low?profile.pinch+along+(name==='thumb'?.018:0):name==='thumb'?.084:name==='index'?.060:.056
    const q=add(add(add(tip,axis,Math.min(profile.length-.004,distance)),side,x*span),up,y*span)
    pads[name]={...q,weight}
  }
  return {...profile,tip,axis,forward,normal,pads,weight,tool}
}

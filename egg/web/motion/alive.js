// The small movements a living body makes without deciding anything: balance
// over the ankles, the slow give of the spine, the head riding on the neck.
// Everything here is a few millimetres or a degree. The feet and the hands at
// work are solved afterwards, so no footprint and no grip moves with it.
const unit=x=>Math.max(0,Math.min(1,x||0))
// Two slow waves whose periods share no beat repeat after many minutes.
const wave=(t,a,b)=>.62*Math.sin(t*a)+.38*Math.sin(t*b+1.7)
// A hand in another hand or on another body is fitted to the millimetre: the trunk keeps still under it.
const precise=new Set(['draw','type','scope','blocks','climb','getup','sleep','greet','highfive'])

export function createAlive(name=''){
  let t=0,calm=0
  for(const c of name)t=(t*31+c.charCodeAt(0))%977
  const out={x:0,z:0,lean:0,roll:0,twist:0,chest:0,nod:0,turn:0,tilt:0}
  return (p,info,dt,volume)=>{
    const f=p.face||{},m=p.motor||{}
    // A held breath and a picture that stands still keep the pose they have.
    if(!dt||info.alive===false||f.breath===false)return out
    t+=dt
    const still=p.asleep||m.steady||f.steady||p.fall||p.air||info.s?.arena?.match?.players?.includes(info.name)||precise.has(p.action?.op)
    const want=still?0:1-.8*unit((m.drive||0)/.5)
    calm+=(want-calm)*(1-Math.exp(-dt*(m.steady?14:2.2)))
    const seat=p.sitProgress||m.stool||0,feet=p.ground||p.ride?0:calm*(1-unit(seat))
    // Hands on keys or around a tool keep the shoulders quieter.
    const trunk=calm*(m.instrument||m.left?.busy||m.right?.busy?.35:1)
    out.x=.0042*feet*wave(t,.71,1.13);out.z=.0050*feet*wave(t+31,.83,1.31)
    out.lean=.0105*trunk*wave(t+7,.53,.97);out.roll=.0095*trunk*wave(t+53,.47,.89)
    out.twist=.0130*trunk*wave(t+19,.39,.73);out.chest=-.011*trunk*volume
    // The head corrects itself more often than the trunk.
    const own=f.head?0:calm // a head held on purpose stays as it was chosen
    out.nod=.019*own*wave(t+11,.61,1.43)-(own&&.5*(out.lean+out.chest))
    out.turn=.030*own*wave(t+43,.43,1.07);out.tilt=.016*own*wave(t+71,.37,.83)
    return out
  }
}

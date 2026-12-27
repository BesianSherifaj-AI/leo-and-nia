// Short struck samples. Inharmonic modes describe a test piece, not a note.
// The existing effects bus controls both studio and stream volume.
const profiles={
  ring:[930,.52,.24],clang:[604,.34,.45],chime:[1860,.61,.13],clack:[530,.075,.44],
  knock:[343,.092,.42],thud:[135,.064,.76],thump:[181,.068,.62],tap:[638,.083,.42],
  tick:[1240,.045,.56],rustle:[630,.088,.98],crunch:[730,.12,.94],
  puff:[165,.086,.98],splash:[390,.19,.91]
}
export function impact(d,rate=24000){
  const [centre,decay,noise]=profiles[d.sound]||profiles.tap
  const f=centre*Math.min(1.36,Math.max(.72,Math.pow((d.strength+8)*120/(d.density+28),.115)))
  const samples=new Float32Array(Math.ceil(rate*decay*1.65))
  let seed=7837,low=0
  for(let i=0;i<samples.length;i++){
    const t=i/rate,a=t*f*6.2831853
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    const white=seed/2147483648-1
    low+=(white-low)*Math.min(.98,f*.001)
    const modes=Math.sin(a)+.48*Math.sin(a*2.71)+.18*Math.sin(a*4.82)
    const edge=Math.exp(-t*350),start=Math.min(1,t*1800)
    samples[i]=.14*start*(.59*white*edge+Math.exp(-t*5.7/decay)*((1-noise)*modes+noise*low*2))
  }
  return samples
}
export function strike(context,bus,d){
  if(!context||!d||!Object.hasOwn(profiles,d.sound))return
  const rate=24000,data=impact(d,rate),buffer=context.createBuffer(1,data.length,rate)
  buffer.copyToChannel(data,0)
  const source=context.createBufferSource()
  source.buffer=buffer;source.connect(bus);source.start()
}

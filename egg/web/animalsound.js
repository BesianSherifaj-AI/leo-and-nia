export function createAnimalSound(ac,bus){
  const notes={bark:[175,86,.24,.11,'triangle'],cluck:[510,285,.2,.07,'triangle'],chirp:[1450,2480,.16,.045,'sine'],purr:[112,84,.35,.035,'sine'],soft:[360,240,.12,.025,'sine'],feed:[820,320,.06,.025,'triangle'],step:[160,90,.04,.018,'triangle']}
  function play(event,space){
    const spec=notes[event.kind];if(!spec||space.gain<.004)return
    const [from,to,length,level,wave]=spec,t=ac.currentTime
    const osc=ac.createOscillator(),filter=ac.createBiquadFilter(),pan=ac.createStereoPanner(),gain=ac.createGain()
    osc.type=wave;osc.frequency.setValueAtTime(from,t);osc.frequency.exponentialRampToValueAtTime(to,t+length)
    filter.type='lowpass';filter.frequency.value=Math.min(space.hz,ac.sampleRate*.46)
    pan.pan.value=space.pan;gain.gain.setValueAtTime(.0001,t);gain.gain.exponentialRampToValueAtTime(level*space.gain,t+.008);gain.gain.exponentialRampToValueAtTime(.0001,t+length)
    osc.connect(filter);filter.connect(pan);pan.connect(gain);gain.connect(bus);osc.onended=()=>{osc.disconnect();filter.disconnect();pan.disconnect();gain.disconnect()};osc.start(t);osc.stop(t+length+.02)
  }
  return {play}
}

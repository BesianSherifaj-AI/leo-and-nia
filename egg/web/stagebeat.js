// Use the same clock for physical motion, the light pulse and the local percussion.
// Voice and thinking keep their original wall-clock time.
export const pace=s=>(s.settings?.speed||1)*(s.stage?.active?s.stage.speed||1:1)

export function createBeat(){
  let last
  return (s,ac,bus)=>{
    const stage=s.stage
    if(!stage?.active||!stage.beat||s.paused){last=undefined;return false}
    const beat=Math.floor(s.time*stage.bpm/60)
    if(beat===last)return true
    last=beat
    // A short low drum on the downbeat and a softer rim tap on the other beats.
    const down=beat%4===0,t=ac.currentTime,length=down?.21:.095
    const oscillator=ac.createOscillator(),gain=ac.createGain()
    oscillator.frequency.setValueAtTime(down?152:880,t)
    oscillator.frequency.exponentialRampToValueAtTime(down?49:422,t+length*.5)
    gain.gain.setValueAtTime(0,t)
    gain.gain.linearRampToValueAtTime(down?.48:.12,t+.003)
    gain.gain.exponentialRampToValueAtTime(.0001,t+length)
    oscillator.connect(gain);gain.connect(bus)
    oscillator.start(t);oscillator.stop(t+length+.005)
    return true
  }
}

export function nowPlaying(s){
  const t=s.tune
  if(!t||t.over||s.time>=t.at+t.length)return ''
  const credit=t.credits?.findLast(c=>c.turn&&c.at<=s.time-t.at)
  const title=credit?.title||t.title,author=credit?.author||t.author||t.by
  return title?'♪ '+title+(author?'  ·  '+author:''):''
}
// Physical dance and the visible metronome use the current part's tempo.
export function songBeat(s){
  const t=s.tune
  if(!t||t.over||s.time>=t.at+t.length)return null
  const current=t.bars?.findLast(b=>b.at<=s.time-t.at)
  return {at:t.at+(current?.at||0),bpm:current?.bpm??t.bpm??null}
}

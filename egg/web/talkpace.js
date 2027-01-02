// How spoken lines share one room: how long a line takes, where it can be broken off,
// and who hears whom. Nothing here decides what anybody says.
import {zone} from './nav.js'

// A ready line waits this long for somebody else's line before that one ends at its next sentence.
export const PATIENCE=3
// A turn that is not about talking may still bring words when the other line ends this soon after the answer.
export const SOON=3
// For this many seconds the same sentence of the same speaker is not said again.
export const REPEAT=90
const LONGEST=140

// Without a recording: a short breath and about sixteen letters a second. A measured voice brings its own pace.
export const lineSeconds=(text,perLetter)=>perLetter?.4+text.length*perLetter:.9+text.length*.062

export function hears(s,from,n){
  const p=s.people[from],q=s.people[n]
  if(!p||!q||from===n||q.away||q.asleep||s.minds[n]?.hearing===false)return false
  return Math.hypot(p.x-q.x,p.z-q.z)<=(zone(p)===zone(q)?16:7)
}

// Places where a speaker can stop: after every sentence, and inside a very long one after a comma.
export function sentenceEnds(text){
  const out=[]
  let from=0
  function soft(to){
    while(to-from>LONGEST){
      const part=text.slice(from,from+LONGEST),hit=[...part.matchAll(/[,;:–—]\s+/g)].filter(m=>m.index>LONGEST*.3).at(-1)
      const gap=hit?hit.index+hit[0].length:part.lastIndexOf(' ')+1
      if(gap<=0)break
      out.push(from+=gap)
    }
  }
  for(const m of text.matchAll(/[.!?…]+["”’)]*\s+/g)){
    const to=m.index+m[0].length
    soft(to)
    if(to<text.length)out.push(to)
    from=to
  }
  soft(text.length)
  return out
}

// The next sentence end that is still ahead: its first unspoken letter and its second in the line.
// Word times of the recording are [seconds, first letter, length]. Where they are missing the letters share the time.
export function breakPoint(text,elapsed,seconds,words,margin=.12){
  for(const at of sentenceEnds(text)){
    const word=words?.find(w=>w[1]>=at),stop=word?word[0]-.05:seconds*at/text.length
    if(stop<=elapsed+margin)continue
    return seconds-stop>.8?{at,stop}:null
  }
  return null
}

// The part of a line that was heard when it stopped in the middle, in whole words.
export function heardUntil(text,elapsed,seconds,words){
  if(words?.length){
    const last=words.findLast(w=>w[0]<=elapsed)
    return last?last[1]+last[2]:words[0][1]+words[0][2]
  }
  // The word that has begun counts as heard.
  const end=text.indexOf(' ',Math.floor(text.length*Math.max(0,Math.min(1,elapsed/Math.max(.1,seconds)))))
  return end<0?text.length:end
}

// Pure local score checks for the optional LM Studio trial. No default music.
import fs from 'node:fs'
import {parseABC,measure,summary,phrase} from '../web/notes.js'
import {fingering} from '../web/fingering.js'
import {musicCommand} from '../web/band.js'

export function judge(parts){
  if(parts[0].notes){
    const notes=phrase(parts[0]),bpm=parts[0].bpm,bar=240/bpm
    const duration=Math.max(...notes.map(q=>q[0]+q[2]))
    const bars=Array.from({length:Math.ceil(duration/bar)},(_,i)=>({at:bar*i,duration:bar}))
    return {notes,metrics:measure({notes,bars,top:4,chords:[]})}
  }
  const s={time:0},a=parts[0]
  const score=parseABC(a.abc,{instrument:a.instrument})
  for(const [i,part] of parts.entries()){
    const p=parseABC(part.abc,{instrument:part.instrument})
    if(i&&Math.abs(p.length-score.length)>.001)throw Error('Match the other part’s total time, '+score.length.toFixed(2)+' seconds.')
    musicCommand(s,part.by,{...part,action:i?'join':'play'})
  }
  const mixed={...score,notes:s.tune.notes,chords:s.tune.chords}
  const issues=fingering(mixed.notes).issues
  return {title:s.tune.title,notes:mixed.notes,metrics:measure(mixed),result:summary(mixed,issues),issues,
    key:score.key,meter:score.meter,bpm:score.bpm,bars:score.bars.length,chords:mixed.chords}
}
if(process.argv[1]?.endsWith('music_judge.mjs')){
  try{process.stdout.write(JSON.stringify(judge(JSON.parse(fs.readFileSync(0,'utf8')))))}
  catch(e){process.stdout.write(JSON.stringify({error:e.message}));process.exitCode=1}
}

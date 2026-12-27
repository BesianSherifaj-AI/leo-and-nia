// Takes store timed events, never microphone or system audio. They use the
// same renderer as the keyboard, the songbook, and offline export.
const clone=v=>structuredClone(v)
const short=x=>Math.round(x*10000)/10000
const empty=bpm=>({key:'none',meter:'4/4',bpm,notes:[],bars:[],lyrics:[],chords:[],length:0})
export function printTake(score){
  const take=empty(score.bpm||96)
  for(const key in take)if(score[key]!=null)take[key]=clone(score[key])
  take.notes=take.notes.filter(q=>!q[6]?.count).map(([t,m,d,v,id='piano',voice='1',o={}])=>{
    const {by,studio,pan,...notation}=o
    return [t,m,d,v,id,voice,notation]
  })
  return take
}
export function layer(base,track,label){
  const score=printTake(base)
  if(track.notes.length+score.notes.length>4096||track.length>600)throw Error('Limit a take to 4096 notes and ten minutes.')
  if(!track.notes.length)throw Error('No notes recorded. Your previous draft is intact.')
  const ids=new Set(score.notes.map(q=>q[5]))
  const names=new Map()
  for(const row of printTake(track).notes){
    const original=row[5]
    if(!names.has(original)){
      const stem=String(label||original||'take').slice(0,22)
      if(!/^[\w.-]+$/.test(stem))throw Error('Name a track with letters, numbers, dots or dashes.')
      let name=stem
      for(let i=2;ids.has(name);i++)name=stem+'-'+i
      names.set(original,name);ids.add(name)
    }
    row[5]=names.get(original)
    score.notes.push(row)
  }
  score.notes.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  score.length=Math.max(score.length,track.length)
  const last=score.bars.at(-1),duration=last?.duration||240/score.bpm
  let edge=last?last.at+duration:0
  while(edge+.0001<score.length){
    score.bars.push({at:short(edge),duration,bpm:last?.bpm||score.bpm,key:last?.key||score.key,meter:last?.meter||score.meter})
    edge+=duration
  }
  score.length=short(Math.min(600,Math.max(score.length,edge)))
  return score
}
export function asDraft(score,n,title,source){
  return {author:source?.author||n,title,part:1,parts:[{by:n,take:printTake(score)}],
    ...(source?.title===title&&source.version?{version:source.version}:{})}
}

export function captureKey(recording,time,{midi,velocity,instrument}){
  const key=instrument+'/'+midi,prev=recording.held[key]
  const at=short(Math.max(0,Math.min(600,time-recording.at)))
  if(prev!=null){
    const q=recording.notes[prev]
    q[2]=Math.max(.018,short(at-q[0]))
    delete recording.held[key]
  }
  if(velocity>0&&at<599.98&&recording.notes.length<4096-recording.base.notes.length){
    recording.held[key]=recording.notes.length
    recording.notes.push([at,midi,.018,velocity>1?velocity/127:velocity,instrument,'take',{captured:true}])
  }
}
export function arm(s,base,title,source){
  s.musicRecording={at:s.time,base:base?printTake(base):empty(96),title,source,notes:[],held:{}}
}
export function finish(s){
  const r=s.musicRecording
  for(const index of Object.values(r.held)){
    const q=r.notes[index]
    captureKey(r,s.time,{midi:q[1],instrument:q[4],velocity:0})
  }
  const length=Math.max(...r.notes.map(q=>q[0]+q[2]),0)
  return asDraft(layer(r.base,{...empty(r.base.bpm),notes:r.notes,length},'take'),'You',r.title,r.source)
}

export function radioAt(s,id){
  const radio=s.things?.find(t=>(!id||t.id===id)&&t.on&&
    (t.kind==='radio'||t.parts?.some(p=>p.kind==='radio'||p.kind==='speaker')))
  if(!radio)throw Error('Switch on a radio or speaker machine first.')
  return radio.id
}
export function sourcePosition(s,t){
  if(t?.device==='phone')return s.people?.[t.by]
  if(t?.device==='radio')return s.gear?.[t.radio]||s.items?.[t.radio]||s.things?.find(q=>q.id===t.radio)
  if(t?.studio)return {x:-5.92,z:-1.15}
  return s.people?.[t?.by]
}

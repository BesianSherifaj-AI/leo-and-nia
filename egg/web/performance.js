// Transform a copy of a written part. All voices, rests, lyrics and pedal lifts
// share the same clock. Never swing tuplets or move the end of a bar.
import {signature,pitchName} from './notes.js'

const pitched=q=>!['clap','drums'].includes(q[4])
const round=t=>Math.round(t*1e5)/1e5
export function feel(r,old={}){
  const result={...old}
  for(const [k,min,max] of [['tempo',24,300],['swing',0,1],['touch',.1,1.5]]){
    if(r[k]===undefined)continue
    if(!Number.isFinite(r[k])||r[k]<min||r[k]>max)throw Error(k+' needs '+min+' to '+max+'.')
    result[k]=r[k]
  }
  return result
}
export function performPart(score,settings={}){
  const {swing=0,tempo=score.bpm,touch=1}=settings
  if(!swing&&tempo===score.bpm&&touch===1)return score
  const beat=60/score.bpm,scale=score.bpm/tempo
  const straight=new Set()
  if(swing)for(const [t,,,,,voice] of score.notes){
    const b=score.bars.findLast(b=>b.at<=t+.0001)
    const phase=(t-b.at)/beat
    if(Math.abs(phase*3-Math.round(phase*3))<.002&&Math.abs(phase-Math.round(phase))>.01)
      straight.add(voice+'/'+b.at+'/'+Math.floor(phase))
  }
  function time(t,voice){
    if(!swing)return round(t*scale)
    const b=score.bars.findLast(b=>b.at<=t+.0001)
    if(!b)return round(t*scale)
    const phase=(t-b.at)/beat,step=phase-Math.floor(phase)
    const full=Math.floor(phase)+1<=b.duration/beat+.001
    if(full&&!straight.has(voice+'/'+b.at+'/'+Math.floor(phase)))t+=beat*swing*Math.min(step,1-step)/3
    return round(t*scale)
  }
  const notes=score.notes.map(([t,m,d,v,id,voice,o])=>{
    const at=time(t,voice),end=time(t+d,voice),opts={...o}
    if(o?.pedal)opts.pedal=Math.max(0,round(time(t+d+o.pedal,voice)-end))
    return [at,m,Math.max(.001,round(end-at)),Math.min(1,v*touch),id,voice,opts]
  })
  const move=q=>({...q,at:time(q.at,q.voice)})
  return {...score,bpm:tempo,notes:notes.sort((a,b)=>a[0]-b[0]||a[1]-b[1]),length:time(score.length),
    bars:score.bars.map(b=>({...move(b),duration:round(b.duration*scale),swing})),
    lyrics:score.lyrics.map(move),chords:score.chords.map(move)}
}

export function fromBar(score,bar){
  if(bar==null||bar===1)return score
  const first=score.bars[bar-1]
  if(!Number.isInteger(bar)||!first)throw Error('Choose a start bar from 1 to '+score.bars.length+'.')
  const shift=first.at,move=q=>({...q,at:round(q.at-shift)})
  const visible=rows=>rows.filter(q=>q.at>=shift-.0001).map(move)
  const notes=[]
  for(const [t,m,d,v,id,voice,o] of score.notes){
    const end=t+d+(o?.pedal||0)
    if(end<=shift+.00001||o?.count||t<shift&&['clap','drums'].includes(id))continue
    const start=Math.max(t,shift),length=Math.max(.001,t+d-start)
    notes.push([round(start-shift),m,round(length),v,id,voice,{...o,
      seek:(o?.seek||0)+round(start-t),pedal:Math.max(0,round(end-start-length)),bar:Math.max(bar,o?.bar||bar)}])
  }
  return {...score,bpm:first.bpm,key:first.key,meter:first.meter,barOffset:bar-1,
    notes,bars:visible(score.bars),lyrics:visible(score.lyrics),chords:visible(score.chords),length:round(score.length-shift)}
}

export const channelId=q=>(q[4]||'piano')+'/'+(q[5]||'1')
export const levelOf=(levels,q)=>levels?.[channelId(q)]??levels?.[q[4]||'piano']??1
export function critique(score,levels={}){
  const notes=score.notes.filter(q=>q[3]>0&&!q[6]?.count&&levelOf(levels,q)>0)
  if(!notes.length)return 'Silent throughout.'
  const outside=[],scales=new Map(),endings=[]
  let end=0,rests=0
  for(const q of notes){
    const [t,m,d]=q,finish=t+d+(q[6]?.pedal||0)
    if(t-end>.05)rests+=t-end
    if(finish>end+.001)endings.length=0
    if(finish>=end-.001)endings.push(pitched(q)?pitchName(m):q[4])
    end=Math.max(end,finish)
    const b=score.bars?.findLastIndex(b=>b.at<=t+.0001)??-1
    const key=score.bars?.[b]?.key||score.key
    if(!key||!pitched(q)||/^(none|perc)$/i.test(key)||outside.length>=3)continue
    if(!scales.has(key)){
      const sig=signature(key)
      scales.set(key,new Set([0,2,4,5,7,9,11].map((pc,i)=>(pc+(sig['CDEFGAB'[i]]||0)+12)%12)))
    }
    if(!scales.get(key).has(m%12))outside.push(pitchName(m)+' bar '+(b+1+(score.barOffset||0)))
  }
  const tail=Math.max(0,score.length-end)
  return [outside.length?'Outside key (check intent) '+outside.join(', '):'',
    'Ends on '+[...new Set(endings)].slice(0,5).join('+')+(tail>.05?' then '+tail.toFixed(2)+' s rest':''),
    rests>.05?rests.toFixed(2)+' s gaps':''].filter(Boolean).join('. ')+'.'
}

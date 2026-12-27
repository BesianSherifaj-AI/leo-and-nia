const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
const semitone={C:0,D:2,E:4,F:5,G:7,A:9,B:11}
export function key(text){
  const m=/^([A-Ga-g])([#b♭♯]?)(-?\d)$/.exec(String(text).trim())
  return m?semitone[m[1].toUpperCase()]+(m[2]==='#'||m[2]==='♯'?1:m[2]?-1:0)+12*(Number(m[3])+1):null
}
// "E4 1" is a note, "C4+E4 2" is two keys at once, "rest 1" is silence.
export function phrase({bpm,notes,abc,instrument}){
  if(abc)return parseABC(abc,{bpm,instrument}).notes
  const beat=60/clamp(Number(bpm)||90,50,170),out=[];let at=0
  for(const item of notes.slice(0,24)){
    const [names,length]=String(item).trim().split(/[\s:]+/),beats=clamp(Number(length)||1,.25,4)
    const keys=[...new Set(names.split('+').map(key).filter(k=>k!==null&&k>=33&&k<=96))].slice(0,5)
    if(!keys.length&&!/^(?:r|rest|-)$/i.test(names))continue
    for(const k of keys)out.push([+(at*beat).toFixed(3),k,+Math.max(.08,beats*beat*.94).toFixed(3),.74])
    at+=beats
    if(at*beat>24)break
  }
  if(!out.length)throw Error('There were no playable notes.')
  return out
}

export const instruments='piano guitar bass drums marimba accordion synth clap voice nylon sax cello clarinet ebass epiano flute kalimba harp strings trumpet violin'.split(' ')
const names='C C# D Eb E F F# G Ab A Bb B'.split(' ')
export const pitchName=m=>names[m%12]+(Math.floor(m/12)-1)
const fail=message=>{throw Error(message)}
const pretty=x=>Number(x.toFixed(4))
const dynamics={ppp:.2,pp:.31,p:.43,mp:.55,mf:.68,f:.8,ff:.92,fff:1}
const modes={maj:0,min:-3,m:-3,dor:-2,phr:-4,lyd:1,mix:-1,aeo:-3,ion:0,loc:-5}
export function signature(text){
  if(/^(none|perc)$/i.test(text))return {}
  const m=/^([A-G])([#b]?)\s*(major|minor|m|maj|min|dorian|dor|phrygian|phr|lydian|lyd|mixolydian|mix|aeolian|aeo|ionian|ion|locrian|loc)?$/i.exec(text)
  if(!m)fail('Unknown key '+text+'. Use K:C, K:Dm or a mode.')
  const count='FCGDAEB'.indexOf(m[1].toUpperCase())-1+(m[2]==='#'?7:m[2]?-7:0)+modes[(m[3]||'maj').toLowerCase().slice(0,3)]
  if(Math.abs(count)>7)fail('Key '+text+' needs more than seven accidentals.')
  return Object.fromEntries([...(count<0?'BEADGCF':'FCGDAEB').slice(0,Math.abs(count))].map(k=>[k,Math.sign(count)]))
}
function fraction(s,what){
  const m=/^(\d+)\/(\d+)$/.exec(s)
  if(!m||+m[1]<1||+m[1]>64||![1,2,4,8,16,32,64].includes(+m[2]))fail('Invalid '+what+' '+s+'. Write a fraction such as 3/4.')
  return [+m[1],+m[2]]
}
function multiplier(str){
  const [,n,slashes,d]=/^(\d*)(\/*)(\d*)$/.exec(str)
  if(n==='0'||d==='0'||(slashes.length>1&&d))fail('Invalid length '+str)
  const v=Number(n||1)/(d?+d:2**slashes.length)
  if(v<1/128||v>128)fail('Length '+str+' is outside 1/128 to 128 units.')
  return v
}
function voiceSpec(value,base){
  const id=value.split(/\s/)[0]
  if(!/^[\w.-]{1,28}$/.test(id))fail('V: needs a short voice name or number.')
  const label=/(?:name|nm)="([^"]+)"/i.exec(value)?.[1]||id
  const option=k=>new RegExp('\\b'+k+'="?([\\w-]+)','i').exec(value)?.[1]?.toLowerCase()
  const instrument=option('instrument')||option('inst')||(instruments.includes(label.toLowerCase())?label.toLowerCase():base)
  if(!instruments.includes(instrument))fail('Unknown instrument '+instrument+'. Choose '+instruments.join(', ')+'.')
  const hand=option('hand')||(/^(lh|left)$/i.test(id)?'left':/^(rh|right)$/i.test(id)?'right':null)
  if(hand&&!['left','right'].includes(hand))fail('Use hand=left or hand=right.')
  return {id,label,instrument,hand}
}

// Split voices before counting bars. Retain the written bars for precise later edits.
function fields(source,defaults){
  const h={title:'',key:defaults.key||'C',meter:defaults.meter||'4/4',bpm:defaults.bpm??96,unit:defaults.unit||''}
  const voices=new Map()
  let current,body=false
  function select(id){
    const v=voiceSpec(id,defaults.instrument||'piano')
    if(!voices.has(v.id)){
      if(voices.size===8)fail('At most 8 voices in one part.')
      voices.set(v.id,{...v,lines:[]})
    }
    current=voices.get(v.id)
    if(id!==v.id)Object.assign(current,v)
  }
  const lines=source.replace(/\\n/g,'\n').replace(/\r/g,'').replace(/%[^\n]*/g,'')
    .replace(/\[V:([^\]]+)\]/gi,'\nV:$1\n').split('\n')
  for(let line of lines){
    line=line.trim()
    if(!line)continue
    const f=/^([a-zA-Z]):\s*(.*)$/.exec(line)
    if(!f){
      if(!current)select('1')
      current.lines.push({music:line,lyrics:[]});body=true;continue
    }
    const [,tag,value]=f
    if(tag==='V'){select(value);continue}
    if(tag==='w'){
      const row=current?.lines.at(-1)
      if(!row)fail('Put w: under the notes it belongs to.')
      row.lyrics.push(value);continue
    }
    if(['X','C','R','S','Z','N','P','W','I','O','B','A','D','H'].includes(tag))continue
    const key=()=>value.replace(/\s+(?:clef=)?(?:bass|treble|alto|perc)\b.*$/i,'').trim()
    if(body){
      // Every voice may write its header again. A new voice may have its own key.
      if(tag==='K'&&key()===(current?.key||h.key))continue
      if(tag==='K'&&current&&!current.lines.length){signature(key());current.key=key();continue}
      if(tag==='M'&&(value==='C'?'4/4':value==='C|'?'2/2':value)===h.meter||tag==='L'&&value===h.unit)continue
      const tempo=tag==='Q'&&/^(?:(\d+\/\d+)\s*=\s*)?(\d+(?:\.\d+)?)$/.exec(value.trim())
      if(tempo&&(([a,b])=>+tempo[2]*4*a/b)(fraction(tempo[1]||'1/4','tempo unit'))===h.bpm)continue
      fail('Place '+tag+': before the music. Start a new part to change it.')
    }
    if(tag==='T')h.title=value.slice(0,80)
    else if(tag==='M')h.meter=value==='C'?'4/4':value==='C|'?'2/2':value
    else if(tag==='K')h.key=key()
    else if(tag==='L')h.unit=value
    else if(tag==='Q'){
      const m=/^(?:(\d+\/\d+)\s*=\s*)?(\d+(?:\.\d+)?)$/.exec(value.replace(/"[^"]*"/g,'').trim())
      if(!m)fail('Tempo needs Q:100 or Q:1/4=100.')
      const [a,b]=fraction(m[1]||'1/4','tempo unit')
      h.bpm=+m[2]*4*a/b
    }else fail('Unknown ABC field '+tag+':')
  }
  if(!body)fail('No ABC notes or rests found.')
  if(!Number.isFinite(h.bpm)||h.bpm<24||h.bpm>300)fail('Use 24 to 300 quarter notes per minute.')
  const [top,bottom]=fraction(h.meter,'meter')
  h.unit||=top/bottom<.75?'1/16':'1/8'
  const [u,d]=fraction(h.unit,'note unit')
  return {...h,top,bottom,beats:top*4/bottom,step:u*4/d,barSeconds:top*4/bottom*60/h.bpm,
    voices:[...voices.values()].filter(v=>v.lines.length)}
}

function readBars(v,h,limit){
  const sig=signature(v.key||h.key),bars=[]
  let start=false,ending=0,events=[],acc={},raw='',tuple=0,broken=1,velocity=.68,accent=false,short=false,label='',pedal
  const problem=why=>fail('Voice '+v.id+', bar '+(bars.length+1)+': '+why)
  function close(end=false){
    if(!events.length){if(end&&bars.length)bars.at(-1).end=true;return}
    if(tuple||broken!==1)problem('unfinished triplet or broken rhythm.')
    if(bars.length>=limit)problem('write at most '+limit+' bars per part.')
    const beats=events.reduce((n,e)=>n+e.beats,0)
    bars.push({raw:raw.trim(),start,end,ending,events,beats})
    start=false;ending=0;raw='';events=[];acc={}
  }
  function pitch(token){
    const [,a,c,s]=/^([_=^]*)([A-Ga-g])([,']*)$/.exec(token)
    const letter=c.toUpperCase(),oct=(letter===c?4:5)+[...s].reduce((n,k)=>n+(k==="'"?1:-1),0)
    const k=letter+oct
    if(a)acc[k]=a==='='?0:a[0]==='_'?-a.length:a.length
    const m=(oct+1)*12+semitone[letter]+(acc[k]??sig[letter]??0)
    if(m<0||m>127)problem(token+' is outside MIDI range.')
    return {m,k,explicit:!!a}
  }
  for(const row of v.lines){
    let s=row.music
    const sung=[]
    while(s){
      const token=/^(?:\s+|\[\||\|\]|\|:|:\||::|\|\||\||\[?[12](?!\d)|\(\d(?::\d*){0,2}|[()]|"[^"]*"|![^!]+!|[.~-]|<+|>+|\[[^\]]+\]\d*(?:\/+\d*)?|(?:[_^]{1,2}|=)?[A-Ga-gzZxX][,']*\d*(?:\/+\d*)?)/.exec(s)?.[0]
      if(!token)problem('cannot read “'+s.slice(0,16)+'”. Check note spelling and brackets.')
      s=s.slice(token.length)
      if(token.includes('|')&&token[0]!=='"'||token==='::'){
        close(token.startsWith(':'))
        if(token.endsWith(':'))start=true
        continue
      }
      if(/^\[?[12]$/.test(token)){close();ending=+token.at(-1);continue}
      raw+=token
      if(/^\s|^[()~]$/.test(token))continue
      if(token[0]==='"'){label=token.slice(1,-1).slice(0,24);continue}
      if(token[0]==='!'){
        const mark=token.slice(1,-1).toLowerCase()
        if(Object.hasOwn(dynamics,mark))velocity=dynamics[mark]
        else if(['accent','>','sfz'].includes(mark))accent=true
        else if(['ped','pedal','ped('].includes(mark))pedal=true
        else if(['ped-up','pedal-up','ped)','*'].includes(mark))pedal=false
        else if(mark==='staccato')short=true
        else problem('unknown decoration '+token+'. Try !p!, !mf!, !f! or !ped!.')
        continue
      }
      if(token==='-'){
        if(!events.at(-1)?.pitches.length)problem('tie needs a preceding note.')
        events.at(-1).tie=true;continue
      }
      if(token[0]==='('){
        if(!/^\(3(?::2(?::3)?)?$/.test(token)||tuple)problem('use (3 for a triplet.')
        tuple=3;continue
      }
      if(token==='.'){short=true;continue}
      if(/^[<>]/.test(token)){
        if(!events.length||broken!==1)problem('broken rhythm needs two notes.')
        const f=.5**token.length
        events.at(-1).beats*=token[0]==='>'?2-f:f
        broken=token[0]==='>'?f:2-f;continue
      }
      const chord=token[0]==='[',rest=/^[zx]/i.test(token)
      const head=chord?token.slice(0,token.indexOf(']')+1):token.match(/^[=_^]*[A-Za-z][,']*/)[0]
      const pitches=[]
      let inner=1
      if(chord){
        let part=head.slice(1,-1).trim()
        while(part){
          const m=/^((?:[_^]{1,2}|=)?[A-Ga-g][,']*)(\d*(?:\/+\d*)?)\s*/.exec(part)
          if(!m||pitches.length===12)problem('use up to 12 pitches in a chord, e.g. [CE]2.')
          if(!pitches.length)inner=multiplier(m[2])
          else if(m[2]&&multiplier(m[2])!==inner)problem('use V: for different lengths in one chord.')
          pitches.push(pitch(m[1]));part=part.slice(m[0].length)
        }
        if(!pitches.length)problem('empty chord.')
      }else if(!rest)pitches.push(pitch(head))
      const factor=multiplier(token.slice(head.length))
      const whole=/^[ZX]/.test(head)
      if(whole&&factor!==1)problem('write a separate Z for each full bar of rest.')
      const beats=inner*factor*(whole?h.beats:h.step)*broken*(tuple?2/3:1)
      if(tuple)tuple--
      if(!Number.isFinite(beats)||beats<=0)problem('invalid note length.')
      const event={beats,pitches,velocity:Math.min(1,velocity+(accent?.14:0)),short,label,pedal}
      if(events.length>=128)problem('at most 128 events in a bar.')
      events.push(event)
      if(!rest)sung.push(event)
      broken=1;short=accent=false;label='';pedal=undefined
    }
    raw+=' '
    for(const verse of row.lyrics){
      let i=0
      for(const word of verse.match(/[^\s\-|_*]+|[_*]/g)||[]){
        if(i>=sung.length)problem('more syllables than notes on the previous line.')
        if(word!=='*'&&word!=='_')(sung[i].words??=[]).push(word.replace(/~/g,' '))
        i++
      }
    }
  }
  close()
  if(!bars.length)problem('no notes or rests.')
  if(start||tuple||broken!==1||label||accent||short)problem('unfinished marking after the last note.')
  for(const [i,b] of bars.entries()){
    const diff=b.beats-h.beats
    if(Math.abs(diff)<1e-6)continue
    if(diff<0&&bars.length>1&&(i===0||i===bars.length-1)&&
      Math.abs(bars[0].beats+bars.at(-1).beats-h.beats)<1e-6)continue
    fail('Voice '+v.id+', bar '+(i+1)+' has '+pretty(b.beats*h.bottom/4)+' beats of '+h.top+'. '+(diff>0?'Remove ':'Add ')+pretty(Math.abs(diff)/h.step)+' units of L:'+h.unit+'.')
  }
  return bars
}


// Repeat the written material, never compose a missing bar or accompaniment.
function order(bars){
  let from=0,opened=false
  const out=[]
  for(const [i,b] of bars.entries()){
    if(b.start){
      if(opened)fail('Nested repeats need separate parts.')
      from=i;opened=true
    }
    out.push(i)
    if(b.end){
      for(let n=from;n<=i;n++){
        if(bars[n].ending===1)break
        out.push(n)
      }
      from=i+1;opened=false
    }
  }
  if(opened)fail('A |: repeat needs a closing :|.')
  return out
}
export function parseABC(source,defaults={}){
  if(typeof source!=='string'||source.length>12000)fail('ABC must be text up to 12000 characters.')
  const h=fields(source.trim(),defaults),notes=[],chords=[],lyrics=[],bars=[],sec=60/h.bpm
  let length=0
  for(const v of h.voices){
    const written=readBars(v,h,16),sequence=order(written)
    delete v.lines
    v.bars=written.map(({raw,start,end,ending,events})=>{
      const sung=events.filter(e=>e.pitches.length)
      const verses=Array.from({length:Math.max(0,...sung.map(e=>e.words?.length||0))},
        (_,i)=>sung.map(e=>e.words?.[i]?.replaceAll(' ','~')||'*').join(' '))
      return {raw,start,end,ending,verses}
    })
    v.order=sequence
    let at=0,tied=new Map(),held=null
    function lift(){
      for(const n of held||[]){
        const extra=pretty(at-n[0]-n[2])
        if(extra>0)n[6].pedal=extra
      }
      held=null
    }
    for(const [index,i] of sequence.entries()){
      const b=written[i]
      if(bars[index]&&Math.abs(bars[index].at-at)>.0001)fail('Voice '+v.id+' is out of step at bar '+(i+1)+'. Check pickups and repeats.')
      bars[index]??={at:pretty(at),duration:pretty(b.beats*sec)}
      for(const e of b.events){
        if(e.pedal===false)lift()
        if(e.pedal===true)held??=[]
        if(e.label)chords.push({at:pretty(at),name:e.label,bar:index+1})
        if(e.words)lyrics.push({at:pretty(at),voice:v.id,words:e.words})
        const next=new Map(),d=sec*e.beats
        for(const {m,k,explicit} of e.pitches){
          let n=tied.get(k)
          if(n&&explicit&&m!==n[1])fail('Bar '+(i+1)+' changes pitch during a tie.')
          if(n){
            n[2]=pretty(at+d-n[0]);tied.delete(k)
          }else{
            const options={bar:index+1}
            if(v.hand)options.hand=v.hand
            if(e.words)options.word=e.words[0]
            n=[pretty(at),m,pretty(d*(e.short?.48:1)),e.velocity,v.instrument,v.id,options]
            if(notes.length>=2048)fail('More than 2048 sounding notes. Split into parts.')
            notes.push(n)
          }
          if(e.tie)next.set(k,n)
          else if(held)held.push(n)
        }
        if(tied.size)fail('Voice '+v.id+', bar '+(i+1)+': a tied note must continue on the same pitch.')
        tied=next;at+=d
      }
    }
    if(tied.size)fail('Voice '+v.id+' ends with a tie. Add its other note or remove the dash.')
    lift()
    length=Math.max(length,at)
  }
  if(length>360)fail('This part exceeds 6 minutes. Split it into shorter parts.')
  const byTime=(a,b)=>a.at-b.at
  return {...h,source,notes:notes.sort((a,b)=>a[0]-b[0]||a[1]-b[1]),bars,length:pretty(length),
    chords:chords.sort(byTime),lyrics:lyrics.sort(byTime)}
}

export function abcText(score){
  const {key,meter,unit,bpm,title,voices}=score
  const lines=['T:'+title,'M:'+meter,'L:'+unit,'Q:'+bpm,'K:'+key]
  for(const v of voices){
    lines.push('V:'+v.id+' instrument='+v.instrument+(v.hand?' hand='+v.hand:''))
    for(const b of v.bars){
      lines.push((b.start?'|: ':'')+(b.ending?'['+b.ending+' ':'')+b.raw+(b.end?' :|':' |'))
      for(const verse of b.verses||[])lines.push('w:'+verse)
    }
  }
  return lines.join('\n')
}
export function reviseABC(score,change){
  const copy=structuredClone(score.voices),{voice,bar=1,abc,action,instrument}=change
  const part=parseABC(abc,{key:score.key,meter:score.meter,unit:score.unit,bpm:score.bpm,
    instrument:instrument||copy.find(v=>v.id===voice)?.instrument||copy[0].instrument})
  if(part.meter!==score.meter||part.bpm!==score.bpm||part.unit!==score.unit||part.key!==score.key)
    fail('Keep the same M:, Q:, L: and K: when editing or adding a voice.')
  if(action==='voice'){
    for(const v of part.voices){
      if(voice&&part.voices.length===1)v.id=voice
      if(!/^[\w.-]{1,28}$/.test(v.id)||copy.some(q=>q.id===v.id))fail('Choose a new V: name for the extra voice.')
      copy.push(v)
    }
  }else{
    const target=voice?copy.find(v=>v.id===voice):copy[0]
    if(!target||part.voices.length!==1)fail('Choose one existing voice to edit.')
    if(!Number.isInteger(bar)||bar<1||bar+part.voices[0].bars.length-1>target.bars.length)fail('Replacement bars must fit the written voice.')
    part.voices[0].bars.forEach((b,i)=>{
      const old=target.bars[bar+i-1]
      target.bars[bar+i-1]={...old,raw:b.raw,verses:b.verses}
    })
  }
  return parseABC(abcText({...score,voices:copy}))
}

export function triad(notes){
  const pcs=[...new Set(notes.map(n=>n[1]%12))]
  if(pcs.length===3)for(const root of pcs){
    const has=n=>pcs.includes((root+n)%12)
    if(has(7)&&(has(3)||has(4)))return names[root]+(has(3)?'m':'')
  }
  return ''
}
export function measure(score){
  const {notes,bars}=score
  const pitches=new Set(),rhythm=new Set(),patterns=new Map(),repeated=[],harmonies=new Set()
  let total=0,clashes=0,pairs=0
  const labels=new Set(score.chords.map(c=>c.name))
  for(const [i,b] of bars.entries()){
    const entries=notes.filter(n=>n[0]>=b.at-.00001&&n[0]<b.at+b.duration-.0001)
    if(!entries.length)continue
    const pattern=entries.map(n=>[pretty(n[0]-b.at),n[1],n[2]].join('/')).join(' ')
    if(patterns.has(pattern))repeated.push((i+1)+'='+patterns.get(pattern))
    else patterns.set(pattern,i+1)
    for(const at of [b.at,...(score.top%2===0&&score.top>2?[b.at+b.duration/2]:[])]){
      const strong=notes.filter(n=>n[0]<=at+.0001&&n[0]+n[2]>at+.0001&&!['drums','clap'].includes(n[4]))
      for(let j=0;j<strong.length;j++)for(let k=0;k<j;k++){
        pairs++
        if([1,2,6,10,11].includes(Math.abs(strong[k][1]-strong[j][1])%12))clashes++
      }
      const chord=triad(strong)
      if(chord)harmonies.add(chord)
    }
  }
  for(const [,p,d,v] of notes){pitches.add(p);rhythm.add(pretty(d));total+=v}
  return {bars:bars.length,notes:notes.length,pitches:pitches.size,rhythms:rhythm.size,
    range:pitches.size?pitchName(Math.min(...pitches))+'–'+pitchName(Math.max(...pitches)):'silence',
    velocity:Math.round(100*total/(notes.length||1)),repeated,chords:[...labels],triads:[...harmonies],
    strongPairs:pairs,dissonantPairs:clashes,dissonance:pairs?pretty(clashes/pairs):null}
}
export function summary(score,issues=[]){
  const m=measure(score)
  return [m.bars+' bars',m.notes+' notes',m.range,score.key,score.meter,score.bpm+' bpm',
    m.chords.length?'marked '+m.chords.slice(0,10).join(' '):'',m.triads.length?'heard triads '+m.triads.join(' '):'',
    m.repeated.length?'repeat '+m.repeated.slice(0,8).join(', '):'no exact repeats',
    'mean velocity '+m.velocity+'%',...issues.slice(0,2),issues.length>2?'and '+(issues.length-2)+' more reach problems':''].filter(Boolean).join(' · ')
}


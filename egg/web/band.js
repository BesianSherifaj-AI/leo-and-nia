// The worker owns the songbook and the clock. Views and audio only read them.
import {refused} from './workFeedback.js'
import {parseABC,reviseABC,summary,phrase,instruments,triad} from './notes.js'
import {fingering,layouts} from './fingering.js'
import {playHands} from './motion/keys.js'
import {patch,sectionPan} from './instruments.js'
import {feel,performPart,fromBar,critique,levelOf} from './performance.js'
import {printTake,layer,asDraft,captureKey,arm,finish,radioAt,sourcePosition} from './takes.js'
import {pitchName} from './notes.js'
import {openDesk} from './deskstate.js'
import {pcNames,withDesk} from './deskstations.js'
import {msg} from './lang.js'

const fail=text=>{throw Error(text)}
const clean=s=>String(s||'').replace(/[\x00-\x1f]/g,' ').trim().slice(0,64)
const copy=object=>structuredClone(object)
const serial=s=>(s.serial=(s.serial||0)+1)
const fresh=()=>({songs:[],sounds:[],drafts:{}})
const draftOf=(book,n,secret)=>{
  const drafts=secret?book.privateDrafts:book.drafts
  return drafts&&Object.hasOwn(drafts,n)?drafts[n]:null
}
export const privateMusicNotice=()=>String(msg('This is private. Shared publishing is unavailable.'))
const titleOf=d=>d.title||'Untitled'
const compiled=new WeakMap()
function readPart(part){
  if(part?.take)return part.take
  if(typeof part?.abc!=='string')fail(String(msg('Write or open a part first.')))
  if(!compiled.has(part))compiled.set(part,parseABC(part.abc,{instrument:part.instrument}))
  return compiled.get(part)
}
function selected(d,part){
  if(!d?.parts?.length)fail('No draft. Write a part or open a song first.')
  const index=(part||d.parts.length)-1
  if(!Number.isInteger(index)||!d.parts[index])fail('Choose a part from 1 to '+d.parts.length+'.')
  return index
}
function soundFor(book,name){
  const item=book.sounds.find(x=>x.name===name)
  if(!item)fail('Unknown sound “'+clean(name)+'”.')
  return item.settings
}
// Blocks and games can pass this object as the value of a note shot.
export function soundNote(s,name,midi,length=.4,velocity=.7){
  if(!Number.isInteger(midi)||midi<0||midi>127||!(length>0&&length<=12)||!(velocity>0&&velocity<=1))
    fail('Use MIDI 0–127, up to 12 seconds and velocity above 0 to 1.')
  return {instrument:'synth',midi,length,velocity,patch:copy(soundFor(s.songbook||fresh(),name))}
}
function recordPart(book,n,r,draft){
  if(!r.abc?.trim())fail('Write the ABC for this part.')
  const changing=['edit','voice'].includes(r.action)
  const d=r.action==='write'||!draft?{title:clean(r.title),author:n,parts:[]}:copy(draft)
  const i=changing?selected(d,r.part):d.parts.length
  if(i>=16)fail('A song holds at most 16 parts.')
  const old=d.parts[i]
  if(old?.take)fail("Recorded takes use layer. Edit ABC in the original draft.")
  const score=changing?reviseABC(readPart(old),r):parseABC(r.abc,{instrument:r.instrument||'piano'})
  const sound=r.sound?soundFor(book,r.sound):old?.patch
  const part={abc:score.source,instrument:old?.instrument||r.instrument||'piano',by:n}
  part.feel=feel(r,old?.feel)
  if(sound)part.patch=copy(sound)
  d.parts[i]=part
  compiled.set(part,score)
  if(r.title||!d.title)d.title=clean(r.title||score.title)
  d.part=i+1
  const played=performPart(score,part.feel)
  const report=summary(played,fingering(played.notes.filter(q=>layouts[q[4]])).issues)+' '+critique(played)
  return {draft:d,text:'Part '+d.part+' scored. '+report}
}

export function arrangement(d,part,voice,options={}){
  const parts=part?[d?.parts?.[selected(d,part)]]:d?.parts
  if(!parts?.length)fail('Write or open a part first.')
  const first=readPart(parts[0])
  const piece={title:titleOf(d),author:d.author,key:first.key,bpm:first.bpm,meter:first.meter,
    notes:[],bars:[],length:0,chords:[],lyrics:[]}
  for(const item of parts){
    const q=performPart(readPart(item),feel(options,item.feel)),shift=piece.length
    if(!shift)piece.bpm=q.bpm
    for(const row of q.notes){
      if(voice&&voice!==row[5])continue
      const opts={...row[6],bar:piece.bars.length+(row[6].bar||1)}
      if(item.patch&&row[4]==='synth')opts.patch=item.patch
      piece.notes.push([row[0]+shift,...row.slice(1,6),opts])
    }
    for(const k of ['bars','chords','lyrics'])for(const row of q[k]){
      const at=row.at+shift
      piece[k].push(k==='bars'?{...row,at,bpm:options.tempo??row.bpm??q.bpm,key:row.key??q.key,meter:row.meter??q.meter}:{...row,at})
    }
    piece.length+=q.length
    if(piece.notes.length>4096||piece.length>600)fail('Performance exceeds 4096 notes or ten minutes. Choose one part.')
  }
  if(voice&&!piece.notes.length)fail('No notes in V:'+voice+'.')
  return fromBar(piece,options.bar)
}
// A narrow seating spread keeps adjacent instruments distinct in stereo.
const seat={...sectionPan,piano:-.14,bass:.16,guitar:.18,marimba:.24,accordion:-.2,drums:.1}
const active=s=>s.tune&&!s.tune.over&&s.time<s.tune.at+s.tune.length
const here=(t,sec)=>t.bars?.findLastIndex(b=>b.at<=sec+.00001)??-1
function sounding(t,elapsed,levels){
  const active=[]
  for(const q of t.notes||[]){
    if(q[0]>elapsed)break
    if(q[0]+q[2]+(q[6]?.pedal||0)<=elapsed||levelOf(levels,q)===0||!q[3])continue
    active.push(q)
  }
  const melodic=active.filter(q=>!['clap','drums'].includes(q[4]))
  const chord=triad(melodic)
  return active.length?'sounding '+(chord?chord+' ':'')+active.slice(0,6).map(q=>q[4]+' '+(melodic.includes(q)?pitchName(q[1]):q[1])).join(', '):'rest'
}
export function hearing(s){
  if(s.paused)return "Paused. Quiet."
  if(!active(s))return s.tune?.ended?'Quiet. '+s.tune.ended:'Quiet.'
  const t=s.tune,elapsed=s.time-t.at,i=here(t,elapsed),bar=t.bars?.[i]||t
  const chords=t.chords?.filter(c=>c.at<=elapsed+.0001).slice(-3).map(c=>c.name)
  const credit=t.credits?.findLast(c=>c.turn&&c.at<=elapsed),heard=sounding(t,elapsed,s.musicLevels),offset=t.barOffset||0
  return [(credit?.title||t.title)+' by '+(credit?.author||t.author||t.by),bar.key,bar.meter,(bar.bpm||'?')+' bpm',
    elapsed<0?t.notes.some(q=>q[6]?.count)?'count-in':'waiting for downbeat':i>=0?'bar '+(i+1+offset)+' of '+(t.bars.length+offset):'',
    bar.swing?'swing '+Math.round(bar.swing*100)+'%':'',
    chords?.length?'marked '+chords.join(' '):'',elapsed>=0?heard:'',
    t.players?.join(' + '),t.studio?t.device||'speakers':t.instruments?.join(' ')].filter(Boolean).join(' · ')
}
function nextBar(t,elapsed){
  const next=t.bars.find(b=>b.at>=elapsed+.08)
  if(!next)fail('No full bar remains. You can take the next turn.')
  return next
}
function offset(rows,seconds){
  return rows.map(q=>({...q,at:q.at+seconds}))
}
function start(s,n,score,r){
  if(r.private){
    score.title='Untitled';score.lyrics=[];score.chords=[]
    for(const q of score.notes)if(q[6])delete q[6].word
  }
  const studio=r.action==='studio',join=r.action==='join',turn=r.action==='turn'
  const t=active(s)?s.tune:null
  const device=studio?r.device||'computer':null
  if(device&&!['phone','radio','computer'].includes(device))fail('Choose computer, phone or radio.')
  const radio=device==='radio'?radioAt(s,r.radio):null
  if(join&&!t?.bars)fail('No shared beat to join. Start or wait for a song.')
  if(t&&!join&&!turn&&n!=='You'&&t.players?.some(p=>p!==n))fail('Others are playing. Join, take the next turn or listen.')
  if(!score.notes.length)fail('This score is silent. No playback started.')
  const ids=[...new Set(score.notes.map(q=>q[4]))]
  if(!studio){
    if(ids.some(id=>!layouts[id]))fail('That is a recorded studio instrument. Use studio to play it.')
    if(ids.filter(k=>k!=='voice').length>1)fail('Use studio for several instruments, or choose a voice to play.')
    const id=ids.find(k=>k!=='voice')
    if(id&&s.instruments?.[id]?.by&&s.instruments[id].by!==n)fail(id+' is already held.')
    const problems=fingering(score.notes).issues
    if(problems.length)fail(problems.slice(0,2).join('. ')+'. Edit, choose a voice or use studio for exact playback.')
    if(join&&id&&id!=='clap'&&t.notes.some(q=>q[4]===id&&!q[6]?.studio&&!q[6]?.count&&q[0]+q[2]>s.time-t.at))fail(id+' is in use.')
  }
  const count=r.count||0
  if(!Number.isInteger(count)||count<0||count>8)fail('Count-in takes 0–8 quarter beats.')
  if(join&&count)fail('A join starts on the next full bar. Omit the count-in.')
  const beat=60/score.bpm,lead=.18
  let shift=0
  if(join||turn&&t){
    if(!t.bars)fail('This performance has no shared bar map.')
    shift=turn?t.length:nextBar(t,s.time-t.at).at
    if(join){
      if(t.players.includes(n))fail('Already in this performance.')
      for(const b of score.bars){
        if(b.at+shift>=t.length-.00001)break
        const other=t.bars.find(b2=>Math.abs(b2.at-b.at-shift)<.001)
        if(other&&(other.swing||0)!==(b.swing||0))fail('Match swing '+(other.swing||0)+' for the shared beat.')
        if(!other||other.bpm!==b.bpm||other.meter!==b.meter||Math.abs(b.duration-other.duration)>.001)
          fail('Match the shared meter and tempo at the next bar.')
      }
    }else if(count)fail('A turn starts at the end of this song. Omit the count-in.')
  }
  const notes=score.notes.map(q=>{
    const id=q[4],who=['voice','clap'].includes(id)?n:s.instruments?.[id]?.by
    const x=studio?0:(s.people?.[who]?.x??layouts[id].home[0])
    const pan=x/36+(seat[id]||0)
    return [q[0]+shift,...q.slice(1,6),{...q[6],by:n,studio,pan:Math.min(.55,Math.max(-.55,pan))}]
  })
  if(shift+score.length>600||notes.length+(join||turn?t?.notes.length||0:0)>4096)fail('Shared performance limit is ten minutes or 4096 notes.')
  if(join||turn&&t){
    const bars=[...t.bars,...offset(score.bars,shift).filter(b=>b.at>=t.length-.0001)]
    s.tune={...t,id:serial(s),studio:false,players:[...new Set([...t.players,n])],bars,
      instruments:[...new Set([...(t.instruments||[]),...ids])],
      notes:[...t.notes,...notes].sort((a,b)=>a[0]-b[0]),
      chords:[...t.chords,...offset(score.chords,shift)].sort((a,b)=>a.at-b.at),
      lyrics:[...t.lyrics,...offset(score.lyrics,shift)].sort((a,b)=>a.at-b.at),
      length:Math.max(t.length,shift+score.length),credits:[...t.credits,{at:shift,by:n,title:score.title,author:score.author,turn,end:shift+score.length}]}
  }else{
    if(r.savedLevels)s.musicLevels={...r.savedLevels}
    for(let i=1;i<=count;i++)notes.unshift([-i*beat,42,.055,.4,'drums','count',{count:true}])
    s.tune={...score,notes,device,radio,id:serial(s),at:s.time+lead+count*beat,by:n,studio,
      players:[n],instruments:ids,credits:[{at:0,by:n,title:score.title,author:score.author,end:score.length}],levels:{...s.musicLevels}}
  }
  return (join?'Joining':turn&&t?'Next turn':'Playing')+' “'+score.title+'” at '+(s.tune.at+shift).toFixed(2)+' s. '+score.bpm+' bpm. '+critique(score,s.musicLevels)
}

export function leaveBand(s,n){
  const t=s.tune
  if(!active(s)||!t.players?.includes(n))return false
  const players=t.players.filter(p=>p!==n)
  if(!players.length)t.over=true
  else{
    const notes=t.notes.filter(q=>q[6]?.by!==n)
    const credits=t.credits.filter(c=>c.by!==n)
    const end=notes.reduce((m,q)=>Math.max(m,q[0]+q[2]+(q[6]?.pedal||0)),Math.max(0,...credits.map(c=>c.end||0)))
    const studio=notes.every(q=>q[6]?.studio||q[6]?.count)
    s.tune={...t,id:serial(s),players,notes,studio,by:players[0],length:Math.min(t.length,end),
      instruments:[...new Set(notes.filter(q=>!q[6]?.count).map(q=>q[4]))],credits,bars:t.bars.filter(b=>b.at<end-.0001)}
  }
  return true
}
export function stepBand(s){
  const t=s.tune
  if(!t?.players||t.over||s.paused)return
  if(s.time>=t.at+t.length){
    t.over=true
    if(t.bars)t.ended=critique(t,s.musicLevels)
    if(s.desk?.app==='music'&&s.desk.doc?.at===t.at){
      s.desk.doc.playing=false;s.desk.rev++
    }
    return
  }
  if(t.device==='radio'&&!s.things?.some(q=>q.id===t.radio&&q.on)){
    t.over=true
    if(s.desk?.app==='music'&&s.desk.doc?.at===t.at){s.desk.doc.playing=false;s.desk.rev++}
    return
  }
  if(t.studio)return
  for(const n of t.players){
    const p=s.people[n]
    if(!p||p.away||p.asleep||p.action&&p.action.op!=='idle')continue
    if(p.gait?.keysPose?.at!==s.time)playHands(s,n,1/60)
  }
}


const songList=book=>book.songs.map(({title,author,versions})=>({title,author,version:versions.length}))
export function musicIndex(s){
  const book=s.songbook||fresh()
  return {songs:songList(book),sounds:book.sounds.map(p=>p.name),rev:s.musicRev||0}
}
function openSong(book,r,n){
  const song=book.songs.find(q=>q.title===r.title)
  if(!song){
    // Name what is open and what exists, so a wrong action is not taken for a failed save.
    const d=book.drafts?.[n],bars=d?.parts?.length&&!d.version?' Your open draft is “'+(d.title||'Untitled')+'”, not saved. Action save with a title stores it.':''
    fail('No saved song titled “'+clean(r.title)+'”. '+r.action+' with a title opens a saved song. Saved: '+(book.songs.map(q=>q.title).slice(-8).join(', ')||'none')+'.'+bars)
  }
  const version=r.version||song.versions.length,v=song.versions[version-1]
  if(!v)fail('Choose version 1–'+song.versions.length+'.')
  return {title:song.title,author:song.author,version,parts:copy(v.parts),part:1,arranger:v.by,levels:copy(v.levels)}
}
function save(book,n,d,r,levels){
  selected(d)
  const title=clean(r.title||d.title)
  if(!title)fail('Give the song a title to save it.')
  const match=book.songs.find(q=>q.title===title)
  if(!match&&book.songs.length>=96)fail('The songbook holds 96 songs.')
  if(match&&(d.title!==title||!d.version||match.versions.length!==d.version))fail('Open the latest version or save under a new title.')
  const song=match||{title,author:d.author,versions:[]}
  if(song.versions.length>=24)fail('24 versions saved. Choose a new title.')
  const version={by:n,parts:copy(d.parts),levels:{...levels}}
  const size=JSON.stringify(version).length
  if((book.characters||0)+size>1500000)fail('Songbook full. The draft is still here.')
  if(!match)book.songs.push(song)
  song.versions.push(version);book.characters=(book.characters||0)+size
  d.version=song.versions.length;d.title=title;d.arranger=n
  return 'Saved “'+title+'”, version '+d.version+' by '+n+'.'
}
function stopPlayback(s,n){
  if(n==='You'||s.tune.by===n&&!s.tune.players?.some(p=>p!==n)){s.tune.over=true;return 'Stopped.'}
  if(!leaveBand(s,n))fail('You are not playing.')
  return 'Left the performance.'
}
const openMusic=s=>s.desk?.app==='music'?s.desk.doc:null
const hasScore=doc=>Array.isArray(doc?.notes)&&doc.notes.some(q=>q&&!q[6]?.count)
const playingScore=(doc,tune)=>doc?.playing&&doc.at===tune.at&&doc.title===(tune.title||'')
function markStopped(s,tune){
  if(active(s)||!tune)return
  for(const pc of s.pcs?.nia?pcNames:['leo'])withDesk(s,pc,()=>{
    const doc=openMusic(s),cached=s.deskWindows?.music
    if(playingScore(doc,tune)){doc.playing=false;s.desk.rev++}
    if(playingScore(cached,tune))cached.playing=false
  })
}
function pausePlayback(s,n){
  if(!active(s))return String(msg('Nothing is playing'))
  const tune=s.tune,doc=openMusic(s),text=stopPlayback(s,n)
  const replay=n==='You'&&playingScore(doc,tune)&&hasScore(doc)&&!s.musicRecording
  s.musicRev=(s.musicRev||0)+1
  markStopped(s,tune)
  if(active(s))return String(msg('Left the performance. The other players are still playing.'))
  if(replay)return String(msg('Paused at the start: this player cannot hold its place yet. Play will start from the beginning.'))
  if(s.musicRecording&&n==='You')return String(msg('Playback stopped. The recording is still open.'))
  if(n!=='You')return text
  return String(msg('Stopped the performance by {player}. It cannot be resumed from here.',{player:tune.by}))
}
function handle(s,n,r){
  const book=s.songbook??=fresh(),action=r.action
  const drafts=r.private?(book.privateDrafts??={}):book.drafts
  let d=draftOf(book,n,r.private)
  if(action==='listen')return musicContext(s,n).music.now
  if(n==='You'&&s.musicRecording){
    if(action==='stop'){
      const r=s.musicRecording
      if(r.backing===s.tune?.id&&s.tune)s.tune.over=true
      delete s.musicRecording
      if(!r.notes.length)return 'No keys played. Draft unchanged.'
      book.drafts.You=finish({...s,musicRecording:r})
      return 'Captured '+r.notes.length+(r.notes.length===1?' note':' notes')+'. Save to keep this version.'
    }
    if(!['mix','listen'].includes(action))fail('Stop the recording before changing songs.')
  }
  if(action==='record'&&n==='You'){
    const doc=openMusic(s)
    const base=r.overdub&&doc?.notes?.length?printTake(doc):null
    if(r.overdub&&!base)fail('Open a backing track first.')
    if(active(s)&&s.tune.players?.some(p=>p!=='You'))fail('Wait for the other players to finish.')
    if(base)start(s,n,base,{action:'studio'})
    else if(active(s))s.tune.over=true
    const title=clean(r.title||base&&doc.title||'Take '+(book.songs.length+1))
    arm(s,base,title,base?{title:doc.title,author:doc.author,version:d?.title===doc.title?d.version:undefined}:null)
    if(base)Object.assign(s.musicRecording,{at:s.tune.at,backing:s.tune.id})
    return 'Recording keyboard and MIDI. Stop to finish.'
  }
  if(action==='record'||action==='layer'){
    const base=arrangement(d)
    let take=base
    if(action==='layer'){
      const extra=performPart(parseABC(r.abc,{instrument:r.instrument||'piano',bpm:base.bpm,
        meter:base.meter,key:base.key}),feel(r))
      if(extra.bpm!==base.bpm||extra.meter!==base.meter)fail('Match tempo and meter to layer a take.')
      take=layer(base,extra,r.voice)
    }
    drafts[n]=asDraft(take,n,clean(r.title||d.title),d)
    return 'Captured '+take.notes.length+(take.notes.length===1?' note. ':' notes. ')+critique(take)+' Save to keep this version.'
  }
  if(action==='stop'){
    if(!active(s))return 'Already quiet.'
    return stopPlayback(s,n)
  }
  if(action==='mix'){
    if(r.voice&&!/^[\w.-]{1,28}$/.test(r.voice))fail('Choose a voice name.')
    if(!instruments.includes(r.instrument)||!Number.isFinite(r.level)||r.level<0||r.level>1)fail('Choose an instrument and level 0 to 1.')
    const key=r.voice?r.instrument+'/'+r.voice:r.instrument
    ;(s.musicLevels??={})[key]=r.level
    if(!r.voice)for(const k in s.musicLevels)if(k.startsWith(key+'/'))delete s.musicLevels[k]
    return r.instrument+' '+Math.round(r.level*100)+'%.'
  }
  if(action==='sound'){
    const name=clean(r.sound)
    if(!name)fail('Give the sound a name.')
    const existing=book.sounds.find(q=>q.name===name)
    if(r.block){
      const k=r.block.replaceAll(' ','')
      if(s.grid?.cells?.[k]?.[0]!=='note')fail('Choose an existing note block by x,y,z.')
      const note=soundNote(s,name,60)
      ;(s.grid.blockSounds??={})[k]=note.patch
      return 'Note block '+k+' now uses “'+name+'”.'
    }
    if(existing&&existing.by!==n)fail('Choose another sound name. '+existing.by+' owns this one.')
    if(!existing&&book.sounds.length>=64)fail('At most 64 shared sounds.')
    const settings=patch(r.controls)
    if(existing)existing.settings=settings
    else book.sounds.push({name,by:n,settings})
    return 'Saved “'+name+'” with '+JSON.stringify(settings)+'.'
  }
  if(action==='take'||action==='put'){
    const k=r.instrument
    if(!instruments.includes(k)||!layouts[k]?.portable)fail('Choose guitar, bass, accordion or synth.')
    const owner=s.instruments?.[k]?.by
    if(owner&&owner!==n)fail(owner+' is holding the '+k+'.')
    if(action==='put'&&owner!==n)fail('You are not holding the '+k+'.')
    if(action==='take'&&Object.values(s.instruments||{}).some(q=>q.by===n))fail('Return the instrument you are holding first.')
    ;(s.instruments??={})[k]=action==='put'?{}:{by:n}
    return (action==='put'?'Returned ':'Holding ')+k+'.'
  }
  if(action==='open'){
    const opened=openSong(book,r,n)
    drafts[n]=opened
    if(opened.levels)s.musicLevels={...opened.levels}
    return 'Opened “'+opened.title+'”, version '+opened.version+', '+opened.parts.length+' parts.'
  }
  if(action==='save')return save(book,n,d,r,s.musicLevels)
  if(action==='inspect'){
    const index=selected(d,r.part||d?.part),q=readPart(d.parts[index]);d.part=index+1
    if(d.parts[index].take)return q.notes.length+' recorded notes. '+critique(q)
    const part=performPart(q,d.parts[index].feel)
    return summary(part,fingering(part.notes.filter(q=>layouts[q[4]])).issues)+' '+critique(part)+'\n'+q.source.slice(0,570)
  }
  if(['write','append','voice','edit'].includes(action)){
    if(action!=='write')selected(d)
    const result=recordPart(book,n,r,d)
    drafts[n]=result.draft
    return result.text
  }
  if(!['play','studio','join','turn','solo'].includes(action))fail('Unknown music action.')
  if(r.abc){
    const result=recordPart(book,n,{...r,action:'write'},d)
    drafts[n]=d=result.draft
  }else if(r.title&&(r.saved||r.title!==d?.title))d=openSong(book,r,n)
  if(action==='solo'&&!r.voice)fail('Choose a V: name to solo.')
  // The host can replay the public editor buffer without access to a private draft.
  const screen=openMusic(s),fromScreen=n==='You'&&action==='studio'&&!r.title&&!r.abc&&hasScore(screen)
  if(!r.private&&!d&&!fromScreen&&!r.title&&draftOf(book,n,true))fail(privateMusicNotice())
  const score=fromScreen?
    fromBar({title:screen.title,author:screen.author,notes:screen.notes.filter(q=>!q[6]?.count),bars:screen.bars,chords:screen.chords,lyrics:screen.lyrics,
      length:screen.length,meter:screen.meter,bpm:screen.bpm,key:screen.key},r.bar):arrangement(d,r.part,r.voice,r)
  r={...r,savedLevels:r.saved?d?.levels:null}
  if(r.simplify){
    // Explicit opt-in only. Keep the highest attacked note, never invent one.
    const single=score.notes.filter((q,i,a)=>q[0]!==a[i+1]?.[0])
    const removed=score.notes.length-single.length
    score.notes=single
    return start(s,n,score,r)+' Omitted '+removed+' lower simultaneous notes for this play only.'
  }
  return start(s,n,score,r)
}
export function musicCommand(s,n,r){
  try{return applyMusicCommand(s,n,r)}catch(e){
    if(e instanceof TypeError||e instanceof RangeError||e instanceof ReferenceError)fail(String(msg('Music could not read the score. Open or write a part and try again.')))
    throw e
  }
}
function applyMusicCommand(s,n,r){
  if(r.private&&['save','sound','studio','record','layer'].includes(r.action))fail(privateMusicNotice())
  if(r.action==='pause')return pausePlayback(s,n)
  if(r.action==='key'){
    const {midi,velocity,instrument}=r
    if(n!=='You'||!Number.isInteger(midi)||midi<0||midi>127||!Number.isFinite(velocity)||velocity<0||velocity>127||
      !instruments.includes(instrument))fail('Invalid live keyboard event.')
    if(s.musicRecording&&!s.paused)captureKey(s.musicRecording,s.time,r)
    const keys=s.musicKeys??=[]
    keys.push({id:serial(s),at:s.time,midi,velocity,instrument,source:clean(r.source)})
    if(keys.length>48)keys.shift()
    return ''
  }
  const keep=r.action==='stop'&&r.keepScore,doc=keep&&openMusic(s),tune=s.tune
  const text=handle(s,n,r)
  if(r.action!=='listen'){
    s.musicRev=(s.musicRev||0)+1
    if(keep){
      markStopped(s,tune)
      if(doc){doc.recording=!!s.musicRecording;doc.recordAt=s.musicRecording?.at}
    }else if(!r.private&&(r.action==='studio'&&(s.tune?.device==='computer'||n==='You')||r.action==='record'&&n==='You'||s.desk?.app==='music'&&['record','layer','mix','open','save','stop','voice','edit','write','append'].includes(r.action))){
      openDesk(s,'music',musicDoc(s,n,['layer','open'].includes(r.action)),n,'Music')
    }
  }
  return text
}
export function musicDoc(s,n,preferDraft=false){
  const book=s.songbook||fresh(),d=draftOf(book,n)
  let score=s.tune
  if(d&&(preferDraft||!active(s)||!score?.studio)){
    try{score=arrangement(d)}catch{try{if(d.part)score=arrangement(d,d.part)}catch{}}
  }
  const {notes=[],bars=[],chords=[],lyrics=[],title='',author='',by='',bpm=96,key='C',meter='4/4',length=0,at=0}=score||{}
  return {notes,bars,chords,lyrics,title,device:score?.device,barOffset:score?.barOffset||0,
    recording:!!s.musicRecording,recordAt:s.musicRecording?.at,author:author||by,bpm,key,meter,length,at,rev:s.musicRev||0,
    playing:!!score&&score===s.tune&&!!active(s),songs:songList(book),levels:{...s.musicLevels}}
}
export function musicContext(s,n,secret){
  const book=s.songbook||fresh(),d=draftOf(book,n,secret),part=d?.part||1
  const p=s.people?.[n],source=sourcePosition(s,s.tune)
  const audible=s.minds?.[n]?.hearing!==false&&(!p||!source||Math.hypot(source.x-p.x,source.z-p.z)<22)
  return {music:{now:audible?hearing(s):'Cannot hear the room.',songs:songList(book).slice(-16),sounds:book.sounds.map(p=>p.name),
    holding:Object.keys(s.instruments||{}).find(k=>s.instruments[k].by===n)||'',
     draft:d?.parts?.length?{title:d.title,author:d.author,part,parts:d.parts.length,abc:d.parts[part-1]?.abc?.slice(0,1200)||'Recorded take. Use layer to add a track.'}:null}}
}

const performance=['play','studio','join','turn','solo']
// The legacy path still enters the old perform action. ABC actions are explicit.
export function musicTurn(s,n,a,r){
  if(r.then==='give up')return
  if(!r.action){
    if(r.notes?.length){a.composing=false;a.next=phrase(r);a.nextBpm=r.bpm;a.log.push('- at '+r.bpm+' bpm: '+r.notes.join(', '))}
    if(r.then==='finished'&&r.title&&!a.secret)a.title=r.title
    return
  }
  a.composing=true
  if(a.secret)r.private=true
  if(a.secret&&['save','sound','studio','record','layer'].includes(r.action)){
    a.log.push(privateMusicNotice());r.then='keep going';return
  }
  if(performance.includes(r.action)||['take','put'].includes(r.action)){
    a.musicJob={...r};return
  }
  try{
    a.log.push(musicCommand(s,n,r))
    if(r.title&&!a.secret)a.title=r.title
  }catch(e){a.log.push(refused(a,'music',e.message));r.then='keep going'}
}
// What really sounded, in plain numbers.
function heardFacts(t,now){
  const ids=[...new Set(t.notes.map(q=>q[4]))],heard=Math.min(t.length,now-t.at)
  return 'It sounded '+(heard<t.length-.5?Math.round(heard)+' of '+Math.round(t.length)+' s':'to the end, '+Math.round(t.length)+' s')+': '+
    (t.bars?.length?t.bars.length+' bars, ':'')+t.notes.length+' notes, '+ids.slice(0,6).join(', ')+'.'
}
export function musicTask(s,n,a){
  const r=a.musicJob,p=s.people[n]
  if(!r){
    const on=a.playing&&active(s)&&s.tune.players?.includes(n)
    // They hear what they started before the next question about it. A long
    // piece goes on sounding while they think. A new order still interrupts.
    if(on&&(a.then||s.time-s.tune.at<Math.min(45,s.tune.length)))return {wait:.12}
    if(a.playing&&!a.then&&s.tune&&a.heard!==s.tune.at){
      const all=s.tune.length,heard=Math.min(all,s.time-s.tune.at),sec=v=>Math.round(v)+' s'
      a.log.push(on?'You heard the first '+sec(heard)+' of '+sec(all)+', it is still playing.':
        heard<all-.5?'It was stopped after '+sec(heard)+' of '+sec(all)+'.':'You heard it to the end, '+sec(all)+'.')
      a.heard=s.tune.at
    }
    if(a.then&&a.playing&&s.tune)a.told=heardFacts(s.tune,s.time)
    return a.then?{done:true}:{need:'phrase'}
  }
  try{
    const book=s.songbook||fresh(),d=draftOf(book,n,r.private)
    const track=r.action==='studio'?null:r.abc?parseABC(r.abc,{instrument:r.instrument||'piano'}):
      performance.includes(r.action)?arrangement(r.title&&r.title!==d?.title?openSong(book,r,n):d,r.part,r.voice):null
    const id=track?.notes.find(q=>(!r.voice||q[5]===r.voice)&&q[4]!=='voice')?.[4]||r.instrument
    const l=layouts[id]
    if(r.action==='studio'&&(!r.device||r.device==='computer')){
      if(Math.hypot(p.x+5.22,p.z+1.15)>.45&&!r.walked){r.walked=true;return {act:[{op:'station',target:'computer'}]}}
      if(Math.hypot(p.x+5.22,p.z+1.15)>.8)fail('Could not reach the computer.')
    }else if(r.action!=='studio'&&l&&id!=='clap'&&id!=='voice'&&(r.action==='put'||s.instruments?.[id]?.by!==n)){
      const [x,,z,yaw]=l.home,gap=id==='piano'?.67:.56,to={x:x+gap*Math.sin(yaw),z:z+gap*Math.cos(yaw)}
      const dist=Math.hypot(p.x-to.x,p.z-to.z)
      if(dist>.22&&!r.walked){
        r.walked=true
        return {act:[id==='piano'?{op:'station',target:id}:{op:'go',to,near:.13}]}
      }
      if(dist>.39)fail('Could not reach the '+id+'.')
      if(l.portable&&performance.includes(r.action)&&id!=='synth')fail('Take the '+id+' before playing it.')
      p.yaw=-yaw
    }
    a.log.push(musicCommand(s,n,r))
    if(performance.includes(r.action)){
      a.playing=true
      if(!a.secret)a.title=s.tune.title
    }
  }catch(e){a.log.push(refused(a,'music',e.message));a.then=null}
  delete a.musicJob
  return {wait:.08}
}


// Device owners call this in the worker. Only named local songbook versions play.
export function playOn(s,who,title,device='computer',radio){
  if(!title)fail('Choose a saved title.')
  return musicCommand(s,who,{action:'studio',title,device,radio,saved:true})
}

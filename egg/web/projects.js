// A resident's own projects: a title, a few steps, and how far each one is. Only the engine's results move
// the numbers. The list lives in the save; the mind store gets a copy for whoever shares the project.
const clean=(v,n)=>String(v??'').replace(/\s+/g,' ').trim().slice(0,n)
export const MOST=3
const STEPS=5,COUNT=20,TITLE=40
// What the engine confirms by itself: the words of a step, and the event that says it happened.
const measured={
  garden:{words:/\b(?:garden\w*|plant\w*|water\w*|harvest\w*)\b/i,done:/^(planted|watered|harvested) /},
  draw:{words:/\b(?:draw\w*|paint\w*|sketch\w*|pictures?)\b/i,done:/^finished drawing /},
  cook:{words:/\b(?:cook\w*|bak(?:e|ing)|soups?|stews?|meals?|dish(?:es)?)\b/i,done:/^cooked /},
  music:{words:/\b(?:music|songs?|tunes?|melod\w+|piano|compos\w+)\b/i,done:/^finished playing/},
  write:{event:'note',words:/\b(?:write|writing|notes?|notebook)\b/i,done:/./},
  invent:{words:/\b(?:invent\w*|gadgets?)\b/i,done:/^made /},
  hoops:{event:'score',words:/\b(?:basketball|hoops?|baskets?)\b/i,done:/^scored a basket/},
  build:{event:'world',words:/\b(?:models?|toy blocks|small build)\b/i,done:/ now stands in the valley$/},
  site:{words:/\b(?:buil[dt]\w*|house|shed|greenhouse|tower|wall|hut|outside)\b/i,done:/^finished “| now stands outside$/}
}
const numbers={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10}
const list=m=>Array.isArray(m?.projects)?m.projects:[]
const short=t=>clean(t,TITLE).replace(/[“”"]/g,'')
const left=q=>q.need-q.have
export const OPEN='open an own project (idea: steps, like plant 3 herbs; cook 1 soup)'
const going=p=>'go on with own project “'+p.title+'”',dropping=p=>'drop own project “'+p.title+'”'

// "plant 3 herbs; build a small shed" becomes steps the engine can count. Anything else is refused with the reason.
export function readSteps(idea){
  const parts=clean(idea,260).replace(/^\s*(?:steps?|idea)\s*:\s*/i,'').split(/[;\n]|,\s*(?:and |then )*|\.\s+|\bthen\b|(?:^|\s)\d+[.)]\s/i).map(q=>clean(q,60).replace(/^(?:and|then)\s+/i,'').replace(/[.!]+$/,'')).filter(Boolean)
  if(!parts.length)return {why:'It names no steps.'}
  if(parts.length>STEPS)return {why:'A project holds at most '+STEPS+' steps.'}
  const steps=[]
  for(const text of parts){
    // The first word that names work decides. At the same place the narrower kind comes first.
    const kind=Object.keys(measured).map(k=>[k,text.search(measured[k].words)]).filter(q=>q[1]>=0).sort((a,b)=>a[1]-b[1])[0]?.[0]
    if(!kind)return {why:'The Egg cannot measure “'+text+'”. It can measure: '+Object.keys(measured).map(k=>k==='site'?'build outside':k==='build'?'build a model':k==='hoops'?'score baskets':k).join(', ')+'.'}
    // "build a model" is small work at the blocks, whatever word stands first.
    const real=kind==='site'&&measured.build.words.test(text)?'build':kind
    const said=/\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)\b(?![-\s]*(?:m|cm|metres?|meters?|blocks?|storeys?|stor(?:y|ies)|floors?|minutes?|hours?|days?)\b)/i.exec(text)?.[1].toLowerCase(),need=said?numbers[said]??+said:1
    if(need<1||need>COUNT)return {why:'A step counts from 1 to '+COUNT+'.'}
    steps.push({kind:real,text,need,have:0})
  }
  return {steps}
}

export function openProject(s,n,title,idea,share=[]){
  const m=s.minds[n],name=short(title)
  if(!name)return {why:'It has no name.'}
  if(list(m).length>=MOST)return {why:'You already have '+MOST+' open projects.'}
  if(list(m).some(p=>p.title===name))return {why:'You already have a project with that name.'}
  const read=readSteps(idea)
  if(read.why)return read
  if(!list(m).length)m.projectSeen=s.eventId||0  // What happened before is no progress.
  m.projectSeq=(m.projectSeq||0)+1
  const project={id:'o'+m.residentId.slice(0,8)+'-'+m.projectSeq,title:name,steps:read.steps,at:Math.round(s.time),...(share.length?{share}:{})}
  m.projects=[...list(m),project]
  return {project}
}
export function closeProject(m,p){
  m.projects=list(m).filter(q=>q!==p)
  if(!m.projects.length){delete m.projects;delete m.projectSeen}
}

const progress=p=>p.steps.map(q=>q.text+' '+(left(q)?q.have+' of '+q.need:'done')).join('; ')
export const describe=p=>'“'+p.title+'”: '+progress(p)
// The copy for the store. Without somebody to share it with it is private.
export const projectRow=(s,p,status='open')=>({type:'social',id:p.id,kind:'project',status,text:clean(p.title+' ('+progress(p)+')',300),
  ...(p.share?{present:p.share}:{private:true}),source:'own project',at:status==='open'?p.at:Math.round(s.time)})
// The projects in one line for a turn. Nothing without a project.
export const projectLine=m=>list(m).length?list(m).map(p=>describe(p)+(p.share?' (shared)':'')).join(' | ')+'.':''

// What was done for the host is the host's. Results of a free body or of own work count.
const free=m=>{let a=m.doing;while(a?.under)a=a.under;return !a?.must&&!a?.secret}
const before=new WeakMap()
const counts=(q,e)=>{
  const rule=measured[q.kind]
  if(!rule||(rule.event||q.kind)!==e.kind||!rule.done.test(e.text))return false
  if(q.kind!=='garden')return true
  const verb=/\b(plant|water|harvest)/i.exec(q.text)?.[1].toLowerCase()
  return !verb||e.text.startsWith(verb)
}
const named=e=>/“(.+)”/.exec(e.text)?.[1]
// Once per life step. Gives back each project that moved, and what moved it.
export function measure(s,n){
  const m=s.minds[n],now=free(m),own=before.get(m)??now
  before.set(m,now)
  if(!list(m).length)return []
  const moved=[]
  for(const e of s.events){
    if(e.id<=(m.projectSeen||0)||e.who!==n)continue
    // The printer finishes a house long after it was ordered. Whose work it was is known when it is sent.
    const sent=e.kind==='site'&&/^sent “/.test(e.text),late=e.kind==='site'&&/ now stands outside$/.test(e.text)
    for(const p of [...list(m)].sort((a,b)=>(b.worked||0)-(a.worked||0))){
      if(sent){
        const q=own&&p.steps.find(q=>q.kind==='site'&&left(q)>(q.sent?.length||0))
        if(!q)continue
        q.sent=[...(q.sent||[]),named(e)];break
      }
      const q=p.steps.find(q=>left(q)>0&&counts(q,e)&&(late?q.sent?.includes(named(e)):own))
      if(!q)continue
      if(late){q.sent=q.sent.toSpliced(q.sent.indexOf(named(e)),1);if(!q.sent.length)delete q.sent}
      q.have++
      moved.push({project:p,text:e.text,finished:p.steps.every(q=>!left(q))});break
    }
  }
  m.projectSeen=s.eventId||0
  return moved
}

// What the free-time question may offer. can: the activities that are possible now.
export function projectOptions(m,can){
  const out=new Map()
  for(const p of list(m)){
    const step=p.steps.find(q=>left(q)>(q.sent?.length||0)&&can.includes(q.kind))
    if(step)out.set(going(p),{project:p,step})
    out.set(dropping(p),{project:p,drop:true})
  }
  return out
}
export const mayOpen=m=>!!m.goal&&list(m).length<MOST&&!list(m).some(p=>p.title===short(m.goal))
// A word to forget also closes the projects that say it.
const terms=v=>new Set(String(v??'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]{3,}/gu))
export function forgetProjects(m,word){
  const want=[...terms(word)]
  const gone=want.length?list(m).filter(p=>{const have=terms(describe(p));return want.every(w=>have.has(w))}):[]
  for(const p of gone)closeProject(m,p)
  return gone
}

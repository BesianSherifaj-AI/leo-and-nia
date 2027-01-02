// Plain true facts about what a resident has really done lately, beside what they said. The engine measures
// them from the body and its receipts. They name no choice and recommend none. Nothing of this is saved.
import {indoors,candidates} from './agent.js'
import {worldLandmarks} from './places.js'
import {privateRow} from './observer.js'
import {deskSolid,pcForStation} from './deskstations.js'

const away=.8,standing=40,spoken=300,same=540
const held=new WeakMap()
const span=t=>t<90?Math.round(t)+' seconds':Math.round(t/60)+' minutes'
const flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
// Only names that cannot mean something else in ordinary talk. "Door", "stage", "chest" or "home" often do.
const inside=['telescope','piano','kitchen','garden','hoop','big board','game table','rug']
const outside=['pond','campfire','hilltop','quarry','tarn','arena']

function places(s){
  const out=inside.map(name=>({name,x:indoors[name][0],z:indoors[name][1],r:2.2}))
  const land=worldLandmarks(s)
  for(const name of outside)if(land[name])out.push({name,x:land[name].x,z:land[name].z,r:(land[name].near||1)+4})
  return out
}
function row(s,n){
  const m=s.minds[n],p=s.people[n]
  let q=held.get(m)
  // A loaded older world can put the clock back.
  if(!q||s.time<q.since)held.set(m,q={x:p.x,z:p.z,since:s.time,named:new Map()})
  return q
}
// Once per step of the life loop: a body that leaves its spot starts a new one, and a place that was named is reached.
export function track(s,n){
  const p=s.people[n],q=row(s,n)
  if(flat(p,q)>away)Object.assign(q,{x:p.x,z:p.z,since:s.time})
  for(const [name,say] of q.named)if(flat(p,say.place)<say.place.r||s.time-say.last>spoken)q.named.delete(name)
}
// A line of their own that was really heard.
export function spoke(s,n,text){
  const p=s.people[n],q=row(s,n),words=' '+String(text||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ')+' '
  for(const place of places(s)){
    if(!words.includes(' '+place.name+' ')||flat(p,place)<place.r)continue
    const say=q.named.get(place.name)||{place,count:0,first:s.time}
    q.named.set(place.name,{...say,count:say.count+1,last:s.time})
  }
}
// The sky moves on by itself, so the same look reads a degree further each time.
const heading=/\((\d+)°\), -?\d+° high/
function alike(a,b){
  a=String(a);b=String(b)
  if(a===b)return true
  const x=heading.exec(a),y=heading.exec(b),turn=x&&y?Math.abs(x[1]-y[1]):99
  return Math.min(turn,360-turn)<4&&a.replace(heading,'')===b.replace(heading,'')
}
// The last steps, when they were all the same one with the same result.
function repeated(s,n){
  const m=s.minds[n],rows=(m.practice||[]).filter(r=>r&&!privateRow(m,r)),last=rows.at(-1)
  if(!last||s.time-last.at>same)return ''
  const key=r=>[r.op,r.target||'',r.ok].join('|')
  let count=1
  for(let i=rows.length-2;i>=0&&s.time-rows[i].at<=same&&key(rows[i])===key(last)&&alike(rows[i].result||'',rows[i+1].result||'');i--)count++
  return count>2?'Your last '+count+' body steps were the same one with the same result: '+last.op+', '+String(last.result||'no result').replace(/\s+/g,' ').slice(0,110).replace(/[.\s]+$/,'')+'.':''
}
export function deeds(s,n){
  const m=s.minds[n],p=s.people[n]
  if(!m||!p||p.away)return []
  const q=row(s,n),out=[],still=s.time-q.since
  if(still>=standing&&!p.asleep&&!p.ride)out.push('You have been on the same spot for '+span(still)+'.')
  for(const [name,say] of [...q.named].slice(-2))if(s.time-say.first>=15)
    out.push('You spoke of the '+name+(say.count>1?' '+say.count+' times':'')+' in the last '+span(s.time-say.first)+' and have not been there since.')
  const again=repeated(s,n)
  if(again)out.push(again)
  return out
}
// A list for the same question again and again. Equal neighbours become one row with their number.
export function inARow(rows){
  const out=[]
  for(const text of rows||[]){
    const last=out.at(-1)
    if(last&&alike(last.text,text))Object.assign(last,{text,count:last.count+1})
    else out.push({text,count:1})
  }
  return out.map(q=>q.count>1?q.text+' ('+q.count+' times in a row, the same each time)':q.text)
}

const station={draw:['big board'],build:['rug'],music:['piano'],garden:['garden'],cook:['kitchen'],stargaze:['telescope'],hoops:['hoop'],
  game:['game table'],lights:['lamp'],gallery:['gallery'],computer:['computer','nia computer'],snack:[]}
// What is close to the body right now: loose things in view, and how far it is to where an activity happens.
export function closeBy(s,n,kinds,label=k=>k){
  const p=s.people[n],m=s.minds[n]
  if(!p)return {things:[],steps:{}}
  const round=d=>Math.round(d*10)/10,steps={}
  // The places of these activities are all inside. Out on the land only the things count.
  if(Math.hypot(p.x,p.z)<=7)for(const kind of kinds){
    const d=Math.min(...(station[kind]||[]).map(k=>flat(p,pcForStation(k)&&deskSolid(pcForStation(k),s)||{x:indoors[k][0],z:indoors[k][1]})))
    if(Number.isFinite(d))steps[label(kind)]=round(d)
  }
  const things=m.vision===false?[]:candidates(s,n).filter(q=>q.id.startsWith('thing:')&&s.items[q.id.slice(6)])
    .map(q=>({label:q.label,d:flat(p,q.atPoint)})).filter(q=>q.d<3.5).sort((a,b)=>a.d-b.d).slice(0,6).map(q=>q.label+' '+round(q.d)+' m')
  return {things,steps}
}
// Invitations and questions of the others that still wait for this resident's own answer.
export function openAsks(s,n){
  const m=s.minds[n]
  const rows=[...(m.asks||[]).filter(q=>!q.contact&&q.text).map(q=>[q.from,q.text]),
    ...(m.pending||[]).filter(q=>q.kind==='asked'&&q.data?.text).map(q=>[q.data.from||q.from,q.data.text])]
  return [...new Set(rows.map(([from,text])=>from+': '+String(text).replace(/\s+/g,' ').slice(0,120)))].slice(0,3)
}

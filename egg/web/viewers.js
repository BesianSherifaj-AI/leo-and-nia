// What Leo and Nia can know about a viewer: only what that name wrote, gave or got before.
// Plain facts for their next turn. Nothing here makes anybody act, answer or like someone.
const keep=120,lines=2
const nobody=new Set(['','a viewer','chat','viewer'])
const same=(a,b)=>a.toLowerCase()===b.toLowerCase()
const find=(s,user)=>(s.viewers||[]).find(v=>same(v.name,user))
const quote=t=>'“'+t+'”'

// kind: 'asked' a question, 'wished' for some work that was started, or 'gave' support.
export function meetViewer(s,user,kind,text=''){
  user=String(user||'').trim().slice(0,40)
  if(nobody.has(user.toLowerCase()))return null
  const list=Array.isArray(s.viewers)?s.viewers:s.viewers=[]
  const row=find(s,user)||{name:user,times:0,first:Math.round(s.time)}
  row.times++;row.last=Math.round(s.time)
  text=String(text||'').trim().slice(0,90)
  if(text)row[kind]=[...(row[kind]||[]).filter(t=>t!==text),text].slice(-lines)
  // The latest viewer stands last. Whoever was away longest is forgotten first.
  s.viewers=[...list.filter(v=>v!==row),row].slice(-keep)
  return row
}

// Finished work that carries this name. Read from the world itself, so a removed piece is not claimed.
function madeFor(s,user){
  const seen=new Set(),rows=[]
  for(const q of [...(s.world||[]),...(s.album||[]),...(s.gallery||[])]){
    const title=q?.title||q?.name
    if(!q?.ask||!title||!same(String(q.ask),user)||seen.has(title))continue
    seen.add(title);rows.push(quote(String(title).slice(0,50))+(q.by?' by '+q.by:''))
  }
  return rows.slice(-2)
}
function ago(s,at){
  const minutes=Math.round((s.time-at)/60)
  return minutes<2?'just now':minutes<90?minutes+' minutes ago':minutes<2880?Math.round(minutes/60)+' hours ago':Math.round(minutes/1440)+' days ago'
}

// For the turn that answers a question. Empty for a new name.
export function viewerFacts(s,user){
  user=String(user||'').trim()
  const row=find(s,user)
  if(!row)return ''
  return [row.times+(row.times===1?' time':' times')+' before, last '+ago(s,row.last),
    row.asked&&'asked '+row.asked.map(quote).join(' and '),row.wished&&'wished for '+row.wished.map(quote).join(' and '),
    row.gave&&'supported the stream ('+row.gave.join(', ')+')',
    madeFor(s,user).length&&'made for this name: '+madeFor(s,user).join(' and ')].filter(Boolean).join('; ')+'.'
}
// One short remark behind a wish in the list of a free choice.
export function viewerBrief(s,user){
  const row=find(s,String(user||'').trim())
  return row?' (this name was here '+row.times+(row.times===1?' time':' times')+' before)':''
}

// A page of plain chat, as one piece of news. A resident reads at most 220 letters of a notice,
// so the newest lines that fit whole are kept.
export function chatNews(rows){
  const head='Stream chat, not a request: '
  let text=''
  const said=(Array.isArray(rows)?rows:[]).slice(-3).filter(r=>r&&typeof r.text==='string'&&r.text.trim())
    .map(r=>String(r.user||'a viewer').slice(0,26)+' wrote '+quote(r.text.replace(/\s+/g,' ').replace(/[“”]/g,'').trim().slice(0,120)))
  for(const line of said.reverse()){
    const more=line+(text?'; '+text:'')
    if(head.length+more.length>219)break
    text=more
  }
  return text&&head+text+'.'
}

// The inner life of a resident: a feeling and a goal in their own words, the last private
// thought, and the story of their life. The story only grows at its end. When it gets too long
// for the model, its owner writes the oldest pages down as a memory.
import {clockStamp,dateText} from './clock.js'
import {storyRow,queueArchive} from './keep.js'

export const freshInner=()=>({feeling:'',goal:'',thought:'',past:'',story:[],
  focus:null,working:['','','',''],attentionPage:0,pending:[]})
const clean=(v,n)=>String(v??'').replace(/\s+/g,' ').trim().slice(0,n)
// Anchor the comparison when a line becomes audible, never when a plan is
// queued. Practice contains engine receipts, including failed attempts.
export function bodyRecord(s,n,privateTurn=false){
  const m=s.minds[n],p=s.people[n],line=m.lastWords
  const count=Math.max(0,(m.results||0)-(line?.results||0))
  const visible=privateTurn?count:Math.min(count,Math.max(0,(m.results||0)-(m.privateThrough||0)))
  const rows=visible?(m.practice||[]).slice(-Math.min(visible,3)):[]
  const ago=line?Math.max(0,Math.round(s.time-line.at)):0
  const start=line?'Since you said “'+line.text+'” '+(ago<60?ago+'s':Math.floor(ago/60)+'m')+' ago':'Recently'
  const results=rows.map(q=>q.op+(q.ok?'':' failed')+' ('+clean(q.result,88)+')')
  const pending=p.action?.op?' In progress: '+p.action.op+'.':''
  return !line&&!count&&!pending?'':start+', body results: '+(count>rows.length?count+' total, latest: ':'')+
    (results.join(' · ')||(count?'details unavailable':'none'))+'.'+pending
}
export function live(s,n,text,max=420,privateRow=false){
  const m=s.minds[n];text=clean(text,max)
  if(!m||!text)return
  storyRow(m,text,s.time,dateText(s),clockStamp(s),privateRow)
}
export const size=m=>(m.past||'').length+(m.story||[]).reduce((a,l)=>a+l.length+1,0)
// How many characters of life one mind may carry. A few residents get a long memory. When more
// of them share the model than it has slots, each one has to be read again, so it is shorter.
export function budget(s,model){
  const crew=Math.max(1,Object.keys(s.minds).length),room=model?.room||8000,slots=model?.slots||1
  if(room<13000)return room<7000?1400:4200
  const want=Number(s.settings?.memory)||0,most=Math.max(2000,room-13500)
  const fair=crew<=slots?18000:Math.max(1500,18000*(slots/crew)**1.6)
  return Math.round(Math.min(most,want?want*1000:fair)*3.4)
}
// Everything in front of `from` becomes a memory.
export function oldPages(m,limit){
  let left=size(m)-limit*.55,i=0
  while(i<(m.story||[]).length-12&&left>0)left-=m.story[i++].length+1
  return i
}
export function turnPage(m,count,past){
  if (!queueArchive(m,m.story.slice(0,count).map((text,i)=>({text,at:m.rowTimes?.[i],private:m.rowPrivate?.[i]})))) return false
  m.story=m.story.slice(count);m.rowTimes=(m.rowTimes||[]).slice(count);m.rowFirstTimes=(m.rowFirstTimes||[]).slice(count);m.rowPrivate=(m.rowPrivate||[]).slice(count);m.past=clean(past,4600);m.storyRev=(m.storyRev||0)+1
  return true
}
function staleMemoryClaim(value,where){
  if(typeof value!=='string'||typeof where!=='string'||!where)return false
  const row=value.replace(/^\d{1,2}:\d{2}(?::\d{2})?\s+/,'').replace(/\s+\(x\d+, last \d{1,2}:\d{2}\)$/,'')
  const now=new Set([...where.matchAll(/\bthe (.+?) in your (right|left) hand\b/gi)].map(m=>m[1].trim().toLowerCase()+'|'+m[2].toLowerCase()))
  const held=[...row.matchAll(/\bYou hold (?:the )?(.+?) in your (right|left) hand\b/gi)].map(m=>m[1].trim().toLowerCase()+'|'+m[2].toLowerCase())
  if(held.some(item=>!now.has(item)))return true
  if(/^Your hands are empty\b/i.test(row)&&!/\bYour hands are empty\b/i.test(where))return true
  const oldPlace=row.match(/^You are (standing|sitting)\b(.+?)(?:[.!?]|$)/i),newPlace=where.match(/^You are (standing|sitting)\b(.+?)(?:\. It is |$)/i)
  if(oldPlace&&newPlace){const old=(oldPlace[1]+oldPlace[2]).trim().toLowerCase(),current=(newPlace[1]+newPlace[2]).trim().toLowerCase();return !old.includes(current)&&!current.includes(old)}
  return false
}
// A private question can bring an earlier notebook entry back into view. The
// notebook stays in its owner's words, in time order, including later revisions.
// Focused work can also search a notebook with private entries removed.
export function recallNotes(c,room=4096,focused=false){
  let book=c.book
  if(Array.isArray(book)&&c.where){const filtered=book.filter(note=>!staleMemoryClaim(note,c.where));if(filtered.length!==book.length)book=filtered}
  if((!focused&&c.private!==true)||room<7000||!Array.isArray(book)||book.length<=4)return book
  const terms=t=>new Set(String(t).normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]{4,}/gu)||[])
  const query=terms([c.text,c.subject,c.task,c.topic,c.plan,c.feedback,c.goal].filter(Boolean).join(' '))
  if(!query.size)return book
  const notes=book.map(terms),frequency=new Map()
  for(const row of notes)for(const k of row)if(query.has(k))frequency.set(k,(frequency.get(k)||0)+1)
  // Shared rare terms carry more information than ones repeated on every page.
  const ranked=[]
  for(const [index,row] of notes.entries()){
    let weight=0
    for(const k of row)if(frequency.has(k))weight+=Math.log((1+notes.length)/(1+frequency.get(k)))
    if(weight>0)ranked.push({index,weight:weight/Math.sqrt(6+row.size)})
  }
  if(!ranked.length)return book
  ranked.sort((a,b)=>b.weight-a.weight||b.index-a.index)
  const keep=new Set(ranked.slice(0,2).map(r=>r.index))
  for(let i=book.length-1;keep.size<4;i--)keep.add(i)
  return book.filter((_,i)=>keep.has(i))
}
// Facts about themselves that hardly ever change.
export const selfFacts=(s,model)=>({model:model?.ready?String(model.label||model.model||''):'',place:s.place?.name||'',hide:s.settings?.hidePlace!==false,sync:!!s.sky.sync})
// The same for a whole packet to the windows, as a last fence.
export function veil(s,text){
  const name=s.place?.name;if(!name||s.settings?.hidePlace===false)return text
  let out=text
  for(const w of name.split(/[,/]/).map(t=>t.trim()).filter(t=>t.length>2))if(out.toLowerCase().includes(w.toLowerCase()))out=out.replace(new RegExp('(?<!\\p{L})'+w.replace(/[^\p{L}\p{N} ]/gu,'.')+'(?!\\p{L})','giu'),'home')
  return out
}
// The name of the town does not leave the room while the show can be seen by others.
export function discreet(s,text){
  const name=s.place?.name;if(!name||s.settings?.hidePlace===false)return text
  let out=text
  for(const w of name.split(/[,/]/).map(t=>t.trim()).filter(t=>t.length>2))out=out.replace(new RegExp('(^|[^\\p{L}])(?:in |from |near )?'+w.replace(/[^\p{L}\p{N} ]/gu,'.')+'(?![\\p{L}])','giu'),'$1here')
  return out.replace(/\bhere(?:[, ]+here)+\b/g,'here')
}
// A life from before the story was kept. What was said and made is still in the save, so it
// becomes the beginning of the story, with its real days and times.
export function recall(s){
  // For a while things they chose together failed at once through a fault in the program. Those
  // lines would teach them something wrong about themselves and each other.
  if(!s.mended){
    s.mended=1
    for(const m of Object.values(s.minds)){
      const old=(m.story||[]).length;if(!old)continue
      const historical=m.story.map(l=>l.match(/^(\d{1,2}:\d{2}(?::\d{2})?)/)?.[1]).filter(Boolean).at(-1)
      m.story=m.story.filter(l=>!/It did not work: .*The other one left$/.test(l))
      if(m.story.length<old){
        const stamp=historical?(historical.length===5?historical+':00':historical):clockStamp(s)
        m.story.push(stamp+' You learned: the system reported a fault in the Egg that caused some earlier joint actions to fail. That fault was repaired.')
        m.lastFail='';m.storyRev=(m.storyRev||0)+1
      }
    }
  }
  const two=v=>String(v).padStart(2,'0'),day=d=>['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][d.getDay()]+', '+d.getDate()+' '+['January','February','March','April','May','June','July','August','September','October','November','December'][d.getMonth()]+' '+d.getFullYear()
  for(const [n,m] of Object.entries(s.minds)){
    if(m.story!==undefined||!(s.chat||[]).some(c=>c.from===n))continue
    m.story=[];let last=''
    for(const c of s.chat.filter(c=>c.channel==='Room'||c.channel===n).slice(-160)){
      const d=new Date(c.date),secret=c.channel===n;if(!Number.isFinite(d.getTime()))continue
      if(day(d)!==last)m.story.push('— '+(last=day(d))+' —')
      m.story.push(two(d.getHours())+':'+two(d.getMinutes())+' '+(c.from===n?'You said':c.from==='You'?'Your host '+(secret?'told only you, private':'said'):c.from+' said')+': “'+clean(c.text,260)+'”')
    }
    m.day=last
    const made=(list,name)=>[...new Set(list.filter(q=>String(q.by||'').split(' & ').includes(n)&&q[name]).map(q=>q[name]))].slice(-14).join(', ')
    const parts=[['built outside or on the rug',made([...(s.history||[]),...(s.grid?.makes||[])],'name')],['drew',made(s.gallery||[],'title')],['invented',made(s.things||[],'name')]].filter(([,v])=>v)
    if(parts.length)m.past=clean('In the time before, you '+parts.map(([k,v])=>k+': '+v).join('. You ')+'.',1800)
  }
}

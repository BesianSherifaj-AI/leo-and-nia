import {called,stopping} from './spoken.js'
import {msg} from './lang.js'

const numberWords=['zero','one','two','three','four','five','six','seven','eight','nine','ten']
function words(text){
  return String(text||'').normalize('NFKC').toLowerCase().replace(/[’']/gu,'').replace(/\b\d+\b/gu,n=>Number(n)>0&&Number(n)<=10?numberWords[Number(n)]:n).replace(/\bmeter\b/gu,'metre').replace(/\bcolor\b/gu,'colour').match(/[\p{L}\p{N}]+/gu)||[]
}
function block(a,b,alo,ahi,blo,bhi){
  let best=0,ai=alo,bi=blo,prev=new Map()
  for(let i=alo;i<ahi;i++){
    const row=new Map()
    for(let j=blo;j<bhi;j++)if(a[i]===b[j]){
      const n=(prev.get(j-1)||0)+1;row.set(j,n)
      if(n>best){best=n;ai=i-n+1;bi=j-n+1}
    }
    prev=row
  }
  return [ai,bi,best]
}
function matchingBlocks(a,b){
  const queue=[[0,a.length,0,b.length]],out=[]
  while(queue.length){
    const [alo,ahi,blo,bhi]=queue.pop(),[i,j,n]=block(a,b,alo,ahi,blo,bhi)
    if(n){out.push([i,j,n]);if(alo<i&&blo<j)queue.push([alo,i,blo,j]);if(i+n<ahi&&j+n<bhi)queue.push([i+n,ahi,j+n,bhi])}
  }
  out.sort((x,y)=>x[0]-y[0]||x[1]-y[1]);out.push([a.length,b.length,0]);return out
}
const codes=s=>Uint16Array.from(s,c=>c.charCodeAt(0))
let above=new Uint16Array(0),row=above
// As Python's difflib: the longest common stretch, then the same left and right of it.
function sim(a,b){
  if(row.length<=b.length){above=new Uint16Array(b.length+64);row=new Uint16Array(b.length+64)}
  const todo=[[0,a.length,0,b.length]];let common=0
  while(todo.length){
    const [alo,ahi,blo,bhi]=todo.pop();let best=0,ai=0,bi=0
    above.fill(0,blo,bhi+1)
    for(let i=alo;i<ahi;i++){
      row[blo]=0
      for(let j=blo;j<bhi;j++){
        const n=a[i]===b[j]?above[j]+1:0;row[j+1]=n
        if(n>best){best=n;ai=i-n+1;bi=j-n+1}
      }
      const last=above;above=row;row=last
    }
    if(!best)continue
    common+=best
    if(alo<ai&&blo<bi)todo.push([alo,ai,blo,bi])
    if(ai+best<ahi&&bi+best<bhi)todo.push([ai+best,ahi,bi+best,bhi])
  }
  return 2*common/(a.length+b.length)
}
// No order of the letters can do better than the letters both have.
function atMost(a,b){
  const count=new Map();let common=0
  for(const c of a)count.set(c,(count.get(c)||0)+1)
  for(const c of b){const n=count.get(c);if(n){common++;count.set(c,n-1)}}
  return 2*common/(a.length+b.length)
}
export function likeness(text,said){
  const a=words(text),b=words(said);if(!a.length)return 1;if(!b.length)return 0
  const target=codes(a.join(' ')),seen=new Set(),tries=[];let best=0
  for(let i=0;i===0||i+a.length<=b.length;i++)for(let n=a.length;n<=a.length+2;n++){
    const part=b.slice(i,i+n).join(' ');if(seen.has(part))continue
    seen.add(part);const sample=codes(part);tries.push([atMost(target,sample),sample])
  }
  tries.sort((x,y)=>y[0]-x[0])
  for(const [most,sample] of tries){if(most<=best)break;best=Math.max(best,sim(target,sample))}
  return best
}
export function leftOver(text,said){
  const a=words(text),b=words(said),taken=new Set()
  for(const [i,j,n] of matchingBlocks(a,b))if(n>=2)for(let k=0;k<n;k++)taken.add(i+k)
  return a.filter((_,i)=>!taken.has(i))
}
// All times are performance.now() milliseconds. Not clear means: his loudspeakers may be in the microphone.
const result=(do_,why='',echo=false)=>({do:do_,why,echo})
const stopSounds=new Set(['stop','freeze','halt','wait','pause','hold','enough','ndal','ndalo','ndaluni','mos','prit','mjaft'])
export function judge({text,from=0,to=0,now=to,names=[],things=[],voices=[],delay=0,said='',near='',lines=[],clear=false,removed=false,talking=false,poor=false}){
  const ws=words(text);if(!ws.length)return result('none')
  const stopped=stopping(text,names,{misheard:true}),stop=stopped?.only
  const named=called(stopped?.prefix||text,names).names
  const shown=(why,echo=false,like=false)=>({...result('show',why,echo),named,...(stop?{stop:true}:{}),...(like?{like:true}:{})})
  if(stop){
    // Only a stop word of a resident himself can be the echo of one. "it" in his line is not.
    const nearWords=words(near)
    if(clear||!ws.some(w=>stopSounds.has(w)&&nearWords.includes(w)))return {...result('send'),stop:true,named}
  }
  if(now-to>5000&&!stop)return shown(msg('Understood late, so it was not sent.'))
  const pad=Math.max(120,Number(delay)||0)
  const over=voices.some(([a,b])=>Math.min(to+100,b+pad)-Math.max(from+40,a)>50)
  const like=likeness(text,said)>=.75
  if(!clear){
    if(over||removed!==true&&voices.some(([a,b])=>to>a&&from-b-pad<1000)){
      const line=(lines.length?lines:[near]).find(value=>{
        const length=words(value).length
        return ws.length>=4&&length>0&&ws.length>=length*.8&&likeness(text,value)>=.75
      })
      if(line)return {...result('drop'),named,...(stop?{stop:true}:{})}
      if(like&&leftOver(text,said).length<3)return shown(msg('This sounds like something a resident just said.'),false,true)
      return shown(msg('You spoke while a resident was speaking.'))
    }
    if(like)return shown(msg('This sounds like something a resident just said.'),false,true)
  }else if(over&&likeness(text,near)>=.75)return shown(msg('You spoke while a resident was speaking.'),ws.length>=4,true)
  // A name said alone is often written as "Leo's".
  const nameWords=names.flatMap(words).flatMap(w=>[w,w+'s']),thingWords=[...things,'pencil'].flatMap(words),little=new Set(['a','an','the','and','or'])
  if(!poor&&nameWords.some(w=>ws.includes(w))&&ws.every(w=>nameWords.includes(w)||w==='and')&&new Set(ws).size===ws.length)return {...result('join'),named,...(stop?{stop:true}:{})}
  if(ws.every(w=>nameWords.includes(w)||thingWords.includes(w)||little.has(w)))return shown(msg('Only a name or a thing was heard.'))
  // The recogniser stumbles over noise into the same few words again and again.
  const stuck=ws.length>=8&&new Set(ws).size/ws.length<.45
  if((poor||stuck)&&!stop)return shown(msg('I could not make that out well.'))
  if(!named.length&&!talking&&!stop)return shown(msg('Say a name first, or press Send.'))
  return {...result('send'),named,...(stop?{stop:true}:{})}
}
export function openWords({state,room={},removed,idle,ms,talking=true}){
  if(state==='off'||state==='held')return []
  const out=[]
  if(state==='paused')out.push(msg('The game is paused, so nobody is listening.'))
  else if(state==='opening')out.push(msg('Opening the microphone. Wait…'))
  else if(state==='on')out.push(talking?msg('Listening. Just talk.'):msg('Listening. Say a name first, then just talk.'))
  else if(state==='speech')out.push(msg('I hear you…'))
  else if(state==='writing')out.push(msg('Writing down what you said…'))
  if(!['on','speech','writing'].includes(state))return out
  if(removed===false&&!room.clear)out.push(msg('Your browser does not take our voices out of your microphone: near our voices your words wait for Send.'))
  else if(room.clear)out.push(msg('I do not hear my own sound: your words go at once.'))
  else if(room.found)out.push(msg('I hear my own sound in your microphone: I am careful.'))
  else out.push(msg('I am still finding out whether I hear my own sound. Until then I am careful.'))
  if(idle)out.push(msg('Nobody was spoken to for 10 minutes. Click Live microphone to switch it off.'))
  if(typeof ms==='number')out.push(msg('Understood in {seconds} s.',{seconds:(ms/1000).toFixed(1)}))
  return out
}

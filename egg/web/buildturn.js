// A turn may be split into several engine actions. Only the author's last
// turn can be reversed, and only if all affected cells still match.
import {cellLock,cell,put,place,dig,kinds,key,spot,canPlace,sound,dirs,TOP} from './grid.js'
import {blockLabel,resolveBlock} from './blockkit.js'
import {hanging} from './forms.js'

const copy=x=>x==null?null:JSON.parse(JSON.stringify(x))
const same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null)
const fail=message=>{throw Error(message)}
function journal(s,n,turn){
  const undo=s.grid.undo??={}
  if(undo[n]?.turn!==turn)undo[n]={turn,rows:{},bag:{}}
  return undo[n]
}
function record(s,n,turn,k,was){
  const log=journal(s,n,turn)
  if(!log.rows[k]){log.rows[k]={was:copy(was)};log.count=(log.count||0)+1}
  const row=log.rows[k]
  row.now=copy(s.grid.cells[k])
  if(log.count>2000)log.lock='Too many changes to undo together. The limit is 2000.'
}
function debit(s,n,turn,kind,amount){
  const bag=s.people[n].bag??={},delta=journal(s,n,turn).bag
  bag[kind]=(bag[kind]||0)-amount;delta[kind]=(delta[kind]||0)+amount
}
function special(s,k){
  const c=s.grid.cells[k]
  return s.grid.stores?.[k]||s.grid.notes?.[k]||s.grid.code?.[k]||s.grid.spin?.[k]||c?.[4]||
    c?.[0]==='head'||(['piston','sticky'].includes(c?.[0])&&c[2])
}
export function undoTurn(s,n){
  const log=s.grid.undo?.[n]
  if(!log)fail('No block turn of yours to undo.')
  if(log.lock)fail(log.lock)
  const bag=s.people[n]?.bag||{}
  for(const [kind,v] of Object.entries(log.bag))if((bag[kind]||0)+v<0)fail('I no longer have the '+blockLabel(kind)+' needed to undo.')
  const rows=Object.entries(log.rows)
  for(const [k] of rows){const why=cellLock(s,n,...spot(k));if(why)fail(why)}
  for(const [k,r] of rows){
    const c=s.grid.cells[k],reaction=kinds[c?.[0]]?.rules?.length
    if(!(reaction?same(c.slice(0,4),r.now?.slice(0,4)):same(c,r.now))||special(s,k))fail('The block at '+k+' changed since that turn.')
    if(r.was){
      const [x,y,z]=spot(k),q=s.grid.cells[k]
      if(q)put(s,x,y,z,null)
      const why=canPlace(s,x,y,z,r.was[0],true)
      if(q)put(s,x,y,z,q)
      if(why&&!why.includes('needs a block under'))fail('Cannot restore '+k+'. '+why)
    }
  }
  for(const [k,r] of rows)put(s,...spot(k),r.was)
  for(const [kind,v] of Object.entries(log.bag))bag[kind]=(bag[kind]||0)+v
  if(log.bounds)Object.assign(log.bounds.site?s.grid.makes.find(m=>m.id===log.bounds.id)||{}:s.grid.selections[n][log.bounds.id],log.bounds.box)
  if(log.created)s.grid.makes=s.grid.makes.filter(m=>m.id!==log.created)
  delete s.grid.undo[n];s.heavy=(s.heavy||0)+1
  return 'Undid my last turn, '+rows.length+' positions restored.'
}
export function readBlock(s,r,step){
  const [x,y,z,name,dir,data]=r,id=name?resolveBlock(s,name):''
  if(![x,y,z].every(Number.isInteger))fail('A block needs whole coordinates.')
  if(name&&!id)fail('There is no block called '+name+'.')
  if(name&&name!==id)(step.names??={})[id]=String(name).slice(0,40)
  return [x,y,z,id,dir|0,data|0]
}
// Test before digging. A blocked nozzle must leave the original wall intact.
export function printCell(s,job,[x,y,z,kind,dir,data]){
  const lock=cellLock(s,job.by,x,y,z);if(lock)return lock
  const old=cell(s,x,y,z)
  if(!kind){if(old)dig(s,x,y,z);return ''}
  if(old?.[0]===kind)return ''
  const bag=s.people[job.by]?.bag,paid=s.grid.types?.[kind]&&job.by!=='You'
  if(paid&&!(bag?.[kind]>0))return 'Print and collect '+blockLabel(kind)+' first.'
  const blocked=canPlace(s,x,y,z,kind,true,true)
  if(blocked)return blocked
  if(old)dig(s,x,y,z)
  const why=place(s,x,y,z,kind,dir,data,true)
  if(!why&&paid)bag[kind]--
  if(!why&&job.i%5===0)sound(s,key(x,y,z),'place',kinds[kind].family)
  return why
}
export function handTime(s,row,count){
  const [x,y,z,kind]=row,d=kinds[kind||cell(s,x,y,z)?.[0]]
  const pace=count>120?.045:count>24?.09:.22
  if(!d?.version)return pace
  return pace*(kind?1+Math.min(2,Math.max(0,d.weight-1)/30):.5+.1*d.hardness)
}
export function placeByHand(s,n,a,row){
  const [x,y,z,kind,dir,data]=row,k=key(x,y,z),p=s.people[n],old=cell(s,x,y,z)
  const lock=cellLock(s,n,x,y,z);if(lock)return lock
  const needs=kind&&(s.settings?.gather||kinds[kind].version)
  if(needs&&!(p.bag?.[kind]>0))return 'No '+blockLabel(kind)+' in my bag. Print and take it first.'
  if(!old&&!kind)return 'Nothing to remove at '+k
  const locked=special(s,k),up=cell(s,x,y+1,z)
  if(old&&kind&&a.force){
    if(locked)return 'Remove the active or labelled block at '+k+' separately.'
    // A replacement is one cell change. Do not spill a box or dig the wire above.
    put(s,x,y,z,null)
  }
  let got
  if(kind){
    const why=place(s,x,y,z,kind,dir,data)
    if(why){if(old&&!cell(s,x,y,z))put(s,x,y,z,old);return why}
  }else got=dig(s,x,y,z)
  a.turn??='hand'+(s.grid.editId=(s.grid.editId||0)+1)
  record(s,n,a.turn,k,old)
  if(up&&!cell(s,x,y+1,z))record(s,n,a.turn,key(x,y+1,z),up)
  if(locked||special(s,k))journal(s,n,a.turn).lock='This turn changed a running machine, a sign or stored items. It cannot be undone safely.'
  if(needs)debit(s,n,a.turn,kind,1)
  if(got)debit(s,n,a.turn,got[0],-1)
  const id=kind||old[0],def=kinds[id],counts=a.placed??={}
  counts[id]=(counts[id]||0)+1
  if(kind&&def.form==='water')a.wet=true
  sound(s,k,kind?'place':'dig',def.family)
  s.grid.shots.at(-1).block=id
  return ''
}
export function buildResult(a){
  const counts=Object.entries(a.placed||{}).slice(0,5).map(([k,v])=>v+' '+blockLabel(k)+(a.names?.[k]?' for “'+a.names[k]+'”':''))
  return (a.ok?'Placed or removed '+a.ok+' of '+a.count+' blocks':'No block changed')+
    (counts.length?' ('+counts.join(', ')+')':'')+(a.same?' · '+a.same+' already there':'')+
    (a.wet?'. Water blocks stay where they are put, they do not flow. Pipes, pumps, valves and sprinklers that carry water are parts of the workshop on the computer':'')+
    (a.misses?.length?'. '+a.misses.concat(a.why||[]).filter((v,i,list)=>list.indexOf(v)===i).join(' '):a.why?'. '+a.why:'')
}
const whole=q=>Array.isArray(q)&&q.length===3&&q.every(Number.isSafeInteger)
const origin=(site,v)=>[site.x+v[0],v[1],site.z+v[2]]
export function selectPart(s,n,site,{name,from,to}){
  if(!site||!whole(from)||!whole(to)||!name||typeof name!=='string'||name.length>36||Object.hasOwn(Object.prototype,name))fail('Mark a part by name and two [x,y,z] corners.')
  if([from,to].some(([x,y,z])=>x<0||x>=site.w||y<0||y>=TOP||z<0||z>=site.d))fail('Keep both corners on this site.')
  const low=from.map((v,i)=>Math.min(v,to[i])),span=from.map((v,i)=>Math.abs(v-to[i])+1)
  const [x,y,z]=origin(site,low),[w,h,d]=span,parts=(s.grid.selections??={})[n]??={}
  if(!Object.hasOwn(parts,name)&&Object.keys(parts).length>=48)fail('You can mark 48 parts. Reuse a name.')
  parts[name]={x,y,z,w,h,d}
  return 'Marked '+name+' from '+from+' to '+to+'.'
}
function inBox([x,y,z],b){return x>=b.x&&x<b.x+b.w&&y>=b.y&&y<b.y+b.h&&z>=b.z&&z<b.z+b.d}
export function transformPart(s,n,site,cmd){
  const {op,name,to}=cmd,part=s.grid.selections?.[n]?.[name],make=s.grid.makes.find(m=>m.done&&(m.name===name||m.id===name))
  if(!part&&!make)fail('No marked part or completed building named '+name+'.')
  const b=part||{x:make.x,y:0,z:make.z,w:make.w,h:TOP,d:make.d}
  if(!part&&op!=='copy'&&n!=='You'&&make.by!==n)fail('Only the builder may move that building. You can copy it.')
  if((op==='move'||op==='copy'||to)&&!whole(to))fail('Give a destination [x,y,z].')
  if(!['copy','move','turn','mirror'].includes(op))fail('Use copy, move, turn or mirror.')
  if(s.forms?.some(f=>inBox([2*f.x,2*f.y,2*f.z],b)))fail('That part also contains free shapes. Mark just its grid blocks.')
  const [x,y,z]=to?origin(site||{x:0,z:0},to):[b.x,b.y,b.z]
  const turn=op==='turn',mirror=op==='mirror',box={x,y,z,w:turn?b.d:b.w,h:b.h,d:turn?b.w:b.d}
  const source=new Map(),target=new Map(),need={}
  for(const [k,c] of Object.entries(s.grid.cells)){
    const p=spot(k)
    if(!inBox(p,b))continue
    if(special(s,k))fail('Remove stored items, signs and active mechanisms before moving '+k+'.')
    if(source.size>=1000)fail('Mark at most 1000 blocks per edit.')
    source.set(k,c)
    const [i,j,l]=[p[0]-b.x,p[1]-b.y,p[2]-b.z],id=key(x+(turn?b.d-1-l:mirror?b.w-1-i:i),y+j,z+(turn?i:l))
    const q=copy(c)
    if(kinds[q[0]].dir&&q[1]<4)q[1]=turn?(q[1]+1)%4:mirror?(4-q[1])%4:q[1]
    target.set(id,q)
    if(op==='copy'&&n!=='You'&&(s.settings?.gather||kinds[c[0]].version))need[c[0]]=(need[c[0]]||0)+1
  }
  if(!source.size)fail('That part is empty.')
  for(const [id,v] of Object.entries(need))if(!(s.people[n]?.bag?.[id]>=v))fail('Copy needs '+v+' '+blockLabel(id)+' in my bag.')
  const clear=op!=='copy',before=new Map(),changed=new Set([...(clear?source.keys():[]),...target.keys()])
  for(const k of changed){const why=cellLock(s,n,...spot(k));if(why)fail(why);before.set(k,s.grid.cells[k])}
  // Check a private sparse overlay first. A failed edit must not fire observers.
  const cells={...s.grid.cells},test={...s,grid:{...s.grid,cells}}
  if(clear)for(const k of source.keys())delete cells[k]
  const sorted=[...target].sort(([a],[b])=>spot(a)[1]-spot(b)[1])
  for(const [k,c] of sorted){
    const p=spot(k),why=canPlace(test,...p,c[0],true)
    if(why)fail('At '+k+' '+why)
    put(test,...p,c)
  }
  const loose=hanging([...target.keys()].map(spot),[]).cells
  if(loose.length&&!loose.some(p=>dirs.some(d=>{const k=key(...p.map((v,i)=>v+d[i]));return cells[k]&&!target.has(k)})))fail('The part would hang in the air.')
  const turnId='edit'+(s.grid.editId=(s.grid.editId||0)+1)
  for(const k of changed){put(s,...spot(k),target.get(k)||null);record(s,n,turnId,k,before.get(k))}
  for(const [id,v] of Object.entries(need))debit(s,n,turnId,id,v)
  const log=journal(s,n,turnId)
  if(clear){
    log.bounds={site:!part,id:part?name:make.id,box:{...b}}
    Object.assign(part||make,box)
  }else if(!part){
    const id=s.grid.makeId=Math.max(s.grid.makeId||0,...s.grid.makes.map(m=>Number(m.id)||0))+1
    s.grid.makes.push({...box,id,name:name+' copy',by:n,at:s.time,done:true,log:[]});log.created=id
  }
  s.heavy=(s.heavy||0)+1
  return op+' '+name+' · '+target.size+' blocks at '+[x,y,z]+'.'
}

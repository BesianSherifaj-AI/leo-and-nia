// Things and blocks that lie in a bag or in a chest, and the machine that prints a design
// into the land. A bag belongs to a person, a chest stands somewhere and everybody can open it.
import {rememberBuild} from './place.js'
import {resolveBlock,blockLabel} from './blockkit.js'
import {printCell} from './buildturn.js'
import {B,cell,put,reserved,solidAt,sound,contents,spot,touch} from './grid.js'
import {addForm,dropForm,formsIn,frameOf,hanging,bindForms} from './forms.js'

export {contents}
export const ROOM={bag:600,chest:4000,things:12}
export const formTools=s=>({solid:(x,y,z)=>solidAt(s,x,y,z),closed:(x,z)=>reserved(s,Math.floor(x/B),Math.floor(z/B))})
export const bagOf=p=>p.bag??={}
export const bagText=p=>Object.entries(p.bag||{}).filter(([,n])=>n>0).map(([k,n])=>n+' '+blockLabel(k)).join(', ')
const box=()=>({blocks:{},things:[]})
// The chest inside the Egg has the name "egg", all others the place of their block.
export const storeAt=(s,k)=>(s.grid.stores??={})[k]??=box()
// Callers check capacity before releasing a hand or creating the item.
export function storeThing(s,chest,id,name,by){
  s.items[id].hidden=9e12
  chest.things.push({id,name,by})
}
const total=q=>Object.values(q).reduce((a,n)=>a+n,0)
const plain=v=>String(v||'').toLowerCase().trim()
// From the bag or the hand into a chest. Returns what happened, in words.
export function putIn(s,n,k,what,count){
  const p=s.people[n],q=storeAt(s,k),w=plain(what)
  for(const hand of ['held','heldLeft']){
    const id=p[hand];if(!id)continue
    const t=s.things.find(t=>t.id===id),name=t?t.name:id.replace(/\d+$/,'')
    if(w&&plain(name)!==w&&w!=='everything')continue
    if(q.things.length>=ROOM.things)return {ok:false,text:'The chest is full of things'}
    p[hand]=null;storeThing(s,q,id,name,n);s.heavy++;s.storeRev=(s.storeRev||0)+1
    return {ok:true,text:'Put the '+name+' into the chest'}
  }
  const bag=bagOf(p),list=w==='everything'||!w?Object.keys(bag):[resolveBlock(s,w)||w],done=[]
  for(const b of list){const have=bag[b]||0,m=Math.min(have,count>0?count:have,ROOM.chest-total(q.blocks));if(m<=0)continue;bag[b]-=m;if(!bag[b])delete bag[b];q.blocks[b]=(q.blocks[b]||0)+m;done.push(m+' '+b)}
  s.storeRev=(s.storeRev||0)+1
  return done.length?{ok:true,text:'Put '+done.join(', ')+' into the chest'}:{ok:false,text:'I have no '+(what||'blocks')+' to put in. In my bag: '+(bagText(p)||'nothing')}
}
export function takeOut(s,n,k,what,count){
  const p=s.people[n],q=storeAt(s,k),w=plain(what),i=q.things.findIndex(t=>plain(t.name)===w||t.id===w)
  s.storeRev=(s.storeRev||0)+1
  if(i>=0){
    const hand=!p.held?'held':!p.heldLeft?'heldLeft':null;if(!hand)return {ok:false,text:'Both hands are full'}
    const [t]=q.things.splice(i,1);if(!s.items[t.id])return {ok:false,text:'It is gone'}
    delete s.items[t.id].hidden;p[hand]=t.id;s.heavy++;return {ok:true,text:'Took the '+t.name+' out of the chest'}
  }
  const b=resolveBlock(s,w)||Object.keys(q.blocks).find(b=>b===w),m=Math.min(q.blocks[b]||0,count>0?count:64,ROOM.bag-total(bagOf(p)))
  if(!b||m<=0)return {ok:false,text:'There is no '+(what||'such thing')+' in the chest. In it: '+contents(q)}
  q.blocks[b]-=m;if(!q.blocks[b])delete q.blocks[b];p.bag[b]=(p.bag[b]||0)+m
  return {ok:true,text:'Took '+m+' '+b+' out of the chest'}
}
// A chest that was taken apart: its blocks go to the nearest person, its things lie on the ground.
export function spill(s){
  for(const q of s.spilled||[]){
    const [x,y,z]=q.at.map(v=>(v+.5)*B),p=Object.values(s.people).filter(p=>!p.away).sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z))[0]
    if(p)for(const [k,n] of Object.entries(q.blocks||{}))bagOf(p)[k]=(p.bag[k]||0)+n
    q.things?.forEach((t,i)=>{const b=s.items[t.id];if(b){delete b.hidden;Object.assign(b,{x:x+.15*i,y:y+.2,z,vx:0,vy:0,vz:0})}})
  }
  s.spilled=[]
}

// ---------- Printing a design into the land ----------
// A job is a list of blocks and shapes. A small flying printer lays them one after another, for all to see.
const RATE=26
export function startPrint(s,{name,by,site,cells,forms,ask}){
  s.prints??=[]
  bindForms(s,forms)
  const loose=hanging(cells,forms),gone=new Set([...loose.cells,...loose.forms]);if(gone.size){cells=cells.filter(c=>!gone.has(c));forms=forms.filter(f=>!gone.has(f))}
  const list=[...cells.map(c=>({c})),...forms.map(f=>({f}))].sort((a,b)=>(a.c?a.c[1]*B:frameOf({turn:0,tilt:0,roll:0,...a.f}).lo[1])-(b.c?b.c[1]*B:frameOf({turn:0,tilt:0,roll:0,...b.f}).lo[1]))
  const job={id:(s.printId=(s.printId||0)+1),name,by,ask:ask||null,make:site.id,list,i:0,total:list.length,x:(site.x+site.w/2)*B,y:3,z:(site.z+site.d/2)*B,bad:gone.size,why:gone.size?'They hang in the air and touch nothing that stands':''}
  s.prints.push(job);return job
}
export function printStep(s,dt){
  const job=s.prints?.[0];if(!job)return
  if(job.layers){
    job.elapsed=Math.min(job.seconds,job.elapsed+Math.max(0,dt)*(s.settings?.printer||1))
    job.to[1]=job.list[0].f.h*job.elapsed/job.seconds
    job.wait=job.elapsed>=job.seconds?1:0
  }else job.wait=(job.wait||0)+dt*RATE*(s.settings?.printer||1)
  while(job.wait>=1&&job.i<job.list.length){
    const {c,f,again}=job.list[job.i++];let why=''
    if(c){const [x,y,z]=c;job.wait-=1;job.to=[(x+.5)*B,(y+.5)*B,(z+.5)*B]
      why=printCell(s,job,c)
    }
    else{job.wait-=6;job.to=[f.x,f.y,f.z];const r=addForm(s,{...f,by:job.by,make:job.make},formTools(s),true);if(typeof r==='string')why=r;else{sound(s,'0,0,0','place',1);Object.assign(s.grid.shots.at(-1),{x:f.x,y:f.y,z:f.z})}}
    if(why&&/float|needs a block|standing/.test(why)&&!again)job.list.push({c,f,again:true})
    else if(why){job.bad++;job.why=why}
  }
  // The printer head glides after its work.
  if(job.to){const v=1-Math.exp(-dt*7);job.x+=(job.to[0]-job.x)*v;job.y+=(job.to[1]+1.1-job.y)*v;job.z+=(job.to[2]-job.z)*v}
  if(job.i<job.list.length)return
  s.prints.shift();s.heavy++
  const m=s.grid.makes.find(m=>m.id===job.make);if(m?.printed){m.done=true;m.open=false;if(m.plan)rememberBuild(s,job.by,m.id)}
  ;(s.printed??=[]).push({name:job.name,by:job.by,ask:job.ask,make:job.make,total:job.total,bad:job.bad,why:job.why||'',at:Math.round(s.time)});s.printed=s.printed.slice(-12)
  return job
}
export function clearSite(s,m){
  if(m.plan){for(const f of (s.forms||[]).filter(f=>f.make===m.id))dropForm(s,f.id);return}
  for(let y=0;y<40;y++)for(let x=0;x<m.w;x++)for(let z=0;z<m.d;z++)if(cell(s,m.x+x,y,m.z+z))put(s,m.x+x,y,m.z+z,null)
  for(const f of formsIn(s,{x0:m.x*B,x1:(m.x+m.w)*B,y0:-1,y1:60,z0:m.z*B,z1:(m.z+m.d)*B}))dropForm(s,f.id)
}

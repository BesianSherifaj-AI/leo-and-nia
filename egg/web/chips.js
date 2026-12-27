// Programs. A chip in the block world runs one ten times a second, and the computer in the
// Egg runs them on demand. Residents write them themselves, see the real output and the real errors.
import {compile,createRun,evaluate} from './code.js'
import {resolveBlock,blockLabel,opening} from './blockkit.js'
import {hooks} from './power.js'
import {soundNote} from './band.js'
import {B,TOP,cell,put,place,dig,touch,key,spot,dirs,kinds,sound,palette} from './grid.js'
import {shapes,colours,materials,frameOf,hanging,bindForms,copyFormBinding} from './forms.js'
import {observer,programView} from './siteSurvey.js'
import {lookup as materialInfo} from './material-data.js'
import {compileSolid} from './solids.js'

export {evaluate}
const back=d=>[2,3,0,1,5,4][d]
const sides=(d=0)=>({front:d,back:back(d),right:d<4?(d+1)%4:1,left:d<4?(d+3)%4:3,up:4,down:5})
const words=v=>typeof v==='string'?v:v===null||v===undefined?'':v===true?'True':v===false?'False':typeof v==='object'?JSON.stringify(v):String(v)
const pick=(args,kw,names)=>Object.fromEntries(names.map((k,i)=>[k,args[i]!==undefined?args[i]:kw?.[k]]))
const need=(v,what)=>{
  const m=typeof v==='string'&&/^([-+]?(?:\d+\.?\d*|\.\d+))\s*(mm|cm|m)$/i.exec(v)
  const n=m?+m[1]/({mm:1000,cm:100,m:1}[m[2].toLowerCase()]*B):Number(v);if(!Number.isFinite(n))throw Error(what+' must be a number'+(v===undefined||v===null?', nothing stands there':', not '+(typeof v==='string'?'"'+v.slice(0,24)+'"':Array.isArray(v)?'a list':typeof v)));return n}
const running=new WeakMap()
const runs=s=>{if(!running.has(s))running.set(s,new Map());return running.get(s)}

// ---------- Chips ----------
export function program(s,k,name,src,by){
  const q=compile(src)
  s.grid.code??={}
  s.grid.code[k]={name:name||'Program',src:String(src).slice(0,4000),by:by||null,log:[],error:q.ok?'':'line '+q.line+': '+q.message,in:[0,0,0,0,0,0]}
  runs(s).delete(k);s.heavy++
  const c=cell(s,...spot(k));if(c){c[7]=[0,0,0,0,0,0];c[2]=0;touch(s,k)}
  return q.ok?{ok:true,text:'The program “'+(name||'Program')+'” runs on the chip'}:{ok:false,text:'The program has an error in line '+q.line+': '+q.message}
}
function api(s,k,q,box){
  const me=()=>cell(s,...spot(k))||[],where=side=>{const d=sides(me()[1])[String(side)];if(d===undefined)throw Error('side must be front, back, left, right, up or down');return d}
  const [x,y,z]=spot(k),far=v=>{v=Math.round(need(v,'the place'));if(Math.abs(v)>16)throw Error('a chip reaches 16 blocks far');return v}
  return {
    read:([side='back'])=>q.in?.[where(side)]||0,
    write:([side,value=15])=>{const c=me(),d=where(side),v=value===true?15:value===false?0:Math.max(0,Math.min(15,Math.round(need(value,'the value'))));c[7]??=[0,0,0,0,0,0];if(c[7][d]!==v){c[7][d]=v;touch(s,k)}return null},
    show:a=>{const t=a.map(words).join(' ').slice(0,60);if(q.text!==t){q.text=t;(s.grid.notes??={})[k]=t;for(const [a_,b,c] of dirs){const n=key(x+a_,y+b,z+c);if(cell(s,x+a_,y+b,z+c)?.[0]==='display')s.grid.notes[n]=t}s.noteRev=(s.noteRev||0)+1}return null},
    time:()=>Math.round((s.time-box.began)*10)/10,hour:()=>Math.round(s.sky.hour*100)/100,ticks:()=>box.ticks,
    people:([r=4])=>Object.entries(s.people).filter(([,p])=>!p.away&&Math.hypot(p.x-(x+.5)*B,p.z-(z+.5)*B,p.y-y*B)<=Math.min(30,need(r,'the distance'))).map(([n])=>n),
    play:([note=12,name])=>{
      const pitch=Math.max(0,Math.min(24,Math.round(need(note,'the note'))))
      sound(s,k,'note',name?soundNote(s,name,54+pitch):pitch);return null
    },
    send:([name,value=1])=>{(s.grid.radio??={})[words(name).slice(0,24)]=value;const all=Object.keys(s.grid.radio);if(all.length>60)delete s.grid.radio[all[0]];return null},
    receive:([name])=>s.grid.radio?.[words(name).slice(0,24)]??0,
    look:([dx=0,dy=0,dz=0])=>cell(s,x+far(dx),y+far(dy),z+far(dz))?.[0]||'',
    place:(a,kw)=>{const {kind,x:dx,y:dy,z:dz,data}=pick(a,kw,['kind','x','y','z','data']);const why=place(s,x+far(dx),y+far(dy),z+far(dz),String(kind),0,Math.round(Number(data)||0));if(why)throw Error(why);return {wait:.06}},
    remove:([dx,dy,dz])=>{const at=[x+far(dx),y+far(dy),z+far(dz)];if(at.join()===k)throw Error('a chip cannot remove itself');dig(s,...at);return {wait:.06}}
  }
}
hooks.chip=(s,k,c,step,m)=>{
  const q=s.grid.code?.[k];if(!q||q.error&&!q.restart)return
  let r=runs(s).get(k)
  if(!r||q.restart){
    const p=compile(q.src);delete q.restart;q.error=p.ok?'':'line '+p.line+': '+p.message;if(!p.ok)return
    r={began:s.time,ticks:0,until:0};r.run=createRun(p.program,{api:api(s,k,q,r),print:t=>{const w=String(t).trimEnd().slice(0,120);if(w)q.log=[...(q.log||[]),w].slice(-8)},random:Math.random});runs(s).set(k,r);if(c[2]!==1){c[2]=1;touch(s,k)}
  }
  if(r.until>s.time)return
  let state=r.state
  if(state==='waiting'){r.run.wake();state='running'}
  if(state==='done'){if(!r.run.has('tick'))return;r.ticks++;r.run.call('tick',[])}
  state=r.state=r.run.step(1500)
  if(state==='waiting')r.until=s.time+Math.max(.05,r.run.waitFor||0)
  if(state==='error'){q.error='line '+r.run.error.line+': '+r.run.error.message;c[2]=0;c[7]=[0,0,0,0,0,0];touch(s,k);s.heavy++}
}
export const forgetRuns=s=>running.delete(s)

// ---------- The computer ----------
export const ROOM={w:64,h:40,d:64}
export const HELP='print, len, range, math, random and everything usual in Python. sum and round as always, so it is also a calculator. '+
  'place(kind, x, y, z), fill(kind, x1,y1,z1, x2,y2,z2, hollow=False), clear(x1,y1,z1, x2,y2,z2), line(kind, x1,y1,z1, x2,y2,z2), sphere(kind, x,y,z, radius, hollow=False), cylinder(kind, x,y,z, radius, height, hollow=False), get(x,y,z). '+
  'shape(name, x,y,z, w,h,d, turn=0, tilt=0, roll=0, color="white", material="plain") puts a free shape or saved ref with the middle of its base at x,y,z, all in blocks, decimals allowed. x goes east, y up, z south, 0 to 63. '+
  'In metres, box(size), ball(size), turn(profile,angle), pull(profile,path), join(a,b), cut(a,b), rounding(a,r) and use(ref,at,size) return solid IDs. The last is your draft. Save it explicitly.'
// Give programs the same bounded solid language as the workshop. These functions
// return IDs, never meshes, writable shelf entries or access to the world.
function solidTools(nodes){
  function operation(op,names){
    return (args,kw)=>{
      if(nodes.length>=64)throw Error('Solid would have '+(nodes.length+1)+' nodes. Limit 64')
      if(args.length>names.length||Object.keys(kw).some(name=>!names.includes(name)))throw Error(op+' takes '+names.join(', '))
      const id='n'+(nodes.length+1),node={id,op}
      for(const [name,v] of Object.entries(pick(args,kw,names)))if(v!==undefined){
        if(name==='profile'||name==='path'){
          const n=name==='profile'?2:3,limit=n===2?33:32
          if(!Array.isArray(v)||v.length>limit||!v.every(pt=>Array.isArray(pt)&&pt.length===n&&pt.every(Number.isFinite)))throw Error(name+' needs at most '+limit+' points of '+n+' numbers')
        }else if(Array.isArray(v)){
          if(!['size','rot','at'].includes(name)||v.length!==3||!v.every(Number.isFinite))throw Error(name+' needs three numbers')
        }else if(typeof v!=='number'&&(typeof v!=='string'||v.length>64))throw Error('Invalid '+name+' in '+op)
        node[name]=v
      }
      nodes.push(node)
      return id
    }
  }
  const primitive=['size','at','rot']
  return {box:operation('box',primitive),ball:operation('ball',primitive),turn:operation('turn',['profile','angle','at','rot']),
    pull:operation('pull',['profile','path','at','rot']),join:operation('join',['a','b']),cut:operation('cut',['a','b']),
    rounding:operation('round',['a','r']),use:operation('use',['ref','at','size','rot'])}
}
// A program sent inside JSON sometimes ends with the closing quote and brace
// of its own envelope. They are no part of the program.
export function bareProgram(source){
  const m=/^([\s\S]*?)(['"])\s*\}+\s*$/.exec(source)
  if(!m)return source
  const last=m[1].slice(m[1].lastIndexOf('\n')+1)
  return last.split(m[2]).length%2?m[1]:source
}
// What a plain material looks like when no colour is named.
const natural={wood:'tan',stone:'gray',brick:'red',metal:'silver',grass:'green',water:'blue'}
const aliases={gable:'roof','gable roof':'roof',sphere:'ball',cylinder:'tube',cube:'box',wedge:'ramp',plank:'box',beam:'box',block:'box',column:'tube',steps:'stairs'}
export function runProgram(s,n,source,{files={},steps=400000,data={},desktop,site}={}){
  const active=s?.minds?.[n]?.doing
  if(!site&&!desktop&&active?.kind==='site')site=s.grid.makes.find(m=>m.id===active.make)
  if(site)programView.delete(site)
  source=bareProgram(String(source??''))
  const design={cells:new Map(),forms:[],unforms:[],presses:[]},told=new Set(),out=[],nodes=[],shelf=s?.work?.shelf??{}
  let p=compile(source)
  // A note after // is meant as a comment. Only when the program reads well that way.
  if(!p.ok&&source.includes('//')){const noted=source.replace(/(^|[\s);,\]])\/\/\s*(?=[A-Za-z])/gm,'$1# '),q=compile(noted);if(q.ok){p=q;source=noted}}
  // A line break written as the two signs \n.
  if(!p.ok&&source.includes('\\n')){const broken=source.replace(/\\n/g,'\n'),q=compile(broken);if(q.ok){p=q;source=broken}}
  // from is a word of Python itself. The answer form uses it for the first corner.
  if(!p.ok&&/\b(?:place|fill)\s*\([^()]*\bfrom\s*=(?!=)/.test(source)){const named=source.replace(/\bfrom(\s*=)(?!=)/g,'from_$1'),q=compile(named);if(q.ok){p=q;source=named}}
  // The answer form written into the program: place({part:'steel',from:[1,0,1]}). Its words need quotes in Python.
  if(!p.ok&&/\b(?:place|fill)\s*\(\s*\[?\s*\{\s*[a-z]+\s*:/.test(source)){const quoted=source.replace(/([{,]\s*)(part|kind|from|to|facing|data|hollow)(\s*:)/g,'$1"$2"$3'),q=compile(quoted);if(q.ok){p=q;source=quoted}}
  let size=0,wrote=[],view
  const observe=()=>view??=observer(s,site,design)
  const print=t=>{if(size<6000){t=String(t).replace(/\n$/,'');out.push(t);size+=t.length}}
  if(!p.ok)return {ok:false,error:'line '+p.line+': '+p.message,out:'',design}
  const at=(v,max,what)=>{v=Math.round(need(v,what));if(v<0||v>=max)throw Error(what+' must be from 0 to '+(max-1)+', not '+v);return v}
  const named=new Set()
  const kind=k=>{
    if(k==='air'||k==='')return ''
    // "oak door" is a door. The answer names what was taken.
    const id=resolveBlock(s,k)||/\s/.test(String(k).trim())&&resolveBlock(s,String(k).trim().split(/[-_\s]+/).at(-1))
    if(!id)throw Error('there is no block called '+k+(Object.hasOwn(shapes,k)&&k!=='custom'?'. '+k+' is a shape: shape("'+k+'", x,y,z, w,h,d) with the middle of its base at x,y,z, in blocks':''))
    if(id!==k&&!named.has(k)){print('Used '+blockLabel(id)+' for '+k+'.');named.add(k)}
    return id
  }
  const set=(k,x,y,z,dir=0,num=0)=>{if(x<0||y<0||z<0||x>=ROOM.w||y>=ROOM.h||z>=ROOM.d)return;const id=key(x,y,z);if(!k&&!(site&&s.grid.cells[key(site.x+x,y,site.z+z)]))design.cells.delete(id);else{if(design.cells.size>=16000)throw Error('a design holds 16000 blocks at most');design.cells.set(id,[x,y,z,k,dir,num])}}
  const facing=v=>v===undefined||v===null?0:typeof v==='number'?v:Math.max(0,['north','east','south','west','up','down'].indexOf(String(v)))
  const area=(k,[x1,y1,z1,x2,y2,z2],hollow,dir,num)=>{
    const a=[at(x1,ROOM.w,'x'),at(y1,ROOM.h,'y'),at(z1,ROOM.d,'z')],b=[at(x2??x1,ROOM.w,'x'),at(y2??y1,ROOM.h,'y'),at(z2??z1,ROOM.d,'z')],lo=a.map((v,i)=>Math.min(v,b[i])),hi=a.map((v,i)=>Math.max(v,b[i]))
    for(let y=lo[1];y<=hi[1];y++)for(let z=lo[2];z<=hi[2];z++)for(let x=lo[0];x<=hi[0];x++)if(!(hollow&&x>lo[0]&&x<hi[0]&&z>lo[2]&&z<hi[2]))set(k,x,y,z,dir,num)
    return null
  }
  // fill('floor','oak plank', …) names the part first, then its block.
  const second=a=>{
    if(typeof a[0]!=='string'||typeof a[1]!=='string'||Number.isFinite(Number(a[1])))return a
    if(!named.has('second')){named.add('second');print('Two names: '+a[0]+' was read as the part, '+a[1]+' as its block.')}
    return a.slice(1)
  }
  const world={
    ...solidTools(nodes),
    place:(a,kw)=>{
      a=second(a)
      // The list of the answer form works here too: place([{kind, from, to, facing, data, hollow}]).
      if(kw?.from_)a=[{...kw,kind:kw.kind??a[0],from:kw.from_}]
      if(Array.isArray(a[0])||a[0]&&typeof a[0]==='object'){
        for(const row of [a[0]].flat()){
          const w=row instanceof Map?Object.fromEntries(row):row
          if(!Array.isArray(w?.from))throw Error('place takes one block: place("stone", x, y, z). A box of blocks: fill("stone", x1,y1,z1, x2,y2,z2)')
          const meant=opening(s,w)
          if(meant&&!named.has('part '+meant)){named.add('part '+meant);print('Used '+meant+' for part '+w.part+'. kind is the name of the block.')}
          area(meant||kind(w.kind??w.part),[...w.from,...(w.to||w.from)],!!w.hollow,facing(w.facing),Math.round(Number(w.data)||0))
        }
        return null
      }
      if(a.length===7)return world.fill(a,kw)
      if(a.length>6||a.length>4&&typeof a[4]==='number'&&a[4]>5)throw Error('place takes one block: kind, x, y, z. A box of blocks: fill(kind, x1,y1,z1, x2,y2,z2)')
      const o=pick(a,kw,['kind','x','y','z','facing','data']);set(kind(o.kind),at(o.x,ROOM.w,'x'),at(o.y,ROOM.h,'y'),at(o.z,ROOM.d,'z'),facing(o.facing),Math.round(Number(o.data)||0));return null},
    fill:(a,kw)=>{a=second(a);if(kw?.from_||a[0]&&typeof a[0]==='object')return world.place(a,kw);const o=pick(a,kw,['kind','x1','y1','z1','x2','y2','z2','hollow','facing','data']);return area(kind(o.kind),[o.x1,o.y1,o.z1,o.x2,o.y2,o.z2],!!o.hollow,facing(o.facing),Math.round(Number(o.data)||0))},
    clear:(a,kw)=>{
      const o=pick(a,kw,['x1','y1','z1','x2','y2','z2'])
      // Clearing what is empty already changes nothing. Say so, or it is tried again and again.
      const from=[at(o.x1,ROOM.w,'x'),at(o.y1,ROOM.h,'y'),at(o.z1,ROOM.d,'z')],to=[at(o.x2??o.x1,ROOM.w,'x'),at(o.y2??o.y1,ROOM.h,'y'),at(o.z2??o.z1,ROOM.d,'z')],see=observe()
      let stands=false
      for(let y=Math.min(from[1],to[1]);y<=Math.max(from[1],to[1])&&!stands;y++)for(let z=Math.min(from[2],to[2]);z<=Math.max(from[2],to[2])&&!stands;z++)for(let x=Math.min(from[0],to[0]);x<=Math.max(from[0],to[0]);x++)if(see.at(x,y,z)){stands=true;break}
      if(!stands&&!told.has('empty 3')){
        told.add('empty '+[1,2,3].find(i=>!told.has('empty '+i)))
        print('Already empty, no block stands at '+['x','y','z'].map((n,i)=>n+' '+(from[i]===to[i]?from[i]:Math.min(from[i],to[i])+'..'+Math.max(from[i],to[i]))).join(', ')+'.')
      }
      area('',[o.x1,o.y1,o.z1,o.x2,o.y2,o.z2])
      // Shapes are not cells. Say which ones still stand there and how they go.
      if(site&&!told.has('shapes')){
        const a1=[o.x1,o.y1,o.z1].map(Number),b1=[o.x2??o.x1,o.y2??o.y1,o.z2??o.z1].map(Number),lo=a1.map((v,i)=>Math.min(v,b1[i])),hi=a1.map((v,i)=>Math.max(v,b1[i])+1)
        const left=(s.forms||[]).filter(f=>f.make===site.id&&!design.unforms.includes(f.id)&&[f.x/B-site.x,f.y/B,f.z/B-site.z].every((v,i)=>v>=lo[i]&&v<=hi[i]))
        if(left.length){told.add('shapes');print('clear takes blocks. Shapes still standing there: '+left.slice(0,6).map(f=>f.id+' '+f.shape).join(', ')+(left.length>6?' and '+(left.length-6)+' more':'')+'. unshape("'+left[0].id+'") takes one away.')}
      }
      return null
    },
    unshape:([id])=>{
      const name=Number.isFinite(Number(id))?'f'+Number(id):words(id)
      if(!site)throw Error('unshape works on a building site.')
      if(design.unforms.includes(name))return null
      if(!(s.forms||[]).some(f=>f.id===name&&f.make===site.id)){if(!told.has('gone')){told.add('gone');print('unshape: no shape '+name+' on this site.')}return null}
      design.unforms.push(name);view=null
      return null
    },
    // The hand presses it after the blocks of this program stand.
    press:([x,y,z])=>{
      if(!site)throw Error('press works on a building site.')
      if(design.presses.length>=6)throw Error('One program can press 6 times.')
      design.presses.push([at(x,site.w,'x'),at(y,TOP,'y'),at(z,site.d,'z')])
      return null
    },
    remove:(a,kw)=>{
      // The same order as fill: a block named first limits it to that block.
      const only=typeof a[0]==='string'&&!Number.isFinite(Number(a[0]))?kind(a[0]):null
      if(only!==null)a=a.slice(1)
      if(a.length===3)a=[...a,...a]
      if(!only)return world.clear(a,kw)
      const o=pick(a,kw,['x1','y1','z1','x2','y2','z2']),p=[at(o.x1,ROOM.w,'x'),at(o.y1,ROOM.h,'y'),at(o.z1,ROOM.d,'z')],q=[at(o.x2??o.x1,ROOM.w,'x'),at(o.y2??o.y1,ROOM.h,'y'),at(o.z2??o.z1,ROOM.d,'z')],see=observe(),found=[]
      for(let y=Math.min(p[1],q[1]);y<=Math.max(p[1],q[1]);y++)for(let z=Math.min(p[2],q[2]);z<=Math.max(p[2],q[2]);z++)for(let x=Math.min(p[0],q[0]);x<=Math.max(p[0],q[0]);x++)if(see.at(x,y,z)===only)found.push([x,y,z])
      if(!found.length)print('remove: no '+blockLabel(only)+' stands in that box.')
      for(const c of found)set('',...c)
      return null
    },
    line:(a,kw)=>{const o=pick(a,kw,['kind','x1','y1','z1','x2','y2','z2']),k=kind(o.kind),p=[o.x1,o.y1,o.z1].map(v=>need(v,'the place')),q=[o.x2,o.y2,o.z2].map(v=>need(v,'the place')),m=Math.max(1,...p.map((v,i)=>Math.abs(q[i]-v)));if(m>200)throw Error('that line is too long');for(let i=0;i<=m;i++)set(k,...p.map((v,j)=>Math.round(v+(q[j]-v)*i/m)));return null},
    sphere:(a,kw)=>{const o=pick(a,kw,['kind','x','y','z','radius','hollow']),k=kind(o.kind),r=Math.min(32,need(o.radius,'the radius')),[x,y,z]=[o.x,o.y,o.z].map(v=>need(v,'the place'));for(let i=-Math.ceil(r);i<=r;i++)for(let j=-Math.ceil(r);j<=r;j++)for(let l=-Math.ceil(r);l<=r;l++){const d=Math.hypot(i,j,l);if(d<=r+.3&&(!o.hollow||d>r-.8))set(k,Math.round(x+i),Math.round(y+j),Math.round(z+l))}return null},
    cylinder:(a,kw)=>{const o=pick(a,kw,['kind','x','y','z','radius','height','hollow']),k=kind(o.kind),r=Math.min(32,need(o.radius,'the radius')),h=Math.min(ROOM.h,need(o.height,'the height')),[x,y,z]=[o.x,o.y,o.z].map(v=>need(v,'the place'));for(let j=0;j<h;j++)for(let i=-Math.ceil(r);i<=r;i++)for(let l=-Math.ceil(r);l<=r;l++){const d=Math.hypot(i,l);if(d<=r+.3&&(!o.hollow||d>r-.8))set(k,Math.round(x+i),Math.round(y+j),Math.round(z+l))}return null},
    get:([x,y,z])=>observe().at(Math.round(x),Math.round(y),Math.round(z))||'',
    cell:(a,kw)=>{
      const {x,y,z}=pick(a,kw,['x','y','z'])
      if(a.length>3)throw Error('cell(x,y,z) reads one cell.')
      return observe().at(at(x,site?.w||ROOM.w,'x'),at(y,ROOM.h,'y'),at(z,site?.d||ROOM.d,'z'))
    },
    see:a=>{
      const text=observe().see(a)
      if(desktop?.print)desktop.print(text+'\n')
      else print(text)
      if(site)programView.set(site,'Last program view (at see): '+text+'\n')
      return null
    },
    shape:(a,kw)=>{
      const o=pick(a,kw,['name','x','y','z','w','h','d','turn','tilt','roll','color','material'])
      const saved=typeof o.name==='string'&&Object.hasOwn(shelf,o.name)
      if(!saved){
        const k=String(o.name).trim().toLowerCase().replace(/[-_ ]+/g,' ')
        o.name=Object.hasOwn(aliases,k)?aliases[k]:k
      }
      if(!saved&&(!Object.hasOwn(shapes,o.name)||o.name==='custom'))throw Error('there is no shape '+words(o.name)+'. '+(resolveBlock(s,o.name)?o.name+' is a block: fill("'+o.name+'", x1,y1,z1, x2,y2,z2). Shapes':'There')+' are: '+Object.keys(shapes).join(', '))
      if(design.forms.length>=600)throw Error('a design holds 600 shapes at most')
      const [w,h,d]=[o.w??1,o.h??o.w??1,o.d??o.w??1].map(v=>{
        const size=need(v,'the size')
        if(saved&&(size<.1||size>48))throw Error('Size '+size+' blocks must be from 0.1 to 48')
        return Math.max(.1,Math.min(48,size))
      }),y=need(o.y??0,'y')
      const f={shape:saved?'custom':o.name,x:need(o.x,'x')*B,y:(y+h/2)*B,z:need(o.z,'z')*B,w:w*B,h:h*B,d:d*B,turn:Number(o.turn)||0,tilt:Number(o.tilt)||0,roll:Number(o.roll)||0,color:colours[o.color]?o.color:natural[o.material]||'white',mat:materials.includes(o.material)?o.material:'plain'}
      if(o.material&&!materials.includes(o.material)){
        const surface=materialInfo(o.material)
        if(surface||Object.hasOwn(s?.materials||{},o.material))f.mat=surface?.id||o.material
        else print('Unknown material '+o.material+', read as plain.')
      }
      if(o.color&&!Object.hasOwn(colours,o.color)){
        // Also by the name of a block: slate, walnut, terracotta.
        const tone=/^#[0-9a-f]{6}$/i.test(o.color)?o.color:kinds[resolveBlock(s,o.color)]?.color
        if(/^#[0-9a-f]{6}$/i.test(tone||'')){
          // The hue counts more than the brightness, so slate is a gray and not navy.
          const rgb=v=>{const [r,g,b]=[1,3,5].map(i=>parseInt(v.slice(i,i+2),16));return [(r+g+b)/3,2*(r-g),r+g-2*b]},target=rgb(tone)
          const diff=k=>rgb(colours[k]).reduce((a,v,i)=>a+(v-target[i])**2,0)
          f.color=Object.keys(colours).sort((a,b)=>diff(a)-diff(b))[0]
        }
        print('Shape palette: '+o.color+' read as '+f.color+'.')
      }
      if(saved){f.ref=o.name;bindForms(s,[f])}
      design.forms.push(f);return null
    },
    blocks:([family])=>[...palette,...Object.keys(s?.grid?.types||{})].filter(k=>!family||kinds[k]?.family===family).map(blockLabel),shapes:()=>Object.keys(shapes),colors:()=>Object.keys(colours),
    save:([name,text])=>{name=words(name).slice(0,30);files[name]={text:words(text).slice(0,8000),by:n};wrote.push(name);return null},
    load:([name])=>{const f=files[words(name)];if(!f)throw Error('there is no file '+words(name));return f.text},
    files:()=>Object.keys(files),data:()=>JSON.parse(JSON.stringify(data)),
    input:()=>{throw Error('nobody is at the keyboard while it runs, put the value into the program')}
  }
  const run=createRun(p.program,{synchronous:true,checkName:desktop?.checkName,limits:desktop&&/\bdef\s+frame\s*\(/.test(source)?{collection:8192,string:32000,depth:80}:undefined,api:desktop?{...world,...desktop.api}:world,print:desktop?.print||print,random:Math.random,now:()=>s.time||0})
  if(desktop)desktop.run=run
  if(desktop?.debug)return {ok:true,design,out:'',wrote}
  let left=steps,state='running'
  while(left>0&&(state==='running'||state==='waiting')){if(state==='waiting')run.wake();state=run.step(Math.min(left,20000));left-=run.spent}
  let error=state==='error'?'line '+run.error.line+': '+run.error.message:state!=='done'?run.limitMessage(steps):'',draft=null
  if(state==='running'&&error&&error.includes('Step budget reached')&&error.includes('The loop on line'))
    error+=' Reaching the limit alone does not prove a loop never ends.'
  if(!error&&nodes.length){
    const data={nodes,root:nodes.at(-1).id}
    try{compileSolid({...shelf,$program:data},'$program');draft={name:'Program',kind:'solid',data}}
    catch(e){error=e.message}
  }
  return {ok:!error,error,out:out.join('\n').slice(0,3000),design,wrote,draft,steps:steps-left}
}
// A design in words and as two small drawings, so its maker can judge it before it is printed.
export function describe(design,wide=44){
  const cells=[...design.cells.values()],forms=design.forms;if(!cells.length&&!forms.length)return ''
  const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9],grow=(p,q)=>{for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],p[i]);hi[i]=Math.max(hi[i],q[i])}}
  for(const c of cells)grow(c,c)
  for(const f of forms){const b=frameOf(f);grow(b.lo.map(v=>Math.floor(v/B+.01)),b.hi.map(v=>Math.ceil(v/B-.01)-1))}
  const count={};for(const c of cells)count[c[3]]=(count[c[3]]||0)+1
  const [w,h,d]=[0,1,2].map(i=>hi[i]-lo[i]+1),sign={},mark=k=>sign[k]??=(('#%@O+*=xoXsw&$')[Object.keys(sign).length]||'?')
  let art=''
  if(w<=wide&&h<=30&&cells.length){
    const front=Array.from({length:h},()=>Array(w).fill('.')),deep={}
    for(const [x,y,z,k] of cells){const i=x-lo[0],j=hi[1]-y,id=i+','+j;if(deep[id]===undefined||z>deep[id]){deep[id]=z;front[j][i]=mark(k)}}
    art='\nSeen from the south:\n'+front.map(r=>r.join('')).join('\n')+'\n'+Object.entries(sign).map(([k,v])=>v+' '+k).join(', ')
  }
  const loose=hanging(cells,forms,Math.max(0,lo[1])),n=loose.cells.length+loose.forms.length,c=loose.cells[0],f=loose.forms[0]
  const warn=n?' ATTENTION: '+n+(n===1?' piece hangs':' pieces hang')+' in the air and touch nothing that stands, for example '+(c?c[3]+' at '+c.slice(0,3).join(', '):f.shape+' at '+[f.x/B,f.y/B-f.h/B/2,f.z/B].map(v=>Math.round(v*10)/10).join(', '))+'. The printer leaves them out, so connect them first.':''
  return 'The design is '+w+' wide, '+d+' deep and '+h+' high, '+cells.length+' blocks'+(forms.length?' and '+forms.length+' shapes':'')+' ('+Object.entries(count).sort((a,b)=>b[1]-a[1]).slice(0,8).map(([k,v])=>v+' '+k).concat(Object.entries(forms.reduce((a,f)=>(a[f.shape]=(a[f.shape]||0)+1,a),{})).map(([k,v])=>v+' '+k)).join(', ')+').'+warn+art
}
// The design moved to a place on the land, its lowest corner on the ground.
export function settleDesign(design,site){
  const cells=[...design.cells.values()],forms=design.forms,lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9]
  for(const c of cells)for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],c[i]);hi[i]=Math.max(hi[i],c[i]+1)}
  for(const f of forms){const b=frameOf(f);for(let i=0;i<3;i++){lo[i]=Math.min(lo[i],Math.floor(b.lo[i]/B+.01));hi[i]=Math.max(hi[i],Math.ceil(b.hi[i]/B-.01))}}
  const size={w:hi[0]-lo[0],h:hi[1]-lo[1],d:hi[2]-lo[2]};if(!site)return size
  const ox=site.x+Math.floor((site.w-size.w)/2)-lo[0],oz=site.z+Math.floor((site.d-size.d)/2)-lo[2],oy=-Math.max(0,lo[1])
  return {cells:cells.filter(c=>c[1]+oy>=0&&c[1]+oy<TOP).map(([x,y,z,k,dir,num])=>[x+ox,y+oy,z+oz,k,dir,num]),forms:forms.map(f=>offsetForm(f,ox,oy,oz))}
}
function offsetForm(f,ox,oy,oz){
  const q={...f,x:f.x+ox*B,y:f.y+oy*B,z:f.z+oz*B}
  return f.shape==='custom'?copyFormBinding(f,q):q
}

import {arenaSpace} from './arenaSite.js'
// The block world outside. Half-metre cells that anyone can place, dig, stand on and wire up.
// Plain data in `s.grid.cells`, keyed "x,y,z". A cell is [kind, direction, on, data].
import {denied} from './locks.js'
import {land,lots,plot,ponds,pitch,boardSpots,campfire,trees,nearbyTrees,treeHidden,onArena} from './places.js'
import {extendCatalogue,section} from './blockcatalog.js'
import {bindTypes,resolveBlock,react,blockLabel} from './blockkit.js'
import {formAt,topAt,near as formsNear} from './forms.js'

// How a resident names a building ground, the same words when it is listed and when it is chosen.
export const siteKey=m=>String(m.id)+' · '+String(m.name||m.idea||'Unnamed').replace(/[\s,]+/g,' ').trim().slice(0,60)
export const B=.5,TOP=40,REACH=4.6
// north, east, south, west, up, down
export const dirs=[[0,0,-1],[1,0,0],[0,0,1],[-1,0,0],[0,1,0],[0,-1,0]]
export const dirNames=['north','east','south','west','up','down']
const block=(color,more)=>({color,solid:true,...more})
export const kinds={
  white:block('#f4efe4'),cream:block('#ecdcb4'),red:block('#c8402f'),orange:block('#e8862e'),yellow:block('#f0c02e'),green:block('#4c9a4f'),mint:block('#9fd9b9'),teal:block('#1f8a86'),
  blue:block('#2f74c9'),navy:block('#2b3f73'),purple:block('#7e58b5'),pink:block('#e58fb0'),brown:block('#7c5335'),gray:block('#8b949a'),black:block('#2b2f36'),gold:block('#d9a93a',{shine:.55}),
  wood:block('#b07b45'),plank:block('#d2a56b'),leaves:block('#5f9e54'),stone:block('#9a9b98'),brick:block('#a9523f'),dirt:block('#7a5a3e'),grass:block('#79a95a'),
  sand:block('#e2cf98',{falls:true}),ice:block('#bfe6f2',{clear:.72,slick:true}),glass:block('#cfeaf0',{clear:.32}),light:block('#fff1a8',{glow:true}),
  // Parts that carry, make or use power.
  wire:{color:'#8c1d1d',part:'carry',about:'carries power along the ground, up to 15 cells'},
  lever:{color:'#8a6b4a',part:'source',use:true,about:'a switch, stays on or off'},
  button:{color:'#c7b69a',part:'source',use:true,about:'gives power for one second when pressed'},
  plate:{color:'#b9b2a3',part:'source',about:'gives power while somebody or something stands on it'},
  sensor:{color:'#3a6f7c',part:'source',solid:true,about:'gives power while somebody is within 3 metres'},
  daylight:{color:'#d7c27a',part:'source',solid:true,about:'gives power during the day'},
  clock:{color:'#a8893c',part:'source',solid:true,about:'switches on and off by itself, data is tenths of a second'},
  battery:{color:'#b5342a',part:'source',solid:true,about:'always gives power'},
  torch:{color:'#ff7a45',part:'gate',about:'gives power, but not while the block under it is powered (NOT)'},
  repeater:{color:'#c9b7ae',part:'gate',dir:true,about:'passes power in its direction with full strength after a delay, data 1 to 4 tenths'},
  and:{color:'#7fa3b8',part:'gate',dir:true,about:'gives power forward only when both sides have power (AND)'},
  observer:{color:'#6b7075',part:'gate',dir:true,solid:true,about:'gives a short pulse behind it when the block in front changes'},
  lamp:{color:'#c78a3e',part:'use',solid:true,about:'shines while it has power'},
  piston:{color:'#b89a68',part:'use',dir:true,solid:true,about:'pushes up to 12 blocks while it has power'},
  sticky:{color:'#8fb06a',part:'use',dir:true,solid:true,about:'a piston that also pulls the block back'},
  door:{color:'#94632f',part:'use',solid:true,use:true,about:'opens with power or by hand'},
  note:{color:'#8a4f7d',part:'use',solid:true,use:true,about:'plays a tone when power arrives, data is the pitch 0 to 24'},
  motor:{color:'#5f6b76',part:'use',dir:true,solid:true,about:'turns everything that is attached to its front while it has power'},
  fan:{color:'#a9c4cf',part:'use',dir:true,solid:true,about:'blows people and balls away while it has power'},
  belt:{color:'#4a4f55',part:'use',dir:true,solid:true,about:'moves whatever stands on it while it has power'},
  launcher:{color:'#73675c',part:'use',dir:true,solid:true,about:'shoots a foam ball when power arrives'},
  rocket:{color:'#d14b62',part:'use',about:'a firework, flies up when power arrives'},
  spring:{color:'#6fbf73',part:'free',solid:true,about:'throws up whoever steps on it'},
  // Numbers. A wire carries 0 to 15 and loses one with every step, these parts work with the number itself.
  dial:{color:'#4a5a6a',part:'source',use:true,about:'gives a number from 0 to 15, using it adds one, data is the number'},
  compare:{color:'#8d7fb8',part:'gate',dir:true,about:'gives power forward when the number behind it is at least data (IF)'},
  counter:{color:'#3e6f5a',part:'gate',dir:true,solid:true,use:true,about:'counts pulses from any side but its front and shows them, gives power forward from data on, by hand back to 0'},
  toggle:{color:'#a86f4e',part:'gate',dir:true,solid:true,use:true,about:'a memory: every pulse turns it on or off'},
  display:{color:'#1d2a33',part:'use',dir:true,solid:true,about:'shows the number it gets, or a text from a chip next to it'},
  chip:{color:'#234b3f',part:'gate',dir:true,solid:true,use:true,about:'a small computer that runs a program, written at the computer or by the builder'},
  // Useful things.
  chest:{color:'#9a6a35',solid:true,use:true,dir:true,about:'a box with a lid for things and blocks'},
  sign:{color:'#c79a63',use:true,dir:true,about:'a board with words on it'},
  // Things that grow or only decorate.
  sapling:{color:'#5fae4e',plant:true,about:'grows into a tree after some minutes'},
  flower:{color:'#e86a92',plant:true},torchlight:{color:'#ffb347',glow:true,about:'a small standing light'},
  ladder:{color:'#a87b48',climb:true,about:'lets people climb up'},head:{color:'#c9ad7c',solid:true,hidden:true}
}
extendCatalogue(kinds)
export const palette=Object.keys(kinds).filter(k=>!kinds[k].hidden)
export const buildings=palette.filter(k=>!kinds[k].part&&!kinds[k].plant&&!kinds[k].climb&&k!=='torchlight')
export const powered=palette.filter(k=>kinds[k].part)
export const key=(x,y,z)=>x+','+y+','+z
// Keep numeric lookups distinct across the full diameter, including neighbours.
// Outlying requests must never address an in-bounds cell on another row or floor.
const half=2**Math.ceil(Math.log2(land.edge/B+2)),stride=2*half
const number=(x,y,z)=>x>=-half&&x<half&&z>=-half&&z<half?
  x+half+(z+half+y*stride)*stride:key(x,y,z)
export const spot=k=>k.split(',').map(Number)
export const cellOf=p=>[Math.floor(p.x/B),Math.floor((p.y||0)/B+1e-6),Math.floor(p.z/B)]
export const middle=(x,y,z)=>({x:(x+.5)*B,y:(y+.5)*B,z:(z+.5)*B})

// Fast lookups live beside the state, so a save stays plain data.
const memory=new WeakMap()
// The open windows empty this list with every packet. With no window it only grows, so
// a reader that works every step takes the keys since its own last look instead.
class Changes extends Set{
  unread=new Map()
  add(k){for(const list of this.unread.values())list.add(k);return super.add(k)}
  take(reader){
    const list=this.unread.get(reader)
    if(list&&!list.size)return list
    this.unread.set(reader,new Set())
    return list||new Set(this)
  }
}
export function index(s){
  let m=memory.get(s)
  if(!m||m.cells!==s.grid.cells){
    bindTypes(s)
    m={cells:s.grid.cells,map:new Map(),parts:new Set(),changed:new Changes(),dirty:true,falling:new Set(),growing:new Set(),seen:new Set(),all:true}
    for(const [k,c] of Object.entries(s.grid.cells)){const [x,y,z]=spot(k);note(m,k,x,y,z,c)}
    memory.set(s,m)
  }
  return m
}
function note(m,k,x,y,z,c){
  const n=number(x,y,z)
  if(c)m.map.set(n,c);else m.map.delete(n)
  if(c&&kinds[c[0]]?.part)m.parts.add(k);else m.parts.delete(k)
  if(c&&kinds[c[0]]?.falls)m.falling.add(k)
  if(c?.[0]==='sapling')m.growing.add(k);else m.growing.delete(k)
}
export const freshGrid=()=>({cells:{},makes:[],spin:{},shots:[],darts:[],stores:{},notes:{},code:{}})
export const cell=(s,x,y,z)=>index(s).map.get(number(x,y,z))
const recorders=new WeakMap()
export function recordCells(s,work,references=false){
  const before=new Map(),cells=s.grid.cells
  recorders.set(s,{before,references})
  let result
  try{result=work()}finally{recorders.delete(s)}
  if(cells!==s.grid.cells)for(const k in cells)before.set(k,cells[k])
  return {result,before}
}
export function put(s,x,y,z,c){
  const m=index(s),k=key(x,y,z)
  const log=recorders.get(s);if(log&&!log.before.has(k))log.before.set(k,(log.references?s.grid.cells[k]:s.grid.cells[k]?.slice())||null)
  if(c)s.grid.cells[k]=c;else delete s.grid.cells[k]
  note(m,k,x,y,z,c);m.changed.add(k);m.seen.add(k);m.dirty=true
  for(const [dx,dy,dz] of dirs)if(kinds[cell(s,x+dx,y+dy,z+dz)?.[0]]?.falls)m.falling.add(key(x+dx,y+dy,z+dz))
}
// A state change such as a lamp going on. It is redrawn, but it is not a new block.
export function touch(s,k){const m=index(s);m.changed.add(k);m.dirty=true}
export const count=s=>index(s).map.size

// Land where nothing may be placed: the Egg, its terrace, the pond, trees and finished pieces.
export function reserved(s,x,z){
  const px=(x+.5)*B,pz=(z+.5)*B,r=Math.hypot(px,pz)
  if(onArena(s,px,pz,B/2))return 'the arena'
  if(r>land.edge-1)return 'the end of the land'
  if(r<land.shell+.6)return 'the Egg'
  if(pz>6&&pz<land.gate+1&&Math.abs(px)<2.4)return 'the terrace'
  for(const pond of ponds)if(Math.hypot(px-pond.x,pz-pond.z)<pond.r+.2)return 'the pond'
  if(Math.abs(px-pitch.x)<pitch.rx+1&&Math.abs(pz-pitch.z)<pitch.rz+.6)return 'the football pitch'
  if(Math.hypot(px-campfire.x,pz-campfire.z)<1)return 'the campfire'
  if(boardSpots.some(b=>b.id!=='wall'&&Math.hypot(px-b.x,pz-b.z)<2.6))return 'the garden board'
  for(const i of nearbyTrees(px,pz))if(!treeHidden(s,i)&&Math.hypot(px-trees[i].x,pz-trees[i].z)<.7)return 'a tree'
  if(s.world.some(w=>Math.hypot(px-lots[w.lot].x,pz-lots[w.lot].z)<5.4))return 'a finished piece'
  return ''
}
const open=c=>c[4]||c[2]&&(c[0]==='door'||kinds[c[0]]?.form==='gate'||kinds[c[0]]?.form==='trapdoor')
export const isSolid=c=>!!c&&!!kinds[c[0]]?.solid&&!open(c)
// Finished pieces from the rug stand on their lots in bigger blocks. They are solid as well.
const pieces=new WeakMap()
function pieceAt(s,x,y,z){
  if(!s.world?.length)return false
  let list=pieces.get(s)
  if(!list||list.mark!==s.world.length+'/'+s.world.at(-1)?.id){
    list=s.world.map(w=>({t:lots[w.lot],set:new Set(w.cells.map(c=>c[0]+c[2]*10+c[1]*100)),tall:Math.max(...w.cells.map(c=>c[1]))+1}))
    // A full valley can contain hundreds of models. Query only the current 8 m tile.
    const bins=new Map()
    for(const piece of list){
      const {x,z}=piece.t
      for(let i=Math.floor((x-5.4)/8);i<=Math.floor((x+5.4)/8);i++)
        for(let j=Math.floor((z-5.4)/8);j<=Math.floor((z+5.4)/8);j++){
          const key=i*64+j
          if(!bins.has(key))bins.set(key,[])
          bins.get(key).push(piece)
        }
    }
    list=bins
    list.mark=s.world.length+'/'+s.world.at(-1)?.id;pieces.set(s,list)
  }
  const unit=plot.size*plot.far,half=(plot.cells-1)/2
  const nearby=list.get(Math.floor(x/8)*64+Math.floor(z/8))
  if(!nearby)return false
  for(const {t,set,tall} of nearby){
    const dx=x-t.x,dz=z-t.z
    if(Math.abs(dx)>5.4||Math.abs(dz)>5.4||y>tall*unit)continue
    const a=t.yaw+Math.PI,c=Math.cos(a),q=Math.sin(a),i=Math.round((dx*c-dz*q)/unit+half),j=Math.round((dx*q+dz*c)/unit+half)
    if(i>=0&&i<10&&j>=0&&j<10&&set.has(i+j*10+Math.floor(y/unit)*100))return unit
  }
  return false
}
function blockAt(s,x,y,z){
  const i=Math.floor(x/B),j=Math.floor(y/B),k=Math.floor(z/B),c=s.grid?cell(s,i,j,k):s.blocks?.[key(i,j,k)]
  if(isSolid(c)&&section(kinds[c[0]],c[1],x/B-i,z/B-k,y/B-j))return c[0]
  return pieceAt(s,x,y,z)?'blocks':''
}
export const solidAt=(s,x,y,z)=>y<0||!!blockAt(s,x,y,z)||!!formAt(s,x,y,z)
const obstacleName=hit=>['door','gate','trapdoor'].includes(kinds[hit]?.form)||hit==='door'?kinds[hit].name||hit:'blocks'
export function solidObstacle(s,x,y,z){
  if(y<0)return 'floor'
  const hit=blockAt(s,x,y,z)
  return hit?obstacleName(hit):formAt(s,x,y,z)?'blocks':''
}
export function surfaceBelow(s,x,y,z){
  if(y<=0)return null
  const c=cell(s,Math.floor(x/B),Math.floor((y-.001)/B),Math.floor(z/B))
  return isSolid(c)?kinds[c[0]]:null
}
const ring=[[-.2,-.2],[.2,-.2],[-.2,.2],[.2,.2],[0,0]]
// The highest surface a body at this height can stand on, one block up at most.
export function floorAt(s,x,z,y,thin){
  const shapes=!!s.forms?.length
  let best=shapes?thin?topAt(s,x,z,y):Math.max(topAt(s,x,z,y),...[[.16,0],[-.16,0],[0,.16],[0,-.16]].map(([a,b])=>topAt(s,x+a,z+b,y))):0
  if(!index(s).map.size&&!s.world.length)return best
  for(const [dx,dz] of ring){
    const i=Math.floor((x+dx)/B),j=Math.floor((z+dz)/B)
    for(let k=Math.min(TOP-1,Math.floor((y+B+.05)/B));k>=0&&(k+1)*B>best;k--){
      const c=cell(s,i,k,j)
      if(!isSolid(c))continue
      const h=section(kinds[c[0]],c[1],(x+dx)/B-i,(z+dz)/B-j,(y+B+.05)/B-k,true)
      if(h&&(k+h)*B<=y+B+.05){best=Math.max(best,(k+h)*B);break}
    }
    const unit=plot.size*plot.far
    for(let k=Math.floor((y+.3)/unit);k>0&&k*unit>best;k--)if(pieceAt(s,x+dx,(k-.5)*unit,z+dz)){best=k*unit;break}
  }
  return best
}
// True when a standing body does not fit here, after stepping up onto the floor it would get.
export const noRoom=(s,x,z,y)=>!!roomBlocker(s,x,z,y)
export function roomBlocker(s,x,z,y){
  const shapes=!!formsNear(s,x,z).length
  if(!index(s).map.size&&!s.world.length&&!shapes)return ''
  const base=Math.max(y,floorAt(s,x,z,y))
  if(shapes&&[.34,.8,1.2,1.52].some(up=>formAt(s,x,base+up,z,.19)))return 'blocks'
  for(const [dx,dz] of ring)for(const up of [.1,.55,1.05,1.55]){
    if(base+up<0)return 'floor'
    const hit=blockAt(s,x+dx,base+up,z+dz)
    if(hit)return obstacleName(hit)
  }
  return ''
}
export const onLadder=(s,p)=>{const [x,y,z]=cellOf(p);return !!(kinds[cell(s,x,y,z)?.[0]]?.climb||kinds[cell(s,x,y+1,z)?.[0]]?.climb)}

// Checks one placement and explains a refusal in words a resident can use.
// Corners and edges hold a block too. `held` is for a design that was checked as a whole before.
const around=[];for(let x=-1;x<2;x++)for(let y=-1;y<2;y++)for(let z=-1;z<2;z++)if(x||y||z)around.push([x,y,z])
export const cellLock=(s,who,x,y,z)=>s.locks?denied(s,who,{lo:[x*B,y*B,z*B],hi:[(x+1)*B,(y+1)*B,(z+1)*B]}):''
export function canPlace(s,x,y,z,kind,held,replacing=false,lookup=(a,b,c)=>cell(s,a,b,c)){
  const lock=cellLock(s,'You',x,y,z);if(lock)return lock
  if(![x,y,z].every(Number.isInteger))return 'Use whole numbers.'
  kind=resolveBlock(s,kind)||kind
  if(!Object.hasOwn(kinds,kind)||kinds[kind].hidden||kinds[kind].version&&!Object.hasOwn(s.grid.types||{},kind))return 'There is no block called '+kind+'.'
  if(y<0||y>=TOP)return 'That is too '+(y<0?'low.':'high.')
  const where=reserved(s,x,z);if(where==='the arena')return arenaSpace(s)
  if(where)return 'Nothing can stand on '+where+'.'
  if(!replacing&&cell(s,x,y,z))return 'There is already '+blockLabel(cell(s,x,y,z)[0])+' there.'
  if(y>0&&!held&&!around.some(([a,b,c])=>lookup(x+a,y+b,z+c))&&!formAt(s,(x+.5)*B,(y+.5)*B,(z+.5)*B,.3))return 'It would float. Touch another block.'
  const k=kinds[kind]
  if((['wire','plate','repeater','and','torch','rocket','torchlight','dial','compare'].includes(kind)||k.plant)&&y>0&&!isSolid(lookup(x,y-1,z))&&!formAt(s,(x+.5)*B,y*B-.06,(z+.5)*B,.05))return kind+' needs a block under it.'
  if(k.solid){
    const q=middle(x,y,z)
    for(const [n,p] of Object.entries(s.people))if(!p.away&&Math.abs(p.x-q.x)<B/2+.2&&Math.abs(p.z-q.z)<B/2+.2&&p.y<q.y+B/2-.02&&p.y+1.7>q.y-B/2)return n==='You'?'You are standing there.':n+' is standing there.'
  }
  return ''
}
export function place(s,x,y,z,kind,dir=0,data=0,held=false){
  kind=resolveBlock(s,kind)||kind
  const why=canPlace(s,x,y,z,kind,held)
  if(why)return why
  put(s,x,y,z,[kind,kinds[kind].dir||kind==='lever'?Math.max(0,Math.min(5,dir|0)):0,kind==='torch'||kind==='battery'?1:0,data|0])
  const def=kinds[kind]
  if(def.chip){
    const id=key(x,y,z)
    ;(s.grid.code??={})[id]={name:def.name,src:def.chip,by:def.by,log:[],error:'',in:[0,0,0,0,0,0],restart:true}
    s.heavy=(s.heavy||0)+1
  }
  if(kind==='sapling')s.grid.cells[key(x,y,z)][3]=Math.round(s.time)
  if(kind==='dial')s.grid.cells[key(x,y,z)][2]=Math.max(0,Math.min(15,data|0))
  return ''
}
// Ordinary removal may also detach a piston head or a loose part above.
export function digCells(s,x,y,z){
  const c=cell(s,x,y,z),at=[[x,y,z]]
  if(!c)return at
  if(c[0]==='head'){
    const [a,b,d]=dirs[c[1]],q=cell(s,x-a,y-b,z-d)
    if(q&&(q[0]==='piston'||q[0]==='sticky'))at.push([x-a,y-b,z-d])
    return at
  }
  if((c[0]==='piston'||c[0]==='sticky')&&c[2]){
    const [a,b,d]=dirs[c[1]]
    if(cell(s,x+a,y+b,z+d)?.[0]==='head')at.push([x+a,y+b,z+d])
  }
  const up=cell(s,x,y+1,z)
  if(up&&!cellLock(s,'You',x,y+1,z)&&!kinds[up[0]].solid&&!kinds[up[0]].climb)at.push([x,y+1,z])
  return at
}
export function dig(s,x,y,z){
  if(cellLock(s,'You',x,y,z))return null
  const c=cell(s,x,y,z)
  if(!c)return null
  const [, ...extra]=digCells(s,x,y,z)
  if(c[0]==='head'){const [a,b,d]=dirs[c[1]],q=cell(s,x-a,y-b,z-d);for(const at of extra)put(s,...at,null);put(s,x,y,z,null);return q||c}
  if(extra.length&&(c[0]==='piston'||c[0]==='sticky')&&cell(s,...extra[0])?.[0]==='head')put(s,...extra.shift(),null)
  const k=key(x,y,z);delete s.grid.spin[k]
  // A chest that breaks leaves its contents to whoever took it apart.
  const box=s.grid.stores?.[k];if(box){(s.spilled??=[]).push({at:[x,y,z],...box});delete s.grid.stores[k]}
  delete s.grid.blockSounds?.[k]
  delete s.grid.notes?.[k];if(s.grid.code?.[k]){delete s.grid.code[k];s.heavy++}
  put(s,x,y,z,null)
  // Loose parts on top fall apart with their support.
  for(const at of extra)put(s,...at,null)
  return c
}
// What somebody can do by hand: flip a lever, press a button, open a door, sound a note.
// A door or gate is one leaf, however many blocks it is made of. All touching blocks
// of the same kind and direction swing together.
const swings=c=>c&&(c[0]==='door'||['gate','trapdoor'].includes(kinds[c[0]]?.form))
function swing(s,x,y,z){
  const first=cell(s,x,y,z),to=first[2]?0:1,seen=new Set([key(x,y,z)]),list=[[x,y,z]]
  for(const [a,b,c] of list){
    const q=cell(s,a,b,c);q[2]=to;touch(s,key(a,b,c))
    for(const [i,j,k] of dirs){
      const at=[a+i,b+j,c+k],id=key(...at),o=cell(s,...at)
      if(list.length<64&&!seen.has(id)&&o&&o[0]===first[0]&&o[1]===first[1]){seen.add(id);list.push(at)}
    }
  }
  return to
}
// The nearest closed door or gate, for somebody who finds no way out.
export function closedDoor(s,x,y,z,far=6){
  let best=null
  const X=Math.floor(x/B),Y=Math.floor(y/B),Z=Math.floor(z/B),r=Math.ceil(far/B)
  for(let j=Y;j<Y+4;j++)for(let i=X-r;i<=X+r;i++)for(let k=Z-r;k<=Z+r;k++){
    const c=cell(s,i,j,k)
    if(!swings(c)||kinds[c[0]].form==='trapdoor'||open(c))continue
    const d=Math.hypot((i+.5)*B-x,(k+.5)*B-z)
    if(d<=far&&(!best||d<best.d))best={d,name:kinds[c[0]].version?kinds[c[0]].name:c[0]}
  }
  return best
}
export function press(s,x,y,z){
  const c=cell(s,x,y,z),k=key(x,y,z)
  if(!c)return 'There is nothing to use.'
  const def=kinds[c[0]]
  if(def.version){
    const feel=[def.soft&&'soft',def.warm&&'warm',def.smell&&'smells of '+def.smell,'hardness '+def.hardness+'/10']
    const result=react(s,c,'touched',(...a)=>sound(s,k,...a))
    if(['gate','trapdoor'].includes(def.form))feel.push(swing(s,x,y,z)?'open':'closed')
    if(def.chip){
      const q=s.grid.code?.[k]
      if(q){q.restart=true;feel.push('restarting '+q.name+(q.error?' (last error '+q.error+')':''))}
      else feel.push('program missing')
    }
    if(result||def.chip||['gate','trapdoor'].includes(def.form))touch(s,k)
    return 'Touched '+def.name+' — '+[...feel,result].filter(Boolean).join(', ')+'.'
  }
  if(swings(c))return 'The '+(def.form==='trapdoor'||def.form==='gate'?def.form:'door')+' is '+(swing(s,x,y,z)?'open':'closed')+'.'
  if(c[0]==='lever'){c[2]=c[2]?0:1;touch(s,k);return 'The lever is '+(c[2]?'on':'off')+'.'}
  if(c[0]==='button'){c[2]=1;c[5]=Math.round((s.time+1)*100)/100;touch(s,k);return 'Pressed the button.'}
  if(c[0]==='note'){sound(s,k,'note',c[3]);return 'Played a note.'}
  if(c[0]==='dial'){c[2]=(c[2]+1)%16;touch(s,k);return 'The dial shows '+c[2]+'.'}
  if(c[0]==='counter'){c[5]=0;c[2]=0;touch(s,k);return 'The counter is back at 0.'}
  if(c[0]==='toggle'){c[2]=c[2]?0:1;touch(s,k);return 'It is '+(c[2]?'on':'off')+'.'}
  if(c[0]==='chip'){const q=s.grid.code?.[k];if(!q)return 'This chip has no program yet.';q.restart=true;return 'The program “'+q.name+'” starts again.'+(q.error?' Last error: '+q.error:'')}
  if(c[0]==='chest'){const q=s.grid.stores?.[k];c[2]=1;c[5]=Math.round(s.time+4);touch(s,k);return 'In the chest: '+contents(q)+'.'}
  if(c[0]==='sign')return 'The sign says: “'+(s.grid.notes?.[k]||'nothing')+'”'
  return 'A '+c[0]+' does nothing by hand.'
}
export function sound(s,k,kind,value){
  const [x,y,z]=spot(k),q=middle(x,y,z)
  const patch=s.grid.blockSounds?.[k]
  if(patch&&kind==='note'&&typeof value==='number')value={instrument:'synth',midi:54+value,patch}
  s.grid.shots.push({id:(s.grid.shotId=(s.grid.shotId||0)+1),kind,value,x:q.x,y:q.y,z:q.z,at:Math.round(s.time*100)/100})
  if(s.grid.shots.length>40)s.grid.shots.splice(0,20)
}
// A small text map, layer by layer, so a mind can see what stands on a site.
export const mapLetter=i=>'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+*#@&%$~^'[i]||String.fromCharCode(0x400+i)
export function view(s,ox,oz,w=12,d=12,h=10){
  const rows=[],used=new Set(),letters=Object.create(null)
  for(let y=0;y<h;y++){
    const layer=[]
    for(let z=0;z<d;z++){let t='';for(let x=0;x<w;x++){const c=cell(s,ox+x,y,oz+z);if(c){letters[c[0]]??=mapLetter(used.size);used.add(c[0])}t+=c?letters[c[0]]:'.'}layer.push(t)}
    if(layer.some(t=>/[^.]/.test(t)))rows.push('y='+y+'\n'+layer.map((t,z)=>'z'+String(z).padStart(2)+' '+t).join('\n'))
  }
  return rows.length?rows.join('\n')+'\n'+[...used].map(k=>letters[k]+'='+k).join(' '):''
}

// What lies in a box or a bag, in words.
export const contents=q=>{const list=[...Object.entries(q?.blocks||{}).filter(([,n])=>n>0).map(([k,n])=>n+' '+blockLabel(k)),...(q?.things||[]).map(t=>t.name||t.id)];return list.join(', ')||'nothing'}

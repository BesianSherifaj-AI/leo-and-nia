import {extend,tarn} from './valley.js'
// One floor plan shared by the simulation, the renderer and the resident prompts.
// Metres, Y up. Yaw 0 looks down -Z and positive yaw turns right.
const PI=Math.PI

// Axis-aligned footprints. `top` is the height a loose prop can rest on.
export const solids={
  wardrobe:{x:-4.81,z:-3.68,rx:.29,rz:.64,top:2.13},
  piano:{x:-5.45,z:.9,rx:.33,rz:.8,top:1.02},
  garden:{x:4.3,z:3.4,rx:1.05,rz:.4,top:.52},
  game:{x:.9,z:3.1,rx:.4,rz:.4,top:.76},
  lamp:{x:-5.05,z:-2.75,rx:.17,rz:.17,top:1.9},
  telescope:{x:5.6,z:-.75,rx:.22,rz:.22,top:1.5,round:true},
  computer:{x:-5.92,z:-1.15,rx:.31,rz:.65,top:.76},
  'nia computer':{x:-4,z:1,rx:.31,rz:.65,top:.76},
  fabricator:{x:5.95,z:1.25,rx:.4,rz:.5,top:1.5},
  kitchen:{x:3.2,z:5.2,rx:.6,rz:.28,top:.92},
  chest:{x:-3.4,z:5.3,rx:.4,rz:.25,top:.56}
}
// Free places on top of the furniture, where they are to be seen: the lid of the piano, the desk
// beside the keyboard, the cutting board in the kitchen.
export const tops={
  piano:{x:-5.62,z:.9,rx:.18,rz:.5,top:1.273},
  computer:{x:-5.73,z:-.71,rx:.17,rz:.2,top:.765},
  'nia computer':{x:-3.81,z:1.44,rx:.17,rz:.2,top:.765},
  kitchen:{x:3.175,z:5.2,rx:.17,rz:.21,top:.94},
  game:{x:.9,z:3.1,rx:.28,rz:.28,top:.765}
}
export const surfaces={
  table:{x:3.45,z:1.05,rx:.95,rz:.5,top:.78},
  bench:{x:-3,z:-1.5,rx:.95,rz:.375,top:.5},
  tray:{x:0,z:-3.97,rx:2,rz:.24,top:.72}
}
// What something at this place lies on, in plain words.
const called={piano:'the piano',computer:'the desk by the computer','nia computer':'Nia’s desk',kitchen:'the kitchen counter',game:'the game table',table:'the table',bench:'the bench',tray:'the tray of the big board'}
const under=(b,s)=>Object.entries({...surfaces,...roomTops(s)}).find(([,t])=>Math.abs(b.x-t.x)<=t.rx&&Math.abs(b.z-t.z)<=t.rz&&b.y>t.top&&b.y<t.top+.3)?.[0]
export const liesOn=(b,s)=>called[under(b,s)]||''
// The loose things on one piece of furniture, or null when nothing can lie there.
export const lyingOn=(s,key)=>surfaces[key]||roomTops(s)[key]?
  Object.keys(s.items).filter(id=>!s.items[id].hidden&&!Object.values(s.people).some(p=>[p.held,p.heldLeft,p.belt,p.pocket].includes(id))&&under(s.items[id],s)===key):null
// The places on the floor from where a hand gets to something that lies on furniture.
export function reachFrom(b,s){
  const k=under(b,s),t=roomSolids(s)[k]||surfaces[k],out=[]
  if(t&&k!=='tray')for(const [u,v] of [['x','z'],['z','x']])for(const sign of [-1,1])for(const shift of [0,-.2,.2,-.4,.4,-.55,.55]){
    const q={[u]:t[u]+sign*(t['r'+u]+.31),[v]:b[v]+shift};if(Math.hypot(q.x-b.x,q.z-b.z)<=.78)out.push(q)
  }
  return out
}
export const pots=[[-2.95,-4.95,1.35],[2.95,-4.95,1.6],[2.15,5.75,1.05],[-2.15,5.75,1.2]]

// The construction rug. Ten cells a side, ten high. Finished work is moved to
// the valley outside and drawn at `far` times this size.
export const plot={x:-3.1,z:3.1,cells:10,size:.24,far:3.1}
plot.half=plot.cells*plot.size/2

export const hoop={x:4.95,y:2.35,z:-3.05,r:.27}
const shot=(d,side)=>{
  const l=Math.hypot(hoop.x,hoop.z),ux=-hoop.x/l,uz=-hoop.z/l
  return {x:hoop.x+ux*d-uz*side,z:hoop.z+uz*d+ux*side}
}

const at=(x,z,yaw)=>({x,z,yaw})
const facing=(p,t)=>({...p,yaw:Math.atan2(t.x-p.x,p.z-t.z)})
// Free standing spots for each activity, best one first.
export const stations={
  wardrobe:[at(-3.94,-3.68,-PI/2)],
  piano:[at(-4.78,.9,-PI/2)],
  garden:[at(3.58,2.68,PI),at(4.06,2.68,PI),at(4.54,2.68,PI),at(5.02,2.68,PI)],
  game:[at(.17,3.1,PI/2),at(1.63,3.1,-PI/2)],
  lamp:[at(-4.55,-2.75,-PI/2),at(-5.05,-2.2,0)],
  telescope:[at(5.02,-.75,PI/2)],
  computer:[at(-5.22,-1.15,-PI/2)],
  'nia computer':[at(-3.30,1,-PI/2)],
  fabricator:[at(5.12,1.25,PI/2)],
  kitchen:[at(3.2,4.56,PI)],
  chest:[at(-3.4,4.72,PI)],
  hoop:[shot(2.7,0),shot(2.7,.62),shot(2.7,-.62)].map(p=>facing(p,hoop)),
  gallery:[facing(at(-2.75,-3.05),{x:-4.3,z:-5.4}),facing(at(2.75,-3.0),{x:4.3,z:-5.4})],
  stage:[at(-.55,1.15,PI),at(.75,1.15,PI),at(-1.7,.6,PI)]
}
const niaDesk='nia computer',deskLayouts=new WeakMap(),baseLayout={solids,tops,stations}
function deskLayout(s){
  const layout=s?.pcs?.nia?.layout
  if(!layout||!layout.blocked&&layout.x===solids[niaDesk].x&&layout.z===solids[niaDesk].z)return baseLayout
  let planned=deskLayouts.get(layout)
  if(planned)return planned
  planned={solids:{...solids},tops:{...tops},stations:{...stations}}
  if(layout.blocked){for(const group of Object.values(planned))delete group[niaDesk]}
  else{
    const x=layout.x-solids[niaDesk].x,z=layout.z-solids[niaDesk].z
    const moved=q=>({...q,x:q.x+x,z:q.z+z})
    planned.solids[niaDesk]=moved(solids[niaDesk]);planned.tops[niaDesk]=moved(tops[niaDesk]);planned.stations[niaDesk]=stations[niaDesk].map(moved)
  }
  deskLayouts.set(layout,planned)
  return planned
}
export const roomSolids=s=>s?.pcs?.nia?.layout?deskLayout(s).solids:solids
export const roomTops=s=>s?.pcs?.nia?.layout?deskLayout(s).tops:tops
export const roomStations=s=>s?.pcs?.nia?.layout?deskLayout(s).stations:stations
const floorObjects=new WeakMap()
export function roomFurniture(s){
  const layout=roomSolids(s)
  if(!floorObjects.has(layout))floorObjects.set(layout,Object.values({...layout,...surfaces}))
  return floorObjects.get(layout)
}
export const gallerySlots=[-2.36,2.36,-2.54,2.54,-2.72,2.72].map(a=>({a,x:6.72*Math.sin(a),z:6.72*Math.cos(a),y:1.78}))

// Homes used when a prop has rolled somewhere nobody can reach.
export const homes={apple:[3.1,.822,.85],orange:[2.88,.825,1.2],block:[4.02,.93,1.08],ball:[2.4,.12,-2.2],
  pen:[-.4,.728,-3.95],eraser:[.02,.74,-3.95],spray:[.43,.82,-3.95],cube:[-1.2,.26,-2.2]}

// Places outside for finished work. Three rings around the open land.
export const lots=[]
for(const [r,n,skew] of [[31,13,.24],[42,18,.18],[53,22,.14]])for(let i=0;i<n;i++){
  const a=skew+i*(2*PI-2*skew)/(n-1)
  lots.push({x:r*Math.sin(a),z:r*Math.cos(a),yaw:a})
}

// ---------- The open land ----------
// Everything outside stands on one flat level with the Egg's floor. The land ends at `edge`.
export const land={edge:130,shell:7.35,inner:6.77,gate:11,rail:1.55}
export const pitch={x:0,z:20,rx:7.5,rz:5,goal:1.6,bar:1.75}
// The second board stands on the terrace. Each board has its own pose, `yaw` 0 faces +Z.
export const boardSpots=[{id:'wall',name:'big board',x:0,z:-4.1,yaw:0},{id:'garden',name:'garden board',x:-6.2,z:11.4,yaw:-.62}]
export const pond={x:17,z:8,r:4.2}
export const ponds=[pond,tarn]
export const campfire={x:-12.6,z:16.4}
export const makers={x:-19,z:4,half:8}
export const stageRing={x:0,z:9.18,radius:1.18}
export const landmarks={
  tarn:{x:tarn.x,z:tarn.z,near:tarn.r+.6,about:'pond by the olive grove'},
  stage:{x:stageRing.x,z:stageRing.z,near:.35,about:'performance circle on the terrace just outside the door'},
  door:{x:0,z:6.9,near:.5,about:'the way in and out of the Egg'},terrace:{x:0,z:10.2,near:.7,about:'wooden deck in front of the door'},
  pitch:{x:pitch.x,z:pitch.z,near:1.2,about:'football pitch with two goals'},'red goal':{x:pitch.x-pitch.rx,z:pitch.z,near:1.1,about:'goal on the west side'},'blue goal':{x:pitch.x+pitch.rx,z:pitch.z,near:1.1,about:'goal on the east side'},
  pond:{x:pond.x,z:pond.z,near:pond.r+.6,about:'small pond'},campfire:{x:campfire.x,z:campfire.z,near:1.5,about:'fire pit to sit around'},
  field:{x:makers.x,z:makers.z,near:1.2,about:'open field for building with blocks'},quarry:{x:20,z:-11,near:2.6,about:'rocks with stone, sand and power dust'},
  hilltop:{x:-6,z:-24,near:1.5,about:'quiet spot behind the Egg'}
}
// Trees are part of the floor plan, because nobody can walk through one.
export const trees=[]
{
  let seed=90121
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  const free=(x,z)=>!(Math.abs(x)<3.6&&z>0&&z<58)&&!(Math.abs(x-pitch.x)<pitch.rx+2.4&&Math.abs(z-pitch.z)<pitch.rz+2.4)&&Math.hypot(x-pond.x,z-pond.z)>pond.r+1.6&&
    !(Math.abs(x-makers.x)<makers.half+2&&Math.abs(z-makers.z)<makers.half+2)&&lots.every(l=>Math.hypot(l.x-x,l.z-z)>6.4)&&[25,36.5,47.5].every(r=>Math.abs(Math.hypot(x,z)-r)>1.7)&&
    Object.values(landmarks).every(l=>Math.hypot(l.x-x,l.z-z)>3)&&boardSpots.every(b=>Math.hypot(b.x-x,b.z-z)>4)
  for(let i=0;i<2600&&trees.length<170;i++){
    const a=rand()*2*PI,r=9.8+Math.sqrt(rand())*50,x=r*Math.sin(a),z=r*Math.cos(a)
    if(free(x,z)&&trees.every(t=>Math.hypot(t.x-x,t.z-z)>2.3))trees.push({x,z,h:1.7+rand()*2+(r>30?1:0),k:rand()})
  }
}
extend(lots,trees)
export {tarn}
export const surveySpan=2*(land.edge+2)
// Only new worlds and the first migration candidate use these coordinates.
export const arenaSite={x:-11.5,z:-13,near:1.2,about:'outdoor sports arena, mat and games table'}
export const arenaRadius=9.8,arenaClear=arenaRadius+1.5
// A snapshot that has not been upgraded yet must never show a provisional arena.
export const siteOf=s=>s.arenaSite||null
const marks=new WeakMap()
export function worldLandmarks(s){
  const site=siteOf(s)
  if(!site)return landmarks
  if(!marks.has(site))marks.set(site,{...landmarks,arena:{...arenaSite,...site}})
  return marks.get(site)
}
export function courtPoint(site,x,z){
  const c=Math.cos(site.yaw||0),d=Math.sin(site.yaw||0)
  return {x:site.x+c*x+d*z,z:site.z-d*x+c*z}
}
export function courtLocal(site,p){
  const c=Math.cos(site.yaw||0),d=Math.sin(site.yaw||0),x=p.x-site.x,z=p.z-site.z
  return {x:c*x-d*z,z:d*x+c*z}
}
export function onArena(s,x,z,rx=0,rz=rx){
  const a=s.arenaSite
  if(!a||Math.abs(x-a.x)>arenaClear+rx||Math.abs(z-a.z)>arenaClear+rz)return false
  return Math.max(0,Math.abs(x-a.x)-rx)**2+Math.max(0,Math.abs(z-a.z)-rz)**2<=arenaClear**2
}
export function cutsArena(s,{lo,hi}){
  return onArena(s,(lo[0]+hi[0])/2,(lo[2]+hi[2])/2,(hi[0]-lo[0])/2,(hi[2]-lo[2])/2)
}
// The tractor includes a hinged trailer. Leave its full swing clear.
export const bigExtent=t=>t.vehicle==='tractor'?5.4:t.vehicle?t.big/Math.SQRT2:t.big/2
export function arenaObject(s){
  return s.arenaSite&&{...s.arenaSite,id:'arena',name:'Arena',y:0,big:2*arenaRadius}
}
// Only the view and collisions exclude trees. The original IDs and felling log survive moves.
export const treeHidden=(s,i)=>s.grid?.felled?.includes(i)||onArena(s,trees[i].x,trees[i].z,.28)
const masks=new WeakMap(),uncut=[]
export function treeMask(s){
  const f=s.grid?.felled||s.felled||uncut,a=s.arenaSite
  if(!a)return f
  let m=masks.get(a)
  if(!m||m.f!==f||m.n!==f.length||f.some((id,i)=>id!==m.list[i])){
    const list=f.slice()
    const seen=new Set(list)
    for(let i=0;i<trees.length;i++)if(!seen.has(i)&&onArena(s,trees[i].x,trees[i].z,.28)){list.push(i);seen.add(i)}
    masks.set(a,m={f,n:f.length,list})
  }
  return m.list
}
// Navigation tests thousands of positions per route. Only inspect nearby trunks.
const trunks=new Map(),bin=(x,z)=>Math.floor(x)*512+Math.floor(z)
trees.forEach(({x,z},i)=>{
  for(let j=Math.floor(x-.71);j<=Math.floor(x+.71);j++)for(let k=Math.floor(z-.71);k<=Math.floor(z+.71);k++){
    const id=bin(j,k)
    if(!trunks.has(id))trunks.set(id,[])
    trunks.get(id).push(i)
  }
})
const none=[]
export const nearbyTrees=(x,z)=>trunks.get(bin(x,z))||none
export function treeAt(s,x,z){
  const nearby=trunks.get(bin(x,z))
  if(nearby)for(const i of nearby){
    const t=trees[i]
    if(Math.abs(t.x-x)<.42&&Math.abs(t.z-z)<.42&&!treeHidden(s,i))return true
  }
  return false
}
export const inside=p=>Math.hypot(p.x,p.z)<land.inner+.3&&!(p.z>6.9)

export const seeds=['carrot','potato','tomato','onion','corn','basil','pumpkin','strawberry','sunflower','tulip','lavender']
// What lies in the kitchen on the first day.
export const larder=()=>({potato:4,carrot:3,onion:2,tomato:3,corn:2,banana:2,bread:2,soup:1,cookie:2,chocolate:2,tea:2,coffee:2,water:4})
export const weathers=['clear','rain','snow','fireflies','aurora']
export const moods=['day','cozy','party','ocean','sunset','stars']
export const dances=['groove','spin','robot','wave','bounce']
export const emotes=['cheer','clap','bow','laugh','think','stretch','facepalm']

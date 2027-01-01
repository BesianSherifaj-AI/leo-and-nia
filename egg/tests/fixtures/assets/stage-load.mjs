// One stage of egg/tests/assets-stage.test.mjs, in a process of its own so that its memory figures are its own.
// usage: node --expose-gc stage-load.mjs <folder with assets.json and the stored meshes> <count> <ticks>
// The game's own placeImported, tick and imported-object view run on the processor. There is no browser and no graphics card:
// the picture decoder and the one shader compile of the view are stand-ins, so its time is not a drawing time.
import {registerHooks} from 'node:module'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {createWorld,upgrade,tick,enqueue} from '../../../web/engine.js'
import {initPhysics} from '../../../web/physics.js'
import {MADE_LIMIT,MADE_TRIANGLES,madeLimit,placeImported} from '../../../web/imports.js'
import {createMadeView} from '../../../web/imports-view.js'
import * as T from '../../../web/vendor/three.module.min.js'

const [folder,count,ticks]=[process.argv[2],+process.argv[3],+process.argv[4]]
const list=JSON.parse(readFileSync(join(folder,'assets.json'),'utf8')).slice(0,count)
// The caps of the game stay as they are, here too. Only a second copy of the placement module, loaded into this test process
// under another name, has larger numbers in those two lines. Nothing is written, and the engine keeps using the first copy.
const lines=['export const MADE_LIMIT=8','export const MADE_TRIANGLES=90000']
const hook=registerHooks({load(url,context,next){
  if(!url.endsWith('?stage-test'))return next(url,context)
  let source=readFileSync(new URL(url.split('?')[0]),'utf8')
  for(const line of lines){
    if(source.split(line).length!==2)throw Error('The cap line changed: '+line)
    source=source.replace(line,line.replace(/=.*/,'=1e9'))
  }
  return {format:'module',shortCircuit:true,source}
}})
const lifted=await import('../../../web/imports.js?stage-test')
hook.deregister()

const memory=()=>{gc();gc();const m=process.memoryUsage();return {rss:m.rss,heap:m.heapUsed,buffers:m.arrayBuffers}}
function timed(s,each){
  const ms=[]
  for(let i=-180;i<ticks;i++){each?.(i);const t=performance.now();tick(s,1/60);if(i>=0)ms.push(performance.now()-t)}
  ms.sort((a,b)=>a-b)
  return {median:ms[ms.length>>1],p95:ms[Math.floor(ms.length*.95)],max:ms.at(-1),mean:ms.reduce((a,b)=>a+b,0)/ms.length}
}
const s=upgrade(createWorld()),physics=await initPhysics(s),leo=s.people.Leo
Object.assign(leo,{x:-.6,y:0,z:1.75,yaw:0});Object.assign(s.people.Nia,{x:1.6,y:0,z:.8,yaw:0})
const home={x:leo.x,y:leo.y,z:leo.z}
timed(s)
const before=memory(),empty=timed(s)

// Real sizes, each on the first free spot of a fixed raster on the land; the game's own placement refuses the others.
// A resident places within 2.4 m, so Leo is set beside each spot and put back afterwards.
const spots=[];for(let z=14;z<60;z+=3)for(let x=-45;x<=45;x+=3)spots.push([x,z])
let held=0,stop='',refusedSpots=0,placeMs=0
for(const asset of list){
  let placed
  while(spots.length&&!placed?.ok){
    const [x,z]=spots.shift()
    Object.assign(leo,{x:x+2,y:0,z})
    const t=performance.now()
    if(!stop){const r=placeImported(s,'Leo',asset,{place:[x,0,z]});if(r.ok){held++;placed=r;placeMs+=performance.now()-t;continue}
      if(/^The room holds up to/.test(r.text))stop=r.text}
    placed=lifted.placeImported(s,'Leo',asset,{place:[x,0,z]})
    if(!placed.ok){refusedSpots++;continue}
    placeMs+=performance.now()-t
  }
  if(!placed?.ok)throw Error(asset.name+': '+(placed?.text||'no spot left'))
}
Object.assign(leo,home)
const idle=timed(s),after=memory()
// Leo walks to and fro on the land among the objects.
const goals=[{x:-20,z:22},{x:20,z:22}];let turn=0
Object.assign(leo,{x:-20,y:0,z:20})
const from={...leo};let walked=0
const walking=timed(s,()=>{walked+=Math.hypot(leo.x-from.x,leo.z-from.z);from.x=leo.x;from.z=leo.z
  if(!leo.action&&!leo.queue.length)enqueue(s,'Leo',[{op:'go',to:goals[++turn%2],near:.6}])})

// What the page would build for them: the real view, with stand-ins for the compile call and the picture decoder.
globalThis.fetch=async url=>new Response(readFileSync(join(folder,url.split('/').at(-1))))
let pictures=0
globalThis.createImageBitmap=async(blob,o)=>{pictures++;return {width:o.resizeWidth,height:o.resizeHeight,close(){}}}
const scene=new T.Scene(),view=createMadeView({compile(){}},scene,scene,{}),t0=performance.now()
for(const t of s.things)if(t.made)view.make(t)
const wanted=s.things.filter(t=>t.made).length
const meshes=()=>{const l=[];scene.traverse(o=>{if(o.isMesh)l.push(o)});return l}
while(meshes().length<wanted&&performance.now()-t0<60000)await new Promise(r=>setTimeout(r,1))
const viewMs=performance.now()-t0,drawn=meshes(),maps=new Set(drawn.map(m=>m.material.map)),shapes=new Set(drawn.map(m=>m.geometry))
const afterView=memory()
let geometryBytes=0,triangles=0,textureBytes=0
for(const g of shapes)for(const a of Object.values(g.attributes))geometryBytes+=a.array.byteLength
for(const m of drawn)triangles+=m.geometry.attributes.position.count/3
for(const m of maps)for(let w=m.image.width,h=m.image.height;;w=Math.max(1,w>>1),h=Math.max(1,h>>1)){textureBytes+=4*w*h;if(w===1&&h===1)break}
console.log(JSON.stringify({count,caps:[MADE_LIMIT,MADE_TRIANGLES],heldWithGameCaps:held,stoppedBy:stop,overGameCaps:madeLimit(s.things),
  placed:wanted,settled:s.things.every(t=>!t.made||Number.isFinite(s.items[t.id].y)&&Math.abs(s.items[t.id].y-s.items[t.id].half[1])<.02),
  longestSides:s.things.filter(t=>t.made).map(t=>t.madeSize),refusedSpots,placeMs,tickEmpty:empty,tickIdle:idle,tickWalking:walking,walked,
  saveBytes:JSON.stringify(s).length,meshes:drawn.length,pictures,textures:maps.size,triangles,geometryBytes,textureBytes,viewMs,memory:{before,after,afterView}}))
view.dispose();physics.dispose();process.exit(0)

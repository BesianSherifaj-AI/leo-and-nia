import {checkAssembly,isMachine} from './circuits.js'
export {isMachine}
// Legacy gadget dimensions are in tenths of the outer box. Assemblies use metres.
// A design is plain data in a ten by ten by ten box. x left to right, y up, z front (0) to back.
export const kit=['gear', 'propeller', 'tyre', 'rim', 'spring', 'pipe', 'elbow', 'seat', 'wing', 'fin', 'antenna', 'dish', 'lens', 'screen', 'button', 'lever', 'handle', 'engine', 'exhaust', 'tank', 'grille', 'bolt', 'chain', 'hook', 'bell', 'bulb', 'horn', 'mask', 'crystal', 'sail']
export const shapes=['box','ball','tube','cone','wheel','ring',...kit]
export const motions=['still','spin','roll','swing','bob','blink']
export const powers=['fly','foam','bubbles','confetti','water','firework','light','motor','tone','jump']
export const sizes={hand:.34,table:.62,big:1.5,ride:2.4}
const num=(v,a,b,d)=>Number.isFinite(Number(v))?Math.max(a,Math.min(b,Number(v))):d
const text=(v,n)=>String(v??'').replace(/\s+/g,' ').trim().slice(0,n)
export const thingSize=t=>t.madeSize||t.printSpan||sizes[t.size]||.34
export function checkThing(t,shelf={}){
  // Both make and the printer pass through here. A saved custom part can
  // survive copying or renaming even when the original thing ID does not.
  if(t?.indicatorPart||t?.indicatorKit)throw Error('Cannot copy counted indicator parts. Print only the case.')
  if(isMachine(t)){
    const {parts,links}=checkAssembly(t,shelf)
    if(parts.some(p=>shelf[p.ref]?.data?.indicatorStock))throw Error('Cannot build from a copy. Assemble counted indicator parts at the Egg chest.')
    if(!parts.length)throw Error('An assembly needs at least one part.')
    if(String(t.name??'').length>40)throw Error('Assembly name has '+t.name.length+' characters. Limit 40.')
    return {v:2,ref:text(t.ref,48),name:text(t.name,40)||'Assembly',what:text(t.what,90),size:t.size??'table',parts,links,does:[]}
  }
  if(!t||!Array.isArray(t.parts)||!t.parts.length||t.parts.length>40)throw Error('A gadget has one to 40 parts.')
  const triple=(v,a,b,d)=>[0,1,2].map(i=>Math.round(num(v?.[i],a,b,d)*100)/100)
  const parts=t.parts.map(q=>({name:text(q.name,20),shape:shapes.includes(q.shape)?q.shape:'box',at:triple(q.at,0,10,5),size:triple(q.size,.2,10,2),tilt:triple(q.tilt,-180,180,0),color:/^#[0-9a-f]{6}$/i.test(q.color)?q.color:'#8b949a',
    moves:motions.includes(q.moves)?q.moves:'still',axis:['x','y','z'].includes(q.axis)?q.axis:'y',glow:!!q.glow}))
  const size=sizes[t.size]?t.size:'hand',seat=parts.find(q=>/seat|saddle|chair|platform/i.test(q.name))
  return {name:text(t.name,30)||'Gadget',what:text(t.what,90),size,parts,does:[...new Set((t.does||[]).filter(d=>d==='drive'||powers.includes(d)))].slice(0,4),speed:num(t.speed,1,9,5),tone:Math.round(num(t.tone,0,24,12)),
    // A rider sits on the part called seat, otherwise on top of the middle.
    seat:seat?[(seat.at[0]-5)/10,Math.max(-.2,(seat.at[1]+seat.size[1]/2)/10-.36/sizes[size]),(seat.at[2]-5)/10]:[0,.05,0]}
}

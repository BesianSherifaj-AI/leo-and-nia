import {msg} from './lang.js'
import {onArena} from './places.js'
import {arenaSpace} from './arenaSite.js'
import {isMachine} from './circuits.js'
// Starter designs. The host can drop them into the world, and a resident may take one as the
// base of an own idea. Everything here uses the same parts that the residents have.
import {checkThing} from './things.js'
import {bindTypes,resolveBlock} from './blockkit.js'
import {benchItem,benchName,clampWood,isBenchPiece} from './world/bench.js'
import {addCompass,checkCompass,compassGadgets,isCompassPart} from './world/compass-kit.js'
import {consoleBody,consoleLayout,consolePropName,consoleProps,isConsoleProp} from './world/console-props.js'
import {place,dig,kinds,cell,put,reserved,B,cellOf,TOP,palette} from './grid.js'

const part=(name,shape,at,size,color,more)=>({name,shape,at,size,color,...more})
const wheel=(x,z,r=2)=>part('wheel','wheel',[x,r/2,z],[.8,r,r],'#2b2f36',{moves:'roll',axis:'x'})
export const gadgets={
  'environment meter':{name:'Environment Meter',what:'a handheld meter to bind to a powered lamp',size:'hand',parts:[
    part('case','box',[5,1.05,5],[3.7,1.6,5.6],'#35554f'),
    part('display','box',[5,1.9,5.45],[2.8,.2,2.25],'#acc4b6'),
    part('light sensor','ball',[5,2.03,3.4],[1.55,.85,1.55],'#e8e5cb')]},
  car:{name:'Little Car',what:'drives where you steer it',size:'ride',does:['drive','light'],speed:6,parts:[part('body','box',[5,2.6,5],[4.6,1.6,9],'#c8402f'),part('hood','box',[5,3.7,2.4],[4.2,.8,3],'#d9503e'),part('seat','box',[5,3.7,6],[3,.7,2.4],'#5b3626'),part('back','box',[5,4.9,7.6],[3,2.2,.5],'#5b3626'),part('steering wheel','ring',[5,4.9,3.9],[1.5,1.5,.3],'#2b2f36',{tilt:[25,0,0]}),
    part('left lamp','ball',[3.6,3.1,.5],[.8,.8,.5],'#fff1a8',{glow:true}),part('right lamp','ball',[6.4,3.1,.5],[.8,.8,.5],'#fff1a8',{glow:true}),wheel(2.4,2.1),wheel(7.6,2.1),wheel(2.4,7.9),wheel(7.6,7.9)]},
  'foam blaster':{name:'Foam Blaster',what:'a toy that shoots soft foam balls',size:'hand',does:['foam'],speed:6,parts:[part('body','box',[5,5.6,5.4],[1.8,2.2,5.4],'#e8862e'),part('barrel','tube',[5,5.8,1.7],[1.3,3.6,1.3],'#2f74c9',{tilt:[90,0,0]}),part('tip','ring',[5,5.8,.1],[1.7,1.7,.6],'#f0c02e'),part('grip','box',[5,3.2,6.8],[1.3,3.4,1.5],'#2b3f73',{tilt:[-14,0,0]}),part('tank','ball',[5,7.4,5.8],[1.9,1.6,2.6],'#9fd9b9')]},
  drone:{name:'Buzzy',what:'a small drone that hovers around',size:'table',does:['fly','light'],speed:5,parts:[part('body','ball',[5,5,5],[3.2,2,3.2],'#f4efe4'),part('eye','ball',[5,5,3.4],[1,1,.6],'#2f74c9',{glow:true}),part('arm','box',[5,5.3,5],[8.4,.4,.5],'#8b949a',{tilt:[0,45,0]}),part('arm','box',[5,5.3,5],[8.4,.4,.5],'#8b949a',{tilt:[0,-45,0]}),
    ...[[2,2],[8,2],[2,8],[8,8]].map(([x,z])=>part('rotor','wheel',[x,5.9,z],[2.6,.2,2.6],'#2b2f36',{moves:'spin',axis:'y'}))]},
  'party machine':{name:'Party Machine',what:'throws confetti and plays a tone',size:'table',does:['confetti','tone','motor'],speed:7,tone:19,parts:[part('box','box',[5,2.5,5],[6,5,6],'#7e58b5'),part('funnel','cone',[5,6.8,5],[4,3.6,4],'#f0c02e',{tilt:[180,0,0]}),part('disc','wheel',[5,2.8,1.7],[3.4,3.4,.5],'#e58fb0',{moves:'spin',axis:'z'}),part('lamp','ball',[2.4,5.5,2.4],[1,1,1],'#c8402f',{moves:'blink',glow:true}),part('lamp','ball',[7.6,5.5,2.4],[1,1,1],'#4c9a4f',{moves:'blink',glow:true})]},
  windmill:{name:'Pocket Windmill',what:'its wings turn in the wind',size:'big',does:['motor'],speed:4,parts:[part('tower','cone',[5,3.6,5.4],[4,7.2,4],'#f4efe4'),part('roof','cone',[5,8,5.4],[3,1.8,3],'#a9523f'),part('hub','ball',[5,7,3.4],[1,1,1],'#5b3626'),part('wing','box',[5,7,3.1],[8.6,.9,.2],'#d2a56b',{moves:'spin',axis:'z'}),part('wing','box',[5,7,3],[.9,8.6,.2],'#d2a56b',{moves:'spin',axis:'z'}),part('door','box',[5,1.1,3.3],[1.2,2.2,.3],'#7c5335')]},
  lantern:{name:'Warm Lantern',what:'a light to carry around',size:'hand',does:['light'],speed:3,parts:[part('base','tube',[5,1,5],[4,1,4],'#5b3626'),part('flame','ball',[5,4.4,5],[2.6,4,2.6],'#ffb347',{moves:'bob',glow:true}),part('cap','cone',[5,7.8,5],[4.2,2,4.2],'#5b3626'),part('handle','ring',[5,9.2,5],[2.2,2.2,.4],'#d9a93a')]},
  robot:{name:'Bolt',what:'a little robot that rolls around on its own',size:'table',does:['drive','light','tone'],speed:4,tone:12,parts:[part('body','box',[5,3.8,5],[4,4,3.4],'#8b949a'),part('head','box',[5,7.2,5],[3.2,2.4,3],'#b9c1c7',{moves:'swing',axis:'y'}),part('eye','ball',[4.2,7.4,3.4],[.8,.8,.4],'#2f74c9',{glow:true}),part('eye','ball',[5.8,7.4,3.4],[.8,.8,.4],'#2f74c9',{glow:true}),part('antenna','tube',[5,9,5],[.3,1.6,.3],'#2b2f36'),part('wheel','wheel',[2.6,1,5],[.8,2,2],'#2b2f36',{moves:'roll',axis:'x'}),part('wheel','wheel',[7.4,1,5],[.8,2,2],'#2b2f36',{moves:'roll',axis:'x'})]},
  plane:{name:'Paper Swift',what:'a small plane you can ride',size:'ride',does:['fly','drive','motor'],speed:8,parts:[part('body','tube',[5,3.6,5],[1.9,9.4,1.9],'#f4efe4',{tilt:[90,0,0]}),part('wing','box',[5,4,4.4],[10,.3,2.2],'#2f74c9'),part('tail','box',[5,4.4,9.1],[4.4,.3,1.2],'#2f74c9'),part('fin','box',[5,5.5,9.1],[.3,2,1.2],'#c8402f'),part('seat','box',[5,4.8,5.6],[1.4,.5,1.6],'#5b3626'),part('propeller','box',[5,3.6,.2],[.5,4.4,.2],'#5b3626',{moves:'spin',axis:'z'}),part('wheel','wheel',[3.9,1.2,3],[.4,1.2,1.2],'#2b2f36',{moves:'roll',axis:'x'}),part('wheel','wheel',[6.1,1.2,3],[.4,1.2,1.2],'#2b2f36',{moves:'roll',axis:'x'})]},
  fountain:{name:'Water Fountain',what:msg('When switched on, residents can drink from it and water the garden if the fountain is nearby.').english,size:'big',does:['water','light'],speed:5,parts:[part('basin','tube',[5,1,5],[9,2,9],'#9a9b98'),part('water','tube',[5,1.9,5],[8,.5,8],'#6bb7d6'),part('column','tube',[5,3.6,5],[1.4,4,1.4],'#9a9b98'),part('bowl','cone',[5,5.8,5],[4,1.4,4],'#9a9b98',{tilt:[180,0,0]}),part('drop','ball',[5,7,5],[1.2,1.2,1.2],'#6bb7d6',{moves:'bob',glow:true})]},
  // Bench pieces. 3.53 is the height of the middle of a thing in the hand size: what lies above and below it is measured from there.
  block:{name:'Wooden Block',what:'wood for nails and screws, needs a clamp to work on',size:'hand',benchKind:'wood',parts:[part('wood','box',[5,3.53,5],[8.82,1.76,5.88],'#c79a62')]},
  nail:{name:'Nail',what:'goes into a clamped wooden block',size:'hand',benchKind:'nail',parts:[part('head','tube',[5,3.43,5],[.5,.2,.5],'#8b949a'),part('pin','tube',[5,2.75,5],[.22,1.2,.22],'#8b949a'),part('point','cone',[5,2.11,5],[.22,.2,.22],'#8b949a',{tilt:[180,0,0]})]},
  hammer:{name:'Hammer',what:'drives a nail that stands in a clamped block',size:'hand',benchKind:'hammer',parts:[part('head','tube',[5,3.53,5],[1.1,2.64,1.1],'#4c555c'),part('shaft','tube',[5,3.7,7.95],[.7,5.85,.7],'#a8743f',{tilt:[90,0,0]})]},
  screw:{name:'Screw',what:'goes into a clamped wooden block',size:'hand',benchKind:'screw',parts:[part('head','cone',[5,3.4,5],[.6,.26,.6],'#d9a93a',{tilt:[180,0,0]}),part('thread','tube',[5,2.72,5],[.28,1.14,.28],'#d9a93a'),part('point','cone',[5,2.11,5],[.28,.2,.28],'#d9a93a',{tilt:[180,0,0]})]},
  screwdriver:{name:'Screwdriver',what:'turns a screw that stands in a clamped block',size:'hand',benchKind:'driver',parts:[part('knob','tube',[5,5.7,5],[1,2.7,1],'#c8402f'),part('blade','tube',[5,2.2,5],[.3,4.4,.3],'#8b949a')]},
  ...compassGadgets
}
// Several pieces at once, laid out on one furniture top. Each has its place beside the block, in metres.
export const sets={
  'bench tool set':{name:'Bench Tool Set',what:'a clamped wooden block with nail, hammer, screw and screwdriver, for a table',onTop:true,
    pieces:[['block',0,0],['nail',-.24,.08],['screw',-.24,-.08],['hammer',.26,0],['screwdriver',.5,0]]},
  'console set':{name:'Game Console Set',what:'power supply, console, TV, controller and four leads, for a table',onTop:true,console:true,
    pieces:consoleLayout}
}
export const spawnable={...gadgets,...sets}
// What a click on a table puts on the table instead of beside it.
export const standsOnTop=key=>!!(spawnable[key]?.onTop||spawnable[key]?.benchKind)
for(const g of Object.values(gadgets))for(const q of g.parts)q.tilt??=[0,0,0]

// Working machines and small buildings out of blocks. A row is [x,y,z,kind,facing,data] or a box of them.
const row=(...c)=>[c],line=(x0,x1,y,z,kind,dir,data)=>Array.from({length:x1-x0+1},(_,i)=>[x0+i,y,z,kind,dir,data])
const walls=(w,h,d,kind)=>{const out=[];for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let z=0;z<d;z++)if(!x||!z||x===w-1||z===d-1)out.push([x,y,z,kind]);return out}
const N=0,E=1,S=2,W=3,UP=4
export const machines={
  'lamp and lever':[...row(0,0,0,'lever'),...line(1,3,0,0,'wire'),...row(4,0,0,'lamp')],
  'sensor door':[...line(0,6,0,0,'brick').filter(c=>c[0]!==3),...line(0,6,1,0,'brick').filter(c=>c[0]!==3),...line(0,6,2,0,'brick').filter(c=>c[0]!==3),...row(3,0,0,'door'),...row(3,1,0,'door'),...row(3,2,0,'door'),...line(0,6,3,0,'brick'),...row(3,3,1,'sensor'),...row(3,4,0,'torchlight')],
  'blinking tower':[...row(0,0,0,'clock',0,8),...row(1,0,0,'wire'),...Array.from({length:6},(_,y)=>[2,y,0,y%2?'lamp':'wood']),...Array.from({length:3},(_,i)=>[1,i*2+1,0,'clock',0,6+i*3])].filter(c=>c[0]!==1||c[1]!==0),
  windmill:[...walls(3,7,3,'white'),...row(1,5,3,'motor',S,6),...row(1,5,4,'wood'),...line(-2,0,5,4,'plank'),...line(2,4,5,4,'plank'),...[2,3,4,6,7,8].map(y=>[1,y,4,'plank']),...row(1,6,3,'battery'),...line(0,2,7,1,'red')],
  'foam cannon':[...row(0,0,0,'launcher',N),...row(0,0,1,'repeater',N,1),...row(0,0,2,'button')],
  'block piano':Array.from({length:8},(_,i)=>[i,0,0,'note',0,[0,2,4,5,7,9,11,12][i]]),
  'moving walkway':[...line(0,9,0,0,'belt',E),...line(0,9,0,1,'battery').filter((c,i)=>i%2===0),...line(0,9,0,1,'gray').filter((c,i)=>i%2===1)],
  trampoline:[0,1,2].flatMap(z=>line(0,2,0,z,'spring')),
  'piston gate':[...row(0,0,0,'sticky',E),...row(1,0,0,'stone'),...row(5,0,0,'sticky',W),...row(4,0,0,'stone'),...row(0,0,1,'wire'),...line(1,4,0,1,'wire'),...row(5,0,1,'wire'),...row(3,0,2,'lever')],
  fireworks:[...line(0,4,0,0,'rocket'),...line(0,4,0,1,'wire'),...row(5,0,1,'button')],
  cabin:[...walls(7,4,6,'wood').filter(([x,y,z])=>!(x===3&&z===5&&y<3)&&!((x===1||x===5)&&z===5&&y===2)&&!(z===2&&(x===0||x===6)&&y===2)),...[0,1,2].map(y=>[3,y,5,'door']),[1,2,5,'glass'],[5,2,5,'glass'],[0,2,2,'glass'],[6,2,2,'glass'],
    ...[0,1,2,3,4,5].flatMap(z=>line(0,6,4,z,'red')),...[1,2,3,4].flatMap(z=>line(1,5,5,z,'red')),[1,0,1,'light'],[2,0,6,'button']],
  'look-out tower':[...[0,1,2,3,4,5,6,7].flatMap(y=>[[0,y,0,'wood'],[3,y,0,'wood'],[0,y,3,'wood'],[3,y,3,'wood'],[1,y,0,'plank'],[1,y,-1,'ladder']]),...[0,1,2,3].flatMap(z=>line(0,3,8,z,'plank')).filter(([x,,z])=>!(x===1&&z===-1)),...walls(4,1,4,'plank').map(([x,,z])=>[x,9,z,'plank']).filter(([x,,z])=>!(x===1&&z===0)),[0,10,0,'torchlight'],[3,10,3,'torchlight']]
}
export const machineSize=name=>{const c=machines[name];return [0,2].map(i=>Math.max(...c.map(q=>q[i]))-Math.min(...c.map(q=>q[i]))+1)}
// Puts a machine down with its corner near a spot. Returns the created entry, or a reason.
export function stamp(s,name,at,by='You'){
  const list=machines[name]
  if(!list)return 'There is no machine called '+name+'.'
  const [cx,,cz]=cellOf(at),lx=Math.min(...list.map(c=>c[0])),lz=Math.min(...list.map(c=>c[2])),[w,d]=machineSize(name)
  const fits=(x,z)=>{for(let i=0;i<w;i++)for(let j=0;j<d;j++)if(reserved(s,x+i,z+j)||cell(s,x+i,0,z+j))return false;return !Object.values(s.people).some(p=>{const [a,,b]=cellOf(p);return !p.away&&a>=x-1&&a<=x+w&&b>=z-1&&b<=z+d})}
  let found=null
  for(let r=0;r<28&&!found;r++)for(let i=-r;i<=r&&!found;i++)for(const [x,z] of [[cx+i,cz-r],[cx+i,cz+r],[cx-r,cz+i],[cx+r,cz+i]])if(fits(x,z)){found=[x,z];break}
  if(!found)return 'There is no free ground near that spot.'
  const [ox,oz]=found
  // Low and solid cells go first, so every loose part finds its support.
  for(const [x,y,z,kind,dir=0,data=0] of [...list].sort((a,b)=>a[1]-b[1]||!!kinds[b[3]].solid-!!kinds[a[3]].solid))put(s,ox+x-lx,y,oz+z-lz,[kind,kinds[kind].dir||kind==='lever'?dir:0,kind==='battery'||kind==='torch'?1:0,data])
  const id=(s.grid.makeId=(s.grid.makeId||0)+1),row={id,name:name[0].toUpperCase()+name.slice(1),by,at:Math.round(s.time),x:ox,z:oz,w,d,open:false,done:true,log:[],turn:0,idea:name,ask:null}
  s.grid.makes.push(row);s.heavy++
  return row
}
// A gadget appears at once, without anybody building it.
export function spawnThing(s,design,at,yaw=0,by='You'){
  if(isCompassPart(design))checkCompass(s,design)
  const t=checkThing(design,s.work?.shelf),big={big:1.5,ride:2.4}[t.size]||0,id='t'+(s.thingId=(s.thingId||0)+1)
  if(big&&onArena(s,at.x,at.z,big/2))throw Error(arenaSpace(s,big))
  const thing={...t,id,by,at:Math.round(s.time*100)/100,on:false,done:t.parts.length,big,x:at.x,y:at.y||0,z:at.z,yaw,...(isMachine(t)?{speedMps:0}:{v:0})}
  const tool=isBenchPiece(design)
  if(tool){Object.assign(thing,{name:benchName(s,design.benchKind),benchKind:design.benchKind});if(thing.parts.some(p=>p.name==='clamp')){thing.parts=thing.parts.filter(p=>p.name!=='clamp');thing.done=thing.parts.length}}
  const prop=isConsoleProp(design)
  if(prop)Object.assign(thing,{name:consolePropName(s,design.consoleProp),consoleProp:design.consoleProp,half:[...design.half],...(isMachine(t)?{}:{kg:.25})})
  s.things.push(thing);if(!big)s.items[id]={x:at.x,y:(at.y||0)+.2,z:at.z,vx:0,vy:0,vz:0,...(tool?benchItem(thing):{}),...(prop?consoleBody(thing):{})}
  if(isCompassPart(design)){thing.compassPart=design.compassPart;addCompass(s,thing)}
  s.thingRev=(s.thingRev||0)+1
  return thing
}

// A whole set stands where the host clicked, or nothing does. `put` lays one piece down and throws when it does not fit.
export function spawnSet(s,set,put,remove){
  const made=[]
  try{
    for(const [key,x,z,yaw=0] of set.pieces){
      const t=spawnThing(s,set.console?{...consoleProps[key],consoleProp:key}:gadgets[key],{x:0,y:0,z:0},yaw);made.push(t);put(t,x,z)
    }
    if(set.console)return made
    const why=clampWood(s,made[0].id);if(why)throw Error(why)
  }catch(e){for(const t of made)remove(t.id);throw e}
  return made
}

// Characters to start with. Names and natures only, what they become is up to them.
export const characters=[
  ['Mira','You are a patient builder. You plan first, and you hate when things float.'],['Otto','You are loud, generous and always hungry. You laugh at your own jokes.'],['Juno','You ask why about everything. You like machines more than small talk.'],['Kai','You are sporty and competitive, but a good loser.'],
  ['Ivy','You love plants and quiet corners. You speak little and mean it.'],['Remy','You are a dreamer who tells tall stories and paints what nobody has seen.'],['Zuri','You are bold and direct. You start things and get others to join.'],['Finn','You are clumsy, kind and easily amazed.'],
  ['Sora','You are precise and tidy. You notice what others leave behind.'],['Tess','You are a prankster with a good heart. You love surprises and foam balls.'],['Bruno','You are slow, strong and calm. You help whoever asks.'],['Lila','You sing while you work and turn everything into a small show.'],
  ['Milo','You collect facts and correct people politely. You are often right.'],['Ada','You think in circuits. You want every door to open by itself.'],['Noor','You are a good listener. You remember what people told you.'],['Pip','You are tiny, fast and never tired. You want to race everybody.'],
  ['Vera','You are sceptical and dry. You need proof before you are impressed.'],['Enzo','You are a proud cook without a kitchen. You judge every apple.'],['Suki','You are shy at first and very funny later.'],['Theo','You like old things, maps and long walks.'],
  ['Nell','You worry about everybody and bring people together.'],['Rafa','You live for football and talk about it all day.'],['Wren','You wake up early and like the sky better than the ground.'],['Dov','You bargain about everything and always have a plan B.'],
  ['Maya','You are a leader who gives credit to others.'],['Gus','You are grumpy in the morning and soft in the evening.'],['Elin','You build bridges, real ones and between people.'],['Hugo','You are vain, stylish and surprisingly brave.']
]
// Search words are matched against both the visible label and the material.
export function searchBlocks(s,term='',family='all'){
  bindTypes(s)
  const word=term.trim().toLowerCase(),id=resolveBlock(s,word)
  const saved=Object.keys(s.grid?.types||s.types||{}).reverse()
  const ordered=[...saved,...palette.filter(k=>kinds[k].form!=='cube'),...palette.filter(k=>kinds[k].form==='cube')]
  return ordered.filter(k=>{
    const d=kinds[k]
    return (family==='all'||(family==='saved'?d.version:d.family===family))&&
      (!word||id===k||[d.name,d.material,d.family,d.form,d.by].join(' ').toLowerCase().includes(word))
  })
}
export {place,dig,TOP}

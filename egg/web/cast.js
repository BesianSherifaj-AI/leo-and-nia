// Who lives here. The host may add up to thirty residents and change every one of them.
import {selection} from './garmentState.js'
import {portraitLook} from './headlook.js'
import {voiceSelection} from './voicesettings.js'
export const MOST=30
export const outfits=['casual','sporty','evening']
import {hairStyles as styles,savedHairStyle} from './hair-choice.js'
export {styles}
export const looks={
  Leo:{skin:'#d39d80',hair:'#49312b',shirt:'#19756c',pants:'#253748',style:'short',size:1,tag:'#198574'},
  Nia:{skin:'#dea18c',hair:'#30212b',shirt:'#d9503e',pants:'#435771',style:'long',size:1,tag:'#d94c2d'},
  You:{skin:'#bf8058',hair:'#372b27',shirt:'#4965a3',pants:'#89684b',style:'short',size:1,tag:'#4e6db6'}
}
// The worker's hand targets and the viewer's mesh must use the same body, including older looks without a body choice.
const women=new Set(['bun','long','bob','curly'])
export const bodyOf=(name,look={})=>look.body==='man'?'leo':look.body==='woman'?'nia':name==='Leo'?'leo':name==='Nia'?'nia':women.has(look.style)?'nia':'leo'
export const usesIntegratedRig=(name,look)=>name.toLowerCase()===bodyOf(name,look)
// Resolve appearance locally so old saves and joining viewers agree. Leave
// named sliders from the host intact and give additional residents a seed.
export function residentLook(name,look){
  if(name==='Leo'||name==='Nia')return look
  let seed=17
  for(const ch of name)seed=Math.imul(seed^ch.codePointAt(0),16777619)
  const face=Array.from({length:12},()=>{
    seed=Math.imul(seed,1664525)+1013904223|0
    return (seed>>>0)/4294967296
  })
  // A body is an instance property. Name-based defaults survive reconnects
  // and never overwrite a choice made in the studio.
  const build=look.build??(face[2]*1.62-.64)
  return {...look,face:look.face??face,build}
}
const personas={
  Leo:'You are calm, dry and curious. You like how things are made, and you notice small details.',
  Nia:'You are warm, quick and playful. You love colour and company, and you say what you feel.'
}
const color=v=>/^#[0-9a-f]{6}$/i.test(v)?v.toLowerCase():null
const taken=new Set(['you','room','everyone','host','me','center','left','right','belt','pocket','table','tray','board','bench','door','wall','floor','piano','garden','game','lamp','telescope','hoop','gallery','rug','apple','orange','block','pen','eraser','spray','cube','ball','football','pitch','pond','field'])
export const freshCast=()=>({Leo:member('Leo'),Nia:member('Nia')})
export function member(name,o={}){
  const base=looks[name]||{}
  return {look:look({...base,...o.look}),voice:voice(o.voice),persona:text(o.persona??personas[name]??'',400)}
}
const text=(v,n)=>String(v??'').replace(/\s+/g,' ').trim().slice(0,n)
export function look(o={}){
  const cut=savedHairStyle(o.style)
  const pick=(k,list)=>color(o[k])||list[Math.floor(Math.random()*list.length)]
  const fitted=o.wear&&selection(o.wear.ids,o.wear.colours).wear
  if(fitted&&o.wear.names)fitted.names=Object.fromEntries(fitted.ids.map(id=>[id,text(o.wear.names[id],64)||id]))
  return {skin:pick('skin',['#f0c6a4','#d99a73','#bf8058','#ab6847','#7d4a33','#5b3626']),hair:pick('hair',['#2b2024','#49312b','#7a4a2c','#b0763c','#d9b36a','#8a8f98','#b0412f','#3f5fa8']),
    shirt:pick('shirt',['#19756c','#d9503e','#e0a030','#4965a3','#7e58b5','#4c9a4f','#e07a9a','#2b3f73','#c96b2c']),pants:pick('pants',['#253748','#435771','#89684b','#3c3c44','#5a4a6a','#4f6147']),
    outfit:outfits.includes(o.outfit)?o.outfit:'casual',
    ...(o.wear?{wear:fitted||null}:{}),
    ...portraitLook(o),
    ...(color(o.roots)?{roots:color(o.roots)}:{}),
    ...(['hat','hood',''].includes(o.headwear)?{headwear:o.headwear}:{}),
    ...(o.beard!=null?{beard:o.beard===true?14:Math.max(0,Math.min(54,Number(o.beard)||0))}:{}),
    style:styles.includes(cut)?cut:styles[Math.floor(Math.random()*styles.length)],size:Math.max(.7,Math.min(1.2,Number(o.size)||1)),tag:color(o.tag)||color(o.shirt)||null,...(['man','woman'].includes(o.body)?{body:o.body}:{})}
}
export const voice=(o={})=>({name:text(o?.name,80),rate:Math.max(-6,Math.min(6,Math.round(Number(o?.rate)||0))),pitch:Math.max(-10,Math.min(10,Math.round(Number(o?.pitch)||0))),...voiceSelection(o)})
export function checkName(s,raw){
  const name=text(raw,16)
  if(!/^\p{L}[\p{L}\p{N}' -]{0,15}$/u.test(name))throw Error('A name starts with a letter and has at most 16 characters.')
  if(taken.has(name.toLowerCase())||Object.keys(s.people).some(n=>n.toLowerCase()===name.toLowerCase()))throw Error('That name is already in use here.')
  return name
}
// `make` holds the engine's own constructors, so this file stays free of physics.
export function addResident(s,raw,o,make){
  if(Object.keys(s.minds).length>=MOST)throw Error('There is room for '+MOST+' residents.')
  const name=checkName(s,raw),spot=make.free(o?.at)
  s.cast[name]=member(name,o);s.people[name]=make.body(spot.x,spot.z,spot.yaw||0)
  if(spot.y)s.people[name].y=spot.y
  const m=s.minds[name]=make.mind();m.initiative=true
  s.skills[name]={};s.drafts[name]='';s.hoops[name]={shots:0,made:0,run:0};s.game.score[name]=0
  make.halt(s,name)
  return name
}
export function removeResident(s,name,make){
  if(!s.minds[name])throw Error('Nobody here has that name.')
  make.halt(s,name)
  const p=s.people[name]
  for(const slot of ['held','heldLeft','belt','pocket'])if(p[slot]){const b=s.items[p[slot]];if(b)Object.assign(b,{x:p.x,y:p.y+.4,z:p.z,vx:0,vy:0,vz:0});p[slot]=null}
  for(const t of s.things||[])if(t.rider===name)t.rider=null
  if(s.game.cells.includes(name)||s.game.turn===name){s.game.cells=Array(9).fill('');s.game.last=null;s.game.over=null;s.game.pair=null;s.game.turn=null}
  delete s.people[name];delete s.minds[name];delete s.skills[name];delete s.cast[name];delete s.drafts[name]
  for(const m of Object.values(s.minds)){delete m.map[name];delete m.seen?.[name];m.tasks=(m.tasks||[]).filter(t=>t.from!==name)}
}

// What the workshop answers to "help", taken from the parts themselves.
import {parts,partSpec,settingsOf} from './circuits.js'
import {controls,sources,sticks} from './machineKit.js'
import {materialHelp,catalogueIds} from './substances.js'

export const tankOpeningHelp='In the host Workshop operations, enter “tank opening THING.PART 1” on its own to open a built tank to rain, or “tank opening THING.PART 0” to close it. A fraction between 0 and 1 opens it partway.'
const asks=/^(?:(?:list|show|all|available)\s+)?(help|man|tools?|docs?|ops|operations|actions?|commands?|api|kinds?|parts?|components?|devices?|library|catalogue|catalog|list|\?)(?:\s+([\w ,.-]{1,60}))?$/i
const filler=/\b(?:about|all|kinds?|of|on|for|the|parts?|devices?|components?|tools?|workshop|assembly|sheet|commands?|list)\b/gi
const words={
  Lps:v=>v+' litres a second at most',litres:v=>'holds '+v+' litres',kPa:v=>v+' kPa',maxNm:v=>v+' N m at most',
  radSec:v=>v+' rad/s at full speed',J:v=>v+' joules',rangeM:v=>'range '+v+' m',lumens:v=>v+' lumens',ratio:v=>'ratio '+v,
}
const socket=(name,p)=>p.type==='fluid'?name+' (water '+p.dir+')':p.type==='signal'?name+' (signal '+p.dir+')':
  p.type==='shaft'?name+' (shaft)':p.type==='usb'?name+' (USB)':p.type==='rod'?name+' (moving end)':''
const small=n=>Number(n.toPrecision(3))

function kindOf(text){
  const t=text.toLowerCase().replace(/[\s_-]/g,'')
  return Object.keys(parts).find(k=>k.toLowerCase()===t||k.toLowerCase()+'s'===t)||(t==='tire'?'tyre':undefined)
}
// The lines that join this part, with its own pins.
function joining(ports,gives){
  const lines=[]
  if(ports.plus&&!gives)lines.push('power BATTERY ID')
  for(const [k,p] of Object.entries(ports)){
    if(p.type==='fluid')lines.push(p.dir==='in'?'fit OTHER.outlet ID.'+k:'fit ID.'+k+' OTHER.inlet')
    if(p.type==='shaft'&&k!=='through')lines.push('fit ID.'+k+' OTHER.shaft')
    if(p.type==='rod')lines.push('add OTHER KIND on ID '+k+' hangs it on the moving end')
    if(p.type==='signal')lines.push(p.dir==='in'?'wire OTHER.out ID.'+k:'wire ID.'+k+' OTHER.in')
  }
  return lines.length?'Joined by lines: '+lines.slice(0,5).join(' · ')+'. ':''
}
export function partHelp(kind){
  const d=partSpec({kind}),r=d.ratings
  const sockets=Object.entries(d.ports).map(([name,p])=>socket(name,p)).filter(Boolean)
  const facts=Object.keys(words).filter(k=>r[k]).map(k=>words[k](small(r[k])))
  const keys=settingsOf(kind).filter(k=>k!=='kg')
  return kind+' · '+d.size.map(v=>small(v*100)).join(' x ')+' cm, '+small(d.kg)+' kg'+(facts.length?', '+facts.join(', '):'')+'. '
    +(sockets.length?'Sockets: '+sockets.join(', ')+'. ':'No sockets, only mounted. ')
    +(sources.has(kind)?'Gives power: power ID and the parts it feeds. ':
      controls.has(kind)?'Fed through the part it steers. ':r.A?'Needs power from a battery. ':'Needs no power. ')
    +joining(d.ports,sources.has(kind)||controls.has(kind))
    +(kind==='hook'?'Hangs on the rope of a winch: add ID hook on WINCH rod. ':'')
    +(sticks.has(kind)?'Moved by hand on the built machine, with control among your own steps. stand ID X Y tries it on the design. ':
      controls.has(kind)||['valve','tap'].includes(kind)?(controls.has(kind)?'Moved by hand':'Has a hand handle, 0 closed, 1 open. It is moved')
      +' on the built machine: {"sheet":"set MACHINE.ID NUMBER"} here, or control among your own steps. stand ID NUMBER tries it on the design. ':'')
    +(keys.length?'Settings: '+keys.map(k=>'set ID '+k+' NUMBER').join(', ')+'.':'')
    +(kind==='tank'?' '+tankOpeningHelp:'')
}
export function workshopHelp(text){
  // Several helps in one go, one per line.
  const rows=String(text).split(/[;\n]/).map(t=>t.trim()).filter(Boolean)
  if(rows.length>1)return rows.length<11&&rows.every(t=>asks.test(t)&&/^(?:help|man)\b/i.test(t))?[...new Set(rows.map(workshopHelp))].join('\n'):undefined
  const m=asks.exec(String(text).trim())
  if(!m)return
  const about=(m[2]||'').replace(filler,' ').replace(/[,.]/g,' ').trim().split(/\s+/).filter(Boolean)
  const known=[...new Set((kindOf(about.join(''))?[about.join('')]:about).map(kindOf).filter(Boolean))].slice(0,4)
  if(known.length)return known.map(partHelp).join('\n')
  if(about.some(w=>/^(?:materials?|alloys?|recipes?|substances?|finish(?:es)?)$/i.test(w)||catalogueIds.includes(w.toLowerCase())))
    return 'A material of your own is one line here: material save NAME base oak treat lacquer amount .4, or material {recipe JSON}. '+materialHelp
  return (about.length?'No part is called '+about.join(' ')+'. ':'')
    +'A sheet has one command per line or between ; signs. new assembly NAME · add ID KIND on OTHER_ID top (or bottom, left, right, front, back) · fit A.shaft B.shaft or A.outlet B.inlet · power BATTERY_ID ID ID · wire A.out B.in · set ID KEY NUMBER · stand [ID NUMBER] runs it for one second as a private test · test checks the connections · save · build.\n'
    +'Kinds: '+Object.keys(parts).join(' ')+'.\nhelp KIND tells its sockets, power and settings. help material tells how a material is mixed.'
}

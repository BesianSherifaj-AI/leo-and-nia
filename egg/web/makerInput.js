// Recognise whole commands only. Never infer a control from narrative text.
import {availableControls,sheetRequest,gear} from './workshop.js'
import {machineFacts} from './machineFacts.js'
import {isSheet} from './sheet.js'
import {workshopHelp} from './workshopHelp.js'
import {controls,sticks} from './machineKit.js'
import {handled} from './circuits.js'
import {placeCommand} from './plans.js'
import {footing} from './mechanics.js'
import {recipeLine} from './substances.js'
const plan=/^(?:room|tower|wall|hollow|floor|foundation|roof|gable|flat|pyramid|dome|door|window|stairs|column|arch|bridge|fence|path|street|tree|level|box)\s+[-+.0-9]/i
const python=/^(?:print|shape|fill|clear|place|see|cell|range|screen\.\w+)\s*\(|^(?:def|for|import)\s+\w+/
// One real handle in other words: stand t1 l 1, set t1 l 1, control thing t1 part l value 1.
const handle=/^(?:(?:set|stand|control|move|turn|push|pull|press|switch)[\s:,]+)?(?:thing\s+)?(t\d+)[.\s,:]+(?:part\s+)?([A-Za-z][\w-]*)[\s,:=]+(?:(?:value|to)\s+)?(on|off|[-+]?\d*\.?\d+)\s*;?$/i
const putDown=/^(?:drop|(?:put|set|lay)\s+down)(?:\s+(?:the\s+)?([\w-]+(?: [\w-]+)?))??(?:\s+(?:on|to|onto)(?:\s+the)?\s+(?:floor|ground))?\s*;?$/i
export function makerInput(s,n,r){
  const op=r.do==='workshop'&&r.workshop?.ops?.length===1?r.workshop.ops[0]:null
  const fromSheet=op?.op==='sheet'
  const explicit=op?.op==='control'
  let text=String(fromSheet?op.text:r.program||'').trim().replace(/^open\s+(?:app\s+)?workshop[\s;,:]+(?=\S)/i,'').replace(/^\{\s*"sheet"\s*:\s*"([^"]+)"\s*\}$/,'$1').replace(/^sheet[\s:]+(?=(?:help|new|revise|add)\b)/i,'')
  // Opening the workshop is no line of a sheet. As one it would push the real sheet away.
  if(fromSheet&&/^open\s+(?:app\s+)?workshop\s*;?$/i.test(text))return {request:{do:'open app',name:'workshop'}}
  // "help motor" names a part. In Python, in the code window or in print(help('motor')) it still asks the workshop.
  const about=/^(?:print\s*\(\s*)?['"]?(?:help|man)\s*[\s(]\s*['"]?([\w ,-]{2,60}?)['"]?\s*\)*\s*['"]?\s*\)*\s*;?$/i.exec(text)?.[1]
  if(about&&(op||r.do==='run'||r.do==='open app')&&/^(?:\w+ · |A material of)/.test(workshopHelp('help '+about)?.split('\n')[0]||''))
    return {request:{do:'open app',name:'workshop',program:'help '+about}}
  // "set t1.v 0" in the middle of a Python program can only mean the real handle.
  const turn=!op&&['run','edit lines'].includes(r.do)&&/\n/.test(text)&&!/'''|"""/.test(text)&&/^[ \t]*(set[ \t]+t\d+\.[\w-]+(?:[ \t]*=[ \t]*|[ \t]+)(?:on|off|[-+]?\d*\.?\d+))[ \t]*;?[ \t]*$/im.exec(text)?.[1]
  if(turn){
    const real=makerInput(s,n,{do:'run',program:turn})
    if(real?.action)return {...real,note:'“'+turn+'” is a line for the workshop, not Python, so the real handle was moved. The other lines of the program did not run. Python cannot read or move machines.'}
  }
  // "set t1.v 0; test; set t1.v 1; test" is an experiment. Each line moves the real handle, with a reading after it.
  const real=t=>{const m=handle.exec(t);return !!m&&!!s.things?.some(q=>q.id===m[1]&&q.parts?.some(p=>p.id===m[2]))}
  const lines=text.replace(/^revise[\s;,:]+/i,'').split(/[;\n]/).map(t=>t.trim().replace(/^\d+[.):]?\s+(?=\D)/,'')).filter(Boolean)
  if(lines.length>1&&(op||['run','edit lines','open app'].includes(r.do))&&lines.some(real)){
    const steps=lines.filter(t=>real(t)||putDown.test(t))
    if(steps.length>1&&lines.every(t=>steps.includes(t)||/^(?:test|stand|measure|read|check|wait)\b[\s\d.]*$/i.test(t))){
      const first=makerInput(s,n,{do:'run',program:steps[0]})
      return first?.action||first?.actions?{...first,said:steps[0],more:steps.slice(1,8)}:first
    }
  }
  const moved=handle.exec(text)
  if(moved&&s.things?.some(t=>t.id===moved[1]&&t.parts?.some(p=>p.id===moved[2]))){text='set '+moved[1]+'.'+moved[2]+' '+moved[3];if(r.do==='edit lines')r={...r,do:'run'}}
  const laid=putDown.exec(text),p=s.people[n]
  if(laid&&(op||['run','edit lines','open app'].includes(r.do))){
    const name=laid[1]?.toLowerCase(),hand=['right','left'].find(h=>{
      const t=s.things?.find(t=>t.id===(h==='right'?p.held:p.heldLeft))
      return t&&(!name||name===t.id||name===t.name?.toLowerCase())
    })
    // Bent down and set on the floor, like anyone does with a thing they built. A fall would break it or turn it over.
    if(hand)return {actions:[...(hand==='left'?[{op:'swap'}]:[]),{op:'place',target:'floor'}],walk:true,reads:hand==='right'?p.held:p.heldLeft}
  }
  if(!op&&r.do!=='run'&&r.do!=='build it'&&!(r.do==='open app'&&r.name==='workshop'))return
  if(op&&r.workshop.rev!==(s.work?.drafts?.[n]?.rev||0))return
  if(explicit)return {action:op}
  if(op&&!fromSheet)return
  if((fromSheet||/^\s*sheet\b/i.test(r.program||''))&&workshopHelp(text))return {request:{do:'open app',name:'workshop',program:text}}
  const recipe=recipeLine(text)
  if(recipe?.error)return {error:true,message:recipe.error}
  if(recipe)return {action:{op:'material',recipe}}
  if(fromSheet&&python.test(text))return {request:{do:'run',program:text}}
  if(plan.test(text)&&text.split(/[\n;]|\s+\/\s+/).filter(t=>t.trim()).every(t=>plan.test(t.trim()))){
    const result=placeCommand(s,n,{op:'check',name:'Unsaved plan',source:text.replace(/\s+\/\s+/g,';')})
    return {message:'Editor check only. '+result.text,error:!result.ok}
  }
  if(!op&&isSheet(text))return {request:sheetRequest(s,n,text,r.do)}
  const match=/^(?:set\s+)?(?:([\w-]+)\.)?([A-Za-z][\w-]*)(?:[.\s]+(?:open|in|out|value|position|to))?(?:\s*=\s*|\s+)(on|off|[-+]?(?:\d*\.?\d+))((?:\s*[;\n]\s*(?:test|stand|save|build))*)\s*;?$/i.exec(text)
  if(!match||r.do==='build it')return
  let [,thing,part,raw,rest]=match
  const reach=availableControls(s,n)
  // "v.open 0" names the part and its opening, not a machine v.
  if(thing&&/^(?:open|in|out|value|position)$/i.test(part)&&!reach.some(c=>c.thing===thing)&&reach.some(c=>c.part===thing)){part=thing;thing=undefined}
  let candidates=reach.filter(c=>(!thing||thing===c.thing)&&part===c.part),walk=false
  if(!candidates.length&&(fromSheet||thing||s.desk?.app==='workshop')){
    // It stands somewhere in the world. Whoever wants to move it gets up and goes there.
    candidates=standing(s,n).filter(c=>(!thing||thing===c.thing)&&part===c.part);walk=candidates.length>0
  }
  // "set v open 0; save" can be a plan. A lever or button has no place in one, so it is the real one.
  if(/save|build/i.test(rest)&&candidates.some(c=>!controls.has(c.kind)))return
  if(candidates.length>1)return {error:true,message:'Which control? '+candidates.map(c=>c.thing+'.'+part).join(' or ')+'.'}
  if(!candidates.length){
    if(!s.things.some(t=>(!thing||t.id===thing)&&t.parts?.some(p=>p.id===part)))return
    if(!thing&&!op&&s.desk?.app!=='workshop')return
    return {error:true,message:'No control '+(thing?thing+'.':'')+part+' that a hand can reach now.'}
  }
  if(!fromSheet&&!thing&&text.includes('=')&&s.desk?.app!=='workshop'&&!/^(?:set\s+)|(?:on|off)$/i.test(text))
    return {error:true,message:'Python assignment or hand control? Use run with a Python expression, or set '+candidates[0].thing+'.'+part+' '+raw+'.'}
  const value=/^(on|off)$/i.test(raw)?Number(/^on$/i.test(raw)):Number(raw)
  return {action:{op:'control',thing:candidates[0].thing,part,value},...(walk?{walk}:{})}
}
// Controls of finished machines that nobody else holds and that are not in this person's own hands.
function standing(s,n){
  const busy=new Set(Object.values(s.people).flatMap(p=>[p.held,p.heldLeft]).filter(Boolean))
  return (s.things||[]).filter(t=>t.parts?.length&&!(t.done<t.parts.length)&&!busy.has(t.id)&&!s.items?.[t.id]?.hidden)
    .flatMap(t=>t.parts.filter(p=>handled(t,p)&&!sticks.has(p.kind)).map(p=>({thing:t.id,part:p.id,kind:p.kind})))
}
// What a thing with wheels does as a whole, measured where it is.
function ride(s,t,from){
  if(!t.parts.some(p=>p.kind==='wheel'||p.kind==='tyre'))return []
  const who=Object.keys(s.people).find(n=>s.people[n].held===t.id||s.people[n].heldLeft===t.id),b=s.items[t.id]
  if(who)return ['it is in '+who+"'s hand, so its wheels touch no floor. At the desk {\"sheet\":\"drop\"} puts it down"]
  const speed=b&&Math.hypot(b.vx||0,b.vz||0)
  if(!Number.isFinite(speed))return []
  const way=from?Math.hypot(b.x-from.x,b.z-from.z):0,f=footing(s,t.id),off=f&&Object.keys(f.wheels).filter(k=>!f.wheels[k])
  return [speed>.02?'it moves at '+speed.toFixed(2)+' metres a second':'it stands still',
    ...(way>.05?['it rolled '+way.toFixed(2)+' metres']:[]),
    ...(f&&f.up<-.5?['it lies upside down']:f&&f.up<.5?['it lies on its side']:[]),
    ...(off?.length?[off.length===Object.keys(f.wheels).length?'none of its wheels touches the ground':off.join(' and ')+(off.length>1?' do':' does')+' not touch the ground']:[])]
}
export function controlReading(s,id,from){
  const t=s.things.find(t=>t.id===id)
  if(!t)return id+' no longer present.'
  const q=gear(s,id)
  const facts=machineFacts(t.parts,q.signals,s.work.devices[id]?.chargeJ)
  return 'Measured '+id+': '+[...facts,...ride(s,t,from),...q.faults.map(f=>f.text)].join(', ').slice(0,650)
}

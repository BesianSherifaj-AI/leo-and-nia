// Grip selection uses physical item/part types, never a resident's words.
// Curls are thumb through little finger. Span is the width across the grip
// (metres), not the length of the tool or the radius of its collision box.
import {kindOf,width,depth,h} from '../item-spec.js'

const grip=(curl,spread,span=0,up=false)=>({curl,spread,span,up})
const shapes={
  phone:grip([.57,.31,.33,.35,.38],.19),
  pen:grip([.78,.70,.63,.74,.81],.05),
  brush:grip([.61,.47,.51,.57,.67],.12),
  chalk:grip([.71,.54,.48,.66,.76],.08),
  spray:grip([.62,.18,.54,.61,.63],.08,.059),
  eraser:grip([.52,.38,.41,.45,.51],.16,.061),
  spoon:grip([.68,.50,.54,.59,.64],.12,.017),
  tool:grip([.77,.63,.72,.77,.8],.07,.033),
  cup:grip([.66,.41,.49,.53,.48],.12,.082),
  ball:grip([.48,.22,.25,.28,.32],.68,.26,true),
  box:grip([.55,.32,.39,.43,.47],.19,.11),
  plate:grip([.51,.07,.09,.11,.16],.39,0,true),
  lever:grip([.73,.62,.75,.80,.79],.08,.045),
  button:grip([.43,.015,.57,.66,.71],.11),
  cable:grip([.64,.72,.47,.42,.49],.08),
  block:grip([.33,.09,.11,.12,.16],.50,.30,true),
  handle:grip([.83,.75,.83,.86,.82],.04,.036),
  cube:grip([.08,.01,.015,.02,.025],.45)
}
const aliases={apple:'ball',orange:'ball',football:'ball',sphere:'ball',pencil:'pen',marker:'pen',
  tube:'cup',cylinder:'cup',dish:'plate',joystick:'lever',slider:'cable',wire:'cable'}
export function gripFor(type,span){
  const key=kindOf(type),name=Object.hasOwn(aliases,key)?aliases[key]:key
  const base=Object.hasOwn(shapes,name)?shapes[name]:shapes.box
  if(!base.span||!(span>0&&Number.isFinite(span)))return base
  // Larger objects need a shallower wrap. Avoid closing a fist on a large
  // flat face, and keep some opposition even at the extremes of size.
  const adjust=Math.max(-.24,Math.min(.23,(base.span-span)*(base.up?1.45:4)))
  const curl=base.curl.map((x,i)=>Math.max(.04,Math.min(.95,x+adjust*(i?1:.58))))
  const contact=['cup','ball','handle','lever','tool','spoon','spray'].includes(name)?span:0
  return {...base,curl,contact,spread:Math.max(.02,Math.min(.85,base.spread-adjust*.53))}
}

export function grasp(s,id,a,side,p){
  const control=a?.op==='control'&&a.side===side&&!id
  if(!id&&!control&&a?.op==='press'&&side==='right'&&a.on!=null)
    return {pose:shapes.button,reach:(a.t-a.on)/.3}
  let reach=1
  if(control){
    id=a.thing
    reach=(a.t-a.reaching)/.45
  }else if(!id&&a?.op==='take'&&(a.both||(a.hand||'right')===side)){
    id=a.target
    reach=a.gripProgress??(a.both?(a.t-a.reachAt)/.76:a.t/.55)
  }else if(!id&&side==='right'&&(a?.op==='accept'||a?.op==='retrieve')){
    id=a.op==='accept'?a.expected:p[a.target==='belt'?'belt':'pocket']
    reach=a.t/.55
  }
  if(!id||!Number.isFinite(reach))return null
  const type=kindOf(id),item=s.items?.[id]
  const thing=control||type==='thing'?s.things?.find(t=>t.id===id):null
  const part=control?thing?.parts?.find(p=>p.id===a.part)
    :thing?.parts?.find(p=>p.kind==='handle'||p.shape==='handle')??(thing?.parts?.length===1?thing.parts[0]:null)
  const shape=part?.kind??part?.shape??item?.shape??item?.kind??type
  // Assembly sizes are metres. Legacy parts use tenths of their outer box.
  const size=part?.size,scale=part?.kind?1:({hand:.034,table:.062,big:.15,ride:.24}[thing?.size]??.034)
  const span=Array.isArray(size)?Math.min(...size)*scale:
    type==='thing'?undefined:2*Math.min(width[id],depth[id],h[id])
  return {pose:gripFor(shape,span),reach}
}

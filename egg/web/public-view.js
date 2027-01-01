// One wire schema for the worker, relay and receiving windows. A scalar rule
// never admits a new subtree. Maps are reserved for IDs, arrays for lists.
// The recursive geometry rule applies only to scene primitives, never mail,
// programs, people, actions, controls or model state.
import schema from './public-schema.js'

// Keep the default export a strict JSON literal for public_view.py.
// $ and @ expand to scalar and geometry fields. [] and ?number/?string
// select alternative representations. ?kind restricts public event text.
function compile(rule){
  if(!rule||typeof rule!=='object')return
  for(const child of Object.values(rule))compile(child)
  for(const tag of ['$','@'])if(rule[tag]){
    for(const key of rule[tag].split(' '))rule[key]=tag==='$'?true:'geometry'
    delete rule[tag]
  }
  if(rule['+']){
    const base=schema[rule['+']]
    delete rule['+']
    for(const key of Object.keys(base))if(!Object.hasOwn(rule,key))rule[key]=base[key]
  }
}
compile(schema.geometry)
compile(schema)
const patterns=Object.fromEntries(Object.entries(schema.patterns).map(([name,re])=>[name,new RegExp('^(?:'+re+')$')]))
// What a written rule means is looked up once, not for every value of every packet.
const meanings=new Map()
function meaning(rule){
  let q=meanings.get(rule)
  if(!q)meanings.set(rule,q=Object.hasOwn(schema.ranges,rule)?{range:schema.ranges[rule]}:
    rule==='boolean'||rule==='number'?{type:rule}:rule==='geometry'||rule==='inkValue'?{deep:true,rule:schema[rule]}:
    Object.hasOwn(patterns,rule)?{pattern:patterns[rule]}:rule.startsWith('=')?{choices:new Set(rule.slice(1).split('|'))}:{rule:schema[rule]})
  return q
}
// With wire, numbers come out as compact in snapshot.js writes them, so the text needs no second walk.
const tidy=v=>Math.round(v*1e4)/1e4
function project(rule,v,wire){
  if(rule===true)return v!==null&&typeof v==='object'?undefined:v
  if(typeof rule==='string'){
    const q=meaning(rule)
    if(q.range)return typeof v==='number'&&v>=q.range[0]&&v<=q.range[1]?v:undefined
    if(v==null)return v
    if(q.type)return typeof v===q.type&&(q.type==='boolean'||Number.isFinite(v))?v:undefined
    if(q.deep){
      if(typeof v!=='object')return v
      if(Array.isArray(v))return v.map(item=>{const value=project(rule,item,wire);return wire&&typeof value==='number'?tidy(value):value})
    }
    if(q.pattern)return typeof v==='string'&&q.pattern.test(v)?v:undefined
    if(q.choices)return q.choices.has(v)?v:undefined
    rule=q.rule
  }
  if(v==null)return v
  if(typeof v==='number'&&rule['?number'])return v
  if(typeof v==='string'&&rule['?string'])return project(rule['?string'],v,wire)
  if(Array.isArray(v)&&rule['[]'])rule=rule['[]']
  if(Array.isArray(rule)){
    if(!Array.isArray(v))return
    if(!rule.length)return []
    return v.map(item=>{const value=project(rule[0],item,wire);return wire&&typeof value==='number'?tidy(value):value}).filter(item=>item!==undefined)
  }
  // Words about the owner's own files never leave his window.
  if(typeof v!=='object'||Array.isArray(v)||v.hostFile)return
  const out={},rest=rule['*']
  for(const key of Object.keys(v)){
    if(key==='__proto__'||key==='[]'||key==='?string'||key==='?number')continue
    // A reserved key (e.g. the workshop's unsaved draft) overrides a map rule.
    let field=Object.hasOwn(rule,key)?rule[key]:rest
    // Event prose is private except for explicitly public event kinds.
    if(field?.['?kind']){
      const choices=field['?kind']
      field=!v.secret&&!v.private&&typeof v.kind==='string'&&Object.hasOwn(choices,v.kind)?choices[v.kind]:undefined
    }
    if(!field)continue
    const item=v[key]
    if(rest&&(field===true||field==='geometry')&&typeof item==='string'&&!patterns.color.test(item))continue
    const value=project(field,item,wire)
    if(value!==undefined)out[key]=wire&&typeof value==='number'?tidy(value):value
  }
  return out
}
// The fixed activity name as a viewer may read it, or undefined for anything else.
export const publicActivity=label=>typeof label==='string'?project(schema.scene.minds['*'].label,label):undefined
// The owner's own mail and call, for authenticated Phone windows only (audience M).
// Never a public view: publicView refuses M, and mail between residents is dropped here too.
export function ownerPhone(packet){
  const out=project(schema.M,packet),phone=out?.ownerPhone?.phone
  if(!out?.ownerPhone||!Object.keys(out.ownerPhone).length)return null
  if(phone?.messages)phone.messages=phone.messages.filter(m=>m&&(m.from==='You'||m.to?.includes('You')))
  if(phone?.call?.lines&&!phone.call.live?.includes('You'))phone.call.lines=[]
  return out
}
export function publicView(kind,packet,wire=false){
  if(!['A','S','P','H','preferences','signal'].includes(kind)||!packet||typeof packet!=='object'||Array.isArray(packet))return null
  const out=project(schema[kind],packet,wire)
  if(kind==='H'&&packet.error&&!out.error)out.error='That did not work. See Director.'
  return out&&Object.keys(out).length?out:null
}

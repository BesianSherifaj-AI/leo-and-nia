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
function project(rule,v){
  if(typeof rule==='string'&&Object.hasOwn(schema.ranges,rule)){
    const [lo,hi]=schema.ranges[rule]
    return typeof v==='number'&&v>=lo&&v<=hi?v:undefined
  }
  if(v==null)return v
  if(rule===true)return typeof v==='object'?undefined:v
  if(rule==='boolean')return typeof v==='boolean'?v:undefined
  if(rule==='number')return typeof v==='number'&&Number.isFinite(v)?v:undefined
  if(rule==='geometry'||rule==='inkValue'){
    if(typeof v!=='object')return v
    if(Array.isArray(v))return v.map(item=>project(rule,item))
  }
  if(typeof rule==='string'){
    if(Object.hasOwn(patterns,rule))return typeof v==='string'&&patterns[rule].test(v)?v:undefined
    if(rule.startsWith('='))return rule.slice(1).split('|').includes(v)?v:undefined
    rule=schema[rule]
  }
  if(typeof v==='number'&&rule['?number'])return v
  if(typeof v==='string'&&rule['?string'])return project(rule['?string'],v)
  if(Array.isArray(v)&&rule['[]'])rule=rule['[]']
  if(Array.isArray(rule)){
    if(!Array.isArray(v))return
    if(!rule.length)return []
    return v.map(item=>project(rule[0],item)).filter(item=>item!==undefined)
  }
  if(typeof v!=='object'||Array.isArray(v))return
  const out={}
  for(const key of Object.keys(v)){
    if(key==='__proto__'||key==='[]'||key==='?string'||key==='?number')continue
    // A reserved key (e.g. the workshop's unsaved draft) overrides a map rule.
    let field=Object.hasOwn(rule,key)?rule[key]:rule['*']
    // Event prose is private except for explicitly public event kinds.
    if(field?.['?kind']){
      const choices=field['?kind']
      field=!v.secret&&!v.private&&typeof v.kind==='string'&&Object.hasOwn(choices,v.kind)?choices[v.kind]:undefined
    }
    if(!field)continue
    if(rule['*']&&(field===true||field==='geometry')&&typeof v[key]==='string'&&!patterns.color.test(v[key]))continue
    const value=project(field,v[key])
    if(value!==undefined)out[key]=value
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
export function publicView(kind,packet){
  if(!['A','S','P','H','preferences','signal'].includes(kind)||!packet||typeof packet!=='object'||Array.isArray(packet))return null
  const out=project(schema[kind],packet)
  if(kind==='H'&&packet.error&&!out.error)out.error='That did not work. See Director.'
  return out&&Object.keys(out).length?out:null
}

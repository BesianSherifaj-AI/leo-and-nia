// The catalogue and recipes are usable in the worker without a GL context.
import {lookup,substance,cleanName,catalogueIds,useMaterials} from './material-data.js'
import {sound} from './grid.js'
import {material} from './materials.js'
export {substance,lookup,catalogueIds,useMaterials,categories} from './material-data.js'

export function surface(T,id,s) {
  if(typeof id==='string'&&!s)return material(id)
  const d=typeof id==='object'&&id?.texture&&id?.base?id:substance(id,s)
  return material(d)
}
export const materialHelp='Recipe JSON. action list (optional group), sample, tap with name, save with name, or give with name and to. '+
  'Choose base e.g. oak, jade, clay, copper. color and ink #rrggbb, rough/metal/clear/coat/sheen/iris 0–1, glow 0–8, bumps 0–3, grain degrees, scale metres. '+
  'pattern stripes/checks/dots/rings/twill or sin(3*x+2*y), drawing up to 32 rows of dots and #, layers up to 3 {color,amount}. '+
  'treat polish/sand/glaze/lacquer/rust/burn/dye/alloy, amount 0–1, other dye colour or second metal. Alloys known here: copper with other zinc amount .05–.45, or other tin amount .02–.25. Use saved names in builds. Empty means no change.'
function blend(a,b,t){
  const rgb=c=>c.slice(1).match(/../g).map(v=>parseInt(v,16))
  const y=rgb(b)
  return '#'+rgb(a).map((x,i)=>Math.round(x+(y[i]-x)*t).toString(16).padStart(2,'0')).join('')
}
export function treat(input,op,other,amount=.5,s){
  if(typeof input==='string'&&!lookup(input,s))throw Error('Unknown starting material.')
  const a=typeof input==='object'&&input.texture?structuredClone(input):substance(input,s)
  if(!Number.isFinite(amount)||amount<0||amount>1)throw Error('Use an amount from 0 to 1.')
  const t=amount, mix=(x,y)=>x+(y-x)*t
  const requireGroup=(...groups)=>{if(!groups.includes(a.group))throw Error(op+' does not apply to '+a.name+'.')}
  switch(op){
    case 'alloy':{
      const b=lookup(other,s)
      requireGroup('metal')
      if(b?.group!=='metal'||a.base===b.base||t===0||t===1)throw Error('Choose a different metal and a fraction between 0 and 1.')
      const pair=[a.base,b.base].sort().join('/')
      const cu=a.base==='copper'?1-t:t
      const type=pair==='copper/zinc'&&cu>=.55&&cu<=.95?'brass':pair==='copper/tin'&&cu>=.75&&cu<=.98?'bronze':null
      if(!type)throw Error('Modelled alloys are copper with 5–45% zinc or 2–25% tin by mass.')
      const alloy=substance(type)
      alloy.density=Math.round(1/((1-t)/a.density+t/b.density))
      alloy.color=blend(a.color,b.color,t)
      return {...alloy,id:a.id,name:a.name,process:Math.round(cu*100)+'% copper, '+type+' estimate'}
    }
    case 'burn':
      requireGroup('wood')
      a.color=blend(a.color,'#211d18',t);a.rough=mix(a.rough,.95);a.bumps=mix(a.bumps,1.65)
      a.strength*=1-.65*t;a.density*=1-.35*t;a.floats=a.density<998
      break
    case 'polish':case 'sand':{
      requireGroup('metal','wood','glass','mineral','polymer','finish')
      const polish=op==='polish'
      a.rough=mix(a.rough,polish?.065:.82);a.bumps=mix(a.bumps,polish?.18:1.45)
      a.coat*=1-(polish?0:t)
      break
    }
    case 'rust':{
      const copper=['copper','brass','bronze'].includes(a.base)
      if(!copper&&!['steel','iron','castiron','brushedsteel'].includes(a.base))throw Error('Use iron or steel for rust, copper or bronze for patina.')
      const oxide=substance(copper?'patina':'rust')
      a.color=blend(a.color,oxide.color,t);a.rough=mix(a.rough,oxide.rough)
      a.metal*=1-t;a.brush=(a.brush||0)*(1-t)
      if(t>=.35)a.texture='rust'
      if(!copper)a.strength*=1-.22*t
      break
    }
    case 'glaze':
      if(!['clay','terracotta','tile','ceramic','porcelain','brick'].includes(a.base))throw Error('Glaze needs clay or fired ceramic.')
      if(a.base==='clay'&&t>0)Object.assign(a,substance('terracotta'),{id:a.id,name:a.name,color:a.color})
      a.coat=mix(a.coat,1);a.rough=mix(a.rough,.13);a.bumps*=1-.65*t
      break
    case 'lacquer':
      requireGroup('wood','metal','polymer','finish')
      a.coat=mix(a.coat,1);a.rough=mix(a.rough,.21)
      break
    case 'dye':
      requireGroup('fibre','wood','polymer')
      if(!/^#[0-9a-f]{6}$/i.test(other))throw Error('Choose a dye colour like #347595.')
      a.color=blend(a.color,other,t)
      break
    default:throw Error('Unknown treatment.')
  }
  a.process=op+' '+Math.round(t*100)+'%'
  return a
}
export function describe(d){
  return d.name+' · '+d.density.toFixed(0)+' kg/m³ · '+d.strength.toFixed(1)+' MPa '+d.mode+
    ' · '+d.heat+' W/mK · '+d.conductivity+' S/m · '+(d.floats?'floats':'does not float')+
    ' · '+(d.burns?'combustible':'non-fuel')+' · '+(d.breaks?'brittle or splinters':'yields')+
    ' · friction '+d.friction+' · '+d.sound+(d.process?' · '+d.process:'')
}
export function makeRecipe(s,spec){
  if(!spec||typeof spec!=='object')throw Error('Supply a recipe.')
  const d=substance(spec,s)
  return spec.treat?treat(d,spec.treat,spec.other,spec.amount,s):d
}
export function materialCommand(s,who,cmd){
  try{
    if(cmd==='help')return {ok:true,text:materialHelp}
    if(cmd==='')return {ok:true,text:'No changes.'}
    if(typeof cmd==='string')cmd=JSON.parse(cmd)
    if(!cmd||typeof cmd!=='object')throw Error('Choose list, sample, save or give.')
    const {action='sample',name,base}=cmd
    if(action==='help')return {ok:true,text:materialHelp}
    if(action==='tap'){
      const d=lookup(name||base,s)
      if(!d||!s.grid?.shots)throw Error('Choose a sample on the workshop rack.')
      sound(s,'12,2,0','material',{sound:d.sound,strength:d.strength,density:d.density})
      return {ok:true,text:d.name+' makes a '+d.sound+' when struck. '+describe(d)}
    }
    if(action==='list'){
      const all=[...catalogueIds,...Object.keys(s.materials||{})]
      const items=all.filter(id=>!cmd.group||lookup(id,s)?.group===cmd.group)
      return {ok:true,text:items.join(', ')||'No samples in that group.'}
    }
    if(action==='give'){
      const d=lookup(name,s)
      if(!d?.by||d.by!==who)throw Error('Choose a recipe you own.')
      if(!Object.hasOwn(s.people||{},cmd.to)||who===cmd.to)throw Error('Choose another resident.')
      d.givenTo=[...new Set([...(d.givenTo||[]),cmd.to])]
      s.materialRev=(s.materialRev||0)+1
      return {ok:true,text:cmd.to+' has your '+d.name+' recipe in the shared library.',id:d.id}
    }
    if(action!=='save'&&action!=='sample')throw Error('Choose list, sample, save or give.')
    const spec=action==='sample'&&!base&&name?{...cmd,base:name,name:undefined}:cmd
    const d=makeRecipe(s,spec)
    if(action==='save'){
      const id=cleanName(name)
      const old=s.materials?.[id]
      if(old&&old.by!==who&&who!=='You')throw Error('Choose a new name to make your own copy.')
      if(!old&&Object.keys(s.materials||{}).length>=128)throw Error('The 128 recipe slots are full. Edit your own recipe.')
      Object.assign(d,{id,by:old?.by??who,givenTo:old?.givenTo||[]})
      ;(s.materials??={})[id]=d
      useMaterials(s)
    }
    s.materialSample={by:who,recipe:d}
    s.materialRev=(s.materialRev||0)+1
    return {ok:true,id:d.id,text:(action==='save'?'Saved '+d.id+'. ':'Sample on the workshop wall. ')+describe(d)}
  }catch(e){return {ok:false,text:e instanceof SyntaxError?'Use a JSON material recipe.':e.message}}
}
export function mass(id,cubicMetres,s){
  if(!Number.isFinite(cubicMetres)||cubicMetres<0||!lookup(id,s))throw Error('Use a known material and a volume in cubic metres.')
  return substance(id,s).density*cubicMetres
}
// "material {json}" or "material save NAME base oak treat lacquer amount .4" on one line of the desk.
const recipeWords=new Set(['action','group','name','base','color','ink','metal','rough','clear','coat','sheen','iris','glow','bumps','grain','scale','pattern','treat','amount','other','to'])
export function recipeLine(text){
  const m=/^(?:material|recipe)\s*[:=]?\s+([^]+?)\s*;?$/i.exec(String(text).trim())
  if(!m)return
  if(m[1][0]==='{'){
    try{return JSON.parse(m[1])}catch(e){return {error:'This recipe is not whole JSON: '+e.message}}
  }
  const words=[...m[1].matchAll(/"([^"]*)"|'([^']*)'|([^\s,;=:]+)/g)].map(q=>q[1]??q[2]??q[3]),out={}
  if(/^(?:list|sample|tap|save|give)$/i.test(words[0])){
    out.action=words.shift().toLowerCase()
    if(words.length&&!recipeWords.has(words[0].toLowerCase()))out[out.action==='list'?'group':out.action==='sample'?'base':'name']=words.shift()
  }
  while(words.length){
    const key=words.shift().toLowerCase(),value=words.shift()
    if(!recipeWords.has(key)||value===undefined)return {error:'"'+key+'" is no field of a recipe, or has no value. '+materialHelp}
    out[key]=/^[-+]?\d*\.?\d+$/.test(value)&&!['name','base','color','ink','to'].includes(key)?Number(value):value
  }
  return Object.keys(out).length?out:undefined
}

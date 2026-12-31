export const sizes={low:[1,1_300_000,1024],mid:[1.5,2_600_000,2048],high:[2,5_600_000,4096]}
export const steps={
  low:{detail:1,shadows:'low',effects:'low',surfaces:'low',size:'low',world:'simple'},
  medium:{detail:1,shadows:'medium',effects:'medium',surfaces:'medium',size:'medium',world:'full'},
  high:{detail:2,shadows:'high',effects:'high',surfaces:'high',size:'high',world:'full'}
}
export const shadowSteps={
  off:{shadow:1,far:0,cast:false},low:{shadow:768,far:0},
  medium:{shadow:2048,far:1024},high:{shadow:3072,far:1536}
}
const valid=(value,values)=>values.includes(value)
const fields={shadows:['off','low','medium','high'],effects:['low','medium','high'],surfaces:['low','medium','high'],size:['low','medium','high'],world:['simple','full']}
export function readGraphics(prefs={}){
  const q=prefs.quality
  const fallback=q==='low'?steps.low:q==='high'?{...steps.high,detail:1}:steps.medium
  const saved=prefs.graphics
  const chosen=!!saved&&saved.base===q&&typeof saved==='object'
  if(!chosen)return {...fallback,auto:true,chosen:false}
  const state={...fallback}
  for(const [key,values] of Object.entries(fields))state[key]=valid(saved[key],values)?saved[key]:steps.medium[key]
  state.detail=Number.isInteger(saved.detail)&&saved.detail>=1&&saved.detail<=5?saved.detail:steps.medium.detail
  state.auto=saved.auto===true
  state.chosen=true
  return state
}
export function stepOf(state){
  for(const name of ['low','medium','high'])if(Object.keys(steps[name]).every(k=>state[k]===steps[name][k]))return name
  return 'custom'
}
export function resolveGraphics(prefs={}){
  const state=readGraphics(prefs)
  if(!state.chosen)return {base:sizes[prefs.quality]||sizes.mid,surfaces:undefined,picture:null,auto:true,chosen:false}
  const base=sizes[state.size==='medium'?'mid':state.size]
  return {base:[base[0],base[1],({low:1024,medium:2048,high:4096})[state.effects]],
    surfaces:({low:'low',medium:'high',high:'cinema'})[state.surfaces],
    picture:{detail:state.detail,shadows:state.shadows,auto:state.auto},auto:state.auto,chosen:true}
}
export function startQuality(prefs={}){
  const state=readGraphics(prefs)
  if(state.chosen)return state.world==='simple'?'low':state.surfaces==='high'?'cinema':'high'
  return ({low:'low',high:'cinema'})[prefs.quality]||'high'
}
// The old list in Settings writes only prefs.quality. Its choice replaces the single switches, except the owner's no to automatic lowering.
export function adopt(prefs={}){
  const saved=prefs.graphics
  if(!saved||typeof saved!=='object'||saved.base===prefs.quality)return false
  if(saved.auto===false){
    prefs.graphics={...readGraphics({quality:prefs.quality}),auto:false,base:prefs.quality}
    delete prefs.graphics.chosen
  }else delete prefs.graphics
  return true
}
export function pictureTier(tiers,tier,ceiling,choice){
  if(!choice)return tiers[tier]
  const q=tiers[tier],limit=shadowSteps[choice.shadows]
  const lowered=tier!==ceiling
  return {...q,...limit,shadow:lowered?Math.min(limit.shadow,q.shadow):limit.shadow,
    far:lowered?Math.min(limit.far,q.far):limit.far}
}
export function detailSize(w,h,n){return n<=1?[w,h]:[Math.round(w*Math.sqrt(n)),Math.round(h*Math.sqrt(n))]}
export function detailFits(w,h,n,limits){const [a,b]=detailSize(w,h,n);return a<=limits.side&&b<=limits.side}
export function createGraphics({prefs,save=()=>{},apply=()=>({ok:true})}){
  const view=()=>({...readGraphics(prefs),step:stepOf(readGraphics(prefs))})
  // Only a higher picture detail can be refused. Every other switch works also while the stored detail does not fit.
  const update=(before,raised=false)=>{
    const result=apply()
    if(result?.ok){save();return result}
    if(!raised){save();return {...result,ok:true}}
    prefs.quality=before.quality
    if(before.has)prefs.graphics=before.graphics
    else delete prefs.graphics
    // What the picture really stays at, in case the card refuses the old step now too.
    return {...result,now:apply()?.drawn}
  }
  const snapshot=()=>({quality:prefs.quality,has:Object.hasOwn(prefs,'graphics'),graphics:prefs.graphics})
  function step(name){
    if(!['low','medium','high'].includes(name))return {ok:false,invalid:true}
    const before=snapshot(),current=readGraphics(prefs)
    if(name==='medium'){
      if(current.chosen&&!current.auto)prefs.graphics={...steps.medium,auto:false,base:'mid'}
      else delete prefs.graphics
      prefs.quality='mid'
    }
    else{prefs.quality=name;prefs.graphics={...steps[name],auto:current.chosen?current.auto:false,base:name}}
    return update(before,name!=='medium'&&steps[name].detail>current.detail)
  }
  function set(key,value){
    if(key==='auto'?typeof value!=='boolean':key==='detail'?(!Number.isInteger(value)||value<1||value>5):fields[key]?!valid(value,fields[key]):true)return {ok:false,invalid:true}
    const before=snapshot(),current=readGraphics(prefs)
    prefs.graphics={...current,[key]:value,auto:key==='auto'?value:current.chosen?current.auto:false,base:prefs.quality}
    delete prefs.graphics.chosen
    return update(before,key==='detail'&&value>=current.detail)
  }
  // One pair for the Graphics place: every switch, the overall step included, by its name.
  const get=name=>view()[name],change=(name,value)=>name==='step'?step(value):set(name,value)
  function restore(saved){
    if(!saved)return {ok:false}
    const before=snapshot()
    prefs.quality=saved.quality
    if(saved.has)prefs.graphics=saved.graphics
    else delete prefs.graphics
    return update(before)
  }
  return {view,step,set,get,change,snapshot,restore} // dock
}

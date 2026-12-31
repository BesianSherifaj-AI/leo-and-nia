// Every spare pen is a pen. Small things the residents make are items as well, called t1, t2 …
// The answer for a text id is remembered: hands, sight and physics ask for every item many times per step.
const LIMIT=4096
function remembered(find){
  const known=new Map()
  return id=>{
    let found=known.get(id)
    if(found===undefined&&!known.has(id)){
      found=find(id)
      if(typeof id==='string'){
        if(known.size>=LIMIT)known.clear()
        known.set(id,found)
      }
    }
    return found
  }
}
export const kindOf=remembered(id=>/^t\d+$/.test(id)?'thing':String(id).replace(/\d+$/,''))
const measure=(table,small)=>id=>table[id]??table[kindOf(id)]??(kindOf(id)==='thing'?small:undefined)
const sized=(table,small)=>{
  const find=remembered(measure(table,small))
  return new Proxy(table,{get:(o,k)=>typeof k!=='string'?undefined:find(k),has:(o,k)=>k in o||kindOf(k)==='thing'})
}
// Real sizes in metres. This is the only table: physics, hands, pictures and sight all read it.
// h is half the height of a thing at rest, width and depth are half of its footprint.
const heights={phone:.006,apple:.042,egg:.028,grain:.012,seed:.008,crumb:.008,fishfood:.014,pen:.008,eraser:.02,spray:.1,cube:.26,ball:.12,orange:.045,block:.15,football:.11}
export const h=sized(heights,.12)
const flatSize={phone:.038,apple:.042,egg:.035,grain:.018,seed:.012,crumb:.015,fishfood:.022,pen:.06,eraser:.065,spray:.034,cube:.26,ball:.12,orange:.045,block:.15,football:.11}
export const width=sized(flatSize,.12)
const depths={...flatSize,phone:.079,pen:.008,eraser:.026}
export const depth=sized(depths,.12)
export const mass=sized({phone:.188,apple:.18,egg:.06,grain:.01,seed:.004,crumb:.004,fishfood:.02,pen:.045,eraser:.12,spray:.28,cube:2.8,ball:.38,orange:.24,block:.65,football:.43},.3)
// The same tables without the proxy, for the loops that run over every item.
const heightOf=remembered(measure(heights,.12)),widthOf=remembered(measure(flatSize,.12)),depthOf=remembered(measure(depths,.12))
export const itemHeight=(id,b)=>b?.half?.[1]??heightOf(id)
export const itemWidth=(id,b)=>b?.half?.[0]??widthOf(id)
export const itemDepth=(id,b)=>b?.half?.[2]??depthOf(id)

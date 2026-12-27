// Every spare pen is a pen. Small things the residents make are items as well, called t1, t2 …
export const kindOf=id=>/^t\d+$/.test(id)?'thing':String(id).replace(/\d+$/,'')
const sized=(table,small)=>new Proxy(table,{get:(o,k)=>typeof k!=='string'?undefined:o[k]??o[kindOf(k)]??(kindOf(k)==='thing'?small:undefined),has:(o,k)=>k in o||kindOf(k)==='thing'})
// Real sizes in metres. This is the only table: physics, hands, pictures and sight all read it.
// h is half the height of a thing at rest, width and depth are half of its footprint.
export const h=sized({phone:.006,apple:.042,egg:.028,grain:.012,seed:.008,crumb:.008,fishfood:.014,pen:.008,eraser:.02,spray:.1,cube:.26,ball:.12,orange:.045,block:.15,football:.11},.12)
const flatSize={phone:.038,apple:.042,egg:.035,grain:.018,seed:.012,crumb:.015,fishfood:.022,pen:.06,eraser:.065,spray:.034,cube:.26,ball:.12,orange:.045,block:.15,football:.11}
export const width=sized(flatSize,.12)
export const depth=sized({...flatSize,phone:.079,pen:.008,eraser:.026},.12)
export const mass=sized({phone:.188,apple:.18,egg:.06,grain:.01,seed:.004,crumb:.004,fishfood:.02,pen:.045,eraser:.12,spray:.28,cube:2.8,ball:.38,orange:.24,block:.65,football:.43},.3)
export const itemHeight=(id,b)=>b?.half?.[1]??h[id]
export const itemWidth=(id,b)=>b?.half?.[0]??width[id]
export const itemDepth=(id,b)=>b?.half?.[2]??depth[id]

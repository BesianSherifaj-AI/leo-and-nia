// Every spare pen is a pen. Small things the residents make are items as well, called t1, t2 …
export const kindOf=id=>/^t\d+$/.test(id)?'thing':String(id).replace(/\d+$/,'')
const sized=(table,small)=>new Proxy(table,{get:(o,k)=>typeof k!=='string'?undefined:o[k]??o[kindOf(k)]??(kindOf(k)==='thing'?small:undefined),has:(o,k)=>k in o||kindOf(k)==='thing'})
export const h=sized({apple:.11,pen:.035,eraser:.07,spray:.10,cube:.26,ball:.16,orange:.12,block:.15,football:.13},.12)
// Floor contacts use the rendered heights. Horizontal footprints also account
// for a pen lying on its side, a narrow spray can, and the rectangular eraser.
const flatSize={apple:.11,pen:.15,eraser:.115,spray:.073,cube:.26,ball:.16,orange:.12,block:.15,football:.13}
export const width=sized(flatSize,.12)
export const depth=sized({...flatSize,pen:.063,eraser:.065},.12)
export const mass=sized({apple:.18,pen:.045,eraser:.12,spray:.28,cube:2.8,ball:.38,orange:.24,block:.65,football:.43},.3)

import {seat,seatScrew} from './fastening.js'

const plain=v=>v!==null&&typeof v==='object'&&
  (Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null)
const exists=(items,id)=>typeof id==='string'&&id.trim()&&id!=='prototype'&&
  !Object.hasOwn(Object.prototype,id)&&Object.hasOwn(items,id)&&plain(items[id])

// Rebuild from validated physical fields only. Preserve the shared contact sequence
// so that contacts from before the save cannot drive a fastener a second time.
export function restoreFasteners(s){
  if(!Object.hasOwn(s,'fasteners'))return
  const saved=s.fasteners,items=s.items,clean={}
  if(plain(saved)&&plain(items))for(const [id,row] of Object.entries(saved)){
    if(!plain(row)||!exists(items,id)||!exists(items,row.woodId))continue
    const nail=Object.hasOwn(row,'nailId')
    if(nail===Object.hasOwn(row,'screwId')||(nail?row.nailId:row.screwId)!==id)continue
    const counter=nail?'lastStrike':'lastTurn'
    if(!Number.isSafeInteger(row[counter])||row[counter]<0||
      !Number.isFinite(row.depthM)||row.depthM<0)continue
    try{
      const fresh=nail?seat(row):seatScrew(row)
      if(row.depthM>fresh.lengthM)continue
      fresh.depthM=row.depthM
      fresh[counter]=row[counter]
      clean[id]=fresh
    }catch(error){
      if(!(error instanceof RangeError))throw error
    }
  }
  s.fasteners=clean
}

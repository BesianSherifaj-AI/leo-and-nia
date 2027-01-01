// Each built device owns its lifetime electrical totals. A replaced cell or a
// fresh cell in an older save establishes its baseline before current flows.
import {create,dtMax,step} from './energy-book.js'

const zero=create().totals

export function readEnergy(device){
  return {...(device?.energyJ??zero)}
}

export function commitEnergy(device,beforeChargeJ){
  const account={chargeJ:beforeChargeJ,totals:device.energyJ??zero}
  try{
    device.energyJ=step(account,device,dtMax).totals
  }catch(error){
    // Keep the last complete account when a measurement is unusable.
    if(!(error instanceof RangeError))throw error
    device.energyRejected=(device.energyRejected??0)+1
  }
}

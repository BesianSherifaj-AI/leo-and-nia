// Use the one-piece body bind. Keep the resident id separate from the filename.
import {restingArms} from '../../web/studio-body.js'
import {loadRig} from '../rig.mjs'
export async function movementRig(name){
  const id=name.toLowerCase(),b=await loadRig('body-'+id)
  if(Object.keys(b.bones).length!==101||!b.marks.palm_l)throw Error('Unexpected body bind for '+name)
  b.who=id
  b.settle=restingArms(b.bones,b.rest)
  return b
}

import {isMachine} from '../circuits.js'
import {lights} from '../machineKit.js'

const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const id=value=>typeof value==='string'&&/^[\w-]{1,40}$/.test(value)&&!Object.hasOwn(Object.prototype,value)
const point=value=>[value?.x,value?.y,value?.z].every(Number.isFinite)
const available=value=>point(value)&&!value.hidden&&!value.lost
const finished=t=>Array.isArray(t?.parts)&&t.done===t.parts.length
const refuse=text=>({ok:false,text})

// The host supplies placed IDs. Calibration lives in the solved circuit's lumen output.
export function installMeter(s,request){
  if(!record(s)||!record(request))return refuse('Choose a placed meter prop and lamp.')
  const sim=s.worldSim,config=sim?.environmentMeter
  if(sim!==undefined&&(!record(sim)||sim.version!==1)||
    config!==undefined&&(!record(config)||config.version!==1||!id(config.readerItem)))
    return refuse('The existing meter configuration cannot be edited.')
  const tone=config?.tone
  if(tone!==undefined&&(!record(tone)||!id(tone.thing)||!id(tone.part)||
    !Number.isInteger(tone.note)||tone.note<0||tone.note>24||!Number.isFinite(tone.dbAt1m)))
    return refuse('The existing tone binding cannot be preserved as a calibrated source.')
  const readerItem=request?.readerItem,lamp=request?.lamp
  if(!id(readerItem)||!id(lamp?.thing)||!id(lamp.part)||readerItem===lamp.thing)
    return refuse('Choose a meter prop and a separate lamp part.')
  if(config&&config.readerItem!==readerItem)return refuse('Another prop is already installed as the meter.')
  const belongsToMeter=key=>key===readerItem||key===lamp.thing
  if(belongsToMeter(sim?.compass?.readerItem)||
    Array.isArray(sim?.compass?.coils)&&sim.compass.coils.some(coil=>belongsToMeter(coil?.thing))||
    Object.values(sim?.consoleLinks??{}).some(rig=>Object.values(rig?.devices??{}).some(belongsToMeter)))
    return refuse('Choose props outside the compass and console rigs.')
  const reader=s.things?.find(t=>t.id===readerItem)
  if(!finished(reader)||!reader.parts.length||reader.big||reader.size!=='hand'||isMachine(reader)||
    reader.food||reader.benchKind||reader.does?.length||!available(s.items?.[readerItem]))
    return refuse('Choose a finished, available hand prop for the meter.')
  const machine=s.things.find(t=>t.id===lamp.thing),item=s.items?.[lamp.thing]
  const part=Array.isArray(machine?.parts)&&machine.parts.find(p=>p?.id===lamp.part)
  const device=s.work?.devices?.[lamp.thing],signal=device?.signals?.[lamp.part]
  if(!isMachine(machine)||!finished(machine)||!available(item??(machine.big?machine:null))||
    !lights.has(part?.kind)||part.kind==='laser'||signal?.powered!==true||
    !Number.isFinite(signal.lit)||signal.lit<=0||!Number.isFinite(signal.lumens)||signal.lumens<=0)
    return refuse('Choose a finished lamp that is powered and lit.')
  const pose=device.pose?.[lamp.part]
  const located=pose||device.physics?point(pose):
    Array.isArray(part.at)&&part.at.length===3&&part.at.every(Number.isFinite)&&Number.isFinite(machine.yaw??0)
  if(!located||device.physics&&!['running','held'].includes(device.physics))
    return refuse('The lamp has no current position.')
  const world=s.worldSim??={version:1}
  world.environmentMeter={...config,version:1,readerItem,lamp:{thing:lamp.thing,part:lamp.part}}
  return {ok:true,text:'Installed the meter for '+machine.name+' ('+lamp.part+').'}
}

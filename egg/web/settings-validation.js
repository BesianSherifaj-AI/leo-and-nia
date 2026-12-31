import {weathers,moods} from './places.js'
import {settingsObject} from './settings-transaction.js'

const choices=(...values)=>v=>values.includes(v)
const flag=v=>typeof v==='boolean'
const within=(low,high)=>v=>Number.isFinite(v)&&v>=low&&v<=high
const text=v=>typeof v==='string'&&v.length<=4096
export const powerKeys=['run','jump','highJump','fly','teleport','carry','thought','search','read']
const motion={mode:choices('off','list','sheet','both'),tiles:choices(4,6,9,12,20,40),
  width:Number.isInteger,cadence:choices('fixed','change'),marks:choices('none','diff','arrows')}
const powers=Object.fromEntries(powerKeys.map(key=>[key,flag]))
const goal={label:text,target:Number.isFinite,now:Number.isFinite,mode:choices('builds','manual')}
const world={
  motion,auto:flag,approve:flag,voice:flag,names:flag,bubbles:flag,captions:flag,
  bodies:choices('real','simple'),hidePlace:flag,gather:flag,figures:flag,thoughts:flag,freeEnergy:flag,deepCost:within(0,100),deepCooldown:within(0,7200),deepSeconds:within(30,600),
  powers,manner:choices('ask','order'),wishes:choices('free','always'),
  printer:Number.isFinite,memory:Number.isFinite,chatty:Number.isFinite,poll:Number.isFinite,
  book:Number.isFinite,heat:Number.isFinite,language:text,title:text,goal
}
const sim={speed:Number.isFinite,paused:flag}
const sky={hour:Number.isFinite,rate:Number.isFinite,sync:flag,weather:choices(...weathers),stay:flag,lights:choices(...moods)}

function fields(value){
  if(!settingsObject(value)||![null,Object.prototype].includes(Object.getPrototypeOf(value)))return null
  const keys=Reflect.ownKeys(value)
  if(!keys.length||keys.some(key=>{
    const field=Object.getOwnPropertyDescriptor(value,key)
    return typeof key!=='string'||!field.enumerable||!Object.hasOwn(field,'value')
  }))return null
  return keys
}

export function validateSettingsPatch(scope,patch){
  const types=scope==='world.sky'?sky:scope==='world.sim'?sim:world
  const keys=fields(patch)
  if(!keys)return 'invalid_value'
  for(const key of keys){
    if(!Object.hasOwn(types,key))return 'unknown_key'
    const rule=types[key],value=patch[key]
    if(typeof rule==='function'){
      if(!rule(value))return 'invalid_value'
    }else{
      const members=fields(value)
      if(!members||members.some(member=>!Object.hasOwn(rule,member)||!rule[member](value[member])))return 'invalid_value'
    }
  }
}

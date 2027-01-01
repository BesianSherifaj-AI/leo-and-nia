// What a resident feels of their own water and sleep. Apart from physiology-live.js, which needs
// senses.js, so that senses.js can read it without an import circle.
import {read} from './physiology.js'

// Worlds whose physiology stands still after a fault, with the reason. Written by physiology-live.js.
export const off=new WeakMap()

// Read only this resident's saved needs. Looking never initializes or advances a save.
export function physiologyWords(s,n){
  const sim=s.worldSim,state=sim?.physiology
  if(!Object.hasOwn(s.minds||{},n)||n==='You'||s.practiceRoom||off.has(s)||sim?.version>1)return ''
  const needs=read(state,n,s.sky?.hour)
  if(!needs)return ''
  const {thirst,sleepFelt}=needs
  const felt=[]
  if(thirst>0)felt.push('thirsty')
  if(sleepFelt&&sleepFelt!=='awake')felt.push(sleepFelt)
  return felt.length?' You feel '+felt.join(' and ')+'.':''
}

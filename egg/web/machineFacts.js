import {partSpec} from './circuits.js'
// What a close look at a running machine shows, in plain words with the measured values.
// Facts only. What they mean for the plan is for the resident to decide.
const amount=(v,unit)=>{const n=Number(v)||0;return (Math.abs(n)>=100?Math.round(n):+n.toPrecision(2))+' '+unit}
const turning=q=>Math.abs(q.radSec||0)>.05
export function partFact(p,q={},charge){
  switch(p.kind){
    case 'battery':{
      const full=partSpec(p).ratings.J,left=charge??q.chargeJ??full,share=Math.max(0,Math.min(1,left/full))
      const flow=q.chargingA>1e-4?'charging with '+amount(q.chargingA,'A'):q.amps>1e-4?'giving '+amount(q.amps,'A'):share>.9999?'takes no more charge':'no current flows'
      return p.id+' battery '+(share>.9999?'full':share<1e-6?'empty':(share*100).toFixed(share<.1?1:0)+'% full')+', '+flow
    }
    case 'generator':return p.id+' generator '+(turning(q)?'turning, '+(q.watts>1e-5?amount(q.plus,'V')+', '+amount(q.watts,'W')+' made':'makes no power'):'stands still')
    case 'windWheel':return p.id+' wind wheel '+(turning(q)?'turning':'stands still')+(Number.isFinite(q.windMps)?', wind '+amount(q.windMps,'m/s'):'')
    case 'motor':return p.id+' motor '+(turning(q)?'running':q.powered?'has power but stands still':'has no power')
  }
  return ''
}
export function machineFacts(parts,signals={},charges={}){
  return parts.map(p=>partFact(p,signals[p.id],charges[p.id])).filter(Boolean)
}

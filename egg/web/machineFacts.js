import {partSpec} from './circuits.js'
import {lights,controls,sticks} from './machineKit.js'
// What a close look at a running machine shows, in plain words with the measured values.
// Facts only. What they mean for the plan is for the resident to decide.
const amount=(v,unit)=>{const n=Number(v)||0;return (Math.abs(n)>=100?Math.round(n):+n.toPrecision(2))+' '+unit}
const plain=v=>(+v||0).toFixed(2).replace(/\.?0+$/,'')
const turning=q=>Math.abs(q.radSec||0)>.05
const water=v=>v>1e-6?amount(v,'litres a second'):''
export function partFact(p,q={},charge){
  if(lights.has(p.kind)){
    const lit=Math.round(100*(q.lit||0))
    return p.id+' '+p.kind+' '+(lit>0?'lit at '+lit+'%':'dark, '+(q.powered?'it has power and its input is '+(+(q.in||0)).toFixed(2).replace(/\.?0+$/,''):'it has no power'))
  }
  if(controls.has(p.kind)&&!sticks.has(p.kind)&&q.out!==undefined)return p.id+' '+p.kind+' at '+(+q.out).toFixed(2).replace(/\.?0+$/,'')
  switch(p.kind){
    case 'battery':{
      const full=partSpec(p).ratings.J,left=charge??q.chargeJ??full,share=Math.max(0,Math.min(1,left/full))
      const flow=q.chargingA>1e-4?'charging with '+amount(q.chargingA,'A'):q.amps>1e-4?'giving '+amount(q.amps,'A'):share>.9999?'takes no more charge':'no current flows'
      return p.id+' battery '+(share>.9999?'full':share<1e-6?'empty':(share*100).toFixed(share<.1?1:0)+'% full')+', '+flow
    }
    case 'generator':return p.id+' generator '+(turning(q)?'turning, '+(q.watts>1e-5?amount(q.plus,'V')+', '+amount(q.watts,'W')+' made':'makes no power'):'stands still')
    case 'windWheel':return p.id+' wind wheel '+(turning(q)?'turning':'stands still')+(Number.isFinite(q.windMps)?', wind '+amount(q.windMps,'m/s'):'')
    case 'tank':return Number.isFinite(q.litres)?p.id+' tank holds '+amount(q.litres,'litres'):''
    case 'pump':return p.id+' pump '+(water(q.flowLps)?'moves '+water(q.flowLps):q.powered?'has power but moves no water':'has no power')
    case 'valve':return Number.isFinite(q.open)?p.id+' valve '+(q.open>.995?'open':q.open<.005?'closed':'open to '+Math.round(q.open*100)+'%')+(water(q.flowLps)?', '+water(q.flowLps)+' flow through':''):''
    case 'sprinkler':case 'tap':return p.id+' '+p.kind+' '+(q.open<.005?'closed, ':'')+(water(q.flowLps||q.inLps)?'gives '+water(q.flowLps||q.inLps):'gives no water')
    case 'winch':return Number.isFinite(q.ropeM)?p.id+' winch '+(turning(q)?'turning':'stands still')+', '+q.ropeM.toFixed(2)+' m of rope out of '+amount(partSpec(p).ratings.strokeM,'m')+(q.forceN>1e-3?', pulls with '+amount(q.forceN,'N')+', enough to lift '+amount(q.forceN/9.81,'kg'):''):''
    // Both ends of a radio say what passes and on which channel, so that a mismatch can be seen.
    case 'transmitter':return p.id+' transmitter '+(q.powered?'sends '+plain(q.in)+' on channel '+(q.channel??partSpec(p).ratings.channel):'has no power')
    case 'receiver':return p.id+' receiver '+(q.powered?'gives '+plain(q.out)+' at its out from channel '+(q.channel??partSpec(p).ratings.channel):'has no power')
    case 'motor':return p.id+' motor '+(turning(q)?'running':q.powered?q.stall?'pushes with all its force but something blocks it':'has power but stands still'+(Number.isFinite(q.in)&&Math.abs(q.in)<.005?', its in gets 0':''):'has no power')+(q.bare?', nothing sits on its shaft':'')
  }
  return ''
}
export function machineFacts(parts,signals={},charges={}){
  return parts.map(p=>partFact(p,signals[p.id],charges[p.id])).filter(Boolean)
}

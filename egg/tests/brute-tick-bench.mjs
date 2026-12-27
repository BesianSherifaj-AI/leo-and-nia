import {createWorld,housing,tick} from '../web/engine.js'
import {addResident} from '../web/cast.js'

const quantile=(values,q)=>{
  const sorted=[...values].sort((a,b)=>a-b)
  return Number((sorted[Math.ceil(sorted.length*q)-1]||0).toFixed(4))
}
const summarize=values=>({samples:values.length,p50Ms:quantile(values,.5),p99Ms:quantile(values,.99),maxMs:Number(Math.max(...values).toFixed(4))})
function world(residents){
  const s=createWorld(),home=housing(s)
  for(let i=3;i<=residents;i++)addResident(s,'R'+i,{},home)
  return s
}
function measure(residents,dt){
  const s=world(residents),cold=[],steady=[]
  for(let i=0;i<1200;i++){
    const start=performance.now();tick(s,dt);const ms=performance.now()-start
    if(i<100)cold.push(ms)
    else if(i>=200)steady.push(ms)
  }
  return {residents,dt,cold:summarize(cold),steady:summarize(steady)}
}

console.log(JSON.stringify([measure(2,.015),measure(8,.015),measure(2,.15),measure(8,.15)],null,2))

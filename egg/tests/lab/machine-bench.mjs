// 200 live parts across four bench-sized devices. Measure real 100 ms samples,
// not the intervening no-op frames. Exclude compilation and log I/O.
import {ready,advance,dispose,sample} from '../../web/mechanics.js'
import {runDevices} from '../../web/circuits.js'
const s={time:0,sky:{hour:12},things:[],people:{},items:{}}
for(let j=0;j<4;j++){
  const parts=[{id:'b',kind:'battery',size:'large'}],links=[]
  for(let i=1;i<50;i++){
    const id='a'+i,kind=['clock','light','bulb','switch','counter','temperature','strip','gps','memory','relay'][i%10]
    parts.push({id,kind,at:[(i%7)*.05,0,Math.floor(i/7)*.05]})
    for(const pin of ['plus','minus'])links.push({a:'b.'+pin,b:id+'.'+pin})
    if(i%10===4)links.push({a:'a'+(i-1)+'.out',b:id+'.in'})
  }
  s.things.push({v:2,id:'bench'+j,x:-16+2*j,y:0,z:4,parts,links,done:50})
}
const times=[]
for(let i=0;i<1300;i++){
  s.time+=.1
  const a=performance.now(),out=runDevices(s,.1),dt=performance.now()-a
  if(i>=300)times.push(dt)
  if(out.signals.bench0?.a49?.plus!==6)throw Error(JSON.stringify(out.faults.bench0))
}
times.sort((a,b)=>a-b)
console.log('200 parts 1000 electrical samples after warmup, ms. Median',times[500].toFixed(3),'mean',(times.reduce((a,b)=>a+b,0)/1000).toFixed(3),'p95',times[950].toFixed(3),'max',times[999].toFixed(3))
for(const t of s.things){
  t.parts[1]={id:'a1',kind:'motor',at:[0,.05,0]}
  t.parts[2]={id:'a2',kind:'frame',at:[.15,-.07,.15],size:[.41,.02,.4]}
  t.links=t.links.filter(l=>!l.b.startsWith('a2.'))
  t.links.push({a:'a3.out',b:'a1.in'})
  for(const p of t.parts)if(p.kind!=='frame')t.links.push({a:'a2.mount',b:p.id+'.mount'})
}
await ready(s)
times.length=0
for(let i=0;i<420;i++){
  s.time+=1/60
  const a=performance.now()
  advance(s,1/60,{},runDevices(s,1/60,sample(s)).drives)
  if(i>=120)times.push(performance.now()-a)
}
if(Object.values(s.work.devices).some(d=>d.physics!=='running'))throw Error(JSON.stringify(s.work.devices.bench0.physicsFaults))
times.sort((a,b)=>a-b)
console.log('200 parts on four settled frames, 300 combined 60 Hz steps, ms. Median',times[150].toFixed(3),'mean',(times.reduce((a,b)=>a+b,0)/300).toFixed(3),'p95',times[285].toFixed(3),'max',times.at(-1).toFixed(3))
dispose(s)

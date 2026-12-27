import test from 'node:test'
import assert from 'node:assert/strict'
import {flow} from '../web/fluid.js'

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' vs '+b)
const ratings={
  tank:{litres:1},pump:{kPa:24,Lps:1},tap:{Lps:1},sprinkler:{Lps:1},
  pipe:{Lps:.8},valve:{Lps:.8},waterWheel:{Lps:.6},water:{},
  airPiston:{areaM2:.002,strokeM:.08},waterPiston:{areaM2:.002,strokeM:.08}
}
function rig(layout,tubes){
  const parts=Object.entries(layout).map(([id,kind])=>({id,kind,params:{}}))
  const specs=new Map(parts.map(({id,kind})=>{
    const ports={inlet:{type:'fluid'}}
    if(['pump','tank','pipe','valve','waterWheel'].includes(kind))ports.outlet={type:'fluid'}
    return [id,{ratings:ratings[kind],ports,size:[.1,.2,.1]}]
  }))
  const links=tubes.map(([a,b],i)=>i%2?{b:a+'.outlet',a:b+'.inlet'}:{a:a+'.outlet',b:b+'.inlet'})
  const d={}
  function step(inputs={},sensors={}){
    const signals=Object.fromEntries(parts.map(({id})=>[id,{powered:true,plus:6,...inputs[id]}]))
    const faults=[]
    flow({parts,specs,links,d,signals,sensors,faults})
    for(const q of Object.values(signals))for(const v of Object.values(q))if(typeof v==='number')assert.ok(Number.isFinite(v))
    return {...signals,faults}
  }
  return {parts,d,step}
}

test('a tee shares one restriction, stops on loss of power and drains only the remaining litres',()=>{
  const {parts,d,step}=rig({t:'tank',p:'pump',h:'pipe',a:'tap',b:'sprinkler'},['tp','ph','ha','hb'])
  parts[0].params.fill=.1
  let q=step()
  close(q.t.litres,.02)
  close(q.a.flowLps,.4)
  close(q.b.flowLps,.4)
  close(q.p.flowLps,q.h.flowLps)
  assert.ok(q.a.pressureKPa>=24)
  q=step({p:{powered:false}})
  close(q.b.flowLps,0)
  close(q.a.pressureKPa,0)
  close(q.t.litres,.02)
  q=step()
  close(q.a.flowLps+q.b.flowLps,.2)
  close(d.litres.t,0)
  assert.ok(q.faults.some(f=>f.part==='t'&&f.code==='empty'))
  q=step()
  close(q.a.flowLps,0)
  assert.ok(q.faults.some(f=>f.part==='p'&&f.port==='inlet'&&f.code==='dry'&&f.text))
})

test('manual and wired valves, pump drive, dead pressure and a passive wet probe',()=>{
  const {step,parts}=rig({t:'tank',p:'pump',v:'valve',a:'tap',w:'water'},['tp','pv','va','vw'])
  parts[2].params.open=.5
  let q=step()
  close(q.v.flowLps,.4)
  close(q.w.flowLps,0)
  close(q.w.out,1)
  q=step({p:{plus:3,in:.5},v:{in:1}})
  close(q.p.flowLps,.25)
  close(q.a.pressureKPa,6+q.t.pressureKPa)
  q=step({v:{powered:false,in:1}},{w:{wet:.35}})
  close(q.p.flowLps,0)
  close(q.w.out,.35)
  assert.ok(q.p.pressureKPa>0)
  assert.ok(q.faults.some(f=>f.part==='p'&&f.code==='blocked'))
  q=step({v:{in:0}})
  close(q.w.out,0)
  close(q.a.flowLps,0)
})

test('a full reservoir can circulate through a wheel, but a bare hose loop cannot power itself',()=>{
  const {step}=rig({t:'tank',p:'pump',w:'waterWheel',h:'pipe'},['tp','pw','wh','ht','hw'])
  for(let i=0;i<20;i++){
    const q=step()
    close(q.t.inLps,.6)
    close(q.t.litres,1)
    close(q.w.flowLps,q.p.flowLps)
    assert.ok(q.w.watts>0&&q.w.watts<=q.p.flowLps*24)
    close(q.w.watts,(q.w.pressureKPa-q.h.pressureKPa)*q.w.flowLps)
  }
  const stop=step({p:{in:0}})
  close(stop.w.watts,0)
  const loop=rig({p:'pump',w:'waterWheel',h:'pipe'},['pw','wh','hp']).step()
  close(loop.w.watts,0)
  assert.ok(loop.faults.some(f=>f.code==='dry'))
})

test('refilling stops at tank capacity and conserves both volumes across a reload',()=>{
  const {step,d,parts}=rig({t:'tank',p:'pump',b:'tank'},['tp','pb'])
  parts[2].params.fill=.85
  let q=step()
  close(q.b.litres,.95)
  d.litres=JSON.parse(JSON.stringify(d.litres))
  q=step()
  close(q.b.litres,1)
  close(q.b.inLps,.5)
  close(q.t.litres,.85)
  q=step()
  close(q.p.flowLps,0)
  close(q.t.litres+q.b.litres,1.85)
})

test('gravity equalises linked tanks without oscillating or driving a self-return',()=>{
  const {step,parts}=rig({a:'tank',b:'tank'},['ab','ba','aa'])
  parts[1].params.fill=0
  let q=step()
  close(q.a.litres,.5)
  close(q.b.litres,.5)
  q=step()
  close(q.a.flowLps,0)
  close(q.b.flowLps,0)
})

test('two parallel paths to one tap can share the load without exceeding demand',()=>{
  const {step}=rig({t:'tank',p:'pump',a:'pipe',b:'pipe',c:'tap'},['tp','pa','pb','ac','bc'])
  const q=step()
  close(q.c.flowLps,1)
  close(q.a.flowLps+q.b.flowLps,q.c.flowLps)
  assert.ok(q.a.flowLps<=.8&&q.b.flowLps<=.8)
  close(q.t.litres,.9)
})

test('a narrow third branch releases its unused share to both neighbours in either link order',()=>{
  const tubes=['tp','pa','pv','vb','pc']
  for(const links of [tubes,[...tubes].reverse()]){
    const {step}=rig({t:'tank',p:'pump',a:'tap',v:'valve',b:'tap',c:'tap'},links)
    const q=step({v:{in:.125}})
    close(q.a.flowLps,.45)
    close(q.b.flowLps,.1)
    close(q.c.flowLps,.45)
    close(q.p.flowLps,1)
  }
})

test('piston swept volume, pressure force, end stop, return and fluid separation',()=>{
  for(const air of [false,true]){
    const {step}=rig({p:'pump',a:'airPiston',w:'waterPiston',...air?{}:{t:'tank'}},air?['pa','pw']:['tp','pa','pw'])
    const id=air?'a':'w'
    let q=step()
    close(q[id].extensionM,.05)
    close(q[id].forceN,2*q.p.pressureKPa)
    close(q[air?'w':'a'].extensionM,0)
    q=step()
    close(q[id].extensionM,.08)
    close(q.p.flowLps,.6)
    q=step()
    close(q.p.flowLps,0)
    assert.ok(q[id].forceN>0)
    if(!air)close(q.t.litres,.84)
    q=step({p:{powered:false}})
    close(q[id].forceN,0)
    assert.ok(q[id].extensionM<.08)
  }
})

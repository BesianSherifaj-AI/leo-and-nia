import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from '../web/vendor/three.module.min.js'
import {createSoft} from '../web/soft.js'
import {loadRig} from './rig.mjs'

const dt=1/120,mm=x=>(x*1000).toFixed(3)
async function setup(size=1,who='nia'){
  const body=await loadRig(who)
  const soft=createSoft(body,{firm:who==='leo'})
  body.root.scale.setScalar(size)
  soft.update(dt)
  const helpers=Object.values(body.bones).filter(b=>b.name.startsWith('soft_'))
  const start=helpers.map(b=>b.position.clone())
  // Compare in metres, not scaled bone coordinates. Remove rigid travel.
  const delta=i=>helpers[i].position.clone().applyMatrix4(helpers[i].parent.matrixWorld)
    .sub(start[i].clone().applyMatrix4(helpers[i].parent.matrixWorld))
  return {...body,soft,helpers,delta}
}

test('same acceleration gives a larger response with more tissue mass',async()=>{
  const runs=[]
  for(const size of [.8,1,1.2]){
    const {root,soft,helpers,delta}=await setup(size)
    const peaks=helpers.map(()=>0)
    let residual=0
    for(let i=1;i<=240;i++){
      root.position.x=.04*(1-Math.cos(2*Math.PI*Math.min(1,i*dt)))
      soft.update(dt)
      for(let j=0;j<helpers.length;j++){
        const d=delta(j).length()
        peaks[j]=Math.max(peaks[j],d)
        if(i===240)residual=Math.max(residual,d)
      }
    }
    assert.ok(residual<1e-7)
    runs.push(peaks)
  }
  console.log('8 cm sway, smallest to largest helper peak mm at .8/1/1.2 scale',
    runs.map(r=>[mm(Math.min(...r)),mm(Math.max(...r))]))
  assert.ok(runs[1].length>=11)
  runs[1].forEach((d,i)=>assert.ok(d>runs[0][i]*1.1&&d*1.1<runs[2][i]&&runs[2][i]<.002))
})

test('the clothed torso follows the spine breath signal and holds without its own clock',async()=>{
  for(const who of ['nia','leo']){
    const {soft,helpers,delta}=await setup(1,who)
    for(let i=1;i<=120;i++)soft.update(dt,{},{breathVolume:Math.sin(i*dt*Math.PI/2)})
    const peak=helpers.map((b,i)=>delta(i))
    console.log(who,'belly and chest travel mm',peak.filter((_,i)=>/^soft_(belly|chest)/.test(helpers[i].name)).map(v=>mm(v.length())))
    helpers.forEach((b,i)=>{
      if(/^soft_(belly|chest)/.test(b.name)){
        assert.ok(peak[i].z<-.0005&&peak[i].length()<.0025)
        if(b.name.includes('chest'))assert.ok(peak[i].y>0&&peak[i].x*(b.name.endsWith('_l')?-1:1)>0)
      }else assert.ok(peak[i].length()<1e-9)
    })
    for(let i=0;i<120;i++)soft.update(dt,{face:{breath:false}},{breathVolume:-1})
    assert.ok(helpers.every((_,i)=>delta(i).distanceTo(peak[i])<1e-9))
    soft.update(dt,{},{alive:false,breathVolume:-1})
    assert.ok(helpers.every((_,i)=>delta(i).distanceTo(peak[i])<1e-9))
  }
})

test('a measured landing and the visible stop of the root count as one impact',async()=>{
  const still=await setup(),falling=await setup()
  falling.root.position.y-=2.4*dt
  for(const rig of [still,falling])rig.soft.update(dt,{air:true,vy:-2.4})
  for(let i=0;i<48;i++){
    for(const rig of [still,falling])rig.soft.update(dt,{motor:{landing:i===0?2.4:0}})
    assert.ok(still.helpers.every((_,j)=>still.delta(j).distanceTo(falling.delta(j))<1e-9))
  }
})

test('a discontinuity cannot become a false step or a delayed kick',async()=>{
  for(const [gap,distance] of [[0,.08],[dt,6],[.25,.09]]){
    const {root,soft,helpers,delta}=await setup()
    soft.update(dt)
    root.position.x+=distance
    soft.update(gap)
    let peak=0
    for(let i=0;i<60;i++){
      soft.update(dt)
      helpers.forEach((_,j)=>{peak=Math.max(peak,delta(j).length())})
    }
    console.log('resume after',gap,'s, residual mm',mm(peak))
    assert.ok(peak<1e-8)
  }
})

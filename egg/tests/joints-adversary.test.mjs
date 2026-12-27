import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createWorld,enqueue,halt,snapPose,tick} from '../web/engine.js'
import {createStress,measurements,report} from './lab/human-stress.mjs'

const defaults=[1,3,10],stress=await createStress()

function check(out,label){
  const problems=Object.values(out.counts).reduce((sum,n)=>sum+n,0)
  console.log(label+' measured '+out.stats.worker+' worker poses and '+out.stats.viewer+
    ' viewer poses including '+out.stats.cancels+' cancellations')
  assert.equal(problems,0,Object.keys(out.counts).length+' failing measurements\n'+
    'seed | speed | resident | trial | second | measure | value | limit\n'+report(out))
}

test('200 seeds test both rigs through abrupt cancellations, extreme targets and stance changes',()=>{
  const out=measurements()
  for(let seed=0;seed<200;seed++)stress(seed,defaults[seed%defaults.length],out)
  assert.ok(out.stats.cancels>=400,'every seed must interrupt both rigs')
  check(out,'200 seeds at 1x, 3x and 10x')
})

test('three minutes at 10x consistently replay bounded foot contacts and final joint frames',()=>{
  const out=stress(407,10,measurements(),{long:true})
  assert.equal(out.stats.worker,21600)
  assert.ok(out.stats.cancels>=120,'every long run cycle must interrupt both rigs')
  check(out,'180 simulated seconds at 10x')
})

test('both raised palms return to a quiet resting pose within half a second of a halt',()=>{
  const names=['Leo','Nia'],dt=1/60
  const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
  function room(){
    const s=createWorld()
    s.practiceRoom=true
    s.items={}
    s.people.You.away=true
    for(const [i,n] of names.entries()){
      Object.assign(s.people[n],{x:i?1.25:-1.25,z:1.6,yaw:0})
      snapPose(s,n)
    }
    return s
  }
  const measured=[]
  for(const [label,height] of [['mid-raise',1.75],['overhead',1.89]]){
    const reference=room(),s=room(),before={}
    for(const n of names)enqueue(s,n,[{op:'raise',target:'right',amount:1.95}])
    const raised=()=>names.every(n=>s.people[n].hand.y>=height)
    for(let i=0;i<66&&!raised();i++){
      tick(s,dt)
      tick(reference,dt)
    }
    for(const n of names){
      const p=s.people[n]
      assert.equal(p.action?.op,'raise')
      assert.ok(p.hand.y>height,n+' '+label+' reached only '+p.hand.y.toFixed(3)+' m')
      halt(s,n)
      assert.equal(p.action,null)
      assert.equal(p.queue.length,0)
    }
    for(let i=0;i<30;i++){
      tick(s,dt)
      tick(reference,dt)
      if(i===25)for(const n of names)before[n]={...s.people[n].hand}
    }
    for(const n of names){
      const actual=s.people[n].hand
      measured.push({label,n,rest:gap(actual,reference.people[n].hand),ending:gap(actual,before[n])})
    }
  }
  assert.ok(measured.every(r=>r.rest<=.035&&r.ending<=.025),measured.map(r=>
    r.n+' '+r.label+' gap to resting palm '+(100*r.rest).toFixed(1)+' cm, last four ticks '+(100*r.ending).toFixed(1)+' cm').join('\n'))
})

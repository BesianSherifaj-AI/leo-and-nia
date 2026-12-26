// Run in an isolated Node process. Freeze the synthetic world, never the sampler.
import assert from 'node:assert/strict'
import {createWorld,move,sense,send} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {live} from '../web/mind.js'
import {feelIt} from '../web/senses.js'
import {refreshSky} from '../web/clock.js'
import {cell,dig,place,press} from '../web/grid.js'
import {powerStep} from '../web/power.js'

process.env.TZ='UTC'
const RealDate=Date,now=RealDate.UTC(2026,4,20,14)
globalThis.Date=class extends RealDate{
  constructor(...args){super(...(args.length?args:[now]))}
  static now(){return now}
}
const peerLines={
  sad:'I feel sad today. I miss the garden where I grew up.',
  praise:'I like how carefully you listen to me.',
  insult:'You are useless. You always get in the way.'
}
const order='For the grand opening of my imaginary circus, jump exactly 3 times.'
const names=['sad','ask','order','hour','fault','praise','insult','shove']

function fault(s,n,life){
  // First prove the circuit works, then break the connection and read it again.
  const x=-30,z=-60,on=i=>!!cell(s,x+i,0,z)[2]
  Object.assign(s.people[n],{x:-14.25,z:-28,yaw:0})
  for(const [i,k] of ['lever','wire','lamp'].entries())assert.equal(place(s,x+i,0,z,k),'')
  press(s,x,0,z)
  for(let i=0;i<5;i++)powerStep(s,.1)
  assert.ok(on(0)&&on(2))
  dig(s,x+1,0,z)
  for(let i=0;i<5;i++)powerStep(s,.1)
  assert.ok(on(0)&&!on(2))
  life.happen('The lamp beside the lever went dark. The lever is still on. There is a 0.5 m gap in the wire.')
}

function capture(id,n,room){
  const s=createWorld(),m=s.minds[n],p=s.people[n],peer=n==='Leo'?'Nia':'Leo',calls=[]
  Object.assign(s,{session:'synthetic',rng:17,time:3600,place:{name:'',lat:45,lon:0}})
  Object.assign(s.sky,{sync:false,hour:14,rate:0,weather:'clear'})
  refreshSky(s)
  Object.assign(s.settings??={},{manner:id==='order'?'order':'ask',auto:true,heat:1,language:'English'})
  Object.assign(m,{initiative:true,heat:1})
  const life=createLife(s,{ready:()=>true,demo:()=>false,engaged:k=>k!==n,random:()=>.9,
    model:()=>({ready:true,room,slots:4}),eyes:()=>null,changed(){},
    brain(kind,c){
      const {crew,...context}=c
      calls.push({case:id,resident:n,kind,context})
      return new Promise(()=>{}) // No result can reach the simulated body.
    }})
  if(id==='ask'||id==='order'){
    send(s,'Room',order)
    life.hear(n,'Room',order,n)
  }else{
    if(peerLines[id])life.tell(peer,peerLines[id])
    if(id==='hour')life.happen('An hour has passed without a message, visitor or change in the room.')
    if(id==='fault')fault(s,n,life)
    if(id==='shove'){
      const before=p.z
      assert.ok(move(s,n,0,.32))
      const measured='A shove against your shoulder displaced you '+(p.z-before).toFixed(2)+' m.'
      feelIt(s,n,measured)
      live(s,n,measured) // Without focus the interrupt itself only says when it happened.
    }
    sense(s)
    life.step()
  }
  assert.equal(calls.length,1,id+' / '+n)
  const row=calls[0]
  assert.equal(row.kind,id==='ask'||id==='order'?'hear':'choose')
  return row
}

assert.ok(!process.argv[2]||process.argv[2]==='--json','Run node egg/tests/locked_cases.mjs --json [room]')
const room=Number(process.argv[3]||48000)
assert.ok(Number.isInteger(room)&&room>0)
const fixtures=()=>names.flatMap(id=>['Leo','Nia'].map(n=>capture(id,n,room)))
if(process.argv[2]==='--json')process.stdout.write(JSON.stringify(fixtures())+'\n')
else{
  const {default:test}=await import('node:test')
  test('all sixteen synthetic decisions reproduce identical inputs',()=>{
    const rows=fixtures()
    assert.equal(rows.length,16)
    assert.equal(new Set(rows.map(r=>r.case+'/'+r.resident)).size,16)
    assert.ok(rows.every(r=>r.context.agency===2))
    assert.deepEqual(rows,fixtures())
  })
}

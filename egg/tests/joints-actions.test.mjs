import test from 'node:test'
import assert from 'node:assert/strict'
import {ops} from '../web/engine.js'
import {danceMoves} from '../web/activities.js'
import {greetings} from '../web/open.js'
import {humanCases,runHumanCase} from './lab/human-actions.mjs'

const close=(a,b,limit=1e-6)=>assert.ok(Math.abs(a-b)<=limit,`${a} differs from ${b}`)
const point=(p,why)=>assert.ok(p&&[p.x,p.y,p.z].every(Number.isFinite),why)

test('every engine operation and legacy dance move dispatches through the motor',()=>{
  const names=new Set([...new Set(ops),...danceMoves.map(name=>'dance/' + name)])
  let frames=0
  for(const [i,key] of [...names].entries()){
    const name=i%2?'Nia':'Leo',speed=[1,3,10][i%3]
    assert.ok(Object.hasOwn(humanCases,key),'Missing fixture for ' + key)
    const r=runHumanCase(key,{name,speed,seed:i+1,onFrame({p,time,dt,display,index}){
      assert.ok(Number.isFinite(time)&&dt<=1/60+1e-9,`${key} frame ${index}`)
      if(display){point(p,`${key} root`);point(p.hand,`${key} right grip`);point(p.left,`${key} left grip`)}
    }})
    const op=key.startsWith('dance/')?'dance':key
    assert.ok(r.seen.has(op),`${name} never dispatched ${key} at speed ${speed}`)
    frames+=r.frames
  }
  assert.ok(frames>12000,frames)
  console.log(`${names.size} operation and dance cases, ${frames} measured subframes`)
})

test('paired greetings reach contact and wait for both residents',()=>{
  for(const [i,kind] of greetings.entries()){
    const key='greet/' + kind
    for(const name of ['Leo','Nia']){
      const r=runHumanCase(key,{name,speed:[1,3,10][i%3]})
      assert.ok(r.receipts.some(q=>q.op==='greet'&&q.ok),`${name} ${kind}: ${r.p.touch}`)
      assert.ok(r.s.bonds['Leo+Nia']>=1,`${name} ${kind} never completed joint contact`)
    }
  }
})

test('old and new movement commands exercise distinct engine paths',()=>{
  for(const cmd of ['try','play','edit','routine','keep','teach','learn','review']){
    const r=runHumanCase('move/' + cmd,{name:'Nia'})
    assert.ok(r.receipts.some(q=>q.op==='move'),cmd)
    if(cmd==='keep')assert.ok(r.s.moves.some(q=>q.by==='Nia'&&q.name==='saved study'))
    if(cmd==='teach')assert.ok(r.s.moveLessons.some(q=>q.by==='Nia'&&q.to==='Leo'))
    if(cmd==='learn')assert.ok(r.s.moves.some(q=>q.by==='Nia'&&q.name==='study'))
    if(cmd==='review')assert.equal(r.receipts.length,2)
  }
})

test('representative real props, surfaces, flight, falls and sports appear in recorded poses',()=>{
  function observe(key,name,watch){
    let reached=false
    const r=runHumanCase(key,{name,speed:3,onFrame(frame){reached||=watch(frame)}})
    assert.ok(reached,`${name} ${key} never reached its measured state`)
    return r
  }
  for(const name of ['Leo','Nia']){
    observe('sit',name,({p})=>!!p.seatContact)
    observe('lie',name,({p})=>p.recline>.99)
    observe('go-fly',name,({p})=>p.flying&&p.y>1)
    observe('go-teleport',name,({p})=>!!p.teleportEffect)
    observe('fall-rise',name,({p})=>p.fall?.phase==='rising')
    observe('carry-cube',name,({p})=>p.brace&&p.walk>0)
    const placed=observe('place',name,({p,s})=>!p.held&&p.crouch>.7&&s.items.apple.y<.08)
    assert.ok(placed.receipts.some(r=>r.ok&&r.support==='floor'),placed.p.touch)
    assert.ok(placed.p.crouch<.03)
    observe('walk-steps',name,({p})=>p.y>.45)
    observe('drive',name,({s,p})=>!!p.ride&&Math.abs(s.things[0].v)>.2)
    observe('arena/boxing',name,({s})=>s.arena.match.fighters[name==='Leo'?0:1].moves.length>0)
    const board=observe('draw',name,({s})=>s.lines.length>0)
    assert.ok(board.receipts.some(r=>r.ok&&r.op==='draw'),board.p.touch)
    const paper=observe('write',name,({s})=>s.notes2.length>0)
    assert.ok(paper.receipts.some(r=>r.ok&&r.op==='write'),paper.p.touch)
    observe('type',name,({p})=>p.action?.op==='type'&&p.action.workElapsed>.3)
    observe('perform',name,({s})=>s.tune?.by===name)
  }
})

test('a supported ladder ascent and a production car steer through their actual state',()=>{
  for(const name of ['Leo','Nia']){
    let y=0,pedals=false,moved=false
    const ladder=runHumanCase('climb',{name,speed:10,onFrame({p}){y=Math.max(y,p.y)}})
    assert.ok(y>2.9,`${name} climbed only ${y} m`)
    assert.ok(ladder.receipts.some(q=>q.ok&&q.op==='climb'),ladder.p.touch)
    const car=runHumanCase('car-drive',{name,speed:10,onFrame({p,s}){
      pedals||=!!p.pedals
      moved||=!!p.ride&&s.things[0].z>33
    }})
    assert.ok(pedals&&moved,`${name} car never moved with the driving pose`)
    assert.ok(car.receipts.some(q=>q.ok&&q.op==='drive'),car.p.touch)
  }
})

test('speed samples preserve simulation time and cancelled paths leave no latent action',()=>{
  for(const name of ['Leo','Nia'])for(const speed of [1,3,10]){
    const last=[]
    const r=runHumanCase('walk',{name,speed,onFrame(frame){if(frame.display)last.push(frame.time)}})
    close(last.at(-1),humanCases.walk.seconds)
    assert.ok(last.length>=Math.ceil(humanCases.walk.seconds/(speed*.015)))
    assert.ok(r.receipts.some(q=>q.ok&&q.op==='walk'),r.p.touch)
    for(const key of ['stop-walk','stop-arm','stop-step-turn']){
      const z=[]
      const c=runHumanCase(key,{name,speed,onFrame({p,time}){if(time>=.95)z.push(p.z)}})
      assert.equal(c.cancelled,true)
      assert.equal(c.p.action,null)
      assert.equal(c.p.queue.length,0)
      assert.ok(Math.max(...z)-Math.min(...z)<.03,`${key}, ${name}, speed ${speed}`)
    }
  }
})

test('manual hand pace remains inside the simulated writing approach speed',()=>{
  for(const name of ['Leo','Nia'])for(const speed of [1,10]){
    let previous,worst=0,samples=0
    const r=runHumanCase('draw-fast',{name,speed,onFrame({p,dt}){
      const hand=p.hand,approach=p.action?.op==='draw'&&p.action.index==null
      if(previous&&approach&&dt){
        worst=Math.max(worst,Math.hypot(hand.x-previous.x,hand.y-previous.y,hand.z-previous.z)/dt)
        samples++
      }
      previous=hand
    }})
    assert.ok(samples>10&&worst<1.76,`${name} at speed ${speed} reached ${worst.toFixed(2)} m/s`)
    assert.ok(r.receipts.some(q=>q.ok&&q.op==='draw'),r.p.touch)
  }
})

test('out-of-reach palms supply the actual Euclidean error',()=>{
  for(const name of ['Leo','Nia']){
    const {stage,p}=runHumanCase('hold-distant',{name,speed:10})
    const r=stage.inspect(name,'right')
    assert.ok(r.active&&r.error>1)
    close(r.error,Math.hypot(p.hand.x-2.1,p.hand.y-1.95,p.hand.z-1.1))
  }
})

test('reach receipts reflect observed palms, geometric excess and the actual board limit',()=>{
  for(const name of ['Leo','Nia']){
    const observed=[]
    const raise=runHumanCase('raise',{name,speed:10,onFrame({p}){
      if(p.action?.op==='raise'&&p.action.t>=.52&&p.action.t<=1.41)observed.push(p.left.y-p.y)
    }})
    const receipt=raise.receipts.at(-1),{reached,targetHeight,gapCm}=receipt.raise
    assert.ok(observed.some(y=>Math.abs(reached-y)<1e-7))
    close(gapCm,Math.abs(reached-targetHeight)*100)
    if(!receipt.ok)assert.match(receipt.result,/cm (short of|above) the requested height/)
    const take=runHumanCase('take-distant',{name,speed:10}).receipts[0]
    assert.equal(take.ok,false)
    assert.match(take.result,new RegExp((take.reach.excess.horizontal*100).toFixed(1)+' cm beyond horizontal reach'))
    let gapAtLimit
    const board=runHumanCase('draw-too-high',{name,onFrame({p}){
      if(p.action?.inkWorldTarget){
        const goal=p.action.inkWorldTarget
        gapAtLimit=100*Math.hypot(goal.x-p.hand.x,goal.y-p.hand.y,goal.z-p.hand.z)
      }
    }})
    assert.equal(board.s.lines.length,0)
    assert.equal(board.receipts[0].ok,false)
    const deficit=/Tool is (\d+\.\d) cm short/.exec(board.receipts[0].result)
    assert.ok(deficit,board.receipts[0].result)
    assert.ok(Math.abs(Number(deficit[1])-gapAtLimit)<.3)
    assert.ok(Number(deficit[1])>20)
  }
})

// The shoulder touch, measured on the figures the game draws: no part of the hand or forearm may go into the
// other's skin or clothes at any moment of the motion, and the palm rests a small gap above the surface.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,snapPose,tick} from '../web/engine.js'
import {compile} from '../web/agent.js'
const {figures,run}=await import('./lab/contact-yard.mjs')
const figs=await figures()
const cases=[[.5,{}],[.6,{}],[.5,{angle:.15}],[.5,{fps:30}],[.5,{heights:[1.55,1.95]}],[.5,{heights:[1.95,1.55]}]]
for(const [d,o] of [...cases,...cases.map(([d,o])=>[d,{...o,side:'left'}])]){
  test('shoulder touch at '+d+' m '+JSON.stringify(o)+' stays out of the body',()=>{
    const r=run(figs,'shoulder touch',d,o)
    assert.ok(r.joined&&r.contactFlag,'they meet')
    assert.ok(r.deepestMm<=6,'deepest '+r.deepestMm+' mm: '+r.where)
    assert.ok(r.palmToSurfaceMm>=10&&r.palmToSurfaceMm<=30,'palm '+r.palmToSurfaceMm+' mm from the surface')
  })
}
// One left and one right hand share one side of the two bodies. They meet, but the two arms still graze each other:
// up to about 13 mm was measured. The limit stays that of the other cases, so this stays open until the motion holds it.
for(const sides of [['left','right'],['right','left']])
  test('a '+sides.join(' and a ')+' hand in the same touch stay out of the bodies',{todo:'the two raised arms still graze each other'},()=>{
    const r=run(figs,'shoulder touch',.5,{sides})
    assert.ok(r.joined&&r.contactFlag,'they meet')
    assert.ok(r.deepestMm<=6,'deepest '+r.deepestMm+' mm: '+r.where)
    assert.ok(r.palmToSurfaceMm>=10&&r.palmToSurfaceMm<=30,'palm '+r.palmToSurfaceMm+' mm from the surface')
  })

const names=['Leo','Nia']
function meet(hands,before){
  const s=createWorld()
  for(const [i,n] of names.entries()){Object.assign(s.people[n],{x:(i-.5)*.5,z:0,yaw:(.5-i)*Math.PI});snapPose(s,n)}
  before?.(s)
  for(const [i,n] of names.entries())enqueue(s,n,compile(s,n,{do:'greet',who:names[1-i],how:'shoulder touch',...(hands[i]?{hand:hands[i]}:{})}).ops)
  const used={},top={Leo:{hand:0,left:0},Nia:{hand:0,left:0}};let jump=0
  for(let f=0;f<60*12;f++){
    const was=names.map(n=>s.people[n].left)
    tick(s,1/60)
    for(const [i,n] of names.entries()){
      const p=s.people[n];jump=Math.max(jump,Math.hypot(p.left.x-was[i].x,p.left.y-was[i].y,p.left.z-was[i].z))
      if(p.action?.shoulderContact)used[n]=p.action.shoulderSide
      for(const key of ['hand','left'])top[n][key]=Math.max(top[n][key],p[key].y)
    }
  }
  return {s,used,top,jump,results:names.map(n=>s.minds[n].result)}
}
test('the chosen hand does the shoulder touch, the other one stays down, and both come back',()=>{
  const r=meet(['left','left'])
  assert.deepEqual(r.used,{Leo:'left',Nia:'left'})
  for(const n of names){
    assert.ok(r.top[n].left>1.35&&r.top[n].hand<1,n+' '+JSON.stringify(r.top[n]))
    const m=r.s.people[n].motor
    assert.ok(!m.left.pads&&!m.left.gripAxis&&!m.right.pads&&!m.right.gripAxis)
    assert.ok(r.s.people[n].left.y<1,'the left hand is down again')
  }
  assert.ok(r.jump<.06,'largest step of the left hand in one tick '+r.jump)
  assert.ok(r.results.every(q=>q.ok))
  assert.deepEqual(meet([]).used,{Leo:'right',Nia:'right'})
})
test('both hands of a mixed touch lie on a shoulder at the same time',()=>{
  const r=meet(['left','right'])
  assert.deepEqual(r.used,{Leo:'left',Nia:'right'})
  assert.ok(r.results.every(q=>q.ok)&&r.jump<.06)
})
test('a full right hand leaves the touch to the left one, and who has no wish uses the same hand',()=>{
  const r=meet([],s=>{s.people.Leo.held='apple'})
  assert.deepEqual(r.used,{Leo:'left',Nia:'left'})
  assert.equal(r.s.people.Leo.held,'apple')
  const both=meet([],s=>{s.people.Leo.held='apple';s.people.Leo.heldLeft='ball'})
  assert.match(both.results[0].result,/Free the working hand/)
  // A named hand that is full is not swapped for the other one.
  assert.match(meet(['right'],s=>{s.people.Leo.held='apple'}).results[0].result,/Free the working hand/)
})
test('only the shoulder touch takes a hand, and only a left or a right one',()=>{
  const s=createWorld(),ops=(how,hand)=>compile(s,'Leo',{do:'greet',who:'Nia',how,hand}).ops[0]
  assert.equal(ops('shoulder touch','left').hand,'left')
  assert.ok(!('hand' in ops('handshake','left')))
  assert.throws(()=>enqueue(s,'Leo',[{op:'greet',kind:'shoulder touch',to:'Nia',hand:'third'}]),/left or right/)
})

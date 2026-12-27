import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue,halt,context,owner,reset} from '../web/engine.js'
const advance=(s,t)=>{while(t>0){tick(s,Math.min(t,1));t--}}
const run=(s,n,actions,t=10)=>{enqueue(s,n,actions);advance(s,t)}
const reach=target=>[{op:'look',target:'tray'},{op:'approach',target},{op:'take',target}]
for(const n of ['Leo','Nia']){
  for(const [id,op] of [['pen','draw'],['eraser','erase'],['spray','spray']]){
    test(n+' reaches for '+id+' and traces an arbitrary stroke with contact',()=>{
      const s=createWorld(),p=s.people[n]
      const points=[[.35,.49],[.4,.58],[.32,.41],[.61,.3],[.48,.57]]
      enqueue(s,n,[...reach(id),{op:'approach',target:'board'},{op,target:'board',points,color:'#334455'}])
      for(let i=0;i<1000;i++){
        let count=s.lines.length
        tick(s,1/60)
        if(s.lines.length>count&&p.action){
          const row=s.lines.at(-1)
          assert.equal(p.held,id)
          // The nib can pivot up, the felt can reach with its upper edge,
          // and the upright spray nozzle sits above the palm.
          const contact=p.action.inkEffect
          assert.ok(Math.abs((row[2]-.5)*4-contact.x)<.001)
          assert.ok(Math.abs(2.65-2*row[3]-contact.y)<.001)
          assert.ok(Math.abs(contact.z+4.25)<.001)
        }
      }
      assert.ok(s.lines.length>points.length)
      assert.ok(s.lines.every(row=>row[4]===(op==='erase'?'#ffffff':'#334455')))
      assert.equal(s.skills[n][op].ok,1)
      assert.equal(owner(s,id),n)
      const saved=JSON.parse(JSON.stringify(s))
      advance(saved,1);assert.equal(owner(saved,id),n)
      assert.deepEqual(saved.lines,s.lines)
      reset(saved,'Minds');assert.equal(saved.lines.length,s.lines.length)
      reset(saved,'Environment');assert.equal(saved.lines.length,0)
    })
  }
  test(n+' independently grips, swaps hands, stows, retrieves and sprays',()=>{
    const s=createWorld(),p=s.people[n]
    run(s,n,[...reach('spray'),{op:'swap'}])
    assert.equal(p.heldLeft,'spray')
    run(s,n,[{op:'swap'},{op:'stow',target:'belt'}])
    assert.equal(p.belt,'spray')
    run(s,n,[{op:'retrieve',target:'belt'},{op:'spray',target:'floor',color:'#55bb22'}])
    assert.equal(p.held,'spray');assert.equal(s.paint.length,1)
    assert.equal(s.paint[0].color,'#55bb22')
    run(s,n,[{op:'spray',target:'wall'}])
    assert.equal(s.paint.length,1)
  })
  test(n+' can spray a reachable side wall and maintain contact',()=>{
    const s=createWorld()
    run(s,n,[...reach('spray'),{op:'approach',target:'wall'},{op:'spray',target:'wall'}],18)
    assert.equal(s.paint.length,1)
    assert.equal(s.paint[0].ny,0)
    assert.equal(s.people[n].held,'spray')
  })
  test(n+' distinguishes present view from memory and rejects the wrong channel',()=>{
    const s=createWorld(),peer=n==='Leo'?'Nia':'Leo'
    Object.assign(s.people[n],{x:1.6,z:.9,yaw:Math.PI/2});Object.assign(s.people[peer],{x:-3,z:.5})
    const initial=context(s,n,n)
    assert.ok(initial.visibleNow.apple)
    run(s,n,[{op:'turn',amount:180}])
    const later=context(s,n,n)
    assert.ok(!later.visibleNow.apple)
    assert.ok(later.lastSeen.apple)
    assert.throws(()=>context(s,n,peer))
    advance(s,190)
    assert.equal(context(s,n,n).lastSeen.apple,undefined)
  })
}
test('chat routing and repeated draws do not alter the other body',()=>{
  const s=createWorld(),start={...s.people.Nia}
  run(s,'Leo',[...reach('pen'),{op:'draw',points:[[.25,.45],[.8,.32]]}],3)
  halt(s,'Leo');advance(s,3)
  const {sense,...now}=s.people.Nia;assert.ok(sense.food<78,'time passes for everybody');assert.deepEqual(start,now)
})
test('moving away revokes an offer, with no duplicate ownership',()=>{
  const s=createWorld()
  run(s,'Leo',[{op:'approach',target:'apple'},{op:'take',target:'apple'},{op:'approach',target:'Nia'},{op:'give',target:'Nia'}])
  assert.equal(s.people.Leo.offer,'Nia')
  run(s,'Leo',[{op:'walk',amount:-1.8}])
  assert.equal(s.people.Leo.offer,null)
  run(s,'Nia',[{op:'accept',target:'Leo'}])
  assert.equal(s.people.Leo.held,'apple')
  assert.equal(s.people.Nia.held,null)
})

import {send,pinCorrection} from '../web/engine.js'
test('direct corrections persist beyond history trimming without entering the public or peer context',()=>{
  let s=createWorld()
  const row=send(s,'Nia','my private correction')
  assert.throws(()=>pinCorrection(s,'Leo',row.id))
  pinCorrection(s,'Nia',row.id)
  for(let i=0;i<910;i++)send(s,'Room','ordinary room message '+i)
  s=JSON.parse(JSON.stringify(s))
  assert.deepEqual(context(s,'Nia','Nia').userCorrections,[row.text])
  assert.ok(!JSON.stringify(context(s,'Nia','Room')).includes(row.text))
  assert.ok(!JSON.stringify(context(s,'Leo','Leo')).includes(row.text))
  reset(s,'Minds')
  assert.ok(!JSON.stringify(s).includes(row.text))
})

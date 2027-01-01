// After a small turn one shoe stands too far out for the bench. It must step in, not jump.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'

const sides=['left','right']
for(const [who,amount] of [['Nia',-1],['Nia',0],['Leo',-1]])test(who+' sits on the bench after a turn of '+amount+' without a jumping shoe',t=>{
  const warn=t.mock.method(console,'warn',()=>{})
  const s=createWorld(),p=s.people[who]
  s.people.You.away=true
  if(amount){
    enqueue(s,who,[{op:'turn',amount}])
    for(let i=0;i<80&&(p.action||p.queue.length);i++)tick(s,1/30)
  }
  enqueue(s,who,[{op:'sit',target:'bench'}])
  let worst=0,planted=0
  const follow=n=>{
    for(let i=0;i<n;i++){
      const old=Object.fromEntries(sides.map(k=>[k,{...p.feet[k]}]))
      tick(s,1/30)
      if(!p.sitProgress)continue
      for(const k of sides){
        const f=p.feet[k],d=Math.hypot(f.x-old[k].x,f.z-old[k].z)
        worst=Math.max(worst,d)
        if(f.support&&old[k].support)planted=Math.max(planted,d)
      }
    }
  }
  for(let i=0;i<600&&p.seated!=='bench';i++)follow(1)
  assert.equal(p.seated,'bench',p.touch)
  follow(30)
  const put=Object.fromEntries(sides.map(k=>[k,{...p.feet[k]}]))
  assert.ok(sides.every(k=>p.feet[k].support))
  assert.ok(worst<.15,'a shoe moved '+worst.toFixed(3)+' m in one tick')
  assert.ok(planted<.03,'a planted shoe slid '+planted.toFixed(3)+' m')
  assert.equal(p.gait.seatFixes,undefined)
  assert.equal(warn.mock.callCount(),0)
  // The shoe stays where it stepped while getting up.
  enqueue(s,who,[{op:'stand'}])
  for(let i=0;i<60&&p.sitProgress!==0;i++){
    tick(s,1/30)
    if(p.sitProgress)for(const k of sides)assert.ok(Math.hypot(p.feet[k].x-put[k].x,p.feet[k].z-put[k].z)<.01)
  }
  assert.equal(p.sitProgress,0)
})

// A failed step in free time goes back to the resident instead of being repeated for them.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {begin,next} from '../web/agenda.js'
import {mind,rig} from './life-rig.js'

const lost='Could not locate pen after a bounded scan'
// The body answers every batch with this result at its first step.
function settle(s,n,ops,ok,result){
  const m=s.minds[n];m.results=(m.results||0)+1
  m.result={op:ops[0].op,target:ops[0].target||'',ok,result}
}
function tries(s,a,result,limit=12){
  let count=0,r
  while(count<limit){
    r=next(s,'Leo')
    if(r.act){count++;settle(s,'Leo',r.act,false,typeof result==='function'?result(count):result)}
    if(r.fail)break
  }
  return {count,r}
}
const draw=(s,data={})=>begin(s,'Leo',{kind:'draw',idea:'a tree',mine:true,data:{log:[],...data}})

test('a pen that cannot be found is looked for once in free time',()=>{
  const s=createWorld(),{count,r}=tries(s,draw(s),lost)
  assert.equal(count,1);assert.equal(r.fail,lost)
})
test('the same step of a host order keeps its retries',()=>{
  const s=createWorld(),{count}=tries(s,draw(s,{must:true}),lost)
  assert.ok(count>=5,'tried '+count)
})
test('somebody in the way is worth two more tries, not six',()=>{
  const s=createWorld(),{count,r}=tries(s,draw(s),'Blocked by Nia, who stands where the feet must go')
  assert.equal(count,3);assert.match(r.fail,/Blocked by Nia/)
})
test('numbers in the reason do not make it another reason',()=>{
  const s=createWorld(),{count}=tries(s,draw(s),i=>'Blocked by Nia; 0.'+i+' m short')
  assert.equal(count,3)
})
test('the resident reads the true reason and is asked what to do next',async()=>{
  const m=mind({}),{s,run}=rig({brain:m.brain});s.settings.auto=true
  for(const k of Object.keys(s.minds))s.minds[k].initiative=k==='Leo'
  // The pens lie on the tray, but these eyes never find one.
  const blind=()=>{s.sensed=s.time;s.minds.Leo.map={};s.minds.Leo.seen={}}
  blind()
  draw(s)
  let ended
  await run(90,()=>{blind();if(!ended&&s.minds.Leo.doing?.kind!=='draw')ended=s.time})
  assert.ok(ended,'the drawing ended')
  const failed=s.minds.Leo.practice.filter(q=>!q.ok&&q.op==='approach')
  assert.equal(failed.length,1,JSON.stringify(failed));assert.match(failed[0].result,/Could not locate pen/)
  assert.ok(s.minds.Leo.story.some(q=>q.includes('It did not work: ')&&q.includes(failed[0].result)),s.minds.Leo.story.join('\n'))
  const asked=m.asked.find(([kind,c])=>kind==='choose'&&c.story?.some(q=>q.includes('It did not work: ')))
  assert.ok(asked,'the next question carries the fact')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {judge,witness,orderParts} from '../web/orderbook.js'

function studio(){
  const s=createWorld(),calls=[]
  s.rng=3;s.settings.auto=false;s.settings.manner='order'
  const model={provider:'local',isolated:true,slots:2,ready:true,sees:false,generation:1,room:48000}
  const life=createLife(s,{model:()=>model,ready:()=>true,demo:()=>false,monotonic:()=>s.time,
    changed(){},engaged:()=>false,eyes:()=>null,brain:(kind,c)=>{calls.push([kind,c]);return new Promise(()=>{})}})
  const until=async (pred,afterTick)=>{
    for(let i=0;i<1200&&!pred();i++){
      tick(s,.05);afterTick?.();life.step(.05);await new Promise(resolve=>setImmediate(resolve))
    }
    assert.ok(pred(),JSON.stringify([s.minds.Nia.tasks.map(q=>[q.id,q.status,q.result]),calls.map(c=>c[0])]))
  }
  return {s,life,until,m:s.minds.Nia}
}

const orange='Eat an orange.',snack=target=>({do:'start',activity:'snack',target}),say={do:'say',text:'Velvet. Lantern.'}

test('a real bite followed by unrelated speech credits the bite',async()=>{
  const {life,until,m}=studio()
  const row=life.order('Nia',{text:orange,steps:[snack('orange'),say],fin:true})
  await until(()=>row.status==='done'||row.again)
  assert.equal(row.status,'done')
  assert.ok(m.practice.some(q=>q.op==='eat'&&q.ok&&q.result.startsWith('Ate the orange.')))
  assert.match(row.result,/ate the orange/i)
  assert.doesNotMatch(row.result,/Velvet|Lantern/)
})

test('a paused request cannot inherit a newer private meal on resume',async()=>{
  const {life,until,m}=studio()
  const old=life.order('Nia',{text:orange,steps:[{do:'wait',seconds:1},say],fin:true})
  await until(()=>old.saw)
  const recent=life.order('Nia',{text:orange,steps:[snack('orange')],fin:true,secret:true})
  assert.equal(old.status,'paused')
  await until(()=>recent.status==='done'&&(old.again||old.status==='done'))
  assert.equal(m.practice.filter(q=>q.op==='eat'&&q.ok).length,1)
  assert.equal(old.status,'active')
  assert.equal(old.again,true)
  assert.ok(!old.saw.did.some(q=>q.op==='eat'))
})

test('a completed bite just before interruption stays attached to the correct order',async()=>{
  const {life,until,m}=studio()
  const row=life.order('Nia',{text:orange,steps:[snack('orange')],fin:true})
  let replacement
  await until(()=>replacement,()=>{
    if(m.practice.some(q=>q.op==='eat'&&q.ok)){
      replacement=life.order('Nia',{text:'Wait.',steps:[{do:'wait',seconds:1}],fin:true})
    }
  })
  assert.equal(row.status,'paused')
  assert.equal(row.saw.did.find(q=>q.op==='eat')?.food,'orange')
  assert.equal(m.practice.find(q=>q.op==='eat')?.food,'orange')
})

test('the body records what was eaten regardless of what was requested or described',()=>{
  for(const actual of [
    {food:'apple',target:'orange',result:'Ate the apple.'},
    {food:'t8',result:'Ate “orange soup”. It tasted sweet.'},
    {result:'Ate food.'}
  ]){
    const s=createWorld(),m=s.minds.Nia,row={text:orange,parts:orderParts(s,'Nia',orange).parts}
    witness(s,'Nia',row)
    m.practice.push({...actual,op:'eat',ok:true});m.results=(m.results||0)+1
    witness(s,'Nia',row)
    assert.equal(judge(s,'Nia',row).miss,true,actual.result)
    assert.equal(judge(s,'Nia',{...row,text:'Eat.'}).sure,true)
  }
})

test('an apple does not complete an orange order',async()=>{
  const {life,until,m}=studio()
  const row=life.order('Nia',{text:orange,steps:[snack('apple')],fin:true})
  await until(()=>row.again||row.status==='done')
  assert.equal(m.practice.find(q=>q.op==='eat'&&q.ok)?.food,'apple')
  assert.equal(row.again,true)
  assert.equal(row.status,'active')
  assert.match(row.why,/did not eat the orange/)
})

import assert from 'node:assert/strict'
import {test} from 'node:test'
import {openPage,flush} from './screen-dom.mjs'
import {check,createLink} from '../web/screen-link.js'

test('Stage applies Director graphics, rolls back failed detail, and reports only public counters',async t=>{
  const state={time:10,people:{You:{x:0,y:0,z:0,away:true}},minds:{},items:{},gear:{},blocks:{},things:[],forms:[],sky:{hour:12,sun:{alt:30}}}
  const page=await openPage(t,{state,stored:{egg:JSON.stringify({quality:'mid',graphics:{base:'mid',detail:2,auto:false,notes:'private'}})}})
  let received,choice
  const d=createLink('director',{known:()=>true,on:{state:s=>{received=s}}})
  t.after(()=>d.close())
  await flush()
  assert.equal(received.picture.graphics.detail,2)
  const set=(key,value)=>d.ask('picture',{key,value})
  page.scene.picture.choose=next=>{
    choice=next
    return {ok:next.detail<5,asked:next.detail,drawn:Math.min(next.detail,4)}
  }
  page.scene.picture.info=()=>({pictures:42,gpuMs:{total:8},detail:{asked:choice.detail,drawn:choice.detail,points:1200,extra:'private'},notes:'private'})
  assert.ok((await set('step','high')).ok)
  assert.ok((await set('shadows','off')).ok)
  assert.ok((await set('detail',3)).ok)
  assert.deepEqual(choice,{detail:3,shadows:'off',auto:false})
  assert.deepEqual(received.picture.info,{pictures:42,ms:8,asked:3,drawn:3,points:1200})
  assert.equal(received.picture.graphics.step,'custom')
  assert.deepEqual(await set('detail',5),{ok:false,why:'detail'})
  assert.equal(choice.detail,3)
  assert.equal(received.picture.graphics.detail,3)
  await d.ask('tags',{on:false})
  assert.equal(JSON.parse(localStorage.getItem('egg')).graphics.detail,3)
  assert.ok(!localStorage.getItem('egg').includes('private'))
  assert.ok(!JSON.stringify(page.log.channel).includes('private'))
  for(const [key,value] of [['detail',0],['detail',6],['detail',1.5],['auto',1],['step','custom'],['world','private'],['__proto__',true]]){
    assert.deepEqual(await set(key,value),{ok:false,why:'bad'})
  }
  const stateMessage=page.log.channel.findLast(m=>m.type==='state')
  for(const k of ['graphics','info']){
    const m=structuredClone(stateMessage)
    m.data.picture[k].draft='private'
    assert.equal(check(m,()=>true),'bad')
  }
})

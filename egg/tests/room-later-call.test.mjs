// Room words that open by naming nobody and call somebody in a later sentence. The real world, mind queue and room
// route run; the answers of the mind are stand-ins. Private boxes are in private-routing-fixed.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {god} from '../web/god.js'

async function hears(text,to,way,{unsure=false,channel='Room'}={}){
  const s=createWorld();for(const m of Object.values(s.minds))m.initiative=false
  const seen=[]
  const life=createLife(s,{brain:async(kind,c)=>{
    if(kind==='quick'){seen.push([c.name,c.quick.heard.map(q=>q.text).join(' ')]);return {way:'think'}}
    if(kind==='hear')seen.push([c.name,c.text])
    return {kind:'talk',reply:'',steps:[],finished:true,remember:'',when:'now',task:'',say:'',gesture:'none'}},ready:()=>true,demo:()=>false,engaged:()=>false,changed(){},speak(){}})
  const host=god(s,life),answer=host.chat(channel,text,to,true,false,way==='spoken'?{spoken:true,ref:1,...(unsure?{unsure}:{})}:way)
  for(let i=0;i<8;i++){tick(s,.05);life.step();await null;await null}
  for(const [,words] of seen)assert.equal(words,text)
  return {who:[...new Set(seen.map(([n])=>n))].sort(),answer,row:s.chat.at(-1)}
}

test('somebody called in a later sentence of room words hears them',async()=>{
  // [words, recipient chosen in the list, who hears]
  for(const way of ['order','ask','spoken'])for(const [text,to,who] of [
    ['Sit down. Nia, come here.',undefined,['Nia']],['Sit down. Nia, come here.','anyone',['Nia']],
    ['Sit down. Leo, come here.',undefined,['Leo']],['Sit down! Then Nia, come here.',undefined,['Nia']],
    ['Sit down. Leo, Nia, come here.',undefined,['Leo','Nia']],
    // The chosen resident keeps the first sentence. The one called is added.
    ['Sit down. Nia, come here.','Leo',['Leo','Nia']],['Sit down. Leo, come here.','Nia',['Leo','Nia']],
    ['Sit down. Nia, come here.','Nia',['Nia']],['Sit down. Nia, come here.','everyone',['Leo','Nia']]
  ]){
    const {who:heard,answer}=await hears(text,to,way)
    assert.deepEqual(heard,who,[way,to,text].join(' | '))
    if(way==='spoken')assert.deepEqual([answer.did,[...answer.who].sort()],['sent',who])
  }
})

test('somebody only talked about later, doubtful hearing and private boxes stay as they were',async()=>{
  for(const way of ['order','spoken'])for(const text of ['Sit down. Nia is waiting.','Look at Nia. Sit down.','Nia raised her hand. Look at her.'])
    assert.deepEqual((await hears(text,'Leo',way)).who,['Leo'],way+' | '+text)
  // Words that were not heard clearly add no listener to the chosen one.
  assert.deepEqual((await hears('Sit down. Nia, come here.','Leo','spoken',{unsure:true})).who,['Leo'])
  const typed=await hears('Sit down. Nia, come here.','Leo','order',{channel:'Leo'})
  assert.deepEqual(typed.who,['Leo'])
  const box=await hears('Sit down. Nia, come here.','Leo','spoken',{channel:'Leo'})
  assert.deepEqual([box.answer.did,box.who],['refused',[]])
})

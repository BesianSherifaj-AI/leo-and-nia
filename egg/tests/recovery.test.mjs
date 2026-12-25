import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {controller} from '../web/controller.js'

for(const n of ['Leo','Nia']){
  function blocked(){
    const s=createWorld(),calls=[]
    for(const m of Object.values(s.minds))m.initiative=false
    s.people[n].held='apple'
    // Nobody can reach a person who has left the room.
    s.people.You.away=true
    const c=controller(s,async(path,data)=>{
      calls.push(structuredClone(data.context))
      return {reply:'',actions:[{op:'give',target:'You'}],checkAgain:false,intent:'Offer'}
    },()=>null,()=>{},()=>{})
    c.setModel({ready:true})
    c.chat(n,'Give me the apple.')
    async function step(secs){
      tick(s,secs);c.step();await Promise.resolve()
    }
    return {s,c,calls,step}
  }
  test(n+' can reconsider a failed handoff once with measured evidence',async()=>{
    const {s,calls,step}=blocked()
    await step(.01);await step(.2)
    assert.equal(calls.length,1)
    await step(.5)
    assert.equal(calls.length,2)
    assert.equal(calls[1].request.text,'Give me the apple.')
    assert.match(calls[1].practice.at(-1).result,/not in the room/)
    await step(1);await step(1)
    assert.equal(s.minds[n].requests[n].status,'blocked')
    assert.equal(calls.length,2)
    assert.equal(s.people[n].held,'apple')
    assert.equal(s.people[n].offer,null)
  })
  test(n+' stop cancels reconsideration before a new decision',async()=>{
    const {s,c,calls,step}=blocked()
    await step(.01);await step(.2)
    c.stop(n)
    await step(1);await step(1)
    assert.equal(calls.length,1)
    assert.equal(s.minds[n].requests[n].status,'stopped')
  })
}

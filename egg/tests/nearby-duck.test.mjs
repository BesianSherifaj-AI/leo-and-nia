import assert from 'node:assert/strict'
import test from 'node:test'
import {createWorld,enqueue,snapPose,tick} from '../web/engine.js'
import {placeImported} from '../web/imports.js'
import {createLife} from '../web/life.js'
import {createLinuxDesktop} from '../web/linuxdesktop.js'
import {fixtureVolumeHit} from '../web/world-contact.js'

const who='Nia',path='world/rubber_duck_toy.glb'
const duck={
  name:'rubber_duck_toy',kind:'mesh',format:'mesh',
  bounds:[.7116775724158868,.9517359378518822,1],
  volume:.26664637050838363,surface:2.5824532878685162,sourceSize:.30000218749046326,
  triangles:4288,hash:'6eb88a5663339a189d0949a55c2970533c51349b1af6e179abfa93fe357262e3',bytes:330339
}
const xyz=p=>[p.x,p.y,p.z]
const lastStand=s=>s.minds[who].practice.findLast(row=>row.op==='stand')

function world(){
  const s=createWorld()
  Object.assign(s.people.You,{x:0,z:1.7})
  snapPose(s,'You')
  Object.assign(s.settings,{auto:false,manner:'order',voice:false})
  return s
}

test('Nia brings the duck to a free nearby floor spot and stands from her PC',async t=>{
  const s=world(),p=s.people[who]
  let brought=0,placed,seated
  const desktop=createLinuxDesktop(s,{
    async api(route,req){
      assert.equal(route,'resident-pc')
      assert.equal(req.pc,'nia')
      assert.equal(req.guest,false)
      assert.equal(p.seated,'computer')
      assert.equal(p.seatAnchor.pc,'nia')
      if(req.op==='context')return {ok:true,state:'on',installed:true}
      assert.equal(req.op,'bring')
      assert.equal(req.path,path)
      assert.deepEqual(req.used,[])
      brought++
      return {ok:true,asset:structuredClone(duck)}
    }
  })
  t.after(()=>desktop.close())
  const order='Nia, sit at your computer and bring '+path+', place nearby.'
  const life=createLife(s,{
    desktop,ready:()=>true,model:()=>({ready:true,sees:false,room:48000,slots:4}),
    demo:()=>false,engaged:()=>false,changed(){},
    async brain(kind,c){
      if(c.name!==who)return {mode:'pass'}
      if(kind==='hear')return {kind:'order',finished:true,steps:[
        {do:'start',activity:'computer',together:'alone',idea:'Bring '+path+', place nearby.'}
      ]}
      if(kind==='code')return brought?{do:'leave'}:
        {do:'linux',steps:[{op:'bring',path,place:'nearby'}],then:'finished'}
      return {steps:[],then:'finished'}
    }
  })
  life.hear(who,'Room',order,who)
  let status
  for(let i=0;i<600;i++){
    tick(s,.05)
    life.step(.05)
    await new Promise(resolve=>setImmediate(resolve))
    const thing=s.things.find(row=>row.name===duck.name)
    if(thing&&!placed){
      placed=structuredClone(s.items[thing.id])
      seated=xyz(p)
    }
    status=s.minds[who].tasks.find(row=>row.text===order)?.status
    if(placed&&['done','paused','failed'].includes(status))break
  }
  assert.equal(brought,1)
  assert.ok(placed,'the duck was not imported')
  assert.equal(lastStand(s)?.ok,true,lastStand(s)?.result)
  assert.equal(status,'done')
  assert.equal(p.sitProgress,0)
  assert.equal(p.seatAnchor,undefined)
  assert.deepEqual(xyz(p),seated)
  assert.equal(placed.y,placed.half[1])
  assert.equal(fixtureVolumeHit(s,...xyz(placed),...placed.half),'')
  const thing=s.things.find(row=>row.name===duck.name)
  assert.deepEqual(xyz(s.items[thing.id]),xyz(placed))
})

test('explicit placement inside Nia’s desk is rejected',()=>{
  const s=world()
  const at={x:-3.3,y:0,z:1}
  Object.assign(s.people[who],at)
  const result=placeImported(s,who,duck,{place:[-3.87,0,1]})
  assert.equal(result.ok,false)
  assert.equal(result.text,'Leave the nia computer clear.')
  assert.equal(s.things.some(row=>row.name===duck.name),false)
})

test('the named Nia computer surface still supports the duck',()=>{
  const s=world()
  Object.assign(s.people[who],{x:-3.3,z:1})
  const result=placeImported(s,who,duck,{place:'nia computer'})
  assert.equal(result.ok,true,result.text)
  const b=s.items[result.id],before=xyz(b)
  assert.ok(Math.abs(b.y-b.half[1]-.765)<1e-9)
  tick(s,.05)
  assert.deepEqual(xyz(b),before)
})

test('a loose duck already obstructing the chair still stops Nia standing',()=>{
  const s=world(),p=s.people[who]
  enqueue(s,who,[{op:'station',target:'nia computer'},{op:'sit',target:'nia computer'}])
  for(let i=0;i<500&&p.seated!=='computer';i++)tick(s,.05)
  assert.equal(p.seated,'computer')
  const result=placeImported(s,who,duck,{place:[-2.65,0,1]})
  assert.equal(result.ok,true,result.text)
  const b=s.items[result.id]
  // Seed the position reached by the previously overlapping import after fixture physics.
  b.x=p.x-.28
  const seated=xyz(p),blocked=xyz(b)
  enqueue(s,who,[{op:'stand'}])
  tick(s,.05)
  assert.equal(lastStand(s)?.ok,false)
  assert.equal(lastStand(s)?.result,'Blocked by '+result.id)
  assert.equal(p.seated,'computer')
  assert.equal(p.sitProgress,1)
  assert.deepEqual(xyz(p),seated)
  assert.deepEqual(xyz(b),blocked)
})

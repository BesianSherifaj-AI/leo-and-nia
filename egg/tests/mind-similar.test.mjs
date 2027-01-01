import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld} from '../web/engine.js'
import {spawnThing} from '../web/kits.js'
import {createLife} from '../web/life.js'
import {sightLine} from '../web/senses.js'

test('a host naming an unseen edible adds its name to the turn but never to grounded recall',async()=>{
  for(const visible of [true,false]){
    const s=createWorld(),p=s.people.Leo,reads=[],turns=[]
    s.settings={...s.settings,auto:false,voice:false}
    const lens=sightLine(s,'Leo')
    let position
    for(const dx of [-2,-1,0,1,2])for(const dz of [-2,-1,0,1,2]){
      const q={x:p.x+dx,y:p.y+1,z:p.z+dz}
      if(lens.sees(q))position=q
    }
    assert.ok(position)
    if(!visible)position.x+=100
    const item=spawnThing(s,{name:'green apple',size:'hand',parts:[{shape:'box',size:[1,1,1]}]},position)
    item.food=true
    Object.assign(s.items[item.id],position)
    const life=createLife(s,{mind:async(op,data)=>{if(op==='recall')reads.push(data);return {}},
      brain:async(kind,c)=>{if(kind==='hear')turns.push(c);return {kind:'order',steps:[],finished:true}},
      ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),
      demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
    life.hear('Leo','Room','Leo, eat the green apple','Leo')
    for(let i=0;i<50&&!turns.length;i++){life.step(.05);await new Promise(r=>setImmediate(r))}
    const read=reads.find(r=>r.order==='eat the green apple')
    assert.ok(read,JSON.stringify(reads))
    assert.ok(turns[0].foodNames.includes('green apple'))
    assert.equal(read.foods.includes('green apple'),visible)
  }
})

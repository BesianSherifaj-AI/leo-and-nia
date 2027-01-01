// Ten days of a Milo who is free and never ordered, and everything You do with him.
// He trusts You from the start, and a dog that trusts somebody does not play by himself.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as E from '../web/engine.js'
import {animalCommand,stepAnimals} from '../web/animals.js'

const json=v=>JSON.parse(JSON.stringify(v))
const world=()=>{const s=E.createWorld();s.settings={auto:false};s.sky.sync=false;s.sky.rate=1;s.sky.hour=12;s.sky.weather='clear';return s}
const isNight=h=>h<5.5||h>20.5
const ball=(s,x,z,vx=0)=>s.items.ball={...s.items.ball,x,y:.1,z,vx,vy:0,vz:0}
const MOST=.9

// An hour of the day takes a minute, as in the game. Each day starts at noon.
function tenDays(toy,fed){
  const s=world(),dog=s.wildlife.list.find(a=>a.kind==='dog'),rows=[]
  for(let d=0;d<10;d++){
    const r={awake:0,modes:{},sleepHigh:0};rows.push(r)
    for(let i=0;i<2880;i++){
      // The ball always lies beside him, wherever he went to drink.
      s.sky.hour=(12+i/120)%24;s.time+=.5;if(toy)ball(s,dog.x+1,dog.z);if(fed&&dog.hunger>35)dog.hunger=7
      stepAnimals(s,.5);r.sleepHigh=Math.max(r.sleepHigh,dog.sleep)
      if(!isNight(s.sky.hour)){r.awake++;r.modes[dog.mode]=(r.modes[dog.mode]||0)+1}
    }
    Object.assign(r,{hunger:dog.hunger,sleep:dog.sleep,curiosity:dog.curiosity})
  }
  return {s,rows}
}
for(const [name,toy,fed] of [['as he is',false,false],['with a ball beside him',true,false],['fed, with a ball beside him',true,true]])
  test('over ten days a free Milo '+name+' is never caught in play, drinks, and is rested every day',t=>{
    const {s,rows}=tenDays(toy,fed)
    rows.forEach((r,d)=>t.diagnostic('day '+(d+1)+' '+Object.entries(r.modes).map(([m,n])=>m+' '+(100*n/r.awake).toFixed(1)+'%').join(', ')+'; hunger '+r.hunger.toFixed(0)+', sleep '+r.sleep.toFixed(0)+', curiosity '+r.curiosity.toFixed(0)))
    for(const d of [2,6,10]){
      const r=rows[d-1],say='day '+d+' '+JSON.stringify(r)
      for(const m of ['play','sniff','follow'])assert.ok((r.modes[m]||0)/r.awake<=MOST,m+' '+say)
      assert.ok(r.sleepHigh<40&&r.sleep<1,say)
    }
    assert.ok(rows.some(r=>r.modes.drink))
    if(toy&&fed)assert.deepEqual(json(tenDays(toy,fed).s.wildlife),json(s.wildlife),'the same days give the same end')
  })

// ---------- What You do with him comes first ----------
// He is as curious and hungry as can be, a ball lies beside him and an egg not far off.
function withYou(){
  const s=world(),dog=s.wildlife.list.find(a=>a.kind==='dog'),you=s.people.You;s.wildlife.list=[dog]
  for(const id of ['apple','orange'])s.items[id].hidden=1e9
  Object.assign(dog,{curiosity:100,hunger:100});you.x=dog.x+1;you.z=dog.z;ball(s,dog.x,dog.z+1)
  s.items.egg={x:dog.x-2,y:.05,z:dog.z,vx:0,vy:0,vz:0}
  const run=(seconds,each)=>{for(let t=0;t<seconds;t+=.5){s.time+=.5;stepAnimals(s,.5);each?.()}}
  const say=(action,more={})=>assert.ok(animalCommand(s,'You',{action,animal:dog.id,...more}).ok,action)
  return {s,dog,you,run,say,eaten:()=>s.items.egg.hidden>s.time}
}
test('a called Milo comes to You, past the ball and the food',()=>{
  const {dog,you,run,say,eaten}=withYou();you.x+=3;say('call')
  run(9,()=>assert.equal(dog.mode,'follow'));assert.ok(Math.hypot(dog.x-you.x,dog.z-you.z)<1.5);assert.ok(!eaten())
})
test('sit, down and stay hold where he is',()=>{
  for(const word of ['sit','down','stay']){
    const {dog,run,say,eaten}=withYou();say('tell',{word});run(12);const at=[dog.x,dog.z]
    run(60,()=>assert.equal(dog.mode,word));assert.deepEqual([dog.x,dog.z],at);assert.ok(!eaten())
  }
})
test('a thrown ball is fetched and brought to You, with the word and without it',()=>{
  for(const word of ['fetch','']){
    const {s,dog,you,run,say,eaten}=withYou();if(word)say('tell',{word})
    ball(s,dog.x+3,dog.z,2);const seen=new Set();run(.5);assert.equal(dog.fetching,'ball')
    run(8,()=>{seen.add(dog.mode);if(seen.has('drop'))s.items.egg.hidden=1e9;else assert.ok(!eaten())})
    for(const m of ['fetch-return','drop'])assert.ok(seen.has(m),m);assert.equal(dog.carrying,null)
    assert.ok(Math.hypot(s.items.ball.x-you.x,s.items.ball.z-you.z)<2)
  }
})
test('food that You give him is eaten, and a hungry free Milo finds food himself before any ball',()=>{
  const a=withYou();a.s.items.egg.hidden=1e9;a.s.pantry.egg=1;a.say('feed',{food:'egg'});a.run(10)
  assert.equal(a.s.wildlife.feed[0].available,false);assert.ok(a.dog.hunger<75)
  const b=withYou(),seen=new Set();b.run(10,()=>seen.add(b.dog.mode));assert.ok(seen.has('sniff')&&!seen.has('play'));assert.ok(b.eaten()&&b.dog.hunger<75)
})

// The pot on the fire with real heat and water, on the pots that the engine itself makes.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,halt,snapPose,tick,upgrade} from '../web/engine.js'
import {cook} from '../web/senses.js'
import {stirStation} from '../web/motion/stir.js'
import {create,read} from '../web/world/heat.js'
import {CP_IRON,CP_WATER,L_VAP_J_KG} from '../web/world/chem.js'
import {BURN_C,DRY_CONTACT,FOOD_KG,FOOD_WATER,HOB,PACE,START_C,WATER_KG,heatPot,potAside,potReturned} from '../web/world/chem-live.js'

const close=(got,want,tolerance)=>assert.ok(Math.abs(got-want)<=tolerance,got+' vs '+want)
const soup=['potato','water'],pot=(parts=soup,seconds=120)=>({parts,seconds,by:'Leo',at:0,state:'raw'})
const fill=(food,water)=>[...Array(food).fill('potato'),...Array(water).fill('water')]
const word=(parts,r)=>cook(parts,r.seconds).state
// Everything above 0 C liquid, steam counted with what it took to make it.
const joules=p=>(p.body.heatCapacityJK+p.waterKg*CP_WATER)*p.body.tempC
function until(parts,wanted,hob){
  const p=pot(parts)
  for(let t=0;t<=120;t+=.05){const r=heatPot(p,t,hob);if(wanted(r,p))return t}
  return Infinity
}
const boils=(parts,hob)=>until(parts,r=>r.steamKg>0,hob)
const ready=(parts,hob)=>until(parts,r=>word(parts,r)==='done just right',hob)

function stove(put,seconds){
  const s=createWorld();s.pantry.potato=6
  Object.assign(s.people.Leo,stirStation,{y:0});snapPose(s,'Leo')
  enqueue(s,'Leo',[{op:'cook',put,seconds,dish:'soup'}])
  return s
}
// What the cook case would do on each tick, until the dish is served or the time is over.
function work(s,seconds=Infinity,each=()=>{}){
  for(let t=0;t<seconds&&(s.people.Leo.action||s.people.Leo.queue.length);t+=.05){
    tick(s,.05)
    if(s.pot)each(heatPot(s.pot,s.people.Leo.action.workElapsed),s.pot)
  }
  return s
}

test('in the running world every joule of the flame and every gram of water is booked once',()=>{
  const s=stove(soup,120),water=WATER_KG+FOOD_KG*FOOD_WATER
  let paid=0,gone=0,lost=0,start,last,calls=0
  // Its own copy of the pot, so the books are full even when the engine has already heated s.pot.
  work(s,Infinity,(_,stands)=>{
    const p=last??{parts:stands.parts,seconds:stands.seconds},r=heatPot(p,stands.heated)
    close(p.body.tempC,stands.body.tempC,.5);close(p.waterKg,stands.waterKg,1e-4)
    if(!start){assert.ok(p.heated<.1);start=(p.body.heatCapacityJK+water*CP_WATER)*START_C}
    paid+=r.heatJ;gone+=r.steamKg;lost+=r.steamJ;last=p;calls++
    close(p.waterKg+gone,water,1e-12)
    close(joules(p)+lost,start+paid,1e-3)
    assert.ok(r.heatJ>=0&&r.steamKg>=0)
  })
  assert.ok(calls>100&&paid>5e5,paid);assert.ok(gone>.3,gone)
  // Steam is paid for at boiling temperature.
  close(lost,gone*(100*CP_WATER+L_VAP_J_KG),gone*2000)
  assert.equal(s.pot,null);assert.equal(s.thermal.bodies.length,1,'only the served dish')
  assert.ok(last.heated>115)
})

test('asking twice, or for an earlier moment, pays nothing and changes nothing',()=>{
  const p=pot();heatPot(p,20)
  const before=structuredClone(p),again=heatPot(p,20)
  assert.deepEqual(p,before);assert.deepEqual([again.heatJ,again.steamKg,again.steamJ],[0,0,0])
  heatPot(p,5);assert.deepEqual(p,before)
  // The flame stops with the chosen time.
  const short=pot(soup,20);assert.equal(heatPot(short,999).seconds,again.seconds);assert.equal(short.heated,20)
})

test('the pan is the one temperature that is stored, as a body of heat.js',()=>{
  const p=pot(),r=heatPot(p,10)
  assert.deepEqual(read(create({bodies:[p.body]}),'pot'),p.body)
  assert.deepEqual(Object.keys(p).sort(),['at','body','by','cookAlpha','filled','heated','parts','seconds','state','waterKg'])
  assert.equal(r.tempC,p.body.tempC)
  assert.equal(JSON.stringify(p).match(/tempC|enthalpyJ|celsius/g).length,1)
})

test('the time to boil is the textbook one and follows water and flame',()=>{
  const want=(food,water,k)=>{
    const c=.7*CP_IRON+food*FOOD_KG*(1-FOOD_WATER)*837+(food*FOOD_KG*FOOD_WATER+water*WATER_KG)*CP_WATER
    return c/k*Math.log((HOB.tempC-START_C)/(HOB.tempC-100))/PACE
  }
  for(const [food,water] of [[1,1],[1,2],[1,4],[3,1],[0,1]])close(boils(fill(food,water)),want(food,water,HOB.conductanceWK),.06)
  close(boils(['potato']),want(1,0,HOB.conductanceWK*DRY_CONTACT),.06)
  const low={...HOB,conductanceWK:HOB.conductanceWK/2}
  close(boils(soup,low),2*boils(soup),.1)
  assert.ok(ready(soup)<ready(fill(1,2))&&ready(fill(1,2))<ready(fill(1,4)))
  assert.ok(ready(soup,low)>ready(soup)+10)
})

test('boiling water holds the food at 100 degrees, and only a dry pot burns',()=>{
  for(const [food,water] of [[1,0],[1,1],[2,2],[4,0],[0,4],[1,5]]){
    const parts=fill(food,water),p=pot(parts)
    let previous=-1,burnt=false
    for(let t=0;t<=120;t+=.1){
      const r=heatPot(p,t)
      if(p.waterKg)assert.ok(r.tempC<=100)
      burnt=word(parts,r)==='burnt'
      assert.equal(burnt,!p.waterKg&&r.tempC>=BURN_C)
      assert.ok(r.seconds>=previous&&r.tempC<=HOB.tempC);previous=r.seconds
    }
    assert.equal(burnt,food+water<3,parts+'')
  }
})

test('every recipe the kitchen teaches is still just right, and twice as long is too long',()=>{
  for(let n=1;n<=6;n++)for(let water=0;water<=n;water++)for(const spice of [[],['salt','sugar','pepper']]){
    const parts=[...fill(n-water,water),...spice],need=20+8*n
    assert.equal(word(parts,heatPot(pot(parts),need)),'done just right',parts+'')
    assert.match(word(parts,heatPot(pot(parts),need/3)),/^(raw|still hard)$/)
    if(2*need<=120)assert.equal(word(parts,heatPot(pot(parts),2*need)),'overcooked',parts+'')
  }
  assert.equal(word(soup,heatPot(pot(),5)),'raw');assert.equal(word(soup,heatPot(pot(),120)),'burnt')
})

test('the same result every time, in many small ticks or in one',()=>{
  for(const parts of [soup,['potato'],fill(1,5)])for(const end of [9,36,70,120]){
    const a=pot(parts),b=pot(parts),c=pot(parts)
    for(let t=0;t<end;t+=1/60){heatPot(a,t);heatPot(b,t)}
    const r=heatPot(a,end);heatPot(b,end);const one=heatPot(c,end)
    assert.deepEqual(a,b)
    close(a.body.tempC,c.body.tempC,.3);close(a.waterKg,c.waterKg,1e-4);close(r.seconds,one.seconds,1e-3)
  }
})

test('saved in the middle of cooking and loaded, the pot goes on exactly',()=>{
  const s=work(stove(soup,36),5)
  assert.ok(s.pot.body.tempC>30&&s.pot.heated>0)
  const copy=upgrade(JSON.parse(JSON.stringify(s)))??assert.fail()
  assert.deepEqual(copy.pot,s.pot)
  const ends=[s,copy].map(w=>{let last;work(w,Infinity,(r,p)=>{last=structuredClone(p)});return last})
  assert.deepEqual(ends[1],ends[0]);assert.ok(ends[0].waterKg>0)
})

test('a pot of an older or damaged save catches up from its worked time',()=>{
  const whole=pot();heatPot(whole,25)
  const bad=[{},{body:null},{body:{...whole.body,tempC:null},waterKg:.2,cookAlpha:0,heated:20},
    {body:whole.body,waterKg:-1,cookAlpha:0,heated:3},{body:whole.body,waterKg:.1,cookAlpha:2,heated:3},
    {body:{...whole.body,tempC:300},waterKg:.2,cookAlpha:0,heated:3},{...structuredClone(whole),heated:'x'},{...structuredClone(whole),heated:-1e12},{...structuredClone(whole),heated:null}]
  for(const fields of bad){
    const p={...pot(),...fields};heatPot(p,25)
    assert.deepEqual(p,whole,JSON.stringify(fields))
  }
})

test('other food put into the standing pot counts from cold for the time it was cooked',()=>{
  const p=pot(['water'],36);heatPot(p,.3);p.parts=soup;heatPot(p,20.3)
  const whole=pot(soup,36);heatPot(whole,20.3);assert.deepEqual(p,whole)
})

test('a broken off dish takes its heat along, and a world without cooking has none',()=>{
  const s=work(stove(soup,36),10);assert.ok(s.pot.body)
  halt(s,'Leo');assert.equal(s.pot,null);tick(s,.05)
  assert.equal(s.thermal,undefined)
  const idle=createWorld();for(let i=0;i<100;i++)tick(idle,.05)
  assert.ok(!idle.pot&&!idle.thermal)
})

test('a pot that waits cools toward the kitchen air and goes on from there, across a save',()=>{
  const s=createWorld(),p=pot(soup,36);s.time=100;heatPot(p,20)
  const kept=potAside(s,p),hot=p.body.tempC,water=p.waterKg;assert.equal(hot,100)
  const c=p.body.heatCapacityJK+water*CP_WATER,k=.3*3680/175
  for(const wait of [0,60,600,36000]){
    const w=JSON.parse(JSON.stringify({time:100+wait,kept})),back={...pot(['water'],36)}
    heatPot(back,.05);back.parts=soup;s.time=w.time;s.pot=back
    potReturned(s,back,w.kept)
    const want=21.5+(hot-21.5)*Math.exp(-k*wait/c)
    close(back.body.tempC,want,1e-9);assert.equal(back.waterKg,water);assert.equal(back.cookAlpha,p.cookAlpha)
    // The flame starts from that temperature, and is paid only for the new time.
    const r=heatPot(back,20.05);assert.ok(r.tempC>=back.body.tempC&&r.tempC-want<.5&&r.heatJ<700,wait+' '+r.tempC)
  }
})

test('a waiting pot without usable heat falls back to its worked time',()=>{
  const s=createWorld(),whole=pot();heatPot(whole,20)
  assert.equal(potAside(s,pot()),undefined)
  for(const kept of [undefined,{},{...potAside(s,whole),body:{id:'pot',heatCapacityJK:-1,tempC:50}}]){
    const p=pot();potReturned(s,p,kept);heatPot(p,20);assert.deepEqual(p,whole)
  }
})

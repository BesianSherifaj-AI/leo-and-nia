// An old fault of the cat and the songbirds: their sleep rose every night and never fell again,
// so after some days the cat slept around the clock.
import assert from 'node:assert/strict'
import test from 'node:test'
import * as E from '../web/engine.js'
import {stepAnimals} from '../web/animals.js'
import {read} from '../web/world/animal-ai.js'

const json=v=>JSON.parse(JSON.stringify(v))
const world=()=>{const s=E.createWorld();s.settings={auto:false};s.sky.sync=false;s.sky.rate=1;s.sky.weather='clear';return s}
const choice=(s,a)=>read(s.worldSim.animalAi,a.id)?.lastChoice
const isNight=h=>h<5.5||h>20.5
// An hour of the day takes a minute, as in the game. Each day starts at noon.
function days(s,n,each){
  for(let d=0;d<n;d++)for(let i=0;i<2880;i++){s.sky.hour=(12+i/120)%24;s.time+=.5;stepAnimals(s,.5);each(d,s.sky.hour)}
}
const week=()=>{
  const s=world(),cat=s.wildlife.list.find(a=>a.kind==='cat'),birds=s.wildlife.list.filter(a=>a.kind==='bird')
  const rows=Array.from({length:7},()=>({night:0,day:0,modes:{},catHigh:0,birdHigh:0,birdLow:100,birdRoost:0,birdDayRoost:0}))
  days(s,7,(d,hour)=>{
    const r=rows[d],night=isNight(hour)
    if(cat.mode==='sleep')r[night?'night':'day']+=1/120
    if(!night)r.modes[cat.mode]=(r.modes[cat.mode]||0)+1/120
    r.catHigh=Math.max(r.catHigh,cat.sleep)
    for(const b of birds){r.birdHigh=Math.max(r.birdHigh,b.sleep);r.birdLow=Math.min(r.birdLow,b.sleep)}
    if(choice(s,birds[0])==='roost')r[night?'birdRoost':'birdDayRoost']+=1/120
  })
  return {s,rows}
}
const {s:after,rows}=week()
const round=v=>JSON.stringify(v,(k,n)=>typeof n==='number'?+n.toFixed(1):n)

test('the cat sleeps at night and a part of the day, and is awake for the rest, all week',t=>{
  rows.forEach((r,d)=>t.diagnostic('day '+(d+1)+' '+round(r)))
  rows.forEach((r,d)=>{
    const all=r.night+r.day,say='day '+(d+1)+': '+round(r)
    assert.ok(r.night>8,say);assert.ok(all>8&&all<17,say);assert.ok(15-r.day>7,say);assert.ok(r.catHigh<80,say)
  })
})

test('a cat that is tired in the morning still naps by day, and the choice module roosts with it',()=>{
  const s=world(),cat=s.wildlife.list.find(a=>a.kind==='cat');s.wildlife.list=[cat];cat.sleep=60;s.sky.hour=8
  const run=n=>{for(let i=0;i<n*2;i++){s.time+=.5;stepAnimals(s,.5)}}
  run(30);assert.equal(cat.mode,'sleep');assert.equal(choice(s,cat),'roost')
  run(90);assert.notEqual(cat.mode,'sleep');assert.equal(choice(s,cat),'idle');const low=cat.sleep
  run(120);assert.notEqual(cat.mode,'sleep');assert.ok(cat.sleep<=low,'no falling asleep and waking in turns')
})

test('the sleep of the songbirds rises at night and is gone again during the day, and they roost only at night',()=>{
  rows.forEach((r,d)=>{
    const say='day '+(d+1)+': '+round(r)
    assert.ok(r.birdHigh>10&&r.birdHigh<40,say);assert.ok(r.birdLow<1,say);assert.ok(r.birdRoost>8,say);assert.ok(r.birdDayRoost<.2,say)
  })
})

test('an old save with a worn-out cat and birds loads as it is and recovers',()=>{
  const old=json(world());for(const a of old.wildlife.list)a.sleep=100
  const s=E.upgrade(old),list=s.wildlife.list.filter(a=>a.kind==='cat'||a.kind==='bird')
  assert.ok(list.every(a=>a.sleep===100));const cat=list.find(a=>a.kind==='cat');let awake=0
  days(s,2,(d,hour)=>{if(d===1&&!isNight(hour)&&cat.mode!=='sleep')awake+=1/120})
  assert.ok(awake>2,'awake by day '+awake);for(const a of list)assert.ok(a.sleep<100,a.id)
})

test('the same week gives the same end',()=>assert.deepEqual(json(week().s.wildlife),json(after.wildlife)))

// ---------- What the waking cat does ----------
const MOST=.9
test('over ten days the waking cat suns itself, goes about and climbs a little, and no one thing fills its day',t=>{
  const s=world(),cat=s.wildlife.list.find(a=>a.kind==='cat'),rows=Array.from({length:10},()=>({awake:0,moving:0,modes:{},spells:0}));let was=''
  days(s,10,(d,hour)=>{
    const r=rows[d];if(cat.mode==='climb'&&was!=='climb')r.spells++;was=cat.mode
    if(isNight(hour)||cat.mode==='sleep')return
    r.awake++;r.modes[cat.mode]=(r.modes[cat.mode]||0)+1;if(cat.walk>0)r.moving++
  })
  const share=(r,m)=>(r.modes[m]||0)/r.awake
  rows.forEach((r,d)=>t.diagnostic('day '+(d+1)+' awake '+(r.awake/120).toFixed(1)+' h, '+Object.keys(r.modes).map(m=>m+' '+(100*share(r,m)).toFixed(1)+'%').join(', ')+', moving '+(100*r.moving/r.awake).toFixed(1)+'%, climbs '+r.spells))
  for(const d of [2,6,10]){
    const r=rows[d-1],say='day '+d+' '+JSON.stringify(r)
    for(const m of Object.keys(r.modes))assert.ok(share(r,m)<=MOST,m+' '+say)
    assert.ok(share(r,'sun')>.3,say);assert.ok(r.moving>0,say);assert.ok(share(r,'climb')>.05,say)
    assert.ok(r.spells>0&&r.spells<5,'no climbing and coming down in turns: '+say)
  }
})

test('a cat with a toy plays, has enough of it, and sleeps at night',()=>{
  const s=world(),cat=s.wildlife.list.find(a=>a.kind==='cat');s.wildlife.list=[cat];cat.curiosity=40
  s.items.ball={...s.items.ball,x:cat.x+1,y:.1,z:cat.z,vx:0,vy:0,vz:0};const run=n=>{for(let i=0;i<n*2;i++){s.time+=.5;stepAnimals(s,.5)}}
  run(5);assert.equal(cat.mode,'play');run(300);assert.notEqual(cat.mode,'play')
  s.sky.hour=23;run(60);assert.equal(cat.mode,'sleep')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {radioListen} from '../web/radio.js'
import {INVENTED,link,wallsBetween} from '../web/world/phonenet.js'

const at=(x,y=0,z=0)=>({x,y,z})
const metres=d=>link({tx:at(0),rx:at(d),walls:0})
const far=[0,.001,.5,1,2,5,12,50,120,299.999,300,300.001,450,5000,1e9]

test('every scenario number is an invented teaching default, not measured radio and not a real 5G network',()=>{
  assert.deepEqual({...INVENTED},{rangeM:300,wallLossDb:8,baseDelayMs:4,maxDelayMs:200,nearM:1,delayMsPerDb:2,maxBars:4})
  assert.ok(Object.isFrozen(INVENTED))
})

test('the same place works, with the floor delay and full bars',()=>{
  assert.deepEqual(link({tx:at(3,1,-2),rx:at(3,1,-2),walls:0}),{inRange:true,lossDb:0,delayMs:4,bars:4,synthetic:true})
})

test('loss and delay never fall and bars never rise with distance or walls',()=>{
  const notBetter=(worse,q,label)=>{
    assert.ok(worse.lossDb>=q.lossDb,label)
    assert.ok(worse.delayMs>=q.delayMs,label)
    assert.ok(worse.bars<=q.bars,label)
    assert.ok(Number(worse.inRange)<=Number(q.inRange),label)
  }
  for(let walls=0;walls<=30;walls++)for(let i=0;i<far.length;i++){
    const q=link({tx:at(0),rx:at(far[i]),walls}),label=far[i]+' m, '+walls+' walls'
    notBetter(link({tx:at(0),rx:at(far[i]),walls:walls+1}),q,label)
    if(i+1<far.length)notBetter(link({tx:at(0),rx:at(far[i+1]),walls}),q,label)
  }
})

test('each wall adds 8 dB and distance counts in all three directions',()=>{
  for(const walls of [1,2,7])assert.ok(Math.abs(link({tx:at(0),rx:at(40),walls}).lossDb-metres(40).lossDb-8*walls)<1e-9)
  const q=metres(13)
  assert.deepEqual(link({tx:at(0),rx:at(3,4,12),walls:0}),q)
  assert.deepEqual(link({tx:at(3,4,12),rx:at(0),walls:0}),q)
  assert.deepEqual(link({tx:{x:0,z:0},rx:{x:13,z:0},walls:0}),q)
})

test('300 m is the last distance in range',()=>{
  assert.equal(metres(300).inRange,true)
  assert.ok(metres(300).bars>=1)
  const out=metres(300.001)
  assert.equal(out.inRange,false)
  assert.equal(out.bars,0)
  assert.equal(out.delayMs,200)
})

test('delay stays between 4 and 200 ms and a link that would need more is dropped',()=>{
  let dropped=0
  for(const d of far)for(let walls=0;walls<=40;walls++){
    const q=link({tx:at(0),rx:at(d),walls})
    assert.ok(q.delayMs>=4&&q.delayMs<=200)
    assert.ok(Number.isInteger(q.bars)&&q.bars>=0&&q.bars<=4)
    assert.equal(q.bars>0,q.inRange)
    assert.equal(q.synthetic,true)
    if(!q.inRange&&d<=300){dropped++;assert.equal(q.delayMs,200)}
  }
  assert.ok(dropped>0)
  // At one metre twelve walls need 196 ms and the thirteenth 212 ms.
  assert.deepEqual(link({tx:at(0),rx:at(1),walls:12}),{inRange:true,lossDb:96,delayMs:196,bars:1,synthetic:true})
  assert.deepEqual(link({tx:at(0),rx:at(1),walls:13}),{inRange:false,lossDb:104,delayMs:200,bars:0,synthetic:true})
})

test('non-finite and malformed input is refused',()=>{
  const good={tx:at(0),rx:at(5),walls:0}
  for(const bad of [NaN,Infinity,-Infinity,'1',null])for(const end of ['tx','rx'])for(const axis of ['x','y','z']){
    if(bad===null&&axis==='y')continue // A missing height is ground level, as in radio.js.
    const q={...good,[end]:{...good[end],[axis]:bad}}
    assert.throws(()=>link(q),RangeError,end+'.'+axis+' '+bad)
    assert.throws(()=>wallsBetween({cells:{}},q.tx,q.rx),RangeError,end+'.'+axis+' '+bad)
  }
  for(const walls of [NaN,Infinity,-1,.5,'1',null,undefined])assert.throws(()=>link({...good,walls}),RangeError,'walls '+walls)
  for(const q of [undefined,{},{tx:good.tx,walls:0},{rx:good.rx,walls:0}])assert.throws(()=>link(q),RangeError)
  assert.throws(()=>link({tx:at(-1.7e308),rx:at(1.7e308),walls:0}),RangeError)
})

test('no clock, no randomness, no state and no change to the input',t=>{
  const freeze=q=>{Object.values(q).forEach(v=>v&&typeof v==='object'&&freeze(v));return Object.freeze(q)}
  const q=freeze({tx:at(1,2,3),rx:at(40,2,-7),walls:2}),grid=freeze({cells:{'20,4,0':['stone',0,0]}})
  const forbidden=()=>{throw Error('not allowed here')}
  t.mock.method(Math,'random',forbidden);t.mock.method(Date,'now',forbidden);t.mock.method(performance,'now',forbidden)
  const first=link(q),count=wallsBetween(grid,q.tx,q.rx)
  link({tx:at(0),rx:at(299),walls:9});wallsBetween({cells:{}},at(0),at(50))
  assert.deepEqual(link(q),first)
  assert.equal(wallsBetween(grid,q.tx,q.rx),count)
})

// Both ends stand in the middle of a block cell, 10 m apart unless a layout says otherwise.
const a=at(.25,.25,.25),b=at(10.25,.25,.25)
const row=(...xs)=>Object.fromEntries(xs.map(x=>[x+',0,0',['stone',0,0]]))
const layouts=[
  ['open air',{},a,b,0],
  ['one thin wall',row(8),a,b,1],
  ['one wall four blocks thick counts once',row(7,8,9,10),a,b,1],
  ['three walls with gaps',row(5,9,10,15),a,b,3],
  ['a closed door is a wall',{'8,0,0':['door',0,0]},a,b,1],
  ['an open door is not',{'8,0,0':['door',0,1]},a,b,0],
  ['a lever is not solid',{'8,0,0':['lever',0,0]},a,b,0],
  ['a floor slab between two storeys',{'0,6,0':['stone',0,0]},a,at(.25,6.25,.25),1],
  ['a diagonal through a corner block',{'10,0,10':['stone',0,0]},a,at(10.25,.25,10.25),1],
  ['a wall beside the path',{'8,0,4':['stone',0,0]},a,b,0]
]
for(const [name,cells,tx,rx,walls] of layouts)test('wall count agrees with radioListen: '+name,()=>{
  const grid={cells}
  const heard=radioListen({grid},rx,7,500,[{at:tx,channel:7,rangeM:500,q:{text:'hello'}}])
  assert.equal(heard.ok,true)
  assert.equal(heard.walls,walls)
  assert.equal(wallsBetween(grid,tx,rx),walls)
  assert.equal(wallsBetween(grid,rx,tx),walls)
})

test('walls are still counted where the short-range radio itself has gone silent',()=>{
  const grid={cells:row(...Array.from({length:12},(_,i)=>2+i*3))},rx=at(40.25,.25,.25)
  assert.equal(radioListen({grid},rx,7,500,[{at:a,channel:7,rangeM:500,q:{}}]).code,'loss')
  assert.equal(wallsBetween(grid,a,rx),12)
})

test('a world without blocks has no walls and a hopeless distance is refused, not sampled',()=>{
  assert.equal(wallsBetween(undefined,a,b),0)
  assert.equal(wallsBetween({},a,b),0)
  assert.equal(wallsBetween({cells:{}},at(0),at(1000)),0)
  assert.throws(()=>wallsBetween({cells:{}},at(0),at(1e12)),RangeError)
})

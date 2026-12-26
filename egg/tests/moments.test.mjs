import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createMoments} from '../web/moments.js'

// Public subset of worker.js's merged viewer snapshot. No worker, sockets,
// saved worlds, model, browser permissions or storage needed.
function viewer(s){
  const {time,sky,soccer,garden,game,gallery,basket,hoops}=s
  const built=s.history.length+s.world.length+s.grid.makes.filter(m=>m.done).length
  return structuredClone({time,sky,soccer,garden,game,gallery,basket,hoops,built})
}
const kinds=m=>m.read().entries.map(e=>e.kind)
const diagram=e=>decodeURIComponent(e.image.split(',')[1])

test('all off reads nothing, clips only reads time, chronicle only cannot mark',()=>{
  const blocked=new Proxy({},{get(){throw Error('unexpected read')}})
  const none=createMoments({chronicle:false,clips:false})
  none.pictures(true)
  assert.equal(none.update(blocked),false)
  assert.equal(none.mark(),false)
  assert.equal(none.read().pictures,false)
  const clips=createMoments({chronicle:false})
  assert.equal(clips.mark(),false)
  clips.update({time:0,get game(){throw Error('unexpected read')}})
  assert.ok(clips.mark())
  assert.equal(clips.read().marks[0].time,0)
  assert.deepEqual(kinds(clips),[])
  const recap=createMoments({clips:false})
  recap.update({time:0,built:7})
  recap.update({time:1,built:8})
  assert.deepEqual(kinds(recap),['build'])
  assert.equal(recap.mark(recap.read().entries[0].id),false)
  assert.equal(recap.mark(),false)
  assert.deepEqual(JSON.parse(recap.exportJSON()).marks,[])
})

test('a real tick ripens a crop, joining mid-session invents no earlier history',()=>{
  const s=createWorld(),m=createMoments()
  s.garden[0]={seed:'tomato',grown:.9999,water:1}
  s.basket=5
  assert.equal(m.update(viewer(s)),false)
  assert.equal(m.read().unseen,0)
  tick(s,.1)
  assert.equal(s.garden[0].grown,1)
  const snap=viewer(s),before=structuredClone(snap)
  assert.ok(m.update(snap))
  assert.equal(m.update(snap),false)
  assert.deepEqual(snap,before)
  assert.match(m.read().entries[0].title,/bed 1 is ready/)
  assert.equal(m.read().entries[0].image,undefined)
  assert.equal(m.read().unseen,1)
  m.seen()
  assert.equal(m.read().unseen,0)
  assert.equal(m.read().entries[0].fresh,false)
})

test('mutable merged snapshots, paused repeats, incremental progress and score resets',()=>{
  const s=viewer(createWorld()),m=createMoments()
  m.update(s)
  s.garden[1]={grown:.04}
  s.soccer.red=1
  s.built=2
  s.hoops.Leo.made=1
  s.sky.weather='aurora'
  assert.ok(m.update(s))
  assert.deepEqual(kinds(m).sort(),['build','football','garden','hoops','weather'])
  s.soccer.red=0
  s.garden[1].grown=.92
  s.hoops.Leo.shots++
  s.sky.weather='not-a-weather'
  assert.equal(m.update(s),false)
  s.garden[1]=null
  s.basket++
  s.soccer.blue=1
  m.update(s)
  assert.deepEqual(kinds(m).slice(0,2),['football','harvest'])
  assert.match(m.read().entries[0].title,/Red 0 .* 1 Blue/)
  assert.equal(m.update(structuredClone(s)),false)
})

test('a first completed board has no previous over field and rotating art still counts',()=>{
  const s=viewer(createWorld()),m=createMoments()
  s.gallery=Array.from({length:6},(_,i)=>({id:i+1}))
  m.update(s)
  s.gallery.shift()
  s.gallery.push({id:7})
  s.game.over=s.time=3
  m.update(s)
  assert.deepEqual(kinds(m),['game','gallery'])
  s.game.over=null
  assert.equal(m.update(s),false)
  s.game.over=s.time=18
  assert.ok(m.update(s))
  assert.equal(m.read().unseen,3)
})

test('mark a past change and the current snapshot, preserving exact times across midnight',t=>{
  const m=createMoments()
  const when=t.mock.method(Date,'now',()=>Date.UTC(2026,0,1,12,1,2,345))
  m.update({time:200,built:0})
  m.update({time:3599.9996,built:1})
  const e=m.read().entries[0]
  assert.equal(e.stamp,'01:00:00.000')
  when.mock.mockImplementation(()=>Date.UTC(2026,0,2,18,2,3,102))
  m.update({time:90061.0006,built:1})
  assert.ok(m.mark())
  assert.equal(m.mark(),false)
  assert.equal(m.mark('missing'),false)
  assert.ok(m.mark(e.id))
  assert.equal(m.mark(e.id),false)
  assert.equal(m.read().marks[0].id,e.id)
  const file=JSON.parse(m.exportJSON())
  assert.match(file.clock,/world seconds/)
  assert.deepEqual(file.marks.map(x=>[x.time,x.stamp,x.utc]),[
    [3599.9996,'01:00:00.000','2026-01-01T12:01:02.345Z'],
    [90061.0006,'25:01:01.001','2026-01-02T18:02:03.102Z']])
  assert.ok(m.remove(e.id))
  assert.equal(m.remove(e.id),false)
  assert.equal(m.read().marks.length,1)
})

test('invalid timestamps never replace the baseline, and rewind and clear isolate worlds',()=>{
  const m=createMoments()
  for(const time of [null,false,'4',NaN,-1,Infinity,Number.MAX_VALUE])assert.equal(m.update({time}),false)
  assert.equal(m.mark(),false)
  m.update({time:5,built:8})
  m.update({time:6,built:9})
  const old=m.read().entries[0].id
  m.mark(old)
  assert.ok(m.update({time:0,built:12}))
  assert.deepEqual(kinds(m),[])
  assert.deepEqual(m.read().marks,[])
  m.update({time:1,built:13})
  assert.equal(m.mark(old),false)
  assert.equal(m.read().unseen,1)
  m.clear()
  assert.equal(m.mark(),false)
  assert.equal(m.read().unseen,0)
  assert.equal(m.update({time:10,built:99}),false)
})

test('new and unread changes are bounded, pinned changes survive eviction, full marks reject',()=>{
  const m=createMoments()
  m.update({time:0,built:0})
  for(let i=1;i<=200;i++){
    m.update({time:i,built:i})
    if(i===1)assert.ok(m.mark(m.read().entries[0].id))
    else if(i<=24)assert.ok(m.mark())
  }
  assert.equal(m.mark(),false)
  const r=m.read()
  assert.equal(r.marks.length,r.limit)
  assert.equal(r.marks.at(-1).time,1)
  assert.equal(r.entries.length,48)
  assert.equal(r.unseen,48)
  assert.equal(r.lost,152)
  assert.ok(m.remove(r.marks[0].id))
  assert.ok(m.mark())
  m.seen()
  m.update({time:201,built:201})
  assert.equal(m.read().lost,0)
  assert.equal(m.read().unseen,1)
  assert.equal(m.read().entries.filter(e=>e.fresh).length,1)
  assert.ok(m.read().entries[0].fresh)
})

test('illustrations are opt-in diagrams, erasing also reaches evicted pinned cards',()=>{
  const m=createMoments()
  m.update({time:0,built:0})
  m.update({time:1,built:1})
  m.pictures(true)
  assert.equal(m.read().entries[0].image,undefined)
  m.update({time:2,built:2})
  const e=m.read().entries[0]
  assert.match(e.image,/^data:image\/svg\+xml;charset=utf-8,/)
  assert.match(diagram(e),/>2<\/text>/)
  m.mark(e.id)
  for(let i=3;i<55;i++)m.update({time:i,built:i})
  assert.ok(m.read().marks[0].image)
  assert.doesNotMatch(m.exportJSON(),/image|svg|data:/i)
  m.pictures(false)
  assert.ok([...m.read().entries,...m.read().marks].every(e=>!e.image))
})

test('diagram failure falls back to text without losing a bookmark',t=>{
  const m=createMoments()
  m.pictures(true)
  m.update({time:0,built:0})
  const encoder=t.mock.method(globalThis,'encodeURIComponent',()=>{throw Error('encoder unavailable')})
  assert.ok(m.update({time:2,built:1}))
  encoder.mock.restore()
  const e=m.read().entries[0]
  assert.equal(e.image,undefined)
  assert.ok(m.mark(e.id))
  assert.equal(JSON.parse(m.exportJSON()).marks[0].time,2)
  m.update({time:3,built:2})
  assert.ok(m.read().entries[0].image)
})

test('no private text, identities, arbitrary markup, or source pictures reach any output',()=>{
  const secret='PRIVATE_42<script/>',s=viewer(createWorld()),m=createMoments()
  const forbidden=()=>{throw Error('read a forbidden field')}
  for(const key of ['people','minds','credits','events','caption','requests','notes','screen','host','chat','sheets'])
    Object.defineProperty(s,key,{get:forbidden})
  m.pictures(true)
  m.update(s)
  s.time=s.game.over=1
  s.game.pair=[secret,'other']
  s.game.cells=[secret,'other','other',secret,'','',secret,'','']
  s.soccer={red:1,blue:0,teams:{[secret]:'red'}}
  s.hoops={[secret]:{made:1}}
  s.gallery=[{id:10,title:secret,get lines(){return forbidden()}}]
  s.garden[0]={grown:.1,by:secret,seed:secret}
  s.built=s.basket=1
  s.sky.weather='fireflies'
  m.update(s)
  assert.equal(m.read().entries.length,8)
  for(const e of m.read().entries){
    assert.ok(m.mark(e.id))
    const svg=diagram(e)
    assert.match(svg,/^<svg .*<\/svg>$/)
    assert.doesNotMatch(svg,/PRIVATE|script|href|foreignObject|other|<image/i)
  }
  s.sky.weather=secret
  s.gallery.push({id:secret})
  s.soccer.blue=secret
  assert.equal(m.update(s),false)
  const copy=m.read()
  copy.marks[0].title=secret
  copy.entries.splice(0)
  assert.equal(m.read().entries.length,8)
  assert.doesNotMatch(m.exportJSON()+JSON.stringify(m.read()),/PRIVATE|script|other|secret|data:text/i)
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {plan} from '../web/drawing.js'
import {createWorld,enqueue,tick} from '../web/engine.js'

const sketch=(...parts)=>({op:'sketch',parts:parts.map(p=>typeof p==='string'?{d:p}:p),color:'#0d568a'})
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,[a,b].join(' != '))
const distance=(a,b)=>Math.hypot((a[0]-b[0])*4,(a[1]-b[1])*2)

test('absolute and relative SVG preserve exact corners, closure and pen lifts',()=>{
  const raw={op:'draw',target:'board',points:[[.1,.4],[.3,.6]]}
  const [first,second,third]=plan([sketch('M 10 10 H 40 V 40 H 10 Z m 60 0 30 0 0 30 z'),raw])
  assert.equal(third,raw)
  assert.equal(first.points.length,5)
  assert.equal(second.points.length,4)
  assert.deepEqual(first.points.at(-1),first.points[0])
  near(distance(first.points[0],first.points[1]),distance(first.points[1],first.points[2]))
  near(distance(first.points[1],second.points[0]),distance(first.points[0],first.points[1]))
  assert.equal(second.color,'#0d568a')
})

test('quadratic, smooth cubic, arc and ellipse strokes preserve aspect and closure',()=>{
  const [circle,other]=plan([sketch('M 20 50 A 30 30 0 1 1 80 50 a 30 30 0 1 1 -60 0 Z','circle 50 50 30')])
  for(const line of [circle,other]){
    assert.ok(line.points.length>24&&line.points.length<192)
    assert.deepEqual(line.points.at(-1),line.points[0])
    for(const p of line.points)near(distance(p,[.5,.6]),.55)
  }
  for(const d of ['M0 50 c10 -20 30 -20 40 0 s30 20 40 0','M0 50 Q20 0 40 50 T80 50']){
    const [{points}]=plan([sketch(d)])
    assert.ok(points.length>10)
    assert.ok(points.some(([x,y])=>x===.5&&Math.abs(y-.6)<1e-8))
  }
})

test('mirroring preserves handedness and suppresses exact duplicates',()=>{
  const component={mode:'pair',d:'M 50 40 L 90 60 L 50 50 Z'}
  const [a,b,...extra]=plan([sketch(component,component)])
  assert.equal(extra.length,0)
  for(const [i,[x,y]] of a.points.entries()){
    near(x+b.points[i][0],1)
    near(y,b.points[i][1])
  }
})

test('reject invalid, oversize or executable input before any sketch is queued',()=>{
  for(const d of ['','<path d="M 0 0 L 1 1"/>','M10 0 L 20','M 1 1 Q.','M0,0 M1 1','M0 0 L1e999 4','rays 50 50 20 30 90','M 0 0 L 2 3 Z'.repeat(105)])
    assert.throws(()=>plan([sketch(d)]))
  assert.throws(()=>plan([sketch('rays 50 50 30 40 24','circle 50 50 4')]))
})

// Replays two different synthetic outputs from the installed 9B model. No subject lookup in the planner.
const cases=[
  ['Nia',sketch('circle 50 50 20','rays 50 50 30 40 12'),13],
  ['Leo',sketch('ellipse 50 50 10 80',{mode:'pair',d:'M 50 35 L 20 35 L 20 65 L 50 65 Z'},
    {mode:'pair',d:'M 50 75 L 35 75 L 35 85 L 50 85 Z'},'ellipse 50 20 12 6'),6],
]
for(const [name,action,count] of cases){
  test(name+' reaches each sampled point in a model design without drawing across pen lifts',()=>{
    const s=createWorld(),strokes=plan([action])
    assert.equal(strokes.length,count)
    enqueue(s,name,[{op:'look',target:'tray'},{op:'approach',target:'pen'},{op:'take',target:'pen'},
      {op:'approach',target:'board'},...strokes])
    for(let i=0;i<60;i++)tick(s,1)
    assert.equal(s.skills[name].draw?.ok,count,JSON.stringify(s.minds[name].practice))
    const lifts=s.lines.filter(([x,y,u,v])=>x===u&&y===v)
    assert.equal(lifts.length,count)
    let cursor=0,worst=0
    for(const stroke of strokes)for(const p of stroke.points){
      while(cursor<s.lines.length&&distance(s.lines[cursor].slice(2,4),p)>.001)cursor++
      assert.ok(cursor<s.lines.length,'missed a waypoint')
      worst=Math.max(worst,distance(s.lines[cursor++].slice(2,4),p))
    }
    console.log(name,count+' strokes',s.lines.length+' marks',worst+' m largest waypoint error')
  })
}

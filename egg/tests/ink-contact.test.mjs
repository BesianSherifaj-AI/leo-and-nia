import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,snapPose,standAt,tick,upgrade} from '../web/engine.js'
import {contact,travel} from '../web/board.js'
import {boardSpots} from '../web/places.js'
import {compile} from '../web/strokes.js'

const dt=1/60
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const uvGap=(a,b)=>Math.hypot(4*(a[0]-b[0]),2*(a[1]-b[1]))
const room=(n='Nia',board='wall')=>{
  const s=createWorld(),p=s.people[n]
  s.open=true
  for(const who in s.people)if(who!==n)s.people[who].away=true
  Object.assign(p,standAt(boardSpots.find(b=>b.id===board),.5),{held:'pen'})
  snapPose(s,n)
  s.minds[n].pace=10
  return {s,p,n}
}
function execute(s,p,n,a,inspect=()=>{}){
  enqueue(s,n,[a])
  for(let i=0;i<1800&&(p.action||p.queue.length||p.lower);i++){
    tick(s,dt);inspect()
  }
  assert.equal(p.action,null)
  return s.minds[n].result
}

test('10x board markers leave contiguous pieces and hit every requested corner',()=>{
  for(const board of ['wall','garden']){
    const {s,p,n}=room('Nia',board),page=board==='wall'?s:s.boards[board]
    const points=[[.41,.39],[.54,.39],[.54,.51],[.58,.52]]
    const result=execute(s,p,n,{op:'draw',target:'board',board,points})
    assert.equal(result.ok,true,result.result)
    for(const [i,l] of page.lines.entries()){
      assert.ok(uvGap(l,l.slice(2,4))<=.05)
      if(i)assert.deepEqual(l.slice(0,2),page.lines[i-1].slice(2,4))
    }
    assert.equal(page.lines.filter(l=>uvGap(l,l.slice(2,4))===0).length,1)
    for(const point of points)assert.ok(page.lines.some(l=>uvGap(point,l.slice(2,4))<.001))
    const saved=JSON.parse(JSON.stringify(s));upgrade(saved)
    assert.deepEqual((board==='wall'?saved:saved.boards[board]).lines,page.lines)
  }
})

test('10x strokes use solved contact and retain both pen lifts on canvas and paper',()=>{
  for(const place of ['easel','table']){
    const {s,p,n}=room('Leo')
    const [a]=compile([{d:'M42 42 L63 42 L63 59 M73 54 L91 57 L91 47',tool:'pencil'}],
      {by:n,place,paper:place==='easel'?'canvas':'sketch'})
    let previous
    const result=execute(s,p,n,a,()=>{
      const record=s.lines.at(-1)
      if(!record||record===previous)return
      previous=record
      const m=record[7],tip=m.trace?.slice(2)||m.shape.at(-1).at(-1)
      assert.ok(gap(p.hand,contact(m,tip))<.00002)
    })
    assert.equal(result.ok,true,result.result)
    assert.equal(s.lines.length,1)
    const m=s.lines[0][7],{paths}=travel(m)
    assert.equal(paths.length,2)
    for(const [i,path] of paths.entries()){
      for(const [j,point] of path.entries())
        if(j)assert.ok(gap(contact(m,point),contact(m,path[j-1]))<=.05)
      for(const point of m.shape[i])assert.ok(path.some(q=>gap(contact(m,q),contact(m,point))<.001))
    }
  }
})

test('Nia draws and wipes a 2.05 m path at both boards with at most 8 cm of heel rise',()=>{
  for(const board of ['wall','garden']){
    const {s,p,n}=room('Nia',board),page=board==='wall'?s:s.boards[board]
    let heel=0
    const result=execute(s,p,n,{op:'draw',target:'board',board,points:[[.41,.30],[.58,.30],[.6,.33],[.61,.30]]},()=>{
      heel=Math.max(heel,.203*Math.sin(p.gait.boardTilt||0))
      assert.ok(!p.fall)
    })
    assert.equal(result.ok,true,board+' '+result.result)
    assert.ok(heel>.02&&heel<=.08,heel)
    assert.ok(page.lines.length>10)
    p.held='eraser'
    const wiped=execute(s,p,n,{op:'wipe',target:'board',board})
    assert.equal(wiped.ok,true,board+' '+wiped.result)
    assert.equal(page.lines.length,0)
    p.held='pen'
    const refused=execute(s,p,n,{op:'draw',target:'board',board,points:[[.5,0]]})
    assert.equal(refused.ok,false)
    assert.match(refused.result,/[1-9]\d\.\d cm short/)
    assert.equal(page.lines.length,0)
  }
})

test('an artist steps in to reach a high frame, keeping the pen on the board',()=>{
  for(const [name,pace,board] of [['Nia',1,'wall'],['Nia',10,'garden'],['Leo',10,'wall']]){
    const {s,p,n}=room(name,board),page=board==='wall'?s:s.boards[board]
    s.minds[n].pace=pace
    const [a]=compile([{d:'rect 5 5 140 90',color:'#2a2a2a',width:2}],{by:n,place:'board',board})
    const b=boardSpots.find(b=>b.id===board),cs=Math.cos(b.yaw),sn=Math.sin(b.yaw)
    let previous,marks=0
    const result=execute(s,p,n,a,()=>{
      const line=page.lines.at(-1)
      if(!line||line===previous)return
      previous=line
      marks++
      const m=line[7],tip=m.trace?.slice(2)||m.shape.at(-1).at(-1)
      const u=(tip[0]-75)*1.86/150,y=1.43-(tip[1]-50)*1.86/150
      const mark={x:b.x+u*cs+.15*sn,y,z:b.z+u*sn-.15*cs}
      const nib=p.motor.right.nib.tip
      assert.ok(gap(nib,mark)<.00002,JSON.stringify({board,nib,mark}))
    })
    assert.equal(result.ok,true,name+' '+board+' '+result.result)
    assert.ok(marks>100)
    assert.equal(page.lines.length,1)
    assert.ok(!page.lines[0][7].trace)
  }
})

test('a lifted page ends the stroke without writing on the replacement sheet',()=>{
  const {s,p,n}=room()
  const [a]=compile([{d:'M 50 45 L 90 60',color:'#123456'}],{by:n})
  let lifted=false
  const result=execute(s,p,n,a,()=>{
    if(!lifted&&s.lines.length){lifted=true;s.lines=[]}
  })
  assert.ok(lifted)
  assert.equal(result.ok,false)
  assert.match(result.result,/lifted/)
  assert.equal(s.lines.length,0)
})

test('resuming a legacy stroke continues from the last saved mark without redrawing it',()=>{
  const {s,p,n}=room()
  enqueue(s,n,[{op:'draw',target:'board',points:[[.42,.43],[.58,.43]]}])
  for(let i=0;i<300&&s.lines.length<6;i++)tick(s,dt)
  assert.equal(s.lines.length,6)
  const saved=JSON.parse(JSON.stringify(s))
  delete saved.people[n].action.inkPiece
  upgrade(saved)
  const restored=saved.people[n]
  for(let i=0;i<400&&restored.action;i++)tick(saved,dt)
  assert.equal(saved.minds[n].result.ok,true)
  assert.deepEqual(saved.lines.slice(0,6),s.lines)
  assert.ok(saved.lines[6][2]>saved.lines[5][2])
  assert.equal(saved.lines.at(-1)[2],.58)
})

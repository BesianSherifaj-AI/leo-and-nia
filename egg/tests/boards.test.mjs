import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue} from '../web/engine.js'
import {begin,next,boardFor} from '../web/agenda.js'
import {drawTurn} from '../web/sketchbook.js'
import {contact,drawPath} from '../web/board.js'

const scribble=()=>[[.2,.2,.6,.6,'#123456',.01,'marker',{by:'Nia'}],[.6,.6,.7,.3,'#123456',.01,'marker',{by:'Nia'}]]
function full(){
  const s=createWorld(5);s.lines=scribble();s.boardTitle=null;s.artists=['Nia']
  s.boards.garden.lines=scribble();s.boards.garden.boardTitle=null;return s
}

test('unfinished pictures on every board never block a new drawing and are never lost',()=>{
  const s=full(),before=s.lines
  const a=begin(s,'Leo',{kind:'draw',mine:true,idea:'a cat',data:{log:[]}})
  let ready=false
  for(let i=0;i<4000&&!ready;i++){
    if(!s.people.Leo.action&&!s.people.Leo.queue.length){
      const step=next(s,'Leo');assert.ok(!step?.fail,step?.fail)
      if(step?.act)enqueue(s,'Leo',step.act)
      ready=step?.need==='stroke'
    }
    tick(s,1/30)
  }
  assert.ok(ready);assert.equal(s.lines,before);assert.equal(s.album.length,0)
  drawTurn(s,'Leo',a,{strokes:[{d:'line 65 50 85 50'}]})
  enqueue(s,'Leo',next(s,'Leo').act)
  for(let i=0;i<1800&&(s.people.Leo.action||s.people.Leo.queue.length);i++)tick(s,1/30)
  const kept=s.album.find(g=>g.title==='Unfinished');assert.ok(kept);assert.deepEqual(kept.lines,before);assert.equal(kept.by,'Nia')
  assert.equal(s.lines.length,1);assert.match(s.minds.Leo.result.result,/saved.*unfinished/i)
})

test('a board behind the locked door is no choice',()=>{
  const s=createWorld(5);assert.equal(boardFor(s,'Leo',{wish:'garden'}),'garden')
  s.locked=true;assert.equal(boardFor(s,'Leo',{wish:'garden'}),'wall')
})

test('a zero-time draw step with the hand already at the recovery point stays finite',()=>{
  const s=createWorld(),p=s.people.Nia
  const tip=[65,50],strokes={by:'Nia',shape:[[tip,[85,50]]],color:'#000000',place:'table'}
  const a={started:true,strokes,row:0,vertex:1,lostContact:true,tip}
  const last=contact(strokes,tip)
  p.hand={...last}
  drawPath(s,'Nia',p,a,s,0,()=>assert.fail('drawing stopped'),{
    mix:(f,t,u)=>Object.fromEntries(Object.keys(f).map(k=>[k,f[k]+(t[k]-f[k])*u]))
  })
  assert.deepEqual(p.hand,last)
  assert.deepEqual(a.inkTarget,last)
})

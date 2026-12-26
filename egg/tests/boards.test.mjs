import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue} from '../web/engine.js'
import {begin,next,boardFor} from '../web/agenda.js'

const scribble=()=>[[.2,.2,.6,.6,'#123456',.01],[.6,.6,.7,.3,'#123456',.01]]
function full(){
  const s=createWorld(5);s.lines=scribble();s.boardTitle=null;s.artists=['Nia']
  s.boards.garden.lines=scribble();s.boards.garden.boardTitle=null;return s
}

test('unfinished pictures on every board never block a new drawing and are never lost',()=>{
  const s=full(),before=s.lines.length
  begin(s,'Leo',{kind:'draw',mine:true,idea:'a cat'})
  let hung=null
  for(let i=0;i<4000&&!hung;i++){
    if(!s.people.Leo.action&&!s.people.Leo.queue.length){
      const step=next(s,'Leo');assert.ok(!step?.fail,step?.fail)
      if(step?.act)enqueue(s,'Leo',step.act)
      if(step?.act?.some(a=>a.op==='hang'))hung=step
    }
    tick(s,1/30)
  }
  assert.ok(hung,'the unfinished picture is taken to the gallery first')
  for(let i=0;i<1800&&!s.gallery.some(g=>g.title==='Unfinished');i++)tick(s,1/30)
  const kept=s.gallery.find(g=>g.title==='Unfinished');assert.ok(kept,'it hangs there');assert.equal(kept.lines.length,before);assert.equal(kept.by,'Nia')
  assert.ok(s.album.some(g=>g.title==='Unfinished'));assert.equal(s.lines.length,0)
})

test('a board behind the locked door is no choice',()=>{
  const s=createWorld(5);assert.equal(boardFor(s,'Leo',{wish:'garden'}),'garden')
  s.locked=true;assert.equal(boardFor(s,'Leo',{wish:'garden'}),'wall')
})

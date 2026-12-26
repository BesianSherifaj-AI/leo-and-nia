import test from 'node:test'
import assert from 'node:assert/strict'
import {planCells} from '../web/site-turn.js'
import {placeByHand} from '../web/buildturn.js'
import {createWorld} from '../web/engine.js'
import {siteFor,siteReading,siteView,powerText,shapesText} from '../web/agent.js'
import {put} from '../web/grid.js'

test('a turned roof reports its bounding edges in the same units as the wall',()=>{
  const s=createWorld(),q={x:-24,z:52,w:40,d:40}
  const roof={id:'f1',shape:'roof',x:-7.5,y:3.75,z:30,w:4.5,h:1.5,d:3.5,turn:90,color:'white',mat:'brick'}
  s.forms=[roof]
  assert.match(shapesText(s,q),/size \[9,3,7\] turned 90,0,0 bounds x 5\.5\.\.12\.5 z 3\.5\.\.12\.5/)
  assert.equal(s.forms[0].w,4.5)
})

test('site readings sort sparse levels and omit the neighbouring lot',()=>{
  const s=createWorld(),q={x:20,z:15,w:40,d:40}
  assert.equal(siteView(s,q)+powerText(s,q),'')
  put(s,20,3,16,['door',0,0])
  put(s,21,0,15,['red',0,0])
  put(s,60,0,15,['lever',0,1])
  assert.match(siteView(s,q),/Block count 2.*\n[^]*red, . door$/)
  assert.equal(powerText(s,q),'Working parts right now: door [0,3,1] closed.')
})

test('rebuilding an existing wall and replacing a door and window in one turn keeps both',()=>{
  const s=createWorld(),q={...siteFor(s,s.people.Leo,[24],true),log:[]}
  const row=(kind,x,y,i,j)=>({kind,from:[x,y,5],to:[i,j,5],facing:'north'})
  const door=row('door',8,0,9,3),pane=row('pane',11,2,12,3)
  const wall=row('red brick',5,0,13,4)
  function run(place,remove=[]){
    const jobs=[]
    planCells(s,q,{place,remove},jobs,list=>[{list,force:true}])
    for(const job of jobs)for(const a of job.ops)for(const c of a.list)assert.equal(placeByHand(s,'Leo',a,c),'')
    return jobs
  }
  run([wall,door,pane])
  assert.equal(run([wall,door,pane]).length,3)
  assert.match(siteReading(s,q),/8 door or gate cells and 4 clear or window cells/)
  assert.equal(run([door],[door]).length,2)
  assert.equal(run([door]).length,0)
  assert.equal(run([row('brick',0,0,23,32)]).length,0)
  assert.match(q.log.at(-1),/700/)
})

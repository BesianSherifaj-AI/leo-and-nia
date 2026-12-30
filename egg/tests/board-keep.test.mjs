import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue,upgrade} from '../web/engine.js'
import {begin,next} from '../web/agenda.js'
import {compile,box} from '../web/strokes.js'
import {record} from '../web/board.js'
import {god} from '../web/god.js'
import {drawTurn} from '../web/sketchbook.js'
import {mind,rig} from './life-rig.js'
import {goalFor} from '../web/life.js'
import {publicView} from '../web/public-view.js'
import {createFilter} from '../web/screen-gate.js'
import {archiveDrawing,mayWipeDrawing} from '../web/activities.js'

const ink=(d,by='Leo',place='board')=>record({...compile([{d}],{by,place})[0].strokes,id:100,at:0})
const stand=(s,n='Leo')=>Object.assign(s.people[n],{x:n==='Leo'?-.2:.2,z:-3.34,held:n==='Leo'?'pen':'pen2'})
const dispatch=(s,n,seconds=16)=>{
  const step=next(s,n)
  if(step?.act)enqueue(s,n,step.act)
  for(let t=0;t<seconds&&(s.people[n].action||s.people[n].queue.length);t+=.05)tick(s,.05)
  return step
}

test('a titled live board loaded from an older save reuses its album copy',()=>{
  const s=createWorld(),title='Saved reference',lines=[ink('line 15 30 55 30')]
  const old={id:++s.serial,by:'Leo',title,lines}
  s.album=[old];s.lines=structuredClone(lines);s.boardTitle={title,by:'Leo'}
  assert.equal(archiveDrawing(s,'Leo',s).id,old.id)
  assert.equal(s.album.length,1)
})

test('copying beside a sample keeps the original and fits new strokes into measured free room',()=>{
  const s=createWorld(),sample=ink('rect 40 30 85 40')
  stand(s);s.lines=[sample];s.boardTitle={title:'Reference',by:'Leo'}
  const a=begin(s,'Leo',{kind:'draw',idea:'Copy the reference beside it on the Big board',mine:true,data:{log:[]}})
  assert.equal(next(s,'Leo').need,'stroke')
  const r={strokes:[{d:'line 5 50 145 50',part:'copy'}],then:'finished'}
  drawTurn(s,'Leo',a,r)
  a.then=r.then
  dispatch(s,'Leo')
  assert.equal(s.lines[0],sample)
  const b=box(s.lines[1][7].shape)
  assert.ok(b[2]<40||b[0]>125||b[3]<30||b[1]>70,b.join(', '))
  assert.ok(next(s,'Leo').act)
  assert.equal(s.album.length,1)
  assert.equal(s.lines.length,2)
  assert.equal(s.gallery.length,0)
})

test('a separate drawing keeps unfinished work through planning and saves it at first ink',()=>{
  const s=createWorld(),sample=ink('line 40 40 70 40','Nia','easel')
  stand(s);s.lines=[sample]
  const a=begin(s,'Leo',{kind:'draw',idea:'a new picture',mine:true,data:{pick:'whiteboard',log:[]}})
  assert.equal(next(s,'Leo').need,'stroke')
  assert.deepEqual(s.lines,[sample]);assert.equal(s.album.length,0)
  drawTurn(s,'Leo',a,{strokes:[{d:'line 70 50 80 50'}]})
  dispatch(s,'Leo')
  assert.equal(s.album.length,1);assert.equal(s.album[0].by,'Nia')
  assert.equal(s.album[0].lines[0],sample);assert.equal(s.lines.length,1)
  assert.match(s.minds.Leo.result.result,/saved.*unfinished/i)
})

test('a stroke that fails before contact leaves the live picture and album alone',()=>{
  const s=createWorld(),sample=ink('line 40 40 70 40','Nia')
  stand(s);s.lines=[sample]
  const a=begin(s,'Leo',{kind:'draw',idea:'a new picture',mine:true,data:{pick:'whiteboard',log:[]}})
  assert.equal(next(s,'Leo').need,'stroke')
  drawTurn(s,'Leo',a,{strokes:[{d:'line 70 50 80 50'}]})
  const step=next(s,'Leo')
  s.people.Leo.held=null;enqueue(s,'Leo',step.act)
  for(let i=0;i<120;i++)tick(s,.05)
  assert.equal(s.minds.Leo.result.ok,false)
  assert.deepEqual(s.lines,[sample]);assert.equal(s.album.length,0)
})

test('both residents preserve a sample when the nested activity names only the subject',async()=>{
  const model=mind({asked:{answer:'yes, now',say:''},stroke:c=>({strokes:[{d:'line 60 50 90 50',part:c.name}],then:'finished',title:'Two apples'})})
  const {s,life,run}=rig({brain:model.brain});s.settings.auto=false
  const sample=ink('rect 65 25 20 24','You')
  s.lines=[sample];s.boardTitle={title:'Apple sample',by:'You'}
  stand(s);stand(s,'Nia')
  s.people.Leo.x=-.8;s.people.Nia.x=.8
  life.order('Leo',{text:'Reproduce the apple together beside the sample on the Big board.',steps:[{do:'start',activity:'draw',idea:'an apple',together:'Nia'}],fin:true})
  await run(90,()=>assert.equal(s.lines[0],sample))
  assert.deepEqual(new Set(s.lines.slice(1).map(l=>l[7].by)),new Set(['Leo','Nia']))
  assert.equal(s.album.length,1);assert.ok(s.album[0].lines.every(l=>l[7].by!=='You'));assert.equal(s.gallery.length,0)
})

test('a continue order places new ink below the sample and refuses to edit its marks',()=>{
  const s=createWorld(),sample=ink('rect 20 12 110 29')
  stand(s);s.lines=[sample]
  const a=begin(s,'Leo',{kind:'draw',idea:'Continue underneath the sample',mine:true,data:{pick:'whiteboard',log:[]}})
  assert.equal(next(s,'Leo').need,'stroke')
  drawTurn(s,'Leo',a,{strokes:[{d:'undo'}]})
  assert.match(a.log.at(-1),/Nothing changed/)
  drawTurn(s,'Leo',a,{strokes:[{d:'line 60 30 90 30'}]})
  dispatch(s,'Leo')
  assert.equal(s.lines[0],sample)
  const m=s.lines[1][7]
  assert.ok(box(m.shape)[1]>41)
})

test('finish copies into the album immediately and a later drawing does not save it twice',async()=>{
  const model=mind({stroke:()=>({strokes:[{d:'line 65 50 85 50'}],title:'Finished',then:'finished'})})
  const {s,life,run}=rig({brain:model.brain});s.settings.auto=false
  stand(s,'Nia');life.direct('Nia',goalFor('draw','a finished piece',{host:true}))
  await run(30)
  assert.equal(s.album.length,1);assert.equal(s.album[0].title,'Finished')
  assert.equal(s.lines.length,1)
  const first=s.album[0]
  stand(s)
  const a=begin(s,'Leo',{kind:'draw',idea:'a different piece',mine:true,data:{pick:'whiteboard',log:[]}})
  assert.equal(next(s,'Leo').need,'stroke')
  assert.equal(s.lines[0],first.lines[0])
  drawTurn(s,'Leo',a,{strokes:[{d:'line 65 55 85 55'}]})
  dispatch(s,'Leo')
  assert.deepEqual(s.album,[first]);assert.equal(s.lines.length,1)
})

test('resident status follows pen, approach, stroke decision and physical contact',()=>{
  const {s,life}=rig()
  begin(s,'Leo',{kind:'draw',idea:'private instruction',mine:true,data:{secret:true}})
  next(s,'Leo')
  assert.equal(life.label('Leo'),'Getting a pen')
  s.people.Leo.held='pen';next(s,'Leo')
  assert.equal(life.label('Leo'),'Walking to the board')
  stand(s);next(s,'Leo')
  assert.equal(life.label('Leo'),'Thinking about the next stroke')
  s.people.Leo.action={op:'draw',started:true,put:true}
  assert.equal(life.label('Leo'),'Drawing')
})

test('drawing phases reach the New screen while arbitrary drawing text stays private',()=>{
  const filter=createFilter()
  const project=label=>filter.state(publicView('A',{snap:{minds:{Leo:{label,doing:{kind:'draw',title:'private title'}}}}}).snap).minds.Leo
  for(const phase of ['Getting a pen','Walking to the board','Thinking about the next stroke','Drawing'])
    assert.deepEqual(project(phase),{doing:{kind:'draw',progress:null},thinking:false,thought:0,plain:phase})
  assert.equal(project('private order').plain,'Drawing')
})

test('a removed copy can be kept from the live sheet again',()=>{
  const s=createWorld(),host=god(s,{})
  host.board('ink','wall',[[.3,.5],[.5,.55]],{color:'#ff0000',opacity:.4,layer:'details'})
  host.board('keep','wall','First copy')
  const first=s.boardSaved,ink=s.lines[0]
  host.album('drop',first)
  assert.equal(s.boardSaved,first)
  host.board('keep','wall','Second copy')
  assert.equal(s.album.length,1)
  assert.notEqual(s.boardSaved,first)
  assert.equal(s.album[0].title,'Second copy')
  assert.equal(s.album[0].lines[0],ink)
})

test('a legacy numbered owner shape does not get replaced by the first new stroke',()=>{
  const s=createWorld(),sample={...ink('rect 40 30 85 40','You')[7],id:1}
  s.lines=[record(sample)];delete s.drawSerial
  upgrade(s)
  const original=s.lines[0]
  stand(s)
  const a=begin(s,'Leo',{kind:'draw',idea:'Draw beside the sample',mine:true,data:{pick:'whiteboard',log:[]}})
  next(s,'Leo')
  drawTurn(s,'Leo',a,{strokes:[{d:'line 60 50 90 50',part:'copy'}]})
  dispatch(s,'Leo')
  assert.equal(s.lines[0],original)
  assert.equal(s.lines.length,2)
  assert.ok(s.lines[1][7].id>sample.id)
  assert.notEqual(s.lines[1][7].by,'You')
})

test('visible ink starts a new sheet, and a transparent attempt leaves the old sheet untouched',()=>{
  const s=createWorld(),sample=ink('rect 40 30 85 40','Leo')
  s.lines=[sample];stand(s)
  const a=begin(s,'Leo',{kind:'draw',idea:'A different picture',mine:true,data:{pick:'whiteboard',log:[]}})
  next(s,'Leo')
  drawTurn(s,'Leo',a,{strokes:[{d:'line 60 50 90 50',opacity:0}],then:'finished'})
  dispatch(s,'Leo')
  assert.deepEqual(s.lines,[sample]);assert.equal(s.album.length,0)
  assert.match(s.minds.Leo.result?.result,/no visible pigment/)
  a.then='finished'
  next(s,'Leo')
  assert.deepEqual(s.lines,[sample]);assert.equal(s.album.length,0)
})

test('a resident edit cannot move its new mark over an owner reference',()=>{
  const s=createWorld(),sample=ink('rect 40 30 85 40','You')
  s.lines=[sample];stand(s)
  const a=begin(s,'Leo',{kind:'draw',idea:'Draw underneath the apple',mine:true,data:{pick:'whiteboard',log:[]}})
  next(s,'Leo')
  drawTurn(s,'Leo',a,{strokes:[{d:'line 60 50 90 50',part:'copy'}]})
  dispatch(s,'Leo')
  const last=s.lines.at(-1),prior=JSON.stringify(s.lines)
  assert.notEqual(last,sample)
  drawTurn(s,'Leo',a,{strokes:[{d:'change',part:'copy',move:[0,-36]}]})
  assert.equal(JSON.stringify(s.lines),prior)
  assert.match(a.log.at(-1),/free room|owner/i)
})

test('the owner can explicitly keep a mixed sheet after a resident kept their own ink',()=>{
  const s=createWorld(),host=god(s,{})
  const ref=ink('line 20 30 40 30','You'),drawing=ink('line 60 50 90 50')
  s.lines=[ref,drawing];s.artists=['Leo'];s.boardTitle={title:'Resident drawing',by:'Leo'}
  const first=archiveDrawing(s,'Leo',s)
  host.board('keep','wall','Full sheet')
  assert.deepEqual(first.lines,[drawing]);assert.deepEqual(s.album.at(-1).lines,[ref,drawing])
  assert.notEqual(s.boardSaved,first.id)
})

test('showing an album copy waits for the owner to wipe their live marks',()=>{
  const s=createWorld(),host=god(s,{})
  const saved={id:++s.serial,title:'Earlier drawing',by:'Leo',lines:[ink('line 25 40 60 55')]}
  s.album=[saved]
  host.board('ink','wall',[[.3,.5],[.5,.55]],{color:'#ff0000'})
  const sample=s.lines
  assert.throws(()=>host.board('show','wall',saved.id),/wipe the board/)
  assert.equal(s.lines,sample)
  host.board('wipe','wall')
  host.board('show','wall',saved.id)
  assert.deepEqual(s.lines,saved.lines)
})

test('only a plain owner instruction about the sheet authorizes a wipe',()=>{
  for(const [text,sourceKind,allowed] of [
    ['Clear the Big board, then draw','owner',true],
    ['Leo, please first erase the Big board, then draw','owner',true],
    ['Leo said to clear the Big board','owner',false],
    ['Draw on a new sheet','owner',true],
    ['Clear your throat, then draw','owner',false],
    ['Draw beside the apple','owner',false],
    ['Wipe the board','stream',false]
  ]){
    const {s,life}=rig()
    const row=life.order('Leo',{text,sourceKind,steps:[{do:'start',activity:'draw',idea:'apple'}],fin:true})
    assert.equal(s.minds.Leo.doing.row,row.id)
    assert.equal(mayWipeDrawing(s,'Leo'),allowed,text)
  }
})

test('keeping resident point ink packs straight contact samples without changing the live sheet',()=>{
  const s=createWorld(),host=god(s,{})
  const line=(x,y,u,v,opacity=1)=>[x,y,u,v,'#234567',.006,'marker',{by:'Leo',layer:'main',opacity}]
  const straight=[line(.1,.3,.2,.3),line(.2,.3,.3,.3),line(.3,.3,.4,.3)]
  const bend=line(.4,.3,.4,.5),faint=line(.4,.5,.4,.7,.4)
  s.lines=[...straight,bend,faint]
  const sample=JSON.stringify(s.lines)
  host.board('keep','wall','Training')
  assert.deepEqual(s.album[0].lines,[line(.1,.3,.4,.3),bend,faint])
  assert.equal(JSON.stringify(s.lines),sample)
  host.board('keep','wall','Training')
  assert.equal(s.album.length,1)
})

test('hanging a mixed drawing preserves the live owner marks and album',()=>{
  const s=createWorld(),host=god(s,{})
  host.board('ink','wall',[[.3,.5],[.5,.55]],{color:'#ff0000'})
  s.lines.push(ink('line 20 30 55 30'))
  stand(s)
  const live=JSON.stringify(s.lines)
  enqueue(s,'Leo',[{op:'hang',target:'board'}])
  for(let i=0;i<300&&(s.people.Leo.action||s.people.Leo.queue.length);i++)tick(s,.05)
  assert.match(s.minds.Leo.result.result,/wipe the board/)
  assert.equal(JSON.stringify(s.lines),live)
  assert.equal(s.album.length,0)
  assert.equal(s.gallery.length,0)
})

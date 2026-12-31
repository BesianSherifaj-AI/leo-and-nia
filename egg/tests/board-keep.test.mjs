import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,enqueue,upgrade} from '../web/engine.js'
import {begin,next,drawingIntent} from '../web/agenda.js'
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
// The words of the host decide whether a sheet is kept, so the drawing needs its order.
const ordered=(s,n,text,data={})=>{
  s.minds[n].tasks=[{id:'o1',text,instruction:text,must:true,sourceKind:'owner',sourceName:'You',status:'active'}]
  return begin(s,n,{kind:'draw',idea:'a picture',mine:true,data:{row:'o1',log:[],...data}})
}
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
  const a=ordered(s,'Leo','Copy the reference beside it on the Big board')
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
  const a=ordered(s,'Leo','Continue underneath the sample',{pick:'whiteboard'})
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

test('the owner can show album pieces one after another, and unsaved ink is kept first',()=>{
  const s=createWorld(),host=god(s,{})
  const saved={id:++s.serial,title:'Earlier drawing',by:'Leo',lines:[ink('line 25 40 60 55')]}
  s.album=[saved]
  host.board('ink','wall',[[.3,.5],[.5,.55]],{color:'#ff0000'})
  const sample=s.lines
  host.board('show','wall',saved.id)
  assert.deepEqual(s.lines,saved.lines)
  assert.equal(s.album.length,2);assert.deepEqual(s.album[1].lines,sample);assert.equal(s.album[1].by,'You')
  host.board('show','wall',s.album[1].id)
  assert.deepEqual(s.lines,sample)
  host.board('show','wall',saved.id)
  assert.equal(s.album.length,2,'what is in the album already is not kept twice')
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

test('only words of the host that point at the sheet keep it',()=>{
  const s=createWorld()
  s.lines=[record({...ink('rect 8 8 134 86','Nia')[7],part:'house'})];s.boardTitle={title:'Big house',by:'Nia'}
  const intent=(text,idea='a picture',sourceKind='owner')=>{
    const a=ordered(s,'Leo',text);a.idea=idea;s.minds.Leo.tasks[0].sourceKind=sourceKind
    const {keepSheet,direction}=drawingIntent(s,'Leo',a);return direction||keepSheet
  }
  for(const text of ['Leo, draw a cat under a tree.','Draw a bird above the sea.','Draw a man beside his dog.','Draw a more beautiful cat.','Draw a house and finish it.','Draw a big ship and then finish the picture.','Draw a river that continues to the sea.','Draw a cat next to a copy machine.','Draw the big red sun.'])
    assert.equal(intent(text),false,text)
  assert.equal(intent('Draw something you like.','a bird above the house'),false,'an idea of the resident')
  assert.equal(intent('Draw a cat under the house.','a cat','resident'),false,'words of somebody else')
  for(const [text,want] of [['Draw a cat under the house.','below'],['Draw a cat beside Nia’s house.','beside'],['Draw a sun above the picture.','above'],['Copy the house.',true],['Finish the picture.',true],['Continue.',true],['Add a door to the house.',true],['Draw more on the board.',true],['Look at the house and draw a tree beside it.','beside']])
    assert.equal(intent(text),want,text)
  // A sample of the host has no name, so the words are taken at their word.
  s.lines=[ink('rect 40 30 60 40','You')];s.boardTitle=null
  assert.equal(intent('Draw a worm under the apple.'),'below')
})

test('without room beside an earlier picture of a resident a fresh sheet starts',()=>{
  const s=createWorld(),old=ink('rect 8 8 134 86','Nia')
  stand(s);s.lines=[old];s.boardTitle={title:'Big house',by:'Nia'}
  const a=ordered(s,'Leo','Draw a cat under the picture.',{pick:'whiteboard'})
  assert.equal(next(s,'Leo').need,'stroke');assert.equal(a.keepSheet,true)
  drawTurn(s,'Leo',a,{strokes:[{d:'line 60 50 90 50',part:'cat'}]})
  assert.equal(a.ops?.length,1,a.log.at(-1));assert.deepEqual(s.lines,[old])
  dispatch(s,'Leo')
  assert.deepEqual(s.lines.map(l=>[l[7].by,l[7].width]),[['Leo',1]])
  assert.deepEqual(s.album.map(g=>[g.title,g.by]),[['Big house','Nia']])
})

test('a mark of the host does not pile up or shrink the residents’ own pictures',async()=>{
  let k=0
  const model=mind({hear:()=>({kind:'order',steps:[{do:'start',activity:'draw',target:'whiteboard'}],finished:true}),act:{steps:[],then:'finished'},
    stroke:()=>({strokes:[{d:'rect 20 15 110 70',color:'#ff1111',part:'part '+k}],then:'finished',title:'Picture '+k})})
  const {s,life,run}=rig({brain:model.brain}),host=god(s,life)
  s.settings.auto=false;s.settings.manner='order';s.people.Leo.away=true
  for(const m of Object.values(s.minds))m.initiative=false
  host.board('ink','wall',[[.49,.49],[.51,.51]],{color:'#2b2f36'})
  const dot=JSON.stringify(s.lines),widths=[]
  for(k=1;k<=3;k++){
    life.hear('Nia','Room','Nia, draw a new picture number '+k+'.','Nia')
    const row=()=>s.minds.Nia.tasks.find(t=>(t.instruction||t.text).includes('number '+k))
    for(let i=0;i<150&&!['done','failed','paused'].includes(row()?.status);i++)await run(1)
    assert.equal(row()?.status,'done')
    assert.equal(JSON.stringify(s.lines.slice(0,1)),dot)
    assert.deepEqual(s.lines.slice(1).map(l=>l[7].part),['part '+k])
    widths.push(s.lines[1][7].width)
  }
  assert.ok(widths.every(w=>w===widths[0]),widths.join())
  assert.deepEqual(s.album.map(g=>[g.title,g.lines.length]),[['Picture 1',1],['Picture 2',1],['Picture 3',1]])
  assert.deepEqual(s.gallery.map(g=>g.title),['Picture 1','Picture 2','Picture 3'])
})

test('ink that the host adds after the strokes were planned stays live and out of the album',()=>{
  const s=createWorld(),host=god(s,{}),old=ink('line 40 40 70 40','Nia')
  stand(s);s.lines=[old];s.boardTitle={title:'Line',by:'Nia'}
  const a=begin(s,'Leo',{kind:'draw',idea:'a new picture',mine:true,data:{pick:'whiteboard',log:[]}})
  assert.equal(next(s,'Leo').need,'stroke')
  drawTurn(s,'Leo',a,{strokes:[{d:'line 70 50 80 50'}]})
  const step=next(s,'Leo');enqueue(s,'Leo',step.act)
  assert.ok(!step.act[0].keepSheet)
  host.board('ink','wall',[[.1,.1],[.2,.1]],{color:'#ff0000'})
  const mark=s.lines.at(-1)
  for(let i=0;i<320&&(s.people.Leo.action||s.people.Leo.queue.length);i++)tick(s,.05)
  assert.equal(s.minds.Leo.result.ok,true,s.minds.Leo.result.result)
  assert.equal(s.lines[0],mark);assert.deepEqual(s.lines.map(l=>l[7].by),['You','Leo'])
  assert.deepEqual(s.album.map(g=>[g.title,g.lines]),[['Line',[old]]])
})

test('an unfinished picture comes back beside a mark that the host made meanwhile',()=>{
  const s=createWorld(),host=god(s,{}),half=ink('line 60 50 80 50')
  stand(s);s.lines=[half]
  const a=begin(s,'Leo',{kind:'draw',idea:'a boat',mine:true,data:{pick:'whiteboard',log:[]}})
  next(s,'Leo');s.lines=[half];s.sheetRun=a.sheetRun;s.sheetBase=0;s.artists=['Leo']
  Object.assign(a,{clean:true});s.minds.Leo.tasks=[{id:'p',status:'paused',state:a}];s.minds.Leo.doing=null
  Object.assign(s.people.Leo,{x:3,z:3,held:null});stand(s,'Nia');const b=begin(s,'Nia',{kind:'draw',idea:'a tree',mine:true,data:{pick:'whiteboard',log:[]}})
  next(s,'Nia');drawTurn(s,'Nia',b,{strokes:[{d:'line 70 60 80 60'}]});dispatch(s,'Nia')
  assert.ok(a.kept);s.minds.Nia.doing=null;Object.assign(s.people.Nia,{x:3,z:3,held:null})
  host.board('ink','wall',[[.1,.1],[.2,.1]],{color:'#ff0000'})
  s.minds.Leo.tasks=[];s.minds.Leo.doing=a;stand(s);next(s,'Leo')
  drawTurn(s,'Leo',a,{strokes:[{d:'line 60 55 80 55'}]});dispatch(s,'Leo')
  assert.deepEqual(s.lines.map(l=>l[7].by),['You','Leo','Leo'],s.minds.Leo.result.result)
  assert.equal(s.sheetBase,1)
  assert.ok(!s.album.some(g=>g.by==='Leo'),'the unfinished copy went back to the sheet')
  assert.ok(s.album.some(g=>g.by==='Nia'))
})

test('unsigned ink of an older save belongs to the residents its sheet names',()=>{
  const old=()=>[[.3,.3,.4,.4,'#2365b4',.006],[.4,.4,.5,.3,'#2365b4',.006]],bys=page=>page.lines.map(l=>l[7]?.by)
  const s=createWorld()
  s.lines=old();s.boardTitle={title:'Leaf',by:'Nia & Leo'}
  s.boards.garden.lines=[...old(),[.1,.1,.2,.1,'#ff0000',.01,'marker',{layer:'main',opacity:1}]];s.boards.garden.artists=['Leo']
  s.album=[{id:++s.serial,title:'Leaf',by:'Nia & Leo',lines:old()},{id:++s.serial,title:'Mine',by:'You',lines:old()}]
  s.gallery=[{id:++s.serial,title:'Unfinished',by:'Nia',artists:['Nia'],slot:0,lines:old()}]
  upgrade(s)
  assert.deepEqual(bys(s),['Nia','Nia']);assert.deepEqual(bys(s.boards.garden),['Leo','Leo','You'])
  assert.deepEqual(bys(s.album[0]),['Nia','Nia']);assert.deepEqual(bys(s.album[1]),[undefined,undefined])
  assert.deepEqual(bys(s.gallery[0]),['Nia','Nia'])
  stand(s,'Nia');enqueue(s,'Nia',[{op:'hang',target:'board'}])
  for(let i=0;i<200&&(s.people.Nia.action||s.people.Nia.queue.length);i++)tick(s,.05)
  assert.equal(s.minds.Nia.result.ok,true,s.minds.Nia.result.result)
  assert.equal(s.album.length,2,'the copy that exists is hung, not a second one')
  god(s,{}).board('ink','wall',[[.1,.1],[.2,.1]],{color:'#ff0000'})
  assert.deepEqual(bys(s),['You'])
})

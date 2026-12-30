import {test} from 'node:test'
import assert from 'node:assert/strict'
import {compile,geometry,pathsFor,pigment,box,sweeps} from '../web/strokes.js'
import {record,publishInk,contact,wipePath} from '../web/board.js'
import {facts,edit,drawTurn,seeDrawing} from '../web/sketchbook.js'
import {createWorld,tick,enqueue} from '../web/engine.js'
import {drySeconds} from '../web/media.js'
import paint from '../web/apps/paint.js'

test('a fill that keeps making progress survives the 24 second motor timeout',()=>{
  const s=createWorld(),p=s.people.Leo
  Object.assign(p,{x:-.2,z:-3.34,held:'pen'})
  enqueue(s,'Leo',compile([{d:'rect 1 1 148 36',fill:'orange',color:'none'}],{by:'Leo'}))
  for(let j=0;j<2400&&(p.action||p.queue.length);j++)tick(s,.05)
  assert.ok(s.time>24)
  assert.ok(s.minds.Leo.result?.ok,s.minds.Leo.result?.result)
  assert.equal(s.lines.at(-1)[7].trace,undefined)
})

test('strict SVG, primitive conventions, compact arc flags and original pen lettering',()=>{
  assert.equal(pigment('SeaGreen'),'#2e8b57')
  assert.deepEqual(box(geometry('rect 1 2 30 15')),[1,2,31,17])
  assert.deepEqual(geometry('M30 15h5v6L20 2Z')[0].at(-1),[30,15])
  const p=geometry('M10 40 C20 2 30 30 40 40s30 35 36 0Q82 20 90 40t12 0A5 5 0 01112 40z')
  assert.equal(p.length,1);assert.ok(p[0].length>50)
  const d='text 8 40 7 Aabc Leo Nia 2026'
  assert.notDeepEqual(geometry(d,'Leo'),geometry(d,'Nia'))
  assert.deepEqual(geometry(d,'Nia'),geometry(d,'Nia'))
  for(const d of ['M5 2L0','<svg onload=alert(1)>','line -1 5 2 4','M4 5L168 102','M5 5 A 5 5 0 2 2 13 10','text 8 30 5 🌿'])assert.throws(()=>compile([{d}]))
  assert.throws(()=>pigment('url(x)'))
  assert.throws(()=>compile([{d:'line 0 0 1 1',repeat:25}]))
})
test('group pivot and steps preserve spacing, no marks through holes',()=>{
  const rows=compile([{group:[{d:'circle 20 30 4'},{d:'circle 40 30 4'}],mirror:'x',move:[4,5],repeat:2,step:{move:[30,0]}}])
  assert.deepEqual(rows.map(a=>box(a.strokes.shape)[0]),[40,20,70,50])
  const shape=geometry('M5 5H90V70H5Z M30 20H80V60H30Z')
  const p=sweeps(shape,'solid',3)
  assert.ok(p.length>20)
  for(const [[x,y],[a]] of p)if(y>20&&y<60)assert.ok(Math.max(x,a)<=30||Math.min(x,a)>=80)
  for(const t of ['dots','hatch'])assert.ok(pathsFor(compile([{d:'circle 45 30 18',pattern:t,fill:'teal'}])[0].strokes).rows>1)
})
test('only owned marks can change. Rejected turns and failed edits leave the sheet untouched',()=>{
  const s=createWorld(),a={log:[],board:'wall'}
  for(const by of ['Leo','Nia'])s.lines.push(record({...compile([{d:'circle 80 45 9',tool:'oil',color:'red',part:'rim'}],{by})[0].strokes,at:5,id:s.lines.length+1}))
  const lines=edit(s.lines,'Nia',{d:'change',move:[3,8],color:'ivory',part:'rim'})
  assert.equal(s.lines[0],lines[0]);assert.equal(lines[1][4],'#fffff0')
  assert.deepEqual(edit(lines,'Nia',{d:'undo'}),[s.lines[0]])
  assert.throws(()=>edit(lines,'Leo',{d:'change',part:'rim',move:[300,0]}))
  const result={strokes:[{d:'undo'},{d:'line 0 0 151 20'}],then:'finished'}
  drawTurn(s,'Leo',a,result)
  assert.equal(result.then,'keep going');assert.equal(s.lines.length,2);assert.match(a.log[0],/Outside/)
  assert.match(facts(lines,10),/Leo\/rim & Nia\/rim|Nia\/rim & Leo\/rim/)
  assert.match(facts(lines,300),/Wet: none/)
  assert.ok(drySeconds('oil')>drySeconds('watercolour'))
  const original=s.lines
  drawTurn(s,'Leo',a,{note:'Mine',series:'Trace',strokes:[{d:'keep page'},{d:'scrap'}]})
  assert.equal(s.lines.length,0);assert.equal(s.minds.Leo.sketchbook.pages.length,1)
  drawTurn(s,'Leo',a,{strokes:[{d:'return'}],observe:true,grid:true})
  assert.equal(s.lines,original);assert.deepEqual(s.minds.Leo.sketchbook.notes,['Mine'])
  const context=seeDrawing(s,'Leo',a,(l,k,o)=>o.grid?'grid':'plain',()=> 'first person')
  assert.equal(context.reference,'first person');assert.equal(context.image,'grid')
  assert.ok(Number.isSafeInteger(context.referenceAt))
  const stored=seeDrawing(s,'Leo',{...a,studyPage:s.minds.Leo.sketchbook.pages[0].title},
    (l,k,o)=>o?'grid':'page',()=>assert.fail('a saved page does not need the camera'))
  assert.equal(stored.reference,'page')
  assert.equal(stored.referenceAt,undefined)
  assert.equal(paint.read(s).lines,s.lines)
})
function simulate(place,speed=1){
  const s=createWorld(),p=s.people.Leo
  s.drawSpeed=speed;s.people.Nia.away=true
  Object.assign(p,{x:-.2,z:-3.34,held:'pen'})
  const actions=compile([{d:'M53 52 Q70 32 87 52 M90 61h3',tool:'pencil',width:2,pressure:[1,.2]},
    {d:'circle 69 49 7',fill:'green',width:3}],{by:'Leo',place})
  enqueue(s,'Leo',actions)
  let count=0,prev
  const q={of:()=>s,sent:0},other=[]
  for(let i=0;i<1500&&(p.action||p.queue.length);i++){
    tick(s,1/60)
    const l=s.lines.at(-1),m=l?.[7]
    const out={};publishInk(out,'wall',q,!i)
    if(out.sheets)other.splice(0,other.length,...out.sheets.wall)
    if(out.inks)other.push(...out.inks.wall)
    if(out.inkTail){const [start,rows]=out.inkTail.wall;other.splice(start,other.length-start,...rows)}
    if(!m||prev===l)continue
    prev=l
    assert.equal(other.at(-1),l)
    const point=m.trace?.slice(2)||m.shape.at(-1).at(-1)
    const dest=contact(m,point)
    assert.ok(Math.hypot(dest.x-p.hand.x,dest.y-p.hand.y,dest.z-p.hand.z)<.00001,JSON.stringify([place,dest,p.hand]))
    assert.ok(Math.hypot(p.hand.x-s.items.pen.x,p.hand.y-s.items.pen.y,p.hand.z-s.items.pen.z)<.00001)
    count++
  }
  assert.equal(s.lines.length,2,place+' '+p.touch)
  assert.equal(p.action,null,place+' did not finish')
  assert.ok(count>12)
  assert.ok(wipePath(s.lines)?.length)
  if(place==='tablet')assert.equal(s.desk.app,'paint')
  return s.time
}
test('contact is exact on each changed frame including fills, pen lifts and horizontal sheets',()=>{
  for(const place of ['board','easel','floor','table','tablet'])simulate(place)
  assert.ok(simulate('board',2)<simulate('board',.75))
})

import {mind,rig} from './life-rig.js'
import {createLife,goalFor} from '../web/life.js'
test('resident motor, measured second look, edits and hanging preserve author, series and geometry',async()=>{
  const m=mind({stroke:c=>c.turn?{strokes:[{d:'guides off'},{d:'text 94 90 5 Nia',part:'signature'}],title:'Paper',series:'Studies',then:'finished'}:
    {strokes:[{d:'line 5 55 95 55',layer:'guide'},{d:'circle 50 45 8',part:'ring',color:'coral'}],grid:true,paper:'sketch',then:'keep going'}})
  const {s,life,run}=rig({brain:m.brain});s.settings.auto=false
  life.direct('Nia',goalFor('draw','a study',{host:true}));await run(45)
  const asks=m.asked.filter(([k])=>k==='stroke').map(([,c])=>c)
  assert.equal(asks.length,2);assert.match(asks[1].studio,/Nia\/ring/)
  const page=s.album[0]
  assert.equal(page?.series,'Studies');assert.equal(page?.by,'Nia')
  assert.deepEqual(page.lines.map(l=>l[7].part),['ring','signature'])
  assert.deepEqual(page.lines[0][7].shape,compile([{d:'circle 50 45 8'}])[0].strokes.shape)
})

test('two residents on the same page can finish and undo independently',()=>{
  const s=createWorld()
  for(const [n,x,held,side] of [['Leo',-1.21,'pen','left'],['Nia',.79,'pen2','right']]){
    Object.assign(s.people[n],{x,z:-3.34,held})
    enqueue(s,n,compile([{d:'M30 40 C60 40 60 50 120 50',part:'their line'}],{by:n,side}))
  }
  for(let i=0;i<6;i++)tick(s,1)
  assert.equal(s.lines.length,2)
  assert.ok(s.lines.every(l=>!l[7].trace))
  assert.deepEqual(edit(s.lines,'Leo',{d:'undo'}).map(l=>l[7].by),['Nia'])
})

import {Group,Box3} from '../web/vendor/three.module.min.js'
import {fitNib} from '../web/boardview.js'
test('rendered working tool reaches the same 150 mm contact on either axis and releases',()=>{
  const g=new Group(),marker=new Group(),resources=[]
  g.add(marker)
  const keep=o=>{resources.push(o);return o}
  for(const medium of ['ink','knife','watercolour','chalk','eraser','oil','pencil']){
    for(const nib of ['down','front']){
      fitNib(g,{action:{medium,nib,pigment:'#346078'}},keep)
      assert.equal(marker.visible,false)
      g.rotation.x=nib==='down'?0:Math.PI/2
      g.updateMatrixWorld(true)
      const bounds=new Box3()
      g.traverseVisible(o=>{if(o.isMesh)bounds.expandByObject(o)})
      assert.ok(Math.abs((nib==='down'?bounds.min.y:bounds.min.z)+.15)<1e-6,medium)
    }
  }
  fitNib(g,null,keep);assert.equal(marker.visible,true)
  for(const r of resources)r.dispose()
})
test('outdoor wall uses an available garden board and rejects an occupied one',()=>{
  const s=createWorld(),a={log:[],board:'wall'}
  const r={place:'wall',strokes:[{d:'line 10 20 30 40'}],then:'keep going'}
  drawTurn(s,'Leo',a,r,()=>null)
  assert.equal(a.ops,undefined);assert.equal(a.board,'wall')
  drawTurn(s,'Leo',a,r,()=> 'garden')
  assert.equal(a.ops[0].board,'garden')
  assert.equal(a.ops[0].strokes.paper,'wall')
})

test('a live drawing reference has its own capture time and expires without losing the sheet',async()=>{
  const s=createWorld(),calls=[],sheet='data:image/jpeg;base64,AA==',look='data:image/jpeg;base64,AQ=='
  s.settings.auto=false
  let captured
  const life=createLife(s,{ready:()=>true,model:()=>({ready:true,sees:true,generation:1}),demo:()=>false,
    picture:()=>sheet,sampleEyes:()=>null,eyes:async()=>{captured=Date.now();return look},
    engaged:()=>false,changed(){},speak(){},
    async brain(kind,c,first,timeout,generation,stamp){
      if(kind!=='stroke')return {then:'finished',steps:[]}
      calls.push({image:c.image,reference:c.reference,stamp,live:c.liveReference})
      if(calls.length===1)return {strokes:[{d:'circle 50 45 8',part:'ring'}],observe:true,then:'keep going'}
      if(calls.length===2)throw Error('Eye picture expired before inference.')
      return {strokes:[],then:'finished'}
    }})
  life.direct('Nia',goalFor('draw','a study',{host:true}))
  for(let i=0;i<900&&calls.length<3;i++){tick(s,.05);life.step();await null}
  assert.equal(calls.length,3)
  assert.equal(calls[1].reference,look)
  assert.ok(Number.isSafeInteger(calls[1].stamp)&&calls[1].stamp<=captured)
  assert.equal(calls[1].live,true)
  assert.equal(calls[2].image,sheet)
  assert.equal(calls[2].reference,undefined)
  assert.equal(calls[2].stamp,undefined)
  assert.ok(!calls[2].live)
})

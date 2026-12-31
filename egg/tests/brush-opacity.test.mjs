import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Group,Mesh,MeshStandardMaterial} from '../web/vendor/three.module.min.js'
import {createWorld,enqueue,tick,upgrade} from '../web/engine.js'
import {god} from '../web/god.js'
import {boardAt} from '../web/boardview.js'
import {paintBoard,paintPiece} from '../web/ink.js'
import {boardSegment,record,boardView} from '../web/board.js'
import {compile,ownerInk} from '../web/strokes.js'
import {drawTurn,seeDrawing} from '../web/sketchbook.js'
import {strokeOps} from '../web/own.js'
import {checkMarks} from '../web/checkMarks.js'
import {workStream} from '../web/workStream.js'
import {publicView} from '../web/public-view.js'
import {createPanels} from '../web/panels.js'
import {controls} from '../web/ui.js'
import {makeDocument,read} from './screen-dom.mjs'

function canvas(width=800,height=400){
  const marks=[],stack=[]
  const g=new Proxy({globalAlpha:1,marks,
    clearRect(){marks.length=0},
    fillRect(x,y,w,h){if(w===image.width&&h===image.height)marks.length=0},
    drawImage(bitmap){marks.push(...bitmap.getContext().marks)},
    stroke(){marks.push([this.strokeStyle,this.globalAlpha])},
    save(){stack.push(this.globalAlpha)},restore(){this.globalAlpha=stack.pop()}},
    {get:(o,k)=>k in o?o[k]:()=>{}})
  const image={width,height,getContext:()=>g}
  return image
}
function boardTexture(id){
  const root=new Group(),group=(p,x=0,y=0,z=0)=>{const g=new Group();g.position.set(x,y,z);p.add(g);return g}
  const mesh=(p,g,m,x,y,z)=>{const q=new Mesh(g,m instanceof MeshStandardMaterial?m:undefined);q.position.set(x,y,z);p.add(q);return q}
  const texture=(w,h,draw)=>{const image=canvas(w,h);draw(image.getContext(),w,h);return {image}}
  return boardAt({group,mesh,box:group,texture,contact(){},keep(){},bake(){}},root,id)
}
const marks=image=>image.getContext().marks
const pts=[[.2,.4],[.8,.4]]
const old=[.2,.4,.8,.4,'#116644',.012]
const paint=(host,id,color,opacity,layer,style)=>host.board('ink',id,pts,{color,opacity,layer,style})

test('old ink stays opaque and new owner opacity and layer survive save, archive, public projection and both board renderers',()=>{
  const s=createWorld(),host=god(s,{})
  for(const [id,page] of [['wall',s],['garden',s.boards.garden]]){
    page.lines=[old]
    paint(host,id,'#ff0000',.4,'details')
    paint(host,id,'#0000ff',.6,'background')
    assert.throws(()=>paint(host,id,'#ee00ee',0,'main'),/cannot be seen/)
    paint(host,id,'#ffffff',.5,'main','eraser')
    paint(host,id,'#222222',1,'guide')
    host.board('keep',id)
  }
  const loaded=JSON.parse(JSON.stringify(s));upgrade(loaded)
  const projected=publicView('A',{sheets:{wall:loaded.lines,garden:loaded.boards.garden.lines}}).sheets
  for(const [id,rows] of Object.entries(projected)){
    assert.deepEqual(rows[0],old)
    assert.deepEqual(rows.slice(1).map(l=>[l[7]?.layer,l[7]?.opacity]),[['details',.4],['background',.6],['main',.5],['guide',1]])
    assert.deepEqual(rows.filter(l=>l[7]?.opacity!==0),loaded.album.find(p=>p.lines.length&&p.lines[1][4]==='#ff0000').lines)
    const panel=canvas(),album=canvas(),board=boardTexture(id)
    paintBoard(panel,rows);paintPiece(album,rows);board.paint(rows)
    const expected=[['#0000ff',.6],['#116644',1],['#ffffff',.5],['#ff0000',.4],['#222222',.23]]
    assert.deepEqual(marks(panel),expected)
    assert.deepEqual(marks(album),expected.map(([color,alpha])=>[color==='#ffffff'?'#fffdf6':color,alpha]))
    assert.deepEqual(marks(board.white.image),expected)
    paint(host,id,'#771111',.25,'background')
    const page=id==='wall'?s:s.boards.garden
    board.paint(page.lines)
    assert.deepEqual(marks(board.white.image),[expected[0],['#771111',.25],...expected.slice(1)])
  }
})

test('resident presets are private, validated, reusable after reload and resolved per stroke',()=>{
  const s=createWorld(),a={log:[],board:'wall'}
  const save={d:'save brush',part:'Soft blue',tool:'marker',color:'royalblue',width:3,opacity:.35}
  const line={d:'line 30 55 70 55',brush:'soft BLUE',layer:'details'}
  const reply={strokes:[save,line,{...line,opacity:.7}]}
  checkMarks(reply,'Leo')
  drawTurn(s,'Leo',a,reply)
  assert.deepEqual(a.ops?.map(({strokes:m})=>[m.tool,m.color,m.width,m.opacity,m.layer]),
    [['marker','#4169e1',3,.35,'details'],['marker','#4169e1',3,.7,'details']])
  const loaded=JSON.parse(JSON.stringify(s));upgrade(loaded)
  const b={log:[],board:'wall'}
  const again={strokes:[line]}
  checkMarks(again,'Leo',seeDrawing(loaded,'Leo',b).brushes)
  drawTurn(loaded,'Leo',b,again)
  assert.equal(b.ops?.[0].strokes.opacity,.35)
  assert.match(seeDrawing(loaded,'Leo',b).brushes?.[0]?.name||'',/Soft blue/)
  const nia={log:[],board:'wall'}
  drawTurn(loaded,'Nia',nia,{strokes:[line]})
  assert.equal(nia.ops,undefined)
  assert.match(nia.log.at(-1),/brush/i)
  assert.doesNotMatch(JSON.stringify(seeDrawing(loaded,'Nia',nia)),/Soft blue/)
  drawTurn(loaded,'Nia',nia,{strokes:[{...save,opacity:5}]})
  assert.doesNotMatch(JSON.stringify(seeDrawing(loaded,'Nia',nia)),/Soft blue/)
  assert.doesNotMatch(JSON.stringify(publicView('A',{snap:{minds:loaded.minds},sheets:{wall:a.ops.map((o,id)=>record({...o.strokes,id}))}})),/Soft blue/)
  const p=loaded.people.Leo
  Object.assign(p,{x:-.2,z:-3.34,held:'pen'})
  enqueue(loaded,'Leo',b.ops)
  for(let i=0;i<600&&(p.action||p.queue.length);i++)tick(loaded,1/60)
  assert.equal(loaded.lines.at(-1)?.[7]?.opacity,.35)
})

test('a resident point stroke retains its opacity through the physical pen',()=>{
  const s=createWorld(),p=s.people.Nia
  Object.assign(p,{x:-.2,z:-3.34,held:'pen'})
  enqueue(s,'Nia',strokeOps({color:'#aabbee',tool:'marker',brush:3,opacity:.44,layer:'details',hand:'line',points:[[35,48],[55,48]]},'','Nia'))
  for(let i=0;i<600&&(p.action||p.queue.length);i++)tick(s,1/60)
  assert.ok(s.lines.length)
  assert.ok(s.lines.every(l=>l[7]?.opacity===.44&&l[7]?.layer==='details'))
})

test('a streamed stroke and a later save-brush command use the proper brush in reply order',()=>{
  const s=createWorld(),a={log:[],board:'wall'}
  const start={d:'path d="M10 40L20 40"',opacity:.2}
  const save={d:'save brush',part:'Light blue',tool:'ink',color:'blue',width:2,opacity:.5}
  const line={d:'line 20 40 30 40',brush:'Light blue'}
  const stream=workStream(s,'Nia',a,'stroke')
  const reply={strokes:[start,save,line]}
  reply.strokes.forEach((stroke,index)=>stream.take({piece:'stroke',index,stroke}))
  checkMarks(reply,'Nia')
  stream.finish(reply)
  drawTurn(s,'Nia',a,reply)
  assert.deepEqual(a.ops.map(o=>o.strokes.opacity),[.2,.5])
  const second={log:[],board:'wall'},streamed=workStream(s,'Nia',second,'stroke')
  streamed.take({piece:'stroke',index:0,stroke:line})
  assert.equal(second.ops?.[0].strokes.opacity,.5)
})

test('the real Boards panel lets the owner choose each layer and sends the selected opacity',()=>{
  const document=globalThis.document=makeDocument('<body></body>')
  const create=document.createElement
  document.createElement=tag=>{
    const el=create(tag)
    if(tag==='canvas')Object.assign(el,canvas(),{clientWidth:400,setPointerCapture(){}})
    return el
  }
  const s=createWorld(),host=god(s,{}),sent=[],refreshers=[]
  const app={room:{s:{sheets:{wall:s.lines}},h:{},send:(...args)=>{sent.push(args);host.board(...args.slice(1))}},
    refresh(){refreshers.forEach(f=>f())}}
  document.body.append(...createPanels(app).make.boards({...controls(refreshers),onClose(){}}))
  app.refresh()
  assert.equal(document.querySelector('label.brush-opacity').querySelector('input').min,5)
  const opacity=document.querySelector('label.brush-opacity')
  assert.ok(opacity)
  const input=opacity.querySelector('input')
  const paper=document.querySelector('canvas.paper')
  const buttons=document.querySelectorAll('button')
  for(const [id,value] of [['background',29],['main',72],['details',53],['guide',100]]){
    const layer=buttons.find(n=>n.value===id)
    assert.ok(layer,id)
    layer.click();app.refresh()
    input.value=String(value);input.oninput()
    paper.onpointerdown({clientX:400,clientY:300,pointerId:1})
    paper.onpointerup({pointerId:1})
    assert.equal(sent.at(-1)[4].opacity,value/100)
    assert.equal(sent.at(-1)[4].layer,id)
    assert.equal(layer.getAttribute('aria-pressed'),'true')
  }
})

test('legacy and resident strokes share layer order and old shapes still draw at full opacity',()=>{
  globalThis.document={createElement:()=>canvas()}
  globalThis.Path2D=class{moveTo(){} lineTo(){} closePath(){}}
  const m=compile([{d:'line 30 50 70 50',color:'black'}])[0].strokes
  delete m.opacity;delete m.layer
  const saved=createWorld();saved.lines=[record({...m,opacity:-3}),record({...m,opacity:4}),record(m)];upgrade(saved)
  assert.deepEqual(saved.lines.map(l=>[l[7].layer,l[7].opacity]),[['main',0],['main',1],['main',1]])
  const image=canvas(),board=boardTexture('wall')
  const rows=[boardSegment(pts[0],pts[1],{color:'#0000ff',width:.012,layer:'guide',opacity:.5}),record(m),
    boardSegment(pts[0],pts[1],{color:'#ff0000',width:.012,layer:'background',opacity:.25})]
  paintBoard(image,rows);board.paint(rows)
  const expected=[['#ff0000',.25],['#000000',1],['#0000ff',.115]]
  assert.deepEqual(marks(image),expected)
  assert.deepEqual(marks(board.white.image),expected)
})

test('the Boards chooser shares its selection between preview and camera and reuses unchanged labels',()=>{
  const document=globalThis.document=makeDocument('<body></body>'),create=document.createElement
  document.createElement=tag=>{
    const el=create(tag)
    if(tag==='canvas')Object.assign(el,canvas(),{clientWidth:400})
    return el
  }
  const easel=record({...compile([{d:'line 50 50 90 50',color:'blue'}],{by:'Leo',place:'easel'})[0].strokes})
  const sheets={wall:[easel,old]},refreshers=[],visits=[]
  const app={room:{s:{sheets},h:{}},goTo:(...at)=>visits.push(at),refresh(){refreshers.forEach(f=>f())}}
  document.body.append(...createPanels(app).make.boards({...controls(refreshers),onClose(){}}))
  app.refresh()
  const chooser=document.querySelector('.board-surface'),select=chooser.querySelector('select'),paper=document.querySelector('canvas.paper')
  assert.equal(chooser.hidden,false)
  assert.deepEqual(select.children.map(n=>n.textContent).sort(),['Big board','Easel'])
  assert.deepEqual(marks(paper),[[old[4],1]])
  const first=select.firstChild
  app.refresh()
  assert.equal(select.firstChild,first)
  select.value='easel';select.onchange()
  assert.equal(select.firstChild,first)
  assert.deepEqual(marks(paper),[[easel[4],1]])
  document.querySelectorAll('button').find(b=>b.getAttribute('data-board')==='look').click()
  assert.deepEqual(visits,[boardView([easel],'wall').camera])
  sheets.wall=[old];app.refresh()
  assert.equal(chooser.hidden,true)
  assert.deepEqual(marks(paper),[[old[4],1]])
  const css=read('style.css')
  assert.match(css,/\.board-surface[^{}]*\{[^}]*flex-wrap:wrap[^}]*max-width:100%/)
  assert.match(css,/\.board-surface select\{[^}]*min-width:0[^}]*max-width:100%/)
})

test('public ink retains the motor geometry and drops raw brush names in every packet',()=>{
  const line=[.3,.4,.6,.4,'#111111',.01,'marker',{id:2,by:'Leo',opacity:.35,layer:'details',
    contactStep:true,shape:[[[1,2],[3,4]]],trace:[0,1],brush:'Private pigment',privateName:'Private pigment'}]
  const value={wall:[line],garden:[line]},art={id:12,lines:[line]}
  const packet={sheets:value,inks:value,inkTail:value,snap:{gallery:[art],featured:art,artShow:12}}
  const safe=publicView('A',packet)
  assert.doesNotMatch(JSON.stringify(safe),/Private pigment/)
  const ink=safe.sheets.wall[0]
  assert.deepEqual(ink[7],{id:2,by:'Leo',opacity:.35,layer:'details',contactStep:true,shape:[[[1,2],[3,4]]],trace:[0,1]})
  assert.deepEqual(safe.inks.garden[0],ink);assert.deepEqual(safe.inkTail.wall[0],ink)
  assert.deepEqual(safe.snap.gallery[0].lines[0],ink);assert.deepEqual(safe.snap.featured.lines[0],ink)
})

// A 2D context that lays the alpha of every path over sample points.
function tones(width,height,points){
  const stack=[];let path=[]
  const g={globalAlpha:1,lineWidth:1,acc:points.map(()=>0),
    save(){stack.push(g.globalAlpha)},restore(){g.globalAlpha=stack.pop()},resetTransform(){},setTransform(){},
    fillRect(x,y,w,h){if(w===width&&h===height)g.acc.fill(0)},clearRect(){g.acc.fill(0)},drawImage(b){g.acc=b.getContext().acc.slice()},
    beginPath(){path=[]},moveTo(x,y){path.push([x,y])},lineTo(x,y){path.push([x,y])},
    stroke(){points.forEach(([px,py],i)=>{
      const hit=path.slice(1).some(([x1,y1],j)=>{
        const [x0,y0]=path[j],dx=x1-x0,dy=y1-y0,t=Math.max(0,Math.min(1,((px-x0)*dx+(py-y0)*dy)/(dx*dx+dy*dy||1)))
        return Math.hypot(px-x0-t*dx,py-y0-t*dy)<=g.lineWidth/2
      })
      if(hit)g.acc[i]+=(1-g.acc[i])*g.globalAlpha
    })}}
  return {width,height,getContext:()=>g}
}
test('the brush opacity is the tone on the board, whatever the speed of the hand',()=>{
  const w=2048,h=1024,points=[.3,.33,.36,.3015].map(x=>[x*w,h/2]);globalThis.document={createElement:()=>tones(w,h,points)}
  for(const opacity of [.3,.5])for(const step of [.003,.03]){
    const lines=[];for(let i=0;i<Math.round(.3/step);i++)lines.push(boardSegment([.2+i*step,.5],[.2+(i+1)*step,.5],{color:'#c8402f',width:.012,style:'marker',opacity,layer:'main'}))
    const whole=tones(w,h,points);paintBoard(whole,lines)
    assert.ok(whole.getContext().acc.every(v=>Math.abs(v-opacity)<1e-9),opacity+' in steps of '+step+': '+whole.getContext().acc)
    // The board grows with every packet. The stroke keeps one tone across them.
    const live=tones(w,h,points)
    for(let n=0;n<lines.length;){const from=n;n=Math.min(lines.length,n+7);paintBoard(live,lines.slice(0,n),from)}
    assert.ok(live.getContext().acc.every(v=>Math.abs(v-opacity)<1e-9),'in packets: '+live.getContext().acc)
  }
})

test('ink that nobody can see is no mark of the host',()=>{
  assert.equal(ownerInk([.1,.1,.2,.1,'#ff0000',.01,'marker',{opacity:0,by:'You'}]),false)
  assert.equal(ownerInk([.1,.1,.2,.1,'#ff0000',.01,'marker',{opacity:.05,by:'You'}]),true)
})

function boardsPanel(sheets,extra={}){
  const document=globalThis.document=makeDocument('<body></body>'),create=document.createElement
  document.createElement=tag=>{
    const el=create(tag)
    if(tag==='canvas')Object.assign(el,canvas(),{clientWidth:400,setPointerCapture(){},getBoundingClientRect:()=>({left:0,top:0,width:400,height:200})})
    return el
  }
  const refreshers=[],sent=[],app={room:{s:{sheets,...extra},h:{},send:(...a)=>sent.push(a)},refresh(){refreshers.forEach(f=>f())}}
  document.body.append(...createPanels(app).make.boards({...controls(refreshers),onClose(){}}))
  app.refresh()
  return {document,app,sent,paper:document.querySelector('canvas.paper'),select:document.querySelector('.board-surface').querySelector('select')}
}
test('a sent piece of a stroke stays in the preview until the board holds it',()=>{
  const sheets={wall:[]},{app,sent,paper}=boardsPanel(sheets),at=(x,y=100)=>({pointerId:1,clientX:x,clientY:y})
  paper.onpointerdown(at(40));for(let x=50;x<=80;x+=10)paper.onpointermove(at(x));paper.onpointerup(at(80))
  const pts=sent.at(-1)[3];assert.equal(pts.length,5)
  app.refresh();assert.equal(marks(paper).length,1,'the stroke is still there')
  // Leo draws meanwhile. His mark does not count as the arrival.
  const leo=[.7,.7,.8,.7,'#116644',.012,'marker',{by:'Leo'}]
  sheets.wall=[leo];app.refresh();assert.equal(marks(paper).length,2)
  const rows=pts.slice(1).map((p,i)=>boardSegment(pts[i],p,{color:'#2b2f36',width:.012,style:'marker',opacity:1,layer:'main',by:'You'}))
  sheets.wall=[leo,...rows.slice(0,2)];app.refresh();assert.equal(marks(paper).length,2,'the rest joins the arrived part')
  sheets.wall=[leo,...rows];app.refresh();assert.equal(marks(paper).length,2)
  sheets.wall=[];app.refresh();assert.equal(marks(paper).length,0,'nothing is left after a wipe')
})

test('the surface list is rebuilt only when the surfaces change, and the note speaks through msg',()=>{
  const at=place=>record({...compile([{d:'line 50 50 90 50',color:'blue'}],{by:'Leo',place})[0].strokes})
  const sheets={wall:[old,at('easel')]},{app,document,select}=boardsPanel(sheets,{artShow:3,desk:{ui:{slide:1}}}),first=select.firstChild
  sheets.wall=[...sheets.wall,at('easel')];app.refresh();assert.equal(select.firstChild,first)
  sheets.wall=[...sheets.wall,at('table')];app.refresh();assert.notEqual(select.firstChild,first);assert.equal(select.children.length,3)
  const note=()=>document.querySelectorAll('p.note').map(n=>n.textContent).find(t=>/On the/.test(t))
  assert.match(note(),/On the Big board and Easel and Table\./)
  select.value='board';select.onchange();assert.match(note(),/The Big board is showing slides\. The stream is showing an album piece\./)
  const source=read('panels.js')
  for(const text of ['The Big board is showing slides.','The stream is showing an album piece.','{first} and {second}'])assert.ok(source.includes("msg('"+text+"'"),text)
})

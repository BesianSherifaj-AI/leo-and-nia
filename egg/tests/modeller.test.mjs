import test from 'node:test'
import assert from 'node:assert/strict'
import {Group} from '../web/vendor/three.module.min.js'
import {pack,unpack,shade,bounds} from '../web/modellerMesh.js'
import {exportGLB,exportSTL,importModel} from '../web/modellerIO.js'
import {modelCommand,modelBusy} from '../web/modeller.js'
import {modelObject} from '../web/modellerView.js'
import {modelSolid} from '../web/modellerSolid.js'
import {finish} from '../web/modellerInspect.js'
import {printGeometry} from '../web/printslice.js'
import {printerPiece,printerStep,printerState} from '../web/printer.js'
import {createWorld} from '../web/engine.js'

// A fixture, no resident source is interpreted by Node. See lab/model.html?desk=pot&verify=1 for worker tests.
const piece={...pack([0,0,0,10,0,0,0,5,0,0,0,2],[0,2,1,0,1,3,0,3,2,1,2,3]),material:'brass',
  finish:finish('brass'),name:'Tetrahedron',joint:{axis:[0,1,0],pivot:[1,0,0],degrees:0}}
const model={box:bounds([piece]),parts:[piece],triangles:4,volume:100/6,support:1,posts:[[2,1,1,.2,2]],text:'Checked.'}
const run=async()=>model

test('hard normals, file units and triangle contacts survive JSON',()=>{
  const m=JSON.parse(JSON.stringify(model))
  assert.equal(shade(piece).indices.length,12)
  const solid=modelSolid(m)
  assert.ok(solid.inside(-.4,-.4,-.4))
  assert.ok(!solid.inside(.4,.4,.4))
  assert.ok(Math.abs(solid.first([-.4,.5,-.4],[0,-1,0])-.2)<1e-5)
  for(const exportFile of [exportGLB,exportSTL]){
    const [p]=importModel(exportFile(m))
    assert.equal(unpack(p).ix.length,12)
    assert.ok(Math.abs(p.hi[0]-10)<.00001)
    assert.ok(Math.abs(p.hi[2]-2)<.00001)
  }
  assert.throws(()=>importModel(new ArrayBuffer(124)))
  assert.throws(()=>unpack({...piece,i:'xx'}))
  const root=new Group(),view=modelObject(root,m,.1,'test')
  view.pose(.4)
  assert.ok(Math.abs(view.object.children[0].rotation.y-.4)<1e-5)
})

test('failed and concurrent edits never replace a draft, host file route stays separate',async()=>{
  const s=createWorld(),edit=(op,args={},runner=run)=>modelCommand(s,'Leo',{op,...args},runner)
  assert.equal((await edit('import',{parts:[piece]})).ok,false)
  let resume
  const pending=edit('build',{source:'draft'},()=>new Promise(r=>{resume=r}))
  assert.ok(modelBusy(s,'Leo'))
  assert.equal((await edit('new')).ok,false)
  resume(model);await pending
  assert.ok(!(await edit('build',{source:'bad'},async()=>{throw Error('Line 7: invalid')})).ok)
  assert.equal(s.desk.doc.source,'draft')
  assert.equal((await edit('new',{rev:0})).ok,false)
  await edit('save',{name:'One'})
  const ref=s.desk.doc.base
  await edit('build',{source:'next'})
  assert.equal((await edit('print')).ok,false)
  await edit('save',{name:'Two'})
  assert.equal(s.work.shelf[s.desk.doc.base].parent,ref)
  assert.ok((await edit('give',{to:'Nia'})).ok)
  assert.equal(s.modelGifts.Nia.length,1)
  await edit('undo')
  assert.equal(s.desk.doc.source,'draft')
  await edit('redo')
  assert.equal(s.desk.doc.source,'next')
})

test('40 cm switches beds, supports are removed on collection and stock cannot be spent twice',async()=>{
  const s=createWorld(),edit=(op,args={})=>modelCommand(s,'You',{op,...args},run)
  await edit('build',{source:'draft'});await edit('save',{name:'Tetrahedron'})
  assert.ok((await edit('print',{size:.4})).ok)
  const q=printerPiece(s)
  assert.ok(printGeometry(q,{},.4,true).index.count>printGeometry(q).index.count)
  const before=printerState(s)
  printerStep(s,1)
  assert.ok(printerState(s).spools[0]<before.spools[0])
  assert.ok(!(await edit('print',{size:.41})).ok)
  assert.ok((await edit('print',{size:.41,x:30,z:30})).ok)
  assert.equal(s.prints.at(-1).list[0].f.ref,s.desk.doc.base)
  assert.ok(printerState(s).reserve<before.reserve)
})

test('a draft names pieces that hang loose, with their gap and place, a joined one is whole',async()=>{
  const lib=await (await import('../web/vendor/manifold/manifold.js')).default();lib.setup()
  const {buildModel}=await import('../web/modellerKernel.js'),read=source=>buildModel(lib,{source}).text
  const mug=cut=>`cup = difference(cylinder(3.5, 9, 3.5, 64), move(cylinder(3, 8.5, 3, 64), 0, .5, 0))
ring = move(rotate(torus(2.4, .6, 48, 24), 90, 0, 0), 3.4, 0, 0)
show(union(cup, difference(ring, move(box(10, 10, 10), ${cut}, 0, 0))), "mug", "ceramic")`
  assert.match(read(mug(-1)),/2 separate pieces that do not touch each other, nearest gap 5 mm: x -3\.5 to 3\.5, y -4\.5 to 4\.5, z -3\.5 to 3\.5 \| x 4 to 6\.4, /)
  assert.match(read(mug(-1.7)),/all in one piece · 1 hole goes right through/)
  assert.match(read('show(difference(sphere(4), sphere(3)), "ball", "steel")'),/all in one piece · no hole goes right through · 1 hollow inside, shut on every side, nothing gets in: x -3 to 3, y -3 to 3, z -3 to 3 cm/)
  // A ring that is hollow inside has one hole, not two.
  assert.match(read('show(difference(torus(4, 1, 32, 16), torus(4, .6, 32, 16)), "tyre", "steel")'),/1 hole goes right through · 1 hollow inside/)
  // Two layers that lie on each other hang together, two with air between them do not.
  assert.match(read('show(box(2,2,2), "a", "oak")\nshow(move(box(2,2,2),0,2,0), "b", "oak")'),/all in one piece/)
  assert.match(read('show(box(2,2,2), "a", "oak")\nshow(move(box(2,2,2),0,3,0), "b", "oak")'),/2 separate pieces[^]*nearest gap 10 mm/)
})

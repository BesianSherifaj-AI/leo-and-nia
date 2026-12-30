import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Group,Mesh,MeshStandardMaterial} from '../web/vendor/three.module.min.js'
import {boardAt} from '../web/boardview.js'
import {boardView,record,surface} from '../web/board.js'
import {compile} from '../web/strokes.js'

function fixture(id){
  const texture=(width,height,draw)=>{
    const paints=[]
    const ctx=new Proxy({paints,clearRect(){paints.length=0},drawImage(bitmap){paints.push(...bitmap.getContext().paints)},
      fillRect(x,y,w,h){if(w===image.width&&h===image.height)paints.length=0},stroke(){paints.push(this.strokeStyle)}},
    {get:(o,k)=>k in o?o[k]:()=>{}})
    const image={width,height,getContext:()=>ctx}
    draw(ctx,width,height)
    return {image,isTexture:true}
  }
  globalThis.document={createElement:()=>texture(0,0,()=>{}).image}
  globalThis.Path2D=class{moveTo(){} lineTo(){} closePath(){}}
  const root=new Group(),group=(p,x=0,y=0,z=0)=>{const g=new Group();g.position.set(x,y,z);p.add(g);return g}
  const mesh=(p,g,m,x,y,z)=>{const q=new Mesh(g,m instanceof MeshStandardMaterial?m:undefined);q.position.set(x,y,z);p.add(q);return q}
  const board=boardAt({group,mesh,box:group,texture,contact(){},keep:q=>q,bake(){}},root,id)
  return {root,board}
}
const marker=[.14,.20,.35,.20,'#c8402f',.012]
const chart=record({...compile([{d:'line 25 50 125 50',color:'#15304e'}],{by:'Leo',place:'easel'})[0].strokes,id:1,at:0})
const strokes=part=>part.material.map?.image.getContext().paints||[]

test('the chart prints on the easel while markers paint on the Big board itself',()=>{
  const {root,board}=fixture('wall')
  const rows=[marker,chart]
  board.paint(rows)
  const easel=root.children.find(g=>g.position.z===-3.8)
  assert.ok(easel?.visible)
  assert.deepEqual(strokes(board.sheet),[marker[4]])
  assert.deepEqual(strokes(easel.children[0]),[chart[4]])
  board.paint([chart])
  assert.deepEqual(strokes(board.sheet),[])
  assert.ok(easel.visible)
  const view=boardView(rows,'wall'),f=surface(chart[7])
  assert.deepEqual(view.labels,['Big board','easel'])
  assert.equal(view.place,'easel')
  assert.deepEqual(view.camera.slice(0,2),[f.x,f.z])
  assert.equal(view.camera[3]+1.15,f.y)
})

test('the Garden comparison paints the host marker on its board and repaints on wipe',()=>{
  const {board}=fixture('garden')
  board.paint([marker])
  assert.deepEqual(strokes(board.sheet),[marker[4]])
  assert.deepEqual(boardView([marker],'garden').labels,['Garden board'])
  assert.deepEqual(boardView([marker],'garden').camera.slice(0,2),[-6.2,11.4])
  board.paint([])
  assert.deepEqual(strokes(board.sheet),[])
})

test('a slide covers the wall sheet while the easel stays visible and ink keeps updating',()=>{
  const {root,board}=fixture('wall'),rows=[marker,chart]
  const slide={page:0,total:1,text:'Slide'}
  board.paint(rows,slide)
  const easel=root.children.find(g=>g.position.z===-3.8)
  assert.equal(easel.visible,true)
  assert.notEqual(board.sheet.material.map,board.white)
  const newer=[...rows,[.45,.21,.55,.21,'#123456',.012]]
  board.paint(newer,slide)
  board.paint(newer)
  assert.equal(board.sheet.material.map,board.white)
  assert.deepEqual(strokes(board.sheet),[marker[4],'#123456'])
})

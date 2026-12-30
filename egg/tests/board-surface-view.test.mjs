import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Group,Mesh,MeshStandardMaterial,Vector3} from '../web/vendor/three.module.min.js'
import {boardAt} from '../web/boardview.js'
import {boardView,record,surface,gardenBoardFrame} from '../web/board.js'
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
  if(id==='garden'){
    const {x,z,yaw,offset}=gardenBoardFrame,site=new Group(),frame=group(site,x,0,z)
    frame.rotation.y=yaw;frame.add(root);root.position.z=offset
  }
  const released=[]
  const board=boardAt({group,mesh,box:group,texture,contact(){},keep:q=>q,release:q=>{released.push(q);q?.dispose?.()},bake(){}},root,id)
  return {root,board,released}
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
  const other=boardView(rows,'wall','board',view)
  assert.equal(other.groups,view.groups)
  assert.equal(other.labels,view.labels)
  assert.deepEqual(other.rows,[marker])
  assert.deepEqual(view.camera.slice(0,2),[f.x,f.z])
  assert.equal(view.camera[3]+1.15,f.y)
})

test('the Garden comparison paints the host marker on its board and repaints on wipe',()=>{
  const {board}=fixture('garden')
  board.paint([marker])
  assert.deepEqual(strokes(board.sheet),[marker[4]])
  assert.deepEqual(boardView([marker],'garden').labels,['Garden board'])
  const world=board.sheet.getWorldPosition(new Vector3())
  assert.deepEqual(boardView([marker],'garden').camera.slice(0,2),[world.x,world.z])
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

for(const [id,place] of [['wall','board'],['wall','easel'],['wall','table'],['wall','tablet'],['wall','floor'],['garden','board'],['garden','easel'],['garden','floor']])
test(id+' '+place+' camera centers the rendered surface in world space',()=>{
  const {root,board}=fixture(id),mark=record({...chart[7],place})
  board.paint([mark])
  const support=root.children.find(g=>g.visible&&g.position.z===surface(mark[7]).z)
  const mesh=place==='board'?board.sheet:support.children[0],world=mesh.getWorldPosition(new Vector3())
  const [x,z,,height,{yaw,pitch}]=boardView([mark],id).camera
  assert.ok(Math.hypot(x-world.x,height+1.15-world.y,z-world.z)<1e-8)
  assert.deepEqual(strokes(mesh),[mark[4]])
  const direction=new Vector3(0,0,1).transformDirection((place==='board'?mesh:support).matrixWorld)
  assert.ok(Math.abs(Math.atan2(direction.x,direction.z)-yaw)<1e-8)
  assert.equal(pitch>.8,['floor','table','tablet'].includes(place))
})

test('an empty support releases its canvas and texture, then repaints when ink returns',t=>{
  let now=0;t.mock.method(performance,'now',()=>now)
  const {root,board,released}=fixture('wall')
  board.paint([chart])
  const face=root.children.find(g=>g.position.z===-3.8).children[0],map=face.material.map
  assert.ok(map.image.width>0)
  const empty=[]
  board.paint(empty)
  now=4999;board.paint(empty)
  assert.equal(face.material.map,map)
  now=5000;board.paint(empty)
  assert.equal(face.material.map,null)
  assert.equal(map.image.width,0)
  assert.ok(released.includes(map))
  board.paint([chart])
  assert.notEqual(face.material.map,map)
  assert.deepEqual(strokes(face),[chart[4]])
})

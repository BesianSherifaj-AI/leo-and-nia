import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createWorld} from '../web/engine.js'
import {createLinuxDesktop} from '../web/linuxdesktop.js'
import {stations} from '../web/places.js'
import {printerCommand,printerPiece,printerState,printerStep} from '../web/printer.js'
import {printGeometry} from '../web/printslice.js'
import {modelCommand} from '../web/modeller.js'
import {installNodeModeller} from './lab/node-modeller.mjs'

const fixture=readFileSync(new URL('fixtures/scad/case.stl',import.meta.url))
const step={op:'bring',path:'/drive/world/case.stl',place:'printer'}
const stock=s=>printerState(s).spools.reduce((a,b)=>a+b)
const command=(s,op,args={})=>printerCommand(s,'Leo',{op,...args})

// Substitute only the resident-pc response. Model runs in its real worker with Manifold.
function desk(t){
  t.after(installNodeModeller())
  const s=createWorld()
  Object.assign(s.people.Leo,{seated:'computer',seatAnchor:{pc:'leo',desk:true}})
  let stl
  const desktop=createLinuxDesktop(s,{api:async(route,request)=>{
    assert.equal(route,'resident-pc')
    assert.deepEqual(request,{...step,pc:'leo',guest:false})
    return {ok:true,name:'case',stl}
  }})
  t.after(()=>desktop.close())
  async function bring(data=fixture,options={}){
    stl=data.toString('base64')
    const {ok}=await desktop.run('Leo',[{...step,...options}])
    const [{told}]=desktop.takeRows('Leo')
    return {ok,told}
  }
  return {s,bring}
}

test('the OpenSCAD case uses its own mm, reserves stock and reaches one hand with its hole and PLA mass',async t=>{
  const {s,bring}=desk(t)
  const items=Object.keys(s.items).length,things=s.things.length,before=stock(s)
  const {ok,told}=await bring()
  assert.ok(ok,told)
  assert.match(told,/Saved a1 in PLA.*Queued #1/)
  const piece=printerPiece(s),model=piece.assets[piece.ref].data.model
  assert.equal(model.triangles,896)
  assert.equal(model.holes,1)
  assert.equal(model.parts[0].material,'pla')
  assert.equal(model.parts[0].finish.density,1240)
  assert.deepEqual(s.work.shelf[piece.ref].data.model,model)
  assert.equal(s.work.shelf[piece.ref].by,'Leo')
  assert.equal(Object.keys(s.madeAssets).length,0)
  assert.equal(s.things.length,things)
  assert.equal(Object.keys(s.items).length,items)
  assert.equal(stock(s),before)
  assert.match(command(s,'print',{name:'brick',count:60}),/Cannot reserve/)
  assert.match(command(s,'print',{name:piece.ref,size:.3}),/fixed in millimetres/)
  const {queue}=printerState(s)
  assert.equal(queue.length,1)
  const [job]=queue
  assert.equal(job.cost,1)
  printerStep(s,job.remaining)
  assert.equal(stock(s),before-job.cost)
  assert.equal(printerState(s).tray.id,job.id)
  Object.assign(s.people.Leo,stations.fabricator[0],{seated:null,seatAnchor:null})
  assert.match(command(s,'take',{id:job.id}),/^Took 1 case/)
  assert.match(command(s,'take',{id:job.id}),/^Cannot/)
  assert.equal(s.things.length,things+1)
  assert.equal(Object.keys(s.items).length,items+1)
  const thing=s.things.at(-1),item=s.items[s.people.Leo.held]
  assert.equal(thing.id,s.people.Leo.held)
  assert.deepEqual(thing.half,item.half)
  assert.equal(thing.kg,item.kg)
  // Floor and walls, less a 6 mm bore, plus four hollow posts, about 12.11 cm³.
  assert.ok(Math.abs(item.kg-.01502)<.00005)
  const g=printGeometry(thing.printed)
  g.computeBoundingBox()
  for(const [i,k] of ['x','y','z'].entries()){
    const metres=[.06,.04,.02][i]
    assert.ok(Math.abs(2*item.half[i]-metres)<.0005)
    assert.ok(Math.abs(g.boundingBox.max[k]-g.boundingBox.min[k]-metres)<.0005)
  }
  // The bed centres X and Z. Both rims of the 24-sided bore are at X=45−30, Z=12−10 mm.
  const p=g.attributes.position
  function rim(x,y){
    const vertices=new Set()
    for(let i=0;i<p.count;i++){
      const dx=p.getX(i)-x,dz=p.getZ(i)-.002
      if(Math.abs(p.getY(i)-y)<.00001&&Math.abs(Math.hypot(dx,dz)-.003)<.00001)
        vertices.add(Math.round(Math.atan2(dz,dx)*12/Math.PI)%24)
    }
    return vertices.size
  }
  for(const y of [0,.002]){
    assert.equal(rim(.015,y),24)
    assert.equal(rim(-.015,y),0)
  }
})

test('an open shell, excess facets, invalid size, other formats and overrides fail before publication',async t=>{
  const {s,bring}=desk(t),before=printerState(s)
  const text=fixture.toString(),broken=text.replace(/  facet normal[\s\S]*?  endfacet/,'')
  const insideOut=text.replace(/(vertex .+)(\s+)(vertex .+)(\s+vertex .+)/g,'$3$2$1$4')
  const scaled=k=>Buffer.from(text.replace(/vertex (.+)/g,(_,v)=>'vertex '+v.split(' ').map(n=>k*n).join(' ')))
  const many=Buffer.alloc(84+50*20001)
  many.writeUInt32LE(20001,80)
  for(const [data,options,reason] of [
    [Buffer.from(broken),{},/open or broken shell.*manifold/i],
    // One separated corner is closer than the 16-bit packing resolution.
    [Buffer.from(text.replace('vertex 60 0 20','vertex 59.9999 0 20')),{},/open or broken shell/i],
    // All edges still match. Manifold must reject the negative volume.
    [Buffer.from(insideOut),{},/Empty solid/],
    [many,{},/20000 triangles/],
    [scaled(.05),{},/5 to 400 mm/],
    [scaled(7),{},/5 to 400 mm/],
    [Buffer.from('glTF'.padEnd(84)),{},/needs an STL/],
    [fixture,{size:.1},/Omit size/],
    [fixture,{material:'ceramic'},/PLA, ABS or PETG/]
  ]){
    const {ok,told}=await bring(data,options)
    assert.equal(ok,false,told)
    assert.match(told,reason)
    assert.deepEqual(printerState(s),before)
    assert.deepEqual(s.work.shelf,{})
    assert.equal(s.work.next,1)
  }
})

test('a refused reservation leaves no shelf version and a retry uses the selected filament',async t=>{
  const {s,bring}=desk(t)
  assert.match(command(s,'print',{name:'brick',count:60}),/Queued/)
  const before=printerState(s)
  const denied=await bring()
  assert.equal(denied.ok,false)
  assert.match(denied.told,/Cannot reserve/)
  assert.deepEqual(printerState(s),before)
  assert.deepEqual(s.work.shelf,{})
  command(s,'cancel')
  const retry=await bring(fixture,{material:'abs',name:'ABS case'})
  assert.ok(retry.ok,retry.told)
  const model=s.work.shelf.a1.data.model
  assert.equal(model.parts[0].material,'abs')
  assert.equal(model.parts[0].finish.density,1050)
  assert.equal(model.kg,model.volume*1050/1e6)
  assert.match(printerPiece(s).name,/ABS case/)
})

test('leaving the desk while Model checks the STL prevents a late reservation',async t=>{
  const {s,bring}=desk(t),before=printerState(s)
  // The Node worker shim restores the global after this test.
  globalThis.Worker=class extends globalThis.Worker {
    constructor(...args){
      super(...args)
      s.people.Leo.seated=null
    }
  }
  const {ok,told}=await bring()
  assert.equal(ok,false)
  assert.match(told,/Computer session ended/)
  assert.deepEqual(printerState(s),before)
  assert.deepEqual(s.work.shelf,{})
})

test('ordinary Model prints still resize and pickup scales their mass with volume',async t=>{
  t.after(installNodeModeller())
  const s=createWorld()
  for(const cmd of [{op:'build',source:'show(box(3, 2, 1), "Block", "brass")'},{op:'save',name:'Sample'},{op:'print',size:.06}]){
    const result=await modelCommand(s,'Leo',cmd)
    assert.ok(result.ok,result.text)
  }
  printerStep(s,60)
  assert.match(printerCommand(s,'You',{op:'take'}),/Egg chest/)
  const item=s.items[s.things.at(-1).id]
  assert.deepEqual(item.half,[.03,.02,.01])
  assert.equal(item.kg,8*s.work.shelf.a1.data.model.kg)
})

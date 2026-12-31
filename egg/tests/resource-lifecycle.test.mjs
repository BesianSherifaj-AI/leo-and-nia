import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import * as T from '../web/vendor/three.module.min.js'
import {gadgets as kits} from '../web/kits.js'
import {pattern,craft} from '../web/crafted.js'
import {modelBatch,finishesFor,lensesFor} from '../web/model-batch.js'
import {vehicleMounts} from '../web/vehiclekit.js'
import {placedInstances} from '../web/placedInstances.js'
import {printGeometry} from '../web/printslice.js'
import {isMachine,thingSize} from '../web/things.js'
import {guard} from '../web/__ln_preview.mjs'

// Run the production closures with real Three objects and fixtures for unrelated scene services.
const read=name=>readFileSync(new URL('../web/'+name,import.meta.url),'utf8')
const cut=(source,first,last)=>{
  const a=source.indexOf(first),b=source.indexOf(last,a+first.length)
  assert.ok(a>=0&&b>a,first)
  return source.slice(a,b)
}
const noop=()=>{}
const disposals=resource=>{
  let count=0
  resource.addEventListener('dispose',()=>count++)
  return ()=>count
}

function yard(){
  const gear=new T.Group(),models=new Map(),resources=new Set()
  const keep=r=>{resources.add(r);return r},release=r=>{resources.delete(r);r.dispose()}
  const geos={box:keep(new T.BoxGeometry()),ball:keep(new T.SphereGeometry())}
  const mesh=(parent,geo,mat,x=0,y=0,z=0)=>{
    const m=new T.Mesh(keep(geo),mat);parent.add(m);m.position.set(x,y,z);return m
  }
  const group=(parent,x=0,y=0,z=0)=>{
    const g=new T.Group();parent.add(g);g.position.set(x,y,z);return g
  }
  const finishes=finishesFor(keep)
  const run=runInNewContext(cut(read('outside.js'),'  function assemble(t){','  // ---------- Things in the air')+'\ngadgets',{
    T,gear,models,geos,group,mesh,keep,release,pattern,craft,modelBatch,printGeometry,thingSize,isMachine,
    vehicleMounts,placedInstances,finishes,lenses:lensesFor(finishes,keep),ready:null,RAD:Math.PI/180,performance:{now:()=>0},
    fittings:noop,bake:noop,paint:()=>keep(new T.MeshStandardMaterial()),
    scrap:m=>{release(m.geometry);m.removeFromParent()},drawingError:(_label,error)=>{throw error}
  })
  return {run,gear,models,resources}
}

test('removed gadgets dispose their printed material and leave the finish and the glowing lens to the gadgets that share them',()=>{
  const {run,models,resources}=yard()
  const drone={...structuredClone(kits.drone),id:'drone',on:false},twin={...structuredClone(drone),id:'twin'}
  const printed={...drone,id:'printed',printed:{block:'brick',count:1,span:.5}}
  const state={people:{},things:[drone,twin,printed],items:{drone:{x:0,y:0,z:0},twin:{x:2,y:0,z:0},printed:{x:1,y:0,z:0}},time:1}
  const lensOf=id=>models.get(id).moving.find(part=>part.lens).m
  run(state)
  const shared=lensOf('drone').material
  // Both lenses glow in the same colour and use one material.
  drone.on=twin.on=true;run(state)
  const lit=lensOf('drone').material
  const print=models.get('printed').body.children.find(m=>m.isMesh).material
  assert.notEqual(lit,shared);assert.equal(lensOf('twin').material,lit)
  const counts=[print,lit,shared].map(disposals)
  run({...state,things:[twin]})
  assert.deepEqual(counts.map(read=>read()),[1,0,0])
  assert.equal(lensOf('twin').material,lit)
  const materials=()=>[...resources].filter(r=>r.isMaterial).length,kept=materials()
  // Taken away and rebuilt any number of times: the same lens material, nothing left over.
  for(let i=0;i<5;i++){run({...state,things:[twin]});run({...state,things:[drone,twin]})}
  assert.equal(lensOf('drone').material,lit)
  assert.equal(materials(),kept)
  run({...state,things:[]})
  assert.deepEqual(counts.map(read=>read()),[1,0,0])
  assert.equal(resources.has(print),false)
  assert.equal(resources.has(lit),true)
  assert.equal(resources.has(shared),true)
})

test('held gadgets share a resident lookup and use the assembled grip on later frames',()=>{
  const {run,models}=yard()
  let lookups=0,names=0
  const part={shape:'box',at:[6,2,5],size:[1,1,1],tilt:[0,0,0],moves:'still',get name(){names++;return 'grip'}}
  const things=['a','b'].map(id=>({id,name:id,size:'table',parts:[part]}))
  const people=new Proxy({Leo:{held:'a',heldLeft:'b',yaw:0},Nia:{pocket:'a',yaw:1}},{ownKeys(p){lookups++;return Reflect.ownKeys(p)}})
  const state={people,things,items:{a:{x:1,y:3,z:2},b:{x:2,y:3,z:2}},time:1}
  run(state)
  const assembled=names
  assert.ok(assembled>0)
  assert.equal(lookups,1)
  run(state)
  assert.equal(lookups,2)
  assert.equal(names,assembled)
  for(const t of things){
    const {root,size}=models.get(t.id),p=state.items[t.id]
    assert.ok(root.visible)
    assert.deepEqual(root.position.toArray(),[p.x-size/10,p.y-2*size/10,p.z])
  }
})

test('dropping a Studio body clears its registry entry without removing a replacement',()=>{
  const all=new Map(),moving=new Map()
  const drop=runInNewContext(cut(read('bodies.js'),'  function drop(name){','  // What became')+'\ndrop',{all,moving})
  let disposed=0,aborted=0
  const body={dispose:()=>disposed++},replacement={}
  for(const [name,current] of [['Leo',body],['Nia',replacement]]){
    all.set(name,{body,detail:{abort:()=>aborted++}});moving.set(name,current);drop(name)
  }
  assert.equal(all.size,0)
  assert.equal(moving.has('Leo'),false)
  assert.equal(moving.get('Nia'),replacement)
  assert.equal(disposed,2);assert.equal(aborted,2)
})

test('Studio accounting checks the rig once per complete pass and rejects a changed material',()=>{
  const active=o=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true}
  let checks=0
  const counter=runInNewContext(cut(read('__ln_preview.mjs'),'function counter(','export async function exportHash')+'\ncounter',{
    active,vector:new T.Vector3(),guard(...args){const valid=guard(...args);return ()=>{checks++;return valid()}}
  })
  const scene=new T.Group(),root=new T.Group(),skeleton={},state={draws:0}
  scene.add(root)
  const meshes=Array.from({length:4},()=>{
    const m=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide}))
    m.skeleton=skeleton;root.add(m);return m
  })
  const camera=new T.PerspectiveCamera(),render={calls:0,frame:0}
  camera.position.z=3;camera.updateMatrixWorld()
  const renderer={info:{render},getContext:()=>({isContextLost:()=>false})}
  counter({root,model:{visible:false}},state,scene,meshes,{target:{Chest:{matrixWorld:new T.Matrix4()}}})
  const draw=m=>{m.onBeforeRender(renderer,scene,camera);render.calls++;m.onAfterRender(renderer,scene,camera)}
  for(let pass=0;pass<3;pass++){
    render.frame++;meshes.slice(0,3).forEach(draw);assert.equal(checks,pass);draw(meshes[3])
  }
  assert.equal(checks,3);assert.equal(state.draws,3)
  meshes[0].material.opacity=.5;render.frame++;meshes.forEach(draw)
  assert.equal(checks,4);assert.equal(state.draws,3)
})

function decorFixture(){
  const source=read('decor.js'),fx=new T.Group(),outside=new T.Group(),pending=new Map()
  const ctx={measureText:()=>({width:80}),beginPath:noop,roundRect:noop,fill:noop,fillText:noop}
  const floatUp=(...args)=>hearts.push(args),hearts=[]
  let id=0
  const decor=runInNewContext(`
    let valley,valleyShine,valleyKey='',signs=[],lotsDetail=[]
    const thanksTimers=new Set(),state={lastEvent:null}
    ${cut(source,'  const glowing=','  const tints=')}
    function events(s){${cut(source,'    const last=s.events.at','    confetti=confetti.filter')}}
    ${cut(source,'  function dispose(){','  return {parts,room')}
    ;({buildValley,events,dispose})`,{
      T,fx,outside,floatUp,document:{createElement:()=>({getContext:()=>ctx})},
      cubeGeo:new T.BoxGeometry(),blockMat:new T.MeshStandardMaterial(),shineMat:new T.MeshBasicMaterial(),
      detailGeo:null,detailPieces:noop,tone:()=>new T.Color(),placeValley:noop,plot:{size:1,far:1},lots:[{x:0,z:0}],
      furniture:{dispose:noop},updateInstruments:{dispose:noop},wild:{dispose:noop},grove:{dispose:noop},valleyLand:{dispose:noop},
      live:null,ghost:null,bits:null,boards:null,marks:[],
      setTimeout:(fn,ms)=>{pending.set(++id,{fn,ms});return id},clearTimeout:key=>pending.delete(key)
    })
  return {fx,decor,pending,hearts}
}

test('Valley rebuild and teardown both detach signs and release their texture and material',()=>{
  const {fx,decor}=decorFixture()
  const build=id=>{
    decor.buildValley({world:[{id,lot:0,cells:[[0,0,0,'#fff']],name:id}]})
    const sprite=fx.children[0]
    return {sprite,counts:[sprite.material,sprite.material.map].map(disposals)}
  }
  const before=build('before'),after=build('after')
  assert.equal(before.sprite.parent,null);assert.deepEqual(before.counts.map(read=>read()),[1,1])
  decor.dispose()
  assert.equal(after.sprite.parent,null);assert.deepEqual(after.counts.map(read=>read()),[1,1])
})

test('decor teardown cancels pending Thanks hearts after an earlier one played',()=>{
  const {decor,pending,hearts}=decorFixture(),s={people:{Leo:{x:0,z:0}},minds:{Leo:{}},events:[]}
  decor.events(s);s.events.push({id:1,kind:'thanks'});decor.events(s)
  assert.deepEqual([...pending.values()].map(o=>o.ms),[0,260,520,780])
  const [id,first]=pending.entries().next().value
  pending.delete(id);first.fn();assert.equal(hearts.length,1)
  decor.dispose();assert.equal(pending.size,0)
})

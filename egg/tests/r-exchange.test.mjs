import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate} from 'node:timers/promises'
import * as T from '../web/vendor/three.module.min.js'
import {exportImported} from '../web/deskexport.js'
import {bounds,pack} from '../web/modellerMesh.js'
import {createWorld,upgrade} from '../web/engine.js'
import {placeImported,useMadeLibrary} from '../web/imports.js'
import {createMadeView} from '../web/imports-view.js'
import {models} from '../web/vehicle.js'
import {vehicleView} from '../web/vehicleview.js'
import {machineView} from '../web/workview.js'

const asset={hash:'f'.repeat(64),kind:'mesh',format:'mesh',name:'Triangle',bounds:[1,1,0],
  volume:null,surface:.5,sourceSize:.4,triangles:1,bytes:64}

function world(){
  const s=upgrade(createWorld())
  Object.assign(s.people.Leo,{x:-.6,y:0,z:1.75,yaw:0})
  Object.assign(s.people.Nia,{x:1.6,y:0,z:.8,yaw:0})
  return s
}

function read(data){
  const buffer=Uint8Array.from(atob(data),c=>c.charCodeAt(0)).buffer
  const length=new DataView(buffer).getUint32(12,true)
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,length)))
  const parts=doc.meshes.flatMap(m=>m.primitives.map(q=>doc.accessors[q.attributes.POSITION]))
  const size=[0,1,2].map(i=>Math.max(...parts.map(p=>p.max[i]))-Math.min(...parts.map(p=>p.min[i])))
  return {size,parts,buffer,doc,offset:28+length}
}

function printed(piece){
  return {id:'t1',name:piece.name,printed:piece,printSpan:piece.span,editScale:2,parts:[{
    name:'Placeholder',shape:'box',at:[5,5,5],size:[2,2,2],tilt:[0,0,0],color:'#8b949a'
  }]}
}

test('a printed model exports its built size before any viewer loads',async()=>{
  const part={...pack([0,0,0,10,0,0,0,5,0,0,0,2],[0,2,1,0,1,3,0,3,2,1,2,3]),
    name:'Tetrahedron',material:'ceramic',finish:{color:'#638892',metal:0,rough:.5}}
  const model={parts:[part],box:bounds([part])}
  const thing=printed({kind:'solid',name:'Small print',span:.32,ref:'a1',assets:{a1:{data:{model}}}})
  const {data}=await exportImported({things:[thing]},'Leo',{name:thing.id})
  assert.deepEqual(read(data).size.map(v=>Math.round(v*1000)),[640,320,128])
})

test('a printed block build exports its geometry in place of the placeholder',async()=>{
  const thing=printed({kind:'build',name:'Three-block print',span:.3,cells:[[0,0,0,'#ffaa00'],[1,0,0,'#ff8800'],[2,0,0,'#00aaff']],forms:[]})
  const {data}=await exportImported({things:[thing]},'Nia',{name:thing.id})
  assert.deepEqual(read(data).size.map(v=>Math.round(v*1000)),[600,200,200])
})

test('export uses detailed LOD geometry and excludes hidden subtrees',async()=>{
  const root=new T.Group(),lod=new T.LOD(),mat=new T.MeshStandardMaterial(),geos=[]
  const mesh=(w,x=0)=>{
    const g=new T.BoxGeometry(w,1,1),m=new T.Mesh(g,mat)
    geos.push(g);m.position.x=x;return m
  }
  const detail=mesh(2),coarse=mesh(1)
  lod.addLevel(detail,0);lod.addLevel(coarse,10)
  detail.visible=false
  root.add(lod)
  const hidden=new T.Group()
  hidden.visible=false;hidden.add(mesh(1,100));root.add(hidden)
  const thing={id:'t1',name:'LOD thing'}
  try{
    const {data}=await exportImported({things:[thing]},'Leo',{name:thing.id},{modelRoot:()=>root})
    assert.deepEqual(read(data).size,[2,1,1])
    assert.equal(read(data).parts.length,1)
  }finally{geos.forEach(g=>g.dispose());mat.dispose()}
})

test('export preserves outward winding for a mirrored nonindexed mesh',async()=>{
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3))
  const material=new T.MeshStandardMaterial(),mesh=new T.Mesh(geometry,material)
  const root=new T.Group(),thing={id:'t1',name:'Mirrored triangle'}
  root.add(mesh);mesh.scale.x=-1
  try{
    const {data}=await exportImported({things:[thing]},'Leo',{name:thing.id},{modelRoot:()=>root})
    const {buffer,doc,offset}=read(data),prim=doc.meshes[0].primitives[0]
    const view=i=>doc.bufferViews[doc.accessors[i].bufferView].byteOffset+offset
    const pos=new Float32Array(buffer,view(prim.attributes.POSITION),9)
    const indices=prim.indices===undefined?[0,1,2]:new Uint32Array(buffer,view(prim.indices),3)
    const [a,b,c]=[...indices].map(i=>new T.Vector3().fromArray(pos,i*3))
    assert.equal(b.sub(a).cross(c.sub(a)).z,1)
  }finally{geometry.dispose();material.dispose()}
})

test('every vehicle export excludes the floor shadow and works before its viewer exists',async()=>{
  const mm=values=>values.map(v=>Math.round(v*1000))
  for(const vehicle of Object.keys(models)){
    const thing={vehicle,id:'t1',name:vehicle,x:0,y:0,z:0,yaw:0,turned:0}
    const view=vehicleView(new T.Group(),thing),size=new T.Box3()
    try{
      view.update(thing,0);view.root.updateMatrixWorld(true)
      // Transform individual vertices so rotated wheel bounds are exact.
      const p=new T.Vector3()
      view.root.traverseVisible(mesh=>{
        if(!mesh.isMesh||mesh.userData.thing!==thing.id)return
        const a=mesh.geometry.attributes.position
        for(let i=0;i<a.count;i++)size.expandByPoint(p.fromBufferAttribute(a,i).applyMatrix4(mesh.matrixWorld))
      })
      const wanted=mm(size.getSize(new T.Vector3()).toArray())
      for(const options of [{modelRoot:()=>view.root},{}]){
        const {data}=await exportImported({things:[thing]},'Leo',{name:thing.id},options)
        assert.deepEqual(mm(read(data).size),wanted,vehicle)
      }
    }finally{view.dispose()}
  }
})

test('an assembly exports in metres before its viewer exists',async()=>{
  const thing={v:2,id:'t1',name:'Circuit',x:0,y:0,z:0,yaw:0,done:1,links:[],parts:[{id:'p1',kind:'battery',at:[0,0,0]}]}
  const view=machineView(new T.Group(),thing)
  try{
    const live=await exportImported({things:[thing]},'Leo',{name:thing.id},{modelRoot:()=>view.root})
    const offline=await exportImported({things:[thing]},'Leo',{name:thing.id})
    assert.deepEqual(read(offline.data).size,read(live.data).size)
  }finally{view.dispose()}
})

test('identical normalised meshes can be brought at different measured source sizes',()=>{
  const s=world()
  const first=placeImported(s,'Leo',asset,{place:[-.8,0,.6]})
  assert.equal(first.ok,true,first.text)
  const second=placeImported(s,'Leo',{...asset,name:'Larger triangle',sourceSize:.6},{place:[.1,0,.6]})
  assert.equal(second.ok,true,second.text)
  assert.deepEqual(s.things.map(t=>t.madeSize),[.4,.6])
  const third=useMadeLibrary(s,'Leo','made '+asset.hash.slice(0,12))
  assert.equal(third.ok,true,third.text)
  assert.equal(s.things.at(-1).madeSize,.4)
})

test('a second library import of the same normalized mesh reports the existing entry',()=>{
  const s=world()
  assert.ok(placeImported(s,'Leo',asset,{place:'library'}).ok)
  const result=placeImported(s,'Leo',{...asset,name:'Alias',sourceSize:.6},{place:'library'})
  assert.ok(result.ok,result.text)
  assert.match(result.text,/already.*Triangle|Triangle.*already/i)
  assert.equal(s.madeAssets[asset.hash].name,'Triangle')
})

test('an upgraded imported save can restore and release its mesh without a Linux request',async t=>{
  const s=world(),first=placeImported(s,'Leo',asset,{place:[-.8,0,.6]})
  assert.ok(first.ok,first.text)
  const save=JSON.parse(JSON.stringify(s))
  delete save.pcs;delete save.madeRev
  const restored=upgrade(save),thing=restored.things.find(q=>q.id===first.id)
  assert.deepEqual(thing.made,asset)
  const bytes=new ArrayBuffer(64),v=new DataView(bytes)
  v.setUint32(0,0x45474d31);v.setUint32(4,1,true)
  for(const [i,x,y] of [[0,-.5,-.5],[1,.5,-.5],[2,-.5,.5]]){
    const start=16+i*16
    v.setFloat32(start,x,true);v.setFloat32(start+4,y,true)
  }
  const fetch=t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url,'/made/'+asset.hash)
    return new Response(bytes)
  })
  const scene=new T.Scene(),view=createMadeView({compile(){}},scene,scene,{})
  for(let i=0;i<200;i++){
    const first=view.make(thing),second=view.make(thing)
    await setImmediate()
    const geometry=first.root.children[0].geometry
    assert.equal(second.root.children[0].geometry,geometry)
    let disposed=0
    geometry.addEventListener('dispose',()=>disposed++)
    first.dispose();first.dispose();assert.equal(disposed,0)
    second.dispose();second.dispose();assert.equal(disposed,1)
    assert.equal(scene.children.length,0)
  }
  view.dispose()
  assert.equal(fetch.mock.callCount(),200)
})

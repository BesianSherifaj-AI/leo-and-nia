// Load real GLBs through Three in Node. Only the bitmap and file transports
// are substituted, so this exercises the same palette, morph and LOD code.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {loadHuman} from '../web/human.js'
import {Group,MeshStandardMaterial} from '../web/vendor/three.module.min.js'
import {bodyPose,bodyOf,residentLook,createBodies} from '../web/bodies.js'

import {createWorld,snapPose,enqueue,tick} from '../web/engine.js'
import {createMotion} from '../web/motion.js'
import {createSoft} from '../web/soft.js'
import {clothing,contacts} from './lab/measure.mjs'

const request=globalThis.fetch
globalThis.self=globalThis
globalThis.ProgressEvent??=class{constructor(type,args){Object.assign(this,args)}}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
globalThis.fetch=async r=>{
  const url=new URL(r.url||r)
  if(url.protocol==='blob:')return request(r)
  assert.equal(url.protocol,'file:')
  return new Response(await readFile(url))
}

const fallback={createHead:null,createHair:null,skinMaterial:null}
const find=(b,n)=>b.meshes.find(m=>m.name===n)
test('separate bodies use the archived rig, new cuts and a single palette',async()=>{
  for(const who of ['leo','nia']){
    const a=await loadHuman(who,{},fallback)
    const b=await loadHuman(who,{outfit:'evening'},fallback)
    assert.equal(a.skeleton.bones.length,101)
    assert.equal(new Set(a.meshes.map(m=>m.skeleton)).size,1)
    assert.equal(a.bones.head,a.skeleton.getBoneByName('head'))
    assert.notEqual(a.bones.head,b.bones.head)
    assert.ok(a.shapes.includes('jawOpen')&&a.shapes.includes('viseme_aa'))
    assert.ok(!a.shapes.some(k=>/^(body|outfit)_/.test(k)))
    for(const prefix of ['Near_','Far_']){
      a.setDetail(prefix==='Near_'?'near':'far')
      a.setHead(false)
      assert.ok(find(a,prefix+'Neck').visible)
      assert.ok(!find(a,prefix+'Head').visible)
      assert.ok(a.meshes.every(m=>!m.visible||m.name.startsWith(prefix)))
      for(const role of ['Shirt','Arms','Pants']){
        const m=find(a,prefix+role),n=find(b,prefix+role)
        assert.equal(m.geometry,n.geometry)
        assert.notEqual(m.material,n.material)
        const i=m.morphTargetDictionary.outfit_evening
        assert.equal(m.morphTargetInfluences[i],0)
        assert.equal(n.morphTargetInfluences[i],1)
      }
      a.setHead(true)
    }
    let released=0
    find(a,'Near_Shirt').geometry.addEventListener('dispose',()=>released++)
    a.dispose();a.dispose()
    assert.equal(released,0)
    b.dispose()
    assert.equal(released,1)
  }
})
test('head and hair can arrive separately and own their update and disposal',async()=>{
  const calls=[]
  const part=name=>({meshes:[new Group()],setVisible:v=>calls.push([name,'show',v]),
    setDetail:l=>calls.push([name,l]),dispose:()=>calls.push([name,'drop'])})
  let rig
  const createHead=({skeleton})=>{
    rig=skeleton
    return {...part('head'),faces:[],shapes:['blink'],shape:(k,v)=>calls.push([k,v]),update:info=>calls.push(['head',info.t])}
  }
  const createHair=({head,skeleton})=>{
    assert.equal(head.bone,skeleton.byName.head)
    return {...part('hair'),update:(dt,p,info)=>calls.push(['hair',dt,p.x,info.t])}
  }
  const skinMaterial=({maps,tone})=>new MeshStandardMaterial({...maps,color:tone})
  for(const mode of ['head','hair','both']){
    calls.length=0
    const head=mode!=='hair',hair=mode!=='head'
    const b=await loadHuman('leo',{}, {createHead:head?createHead:null,createHair:hair?createHair:null,skinMaterial})
    assert.equal(!!find(b,'Near_Head'),!head)
    assert.equal(!!find(b,'Near_CollarSkin'),!head)
    assert.equal(!!find(b,'Far_CollarSkin'),!head)
    assert.equal(!!find(b,'Near_HairShort'),!hair)
    b.setHead(false);b.setDetail('far');b.update(.1,{x:3},{t:7});b.shape('blink',2)
    if(head){
      assert.equal(b.skeleton,rig)
      assert.ok(calls.some(c=>c.join()==='blink,1'))
      assert.ok(calls.some(c=>c.join()==='head,7'))
    }
    if(hair)assert.ok(calls.some(c=>c.join()==='hair,0.1,3,7'))
    b.dispose();b.dispose()
    for(const name of ['head','hair'])if(mode==='both'||name===mode){
      assert.ok(calls.some(c=>c.join()===name+',show,false'))
      assert.ok(calls.some(c=>c.join()===name+',far'))
      assert.equal(calls.filter(c=>c.join()===name+',drop').length,1)
    }
  }
})
test('the shared skin factory owns tone and only rebuilds on a skin change',async()=>{
  const tones=[]
  function skinMaterial({role,tone,maps}){
    if(role==='arms')tones.push(tone)
    return new MeshStandardMaterial({...maps,color:0x957359})
  }
  const b=await loadHuman('nia',{skin:'#dab192'},{...fallback,skinMaterial})
  const arm=find(b,'Near_Arms'),first=arm.material
  let freed=0
  first.addEventListener('dispose',()=>freed++)
  assert.equal(first.color.getHex(),0x957359)
  b.setLook({outfit:'sporty'})
  assert.equal(first,arm.material)
  b.setLook({skin:'#9d6f54'})
  assert.notEqual(first,arm.material)
  assert.equal(freed,1)
  assert.deepEqual(tones,['#dab192','#9d6f54'])
  b.dispose()
})
test('portrait keeps the dressed neck through outfit, tint and detail changes',async()=>{
  for(const who of ['nia','leo']){
    const b=await loadHuman(who,{}, {quality:'low',createHair:null})
    const neck=b.head.meshes.find(o=>o.material.name==='Neck')
    const face=b.head.meshes.find(o=>o.material.name==='Head')
    const arm=find(b,'Near_Arms')
    assert.ok(!find(b,'Near_CollarSkin')&&!find(b,'Far_CollarSkin'))
    for(const [outfit,skin] of [['sporty','#5c3626'],['evening','#f6cdbc']]){
      b.setLook({outfit,skin,face:{tone:0}})
      const base=[face,neck,arm].map(o=>o.material.color.clone())
      assert.ok(base[0].equals(base[1]))
      for(const cut of ['sporty','evening']){
        const i=neck.morphTargetDictionary['outfit_'+cut]
        assert.equal(neck.morphTargetInfluences[i],Number(cut===outfit))
      }
      for(const level of ['far','near']){
        b.setDetail(level)
        b.setHead(level==='near')
        b.setLook({face:{tone:.5}})
        assert.ok(neck.visible)
        for(const [i,o] of [face,neck,arm].entries())
          assert.ok(o.material.color.equals(base[i].clone().multiplyScalar(1.165)))
      }
    }
    b.dispose()
  }
})
test('explicit build and working grips survive a change in height',()=>{
  assert.equal(bodyOf('Someone',{body:'woman',style:'short'}),'nia')
  const hand={x:1,y:1,z:2},left={x:-1,y:1,z:2}
  const p={x:0,y:0,z:0,hand,left,held:'box',feet:{}}
  const q=bodyPose(p,.8)
  assert.equal(q.hand,hand)
  assert.equal(q.feet,p.feet)
  assert.equal(q.left.x,-.8)
  assert.equal(p.left.x,-1)
})

test('clearance in a deep squat keeps both planted soles and palm targets',async()=>{
  for(const name of ['Leo','Nia']){
    const who=name.toLowerCase(),s=createWorld(),p=s.people[name],dt=1/60
    for(const [k,q] of Object.entries(s.people))if(k!==name)q.away=true
    Object.assign(p,{x:0,z:2,yaw:0})
    snapPose(s,name)
    const stub=()=>({meshes:[],shapes:[]})
    const b=await loadHuman(who,{},{createHair:stub,createHead:stub,skinMaterial:null})
    const motion=createMotion(b),soft=createSoft(b,{firm:who==='leo'}),probe=contacts(b)
    enqueue(s,name,[{op:'crouch',amount:.62}])
    for(let i=0;i<60;i++){
      tick(s,dt)
      const info={t:s.time,dt,alive:true,s,name}
      motion.update(p,info)
      soft.update(dt,p,info)
      b.root.updateMatrixWorld(true)
      probe.sample(p,s.time)
    }
    const {max,samples}=probe.result()
    assert.ok(samples.palm&&samples.sole&&max.palm.mm<15&&max.sole.mm<10)
    assert.ok(p.crouch>.5)
    assert.equal(clothing(b).pairs,0)
    b.dispose()
  }
})

test('twenty residents share assets, keep independent looks, and switch LOD together',async()=>{
  const scene=new Group(),crowd=createBodies(scene)
  const s=createWorld(),p=s.people.Leo
  snapPose(s,'Leo')
  const names=Array.from({length:20},(_,i)=>'Resident'+i)
  const avatars=names.map(()=>({root:new Group(),size:1}))
  const camera=new Group()
  const looks=names.map((n,i)=>({body:i%2?'man':'woman',outfit:['casual','sporty','evening'][i%3]}))
  assert.equal(new Set(names.map(n=>residentLook(n,{}).face.join())).size,20)
  assert.deepEqual(residentLook('A',{}),residentLook('A',{}))
  await Promise.all(names.map((n,i)=>crowd.wear(n,looks[i])))
  assert.equal(scene.children.length,20)
  const assets=new Set(),palettes=new Set()
  for(const [i,name] of names.entries()){
    const avatar=avatars[i]
    crowd.update(name,p,avatar,{on:true,t:0,dt:1/60,alive:false,s})
    assert.ok(crowd.ready(name))
    const root=scene.children.find(o=>o.userData.name===name)
    camera.position.copy(root.position)
    crowd.view(name,avatar,camera,{head:true,many:20})
    const far=root.getObjectByName('Far_Shirt'),near=root.getObjectByName('Near_Shirt')
    assert.ok(far.visible&&!near.visible)
    assets.add(far.geometry);palettes.add(far.skeleton)
    crowd.view(name,avatar,camera,{head:false,many:2})
    assert.ok(near.visible&&!far.visible)
    camera.position.z+=9
    crowd.view(name,avatar,camera,{head:true,many:2})
    assert.ok(far.visible&&!near.visible)
  }
  assert.equal(assets.size,2)
  assert.equal(palettes.size,20)
  crowd.dispose()
  assert.equal(scene.children.length,0)
})

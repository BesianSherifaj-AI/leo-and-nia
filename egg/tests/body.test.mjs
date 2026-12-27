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
import * as engine from '../web/engine.js'
import setup from './lab/outfit-review.mjs'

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
test('desk and piano contacts use the actual fingertip markers on both fitted rigs',async()=>{
  for(const name of ['Leo','Nia']){
    const b=await loadHuman(name.toLowerCase(),{},{createHair:null})
    try{
      const motion=createMotion(b)
      for(const fit of ['typing','mouse','key','typing&standing','mouse&standing','key&standing','piano']){
        const s=createWorld(),p=s.people[name],report={}
        const query=new URLSearchParams('who='+name+'&fit='+fit)
        setup(s,{query,engine,report})
        const desk=fit!=='piano',standing=query.has('standing')
        assert.equal(p.motor.instrument,!desk?'piano':standing&&!p.action?.standing?'keyboard':'desk')
        if(desk)assert.equal(p.seated==='computer',!standing)
        motion.update(p,{s,name,dt:1/60,t:s.time,alive:true})
        b.root.updateMatrixWorld(true)
        if(standing){
          assert.equal(p.motor.stool,0)
          assert.ok(b.bones.pelvis.getWorldPosition(b.root.position.clone()).y>.87)
          for(const foot of Object.values(p.feet))assert.ok(Math.abs(foot.y)<.002)
        }
        let count=0
        for(const [side,suffix] of [['left','_l'],['right','_r']]){
          const v=b.root.position.clone(),hand=b.bones['hand'+suffix]
          const h=p.motor[side],label=name+' '+fit+' '+side
          assert.ok(v.fromArray(b.marks['palmNormal'+suffix]).transformDirection(hand.matrixWorld).y<-.94,label)
          if(desk)assert.ok(hand.getWorldPosition(v).y<(standing?.840:.827),label+' wrist')
          for(const [digit,pad] of Object.entries(h.pads)){
            const tip=b.bones[digit+'_03'+suffix]
            const mark=b.marks[digit+'Tip'+suffix]
            if(mark)v.fromArray(mark)
            else v.set(0,tip.position.length()*.73,0)
            const error=v.applyMatrix4(tip.matrixWorld).distanceTo(pad)
            assert.ok(error<.002,label+' '+digit+' '+error)
            count++
          }
        }
        assert.equal(count,fit.startsWith('mouse')||!desk?2:1)
      }
    }finally{b.dispose()}
  }
})
test('the live dressed silhouettes keep adult proportions and a soft elbow at rest',async()=>{
  for(const name of ['Leo','Nia']){
    const leo=name==='Leo',s=createWorld(),p=s.people[name],dt=1/60
    for(const [k,q] of Object.entries(s.people))if(k!==name)q.away=true
    Object.assign(p,{x:0,z:2,yaw:0})
    snapPose(s,name)
    const b=await loadHuman(name.toLowerCase(),{},{createHair:null})
    try{
      const motion=createMotion(b),soft=createSoft(b,{firm:leo})
      function frame(){
        tick(s,dt)
        const info={s,name,t:s.time,dt,alive:true}
        motion.update(p,info)
        soft.update(dt,p,info)
        b.root.updateMatrixWorld(true)
        return b.bones.pelvis.getWorldPosition(b.root.position.clone()).y
      }
      for(let i=0;i<63;i++)frame()
      const v=b.root.position.clone()
      function bounds(role,level){
        const m=find(b,'Near_'+role)
        let lo=Infinity,hi=-Infinity
        for(let i=0;i<m.geometry.attributes.position.count;i++){
          m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld)
          if(level&&Math.abs(v.y-level)>.009)continue
          const a=level?v.x:v.y
          lo=Math.min(lo,a);hi=Math.max(hi,a)
        }
        return [lo,hi]
      }
      const crown=bounds('Scalp')[1],chin=bounds('Head')[0]
      assert.ok(Math.abs(crown-(leo?1.80:1.68))<.015,name+' stature '+crown)
      const ratio=crown/(crown-chin)
      assert.ok(Math.abs(ratio-(leo?7.5:7.4))<.22,name+' heads '+ratio)
      const [left,right]=bounds('Shirt',leo?1.13:1.08)
      assert.ok(Math.abs(right-left-(leo?.32:.27))<.021,name+' waist '+(right-left))
      const at=k=>b.bones[k+'_r'].getWorldPosition(v.clone())
      const elbow=at('lowerarm'),lower=at('hand').sub(elbow)
      const degrees=elbow.sub(at('upperarm')).angleTo(lower)*180/Math.PI
      assert.ok(degrees>=10&&degrees<=20,name+' elbow '+degrees)
      for(const op of ['sitdown','getup']){
        const y=frame()
        enqueue(s,name,[{op}])
        const start=frame()
        assert.equal(p.action?.op,op)
        assert.ok(Math.abs(start-y)<.012,name+' hip jump on '+op)
        if(op==='sitdown')for(let i=0;i<60;i++)frame()
      }
    }finally{b.dispose()}
  }
})
test('knit, shorts and independent finger tension survive outfit changes',async()=>{
  for(const who of ['leo','nia']){
    const b=await loadHuman(who,{},{createHair:null})
    try{
      const arm=find(b,'Near_Arms'),knit=find(b,'Near_Shirt'),denim=find(b,'Near_Pants')
      const grip=side=>arm.morphTargetInfluences[arm.morphTargetDictionary['body_grip_'+side]]
      for(const outfit of ['sporty','evening','casual']){
        b.setLook({outfit})
        for(const o of [knit,denim])assert.ok(o.material.roughness>=.85&&o.material.roughness<=.95)
      }
      for(const [mesh,names] of [[knit,['waist','cross_l','reach_l','lift_r']],[arm,['curl_r']],[denim,['raised_l','sit_r']],[find(b,'Near_Legs'),['knee_l']]]){
        for(const k of names)assert.ok(Number.isInteger(mesh.morphTargetDictionary['body_'+k]),k)
      }
      b.root.updateMatrixWorld(true)
      assert.equal(grip('l'),0)
      b.bones.index_02_l.rotateX(1.3)
      b.root.updateMatrixWorld(true)
      assert.ok(grip('l')>.9)
      assert.equal(grip('r'),0)
    }finally{b.dispose()}
  }
})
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
      if(neck.morphTargetDictionary?.outfit_sporty!=null){
        for(const cut of ['sporty','evening']){
          const i=neck.morphTargetDictionary['outfit_'+cut]
          assert.equal(neck.morphTargetInfluences[i],Number(cut===outfit))
        }
      }else{
        // The newer portrait ends exactly on the fixed body ring.
        const rim=neck.geometry.attributes.position,shoulders=find(b,'Near_Shoulders').geometry.attributes.position
        const xyz=(a,i)=>[a.getX(i),a.getY(i),a.getZ(i)].join(',')
        const points=new Set(Array.from({length:shoulders.count},(_,i)=>xyz(shoulders,i)))
        for(let i=rim.count-48;i<rim.count;i++)assert.ok(points.has(xyz(rim,i)))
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

test('preparation sees finished materials and keeps the old figure until replacement',async()=>{
  const scene=new Group(),pending=[]
  let unblock,started
  const wait=new Promise(resolve=>{started=resolve})
  const crowd=createBodies(scene,{prepare:root=>{
    pending.push(root)
    const shirt=root.getObjectByName('Near_Shirt')
    assert.match(shirt.material.customProgramCacheKey(),/soft1$/)
    if(pending.length===2){
      started()
      return new Promise(resolve=>{unblock=resolve})
    }
  }})
  await crowd.wear('Fin',{body:'man'})
  assert.equal(scene.children[0],pending[0])
  const swap=crowd.wear('Fin',{body:'woman'})
  await wait
  assert.deepEqual(scene.children,[pending[0]])
  unblock()
  await swap
  assert.deepEqual(scene.children,[pending[1]])
  crowd.dispose()
})

test('one head transform includes eyes and a completed chest replaces the temporary collar',async()=>{
  for(const who of ['nia','leo']){
    let prepared
    const b=await loadHuman(who,{},{
      ...fallback,createHead:()=>({meshes:[],coversChest:true}),
      prepare:async root=>{await Promise.resolve();prepared=root}
    })
    assert.equal(prepared,b.root)
    assert.ok(!find(b,'Near_CollarSkin')&&!find(b,'Far_CollarSkin'))
    const {head,eye_l,eye_r}=b.bones
    const width=eye_l.getWorldPosition(head.position.clone()).distanceTo(eye_r.getWorldPosition(head.position.clone()))
    assert.ok(Math.abs(width/eye_l.position.distanceTo(eye_r.position)-b.skeleton.headScale)<1e-4)
    assert.ok(head.scale.x>1&&head.scale.x===head.scale.y&&head.scale.y===head.scale.z)
    b.dispose()
  }
})

test('reclining keeps the exposed knees apart with the feet at the engine targets',async()=>{
  for(const name of ['Leo','Nia']){
    const s=createWorld(),p=s.people[name],dt=1/60
    for(const [k,q] of Object.entries(s.people))if(k!==name)q.away=true
    Object.assign(p,{x:0,z:2,yaw:0})
    snapPose(s,name)
    const b=await loadHuman(name.toLowerCase(),{},fallback)
    const motion=createMotion(b),soft=createSoft(b,{firm:name==='Leo'})
    enqueue(s,name,[{op:'sitdown'},{op:'lie'}])
    for(let i=0;i<170;i++){
      tick(s,dt)
      const info={t:s.time,dt,alive:true,s,name}
      motion.update(p,info);soft.update(dt,p,info)
      b.root.updateMatrixWorld(true)
    }
    assert.ok(p.recline>=.99)
    const legs=find(b,'Near_Legs'),pos=legs.geometry.attributes.position
    const v=b.root.position.clone()
    let left=-Infinity,right=Infinity
    for(let i=0;i<pos.count;i++){
      if(Math.abs(pos.getY(i)-.504)>.025)continue
      legs.getVertexPosition(i,v).applyMatrix4(legs.matrixWorld)
      if(pos.getX(i)>0)left=Math.max(left,v.x)
      else right=Math.min(right,v.x)
    }
    assert.ok(Number.isFinite(right-left)&&right-left>.005)
    for(const [side,k] of [['left','l'],['right','r']]){
      const foot=p.feet[side]
      b.bones['foot_'+k].localToWorld(v.fromArray(b.marks['sole_'+k]))
      assert.ok(v.distanceTo(foot)<.01)
    }
    b.dispose()
  }
})

test('the portrait tone follows both levels of detail through a look change',async()=>{
  const b=await loadHuman('nia')
  for(const next of [{face:{tone:-.23}},{skin:'#ceb089',face:{tone:.2}}]){
    b.setLook(next)
    const near=find(b,'Near_Arms').material,far=find(b,'Far_Arms').material
    assert.ok(near.color.equals(far.color))
  }
  b.dispose()
})

test('locked sports layers have three tiers and all 60 muscle fields',async()=>{
  for(const who of ['leo','nia']){
    const b=await loadHuman(who,{},fallback)
    try{
      assert.equal(b.muscles.names.length,30)
      const peaks=new Float32Array(60)
      for(const part of ['Arms','Legs','Pants','Shirt','Shoulders']){
        const g=find(b,'Near_'+part).geometry
        for(const slot of ['a','b']){
          const a=g.getAttribute('_muscle'+slot),n=g.getAttribute('_fiber'+slot)
          assert.equal(a.itemSize,4)
          assert.equal(n.count,g.getAttribute('position').count)
          for(let i=0;i<a.count;i++){
            const k=a.getW(i)
            assert.ok(Number.isInteger(k)&&k>=0&&k<60)
            const displacement=Math.hypot(a.getX(i),a.getY(i),a.getZ(i))
            assert.ok(displacement<.015)
            peaks[k]=Math.max(peaks[k],displacement)
          }
        }
      }
      assert.ok(peaks.every(p=>p>.0001),who+' unused control '+peaks.findIndex(p=>p<=.0001))
      for(const tier of ['Near','Mid','Far','Near']){
        b.setDetail(tier.toLowerCase())
        for(const part of ['Arms','Legs','Pants','Shirt','Shoulders']){
          for(const other of ['Near','Mid','Far'])
            assert.equal(find(b,other+'_'+part).visible,tier===other,who+' '+tier+' '+other+' '+part)
        }
      }
    }finally{b.dispose()}
  }
})

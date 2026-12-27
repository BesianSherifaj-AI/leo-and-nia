// Load real GLBs through Three in Node. Only the bitmap and file transports
// are substituted, so this exercises the same palette, morph and LOD code.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {loadHuman} from '../web/human.js'
import {Group,MeshStandardMaterial,Vector3} from '../web/vendor/three.module.min.js'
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
function checkEyes(b,globes=true){
  const {head,eye_l,eye_r}=b.bones
  const bind=bone=>new Vector3().setFromMatrixPosition(
    b.skeleton.boneInverses[b.skeleton.bones.indexOf(bone)].clone().invert())
  const width=eye_l.getWorldPosition(new Vector3()).distanceTo(eye_r.getWorldPosition(new Vector3()))
  assert.ok(Math.abs(width-bind(eye_l).distanceTo(bind(eye_r)))<1e-6,b.who+' eye separation '+width)
  assert.ok(Math.abs(width/eye_l.position.distanceTo(eye_r.position)-b.skeleton.headScale)<1e-4)
  assert.deepEqual(head.scale.toArray(),[1,1,1])
  assert.equal(b.skeleton.headDrop,0)
  // The visible globe turns around its joint and stays behind the lids. A bind
  // taken from the body once pushed Nia's eyes 5 mm out of their sockets.
  const v=new Vector3()
  for(const eye of globes?[eye_l,eye_r]:[]){
    const c=eye.getWorldPosition(new Vector3()),lo=new Vector3(1,1,1).multiplyScalar(1e3),hi=lo.clone().negate()
    for(const m of b.head.meshes.filter(m=>m.material.name==='Eye'&&!m.userData.far)){
      for(let i=0;i<m.geometry.attributes.position.count;i++){
        m.getVertexPosition(i,v).applyMatrix4(m.matrixWorld)
        if(v.distanceTo(c)<.03){lo.min(v);hi.max(v)}
      }
    }
    const off=lo.add(hi).multiplyScalar(.5).distanceTo(c)
    assert.ok(off<.0006,b.who+' eye globe is '+(off*1e3).toFixed(2)+' mm from its joint')
  }
}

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
        const info={s,name,dt:1/60,t:s.time,alive:true}
        motion.update(p,info)
        b.update(info.dt,p,info)
        b.root.updateMatrixWorld(true)
        if(standing){
          assert.equal(p.motor.stool,0)
          const y=b.bones.pelvis.getWorldPosition(b.root.position.clone()).y
          assert.ok(Math.abs(y-b.rest.pelvis.at.y)<.02,name+' standing hip '+y)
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
            assert.ok(mark,label+' missing '+digit+' tip')
            v.fromArray(mark)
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
        b.update(dt,p,info)
        b.root.updateMatrixWorld(true)
        return b.bones.pelvis.getWorldPosition(b.root.position.clone()).y
      }
      for(let i=0;i<63;i++)frame()
      const v=b.root.position.clone()
      function bounds(role,level){
        const m=find(b,'Near_'+role)
        let lo=Infinity,hi=-Infinity
        const pos=m.geometry.attributes.position
        for(let i=0;i<pos.count;i++){
          // The portrait maker measures the chin on the central, forward
          // part of the jaw. The underside runs lower where it meets the neck.
          if(role==='Head'&&(pos.getZ(i)<=.110||Math.abs(pos.getX(i))>=.020))continue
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
      assert.ok(Math.abs(ratio-(leo?7.5:7.3))<.22,name+' heads '+ratio)
      const [left,right]=bounds('Shirt',leo?1.13:1.08)
      assert.ok(Math.abs(right-left-(leo?.30:.24))<.021,name+' waist '+(right-left))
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
      const arm=find(b,'Near_Arms'),knit=find(b,'Near_Shirt')
      const grip=side=>arm.morphTargetInfluences[arm.morphTargetDictionary['body_grip_'+side]]
      const shirt=new Set(),shorts=new Set()
      for(const outfit of ['sporty','evening','casual']){
        b.setLook({outfit})
        const m=knit.material
        assert.ok(m.roughness>=.85&&m.roughness<=.95)
        shirt.add(m.color.getHex())
        shorts.add(m.userData.shorts.value.getHex())
      }
      assert.equal(shirt.size,3)
      assert.equal(shorts.size,3)
      for(const [mesh,names] of [[knit,['waist','cross_l','reach_l','lift_r','raised_l','sit_r']],[arm,['curl_r','knee_l','grip_l','grip_r']]]){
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
test('separate bodies retain the archived hierarchy and share one palette per bind space',async()=>{
  for(const who of ['leo','nia']){
    const a=await loadHuman(who,{},fallback)
    const b=await loadHuman(who,{outfit:'evening'},fallback)
    assert.equal(a.skeleton.bones.length,101)
    const glb=await readFile(new URL('../web/models/'+who+'.glb',import.meta.url))
    const {nodes,skins}=JSON.parse(glb.toString('utf8',20,20+glb.readUInt32LE(12)))
    const joints=skins[0].joints,parents=new Map()
    for(const i of joints)for(const j of nodes[i].children||[])parents.set(j,nodes[i].name)
    assert.deepEqual(a.skeleton.bones.map(o=>o.name),joints.map(i=>nodes[i].name))
    for(const i of joints)if(parents.has(i))assert.equal(a.bones[nodes[i].name].parent.name,parents.get(i))
    for(const suffix of ['_l','_r']){
      for(const key of ['palm','palmNormal','sole','ball','toe','heel','thumbTip','indexTip','middleTip','ringTip','pinkyTip']){
        const mark=a.marks[key+suffix]
        assert.ok(mark?.length===3&&mark.every(Number.isFinite),key+suffix)
      }
      assert.ok(a.marks['eye'+suffix]>0)
      for(const key of ['sole','ball','heel','toe']){
        const bone=a.bones[(['sole','heel'].includes(key)?'foot':'ball')+suffix]
        const p=bone.localToWorld(new Vector3().fromArray(a.marks[key+suffix]))
        assert.ok(Math.abs(p.y)<1e-6,key+suffix+' rest height '+p.y)
      }
    }
    // The original head and hair require a separate inverse bind transform.
    const portrait=find(a,'Near_Head').skeleton
    assert.notEqual(portrait,a.skeleton)
    assert.ok(portrait.bones.every((o,i)=>o===a.skeleton.bones[i]))
    for(const m of a.meshes)assert.ok(m.skeleton===(/_(Arms|Shirt)$/.test(m.name)?a.skeleton:portrait),m.name)
    assert.equal(a.bones.head,a.skeleton.getBoneByName('head'))
    assert.notEqual(a.bones.head,b.bones.head)
    assert.ok(a.shapes.includes('jawOpen')&&a.shapes.includes('viseme_aa'))
    assert.ok(!a.shapes.some(k=>/^(body|outfit)_/.test(k)))
    for(const prefix of ['Near_','Mid_','Far_']){
      a.setDetail(prefix.slice(0,-1).toLowerCase())
      a.setHead(false)
      const headPrefix=prefix==='Mid_'?'Near_':prefix
      assert.ok(find(a,headPrefix+'Neck').visible)
      assert.ok(!find(a,headPrefix+'Head').visible)
      assert.ok(a.meshes.every(m=>!m.visible||m.name.startsWith(m.skeleton===portrait?headPrefix:prefix)))
      for(const role of ['Shirt','Arms']){
        const m=find(a,prefix+role),n=find(b,prefix+role)
        assert.equal(m.geometry,n.geometry)
        assert.notEqual(m.material,n.material)
        if(role==='Shirt'){
          assert.ok(!m.material.color.equals(n.material.color))
          assert.ok(!m.material.userData.shorts.value.equals(n.material.userData.shorts.value))
        }else assert.ok(m.material.color.equals(n.material.color))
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
    for(const prefix of ['Near_','Far_']){
      assert.equal(!!find(b,prefix+'Neck'),!head)
      assert.ok(!find(b,prefix+'CollarSkin'))
    }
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
function neckPairs(b,neck,arm){
  const {portraitScale,portraitOffset}=b.model.userData.fit
  const rim=neck.geometry.attributes.position,skin=arm.geometry.attributes.position
  const v=new Vector3(),offset=new Vector3().fromArray(portraitOffset)
  const key=()=>v.toArray().map(Math.fround).join(',')
  const ring=new Map()
  for(let i=rim.count-48;i<rim.count;i++){
    v.fromBufferAttribute(rim,i).multiplyScalar(portraitScale).add(offset)
    ring.set(key(),i)
  }
  assert.equal(ring.size,48)
  const pairs=[]
  for(let j=0;j<skin.count;j++){
    v.fromBufferAttribute(skin,j)
    const i=ring.get(key())
    if(i!=null)pairs.push([i,j])
  }
  assert.equal(new Set(pairs.map(([i])=>i)).size,48,arm.name+' neck samples')
  return pairs
}
test('portrait keeps the dressed neck through outfit, tint and detail changes',async()=>{
  for(const who of ['nia','leo']){
    const b=await loadHuman(who,{}, {quality:'low',createHair:null})
    checkEyes(b)
    const neck=b.head.meshes.find(o=>o.material.name==='Neck')
    const face=b.head.meshes.find(o=>o.material.name==='Head')
    const tiers=['Near','Mid','Far'].map(tier=>{
      const arm=find(b,tier+'_Arms')
      return {arm,pairs:neckPairs(b,neck,arm),level:tier.toLowerCase()}
    })
    assert.ok(!find(b,'Near_CollarSkin')&&!find(b,'Far_CollarSkin'))
    for(const [outfit,skin] of [['sporty','#5c3626'],['evening','#f6cdbc']]){
      b.setLook({outfit,skin,face:{tone:0}})
      const surfaces=[face,neck,...tiers.map(t=>t.arm)]
      const base=surfaces.map(o=>o.material.color.clone())
      assert.ok(base[0].equals(base[1]))
      // The body now meets a fixed 48-point ring above any clothing.
      // No outfit can pull that ring away from the shoulders.
      if(neck.morphTargetDictionary)assert.ok(!Object.keys(neck.morphTargetDictionary).some(k=>k.startsWith('outfit_')))
      for(const delta of neck.geometry.morphAttributes.position||[])
        assert.ok(delta.array.subarray(-48*3).every(x=>x===0))
      b.bones.neck_01.rotateX(outfit==='sporty'?.27:-.48)
      b.root.updateMatrixWorld(true)
      const u=new Vector3(),v=new Vector3()
      for(const {arm,pairs,level} of tiers){
        b.setDetail(level)
        b.setHead(level==='near')
        b.setLook({face:{tone:.5}})
        assert.ok(neck.visible&&arm.visible)
        for(const [i,j] of pairs){
          neck.getVertexPosition(i,u).applyMatrix4(neck.matrixWorld)
          arm.getVertexPosition(j,v).applyMatrix4(arm.matrixWorld)
          assert.ok(u.distanceTo(v)<1e-6,who+' '+level+' neck gap '+u.distanceTo(v))
        }
        for(const [i,o] of surfaces.entries())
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
      b.update(dt,p,info)
      b.root.updateMatrixWorld(true)
      probe.sample(p,s.time)
    }
    const {max,samples}=probe.result()
    assert.ok(samples.palm&&samples.sole&&max.palm.mm<15&&max.sole.mm<10)
    assert.ok(p.crouch>.5)
    const crossed=clothing(b)
    assert.equal(crossed.pairs,0,name+' '+JSON.stringify(crossed))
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

test('a custom head inherits fitted eye spacing without a temporary collar',async()=>{
  for(const who of ['nia','leo']){
    let prepared
    const b=await loadHuman(who,{},{
      ...fallback,createHead:()=>({meshes:[],coversChest:true}),
      prepare:async root=>{await Promise.resolve();prepared=root}
    })
    assert.equal(prepared,b.root)
    assert.ok(!find(b,'Near_CollarSkin')&&!find(b,'Far_CollarSkin'))
    checkEyes(b,false)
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
      motion.update(p,info);soft.update(dt,p,info);b.update(dt,p,info)
      b.root.updateMatrixWorld(true)
    }
    assert.ok(p.recline>=.99)
    const legs=find(b,'Near_Arms'),pos=legs.geometry.attributes.position
    const v=b.root.position.clone()
    let left=-Infinity,right=Infinity
    for(let i=0;i<pos.count;i++){
      const side=pos.getX(i)>0?'l':'r'
      if(Math.abs(pos.getY(i)-b.rest['calf_'+side].at.y)>.025)continue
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

test('the portrait tone follows all levels of detail through a look change',async()=>{
  const b=await loadHuman('nia')
  for(const next of [{face:{tone:-.23}},{skin:'#ceb089',face:{tone:.2}}]){
    b.setLook(next)
    const near=find(b,'Near_Arms').material
    for(const level of ['Mid','Far'])assert.ok(near.color.equals(find(b,level+'_Arms').material.color))
  }
  b.dispose()
})

test('locked sports layers have three tiers and all 60 muscle fields',async()=>{
  for(const who of ['leo','nia']){
    const b=await loadHuman(who,{},fallback)
    try{
      assert.equal(b.muscles.names.length,30)
      const peaks=new Float32Array(60)
      for(const part of ['Arms','Shirt']){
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
      for(const [tier,count] of [['Near',45000],['Mid',18000],['Far',6000]]){
        const arm=find(b,tier+'_Arms'),shirt=find(b,tier+'_Shirt')
        assert.ok(arm.isSkinnedMesh&&shirt.isSkinnedMesh)
        assert.deepEqual(b.meshes.filter(m=>m.skeleton===b.skeleton&&m.name.startsWith(tier+'_'))
          .map(m=>m.name).sort(),[tier+'_Arms',tier+'_Shirt'])
        assert.equal((arm.geometry.index.count+shirt.geometry.index.count)/3,count)
        assert.ok(!shirt.material.transparent&&shirt.material.opacity===1)
        const {index,attributes:{position,_shorts:mask}}=shirt.geometry
        assert.equal(mask.itemSize,1)
        assert.equal(mask.count,position.count)
        const seen=new Set()
        for(let i=0;i<index.count;i+=3){
          const value=mask.getX(index.getX(i))
          seen.add(value)
          assert.equal(mask.getX(index.getX(i+1)),value)
          assert.equal(mask.getX(index.getX(i+2)),value)
        }
        assert.deepEqual(seen,new Set([0,1]))
      }
      for(const tier of ['Near','Mid','Far','Near']){
        b.setDetail(tier.toLowerCase())
        for(const part of ['Arms','Shirt']){
          for(const other of ['Near','Mid','Far'])
            assert.equal(find(b,other+'_'+part).visible,tier===other,who+' '+tier+' '+other+' '+part)
        }
      }
    }finally{b.dispose()}
  }
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Group,Bone,Vector3,Quaternion,Euler,Ray,ShaderLib} from '../web/vendor/three.module.min.js'
import {GLTFLoader} from '../web/vendor/GLTFLoader.js'
import {createSoft} from '../web/soft.js'

const vec=()=>new Vector3(),mm=x=>(1000*x).toFixed(3),rates=[30,60,90,120,144]
const folder=process.env.SOFT_MODELS||new URL('../web/models/',import.meta.url)
async function rig(who){
  const data=readFileSync(typeof folder==='string'?folder+'/'+who+'.glb':new URL(who+'.glb',folder))
  // Keep the real skin, inverse binds and hierarchy, omit browser image decoding.
  const bytes=data.readUInt32LE(12),json=JSON.parse(data.subarray(20,20+bytes))
  if(json.materials){
    json.materials=json.materials.map(({name})=>({name}))
    data.fill(32,20,20+bytes)
    data.write(JSON.stringify(json),20,bytes,'utf8')
  }
  const {scene}=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'')
  const root=new Group(),bones={},rest={},meshes=[]
  scene.rotation.y=Math.PI
  root.add(scene)
  root.updateMatrixWorld(true)
  root.traverse(b=>{
    if(b.isBone){
      bones[b.name]=b
      rest[b.name]={p:b.position.clone(),q:b.quaternion.clone(),at:b.getWorldPosition(vec())}
    }
    if(b.isSkinnedMesh)meshes.push(b)
  })
  return {root,bones,rest,meshes}
}
const bodies=await Promise.all(['leo','nia'].map(rig))
function start(body,firm){
  const {root,bones,rest}=body
  root.position.set(0,0,0)
  root.rotation.set(0,0,0)
  root.scale.setScalar(1)
  for(const [name,b] of Object.entries(bones)){
    b.position.copy(rest[name].p)
    b.quaternion.copy(rest[name].q)
    b.scale.setScalar(1)
  }
  root.updateMatrixWorld(true)
  return createSoft(body,{firm})
}
function helpers(body){return Object.values(body.bones).filter(b=>/^soft_/.test(b.name))}
function state(body){
  return Object.values(body.bones).filter(b=>/^(soft_|hair_)/.test(b.name))
    .flatMap(b=>[...b.position,...b.quaternion,...b.scale])
}
function distance(a,b){return Math.max(...a.map((p,i)=>p.distanceTo(b[i])))}
function replay(body,firm,hz){
  const {root,bones}=body,soft=start(body,firm),dt=1/hz,list=helpers(body)
  const p={motor:{right:{},left:{}},feet:{right:{support:.8},left:{support:.2}}}
  const positions=()=>list.map(b=>b.position.clone())
  for(let i=0;i<hz;i++)soft.update(dt,p)
  const rest=positions(),frames=[]
  let peak=0,scaleError=0,arm=0,thigh=0
  for(let i=1;i<=5*hz;i++){
    const t=i/hz,x=Math.min(t,1),a=Math.min(1,Math.max(0,t-1)),load=t>=2&&t<3
    root.position.x=.09*(1-Math.cos(2*Math.PI*x))
    root.position.z=.025*(1-Math.cos(4*Math.PI*x))
    root.rotation.z=.55*(1-Math.cos(2*Math.PI*a))
    p.motor.landing=i===2*hz?2.6:0
    p.motor.right={load:load?2.8:0,effort:load?.85:0}
    p.crouch=load?.28:0
    soft.update(dt,p,{alive:true})
    for(const b of list){
      const {x,y,z}=b.scale
      scaleError=Math.max(scaleError,Math.abs(x*y*z-1))
      assert.ok(Number.isFinite(b.position.lengthSq()+b.quaternion.lengthSq()+x*y*z))
    }
    if(i*144%hz===0)frames[i*144/hz]=positions()
    if(t<1)peak=Math.max(peak,distance(positions(),rest))
    if(t>2.5&&t<3){
      arm=Math.max(...bones.soft_upperarm_r.scale)-Math.max(...bones.soft_upperarm_l.scale)
      thigh=Math.max(...bones.soft_thigh_r.scale)-Math.max(...bones.soft_thigh_l.scale)
    }
  }
  assert.ok(arm>.025&&thigh>.015,'loaded arm and supporting thigh tighten independently')
  assert.ok(scaleError<.001&&peak>.0004)
  const residual=distance(rest,positions())
  assert.ok(residual<.0001,'2 s rest residual '+mm(residual)+' mm')
  return {frames,residual,peak,scaleError}
}
for(const [i,body] of bodies.entries())test((i?'Nia':'Leo')+' acceleration, rotation, impact, flex and rest at '+rates+' Hz',()=>{
  const ref=replay(body,!i,144)
  let error=0
  for(const hz of rates.slice(0,-1)){
    const trial=replay(body,!i,hz)
    trial.frames.forEach((frame,j)=>{error=Math.max(error,distance(frame,ref.frames[j]))})
  }
  console.log('common-time max',mm(error),'mm, 144 Hz peak',mm(ref.peak),'mm, rest',mm(ref.residual),'mm, volume error',ref.scaleError)
  assert.ok(error<=.001)
})

function impulse(body,firm,hz,source){
  const dt=1/hz,soft=start(body,firm),b=body.bones.soft_calf_l
  const p={motor:{}}
  for(let i=0;i<hz;i++)soft.update(dt,p)
  const rest=b.position.clone()
  if(source==='fall')soft.update(dt,{air:true,vy:-2.4})
  let peak=0,settle=0
  const samples=[]
  for(let i=0;i<=hz;i++){
    p.motor.landing=source==='pulse'&&i===0||source==='held'?2.4:0
    soft.update(dt,p)
    const d=rest.distanceTo(b.position)
    peak=Math.max(peak,d)
    if(d>.0001)settle=i/hz
    samples.push(b.position.clone())
    if(!firm){
      const w=2*Math.PI*10.5,t=i/hz
      const sag=9.81/(w*w+30.35**2),swing=.21*2.4*Math.exp(-30.35*t)*Math.sin(w*t)/w
      const expected=Math.abs(Math.min(.005,sag+swing)-sag)
      assert.ok(Math.abs(d-expected)<1e-7,'calibrated calf impulse '+[d,expected,hz,i])
    }
  }
  return {samples,peak,settle}
}
test('calf follows damped frequency and amplitude decay, landing once, with missed snapshot fallback',()=>{
  for(const hz of rates){
    const soft=impulse(bodies[1],false,hz,'pulse'),firm=impulse(bodies[1],true,hz,'pulse')
    for(const source of ['held','fall'])assert.ok(distance(soft.samples,impulse(bodies[1],false,hz,source).samples)<1e-9)
    assert.ok(firm.peak<soft.peak&&firm.settle<soft.settle,JSON.stringify({hz,firm:firm.peak,soft:soft.peak,settle:[firm.settle,soft.settle]}))
    if(hz===144)console.log('144 Hz calf peak mm / last >0.1 mm ms',...[soft,firm].map(v=>mm(v.peak)+' / '+Math.round(v.settle*1000)))
  }
})

test('gravity follows the parent, zero dt and pause freeze, no kick from teleport, resize or frame gap',()=>{
  const body=bodies[1],soft=start(body,false),dt=1/60
  for(let i=0;i<60;i++)soft.update(dt)
  const before=state(body),primary=Object.values(body.bones).filter(b=>!(/^(soft_|hair_)/.test(b.name)))
  const pose=()=>primary.flatMap(b=>[...b.position,...b.quaternion,...b.scale]),untouched=pose()
  body.root.position.x+=9
  soft.update(0,{crouch:.3})
  soft.update(dt,{crouch:.3},{alive:false})
  assert.deepEqual(state(body),before)
  for(const frame of [dt,dt,.2,dt]){
    soft.update(frame)
    assert.ok(state(body).every((v,i)=>Math.abs(v-before[i])<1e-9))
  }
  body.root.scale.setScalar(1.25)
  body.root.rotation.z=Math.PI/2
  for(let i=0;i<120;i++)soft.update(dt)
  const {soft_calf_l:b}=body.bones
  const offset=b.position.clone().applyMatrix4(b.parent.matrixWorld).sub(body.rest[b.name].p.clone().applyMatrix4(b.parent.matrixWorld))
  assert.ok(offset.distanceTo(vec().set(0,-9.81/((Math.PI*21)**2+30.35**2),0))<1e-8)
  assert.deepEqual(pose(),untouched)
})

test('quiet breathing comes from the spine, left arm loading and elbow work stay local',()=>{
  const body=bodies[1],{bones,rest}=body,dt=1/120,soft=start(body,false)
  soft.update(dt)
  const chest=bones.soft_chest_l,baseline=chest.position.clone(),spine=bones.spine_03
  let peak=0
  for(let i=0;i<600;i++){
    const volume=Math.sin(1.42*i*dt)
    spine.position.copy(rest.spine_03.p).multiplyScalar(1+.009*volume)
    spine.quaternion.copy(rest.spine_03.q)
    spine.rotateX(.012*volume)
    soft.update(dt)
    peak=Math.max(peak,chest.position.distanceTo(baseline))
  }
  assert.ok(peak>0&&peak<.0001,'no visible secondary jitter from tidal breathing')
  const left=bones.soft_upperarm_l,right=bones.soft_upperarm_r
  const held=right.scale.clone(),relaxed=Math.max(...left.scale)
  const forearm=bones.lowerarm_l
  const hand=bones.hand_l.position.clone().normalize(),elbow=forearm.position.clone().normalize()
  forearm.quaternion.setFromUnitVectors(hand,elbow.applyAxisAngle(vec().set(1,0,0),1.95))
  for(let i=0;i<120;i++)soft.update(dt)
  const flexed=Math.max(...left.scale)
  for(let i=0;i<120;i++)soft.update(dt,{motor:{left:{load:2.8}}})
  assert.ok(flexed>relaxed&&Math.max(...left.scale)>flexed)
  assert.ok(right.scale.distanceTo(held)<1e-9)
  const stopped=chest.position.clone()
  for(let i=0;i<120;i++)soft.update(dt,{face:{breath:false}})
  assert.ok(chest.position.distanceTo(stopped)<1e-9)
})

test('push-off loads only the supporting calf and thigh, and releases in flight or on a seat',()=>{
  const body=bodies[1],soft=start(body,false),{bones}=body
  const p={motor:{drive:.8},feet:{right:{support:1,roll:-.32},left:{support:0}}}
  const settle=()=>{for(let i=0;i<90;i++)soft.update(1/60,p)}
  for(const mode of ['air','seatContact','ground','ride']){
    settle()
    for(const part of ['calf','thigh']){
      const a=bones['soft_'+part+'_r'].scale,b=bones['soft_'+part+'_l'].scale
      assert.ok(Math.max(...a)>1.01&&Math.abs(a.x*a.y*a.z-1)<1e-9)
      assert.deepEqual(b.toArray(),[1,1,1])
    }
    p[mode]=true
    settle()
    for(const part of ['calf','thigh'])assert.ok(Math.max(...bones['soft_'+part+'_r'].scale)<1.000001)
    delete p[mode]
  }
  p.feet.left.support=1
  p.motor={left:{legEffort:.8},right:{legEffort:.1}}
  settle()
  assert.ok(Math.max(...bones.soft_thigh_l.scale)>Math.max(...bones.soft_thigh_r.scale)+.02)
})

function layers(body){
  const results=[]
  for(const m of body.meshes){
    const weight=m.geometry.getAttribute('softWeight')
    if(!weight)continue
    const shader={vertexShader:ShaderLib.physical.vertexShader,uniforms:{}}
    m.material.onBeforeCompile(shader)
    const {vertexShader:src}=shader
    const deform=src.indexOf('transformed += softWeight')
    assert.ok(deform>src.indexOf('#include <morphtarget_vertex>')&&deform<src.indexOf('#include <skinning_vertex>'))
    assert.equal(src.match(/attribute vec2 softWeight/g).length,1,'one hook per material')
    results.push({m,weight,offsets:shader.uniforms.softOffset.value})
  }
  return results
}
test('cheeks, outer hips and hem lag independently without copying geometry or overwriting a face',()=>{
  for(const [id,body] of bodies.entries()){
    const geometry=body.meshes.map(m=>m.geometry)
    const pants=body.meshes.find(m=>m.name==='Near_Pants')
    const seam=pants.geometry.attributes.position
    let seamTop=0
    start(body,!id)
    for(let i=0;i<seam.count;i++)seamTop=Math.max(seamTop,vec().fromBufferAttribute(seam,i).applyMatrix4(pants.matrixWorld).y)
    const surfaces=layers(body)
    assert.equal(surfaces.length,3)
    const head=surfaces.find(({m})=>m.material.name==='Head').m
    const morphs=[]
    for(const {m} of surfaces){
      if(!m.morphTargetDictionary)continue
      const weights=m.morphTargetInfluences,original=weights.slice()
      for(const name of ['mouthSmileLeft','outfit_sporty','body_waist','body_sit_r']){
        const index=m.morphTargetDictionary[name]
        if(index!=null)weights[index]=.73
      }
      morphs.push({weights,original,expected:weights.slice()})
    }
    let bytes=0
    for(const {m,weight} of surfaces){
      bytes+=weight.array.byteLength
      let l=0,r=0
      for(let i=0;i<weight.count;i++){
        const a=weight.getX(i),b=weight.getY(i)
        assert.ok(a+b<=1)
        if(!a&&!b)continue
        l+=Number(a>0);r+=Number(b>0)
        const v=vec().fromBufferAttribute(m.geometry.attributes.position,i).applyMatrix4(m.matrixWorld)
        if(m===head)assert.ok(Math.abs(v.x)>.030&&v.y<1.58&&v.y>1.53,'eye and lip centres stay fixed')
        else if(m.material.name==='Shirt')assert.ok(v.y>seamTop&&v.y<seamTop+.072,'sewn hem stays on the trousers')
        else assert.ok(Math.abs(v.x)>.12&&v.y<.95&&v.y>.77,'outer hips only')
      }
      assert.ok(l>10&&r>10)
    }
    const offsets=surfaces.flatMap(o=>o.offsets)
    function run(hz){
      const soft=start(body,!id),frames=[]
      for(let i=0;i<=3*hz;i++){
        const t=Math.min(i/hz,1),turn=1-Math.cos(t*2*Math.PI)
        body.root.rotation.y=.4*turn
        body.root.position.x=.16*turn
        soft.update(1/hz)
        if(i*144%hz===0)frames[i*144/hz]=offsets.map(v=>v.clone())
      }
      assert.ok(offsets.every(v=>v.length()<1e-9))
      return frames
    }
    const ref=run(144)
    let error=0
    for(const hz of rates.slice(0,-1))run(hz).forEach((frame,i)=>{error=Math.max(error,distance(frame,ref[i]))})
    const peaks=surfaces.map(({m},j)=>{
      const max=Math.max(...ref.map(frame=>Math.max(frame[2*j].length(),frame[2*j+1].length())))
      assert.ok(max>.0001&&max<={Head:.001801,Shirt:.004501,Pants:.004001}[m.material.name])
      return m.material.name+' '+mm(max)
    })
    assert.ok(error<.001&&bytes<25000)
    for(const {weights,original,expected} of morphs){
      assert.deepEqual(weights,expected,'face, clothing and joint correctives stay independent')
      weights.splice(0,weights.length,...original)
    }
    assert.ok(body.meshes.every((m,i)=>m.geometry===geometry[i]))
    assert.ok(layers(body).every((v,i)=>v.weight===surfaces[i].weight))
    console.log('surface bytes',bytes,'peak offsets mm',peaks.join(', '),'common-time error mm',mm(error))
  }
})

test('authored cheek, hip and cloth joints take precedence over surface offsets',async()=>{
  const body=await rig('nia')
  for(const [part,parent] of [['cheek','head'],['hip','pelvis'],['cloth','spine_01']]){
    for(const side of ['l','r']){
      const b=new Bone()
      b.name='soft_'+part+'_'+side
      body.bones[parent].add(b)
      b.position.set(side==='l'?.05:-.05,.03,0)
      body.bones[b.name]=b
      body.rest[b.name]={p:b.position.clone(),q:b.quaternion.clone(),at:b.getWorldPosition(vec())}
    }
  }
  const soft=start(body,false)
  assert.equal(layers(body).length,0)
  soft.update(1/60)
  const extra=helpers(body).filter(b=>/^soft_(cheek|hip|cloth)_/.test(b.name))
  const before=extra.map(b=>b.position.clone())
  for(let i=0;i<7;i++){
    body.root.position.x=.003*i*i
    soft.update(1/60)
  }
  assert.ok(extra.every((b,i)=>b.position.distanceTo(before[i])>.0001))
})

function synthetic(){
  const root=new Group(),bones={},rest={}
  function add(name,parent,x,y,z){
    const b=bones[name]=new Bone()
    b.name=name
    parent.add(b)
    b.position.set(x,y,z)
    rest[name]={p:b.position.clone(),q:b.quaternion.clone(),at:b.getWorldPosition(vec())}
    return b
  }
  const neck=add('neck_01',root,0,1.45,0),head=add('head',neck,0,.12,0)
  add('upperarm_l',root,-.18,1.39,0)
  add('upperarm_r',root,.18,1.39,0)
  const rootHair=add('hair_back_01',head,0,.06,.096)
  const mid=add('hair_back_02',rootHair,0,-.08,0)
  add('hair_back_03',mid,0,-.08,0)
  return {root,bones,rest}
}
function checkHair(body,firm=false){
  const {root,bones,rest}=body,chain=Object.values(bones).filter(b=>/^hair_/.test(b.name))
  if(!chain.length)return
  let maxError=0,angle=0,clearance=Infinity,scalp=Infinity
  const moved=new Set()
  for(const hz of rates){
    const soft=start(body,firm),dt=1/hz
    const skull=bones.head.worldToLocal(rest.head.at.clone().add(vec().set(0,.05,0)))
    let resting
    for(let i=0;i<3*hz;i++){
      const t=Math.min(1,i*dt)
      bones.head.quaternion.copy(rest.head.q).multiply(new Quaternion().setFromAxisAngle(vec().set(0,1,0),.85*Math.sin(t*Math.PI*2)))
      root.position.z=.085*(1-Math.cos(3*Math.PI*t))
      soft.update(dt)
      root.updateMatrixWorld(true)
      const neck=vec().setFromMatrixPosition(bones.neck_01.matrixWorld)
      const center=skull.clone().applyMatrix4(bones.head.matrixWorld)
      for(const b of chain){
        const point=vec().setFromMatrixPosition(b.matrixWorld)
        const q=b.quaternion,d=point.distanceTo(vec().setFromMatrixPosition(b.parent.matrixWorld))
        maxError=Math.max(maxError,Math.abs(d-rest[b.name].p.length())/Math.max(.001,rest[b.name].p.length()))
        const bend=q.angleTo(rest[b.name].q)
        angle=Math.max(angle,bend)
        if(bend>.005)moved.add(b.name)
        assert.ok(Number.isFinite(q.lengthSq())&&Math.abs(q.lengthSq()-1)<1e-5)
        if(b.parent===bones.head)continue
        scalp=Math.min(scalp,point.distanceTo(center))
        for(const side of ['l','r']){
          const span=vec().setFromMatrixPosition(bones['upperarm_'+side].matrixWorld).sub(neck)
          const offset=point.clone().sub(neck)
          span.multiplyScalar(Math.max(0,Math.min(1,offset.dot(span)/span.lengthSq())))
          clearance=Math.min(clearance,offset.distanceTo(span))
        }
      }
      if(!i)resting=chain.map(b=>b.quaternion.clone())
    }
    assert.ok(chain.every((b,j)=>b.quaternion.angleTo(resting[j])<.0001),'hair settles after 2 s')
  }
  console.log(chain.length,'hair joints, peak local bend degrees',(angle*180/Math.PI).toFixed(2),'length error',maxError,'shoulder axis mm',mm(clearance))
  assert.ok(clearance>.065&&scalp>.086)
  assert.equal(moved.size,chain.length,'all exported hair guides move')
  assert.ok(maxError<.01&&angle>.005)
}
test('synthetic hair tracks head and root acceleration without stretching',()=>checkHair(synthetic()))

test('sample the actual long hair against both sides of the shirt during head yaw, nod and tilt',()=>{
  let samples=0,worst=0
  for(const [id,body] of bodies.entries()){
    const soft=start(body,!id),{root,bones,meshes}=body
    const hair=meshes.find(m=>m.name==='Near_HairLong'),shirt=meshes.find(m=>m.name==='Near_Shirt')
    const at=(m,i)=>m.getVertexPosition(i,vec()).applyMatrix4(m.matrixWorld)
    const ids=[]
    for(let i=0;i<hair.geometry.attributes.position.count;i+=3){
      const p=at(hair,i)
      if(p.y<1.435)ids.push([i,Math.sign(p.z)])
    }
    // Hold the torso still. Index triangles by height to test only the
    // small strip of fabric a horizontal ray from the strand could hit.
    soft.update(1/60)
    root.updateMatrixWorld(true)
    const bins=[],index=shirt.geometry.index,points=Array.from({length:shirt.geometry.attributes.position.count},(_,i)=>at(shirt,i))
    for(let i=0;i<index.count;i+=3){
      const tri=[0,1,2].map(j=>points[index.getX(i+j)]),rows=tri.map(p=>Math.floor(p.y*100))
      for(let j=Math.min(...rows);j<=Math.max(...rows);j++)(bins[j]??=[]).push(tri)
    }
    const world=b=>b.getWorldQuaternion(new Quaternion()),neck=bones.neck_01,head=bones.head
    const spineInv=world(neck.parent).invert(),neckRest=world(neck),headRest=world(head)
    const ray=new Ray(),hit=vec()
    for(let frame=0;frame<=120;frame++){
      const t=frame*Math.PI/60
      const turn=new Quaternion().setFromEuler(new Euler(.49*Math.sin(t*2),1.12*Math.sin(t),.23*Math.sin(t*3),'YXZ'))
      const partial=new Quaternion().slerp(turn,.36).multiply(neckRest)
      neck.quaternion.copy(spineInv).multiply(partial)
      head.quaternion.copy(partial).invert().multiply(turn).multiply(headRest)
      soft.update(1/60)
      if(frame%3)continue
      root.updateMatrixWorld(true)
      for(const [i,sign] of ids){
        ray.origin.copy(at(hair,i))
        ray.direction.set(0,0,sign)
        for(const [a,b,c] of bins[Math.floor(ray.origin.y*100)]||[]){
          if(ray.intersectTriangle(a,b,c,false,hit))worst=Math.max(worst,hit.distanceTo(ray.origin))
        }
        samples++
      }
    }
  }
  console.log('hair/shirt vertex samples',samples,'max intrusion mm',mm(worst))
  assert.ok(samples>10000&&worst<.0005)
})

function skin(body){
  const points=[],weighted=new Set()
  for(const mesh of body.meshes){
    const {skinIndex:index,skinWeight:weight}=mesh.geometry.attributes
    for(let i=0;i<weight.count;i++){
      let tissue=false
      for(let j=0;j<4;j++){
        const name=mesh.skeleton.bones[index.getComponent(i,j)].name
        if(weight.getComponent(i,j)>0&&/^(soft_|hair_)/.test(name)){
          weighted.add(name)
          if(/^soft_(upperarm|thigh)_r$/.test(name))tissue=true
        }
      }
      if(tissue)points.push({mesh,i,before:mesh.getVertexPosition(i,vec()).applyMatrix4(mesh.matrixWorld)})
    }
  }
  return {points,weighted}
}
for(const [i,body] of bodies.entries())test((i?'Nia':'Leo')+' dressed rig skin displacement and available hair links',()=>{
  const soft=start(body,!i),dt=1/60
  for(let f=0;f<60;f++)soft.update(dt)
  body.root.updateMatrixWorld(true)
  const {points,weighted}=skin(body)
  const absent=Object.keys(body.bones).filter(n=>/^(soft_|hair_)/.test(n)&&!weighted.has(n))
  for(let f=0;f<60;f++)soft.update(dt,{crouch:.31,motor:{right:{load:2.8}}})
  body.root.updateMatrixWorld(true)
  let max=0
  for(const {mesh,i,before} of points)max=Math.max(max,before.distanceTo(mesh.getVertexPosition(i,vec()).applyMatrix4(mesh.matrixWorld)))
  console.log(weighted.size,'weighted helpers,',points.length,'arm/thigh vertices, peak loaded change',mm(max),'mm, unweighted',absent)
  assert.ok(max>0&&max<.008)
  if(!Object.keys(body.bones).some(n=>n.startsWith('hair_')))console.log('No real hair joints. Hair weighting unverified.')
  else checkHair(body,!i)
})

test('two-body CPU time for secondary motion, excluding pose, loading and rendering',()=>{
  const soft=bodies.map((body,i)=>start(body,!i)),samples=[]
  for(let i=0;i<1400;i++){
    const t=i/60,p={crouch:.12*(1-Math.cos(t*2)),motor:{right:{load:1.4}}}
    for(const body of bodies){
      body.root.position.x=.65*Math.sin(t)
      body.root.rotation.y=.7*Math.sin(t*2)
      body.bones.head.rotateX(.002*Math.cos(3*t))
    }
    const before=performance.now()
    soft[0].update(1/60,p)
    soft[1].update(1/60,p)
    if(i>=200)samples.push(performance.now()-before)
  }
  const mean=samples.reduce((x,y)=>x+y)/samples.length,p95=samples.sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1]
  console.log('two-body soft only mean / p95 ms',mean.toFixed(4),p95.toFixed(4))
  assert.ok(mean<1.2)
})

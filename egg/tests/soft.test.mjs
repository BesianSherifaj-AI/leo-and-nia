import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Group,Bone,Vector3,Quaternion} from '../web/vendor/three.module.min.js'
import {GLTFLoader} from '../web/vendor/GLTFLoader.js'
import {createSoft} from '../web/soft.js'

const vec=()=>new Vector3(),mm=x=>(1000*x).toFixed(3),rates=[30,60,90,120,144]
const folder=process.env.SOFT_MODELS||new URL('../web/models/',import.meta.url)
async function rig(who){
  const data=readFileSync(typeof folder==='string'?folder+'/'+who+'.glb':new URL(who+'.glb',folder))
  // Keep the real skin, inverse binds and hierarchy, omit browser image decoding.
  const bytes=data.readUInt32LE(12),json=JSON.parse(data.subarray(20,20+bytes))
  if(json.materials){
    json.materials=json.materials.map(()=>({}))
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
        angle=Math.max(angle,q.angleTo(rest[b.name].q))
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
  assert.ok(maxError<.01&&angle>.005)
}
test('synthetic hair tracks head and root acceleration without stretching',()=>checkHair(synthetic()))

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

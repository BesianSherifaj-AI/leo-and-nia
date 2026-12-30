// Exercise the production loader without a browser or a server. Only transport
// and bitmap decoding are simulated. The hashes are of the two release GLBs.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {loadHuman} from '../web/human.js'
import {createBodies} from '../web/bodies.js'
import {GLTFLoader} from '../web/vendor/GLTFLoader.js'
import {createWorld,enqueue,tick,halt} from '../web/engine.js'
import {worldSnapshot,serializeSnapshot} from '../web/snapshot.js'
import {publicView} from '../web/public-view.js'
import {createPaint} from '../web/picture-paint.js'
import {Group,Vector3,ShaderLib} from '../web/vendor/three.module.min.js'

const expected={
  leo:'54750f2889f733318c596d7acc44736101ed6f8e87c60ab3755bad6f8f8c08e9',
  nia:'3ca8deb16722e49d4a8a2dd840a3cef8f10ef363afefbba9c20cc58f08de2905'
}
const dir=new URL('../web/models/rig/',import.meta.url)
const request=globalThis.fetch
globalThis.self=globalThis
globalThis.ProgressEvent??=class{constructor(type,args){Object.assign(this,args,{type})}}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})

function transport(t,serve){
  const seen=[]
  t.mock.method(globalThis,'fetch',async r=>{
    const url=new URL(r.url||r)
    if(url.protocol==='blob:')return request(r)
    assert.equal(url.protocol,'file:')
    if(!url.pathname.includes('/rig/'))return new Response(await readFile(url))
    assert.match(url.search,/^\?v=\d+$/)
    seen.push(url.pathname.split('/').pop())
    return serve(url)
  })
  return seen
}

for(const [who,hash] of Object.entries(expected)){
  const file=who+'.glb',parts=[file+'.1.bin',file+'.2.bin']
  test(who+' reaches the real GLTF parser byte-for-byte from parts and a local GLB',async t=>{
    const buffers=await Promise.all(parts.map(part=>readFile(new URL(part,dir))))
    for(const b of buffers)assert.ok(b.length>0&&b.length<24_000_000)
    const whole=Buffer.concat(buffers)
    assert.equal(createHash('sha256').update(whole).digest('hex'),hash)
    const parse=GLTFLoader.prototype.parse
    const calls=t.mock.method(GLTFLoader.prototype,'parse',function(data,...args){
      assert.ok(whole.equals(new Uint8Array(data)))
      return parse.call(this,data,...args)
    })
    const seen=transport(t,async url=>{
      if(url.pathname.endsWith('/'+file))return new Response(whole)
      if(url.pathname.includes('/local/')&&who==='leo')return new Response(null,{status:404})
      return new Response(await readFile(url)) // missing local part throws ENOENT
    })
    for(const local of [false,true]){
      const from=local?new URL('local/',dir).href:undefined
      const body=await loadHuman(who,{},{integrated:true,from,quality:local?'low':'high'})
      try{
        assert.equal(body.rig.who,who)
        assert.equal(body.skeleton.bones.length,55)
        assert.deepEqual(seen.splice(0),local?[parts[0],file]:parts)
        if(!local)await t.test('both free arms follow a moved parent with one hierarchy refresh per arm',t=>{
          const parent=new Group(),s=createWorld(),dt=1/60
          parent.add(body.root)
          const p=body.stand(s.people[who==='leo'?'Leo':'Nia'],{s,dt,alive:true})
          p.motor={...p.motor,drive:1}
          const refresh=t.mock.method(parent,'updateWorldMatrix')
          for(const yaw of [.4,-.3]){
            parent.rotation.y=yaw;parent.position.x=yaw;parent.scale.setScalar(1+yaw/5)
            refresh.mock.resetCalls()
            body.settle(p)
            assert.ok(refresh.mock.callCount()<=2,refresh.mock.callCount()+' parent visits')
            const joints=['upperarm_l','lowerarm_l','hand_l','upperarm_r','lowerarm_r','hand_r'].map(k=>body.bones[k])
            const solved=joints.map(o=>o.matrixWorld.clone())
            parent.updateMatrixWorld(true)
            joints.forEach((o,i)=>assert.ok(o.matrixWorld.equals(solved[i]),o.name))
            body.update(dt,p,{s});s.time+=dt
          }
        })
      }finally{body.dispose()}
    }
    assert.equal(calls.mock.callCount(),2)
  })
}

test('the low quality scene loads both packaged rigs through createBodies',async t=>{
  const seen=transport(t,async url=>new Response(await readFile(url)))
  const scene=new Group(),bodies=createBodies(scene,{quality:'low'})
  try{
    for(const name of ['Leo','Nia']){
      const report=await bodies.wear(name,{})
      assert.equal(report.error,null)
      assert.ok(report.loaded)
      const file=name.toLowerCase()+'.glb'
      assert.deepEqual(seen.splice(0),[file+'.1.bin',file+'.2.bin'])
    }
    assert.equal(scene.children.length,2)
    const s=createWorld(),avatars={Leo:{root:new Group()},Nia:{root:new Group()}}
    enqueue(s,'Leo',[{op:'muscle',cmd:'tense',muscle:'biceps',level:1,side:'left',seconds:2}])
    const step=(stage=false)=>{
      tick(s,1/60)
      const state=stage?JSON.parse(serializeSnapshot(publicView('A',{snap:worldSnapshot(s,{gearFor:()=>({})})}))).snap:s
      for(const name of ['Leo','Nia'])bodies.update(name,state.people[name],avatars[name],
        {on:true,t:state.time,dt:1/60,alive:true,s:state})
      scene.updateMatrixWorld(true)
    }
    for(let i=0;i<24;i++)step()
    const [leo,nia]=scene.children.map(root=>root.getObjectByName('Near_Skin'))
    const levels=compile(leo.material,'standard').uniforms.tension.value
    assert.ok(levels[6]>.99&&levels[36]<.334)
    assert.ok(compile(nia.material,'standard').uniforms.tension.value[6]<.334)
    halt(s,'Leo')
    for(let i=0;i<30;i++)step()
    assert.ok(levels[6]<.35)
    // Repeat on the opposite arm using only the viewer's public packets.
    enqueue(s,'Leo',[{op:'muscle',cmd:'tense',muscle:'biceps',level:.84,side:'right',seconds:2}])
    for(let i=0;i<24;i++)step(true)
    assert.ok(Math.abs(levels[36]-.84)<.01&&levels[6]<.334)
    assert.ok(compile(nia.material,'standard').uniforms.tension.value[36]<.334)
    halt(s,'Leo')
    for(let i=0;i<30;i++)step(true)
    assert.ok(levels[36]<.35)
    const sleeve=scene.children[0].getObjectByName('Near_Shirt')
    const surface=compile(sleeve.material,'standard')
    assert.equal(surface.uniforms.tension.value,levels)
    assert.match(surface.vertexShader,/softWeight/)
    assert.match(surface.vertexShader,/transformed\+=_musclea/)
    assert.equal(compile(sleeve.customDepthMaterial,'depth').uniforms.tension.value,levels)
  }finally{bodies.dispose()}
})

test('failed or truncated parts fail the load without substituting another figure',async t=>{
  let failure
  const seen=transport(t,async url=>{
    if(failure===403)return new Response(null,{status:403})
    if(url.pathname.endsWith('.2.bin'))return new Response(new Uint8Array(10),{status:failure})
    return new Response(await readFile(url))
  })
  for(const [status,message] of [[403,/part 1 failed .*403/],[404,/part 2 failed .*404/],[200,/Invalid split GLB length/]]){
    failure=status
    await assert.rejects(loadHuman('leo',{},{integrated:true}),message)
    assert.deepEqual(seen.splice(0),status===403?['leo.glb.1.bin']:['leo.glb.1.bin','leo.glb.2.bin'])
  }
})

function compile(material,kind){
  const {vertexShader,fragmentShader}=ShaderLib[kind]
  const shader={uniforms:{},vertexShader,fragmentShader}
  material.onBeforeCompile(shader)
  return shader
}

// CPU evaluation of the same two displacement channels the vertex shader receives.
function offset(g,i,values,out,scratch){
  const a=g.attributes
  return out.fromBufferAttribute(a._musclea,i).multiplyScalar(values[a._musclea.getW(i)])
    .addScaledVector(scratch.fromBufferAttribute(a._muscleb,i),values[a._muscleb.getW(i)])
}
function checkTriangleOrientation(g,levels){
  const {position:p,_fibera:na,_fiberb:nb}=g.attributes,ids=g.index.array
  assert.ok(na.array.every(Number.isFinite)&&nb.array.every(Number.isFinite))
  const rest=Array.from({length:p.count},(_,i)=>new Vector3().fromBufferAttribute(p,i))
  const scratch=new Vector3(),before=new Vector3(),after=new Vector3()
  const flexed=rest.map(()=>new Vector3()),slots=new Set([-1])
  for(const a of [g.attributes._musclea,g.attributes._muscleb])for(let i=0;i<a.count;i++){
    const slot=a.getW(i)
    assert.ok(Number.isInteger(slot)&&slot>=0&&slot<levels.length)
    slots.add(slot)
  }
  const area=(arr,i,out)=>out.subVectors(arr[ids[i+1]],arr[ids[i]]).cross(scratch.subVectors(arr[ids[i+2]],arr[ids[i]]))
  // Stress the envelope both together and one region at a time.
  const signals=levels.slice()
  for(const slot of slots){
    if(slot>=0){signals.fill(0);signals[slot]=1}
    for(let i=0;i<p.count;i++)offset(g,i,signals,flexed[i],scratch).add(rest[i])
    for(let i=0;i<ids.length;i+=3){
      area(rest,i,before)
      if(before.lengthSq()<1e-18)continue
      area(flexed,i,after)
      if(!(before.dot(after)>0))assert.fail('inverted triangle '+i/3+' with muscle '+slot)
    }
  }
}
for(const who of ['leo','nia'])test(who+' integrated limb contraction reaches the skin and clothes without changing the face',async t=>{
  transport(t,async url=>new Response(await readFile(url)))
  const body=await loadHuman(who,{},{integrated:true,quality:'low'})
  try{
    const find=n=>body.model.getObjectByName('Near_'+n)
    const skin=find('Skin'),g=skin.geometry,head=find('Head').geometry,{muscles}=body
    assert.ok(!head.hasAttribute('_musclea'))
    const shader=compile(skin.material,'standard')
    assert.equal(shader.uniforms.tension?.value,muscles.values)
    assert.match(shader.vertexShader,/transformed\+=_musclea/)
    const vertices=new Set(g.index.array),v=new Vector3(),r=new Vector3(),levels=new Float32Array(60)
    const regions=['deltoid_front','deltoid_middle','deltoid_back','biceps','triceps','forearm_flexors','rectus_femoris','gastrocnemius']
    for(const side of ['left','right'])for(const region of regions){
      const slot=muscles.names.indexOf(region)+(side==='left'?0:30)
      levels.fill(0);levels[slot]=1
      let count=0,max=0
      for(const i of vertices){
        const d=offset(g,i,levels,v,r).length()
        if(d<.0001)continue
        assert.equal(g.attributes.position.getX(i)>0,side==='left')
        max=Math.max(max,d);count++
      }
      assert.ok(count>50&&max>.001&&max<.012,side+' '+region+' '+count+' vertices, '+max+' m')
      if(side==='left'&&region==='biceps')t.diagnostic(who+' biceps: '+count+' vertices above 0.1 mm, peak '+(1000*max).toFixed(2)+' mm')
    }
    levels.fill(1)
    for(const i of head.index.array)assert.equal(offset(g,i,levels,v,r).lengthSq(),0)
    const shirt=find('Shirt')
    if(who==='nia'&&!shirt.geometry.hasAttribute('_musclea')){
      // The sleeveless top has no active arm patch. Check its influences
      // instead of silently skipping it if the package changes.
      const {skinIndex:j,skinWeight:w}=shirt.geometry.attributes
      for(let i=0;i<w.count;i++)for(let k=0;k<4;k++)if(w.getComponent(i,k)>.2)
        assert.doesNotMatch(shirt.skeleton.bones[j.getComponent(i,k)].name,/^(upperarm|lowerarm)_/)
    }
    for(const mesh of [skin,find('Pants'),...(who==='leo'||shirt.geometry.hasAttribute('_musclea')?[shirt]:[])]){
      const geom=mesh.geometry
      assert.ok(mesh.material.userData.fibreSkin,mesh.name)
      checkTriangleOrientation(geom,levels)
      let peak=0
      for(const i of new Set(geom.index.array))peak=Math.max(peak,offset(geom,i,levels,v,r).length())
      assert.ok(peak>.001&&peak<.012,mesh.name+' peak '+peak)
      levels.fill(0)
      for(const i of geom.index.array)assert.equal(offset(geom,i,levels,v,r).lengthSq(),0)
      levels.fill(1)
    }
    // Evaluate one bent pose through Three's actual CPU skinning transforms.
    body.bones.lowerarm_l.rotateX(.8)
    body.root.updateMatrixWorld(true)
    muscles.tense('biceps','left',1)
    for(let i=0;i<60;i++)muscles.update(1/60,{})
    assert.ok(shader.uniforms.tension.value[6]>.99&&shader.uniforms.tension.value[36]<.34)
    const source=new Vector3(),posed=new Vector3()
    levels.fill(0);levels[6]=shader.uniforms.tension.value[6]
    let peak=0
    for(const i of vertices){
      offset(g,i,levels,v,r)
      if(!v.lengthSq())continue
      source.fromBufferAttribute(g.attributes.position,i)
      posed.copy(source).add(v)
      peak=Math.max(peak,skin.applyBoneTransform(i,source).distanceTo(skin.applyBoneTransform(i,posed)))
    }
    assert.ok(peak>.001&&peak<.012,'post-skinning peak '+peak)
    t.diagnostic(who+' after elbow rotation and skinning: '+(1000*peak).toFixed(2)+' mm')
  }finally{body.dispose()}
})

for(const who of ['leo','nia'])test(who+' CPU and shadow passes follow the same contraction as the visible material',async t=>{
  transport(t,async url=>new Response(await readFile(url)))
  const body=await loadHuman(who,{},{integrated:true,quality:'low'})
  const paint=createPaint()
  try{
    const {muscles}=body,values=muscles.values
    body.root.scale.setScalar(who==='leo'?1.12:.88)
    body.bones.lowerarm_l.rotateX(.8)
    body.bones.calf_r.rotateX(-.9)
    body.root.updateMatrixWorld(true)
    for(let i=0;i<90;i++)muscles.update(1/60,{})
    const rest=values.slice()
    for(let i=0;i<3;i++){
      muscles.tense('biceps','both',1,.25)
      for(let j=0;j<105;j++)muscles.update(1/60,{})
    }
    assert.ok(values.every((x,i)=>Math.abs(x-rest[i])<.00001),'drift after releasing repeated holds')
    for(let i=0;i<values.length;i++)values[i]=(i*7%11)/11
    let mixed=0,bytes=0
    for(const mesh of body.meshes){
      const g=mesh.geometry
      if(!g.hasAttribute('_musclea'))continue
      for(const a of ['_musclea','_muscleb','_fibera','_fiberb'])bytes+=g.attributes[a].array.byteLength
      const v=new Vector3(),r=new Vector3(),q=new Vector3(),weights=g.attributes.skinWeight
      let n=0,err=0
      for(let i=0;i<g.attributes.position.count;i++){
        if(offset(g,i,values,v,r).lengthSq()<1e-8)continue
        if(Math.max(weights.getX(i),weights.getY(i),weights.getZ(i),weights.getW(i))<.95)mixed++
        const before=q.fromBufferAttribute(g.attributes.position,i).add(v)
        const expected=mesh.applyBoneTransform(i,before).applyMatrix4(mesh.matrixWorld)
        err=Math.max(err,expected.distanceTo(mesh.getVertexPosition(i,r).applyMatrix4(mesh.matrixWorld)))
        n++
      }
      assert.ok(n>10&&err<1e-7,mesh.name+' mismatch '+err+' m on '+n+' samples')
      assert.equal(paint.depth(mesh,mesh.material),undefined)
      for(const [m,kind] of [[mesh.material,'standard'],[mesh.customDepthMaterial,'depth'],[mesh.customDistanceMaterial,'distanceRGBA']]){
        assert.ok(m,kind)
        const shader=compile(m,kind),src=shader.vertexShader
        assert.equal(shader.uniforms.tension?.value,values)
        assert.equal(src.split('transformed+=_musclea').length,2,kind)
        assert.ok(src.indexOf('transformed+=_musclea')<src.indexOf('#include <skinning_vertex>'))
      }
    }
    t.diagnostic(who+' mixed weights: '+mixed+' displaced samples, '+bytes+' bytes of fibre attributes')
    assert.ok(mixed>100)
    assert.ok(bytes<3.5e6)
  }finally{paint.dispose();body.dispose()}
})

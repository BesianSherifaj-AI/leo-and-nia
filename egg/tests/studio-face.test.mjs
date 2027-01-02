import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import * as T from '../web/vendor/three.module.min.js'
import {parseFace,installFace} from '../web/studio-face.mjs'
import {createFace} from '../web/face.js'
import {expressionStep,start,step} from '../web/express.js'
import {createWorld} from '../web/engine.js'
import {shadowPause} from '../web/light.js'
import {rigShape} from '../web/integrated-rig.js'

const read=who=>{
  const b=gunzipSync(readFileSync(new URL('../web/models/rig/face-'+who+'.bin',import.meta.url)))
  return parseFace(b.buffer.slice(b.byteOffset,b.byteOffset+b.length))
}
const glbPositions=who=>{
  const b=readFileSync(new URL('../studio05/__ln_'+who+'.glb',import.meta.url)),n=b.readUInt32LE(12)
  const j=JSON.parse(b.subarray(20,20+n)),base=28+n
  return j.meshes[0].primitives.map(p=>{
    const a=j.accessors[p.attributes.POSITION],v=j.bufferViews[a.bufferView]
    const at=base+(v.byteOffset||0)+(a.byteOffset||0)
    assert.ok(!v.byteStride||v.byteStride===12)
    return new Float32Array(b.buffer.slice(b.byteOffset+at,b.byteOffset+at+12*a.count))
  })
}
function figure(positions){
  const scene=new T.Group()
  positions.forEach((p,i)=>{
    const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(p,3))
    const m=new T.Mesh(g,new T.MeshStandardMaterial({name:'part'+i}));scene.add(m)
  })
  return scene
}
for(const who of ['leo','nia'])test(who+' moves mouth, lids and eyes on the approved detailed body',()=>{
  const face=read(who),positions=glbPositions(who)
  assert.deepEqual(face.vertices,positions.slice(1).map(p=>p.length/3))
  const scene=figure(positions),live=installFace(scene,face),skin=scene.children[1].geometry.attributes,u=live.uniforms
  const px=u.lnFace.value.image.data
  // The same sum the vertex shader makes.
  const moved=v=>{
    const d=[0,0,0]
    for(const s of ['0','1'])for(let k=0;k<4;k++){
      const c=skin['lnAt'+s].array[4*v+k],w=skin['lnBy'+s].array[4*v+k]/16384
      for(let a=0;a<3;a++)d[a]+=w*px[8*c+a]
    }
    return d
  }
  const most=()=>{let low=0;for(const v of face.data.v1)low=Math.min(low,moved(v)[1]);return low*1000}
  assert.ok(px.every(x=>x===0),'the resting face is the approved one')
  assert.equal(live.sync(),false)
  // Read as the graphics card reads normalized shorts, in 32-bit floats, every number comes back whole.
  for(const mesh of scene.children.slice(1))for(const name of ['lnAt0','lnAt1','lnBy0','lnBy1','lnLid']){
    const a=mesh.geometry.attributes[name],full=a.array instanceof Uint16Array?65535:32767
    assert.equal(a.normalized,true,name)
    assert.ok(a.array.BYTES_PER_ELEMENT===2&&a.array.every(x=>x>=-32767&&Math.abs(Math.fround(Math.fround(x/full)*full)-x)<.01),name)
  }
  for(const name of ['viseme_PP','viseme_aa','viseme_ou','viseme_FF','jawOpen','mouthSmileLeft','browInnerUp','eyeBlinkRight'])assert.ok(live.names.has(name),name)
  live.shape('jawOpen',1);assert.equal(live.sync(),true)
  assert.ok(most()<-5&&most()>-40,'an open jaw moves the lower lip down, '+most()+' mm')
  assert.equal(u.lnTuck.value.w,1)
  live.shape('jawOpen',0);live.sync()
  assert.ok(px.every(x=>x===0),'a closed jaw returns exactly to rest')
  assert.equal(u.lnTuck.value.w,0)
  live.shape('eyeBlinkLeft',1);live.shape('eyeWideLeft',1);live.sync()
  assert.deepEqual(u.lnLidUp.value.toArray(),face.left>0?[1,0]:[0,1],'one shut lid, whatever else pulls at it')
  live.look('Left',new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),.3))
  assert.ok(Math.abs(u.lnEyeTurn.value[face.left>0?0:1].y-Math.sin(.15))<1e-9)
  assert.equal(live.shape('noSuchShape',1),false)
  assert.ok(face.data.w1.every(w=>Math.abs(w)<=20000))

  live.shape('eyeBlinkLeft',0);live.shape('eyeWideLeft',0);live.sync()
  const renderer=createFace({bones:{},studioFace:live,shapes:[],shape:live.shape},{name:who})
  const s=createWorld(),name=who==='leo'?'Leo':'Nia',p=s.people[name],dt=1/60
  p.face={blink:false}
  const advance=frames=>{
    for(let i=0;i<frames;i++){step(s,dt);renderer.update(p,{alive:true,dt});live.sync()}
  }
  const choose=part=>start(s,name,expressionStep({moves:[{part}],seconds:.6}).express)
  for(const part of ['smile','frown','surprise','doubt','wink','pout','lower lid lifted',
    'nose creases','brows knitted','laughing cheeks','corners drooped']){
    choose(part);advance(18)
    if(part==='wink'){
      const [left,right]=face.left>0?u.lnLidUp.value.toArray():u.lnLidUp.value.toArray().reverse()
      assert.ok(right>.8&&Math.abs(left)<.05,who+' wink must close only the right lid')
    }else assert.ok(px.some(x=>Math.abs(x)>.0001),who+' '+part+' must drive real coefficients')
    advance(180)
    assert.ok(px.every(x=>x===0),who+' '+part+' must return to rest')
    assert.ok(u.lnLidUp.value.toArray().every(x=>Math.abs(x)<1e-8))
  }
})
test('the vertex shader multiplies the normalized numbers back',()=>{
  const face=read('leo'),scene=figure(glbPositions('leo'));installFace(scene,face)
  for(const mesh of scene.children.slice(1)){
    const {vertexShader,fragmentShader}=T.ShaderLib.standard,shader={vertexShader,fragmentShader,uniforms:{}}
    mesh.material.onBeforeCompile(shader)
    const text=shader.vertexShader
    assert.match(text,/int\(65535\.\*at\+\.5\)/)
    assert.match(text,/lnBy0\*\(32767\.\/16384\.\),b=lnBy1\*\(32767\.\/16384\.\)/)
    assert.match(text,/#define lnLidShort \(32767\.\*lnLid\)/)
    assert.doesNotMatch(text,/lnLid\./,'no use of the raw value')
  }
})
test('a face file of another body is refused before anything changes',()=>{
  const face=read('leo'),scene=figure([1,2,3,4].map(n=>new Float32Array(3*n)))
  assert.throws(()=>installFace(scene,face),/other body/)
  assert.deepEqual(Object.keys(scene.children[1].geometry.attributes),['position'])
})

// Largest movement of any control point in millimetres, and the average of that point's height.
const travel=px=>{let most=0,up=0;for(let i=0;i<px.length;i+=8){const d=Math.hypot(px[i],px[i+1],px[i+2])*1000;if(d>most){most=d;up=px[i+1]*1000}}return {most,up}}
for(const who of ['leo','nia'])test(who+' makes expressions large enough to read and keeps them in human range',()=>{
  const live=installFace(figure(glbPositions(who)),read(who)),u=live.uniforms,px=u.lnFace.value.image.data
  const pull=(...names)=>{
    for(const n of names)live.shape(n,1)
    live.sync();const r=travel(px)
    for(const n of names)live.shape(n,0)
    live.sync();assert.ok(px.every(x=>x===0)&&u.lnMoving.value===0,names+' returns exactly to rest')
    return r
  }
  assert.equal(u.lnMoving.value,0,'a resting face skips the whole sum')
  const range=(r,low,high,name)=>assert.ok(Math.abs(r.up)>=low&&r.most<=high,name+' moves '+r.most.toFixed(1)+' mm, '+r.up.toFixed(1)+' up')
  for(const side of ['Left','Right']){
    let r=pull('browOuterUp'+side);assert.ok(r.up>0);range(r,3.2,7,'outer brow')
    r=pull('browDown'+side);assert.ok(r.up<0);range(r,3.5,5,'lowered brow')
    r=pull('mouthSmile'+side);assert.ok(r.up>0);range(r,8,15,'smile corner')
    r=pull('mouthFrown'+side);assert.ok(r.up<0);range(r,6.5,9,'frown corner')
  }
  range(pull('browInnerUp'),6,8,'inner brow')
  range(pull('jawOpen'),18,28,'jaw')
  assert.ok(pull('viseme_PP').most<1.5,'m, b and p leave the closed lips closed')
  live.shape('viseme_PP',1);live.sync();assert.ok(u.lnTuck.value.w<.6&&u.lnMoving.value===1)
})
for(const who of ['leo','nia'])test(who+' shuts the upper lid exactly onto the lower one',()=>{
  const f=read(who),p=glbPositions(who)[1],{v1,l1}=f.data
  for(const side of ['1','-1']){
    const {c,r}=f.balls[side],columns=new Map()
    for(let k=0;k<v1.length;k++){
      const i=3*v1[k],down=l1[4*k]/8000,low=l1[4*k+1],across=(p[i]-c[0])*1000
      const y=p[i+1]-c[1],z=p[i+2]-c[2]
      if(Math.abs(across)>7.4||!down&&!low||Math.hypot(y,z)>1.25*r)continue
      const key=Math.round(across/3),e=columns.get(key)||{open:9,shut:9,low:-9},a=Math.atan2(y,z)
      if(down<0){e.open=Math.min(e.open,a);e.shut=Math.min(e.shut,a+down)}
      if(low)e.low=Math.max(e.low,a)
      columns.set(key,e)
    }
    assert.equal(columns.size,5)
    for(const [k,e] of columns){
      const open=(e.open-e.low)*r*1000,shut=(e.shut-e.low)*r*1000
      assert.ok(open>5,who+' eye stands open '+open.toFixed(1)+' mm')
      assert.ok(Math.abs(shut)<.5,who+' column '+k+' closes to '+shut.toFixed(2)+' mm')
    }
  }
})
test('the shadow of a face moves with it, so an open mouth has no dark ribs of the resting one',()=>{
  const scene=figure(glbPositions('nia')),live=installFace(scene,read('nia'))
  let gone=0
  assert.equal(scene.children[0].customDepthMaterial,undefined,'clothes keep the shared shadow')
  for(const mesh of scene.children.slice(1)){
    const d=mesh.customDepthMaterial,{vertexShader,fragmentShader}=T.ShaderLib.depth,shader={vertexShader,fragmentShader,uniforms:{}}
    assert.ok(d?.isMeshDepthMaterial&&d.depthPacking===T.RGBADepthPacking)
    d.onBeforeCompile(shader)
    assert.equal(shader.uniforms.lnFace,live.uniforms.lnFace,'one table of movements for picture and shadow')
    assert.equal(shader.uniforms.lnLidUp,live.uniforms.lnLidUp)
    assert.ok(shader.vertexShader.indexOf('transformed+=lnMove')<shader.vertexShader.indexOf('#include <skinning_vertex>'))
    d.addEventListener('dispose',()=>gone++)
  }
  live.dispose();assert.equal(gone,3)
})
test('the plain figure reports its still face once and says where it is drawn',t=>{
  const lines=[];t.mock.method(console,'warn',x=>lines.push(x))
  const r=rigShape('leo')
  assert.equal(r.shape('jawOpen',.5),false);r.shape('eyeBlinkLeft',1);r.shape('viseme_aa',0)
  assert.deepEqual([...r.refused],['jawOpen','eyeBlinkLeft'])
  assert.equal(lines.length,1);assert.match(lines[0],/residents see.*Studio and Stream moves its face/)
})
test('the shadow keeps up with a mouth that speaks in close view and costs nothing otherwise',()=>{
  const still={Leo:{},Nia:{speaking:true}}
  assert.equal(shadowPause(still,true,false),.045)
  assert.equal(shadowPause(still,false,false),.094,'nobody sees the lips')
  assert.equal(shadowPause(still,false,true),.079)
  assert.equal(shadowPause({Leo:{walk:1,away:true}},false,false),.094)
  assert.equal(shadowPause({Leo:{walk:1},Nia:{speaking:true}},true,false),.028,'a walk keeps its faster clock')
})
// The opening between the two lid edges in millimetres, column by column, as the vertex shader places them.
const opening=(f,p,live,side)=>{
  const {v1,l1,i1,w1}=f.data,u=live.uniforms,px=u.lnFace.value.image.data,{c,r}=f.balls[side],eye=side==='1'?0:1
  const up=u.lnLidUp.value.getComponent(eye),low=u.lnLidLow.value.getComponent(eye),columns=new Map()
  for(let k=0;k<v1.length;k++){
    const i=3*v1[k],a=l1[4*k]/8000,b=l1[4*k+1]/8000,x=(p[i]-c[0])*1000
    if(Math.abs(x)>7.4||!a&&!b||Math.hypot(p[i+1]-c[1],p[i+2]-c[2])>1.25*r)continue
    let y=p[i+1]-c[1],z=p[i+2]-c[2]
    for(let j=0;j<8;j++){const w=w1[8*k+j]/16384,at=8*i1[8*k+j];y+=w*px[at+1];z+=w*px[at+2]}
    const key=Math.round(x/3),e=columns.get(key)||{top:9,rim:-9},turn=Math.atan2(y,z)+up*a-low*b
    if(a<0)e.top=Math.min(e.top,turn)
    if(b)e.rim=Math.max(e.rim,turn)
    columns.set(key,e)
  }
  return [...columns.values()].map(e=>(e.top-e.rim)*r*1000)
}
for(const who of ['leo','nia'])test(who+' still shuts the eyes under raised brows or cheeks, and a squint is not a blink',()=>{
  const f=read(who),[,p]=glbPositions(who),live=installFace(figure(glbPositions(who)),f)
  const both=(...names)=>names.flatMap(n=>n==='browInnerUp'?[n]:[n+'Left',n+'Right'])
  const look=(names,check)=>{
    for(const n of names)live.shape(n,1)
    live.sync();for(const side of ['1','-1'])check(opening(f,p,live,side),names.join(' '))
    for(const n of names)live.shape(n,0)
    live.sync()
  }
  for(const more of [[],both('browInnerUp','browOuterUp'),both('browDown'),both('mouthSmile'),both('cheekSquint'),both('mouthSmile','cheekSquint')])
    look([...both('eyeBlink'),...more],(mm,name)=>{
      const mean=mm.reduce((a,b)=>a+b)/mm.length
      // No white shows, and the upper lid rests on the lower one instead of sliding far over it.
      assert.ok(mm.every(x=>x<1)&&mean<.5&&mean>-1.9,name+' '+mm.map(x=>x.toFixed(2)))
    })
  look(both('eyeSquint','cheekSquint','mouthSmile'),(mm,name)=>assert.ok(mm.reduce((a,b)=>a+b)/mm.length>.7,name+' '+mm.map(x=>x.toFixed(2))))
})

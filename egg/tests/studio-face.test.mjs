import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import * as T from '../web/vendor/three.module.min.js'
import {parseFace,installFace} from '../web/studio-face.mjs'
import {createFace} from '../web/face.js'
import {expressionStep,start,step} from '../web/express.js'
import {createWorld} from '../web/engine.js'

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

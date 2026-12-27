import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {residentLook,residentSize,looseHands,bodyPose} from '../web/bodies.js'
import {skinBounce} from '../web/skin-bounce.js'
import {skinMaterial} from '../web/skin.js'
import * as T from '../web/vendor/three.module.min.js'
import {acquireSurface} from '../web/surface.js'

test('body variation has stable limits, named looks and world contacts',()=>{
  const names=['Ola','Quin','Rin','Ava','Glen','El']
  const looks=names.map(n=>residentLook(n,{skin:'#773f2c'}))
  assert.equal(new Set(looks.map(l=>l.build)).size,6)
  for(const [i,look] of looks.entries()){
    assert.ok(look.build>=-.66&&look.build<=1)
    assert.deepEqual(residentLook(names[i],look),look)
    assert.equal(look.skin,'#773f2c')
  }
  const f={face:{eyes:.4},build:-.45}
  assert.deepEqual(residentLook('Kim',f),f)
  for(const [who,h] of [['leo',1.8],['nia',1.68]]){
    assert.equal(residentSize(who,{}),1)
    for(const height of [1.55,1.68,1.8,1.95]){
      const s=residentSize(who,{height})
      assert.ok(Math.abs(h*s-height)<1e-9)
      const p={motor:{right:{busy:true}},hand:{x:1,y:.5,z:.1},feet:{}}
      const adjusted=bodyPose(p,s)
      assert.equal(adjusted.hand,p.hand)
      assert.equal(adjusted.feet,p.feet)
    }
  }
})

test('free curls increase outwards without changing a grip or finger command',()=>{
  const p={motor:{right:{busy:true,curl:{thumb:.92}}}}
  const open={busy:false,curl:{thumb:0,index:0,middle:0,ring:0,pinky:0}}
  assert.equal(looseHands({motor:{left:open}}).motor.left,open)
  const q=looseHands(p)
  assert.equal(p.motor.left,undefined)
  assert.equal(q.motor.right,p.motor.right)
  const {index,middle,ring,pinky}=q.motor.left.curl
  assert.ok(index<middle&&middle<ring&&ring<pinky&&pinky<.2)
  for(const p of [{held:'book'},{joints:{leftIndex:27,rightHand:0}},{motor:{instrument:'piano'}},{motor:{left:{fingers:{}},right:{contact:.04}}}])
    assert.equal(looseHands(p),p)
})

const shader=m=>{
  const src=T.ShaderLib.physical
  const s={uniforms:{},fragmentShader:src.fragmentShader,vertexShader:src.vertexShader}
  m.onBeforeCompile(s,{})
  return s
}
const fit={skin:{face:'#eab198',neck:'#e7b198'},portraitScale:1.0594,portraitOffset:[-.011,-.132,-.004]}
test('portrait transmission needs actual backlighting and a thin surface',()=>{
  for(const name of ['Head','Neck','Scalp','Arms']){
    const m=skinMaterial({maps:{name}})
    skinBounce(m,name,fit,'nia')
    const {fragmentShader:f}=shader(m)
    assert.match(f,/eggBack=smoothstep\(.26,.92,-dot\(geometryViewDir,lightDir\)\)/)
    assert.match(f,/skinThin\*eggBack/)
    assert.doesNotMatch(f,/\.35\+\.9\*back/)
    assert.match(f,/skinWhite=clamp\(skinEnergy/)
    assert.doesNotMatch(f,/eggNeutral|keyBalance|lampShare/)
    m.dispose()
  }
})

test('both fitted surfaces share their images and release exactly once',async()=>{
  const old=globalThis.fetch,load=T.TextureLoader.prototype.loadAsync
  try{
    globalThis.fetch=async url=>new Response(await readFile(new URL(url)))
    T.TextureLoader.prototype.loadAsync=async function(path){
      const raw=await readFile(new URL(path))
      assert.equal(raw.toString('ascii',8,12),'WEBP')
      return new T.Texture({width:2048,height:2048})
    }
    const url=new URL('../web/models/skin-2/',import.meta.url).href
    for(const who of ['nia','leo']){
      const [a,b]=await Promise.all([acquireSurface(who,url),acquireSurface(who,url)])
      const arm=new T.MeshPhysicalMaterial(),cloth=new T.MeshPhysicalMaterial(),other=new T.MeshPhysicalMaterial()
      a.apply(arm,'arms',false);b.apply(other,'arms',false)
      assert.equal(arm.map,other.map)
      assert.equal(arm.bumpMap.image.data.length,2*2048*2048)
      assert.equal(arm.map.flipY,false)
      assert.ok(!arm.transparent&&arm.opacity===1)
      skinBounce(arm,'Arms',fit,who)
      const result=shader(arm)
      assert.match(result.fragmentShader,/eggBack/)
      assert.equal(result.fragmentShader.match(/float fleck=particle\(g\)/g)?.length,1)
      assert.match(result.fragmentShader,/float (?:collarTendon|cord)=/)
      assert.doesNotMatch(result.fragmentShader,/float fill=1\.-smoothstep/)
      assert.match(result.vertexShader,/islands\[13\]/)
      a.apply(cloth,'shirt',false)
      assert.equal(cloth.map.image.data.length,1024*1024)
      assert.ok(!cloth.transparent&&cloth.side===T.DoubleSide)
      assert.match(shader(cloth).fragmentShader,/float binding=/)
      assert.doesNotMatch(shader(cloth).vertexShader,/attribute float _binding/)
      const sewn=new T.MeshPhysicalMaterial()
      a.apply(sewn,'shirt',false,true)
      assert.match(shader(sewn).vertexShader,/bindingMetres=_binding/)
      assert.match(shader(sewn).fragmentShader,/1000\.\*bindingMetres/)
      sewn.dispose()
      let disposed=0
      arm.map.addEventListener('dispose',()=>disposed++)
      a.dispose();assert.equal(disposed,0)
      b.dispose();assert.equal(disposed,1)
      arm.dispose();other.dispose();cloth.dispose()
    }
  }finally{
    globalThis.fetch=old;T.TextureLoader.prototype.loadAsync=load
  }
})

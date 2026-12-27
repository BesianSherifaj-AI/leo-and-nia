import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {inflateSync} from 'node:zlib'
import * as T from '../web/vendor/three.module.min.js'
import {createWear} from '../web/wardrobe.js'
import {motionMap} from '../web/wearMotion.js'

test('sleeve take-up and dress swing use independent resident clocks',async t=>{
  const data=await readFile(new URL('../web/models/wear/summer-dress.bin',import.meta.url))
  const packed=inflateSync(data)
  const {bones}=JSON.parse(packed.toString('utf8',4,4+packed.readUInt32LE(0)))
  t.mock.method(globalThis,'fetch',async()=>new Response(data))
  async function wearer(){
    const model=new T.Group()
    const skeleton=new T.Skeleton(bones.map(name=>Object.assign(new T.Bone(),{name})))
    const b=skeleton.byName=Object.fromEntries(skeleton.bones.map(o=>[o.name,o]))
    const wear=createWear({who:'nia',skeleton,body:{model}})
    t.after(()=>wear.dispose())
    for(const side of ['l','r']){
      b['lowerarm_'+side].matrixWorld.makeTranslation(0,-.3,0)
      b['calf_'+side].matrixWorld.makeTranslation(0,-.4,0)
    }
    assert.ok(await wear.set(['summer-dress']))
    const row=wear.meshes[0].geometry.attributes.seamAO.getX(0)>>8
    const read=(offset,extra=0)=>motionMap.image.data[(row+extra)*52+offset]
    return {b,model,step:(dt,p)=>wear.update(dt,p),hang:()=>read(10),width:()=>read(0,64),
      phase:()=>read(1,64),right:()=>read(11)}
  }
  const stationary=await wearer()
  stationary.step(.1,{})
  for(const hz of [120,60,30,10]){
    const w=await wearer(),p={z:0}
    w.step(1/hz,p)
    assert.ok(w.width()<1e-6)
    for(let i=1;i<=.4*hz;i++){
      p.z+=1.4/hz
      w.b.calf_l.matrixWorld.makeTranslation(0,-.3,.31*(i%2?1:-1))
      w.b.hand_l.matrixWorld.makeTranslation(0,.4,0)
      w.step(1/hz,p)
      assert.equal(w.hang(),1)
      if(i===.2*hz)assert.ok(Math.abs(w.width()-.5)<1e-5)
    }
    assert.equal(w.width(),1)
    assert.ok(Math.abs(w.phase())<1)
    w.b.lowerarm_l.matrixWorld.makeTranslation(0,.3,0)
    for(let i=1;i<=.5*hz;i++){
      const before=w.width()
      w.step(1/hz,p)
      assert.ok(w.width()<=before)
      assert.ok(Math.abs(w.hang()-(1-.48*i/hz))<1e-5)
      assert.equal(w.right(),1)
    }
    assert.ok(w.width()<1e-6)
    p.z+=2
    w.step(.01,p)
    assert.equal(w.hang(),0)
    assert.ok(w.width()<1e-6)
    w.model.visible=false
    w.step(.01,p)
    w.b.lowerarm_l.matrixWorld.makeTranslation(0,-.3,0)
    w.model.visible=true
    w.step(.01,{...p,action:{op:'walk'}})
    assert.equal(w.hang(),1)
    assert.equal(w.width(),1)
    assert.equal(stationary.width(),0)
    assert.equal(stationary.hang(),1)
  }
})

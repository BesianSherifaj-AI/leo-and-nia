import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Group,Quaternion,Vector3} from '../web/vendor/three.module.min.js'
import {createWorld,tick} from '../web/engine.js'
import {startPeople} from '../web/picture-start.js'
import {residentInspector,testPose} from '../web/residentpanel.js'
import {jointLimits as controls} from '../web/limits.js'
import {adultJoints,jointLimits} from '../web/joints.js'
import {makeDocument} from './screen-dom.mjs'
import {compile} from '../web/agent.js'
import {start,step} from '../web/express.js'

globalThis.self=globalThis
globalThis.ProgressEvent??=class{constructor(type,args){Object.assign(this,args,{type})}}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
const request=globalThis.fetch
const digits=['Thumb','Index','Middle','Ring','Pinky']

// The detailed skin has flat slots. Recover each local turn from the world
// matrices sent to the skin so wrist and upstream finger motion cancel out.
function handSlots(mesh,suffix){
  const slot=label=>{
    const key=label+'.'+suffix
    const found=mesh.skeleton.bones.find(b=>b.userData.profileName===key)
    assert.ok(found?.matrixWorld?.isMatrix4,key)
    return found
  }
  const chains={}
  for(const digit of digits){
    const label=digit==='Pinky'?'Little':digit
    chains[digit]=[1,2,3].map(i=>slot(label+'.0'+i))
  }
  return {palm:slot('Hand'),chains}
}
const at=slot=>new Vector3().setFromMatrixPosition(slot.matrixWorld)
function rotation(matrix){
  const q=new Quaternion()
  matrix.decompose(new Vector3(),q,new Vector3())
  return q.normalize()
}
const localTurn=(parent,joint)=>rotation(parent.matrixWorld.clone().invert().multiply(joint.matrixWorld))
const localTurns=(palm,chain)=>chain.map((joint,i)=>localTurn(i?chain[i-1]:palm,joint))

for(const paused of [false,true])test('Studio drives all ten detailed fingers '+(paused?'paused':'at 1x'),async t=>{
  t.mock.method(globalThis,'fetch',async r=>{
    const url=new URL(r.url||r)
    if(url.protocol==='blob:')return request(r)
    assert.equal(url.protocol,'file:')
    const file=url.pathname.split('/').pop()
    return new Response(await readFile(/^__ln_\w+\.glb$/.test(file)?new URL('../studio05/'+file,import.meta.url):url))
  })
  const scene=new Group(),s=createWorld(),names=['Leo','Nia']
  const bodies=startPeople()(scene,async()=>{},{'X-Room-Key':'offline-test'}),failures=[]
  try{
    for(const name of names){
      const avatar={root:new Group()},p=s.people[name]
      assert.equal((await bodies.wear(name,{})).error,null)
      tick(s,1/60)
      s.paused=paused
      const frame=(state=s)=>{
        bodies.update(name,state.people[name],avatar,{on:true,t:s.time,dt:paused?0:1/60,alive:!paused,s:state})
        scene.updateMatrixWorld(true)
      }
      frame()
      let mesh
      bodies.drawnRoot(name)?.traverseVisible(o=>{if(o.material?.name==='Face and hands')mesh=o})
      assert.ok(mesh?.isSkinnedMesh,name)
      const hands={left:handSlots(mesh,'L'),right:handSlots(mesh,'R')}
      const angles=structuredClone(p.joints),curl=structuredClone(p.motor.left.curl)
      assert.ok(curl.index>0)
      if(!paused)for(const [side,{palm,chains}] of Object.entries(hands)){
        const draw=fingers=>{
          start(s,name,compile(s,name,{do:'express',[side]:{fingers,spread:0},seconds:0}).expression.express)
          for(let i=0;i<36;i++){step(s,1/30);tick(s,1/30)}
          frame()
          const inverse=palm.matrixWorld.clone().invert()
          const local=slot=>at(slot).applyMatrix4(inverse)
          return digits.map(digit=>{
            const chain=chains[digit]
            return {turns:localTurns(palm,chain),base:local(chain[0]),tip:local(chain[2])}
          })
        }
        const open=draw([0,0,0,0,0])
        const across=open[1].base.clone().sub(open[4].base).normalize()
        const forward=open[2].tip.clone().sub(open[2].base).normalize()
        const inward=across.cross(forward).normalize().multiplyScalar(side==='left'?1:-1)
        const bends=[]
        for(let d=0;d<digits.length;d++){
          const curls=digits.map((_,i)=>i===d?.55:0),bent=draw(curls)
          for(let j=0;j<digits.length;j++)for(let k=0;k<3;k++){
            const theta=bent[j].turns[k].angleTo(open[j].turns[k])
            assert.ok(d===j?theta>.06:theta<.002,
              name+' '+side+' '+digits[d]+' input '+digits[j]+' joint '+(k+1)+' turned '+theta.toFixed(4)+' rad')
          }
          const moved=bent[d].tip.clone().sub(open[d].tip)
          bends.push(Math.round(moved.dot(inward)*1000))
        }
        t.diagnostic(name+' '+side+' commanded inward distal motion (thumb through pinky): '+bends.join(', ')+' mm')
        assert.ok(bends.every(mm=>mm>=5),name+' '+side+' must curl toward the palm: '+bends)
      }
      for(const [side,{palm,chains}] of Object.entries(hands))for(const digit of digits){
        const key=side+digit,chain=chains[digit]
        const tipIndex=mesh.skeleton.bones.indexOf(chain[2]),{skinIndex,skinWeight}=mesh.geometry.attributes
        let vertex=-1,weight=0
        for(let i=0;i<skinIndex.count;i++)for(let k=0;k<4;k++){
          if(skinIndex.getComponent(i,k)!==tipIndex||skinWeight.getComponent(i,k)<=weight)continue
          vertex=i;weight=skinWeight.getComponent(i,k)
        }
        assert.ok(weight>.5,key+' skin weights')
        const sample=()=>{
          const q=rotation(palm.matrixWorld).invert(),origin=at(palm)
          return {turns:localTurns(palm,chain),
            tip:at(chain[2]).sub(origin).applyQuaternion(q),
            skin:mesh.localToWorld(mesh.getVertexPosition(vertex,new Vector3())).sub(origin).applyQuaternion(q)}
        }
        const draw=amount=>{
          if(!paused)tick(s,1/60)
          const local=testPose(s,name,{joints:{[key]:amount}})
          assert.equal(local.people[name].jointPreview[key],amount)
          assert.equal(local.people[name].joints[key],p.joints[key])
          frame(local)
          return sample()
        }
        const open=draw(1),closed=draw(jointLimits[key][1])
        const rotations=closed.turns.map((q,i)=>q.angleTo(open.turns[i])*180/Math.PI)
        const mm=open.tip.distanceTo(closed.tip)*1000,skin=open.skin.distanceTo(closed.skin)*1000
        if(rotations.some(a=>a<5)||mm<8||skin<8)failures.push(name+' '+key+' '+rotations.map(a=>a.toFixed(2)).join('/')+' degrees, '+mm.toFixed(2)+' mm bone, '+skin.toFixed(2)+' mm skin')
        if(key==='leftIndex')t.diagnostic(name+' Left Index: '+mm.toFixed(1)+' mm bone, '+skin.toFixed(1)+' mm skin')
      }
      if(paused){
        const grip={...p,motor:{...p.motor,left:{...p.motor.left,fingers:{index:.43},contact:.04}}}
        const held={...s,people:{...s.people,[name]:grip}}
        const {Index,Ring}=hands.left.chains
        const middleTurn=chain=>localTurn(chain[0],chain[1])
        frame(held)
        const heldCurl=middleTurn(Index),other=middleTurn(Ring)
        frame(testPose(held,name,{joints:{leftIndex:90}}))
        assert.ok(middleTurn(Index).angleTo(heldCurl)>.2,name+' index previews over an explicit grip')
        assert.ok(middleTurn(Ring).angleTo(other)<1e-6,name+' ring keeps the grip')
        frame(held)
        assert.ok(middleTurn(Index).angleTo(heldCurl)<1e-6,name+' clearing preview restores the grip')
        const ball=structuredClone(s)
        ball.people[name].heldLeft='ball';ball.paused=false;tick(ball,1/60);ball.paused=true
        const before=JSON.stringify([ball.people[name],ball.items.ball])
        assert.equal(ball.people[name].heldLeft,'ball')
        frame(ball)
        const ballCurl=middleTurn(Index)
        frame(testPose(ball,name,{joints:{leftIndex:90}}))
        assert.ok(middleTurn(Index).angleTo(ballCurl)>.2,name+' index previews over a held ball')
        frame(testPose(ball,name,{joints:{leftIndex:0}}))
        assert.ok(middleTurn(Index).angleTo(ballCurl)<1e-6,name+' returning to zero restores the held grip')
        assert.equal(JSON.stringify([ball.people[name],ball.items.ball]),before)
      }
      assert.deepEqual(p.joints,angles)
      if(paused)assert.deepEqual(p.motor.left.curl,curl)
      bodies.drop(name)
    }
    assert.deepEqual(failures,[],'Detailed local finger motion (proximal/middle/distal and palm-relative tip)')
  }finally{bodies.dispose()}
})

test('controls and segment ranges use the reviewed joint limits',()=>{
  assert.deepEqual(controls.torsoYaw,[-35,35])
  for(const side of ['left','right']){
    for(const [part,range] of Object.entries({Shoulder:[-50,170],Wrist:[-70,70],Knee:[0,145],Thumb:[0,90]})){
      assert.deepEqual(controls[side+part],range,side+part)
      assert.deepEqual(jointLimits[side+part],range,side+part)
    }
  }
  for(const [joint,axis,range] of [['shoulder','x',[-50,170]],['wrist','x',[-70,70]],['knee','x',[0,145]],
    ['hip','z',[-30,40]],['thumbCmc','x',[0,50]],['thumbMcp','x',[-10,60]],['fingerDip','x',[0,45]]])
    assert.deepEqual(adultJoints[joint][axis],range,joint+' '+axis)
})

test('Studio sliders use the active bounds and Reset clears a paused test',t=>{
  const doc=makeDocument('<body>'),root=doc.createElement('div'),title=doc.createElement('h2')
  root.append(title);doc.body.append(root);title.after=node=>root.append(node)
  const old=globalThis.document
  globalThis.document=doc
  t.after(()=>{globalThis.document=old})
  const query=root.querySelectorAll.bind(root),create=doc.createElement
  root.querySelectorAll=s=>s===':scope > .group'?[]:query(s)
  root.querySelector=s=>s==='h2'?title:query(s)[0]
  doc.createElement=tag=>{
    const node=create(tag)
    if(tag==='select')Object.defineProperty(node,'options',{get:()=>node.children})
    if(tag==='input')Object.defineProperty(node,'previousElementSibling',{get:()=>node.parentNode.children[0]})
    return node
  }
  const s=createWorld()
  s.paused=true
  const panel=residentInspector({who:'Leo',room:{s,h:{},send:()=>assert.fail('preview must not send')}},root)
  panel.pick('Body')
  const inputs=root.querySelector('.test-fields').querySelectorAll('input')
  assert.deepEqual(inputs.map(input=>[input.min,input.max]),Object.values(jointLimits))
  const index=inputs[Object.keys(jointLimits).indexOf('leftIndex')]
  index.value=90;index.oninput()
  assert.equal(panel.preview(s).people.Leo.jointPreview.leftIndex,90)
  assert.equal(s.people.Leo.jointPreview,undefined)
  index.value=0;index.oninput()
  assert.equal(panel.preview(s),s)
  index.value=90;index.oninput()
  root.querySelectorAll('button').find(b=>b.dataset.enLabel==='Reset').click()
  assert.equal(panel.preview(s),s)
  assert.equal(index.value,'0')
})

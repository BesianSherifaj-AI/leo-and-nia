import {test} from 'node:test'
import assert from 'node:assert/strict'
import {openSync,readSync,closeSync} from 'node:fs'
import {residentInspector} from '../web/residentpanel.js'
import {faceMuscles} from '../web/facemuscle.js'
import {makeDocument,visible} from './screen-dom.mjs'

function glbJSON(path){
  const fd=openSync(new URL(path,import.meta.url),'r')
  try{
    const head=Buffer.alloc(20)
    assert.equal(readSync(fd,head,0,head.length,0),head.length)
    assert.equal(head.toString('ascii',0,4),'glTF')
    assert.equal(head.toString('ascii',16,20),'JSON')
    const json=Buffer.alloc(head.readUInt32LE(12))
    assert.equal(readSync(fd,json,0,json.length,20),json.length)
    return JSON.parse(json)
  }finally{closeSync(fd)}
}

for(const name of ['Leo','Nia']){
  test(name+' has no lid, brow or speech mechanism on either approved body',()=>{
    const id=name.toLowerCase()
    const detailed=glbJSON('../studio05/__ln_'+id+'.glb')
    const integrated=glbJSON('../web/models/rig/'+id+'.glb.1.bin')
    assert.deepEqual(detailed.meshes.map(m=>m.name),[name+' Studio'])
    assert.deepEqual(detailed.materials.map(m=>m.name),['Studio outfit','Face and hands','Features','Hair'])
    for(const [glb,joints] of [[detailed,53],[integrated,55]]){
      for(const mesh of glb.meshes){
        assert.equal(mesh.extras?.targetNames?.length??0,0,mesh.name)
        for(const p of mesh.primitives)assert.equal(p.targets?.length??0,0,mesh.name)
      }
      const bones=glb.skins[0].joints.map(i=>glb.nodes[i].name)
      assert.equal(bones.length,joints)
      assert.ok(bones.includes(joints===55?'head':'Head'))
      assert.deepEqual(bones.filter(b=>/lid|brow|jaw|lip|tongue|eye/i.test(b)),joints===55?['eye_l','eye_r']:[])
      assert.equal(glb.animations?.length??0,0)
    }
  })

  for(const paused of [false,true])test(name+' refuses misleading face previews '+(paused?'paused':'at 1x')+' and still allows Reset',t=>{
    const doc=makeDocument('<body>'),root=doc.createElement('div'),title=doc.createElement('h2')
    title.append(name);root.append(title);doc.body.append(root)
    t.mock.method(globalThis,'fetch',()=>assert.fail('face preview must stay local'))
    const old=globalThis.document
    globalThis.document=doc
    t.after(()=>{globalThis.document=old})
    const query=root.querySelectorAll.bind(root)
    root.querySelectorAll=s=>s===':scope > .group'?[]:query(s)
    root.querySelector=s=>s==='h2'?title:query(s)[0]
    title.after=node=>root.append(node)
    const create=doc.createElement
    doc.createElement=tag=>{
      const node=create(tag)
      if(tag==='select')Object.defineProperty(node,'options',{get:()=>node.children})
      if(tag==='input')Object.defineProperty(node,'previousElementSibling',{get:()=>node.parentNode.children[0]})
      return node
    }
    const s={paused,people:{[name]:{x:0,y:0,z:0,yaw:0,face:{pulls:{mouthSmileLeft:.2}}}},cast:{[name]:{}},show:{bodies:'real'}}
    const shots=[],views=[]
    const panel=residentInspector({who:name,room:{s,h:{},send:()=>assert.fail('preview must not send')},
      scene:{setShot:shot=>shots.push(shot)},look:view=>views.push(view)},root)
    panel.pick('Face')
    const group=root.querySelector('.resident-detail'),fields=group.querySelector('.test-fields')
    const ranges=fields.querySelectorAll('input'),side=group.querySelector('select')
    const range=label=>fields.querySelectorAll('label').find(el=>el.textContent.startsWith(label)).querySelector('input')
    const click=label=>group.querySelectorAll('button').find(b=>b.textContent===label).click()
    function preview(input){
      if(!input.disabled){input.value=100;input.oninput()}
      return panel.preview(s)
    }
    side.value='both'
    assert.equal(ranges.length,Object.keys(faceMuscles).length)
    const claims=['shut eyelid','lift outer brow'].filter(label=>{
      const previewed=preview(range(label))!==s
      click('Reset')
      return previewed
    })
    assert.deepEqual(claims,[],'these sliders claim 100% on a fixed face')
    assert.ok(ranges.every(input=>input.disabled))
    assert.ok(side.disabled)
    assert.match(visible(doc),/not available on the detailed body yet/i)
    click('Frame face')
    assert.equal(views.at(-1),'Test')
    assert.equal(shots.at(-1).fov,30)
    click('Reset')
    assert.equal(panel.preview(s),s)
    assert.ok(ranges.every(input=>input.value==='0'))

    s.show.bodies='simple'
    panel.refresh()
    assert.ok(!side.disabled)
    assert.equal(ranges.filter(input=>!input.disabled).length,1)
    assert.equal(range('shut eyelid').disabled,false)
    assert.doesNotMatch(visible(doc),/not available on the detailed body yet/i)
    assert.match(visible(doc),/Simple mode.*eyelid/i)
    const eye=preview(range('shut eyelid')).people[name].face.v
    assert.equal(eye.eyeBlinkLeft,1)
    assert.equal(eye.eyeBlinkRight,1)
    click('Reset')
    assert.equal(preview(range('lift outer brow')),s)
    s.show.bodies='real'
    s.cast[name].look={body:name==='Leo'?'woman':'man'}
    panel.refresh()
    const brow=preview(range('lift outer brow')).people[name].face.pulls
    assert.ok(brow.browOuterUpLeft>.9&&brow.browOuterUpRight>.9)
    assert.equal(brow.eyeBlinkLeft,undefined)
    assert.equal(brow.eyeBlinkRight,undefined)
    s.cast[name].look=undefined
    assert.equal(panel.preview(s),s)
    panel.refresh()
    assert.equal(panel.preview(s),s)
    assert.ok(ranges.every(input=>input.disabled&&input.value==='0'))
    assert.deepEqual(s.people[name].face.pulls,{mouthSmileLeft:.2})
  })
}

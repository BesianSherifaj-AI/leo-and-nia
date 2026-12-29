import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {aimSceneEye,sceneCrowdCounter} from '../web/scene.js'
import {eyeSheet} from '../web/sight.js'
import {eyeLayout,zoomFov} from '../web/eyeframe.js'
import {viewport} from '../web/picture-tasks.js'
import {newCloth,clothSnapshot} from '../web/cloth-panel.js'
import {createClothView} from '../web/cloth-view.js'

const vec=(...v)=>new T.Vector3(...v)
const exact=sceneCrowdCounter(true),fast=sceneCrowdCounter()
const tier=n=>n>8?2:n>4?1:0
const people=Array.from({length:29},(_,i)=>[String(i),{root:{
  position:vec(5*Math.sin(i*2),0,4*Math.cos(i*3)),scale:{y:.8+(i%5)*.12},visible:i%7!==0
}}])
function camera(i){
  const {w,h}=eyeLayout(['small','normal','large'][i%3]).view
  const c=i%10===0?new T.OrthographicCamera(-8,8,6,-6,.05,80):
    new T.PerspectiveCamera(i%10===1?35:70,w/h,.025,320)
  const a=i*2.39996323
  c.position.set(3*Math.cos(a),c.isOrthographicCamera?40:1.6,3*Math.sin(a))
  c.rotation.set(c.isOrthographicCamera?-Math.PI/2:.45*Math.cos(a),a,0,'YXZ')
  c.updateMatrixWorld()
  return c
}

test('100 deterministic player and eye views agree with the exact body detail thresholds',()=>{
  const views=Array.from({length:100},(_,i)=>camera(i))
  const tiers=new Set()
  for(const cam of views){
    for(const n of [0,1,3,4,5,8,9,15,29]){
      const cast=people.slice(0,n),level=tier(exact(cam,cast))
      assert.equal(tier(fast(cam,cast)),level)
      tiers.add(level)
    }
  }
  assert.equal(tiers.size,3)
  // Warm both paths and report medians. Timing does not determine pass/fail.
  const cast=people.slice(0,3)
  function sample(count){
    let sum=0
    const start=performance.now()
    for(let j=0;j<200;j++)for(const cam of views)sum+=tier(count(cam,cast))
    const ms=performance.now()-start
    assert.equal(sum,0)
    return ms
  }
  sample(exact);sample(fast)
  const median=fn=>Array.from({length:7},()=>sample(fn)).sort((a,b)=>a-b)[3].toFixed(3)
  console.log('20,000 three-person crowd checks, median ms, exact',median(exact),'bounded',median(fast))
})

test('resident preparation encloses the actual sight tiles even while the player viewport sleeps',()=>{
  const display=viewport({clientWidth:0,clientHeight:0},()=>assert.fail('viewer woke'))
  display.sleep(true)
  assert.equal(display.frame({},'Orbit'),false)
  const old=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>({fillRect(){},fillText(){},drawImage(){}}),toDataURL(){}})}
  try{
    for(let i=0;i<100;i++){
      const view=['wide','around','mirror','camera','phone','telescope','read','moment','closer','whole'][i%10]
      const optic=['camera','mirror','phone'].includes(view)?
        {x:7,y:2,z:-5,yaw:i*.7,pitch:.28,near:view==='mirror'?1.25:undefined,field:68,mirror:view==='mirror'}:undefined
      const scope=view==='telescope'?{fov:6}:null
      const tags={view,optic,zoom:1+i%4},at=vec(-5,1,4)
      const original=camera(2+i*10),prepared=original.clone()
      if(scope)prepared.fov=original.fov=scope.fov*1.06
      aimSceneEye(prepared,scope,tags,1,at)
      prepared.updateProjectionMatrix();prepared.updateMatrixWorld()
      if(!optic)original.fov=zoomFov(original.fov,tags.zoom)
      if(!scope)original.lookAt(at)
      original.updateProjectionMatrix();original.updateMatrixWorld()
      const compare=(tile,index)=>{
        const expected=prepared.clone()
        if(view==='around')expected.rotation.set(0,prepared.rotation.y-index*Math.PI/2,0,'YXZ')
        expected.updateMatrixWorld()
        assert.ok(tile.position.distanceTo(expected.position)<1e-9,view)
        assert.ok(tile.quaternion.angleTo(expected.quaternion)<1e-6,view)
        assert.equal(tile.near,expected.near)
        assert.equal(tile.aspect,expected.aspect)
        if(!index)assert.equal(tile.fov,expected.fov)
        for(const x of [-1,1])for(const y of [-1,1]){
          const edge=vec(x,y,0).unproject(tile).project(expected)
          assert.ok(Math.max(Math.abs(edge.x),Math.abs(edge.y))<1.000001,view)
        }
        assert.equal(tier(fast(expected,people)),tier(exact(expected,people)))
        return {}
      }
      if(view==='moment')compare(original,0)
      else eyeSheet(original,{...tags,zoom:1},compare)
    }
  }finally{
    display.dispose()
    if(old===undefined)delete globalThis.document
    else globalThis.document=old
  }
})

test('panel bounds follow a new revision in direct and snapshot views and hide in practice',()=>{
  const scene=new T.Scene(),resources=new Set()
  const panel=createClothView(scene,r=>{resources.add(r);return r}),c=newCloth()
  const g=panel.mesh.geometry
  panel.update(c)
  const first=g.boundingSphere.clone()
  c.pos[2]+=3;c.rev++
  panel.update(c)
  const moved=g.boundingSphere.clone()
  assert.ok(!first.equals(moved))
  panel.update(null)
  assert.equal(panel.mesh.parent.visible,false)
  panel.update(clothSnapshot(c))
  assert.equal(panel.mesh.parent.visible,true)
  assert.ok(moved.equals(g.boundingSphere))
  for(const r of resources)r.dispose()
})

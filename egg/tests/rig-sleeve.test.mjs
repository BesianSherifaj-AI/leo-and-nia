import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {loadHuman} from '../web/human.js'
import {Matrix4,Ray,Vector3} from '../web/vendor/three.module.min.js'

test('Leo’s fitted sleeves cover both upper arms through bends, reaches and muscle contraction',async t=>{
  const parts=[1,2].map(n=>new URL('../web/models/rig/leo.glb.'+n+'.bin',import.meta.url).href)
  t.mock.method(globalThis,'fetch',async path=>{
    const url=new URL(path)
    url.search=''
    assert.ok(parts.includes(url.href))
    return new Response(await readFile(url))
  })
  const body=await loadHuman('leo',{},{integrated:true,quality:'high'})
  t.after(()=>body.dispose())
  const shirt=body.model.getObjectByName('Near_Shirt'),skin=body.model.getObjectByName('Near_Skin')
  shirt.visible=false
  assert.equal(await body.wear.set(['hoodie']),false)
  assert.ok(shirt.visible&&skin.visible)
  await body.wear.set([])
  assert.equal(shirt.geometry.index.count,29565*3)
  assert.equal(skin.geometry.index.count,69126*3)
  const {position,skinWeight}=shirt.geometry.attributes
  for(let i=0;i<position.count;i++){
    let sum=0
    for(let k=0;k<4;k++){
      const weight=skinWeight.getComponent(i,k)
      assert.ok(weight>=0&&weight<=1)
      sum+=weight
    }
    assert.ok(Math.abs(sum-1)<1e-5)
  }
  for(const side of ['l','r']){
    const upper=body.bones['upperarm_'+side],lower=body.bones['lowerarm_'+side],sign=side==='l'?1:-1
    const shoulder=upper.quaternion.clone(),elbow=lower.quaternion.clone()
    const joint=skin.skeleton.bones.indexOf(upper)
    const {position:p,skinWeight:w,skinIndex:j}=skin.geometry.attributes
    // Include front and rear upper-arm surfaces. Keep away from the open cuff.
    const samples=[]
    for(let i=0;i<p.count;i++){
      if(p.getX(i)*sign<.194||p.getX(i)*sign>.291||Math.abs(p.getZ(i))<.036||p.getY(i)<1.242||p.getY(i)>1.333)continue
      if([0,1,2,3].some(k=>j.getComponent(i,k)===joint&&w.getComponent(i,k)>.78))samples.push(i)
    }
    assert.ok(samples.length>=200)
    const cloth=Array.from({length:position.count},(_,i)=>new Vector3().fromBufferAttribute(position,i))
    const flank=cloth.filter(v=>Math.abs(v.y-1.15)<.005&&Math.abs(v.z)<.055)
    const width=Math.max(...flank.map(v=>v.x*sign))
    assert.ok(width>.19&&width<.21,side+' side panel '+width)
    const triangles=[],index=shirt.geometry.index.array
    for(let i=0;i<index.length;i+=3){
      const a=cloth[index[i]]
      if(a.x*sign>.1&&a.y>1.08)triangles.push([a,cloth[index[i+1]],cloth[index[i+2]]])
    }
    const ray=new Ray(),hit=new Vector3()
    for(const [lift,out,bend] of [[0,0,0],[.23,0,1.52],[.44,0,1.2],[.74,0,.8],[1,0,.7],[-.4,0,.45],[.2,.4*sign,.55]]){
      upper.quaternion.copy(shoulder)
      lower.quaternion.copy(elbow)
      upper.rotateX(lift);upper.rotateZ(out);lower.rotateX(bend)
      for(const [muscle,effort] of [['deltoid_front',.48],['biceps',.87],['forearm_flexors',.52]])
        body.muscles.tense(muscle,'both',lift?effort:0)
      for(let i=0;i<90;i++)body.muscles.update(1/60,{})
      body.root.updateMatrixWorld(true)
      // In the posed upper-arm frame a short outward ray must hit the sleeve.
      const frame=new Matrix4().multiplyMatrices(upper.matrixWorld,skin.skeleton.boneInverses[joint]).multiply(skin.bindMatrix).invert()
      const at=(mesh,i,v)=>mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld).applyMatrix4(frame)
      for(let i=0;i<cloth.length;i++)at(shirt,i,cloth[i])
      for(const i of samples){
        at(skin,i,ray.origin)
        ray.direction.set(0,0,Math.sign(p.getZ(i)))
        const {x,y}=ray.origin
        let distance=Infinity
        for(const [a,b,c] of triangles){
          if(x<Math.min(a.x,b.x,c.x)||x>Math.max(a.x,b.x,c.x)||y<Math.min(a.y,b.y,c.y)||y>Math.max(a.y,b.y,c.y))continue
          if(ray.intersectTriangle(a,b,c,false,hit))distance=Math.min(distance,hit.distanceTo(ray.origin))
        }
        assert.ok(distance>.001&&distance<.06,side+' vertex '+i+' lift '+lift+' gap '+distance)
      }
    }
    upper.quaternion.copy(shoulder)
    lower.quaternion.copy(elbow)
  }
})

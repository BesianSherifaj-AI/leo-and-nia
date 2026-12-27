import {test} from 'node:test'
import assert from 'node:assert/strict'
import {activity} from './lab/movement-live.mjs'
import {movementRig} from './lab/movement-rig.mjs'
import {createMotion} from '../web/motion.js'
import {createFace} from '../web/face.js'
import {playingFingers} from '../web/fingering.js'
import {Vector3} from '../web/vendor/three.module.min.js'

// Check the live fitted rig all the way through each approach. Exempt only
// the contacting chain and only the two samples straddling the event.
for(const job of ['telescope','building','driving','guitar']){
  test(job+' blends the approach without losing support or shifting contacts',async()=>{
    const {p,s,n,step}=activity(job),body=await movementRig(n)
    body.model.userData.fit={studio:true};body.shapes=[]
    const motion=createMotion(body,{defer:true}),face=createFace(body,{name:n})
    const info={dt:1/60,t:0,alive:true,name:n,s}
    const names=['head','neck_01','spine_03','pelvis',...['l','r'].flatMap(k=>
      ['clavicle','upperarm','lowerarm','hand','thigh','calf','foot','ball'].map(part=>part+'_'+k))]
    const chains=names.map(k=>({k,bone:body.bones[k],at:new Vector3(),v:new Vector3()}))
    const x=new Vector3(),v=new Vector3()
    let placed=0,press=0,lastHit=false,contacts=0
    for(let i=0;i<=1200;i++){
      if(i)step(1)
      const blocks=p.action?.ok||0,pedal=p.pedals?.press||0
      const hit=job==='building'?blocks>placed:job==='driving'&&pedal!==press
      if(!p.ride)assert.ok(p.feet.left.support||p.feet.right.support,'lost both soles at '+i)
      info.t=s.time
      motion.update(p,info);face.update(p,info);body.settle(p);motion.finish(p,info)
      body.root.updateMatrixWorld(true)
      for(const b of chains){
        x.setFromMatrixPosition(b.bone.matrixWorld)
        v.subVectors(x,b.at).multiplyScalar(60)
        if(i>1){
          const accel=v.distanceTo(b.v)*60
          const contact=(hit||lastHit)&&(job==='building'?/^(upperarm|lowerarm|hand)_r$/:/^(foot|ball)_r$/).test(b.k)
          assert.ok(Number.isFinite(accel)&&(accel<=90||contact),b.k+' at '+(i-1)+' accelerated at '+accel)
        }
        b.at.copy(x);b.v.copy(v)
      }
      if(job==='guitar')for(const q of playingFingers(s,n)){
        if(!q.down)continue
        const digit=['thumb','index','middle','ring','pinky'][q.finger-1]
        const pad=p.motor[q.hand].pads[digit]
        assert.ok(pad&&x.copy(pad).distanceTo(q.point)<1e-6,'missed '+digit+' at '+i)
        contacts++
      }
      if(job==='building'&&hit||job==='telescope'&&p.action?.bowed===1||job==='driving'&&p.action?.op==='drive'){
        x.fromArray(body.marks.palm_r).applyMatrix4(body.bones.hand_r.matrixWorld)
        assert.ok(x.distanceTo(p.hand)<.008,'missed working palm at '+i)
        contacts++
      }
      placed=blocks;press=pedal;lastHit=hit
    }
    assert.ok(contacts>0)
  })
}

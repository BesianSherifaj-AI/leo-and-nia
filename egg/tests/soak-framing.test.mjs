// Three stream pictures of the three-hour run: the back of a screen over most of the frame,
// a lamp arm across a face, and a name under the goal panel. Geometry only, no renderer.
import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from '../web/vendor/three.module.min.js'
import {body,hidden,safe,tagAreas} from '../web/framing.js'
import {solids} from '../web/places.js'

// Does the straight line from a to b pass through the box lo..hi?
function through(a,b,[lo,hi]){
  let from=0,to=1
  for(let i=0;i<3;i++){
    const d=b[i]-a[i]
    if(Math.abs(d)<1e-9){if(a[i]<lo[i]||a[i]>hi[i])return false;continue}
    let u=(lo[i]-a[i])/d,v=(hi[i]-a[i])/d
    if(u>v)[u,v]=[v,u]
    from=Math.max(from,u);to=Math.min(to,v)
  }
  return from<=to
}
// Parts of models/computer.glb as they stand in the room: x = desk.x + model z, z = desk.z - model x.
const parts=desk=>({
  lampHead:[[desk.x-.013,1.454,desk.z-.489],[desk.x+.139,1.591,desk.z-.344]],
  lampArm:[[desk.x+.066,1.40,desk.z-.70],[desk.x+.159,1.52,desk.z-.57]],
  screen:[[desk.x-.18,.9,desk.z-.36],[desk.x-.155,1.31,desk.z+.36]],
  upright:[[desk.x-.199,.84,desk.z+.383],[desk.x-.062,1.40,desk.z+.693]]
})
const nia=()=>({people:{Nia:{x:-3.3,y:0,z:1,yaw:-Math.PI/2}},pcs:{nia:{}}})
// Every lens position on four rings and four heights around the head, as a face shot of that person.
function* marks(s,name,station){
  const b=body(s,name)
  for(const interview of [false,true])for(let a=0;a<360;a+=3)for(const far of [1.3,1.7,2.2,2.8])for(const y of [1.2,1.4,1.55,1.7]){
    const r=a*Math.PI/180,pos=[b.eye[0]+far*Math.sin(r),y,b.eye[2]+far*Math.cos(r)]
    yield {b,v:{name,pos,target:b.eye,room:true,mm:50,aspect:16/9,cast:[b],type:'medium',k:'computer',station,interview}}
  }
}

test('no accepted shot of Nia at her desk has the lamp across her eyes',()=>{
  const s=nia(),desk=parts(solids['nia computer'])
  let accepted=0
  for(const {b,v} of marks(s,'Nia','nia computer')){
    if(!safe(s,v))continue
    accepted++
    for(const eye of [b.eye,...b.eyes])for(const part of [desk.lampHead,desk.lampArm])
      assert.equal(through(v.pos,eye,part),false,'lens '+v.pos.map(x=>x.toFixed(2))+(v.interview?' interview':''))
  }
  assert.ok(accepted>1500,'the desk can still be filmed: '+accepted)
})
test('no accepted shot looks at her through the back of her own screens',()=>{
  const s=nia(),at=solids['nia computer'],desk=parts(at)
  let accepted=0,front=0
  for(const {b,v} of marks(s,'Nia','nia computer')){
    if(!safe(s,v))continue
    accepted++
    if(v.pos[0]>=at.x-.155){front++;continue}
    // A face shot may show the face over the upper edge of a screen: then the eyes are the witnesses,
    // and how much of the frame the back may take is the next test. Any other shot shows the whole head.
    for(const point of v.interview?[b.eye,...b.eyes]:[b.eye,...b.eyes,...b.points])for(const part of [desk.screen,desk.upright])
      assert.equal(through(v.pos,point,part),false,'lens '+v.pos.map(x=>x.toFixed(2))+(v.interview?' interview':''))
  }
  assert.ok(front>1000&&accepted>front,'chair side '+front+', other side '+(accepted-front))
})
test('the back of a screen may not fill the frame, the front of it may',()=>{
  // The picture of minute 95: a low lens behind the screens, the face over their upper edge.
  const s={people:{Nia:{x:-3.3,y:0,z:1,yaw:-Math.PI/2,seated:'computer'}},pcs:{nia:{}}},b=body(s,'Nia')
  const shot=pos=>({name:'Nia',pos,target:b.eye,room:true,mm:35,aspect:16/9,cast:[b],type:'medium',k:'computer',station:'nia computer',interview:true})
  const behind=[-4.75,1.38,1.0]
  assert.equal(hidden(s,behind,b.eyes[0]),false,'the eyes themselves are free over the edge')
  assert.equal(safe(s,shot(behind)),false)
  // From the chair side the screens are the subject's own desk and stay in the picture.
  assert.equal(safe(s,shot([-1.9,1.5,1.0])),true)
})
test('the upright second screen is solid for a shot of somebody else',()=>{
  for(const [station,extra] of [['computer',{}],['nia computer',{pcs:{nia:{}}}]]){
    const s={people:{},...extra},at=solids[station]
    const from=[at.x+1.2,1.15,at.z+.54],to=[at.x-.9,1.15,at.z+.54]
    assert.equal(hidden(s,from,to),true,station)
    assert.equal(hidden(s,from,to,station),false,station+' stays part of a shot of its own user')
  }
})
test('both desks carry the same lamp',()=>{
  for(const [station,extra] of [['computer',{}],['nia computer',{pcs:{nia:{}}}]]){
    const s={people:{},...extra},at=solids[station],head=[at.x+.063,1.52,at.z-.42]
    const from=[head[0]+.9,1.52,head[2]],to=[head[0]-.9,1.52,head[2]]
    assert.equal(hidden(s,from,to),true,station)
    assert.equal(hidden(s,from,to,station),true,station+': also for a shot of somebody at that desk')
  }
})

function camera(position,target,fov=46,aspect=16/9){
  const c=new PerspectiveCamera(fov,aspect,.03,300)
  c.position.set(...position);c.lookAt(...target);c.updateMatrixWorld()
  return (x,y,z)=>{
    const p=new Vector3(x,y,z).applyMatrix4(c.matrixWorldInverse)
    if(p.z>-.2)return null
    p.applyMatrix4(c.projectionMatrix)
    return {x:(p.x+1)/2,y:(1-p.y)/2}
  }
}
const overlaps=(a,b)=>a[0]<b[2]+.008&&a[2]>b[0]-.008&&a[1]<b[3]+.012&&a[3]>b[1]-.012   // as in live.js
test('the name above a head is an area the panels keep off',()=>{
  // The last picture of the run: Leo close to the lens, his name at the upper edge, right of the middle.
  const project=camera([0,1.6,1.2],[0,1.6,0]),tag={at:[.38,2.063,0],height:.096,ratio:(160+27*3)/108}
  const [area]=tagAreas([tag],project,16/9)
  const centre=project(...tag.at)
  assert.ok(centre.x>area[0]&&centre.x<area[2]&&centre.y>area[1]&&centre.y<area[3])
  // Twice as wide as high on the sprite, so wider than high on a 16:9 screen too.
  const w=(area[2]-area[0])*16/9,h=area[3]-area[1]
  assert.ok(Math.abs(w/h-tag.ratio)<.01,w/h+' against '+tag.ratio)
  // The goal panel of the stream in its first corner, as measured in that picture (1280 x 720).
  const goal=[948/1280,36/720,1228/1280,112/720],title=[52/1280,36/720,430/1280,80/720]
  assert.ok(area[2]>goal[0]&&area[3]>goal[1],'this test needs the name under the panel: '+area.map(v=>v.toFixed(3)))
  assert.equal(overlaps(goal,area),true,'so the panel has to take another corner')
  assert.equal(overlaps(title,area),false)
})
test('names behind the lens or outside the picture reserve nothing',()=>{
  const project=camera([0,1.5,2.2],[0,1.5,0])
  assert.deepEqual(tagAreas([{at:[0,1.9,4],height:.1,ratio:2.2},{at:[9,1.9,0],height:.1,ratio:2.2}],project,16/9),[])
  assert.deepEqual(tagAreas(undefined,project,16/9),[])
  assert.equal(tagAreas([{at:[0,1.9,0],height:.1,ratio:2.2}],project,16/9).length,1)
})

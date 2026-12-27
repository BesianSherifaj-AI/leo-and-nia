import assert from 'node:assert/strict'
import * as T from '../web/vendor/three.module.min.js'
import {createInstruments} from '../web/instrumentview.js'
import {performanceOf} from '../web/instruments.js'
import {applyMusicPose,layouts,fingering,playingFingers,playingHands,placement,worldPoint,jumpTime} from '../web/fingering.js'
import * as engine from '../web/engine.js'

const key=(m,hand,t=0,d=.2)=>[t,m,d,.6,'piano','1',{hand}]
for(const [id,l] of Object.entries(layouts)){
  if(id==='voice'||id==='clap')continue
  for(let i=l.min;i<=l.max;i++)assert.ok(l.notes[i]?.length,id+' '+i)
}
assert.equal(Object.values(layouts.piano.notes).filter(([k])=>k.black).length,36)
assert.equal(fingering([key(33,'left'),key(86,'left')]).issues.length,1)
assert.equal(fingering([key(33,'left'),key(86,'right')]).issues.length,0)
assert.equal(fingering([key(33,'left'),key(86,'left',.04)]).issues.length,1)
assert.ok(jumpTime('piano',[-.3,0,0],[.3,0,0])>.15)
assert.ok(fingering([key(33,'left',0,.01),key(86,'left',.04)]).issues[0].includes('jump'))
assert.ok(fingering([[0,38,1,.6,'guitar']]).issues.length)
const guitar=fingering([40,47,52,56,59,64].map(m=>[0,m,.24,.62,'guitar']))
assert.equal(guitar.issues.length,0)
assert.equal(new Set(guitar.targets.filter(q=>q.role==='pluck').map(q=>q.string)).size,6)
assert.equal(fingering([36,38,42].map(m=>[0,m,.1,.62,'drums'])).issues.length,0)
assert.ok(fingering([38,42,49].map(m=>[0,m,.1,.62,'drums'])).issues.length)

const room=new T.Group(),parts={}
const update=createInstruments({room,parts,keep:r=>r,contact(){}})
// The instruments are built in slices of two milliseconds, so a busy PC needs more pictures for them.
for(let i=0;i<4000&&Object.keys(parts).length<7;i++)update({})
assert.equal(Object.keys(parts).length,7)
const keyboard=parts.piano.children.find(m=>m.isInstancedMesh&&m.count===88)
const getY=m=>{const mat=new T.Matrix4();keyboard.getMatrixAt(m-21,mat);return mat.elements[13]}
const rest=getY(67)
const s=engine.createWorld(),p=s.people.Leo
Object.assign(p,{x:-4.87,z:.9,yaw:-Math.PI/2})
engine.snapPose(s,'Leo')
engine.enqueue(s,'Leo',[{op:'perform',notes:[[.56,67,.3,.7]]}])
let press,contact,release,peak=0,capError=0
const untouched={normal:{x:0,y:1,z:0},curl:{}},before=structuredClone(untouched)
applyMusicPose(s,'Leo','right',untouched)
assert.deepEqual(untouched,before)
for(let i=0;i<68;i++){
  engine.tick(s,1/60);update(s)
  const elapsed=s.time-s.tune.at,down=getY(67)<rest-.003
  const [f]=playingFingers(s,'Leo')
  if(down&&press==null)press=elapsed
  if(press!=null&&!down&&release==null)release=elapsed
  if(f?.down===1){
    contact??=elapsed
    const matrix=new T.Matrix4()
    keyboard.getMatrixAt(67-21,matrix)
    const top=new T.Vector3(0,.5,(.242-.187)/.15).applyMatrix4(matrix)
    capError=Math.max(capError,Math.abs(f.point.y-top.y))
    assert.equal(p.motor.right.normal.y,-1)
    assert.ok(p.motor.right.musicAim)
    const h=playingHands(s,'Leo').right
    peak=Math.max(peak,Math.hypot(h.x-p.hand.x,h.y-p.hand.y,h.z-p.hand.z))
  }
}
assert.ok(Math.abs(press-.56)<.04&&Math.abs(contact-.56)<.04&&Math.abs(release-.86)<.04)
const delay=performanceOf([.56,67,.3,.7]).delay
assert.ok(Math.abs(press-.56-delay)<.04&&peak<.01&&capError<.001)
assert.equal(p.motor.right.musicAim,undefined)
s.instruments={guitar:{by:'Leo'}}
update(s);room.updateMatrixWorld(true)
const a=layouts.guitar.notes[54][0].at,w=worldPoint(a,placement(s,'guitar'))
assert.ok(parts.guitar.localToWorld(new T.Vector3(...a)).distanceTo(new T.Vector3(w.x,w.y,w.z))<1e-6)
let calls=0,triangles=0
room.traverse(m=>{if(m.isMesh){calls++;triangles+=m.geometry.index.count/3*(m.count||1)}})
console.log('instrumentview fail 0',JSON.stringify({press,contact,release,peak,capError,delay,calls,triangles}))

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,halt,snapPose,tick} from '../web/engine.js'
import {movementRig} from './lab/movement-rig.mjs'
import {createMotion} from '../web/motion.js'
import {readFileSync} from 'node:fs'
import {bodyPose,residentSize} from '../web/bodies.js'
import {Matrix4,Vector3} from '../web/vendor/three.module.min.js'
import {segmentDistance2} from '../web/limits.js'
import {hugContact,resolvePartners} from '../web/motion/partner.js'
import {god} from '../web/god.js'
import {handActivity,restPalm} from '../web/hands.js'
import {compile} from '../web/agent.js'
import {createLife} from '../web/life.js'

const names=['Leo','Nia'],dt=1/60
function pair(kind,d,pats,owner=0){
  const s=createWorld()
  for(const [i,n] of names.entries()){
    Object.assign(s.people[n],{x:(i-.5)*d,z:0,yaw:(.5-i)*Math.PI})
    snapPose(s,n)
    const to=names[1-i]
    enqueue(s,n,[kind==='legacy'?{op:'highfive',target:to}:{op:'greet',kind,to,pats:i===owner?pats:undefined}])
  }
  return s
}
const at=(r,k)=>new Vector3().setFromMatrixPosition(r.bones[k].matrixWorld)
function limbs(r){
  const arms=[]
  for(const side of ['_r','_l']){
    const e=at(r,'lowerarm'+side),w=at(r,'hand'+side)
    // Forearms taper towards the wrist crease.
    const lower=e.clone().lerp(w,.76)
    const size=r.root.scale.x
    arms.push([at(r,'upperarm'+side),e,.047*size],[e,lower,.039*size],[lower,w,.023*size])
  }
  return arms
}
// Independently skin the upper body at the hold. A solver can hit its own
// goal perfectly while missing the other person's actual shirt or shoulder.
function surface(r){
  const bytes=readFileSync(new URL('../web/models/body-'+r.who+'.glb',import.meta.url))
  const length=bytes.readUInt32LE(12),g=JSON.parse(bytes.toString('utf8',20,20+length))
  function data(id){
    const a=g.accessors[id],v=g.bufferViews[a.bufferView]
    const Type=({5121:Uint8Array,5123:Uint16Array,5126:Float32Array})[a.componentType]
    const start=bytes.byteOffset+28+length+(v.byteOffset||0)+(a.byteOffset||0)
    return new Type(bytes.buffer,start,a.count*({VEC3:3,VEC4:4,MAT4:16})[a.type])
  }
  const skin=g.skins[0],bind=data(skin.inverseBindMatrices)
  const posed=skin.joints.map((id,i)=>new Matrix4().multiplyMatrices(
    r.bones[g.nodes[id].name].matrixWorld,new Matrix4().fromArray(bind,16*i)))
  const back=[],chest=[],shoulder=[],v=new Vector3(),temp=new Vector3()
  for(const name of ['Near_Shirt','Near_Arms']){
    const a=g.meshes.find(m=>m.name===name).primitives[0].attributes
    const pos=data(a.POSITION),joints=data(a.JOINTS_0),weights=data(a.WEIGHTS_0)
    for(let i=0;i<pos.length/3;i++){
      v.fromArray(pos,3*i)
      const h=v.y-(r.who==='leo'?1.415:1.302)
      if(h<-.20||h>.105||Math.abs(v.x)>.235)continue
      const point=new Vector3()
      for(let j=4*i;j<4*i+4;j++)if(weights[j]){
        point.addScaledVector(temp.copy(v).applyMatrix4(posed[joints[j]]),weights[j])
      }
      if(h>-.02&&v.x>.065)shoulder.push(point)
      if(name==='Near_Shirt'&&v.z<-.025)back.push(point)
      if(name==='Near_Shirt'&&v.z>.066&&Math.abs(v.x)<.14)chest.push(point)
    }
  }
  return {back,chest,shoulder}
}
const near=(points,p)=>points.reduce((d,v)=>Math.min(d,p.distanceTo(v)),Infinity)
function checkSurfaces(rigs,kind,t){
  const hug=kind==='hug',surfaces=rigs.map(surface),pads=[],wrists=[]
  for(const [i,r] of rigs.entries()){
    const points=surfaces[1-i][hug?'back':'shoulder']
    for(const k of hug?['_r','_l']:['_r']){
      const wrist=at(r,'hand'+k),elbow=at(r,'lowerarm'+k),m=r.bones['hand'+k].matrixWorld
      const palm=new Vector3(...r.marks['palm'+k]).applyMatrix4(m)
      const normal=new Vector3(...r.marks['palmNormal'+k]).transformDirection(m)
      const gap=near(points,palm),clear=near(points,wrist)
      pads.push(Math.round(1000*gap));wrists.push(Math.round(1000*clear))
      assert.ok(Math.abs(gap-.016)<.008,r.who+k+' palm to skin '+gap)
      assert.ok(clear>.018&&clear<.060,r.who+k+' wrist to skin '+clear)
      assert.ok(wrist.clone().sub(elbow).angleTo(palm.clone().sub(wrist))<1.17)
      if(hug){
        assert.ok((i?1:-1)*normal.x>.85)
        // Both of Leo's arms drape down, both of Nia's reach up.
        // A palm can hit a target even with a forearm pointing off the back.
        const forearm=wrist.clone().sub(elbow)
        assert.ok((i?1:-1)*forearm.y>.045*r.root.scale.x)
        assert.ok(Math.abs(forearm.normalize().x)<.85)
        assert.ok(near(points,elbow.clone().lerp(wrist,.5))<.14*r.root.scale.x)
        for(const finger of ['index','middle','ring','pinky']){
          const tip=at(r,finger+'_03'+k)
          assert.ok(near(points,tip)>.005*r.root.scale.x,r.who+k+' '+finger+' against shirt')
        }
      }else{
        assert.ok(normal.y<-.96&&elbow.y<wrist.y-.045)
        assert.ok(at(r,'middle_03_r').y<palm.y-.015)
      }
    }
  }
  t.diagnostic('palm centres to skin '+pads.join('/')+' mm, wrists '+wrists.join('/')+' mm')
  if(hug){
    // Roots face along X. Compare front surfaces at matching height and width.
    let chestGap=Infinity
    for(const a of surfaces[0].chest)for(const b of surfaces[1].chest){
      if(Math.abs(a.y-b.y)<.009&&Math.abs(a.z-b.z)<.009)chestGap=Math.min(chestGap,b.x-a.x)
    }
    t.diagnostic('chest gap '+(1000*chestGap).toFixed(1)+' mm')
    assert.ok(chestGap>-.005&&chestGap<.016)
    const [a,b]=rigs.map(r=>at(r,'head'))
    const scale=(rigs[0].root.scale.x+rigs[1].root.scale.x)/2
    assert.ok(Math.abs(a.x-b.x)<.08*scale&&Math.abs(a.z-b.z)>.22*scale)
  }
}
const heights=[[1.55,1.55],[1.95,1.95],[1.85,1.70],[1.70,1.85]]
for(const [kind,d,sizes=[1,1],height] of [['handshake',.86],['high five',.86],['hug',.53],['hug',.594],
  ['hug',.58,[.98,1.02]],['hug',.55,[1.02,.98]],
  ...heights.map(h=>['hug',.53,[],h]),
  ['shoulder touch',.58],['shoulder touch',.56,[.98,1.01]],['legacy',1.05]]){
  test(kind+(height?' '+height.join('/')+' m':'')+' at '+d+' m meets on both production binds and releases',async t=>{
    const s=pair(kind,d),rigs=await Promise.all(names.map(movementRig)),motions=rigs.map(r=>createMotion(r))
    for(const [i,n] of names.entries()){
      if(height){
        s.cast[n].look.height=height[i]
        sizes[i]=residentSize(rigs[i].who,s.cast[n].look)
      }else s.cast[n].look.size=sizes[i]
      rigs[i].root.scale.setScalar(sizes[i])
    }
    const scale=sizes[0]+sizes[1]
    let frames=0,error=0,armGap=Infinity,armSample,headGap=Infinity,torsoGap=Infinity
    let minBend=180,maxBend=0
    for(let j=0;j<225;j++){
      tick(s,dt)
      const people=names.map(n=>s.people[n])
      for(const [i,p] of people.entries()){
        motions[i].update(bodyPose(p,sizes[i]),{dt,alive:false,s,name:names[i]})
        rigs[i].root.updateMatrixWorld(true)
      }
      // The shoulder touch lays the hand on the figures the game draws; tests/contact-surface.test.mjs measures it there.
      if(j===60&&kind==='hug')checkSurfaces(rigs,kind,t)
      if(kind==='hug'&&(j===26||j===174)){
        // On entry and withdrawal the palms lead. A raised elbow here
        // used to pass in front of the other person's face.
        for(const k of ['_r','_l']){
          const r=rigs[0],e=at(r,'lowerarm'+k)
          assert.ok(e.y<at(r,'upperarm'+k).y-.10*sizes[0],'raised elbow at '+j)
        }
      }
      if(people.every(p=>!p.action))break
      if(!people.every(p=>p.action))continue
      const [a,b]=rigs.map(limbs)
      for(const [i,u] of a.entries())for(const [k,v] of b.entries()){
        const gap=Math.sqrt(segmentDistance2(u[0],u[1],v[0],v[1]))-u[2]-v[2]
        if(gap<armGap){armGap=gap;armSample=[j,i,k]}
      }
      headGap=Math.min(headGap,at(rigs[0],'head').distanceTo(at(rigs[1],'head'))-.111*scale)
      const [lo,hi]=['pelvis','spine_03'].map(k=>rigs.map(r=>at(r,k)))
      torsoGap=Math.min(torsoGap,Math.sqrt(segmentDistance2(lo[0],hi[0],lo[1],hi[1]))-.137*scale)
      for(const [i,arm] of [[0,b],[1,a]]){
        const head=at(rigs[i],'head')
        for(const [from,to,r] of arm){
          torsoGap=Math.min(torsoGap,Math.sqrt(segmentDistance2(from,to,lo[i],hi[i]))-.137*sizes[i]-r)
          headGap=Math.min(headGap,Math.sqrt(segmentDistance2(from,to,head,head))-.111*sizes[i]-r)
        }
      }
      if(!people.every(p=>p.action.contact))continue
      const hands=[]
      for(const [i,p] of people.entries()){
        const r=rigs[i]
        for(const k of kind==='hug'?['_r','_l']:['_r']){
          const palm=new Vector3(...r.marks['palm'+k]).applyMatrix4(r.bones['hand'+k].matrixWorld)
          error=Math.max(error,palm.distanceTo(bodyPose(p,sizes[i])[k==='_r'?'hand':'left']))
          if(k==='_r')hands.push(palm)
        }
      }
      if(kind==='hug'){
        if(!people.every((p,i)=>hugContact(people[1-i],p.hand)&&hugContact(people[1-i],p.left)))continue
        frames++
        for(const [i,r] of rigs.entries()){
          const p=people[i]
          assert.ok(p.y===0&&p.feet.left.support===1&&p.feet.right.support===1)
          assert.ok(p.motor.lean>0&&Math.abs(p.motor.turn)>.03)
          for(const k of ['_r','_l']){
            const shoulder=at(r,'upperarm'+k),e=at(r,'lowerarm'+k)
            const bend=shoulder.clone().sub(e).angleTo(at(r,'hand'+k).sub(e))*180/Math.PI
            minBend=Math.min(minBend,bend);maxBend=Math.max(maxBend,bend)
            assert.ok((i?1:-1)*(shoulder.y-e.y)>.03*sizes[i],r.who+k+' elbow height at '+j)
          }
        }
      }else if(kind==='shoulder touch'){
        if(people.every(p=>p.action.shoulderContact))frames++
      }else if(kind==='handshake'){
        if(people.every(p=>p.action.gripContact))frames++
      }else if(Math.abs(hands[0].distanceTo(hands[1])-.032)<.008)frames++
    }
    t.diagnostic('contact frames '+frames+', max palm error '+(error*1000).toFixed(2)+' mm, min arm clearance '+(armGap*1000).toFixed(2)+' mm, head '+(headGap*1000).toFixed(2)+' mm, torso '+(torsoGap*1000).toFixed(2)+' mm')
    assert.ok(frames>2&&error<.008)
    if(kind==='hug'){
      t.diagnostic('elbows '+minBend.toFixed(1)+' to '+maxBend.toFixed(1)+' degrees')
      assert.ok(minBend>=60&&maxBend<=100)
      assert.ok(frames>=90&&frames<99)
    }
    if(kind==='shoulder touch')assert.ok(frames>=24)
    assert.ok(names.every(n=>!s.people[n].action))
    assert.ok(armGap>=0&&headGap>=0&&torsoGap>=0,JSON.stringify({armGap,armSample,headGap,torsoGap}))
    for(const n of names)assert.ok(s.minds[n].result.ok)
  })
}
test('withdrawing or occupying either hand cancels the shared constraint immediately',()=>{
  for(const kind of ['hug','shoulder touch','handshake','high five','legacy']){
    const s=pair(kind,.58),{Leo:p,Nia:q}=s.people
    const hold=kind==='hug'||kind==='shoulder touch'
    for(let i=0;i<(kind==='shoulder touch'?84:hold?61:22);i++)tick(s,dt)
    if(hold)assert.ok(p.action.contact&&q.action.contact)
    if(kind==='hug')q.heldLeft='pen'
    else q.action=null
    const was=structuredClone([p.hand,q.hand,p.left,q.left])
    resolvePartners(s,dt)
    assert.deepEqual([p.hand,q.hand,p.left,q.left],was)
    if(kind==='hug')assert.ok(!hugContact(q,p.hand)&&!hugContact(p,q.left))
    if(kind==='shoulder touch')assert.equal(p.action.shoulderContact,false)
  }
})

test('a joined handshake releases both sides on stop or displacement',()=>{
  for(const how of ['stop','displacement','bring']){
    const s=pair('handshake',.86),{Leo:p,Nia:q}=s.people
    for(let i=0;i<48;i++)tick(s,dt)
    assert.ok(p.action?.contact&&q.action?.contact)
    if(how==='stop'){
      enqueue(s,'Leo',[{op:'go',to:{x:p.x,z:p.z}}]);halt(s,'Nia')
      assert.equal(p.queue[0]?.op,'go')
    }
    if(how==='displacement'){q.x+=2;tick(s,dt)}
    if(how==='bring'){
      god(s,{}).teleport('Nia',p)
      assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>=.62)
    }
    assert.equal(p.action,null)
    assert.equal(q.action,null)
    assert.ok(!p.motor.right.gripAxis&&!q.motor.right.gripAxis)
    for(let i=0;i<45;i++)tick(s,dt)
    for(const body of [p,q]){
      assert.ok(body.hand.y<.92&&body.left.y<.92)
      assert.equal(body.motor.right.busy,false)
      assert.equal(body.motor.left.busy,false)
    }
  }
})

test('interrupted handshake releases its elbow hints before music and a failed walk',()=>{
  const s=pair('handshake',.86),{Leo:p,Nia:q}=s.people
  s.people.You.away=true;s.open=true;s.locked=false
  for(const [name,to] of [['Leo','Nia'],['Nia','Leo']])enqueue(s,name,[{op:'greet',kind:'handshake',to}])
  for(let i=0;i<290;i++)tick(s,dt)
  for(const name of names)assert.equal(s.minds[name].practice.filter(r=>r.op==='greet'&&r.ok).length,2)
  for(const [name,to] of [['Leo','Nia'],['Nia','Leo']])enqueue(s,name,[{op:'greet',kind:'handshake',to}])
  for(let i=0;i<55;i++)tick(s,dt)
  assert.ok(p.elbows?.right&&q.elbows?.right)
  halt(s,'Nia')
  for(const body of [p,q]){
    assert.equal(body.motor.right.gripAxis,undefined)
    assert.equal(body.elbows?.right,undefined,'interruption must release the paired elbow immediately')
  }
  enqueue(s,'Leo',[{op:'station',target:'piano'},{op:'perform',notes:[[0,60,.6,.6],[0,69,.6,.6]]}])
  let music=false
  for(let i=0;i<900&&(p.action||p.queue.length);i++){
    tick(s,dt);music||=handActivity(p,'right')==='working'&&p.motor.instrument==='piano'
    assert.equal(p.motor.right.gripAxis,undefined)
  }
  assert.ok(music)
  enqueue(s,'Leo',[{op:'go',to:{x:0,z:8},near:.15}])
  for(let i=0;i<1000&&(p.action||p.queue.length);i++)tick(s,dt)
  assert.ok(p.z>7.5,s.minds.Leo.result?.result)
  s.locked=true
  enqueue(s,'Leo',[{op:'go',to:{x:0,z:5},near:.15}])
  for(let i=0;i<480;i++)tick(s,dt)
  assert.match(s.minds.Leo.result.result,/locked/i)
  for(let i=0;i<60;i++){
    for(let j=0;j<Math.round(1/dt);j++)tick(s,dt)
    for(const body of [p,q]){
      assert.ok(['right','left'].every(side=>handActivity(body,side)==='free'))
      for(const [side,sign,hand] of [['right',1,body.hand],['left',-1,body.left]]){
        const rest=restPalm(body,sign)
        assert.ok(Math.hypot(hand.x-rest.x,hand.y-rest.y,hand.z-rest.z)<.06,JSON.stringify({i,side,hand,rest}))
      }
    }
  }
})

test('an ordinary host arm pose does not come back after a handshake, order removal or failed walk',()=>{
  const s=pair('handshake',.86),{Leo:p,Nia:q}=s.people
  s.people.You.away=true;s.open=true
  p.queue=[];q.queue=[]
  const life=createLife(s,{ready:()=>false,demo:()=>false,engaged:()=>false,changed(){},speak(){}})
  const row={id:100,from:'You',must:true,status:'active',text:'Put both arms forward.'}
  s.minds.Leo.tasks.push(row);s.minds.Leo.doing={kind:'task',row:row.id,host:true}
  const body=compile(s,'Leo',{do:'body',host:true,poses:[{both_arms:'forward',tenths:20}]}).ops
  enqueue(s,'Leo',body)
  for(let i=0;i<95;i++)tick(s,dt)
  assert.ok(p.hand.y>1.3&&p.left.y>1.3,'the host pose actually raises both hands')
  while(p.action)tick(s,dt)
  for(const [name,to] of [['Leo','Nia'],['Nia','Leo']])enqueue(s,name,[{op:'greet',kind:'handshake',to}])
  let joined=0,leftHigh=0
  for(let i=0;i<250;i++){
    tick(s,dt)
    if(p.action?.gripContact){joined++;leftHigh=Math.max(leftHigh,p.left.y)}
  }
  assert.ok(joined>10,'a real clasp took place')
  life.task('Leo','drop',row.id)
  enqueue(s,'Leo',[{op:'station',target:'piano'},{op:'perform',notes:[[0,60,.6,.6]]},{op:'go',to:{x:0,z:8},near:.15}])
  for(let i=0;i<1300&&(p.action||p.queue.length);i++)tick(s,dt)
  assert.ok(p.z>7.5,s.minds.Leo.result?.result)
  s.locked=true
  enqueue(s,'Leo',[{op:'go',to:{x:0,z:5},near:.15}])
  for(let i=0;i<68/dt;i++)tick(s,dt)
  assert.match(s.minds.Leo.result.result,/locked/i)
  assert.equal(p.action,null)
  assert.ok(leftHigh<.92,'the spare hand stayed down during the clasp: '+leftHigh)
  for(const res of [p,q]){
    assert.equal(res.armsHeld,undefined)
    for(const [side,sign,hand] of [['right',1,res.hand],['left',-1,res.left]]){
      const rest=restPalm(res,sign)
      assert.equal(handActivity(res,side),'free')
      assert.ok(Math.hypot(hand.x-rest.x,hand.y-rest.y,hand.z-rest.z)<.06)
    }
  }
})

test('a locked door keeps a pending handshake from posing either resident before or after Bring',()=>{
  const s=pair('handshake',.86),{Leo:p,Nia:q}=s.people
  Object.assign(s,{open:true,locked:true})
  Object.assign(p,{x:0,z:8,yaw:0});snapPose(s,'Leo')
  Object.assign(q,{x:0,z:5,yaw:Math.PI});snapPose(s,'Nia')
  for(let i=0;i<45;i++)tick(s,dt)
  assert.match(s.minds.Leo.result.result,/locked/i)
  god(s,{}).teleport('Leo',q)
  enqueue(s,'Leo',[{op:'greet',kind:'handshake',to:'Nia'}])
  for(let i=0;i<65;i++)tick(s,dt)
  assert.ok(Math.hypot(p.x-q.x,p.z-q.z)>=.62)
  for(const body of [p,q]){
    assert.ok(!body.action?.gripContact&&body.hand.y<.92&&body.left.y<.92)
    assert.ok(['right','left'].every(side=>handActivity(body,side)==='free'))
  }
  enqueue(s,'Nia',[{op:'greet',kind:'handshake',to:'Leo'}])
  for(let i=0;i<260;i++)tick(s,dt)
  for(const name of names)assert.equal(s.minds[name].result?.ok,true)
})

test('either partner can end a hug while all four palms are resting',()=>{
  for(const n of names){
    const s=pair('hug',.53)
    for(let i=0;i<65;i++)tick(s,dt)
    const {Leo:p,Nia:q}=s.people
    assert.ok(hugContact(q,p.hand)&&hugContact(p,q.left))
    s.people[n].action=null
    resolvePartners(s,dt)
    assert.ok(!hugContact(q,p.hand)&&!hugContact(q,p.left)&&!hugContact(p,q.hand)&&!hugContact(p,q.left))
  }
})

test('only the requesting partner lifts a palm to pat during a chosen hug',()=>{
  for(const owner of [0,1])for(const count of [0,1,2]){
    const s=pair('hug',.53,count,owner)
    const p=s.people[names[owner]],q=s.people[names[1-owner]]
    let lifted=false,pats=0
    for(let i=0;i<143;i++){
      tick(s,dt)
      if(i<60)continue
      assert.ok(hugContact(p,q.hand)&&hugContact(p,q.left)&&hugContact(q,p.left))
      const up=!hugContact(q,p.hand)
      if(!lifted&&up)pats++
      lifted=up
    }
    assert.equal(pats,count)
  }
})

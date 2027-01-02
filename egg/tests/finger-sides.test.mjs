// Every hand the game can draw: fingers close toward their own palm, the palm turns where the
// pose asks, and the drawn hand is where the solved hand is. The palm side is worked out from
// the knuckles and the wrist alone, so a wrong mark in a rig file cannot hide a reversed hand.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Group,Quaternion,Vector3} from '../web/vendor/three.module.min.js'
import {createWorld,tick} from '../web/engine.js'
import {loadHuman} from '../web/human.js'
import {createArms} from '../web/arms.js'
import {restPalm,solveHands} from '../web/hands.js'
import {gripFor} from '../web/motion/grip.js'
import {startPeople} from '../web/picture-start.js'
import {handReach,palmOffset} from '../web/bodies.js'
import {loadRig} from './rig.mjs'

globalThis.self=globalThis
globalThis.ProgressEvent??=class{constructor(type,args){Object.assign(this,args,{type})}}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
const request=globalThis.fetch
globalThis.fetch=async r=>{
  const url=new URL(r.url||r)
  if(url.protocol==='blob:')return request(r)
  const file=url.pathname.split('/').pop()
  return new Response(await readFile(/^__ln_\w+\.glb$/.test(file)?new URL('../studio05/'+file,import.meta.url):url))
}
const digits=['thumb','index','middle','ring','pinky']
const place=b=>new Vector3().setFromMatrixPosition(b.matrixWorld)
// Right hand: thumb side across fingers gives the palm. The left hand is its mirror.
function palmOf(at,sign){
  const fingers=at('middle_01').sub(at('hand')),across=at('index_01').sub(at('pinky_01'))
  return across.cross(fingers).normalize().multiplyScalar(sign)
}
const grips={rest:null,open:[0,0,0,0,0],fist:[.9,.9,.9,.9,.9],point:[.7,0,.9,.9,.9],shake:[.35,.5,.5,.45,.4],
  ...Object.fromEntries(['pen','brush','spray','eraser','spoon','tool','cup','ball','box','plate','lever','button','handle','phone']
    .map(k=>[k,gripFor(k).curl]))}

const rigs={
  'Leo as drawn':()=>loadHuman('leo',{},{controlsOnly:true,integrated:true}),
  'Nia as drawn':()=>loadHuman('nia',{},{controlsOnly:true,integrated:true}),
  'older man, host and guests':()=>loadRig('leo'),
  'older woman, host and guests':()=>loadRig('nia')
}
for(const [label,load] of Object.entries(rigs))test(label+': both hands have their palm on the right side and all ten fingers close toward it',async()=>{
  const body=await load(),arms=createArms(body)
  const p={x:0,y:0,z:0,yaw:0,crouch:0},s={people:{Leo:p},practiceRoom:true,items:{}}
  p.hand=restPalm(p,1);p.left=restPalm(p,-1)
  for(let i=0;i<30;i++)solveHands(s,'Leo',1/60)
  for(const [side,k,sign] of [['right','_r',1],['left','_l',-1]]){
    const at=n=>place(body.bones[n+k]),bones=body.bones
    const mark=new Vector3(...body.marks['palmNormal'+k])
    const pose=(curl,spread=.1)=>{
      const m={...p.motor[side],busy:true,spread,curl:Object.fromEntries(digits.map((d,i)=>[d,curl[i]]))}
      arms.update({...p,motor:{...p.motor,[side]:m}});body.root.updateMatrixWorld(true)
      const inverse=bones['hand'+k].getWorldQuaternion(new Quaternion()).invert()
      const local=v=>v.applyQuaternion(inverse),hand=at('hand')
      const normal=local(palmOf(at,sign))
      assert.ok(normal.dot(mark)>.97,label+' '+side+' palm mark points out of the back of the hand: '+normal.dot(mark).toFixed(2))
      return {normal,tips:digits.map(d=>{
        const end=new Vector3(...(body.marks[d+'Tip'+k]||[0,.02,0])).applyMatrix4(bones[d+'_03'+k].matrixWorld)
        return local(end.sub(hand))
      }),roots:digits.map(d=>local(at(d+'_01').sub(hand)))}
    }
    const open=pose([0,0,0,0,0])
    for(const [name,curl] of Object.entries(grips)){
      if(!curl)continue
      const bent=pose(curl)
      digits.forEach((d,i)=>{
        if(curl[i]<.1)return
        const mm=1000*bent.tips[i].clone().sub(open.tips[i]).dot(open.normal)
        // A half closed thumb first swings across the palm.
        assert.ok(mm>(i?4:-4),label+' '+side+' '+d+' in '+name+' moves '+mm.toFixed(1)+' mm toward the palm')
      })
      if(name==='fist'){
        for(let i=1;i<5;i++)assert.ok(bent.tips[i].distanceTo(open.tips[i])>.05&&
          bent.tips[i].clone().sub(bent.roots[i]).dot(open.normal)>.01,label+' '+side+' '+digits[i]+' closes in front of the palm')
        const over=open.roots[4].clone().sub(open.roots[1]).normalize()
        const swing=bent.tips[0].clone().sub(open.tips[0]).dot(over)
        assert.ok(swing>.02,label+' '+side+' thumb crosses the palm by '+(1000*swing).toFixed(0)+' mm')
      }
    }
    // Spreading opens the fan: the index goes to the thumb side and the little finger away from it.
    const fan=pose([0,0,0,0,0],1),out=open.roots[1].clone().sub(open.roots[4]).normalize()
    assert.ok(fan.tips[1].clone().sub(open.tips[1]).dot(out)>.002,label+' '+side+' index spreads outward')
    assert.ok(fan.tips[4].clone().sub(open.tips[4]).dot(out)<-.002,label+' '+side+' little finger spreads outward')
  }
  body.dispose?.()
})

test('the drawn hands follow the solved hands: palm up under a ball, palm down in a low point, and within reach of the thing',async t=>{
  const scene=new Group(),bodies=startPeople()(scene,async()=>{},{'X-Room-Key':'offline-test'}),avatar={root:new Group()}
  try{
    for(const name of ['Leo','Nia']){
      assert.equal((await bodies.wear(name,{})).error,null)
      let mesh,clock=0
      const s=createWorld(),p=s.people[name]
      const frames=n=>{while(n--){tick(s,1/60);clock+=1/60
        bodies.update(name,p,avatar,{on:true,t:clock,dt:1/60,alive:true,s})}
        scene.updateMatrixWorld(true)}
      frames(10)
      bodies.drawnRoot(name).traverse(o=>{if(o.material?.name==='Face and hands')mesh=o})
      const game={};bodies.drawnRoot(name).traverse(o=>{if(o.isBone)game[o.name]??=o})
      const drawn=key=>{
        const [,part,n,k]=/^([a-z]+)(_0\d)?_([lr])$/.exec(key)
        const label={hand:'Hand',pinky:'Little'}[part]||part[0].toUpperCase()+part.slice(1)
        return mesh.skeleton.bones.find(b=>b.userData.profileName===label+(n?'.'+n.slice(1):'')+'.'+k.toUpperCase())
      }
      for(const [side,k,sign,slot] of [['right','_r',1,'held'],['left','_l',-1,'heldLeft']]){
        const normal=()=>palmOf(n=>place(drawn(n+k)),sign)
        const apart=()=>1000*place(drawn('hand'+k)).distanceTo(place(game['hand'+k]))
        const facing=()=>normal().dot(new Vector3().copy(p.motor[side].normal))
        for(const item of ['ball','apple','pen','spray']){
          p[slot]=item;frames(40)
          const dot=facing(),mm=apart(),gap=bodies.handGap(name,side)
          t.diagnostic(name+' '+side+' '+item+': palm '+dot.toFixed(2)+', '+mm.toFixed(0)+' mm beside the solved hand')
          assert.ok(dot>.88,name+' '+side+' palm does not face the '+item+': '+dot.toFixed(2))
          assert.ok(mm<22,name+' '+side+' hand is '+mm.toFixed(0)+' mm off the '+item)
          assert.ok(Math.abs(gap.length()*1000-mm)<1,'what is left is known to the held thing')
          p[slot]=null
        }
        p.gesture={[side]:{at:[sign*.3,.1,.4],palm:'down',fingers:[.6,0,.9,.9,.9]},ease:.3};frames(50)
        assert.ok(normal().y<-.9,name+' '+side+' palm asked down lies at '+normal().y.toFixed(2))
        delete p.gesture;frames(20)
      }
      bodies.drop(name)
    }
  }finally{bodies.dispose()}
})

test('a held thing lies in front of the palm and a loose arm is left alone',()=>{
  const n={x:0,y:0,z:-1}
  assert.ok(palmOffset({normal:n},'spray',{}).z<-.04)
  assert.ok(palmOffset({normal:n},'pen',{}).z>-.03)
  assert.ok(palmOffset({normal:{x:0,y:1,z:0},gripHeight:.12},'ball',{}).y<.02)
  assert.equal(palmOffset({normal:n,nib:{}},'pen',{}),null)
  assert.deepEqual(handReach(null,{motor:{left:{},right:{}}},1/60),{left:0,right:0})
  const held=handReach({left:0,right:0},{held:'pen',motor:{left:{},right:{}}},.1)
  assert.ok(held.left===0&&Math.abs(held.right-.4)<1e-9)
})

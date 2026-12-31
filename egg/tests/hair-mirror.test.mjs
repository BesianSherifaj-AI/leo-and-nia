import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick,upgrade} from '../web/engine.js'
import {compile,scene} from '../web/agent.js'
import {hairColours,hairHelp} from '../web/hair-choice.js'
import {looks} from '../web/cast.js'
import {stations} from '../web/places.js'
import {rig,mind} from './life-rig.js'

const choice={do:'wear',style:'ponytail',hair:'Copper',roots:'#3D202A'}
function resident(){
  let asked=false
  const m=mind({
    choose:c=>{
      if(c.name!=='Nia'||asked)return {do:'nothing',minutes:2}
      asked=true
      return {do:'own steps',idea:'My hair'}
    },
    act:{steps:[choice],then:'finished'}
  })
  return rig({brain:m.brain})
}

async function arrive(p,run){
  for(let i=0;i<120&&!p.action?.hairStep;i++)await run(.2)
  assert(p.action?.hairStep,'expected arrival at the mirror')
  await run(2)
}

test('wear walks first, measures five seconds of dye, and saves only the acting resident',async()=>{
  const {s,run}=resident(),p=s.people.Nia,before=structuredClone(s.cast)
  await run(1)
  assert.equal(p.action.op,'hair')
  assert(!p.action.hairStep)
  await arrive(p,run)
  assert(p.action.hairStep.elapsed>0&&p.action.hairStep.elapsed<5)
  assert.deepEqual(s.cast,before)
  await run(5)
  assert.equal(s.castRev,1)
  assert.match(s.minds.Nia.result.result,/saved style ponytail, hair copper, roots #3d202a/)
  assert.deepEqual(s.cast.Leo,before.Leo)
  const saved=upgrade(JSON.parse(JSON.stringify(s)))
  assert.deepEqual(saved.cast.Nia.look,{...before.Nia.look,style:'ponytail',hair:hairColours.copper,roots:'#3d202a'})
})

test('stop discards the pending job and walking away fails without a delayed change',async()=>{
  for(const stop of [true,false]){
    const {s,run,life}=resident(),p=s.people.Nia,before=structuredClone(s.cast)
    await arrive(p,run)
    assert(p.action.hairStep.elapsed>0)
    if(stop)life.stop('Nia')
    else p.x+=1
    await run(9)
    assert.deepEqual(s.cast,before)
    assert.equal(s.castRev||0,0)
    assert(!p.action?.hairStep)
    if(!stop)assert.match(s.minds.Nia.result.result,/Hair unchanged/)
  }
})

test('a cut alone needs three seconds, ignores forged motor time, and keeps the existing colour',()=>{
  const s=createWorld(),p=s.people.Leo,before={...s.cast.Leo.look}
  Object.assign(p,stations.wardrobe?.[0]??stations.chest[0])
  const [op]=compile(s,'Leo',{do:'wear',style:'bob',hair:'',roots:''}).ops
  enqueue(s,'Leo',[{...op,hairStep:{who:'Leo',elapsed:8,choice},atMirror:true}])
  for(let i=0;i<58;i++)tick(s,.05)
  assert(p.action.hairStep.elapsed>2)
  assert.deepEqual(s.cast.Leo.look,before)
  for(let i=0;i<6;i++)tick(s,.05)
  assert.deepEqual(s.cast.Leo.look,{...before,style:'bob'})
  assert.equal(s.castRev,1)
})

test('a resident locked outside cannot change hair at the indoor station',()=>{
  const s=createWorld(),p=s.people.Leo,before={...s.cast.Leo.look}
  s.locked=true
  Object.assign(p,{x:0,z:15})
  enqueue(s,'Leo',compile(s,'Leo',choice).ops)
  tick(s,.05)
  assert.equal(s.minds.Leo.result.ok,false)
  assert.match(s.minds.Leo.result.result,/No way to the wardrobe mirror/)
  assert.deepEqual(s.cast.Leo.look,before)
})

test('invalid and empty choices do not start a walk, and help wear alone lists the catalogue',()=>{
  const s=createWorld(),before=structuredClone(s.cast)
  for(const changes of [{hair:'not-a-colour'},{who:'Leo'},{body:'man'},{elapsed:12},{outfit:'sporty'}]){
    const j=compile(s,'Nia',{...choice,...changes})
    assert(j.bad&&j.result&&!j.ops.length)
  }
  const blank=compile(s,'Nia',{do:'wear',style:' ',hair:'',roots:''})
  assert(!blank.bad&&!blank.ops.length)
  assert.equal(blank.result,'Hair unchanged.')
  assert.equal(scene(s,'Nia',{targets:[]},'wear').helpByTarget.wear,hairHelp)
  assert(!scene(s,'Nia',{targets:[]}).helpByTarget)
  assert.deepEqual(s.cast,before)
})

test('a wardrobe station takes precedence over the indoor chest',()=>{
  const saved=stations.wardrobe
  try{
    const s=createWorld(),p=s.people.Leo
    stations.wardrobe=[{x:0,z:1.6,yaw:0}]
    Object.assign(p,stations.wardrobe[0])
    enqueue(s,'Leo',compile(s,'Leo',{do:'wear',style:'bob'}).ops)
    for(let i=0;i<66;i++)tick(s,.05)
    assert.equal(s.cast.Leo.look.style,'bob')
    assert.ok(Math.hypot(p.x,p.z-1.6)<.32)
    assert.equal(s.castRev,1)
  }finally{
    if(saved===undefined)delete stations.wardrobe
    else stations.wardrobe=saved
  }
})

test('the mirror accepts every named colour and restores it after save',()=>{
  const s=createWorld(),p=s.people.Nia
  Object.assign(p,stations.wardrobe?.[0]??stations.chest[0])
  for(const [name,rgb] of Object.entries(hairColours)){
    enqueue(s,'Nia',compile(s,'Nia',{do:'wear',hair:name,roots:'black'}).ops)
    for(let i=0;i<107;i++)tick(s,.05)
    const {look}=upgrade(JSON.parse(JSON.stringify(s))).cast.Nia
    assert.equal(look.hair,rgb,name)
    assert.equal(look.roots,hairColours.black)
  }
})

for(const who of ['Leo','Nia'])test(who+' can restore natural hair at the mirror',()=>{
  const s=createWorld(),p=s.people[who]
  Object.assign(p,stations.wardrobe?.[0]??stations.chest[0])
  for(const hair of ['natural','default']){
    s.cast[who].look.hair=hairColours.blue
    const request=compile(s,who,{do:'wear',hair})
    assert.ok(request.ops.length,hair+' should start the mirror action')
    enqueue(s,who,request.ops)
    for(let i=0;i<107;i++)tick(s,.05)
    assert.equal(s.cast[who].look.hair,looks[who].hair)
    assert.match(s.minds[who].result.result,/saved hair natural/)
  }
})

for(const who of ['Leo','Nia'])test(who+' saves new cuts and gets the actual result at the mirror',()=>{
  const s=createWorld(),p=s.people[who]
  Object.assign(p,stations.wardrobe?.[0]??stations.chest[0])
  // The strands of another cut can carry a root tint. The own hair of the body cannot.
  for(const choice of [{style:'bald'},{style:'spiky'},{roots:'platinum'},{style:looks[who].style}]){
    enqueue(s,who,compile(s,who,{do:'wear',...choice}).ops)
    for(let i=0;i<107;i++)tick(s,.05)
    assert.match(s.minds[who].result.result,/saved/)
    const own=choice.style===looks[who].style,text=s.minds[who].result.result
    assert.equal(/Your own hair keeps its shape\. Only the dye colour shows\./.test(text),own)
    assert.equal(/No scalp hair/.test(text),choice.style==='bald')
    if(choice.style)assert.equal(s.cast[who].look.style,choice.style)
    if(choice.roots)assert.equal(s.cast[who].look.roots,hairColours.platinum)
  }
  enqueue(s,who,compile(s,who,{do:'wear',hair:'blue'}).ops)
  for(let i=0;i<107;i++)tick(s,.05)
  assert.equal(s.cast[who].look.hair,hairColours.blue)
  assert.doesNotMatch(s.minds[who].result.result,/No scalp hair/)
})

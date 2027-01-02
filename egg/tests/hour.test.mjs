import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {god} from '../web/god.js'
import {createSpeech} from '../web/speech.js'
import {step as express,gazeAngles} from '../web/express.js'
import {follow} from '../web/cues.js'

// Silent [nod] and [look away] replies as returned by express.read.
const nod=[[0,-12.9],[.29,3.2],[.57,-10.3]].map(([after,amount])=>({
  at:'start',after,seconds:.25,moves:[{part:'nod',amount}],look:[],right:[],left:[]
}))
const away=[{at:'start',seconds:2.2,look:[{turn:.6,pitch:-.12}],moves:[],right:[],left:[]}]

test('an hour of chosen stillness survives requests, a silent nod and a glance away',async()=>{
  const s=createWorld(),names=['Leo','Nia'],p=s.people.Leo
  s.settings={auto:true,manner:'ask',voice:true}
  for(const n of names)s.minds[n].initiative=true
  const model={ready:true,sees:false,room:48000}
  const replies=new Map([
    ['Do you want to answer?',{mode:'pass'}],
    ['Jump now.',{mode:'decline'}],
    ['Can you hear me?',{kind:'talk',reply:'',express:nod}],
    ['Where are you looking?',{kind:'talk',reply:'',express:away}],
    ['Stop.',{mode:'decline'}]
  ])
  const heard=[],chosen=[],viewers=[],clips=[],notices=[]
  const speech=createSpeech(s,async(path,data)=>{clips.push(data);return {ok:false}})
  async function brain(k,c){
    assert.equal(c.agency,2);assert.equal(c.must,false)
    if(k==='choose'){
      assert.ok(c.options.includes('nothing'))
      chosen.push(c.name)
      return {do:'nothing',posture:'keep',minutes:0}
    }
    if(k==='hear'){
      assert.equal(c.source,'host');assert.equal(c.name,'Leo')
      heard.push(c.text)
      return replies.get(c.text)
    }
    if(k==='answer'){
      assert.equal(c.source,'viewer')
      viewers.push(c.question)
      return {mode:'decline'}
    }
    if(k==='look'&&c.resting&&c.source==='world'){
      notices.push(c.name)
      return {stay:true}
    }
    assert.fail('Unexpected '+k+' decision for '+c.name)
  }
  const life=createLife(s,{brain,model:()=>model,ready:()=>model.ready,demo:()=>false,
    engaged:()=>false,changed(){},speak:speech.speak})
  const host=god(s,life),rests={}
  const pose=q=>[q.x,q.y,q.z,q.yaw,q.pitch,q.crouch,q.seated,q.held,q.heldLeft,q.joints]
  const before=structuredClone(names.map(n=>pose(s.people[n])))
  // A resting body still shifts its weight. Its loose hands ride along, no further.
  const hands=structuredClone(names.map(n=>[s.people[n].hand,s.people[n].left]))
  let cue
  async function frame(dt){
    // Same order as the worker, including all 60 Hz engine substeps.
    speech.step(dt);express(s,dt);follow(s,dt);tick(s,dt);life.step();host.step()
    if(names.some(life.thinking))await new Promise(resolve=>setImmediate(resolve))
    assert.ok(!s.caption&&!s.lines2?.length&&!clips.length)
    for(const [i,n] of names.entries()){
      const m=s.minds[n],q=s.people[n]
      assert.ok(!m.error,m.error)
      assert.ok(!q.action&&!q.queue.length&&!q.speaking&&!q.air&&!q.asleep&&!q.ground)
      assert.ok(!m.tasks.length&&!m.pending.length&&!m.pair)
      assert.deepEqual(pose(q),before[i])
      for(const [k,h] of [q.hand,q.left].entries())assert.ok(Math.hypot(h.x-hands[i][k].x,h.y-hands[i][k].y,h.z-hands[i][k].z)<.12)
      assert.ok(!q.gesture?.right&&!q.gesture?.left&&!Object.values(q.face?.v||{}).some(Boolean))
      assert.ok(!q.face?.head.turn&&!q.face?.head.tilt)
      if(n!=='Leo'||cue!=='nod')assert.ok(!q.face?.head.nod)
      if(n!=='Leo'||cue!=='away')assert.ok(!q.face?.gaze)
      assert.equal(m.doing?.kind,'rest');assert.equal(m.doing.seconds,0)
      rests[n]??=m.doing
      assert.equal(m.doing,rests[n],n+' lost the chosen rest at '+s.time)
    }
  }
  async function until(t){while(s.time<t-1e-6)await frame(.25)}
  const ask=text=>host.chat('Room',text,'Leo',true)
  await until(2)
  const start=Math.max(...names.map(n=>rests[n].since))
  ask('Do you want to answer?');await until(5)
  ask('Jump now.');await until(8)
  cue='nod';ask('Can you hear me?')
  const beats=[]
  for(let i=0;i<30;i++){await frame(.05);beats.push(gazeAngles(p).headPitch-p.pitch)}
  assert.ok(beats.some(a=>a<-.2)&&beats.some(a=>a>.05))
  assert.ok(Math.abs(beats.at(-1))<1e-6)
  cue='away';ask('Where are you looking?')
  for(let i=0;i<10;i++)await frame(.05)
  const gaze=gazeAngles(p)
  assert.ok(Math.abs(gaze.yaw-p.yaw-.6)<1e-6&&Math.abs(gaze.pitch+.12)<1e-6)
  await until(13);cue=null
  assert.ok(!p.face.gaze)
  ask('Stop.')
  await until(600)
  life.request({kind:'dance',who:'Leo',user:'Guest',weight:100})
  life.request({kind:'ask',who:'Leo',user:'Guest',idea:'Will you dance?'})
  await until(1800)
  life.thank('Guest','tip')
  await until(3602)
  assert.ok(s.time-start>=3600)
  assert.deepEqual(chosen.sort(),names)
  assert.deepEqual(heard,[...replies.keys()])
  assert.deepEqual(viewers,['Will you dance?'])
  assert.ok(names.every(n=>notices.includes(n)))
  assert.deepEqual(s.requests.map(r=>[r.kind,r.status]),[['dance','waiting']])
  assert.deepEqual(s.chat.map(r=>[r.from,r.text]),heard.map(text=>['You',text]))
})

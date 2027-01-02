import test from 'node:test'
import assert from 'node:assert/strict'
import {backlogSeconds,handPace,paceValue,speechActive,stepWorldPace,targetPace,worldSpeed} from '../web/pace.js'
import {createWorld,enqueue,upgrade} from '../web/engine.js'
import {createStageRoom} from '../web/stageroom.js'
import {createLife} from '../web/life.js'
import {activity} from '../web/activities.js'
import {cellPoint} from '../web/build.js'

test('pace accepts auto and clamps host numbers to the supported range',()=>{
  assert.equal(paceValue('auto'),'auto')
  assert.equal(paceValue('AUTO'),'auto')
  assert.equal(paceValue(1),1)
  assert.equal(paceValue(20),20)
  assert.equal(paceValue(0),1)
  assert.equal(paceValue(80),20)
  assert.throws(()=>paceValue('fast'),/auto or a number/)
})

test('new residents and old saves default pace to auto without resetting saved choices',()=>{
  const s=createWorld()
  assert.equal(s.minds.Leo.pace,'auto')
  delete s.minds.Leo.pace;s.minds.Nia.pace=7
  upgrade(s)
  assert.equal(s.minds.Leo.pace,'auto')
  assert.equal(s.minds.Nia.pace,7)
})

test('auto pace counts only finite hand work and scales the real backlog',()=>{
  const s={settings:{speed:1},people:{Leo:{action:{op:'type',script:'x'.repeat(36)},queue:[{op:'lay'},{op:'cook',seconds:12},{op:'walk'}]}},minds:{Leo:{}}}
  assert.equal(backlogSeconds(s,'Leo'),15.15)
  assert.equal(targetPace(s,'Leo'),15.15/8)
  s.settings.speed=3
  assert.equal(targetPace(s,'Leo'),1)
  s.people.Leo.queue=[{op:'cook',seconds:3600}]
  assert.equal(backlogSeconds(s,'Leo'),160)
  s.people.Leo.queue=[{op:'walk'},{op:'turn'}];delete s.people.Leo.action
  assert.equal(backlogSeconds(s,'Leo'),0)
  assert.equal(targetPace(s,'Leo'),1)
})

test('auto hand pace settles back to 1 after a small backlog drains',()=>{
  const s=createWorld(),p=s.people.Leo
  p.action={op:'cook',seconds:10.24}
  for(let i=0;i<30;i++)handPace(s,'Leo',1/60)
  assert.equal(handPace(s,'Leo',1/60),1.28)
  p.action=null
  for(let i=0;i<30;i++)handPace(s,'Leo',1/60)
  assert.equal(handPace(s,'Leo',1/60),1)
})

test('at fast work pace the builder crouches when the floor block is actually placed',()=>{
  const s=createWorld(),p=s.people.Leo
  const a={op:'lay',target:'',t:.05,laying:0,workElapsed:0,spot:{},for:0,arrived:true}
  s.plot={cells:[[0,0,0,'#ffffff']],done:0,helpers:[]}
  const k={rest(){},local(_p,x,y,z){return {x,y,z}},mix(_p,target){return target},workDelta:()=>.5,noise(){}}
  const q=s.plot
  const point=cellPoint(q.cells[0])
  p.yaw=Math.atan2(point.x-p.x,p.z-point.z)
  const results=[]
  const end=(...result)=>results.push(result)
  activity(s,'Leo',p,a,.05,end,k)
  assert.equal(q.done,1)
  assert.ok(p.crouch>.6)
  assert.deepEqual(results,[])
  a.t+=.05;activity(s,'Leo',p,a,.05,end,k)
  assert.ok(p.crouch>0&&p.crouch<.6)
  assert.deepEqual(results,[])
  a.t+=.05;activity(s,'Leo',p,a,.05,end,k)
  assert.equal(p.crouch,0)
  assert.deepEqual(results,[[true,'Placed blocks, 1 of 1']])
})

test('fast writing keeps the hand oscillation on the action clock',()=>{
  const s=createWorld(),p=s.people.Leo,a={op:'write',target:'',t:.1,workElapsed:.8}
  const k={local(_p,x,y,z){return {x,y,z}},mix(_p,target){return target},workDelta:()=>.2}
  activity(s,'Leo',p,a,.01,()=>assert.fail('writing ended too early'),k)
  assert.equal(a.workElapsed,1)
  assert.equal(p.hand.x,.05+.045*Math.sin(a.t*11))
})

test('a removed build cell leaves the builder upright',()=>{
  const s=createWorld(),p=s.people.Leo
  p.crouch=.4
  s.plot={cells:[[0,0,0,'#ffffff']],done:0}
  const results=[]
  activity(s,'Leo',p,{op:'lay',target:'',for:1,dropped:true},.05,(...r)=>results.push(r),{})
  assert.deepEqual(results,[[false,'Nothing to build']])
  assert.equal(p.crouch,0)
})

test('speech eases world speed down, holds it after the caption and eases back',()=>{
  const s={settings:{speed:3},time:0,people:{Leo:{speaking:true}},caption:{who:'Leo',until:20}}
  assert.equal(worldSpeed(s),3)
  assert.equal(speechActive(s),true)
  assert.equal(stepWorldPace(s,.2),2)
  assert.equal(stepWorldPace(s,.2),1)
  assert.equal(s.settings.speed,3)
  s.caption=null;s.people.Leo.speaking=false;s.time=20
  assert.equal(speechActive(s),false)
  stepWorldPace(s,.3)
  assert.equal(worldSpeed(s),1)
  stepWorldPace(s,.3)
  assert.equal(worldSpeed(s),1)
  stepWorldPace(s,.2)
  assert.equal(worldSpeed(s),2)
  stepWorldPace(s,.2)
  assert.equal(worldSpeed(s),3)
  assert.equal(s.paceClock,undefined)
})

test('speakers use calm hand pace while other residents keep their own setting',()=>{
  const s={settings:{speed:1},time:0,people:{Leo:{speaking:false},Nia:{speaking:true}},caption:{who:'Nia',until:30},minds:{Leo:{pace:20},Nia:{pace:20}}}
  for(let i=0;i<30;i++)handPace(s,'Leo',1/60)
  assert.ok(handPace(s,'Leo',1/60)>19)
  assert.equal(targetPace(s,'Nia'),1)
  for(let i=0;i<30;i++)handPace(s,'Nia',1/60)
  assert.equal(handPace(s,'Nia',1/60),1)
  assert.equal(s.settings.speed,1)
})

test('each resident keeps the two newest optional remarks and all mandatory action lines in order',()=>{
  const s=createWorld(),life=createLife(s,{ready:()=>false,demo:()=>true,changed(){},speak(){}})
  life.caption('Leo','first audible line')
  life.caption('Leo','older optional')
  life.caption('Leo','newer optional')
  life.caption('Leo','latest optional')
  assert.equal(s.lines2.filter(row=>row.who==='Leo').length,2)
  assert.deepEqual(s.lines2.filter(row=>row.who==='Leo').map(row=>row.text),['newer optional','latest optional'])
  life.caption('Nia','first audible line')
  for(let i=0;i<8;i++)life.caption('Nia','action '+i,null,{action:true})
  assert.equal(s.lines2.filter(row=>row.who==='Nia').length,8)
  assert.deepEqual(s.lines2.filter(row=>row.who==='Nia').map(row=>row.text),Array.from({length:8},(_,i)=>'action '+i))
})

function draw(speed,pace){
  const s=createWorld()
  s.settings.speed=speed;s.minds.Leo.pace=pace;s.minds.Leo.mood.energy=100
  enqueue(s,'Leo',[{op:'look',target:'board'},{op:'approach',target:'pen'},{op:'take',target:'pen'},
    {op:'approach',target:'board'},{op:'draw',target:'board',points:[[.1,.4],[.3,.4],[.5,.4],[.7,.4],[.9,.4]]}])
  const stage=createStageRoom(s,{},()=>{},()=>true,()=>{})
  for(let i=0;i<1200&&!s.skills.Leo.draw?.ok;i++)stage.advance(.05)
  return {s,lines:s.lines.map(line=>line.slice(0,7)),result:s.minds.Leo.result?.result}
}

test('pace 1, pace 20 and world speeds 1x/3x/10x finish the same stroke and keep energy',()=>{
  const normal=draw(1,1),fast=draw(1,20),three=draw(3,20),ten=draw(10,20)
  for(const q of [normal,fast,three,ten]){
    assert.equal(q.s.skills.Leo.draw?.ok,1,JSON.stringify(q.s.minds.Leo.practice))
    assert.equal(q.s.minds.Leo.mood.energy,100)
    assert.match(q.result,/drawn in \d+\.\d real s/)
    assert.deepEqual(q.lines,normal.lines)
  }
  const elapsed=q=>Number(/drawn in ([\d.]+) real s/.exec(q.result)?.[1])
  assert.ok(elapsed(fast)<elapsed(normal),[elapsed(fast),elapsed(normal)].join(' >= '))
  assert.ok(elapsed(three)<elapsed(fast))
  assert.ok(elapsed(ten)<elapsed(three))
})

test('old saves and eight cancelled queues leave no phantom auto backlog at speed 10',()=>{
  const s=createWorld();delete s.minds.Leo.pace;upgrade(s);s.settings.speed=10
  for(let i=0;i<6;i++){const n='Guest'+i;s.minds[n]={};s.people[n]=structuredClone(s.people.Leo)}
  for(const n of Object.keys(s.minds)){s.people[n].action={op:'draw',points:Array.from({length:80},()=>[.5,.5])};s.people[n].queue=[{op:'type',script:'x'.repeat(4096)}];assert.ok(targetPace(s,n)>1)}
  for(const n of Object.keys(s.minds)){s.people[n].action=null;s.people[n].queue=[];assert.equal(backlogSeconds(s,n),0);assert.equal(targetPace(s,n),1)}
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,halt,snapPose,tick,upgrade} from '../web/engine.js'
import {chairUser,deskSpot,seatPC,withDesk} from '../web/deskstations.js'
import {roomSolids,roomTops,surfaces} from '../web/places.js'
import {transfer,device} from '../web/circuits.js'
import {createScreenLease} from '../web/desklease.js'
import {next,targetsByActivity} from '../web/agenda.js'
import {workApply,workContext} from '../web/workbench.js'
import {setImmediate} from 'node:timers/promises'
import {makeRig} from './rig.js'

function arrive(s,name,spot){
  Object.assign(s.people[name],spot,{y:0})
  snapPose(s,name)
}
function finish(s,name,step){
  enqueue(s,name,[step])
  for(let i=0;i<120&&(s.people[name].queue.length||s.people[name].action);i++)tick(s,.05)
  return s.minds[name].result
}

test('a guest cannot switch an occupied desk to Egg by typing beside its chair',()=>{
  const s=createWorld(),spot=deskSpot('nia',s)
  arrive(s,'Nia',spot)
  assert.equal(finish(s,'Nia',{op:'sit',target:'Nia’s computer'}).ok,true)
  arrive(s,'Leo',{...spot,z:spot.z+.11})
  s.pcs.nia.input='linux'
  const result=finish(s,'Leo',{op:'type',pc:'nia',seconds:.1})
  assert.equal(s.pcs.nia.input,'linux')
  assert.equal(result.ok,false)
  assert.match(result.result,/Nia occupies/)
  assert.equal(chairUser(s,'nia'),'Nia')
  assert.ok(targetsByActivity(s,'Nia').computer.includes('nia computer'))
  assert.equal(finish(s,'Nia',{op:'type',pc:'nia',seconds:.1}).ok,true)
})

test('typing works from the full accepted radius of the chair',()=>{
  const s=createWorld(),spot=deskSpot('nia',s)
  arrive(s,'Leo',{...spot,x:spot.x+.125})
  assert.equal(finish(s,'Leo',{op:'sit',target:'Nia’s computer'}).ok,true)
  const result=finish(s,'Leo',{op:'type',pc:'nia',seconds:.1})
  assert.equal(result.ok,true,result.result)
  s.minds.Leo.doing={kind:'computer',mine:true,deskPC:'nia',at:s.time}
  assert.deepEqual(next(s,'Leo'),{need:'code'})
})

test('a rejected type action cannot run the pending program without another successful type',()=>{
  const s=createWorld(),mind=s.minds.Leo,p=s.people.Leo,spot=deskSpot('nia',s)
  arrive(s,'Leo',spot)
  mind.results=0
  mind.doing={kind:'computer',mine:true,deskPC:'nia',upright:true,at:s.time,fails:0,next:{do:'run',program:'print(42)'}}
  const first=next(s,'Leo')
  assert.equal(first.act[0].op,'type')
  arrive(s,'Nia',{...spot,z:spot.z+.57})
  assert.equal(finish(s,'Leo',first.act[0]).ok,false)
  arrive(s,'Nia',deskSpot('leo',s))
  assert.ok(next(s,'Leo').wait)
  const retry=next(s,'Leo')
  assert.equal(retry.act?.[0]?.op,'type')
  assert.equal(s.pcs.nia.monitor,undefined)
  enqueue(s,'Leo',retry.act)
  for(let i=0;i<120&&(p.queue.length||p.action);i++)tick(s,.05)
  assert.equal(mind.result.ok,true)
  next(s,'Leo')
  assert.equal(s.pcs.nia.monitor.out,'42')
})

test('partway through sitting, a new sit at the other desk requires standing',()=>{
  const s=createWorld(),p=s.people.Leo,spot=deskSpot('leo',s)
  arrive(s,'Leo',spot)
  enqueue(s,'Leo',[{op:'sit',target:'Leo’s computer'}]);tick(s,.05);halt(s,'Leo')
  assert.ok(p.sitProgress>0&&p.sitProgress<1)
  const result=finish(s,'Leo',{op:'sit',target:'Nia’s computer'})
  assert.equal(result.ok,false)
  assert.match(result.result,/Stand up/)
  assert.equal(seatPC(p),'leo')
  assert.equal(p.seated,null)
})

test('the guest can stand if their computer is absent when the world resumes',()=>{
  const s=createWorld(),p=s.people.Leo
  arrive(s,'Leo',deskSpot('nia',s))
  assert.equal(finish(s,'Leo',{op:'sit',target:'Nia’s computer'}).ok,true)
  s.pcs.nia.layout={blocked:true}
  assert.equal(deskSpot('nia',s),undefined)
  const result=finish(s,'Leo',{op:'stand'})
  assert.equal(result.ok,true)
  assert.equal(p.seated,null)
  assert.equal(p.sitProgress,0)
  assert.equal(seatPC(p),null)
})

test('a guest can write and eject a USB stick at a relocated Nia desk',()=>{
  const s=makeRig(),row=s.things[1],layout={x:-2.5,z:2.2}
  s.pcs={nia:{input:'egg',layout}}
  const spot=deskSpot('nia',s)
  row.parts.push({id:'stick',kind:'usbStick',at:[0,0,0]});row.done=row.parts.length
  Object.assign(s.items.remote,{x:layout.x,y:.77,z:layout.z})
  s.people.Leo={...spot,y:0,seated:'computer',seatAnchor:{...spot,desk:true,pc:'nia'}}
  const write=withDesk(s,'nia',()=>transfer(s,'Leo','go','pc','remote.stick'))
  assert.equal(write.ok,true,write.text)
  const eject=withDesk(s,'nia',()=>transfer(s,'Leo','','remote.stick','eject'))
  assert.equal(eject.ok,true,eject.text)
  assert.equal(device(s,'remote').media.stick.ejected,true)
  s.items.remote.x-=2.2
  const out=withDesk(s,'nia',()=>transfer(s,'Leo','go','pc','remote.stick'))
  assert.equal(out.ok,false)
  assert.match(out.text,/2.2[0-9]* m away/)
})

test('a packed legacy room preserves the workspace and reports the missing station',()=>{
  const s=createWorld()
  delete s.pcs
  Object.assign(s,{forms:[{id:1,shape:'box',x:0,y:1,z:0,w:14,h:2,d:14,yaw:0}],files:{Plan:{by:'Leo',text:'work'}},
    desk:{app:'code',by:'Leo',doc:{text:'work draft'}},monitor:{running:false,source:'print(2)'},
    lines:[[0,0,.2,.3,'#345678',.01]]})
  Object.assign(s.items.pen,{x:surfaces.bench.x,y:surfaces.bench.top+.008,z:surfaces.bench.z})
  const records=['files','desk','monitor','lines','items','forms'],before=records.map(key=>structuredClone(s[key]))
  upgrade(s);upgrade(s)
  assert.deepEqual(s.pcs.nia.layout,{blocked:true})
  assert.equal(roomSolids(s)['nia computer'],undefined)
  assert.equal(roomTops(s)['nia computer'],undefined)
  assert.ok(deskSpot('leo',s))
  assert.equal(chairUser(s,'nia','Leo'),undefined)
  assert.deepEqual(records.map(key=>s[key]),before)
  const result=finish(s,'Leo',{op:'station',target:'Nia’s computer'})
  assert.equal(result.ok,false)
  assert.match(result.result,/No open floor space for Nia/)
})

test('a discarded screen lease does not decode a blob that arrives late',async()=>{
  let arriveBlob,readBlob=false,decoded=0,painted=0
  const blob=new Promise(resolve=>{arriveBlob=resolve})
  const lease=createScreenLease('nia',{
    headers:{'X-Room-Key':'test-only'},
    request:async path=>path.endsWith('.json')?{ok:true,json:async()=>({n:1,state:'on'})}:{
      ok:true,blob(){readBlob=true;return blob}
    },
    bitmap:async()=>{decoded++;return {close(){}}},
    onFrame(){painted++},onStatus(){}
  })
  lease.update(true,100);await setImmediate()
  assert.ok(readBlob)
  lease.clear();arriveBlob({});await setImmediate()
  assert.equal(decoded,0)
  assert.equal(painted,0)
})

test('a failed workshop picture preserves text, revision and editing',async()=>{
  const s=createWorld(),sent=[]
  const workshop={
    context(_s,_n,vision){return {summary:'A working bench.',rev:5,choices:['list'],
      ...(vision?{image:Promise.reject(Error('Drawing surface unavailable'))}:{})}},
    apply(_s,who,request){sent.push([who,request]);return {ok:true,text:'Listed'}}
  }
  const facts=await workContext(s,'Nia',true,workshop,'nia')
  assert.equal(facts.workshop?.rev,5)
  assert.deepEqual(facts.workshop.choices,['list'])
  assert.match(facts.workshop.summary,/A working bench.*Drawing surface unavailable/s)
  assert.equal(facts.image,undefined)
  const request={rev:5,ops:[{op:'list'}]}
  assert.deepEqual(workApply(s,'Nia',request),{ok:true,text:'Listed'})
  assert.deepEqual(sent,[['Nia',request]])
})

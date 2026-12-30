import {test} from 'node:test'
import assert from 'node:assert/strict'
import {connect} from '../web/remote.js'

// Drive the real socket reader, bounded interpolation buffer and view() without a server.
async function viewer(t,feed='D'){
  const {fetch,WebSocket,performance}=globalThis
  let wall=0,line,room
  t.after(()=>{
    room?.dispose()
    Object.assign(globalThis,{fetch,WebSocket,performance})
  })
  globalThis.performance={now:()=>wall}
  globalThis.fetch=async()=>({json:async()=>({url:'mock://room',role:'host'})})
  globalThis.WebSocket=class {
    constructor(){line=this}
    readyState=1
    send(){}
    close(){}
  }
  room=connect('synthetic',{feed})
  for(let i=0;i<4;i++)await Promise.resolve()
  line.onopen()
  function packet(time,x,{full=false,paused=false,engineId=1,active=true}={}){
    const action=active?{op:'body'}:null
    const snap={time,paused,people:{Leo:{x,y:0,z:0,action},Nia:{x:-x,y:0,z:0,action}}}
    line.onmessage({data:JSON.stringify({full,snap,engineId})})
  }
  return {room,packet,wait(ms){wall+=ms}}
}

for(const feed of ['D','S'])test(feed+' keeps drawn poses current when a slow renderer drains three-second bursts',async t=>{
  const {room,packet,wait}=await viewer(t,feed)
  // Sparse delivery before the stall suggests .4x playback. The worker then
  // sends every 30 ms, drained in a single turn for each of 120 slow draws.
  packet(0,0,{full:true})
  wait(75);packet(.03,0)
  wait(75);packet(.06,0)
  let shown=room.view(),maxLag=0,firstIdle
  for(let frame=1;frame<=120;frame++){
    wait(3000)
    const active=frame<=106
    for(let i=1;i<=100;i++){
      const time=(60+3000*(frame-1)+30*i)/1000
      packet(time,active?0:2,{active})
    }
    const next=room.view()
    assert.ok(next.time>=shown.time&&next.time<=room.s.time)
    maxLag=Math.max(maxLag,room.s.time-next.time)
    if(!next.people.Leo.action)firstIdle??=next
    shown=next
  }
  t.diagnostic(JSON.stringify({packet:room.s.time,drawn:shown.time,maxLag,firstIdle:firstIdle?.time,x:firstIdle?.people.Leo.x}))
  assert.ok(maxLag<.3)
  assert.ok(firstIdle.time>=318.06&&firstIdle.time<=321.06)
  assert.equal(firstIdle.people.Leo.x,2)
  assert.equal(firstIdle.people.Nia.x,-2)
  assert.equal(firstIdle.people.Nia.action,null)
})

test('a long backlog draining in one browser turn skips unavailable poses, then eases normally',async t=>{
  const {room,packet,wait}=await viewer(t)
  packet(0,0,{full:true})
  wait(30);packet(.03,0)
  wait(30);packet(.06,0)
  const from=room.view()
  for(let i=3;i<=40;i++)packet(i*.03,i*.01)
  assert.equal(room.view().time,from.time,'small burst must keep its interpolation bridge')
  for(let i=41;i<=1100;i++)packet(i*.03,2,{active:false})
  const caught=room.view()
  assert.ok(room.s.time-caught.time<.1)
  assert.equal(caught.people.Leo.action,null)
  assert.equal(caught.people.Leo.x,2)
  wait(16)
  const next=room.view()
  assert.ok(next.time>caught.time&&next.time-caught.time<.032)
  packet(33,4,{paused:true})
  assert.equal(room.view().people.Leo.x,4)
  wait(60000)
  packet(33,5,{paused:true})
  assert.equal(room.view().people.Leo.x,5)
  packet(33,5)
  assert.equal(room.view().time,33)
  packet(1,7,{full:true,engineId:2})
  assert.equal(room.view().people.Leo.x,7)
  assert.equal(room.view().time,1)
})

test('at 10x a 600 ms delivery burst preserves the smooth bridge, a long stall catches up',async t=>{
  const {room,packet,wait}=await viewer(t)
  packet(0,0,{full:true})
  for(let i=1;i<=6;i++){wait(30);packet(i*.3,i*.01)}
  const first=room.view()
  for(let i=7;i<=26;i++)packet(i*.3,i*.01)
  assert.equal(room.view().time,first.time)
  wait(16)
  const eased=room.view()
  assert.ok(eased.time>first.time&&eased.time-first.time<.2)
  for(let i=27;i<=126;i++)packet(i*.3,3,{active:false})
  const after=room.view()
  assert.ok(after.time<=room.s.time&&room.s.time-after.time<.75)
  assert.equal(after.people.Leo.x,3)
  assert.equal(after.people.Leo.action,null)
})

test('a quarter-second renderer stall does not turn a short delivery burst into an instant jump',async t=>{
  const {room,packet,wait}=await viewer(t)
  packet(0,0,{full:true})
  for(let i=1;i<=6;i++){wait(30);packet(i*.03,i*.01)}
  const first=room.view()
  wait(250)
  for(let i=7;i<=46;i++)packet(i*.03,i*.01)
  const next=room.view()
  assert.ok(next.time>first.time&&next.time-first.time<=.286)
})

test('repeated subsecond render gaps do not lock in an earlier low rate, and a distant full reconnect is fresh',async t=>{
  const {room,packet,wait}=await viewer(t)
  packet(0,0,{full:true})
  wait(75);packet(.03,0)
  wait(75);packet(.06,0)
  room.view()
  for(let j=1;j<=20;j++){
    wait(300)
    for(let i=1;i<=10;i++)packet((60+300*(j-1)+30*i)/1000,0)
    assert.ok(room.s.time-room.view().time<.2)
  }
  wait(193000)
  packet(199.06,3,{full:true,active:false})
  const shown=room.view()
  assert.equal(shown.time,199.06)
  assert.equal(shown.people.Leo.x,3)
  assert.equal(shown.people.Leo.action,null)
})

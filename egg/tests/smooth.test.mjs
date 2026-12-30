import {test} from 'node:test'
import assert from 'node:assert/strict'
import {appendFrame,between,createPresentationClock,selectFrame} from '../web/remote.js'
import {copyShot,easeFollow} from '../web/camera.js'

test('presentation time stays forward through a late snapshot',()=>{
  const clock=createPresentationClock(),shown=[]
  clock.receive(0,10)
  clock.receive(.03,10.03)
  for(let i=0;i<27;i++)shown.push(clock.at(10.04+i/60,.085,.03))
  const beforeLate=clock.at(10.5,.085,.03)
  clock.receive(.08,10.5)
  assert.equal(clock.at(10.5,.085,.08),beforeLate)
  shown.push(beforeLate)
  for(let i=1;i<30;i++)shown.push(clock.at(10.5+i/60,.085,.08))
  for(let i=1;i<shown.length;i++){
    assert.ok(shown[i]>=shown[i-1])
    assert.ok(shown[i]-shown[i-1]<=.032)
  }
})

test('bunched snapshots do not move the presentation clock in a burst',()=>{
  const clock=createPresentationClock()
  clock.receive(4,20)
  clock.receive(4.03,20)
  clock.receive(4.06,20)
  const first=clock.at(20.01,.085,4.06),next=clock.at(20.03,.085,4.06)
  assert.ok(next>=first)
  assert.ok(next-first<=.021)
  assert.ok(next-first>.015)
})

test('a late packet then a bunched burst keeps a displayable pose bridge',()=>{
  const clock=createPresentationClock(),frames=[]
  const snap=time=>({time,stage:{revision:time},settings:{speed:10},people:{Leo:{x:time*4,y:0,z:0}}})
  let shown=null
  clock.receive(0,10);appendFrame(frames,snap(0),shown)
  clock.receive(.03,10.03);appendFrame(frames,snap(.03),shown)
  let time=clock.at(10.04,.02,.03)
  shown=selectFrame(frames,time,snap(.03),shown)
  const before=shown.people.Leo.x
  time=clock.at(10.5,.02,.03)
  shown=selectFrame(frames,time,snap(.03),shown)
  assert.ok(shown.people.Leo.x>=before)
  clock.receive(.06,10.5);appendFrame(frames,snap(.06),shown)
  time=clock.at(10.5,.02,.06)
  shown=selectFrame(frames,time,snap(.06),shown)
  const held=shown.people.Leo.x
  let current=snap(.06)
  for(let i=3;i<=40;i++){
    const t=i*.03
    current=snap(t);clock.receive(t,10.5);appendFrame(frames,current,shown)
  }
  time=clock.at(10.5,.02,frames.at(-1).time)
  shown=selectFrame(frames,time,current,shown)
  assert.equal(shown.people.Leo.x,held)
  assert.ok(time<=frames.at(-1).time)
  assert.equal(shown.stage.revision,current.stage.revision)
  assert.equal(shown.settings.speed,current.settings.speed)
  for(let i=1;i<=30;i++){
    time=clock.at(10.5+i/60,.02,frames.at(-1).time)
    const next=selectFrame(frames,time,current,shown)
    assert.ok(next.people.Leo.x>=shown.people.Leo.x)
    assert.ok(next.people.Leo.x-shown.people.Leo.x<.1)
    shown=next
  }
})

test('fast world time advances at its measured rate without outrunning packets',()=>{
  const clock=createPresentationClock()
  clock.receive(0,0)
  clock.receive(.3,.03)
  clock.receive(.6,.06)
  const first=clock.at(.06,0,.6)
  clock.receive(.9,.09)
  const next=clock.at(.1,0,.9)
  assert.ok(next<=.9)
  assert.ok(next-first>=.29)
})

test('reconnect rebases the clock without rewinding its displayed time',()=>{
  const clock=createPresentationClock()
  clock.receive(7,30)
  let shown=clock.at(30.2,.085,7)
  shown=clock.at(30.4,.085,7)
  clock.rebase(7.4,30.4)
  assert.equal(clock.at(30.4,.085,7.4),shown)
  const next=clock.at(30.4167,.085,7.4)
  assert.ok(next>=shown&&next-shown<.02)
})

test('walking follows measured frame times between late delivery gaps',()=>{
  const a={time:1,people:{Leo:{x:0,y:0,z:0}}}
  const b={time:1.1,people:{Leo:{x:.4,y:0,z:0}}}
  assert.equal(between(a,b,.25).people.Leo.x,.1)
  assert.equal(between(a,b,.75).people.Leo.x,.30000000000000004)
})

test('camera follow eases by real dt and keeps authored shots exact',()=>{
  const target={x:3,y:1,z:4}
  const at30={x:0,y:0,z:0},at60={x:0,y:0,z:0}
  easeFollow(at30,target,1/30)
  easeFollow(at60,target,1/60);easeFollow(at60,target,1/60)
  for(const key of ['x','y','z'])assert.ok(Math.abs(at30[key]-at60[key])<1e-12)
  assert.ok(at30.x>0&&at30.x<target.x)
  const point=()=>({x:0,y:0,z:0,copy(v){this.x=v.x;this.y=v.y;this.z=v.z;return this}})
  const shot={pos:point(),target:point(),fov:0}
  const authored={pos:{x:12.345,y:6.789,z:-4.321},target:{x:2.35,y:1.15,z:7.68},fov:47.2,kind:'Live'}
  copyShot(shot,authored)
  assert.deepEqual([shot.pos.x,shot.pos.y,shot.pos.z],[12.345,6.789,-4.321])
  assert.deepEqual([shot.target.x,shot.target.y,shot.target.z],[2.35,1.15,7.68])
  assert.equal(shot.fov,47.2)
})

test('paired and tripled snapshots keep walking and stopping in step with the worker',()=>{
  for(const hz of [30,60])for(const step of [30,45])for(const batch of [2,3]){
    const clock=createPresentationClock(),frames=[]
    let shown=null,current=null,packet=1,stopped=null,lag=0
    // 1 m/s until Stop at 4.5 s. Events arrive together when the last one is due.
    for(let f=0;f<=6*hz;f++){
      const now=f/hz
      while(Math.ceil(packet/batch)*batch*step<=now*1000+1e-6){
        const arrival=Math.ceil(packet/batch)*batch*step/1000
        const time=packet++*step/1000
        current={time,people:{Leo:{x:Math.min(time,4.5),y:0,z:0,action:time<=4.5?{op:'go'}:null}}}
        appendFrame(frames,current,shown)
        clock.receive(time,arrival)
      }
      if(frames.length<2)continue
      const span=(current.time-frames[0].time)/(frames.length-1)
      const at=clock.at(now,Math.max(.085,2.4*span),current.time)
      const next=selectFrame(frames,at,current,shown)
      if(shown)assert.ok(next.time>=shown.time)
      shown=next
      if(now>1)lag=Math.max(lag,current.time-shown.time)
      if(!shown.people.Leo.action)stopped??=now
    }
    assert.ok(stopped>=4.5&&stopped<4.8,'stale action after Stop')
    assert.equal(shown.people.Leo.x,4.5,'stale position after Stop')
    assert.ok(lag<.3,'presentation clock fell behind the snapshot buffer')
  }
})

test('a backlog draining in one or two bursts cannot multiply playback speed',()=>{
  for(const batch of [10,20]){
    const clock=createPresentationClock()
    let shown
    for(let i=0;i<=6;i++){
      clock.receive(i*.03,1+i*.03)
      shown=clock.at(1+i*.03)
    }
    let packet=7
    for(let f=1;f<=12;f++){
      for(let i=0;packet<=26&&i<batch;i++)clock.receive(packet++*.03,1.18+(f-1)/60)
      const next=clock.at(1.18+f/60)
      assert.ok(next>=shown&&next-shown<.032)
      shown=next
    }
  }
})

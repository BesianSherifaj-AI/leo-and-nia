import {test} from 'node:test'
import assert from 'node:assert/strict'
import {body,createWorld,enqueue,tick} from '../web/engine.js'
import {compile} from '../web/agent.js'
import {createTogether} from '../web/together.js'
import {measureEvent} from '../web/motionwatch.js'

const names=['Leo','Nia']
const shapes=[[1,1,1,1,1],[0,0,0,0,0],[1,0,0,1,1]]
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)
const matches=(p,shape)=>Object.values(p.motor.right.curl).every((v,i)=>Math.abs(v-shape[i])<=.05)

function round(speed,plans,observe,{distance=.86,turn=0}={}){
  const s=createWorld()
  Object.assign(s.people.Leo,body(0,distance/2,turn))
  Object.assign(s.people.Nia,body(0,-distance/2,Math.PI-turn))
  s.people.You.away=true;s.settings.speed=speed
  tick(s,.1)
  let answer
  const rows=[]
  const together=createTogether(s,{ask:(_n,_p,reply)=>{answer=reply},report:(n,row)=>rows.push({n,row}),
    prepare:(n,step)=>{
      const p=s.people[n]
      if(p.action||p.lower||p.queue.length)return {error:'Body occupied.'}
      const built=compile(s,n,step)
      assert.ok(built.ops?.length&&!built.bad,built.result)
      return {run:()=>enqueue(s,n,built.ops)}
    }
  })
  const wait=1.5,due=s.time+wait,beats=plans[0].map((_,i)=>i*1.4)
  const intro={with:'Nia',what:'agreed round',in:wait,beats,mine:plans[0],secret:true}
  assert.equal(together.propose('Leo',intro),null)
  assert.equal(answer(plans[1]),true)
  const realDt=.011,worldDt=realDt*speed,steps=Math.ceil((wait+beats.at(-1)+1.1)/worldDt)
  for(let i=0;i<steps;i++){
    tick(s,worldDt)
    observe(s,due,beats)
  }
  assert.ok(together.review('Leo'),JSON.stringify(rows))
}

const withinBeat=(observed,due,speed,label)=>{
  assert.ok(Number.isFinite(observed),label+' did not occur')
  const milliseconds=(observed-due)*1000/speed
  assert.ok(Math.abs(milliseconds)<=60,label+' missed the beat by '+milliseconds.toFixed(1)+' ms')
  return milliseconds
}

for(const speed of [1,3]){
  test('sealed hand shapes land on three agreed beats at '+speed+'x',t=>{
    const plans=[shapes,shapes.slice().reverse()].map(rows=>rows.map(right=>({right})))
    const seen=names.map(()=>[])
    let due,beats
    round(speed,plans,(s,start,schedule)=>{
      due=start;beats=schedule
      for(const [j,n] of names.entries()){
        const p=s.people[n]
        for(const [i,offset] of beats.entries()){
          const delta=s.time-due-offset,target=plans[j][i].right
          if(delta<-.12||delta>.3)continue
          if(delta< -1e-6)assert.notDeepEqual(p.gesture?.right?.fingers,target)
          if(matches(p,target))seen[j][i]??=s.time
        }
      }
    })
    const timing=seen.flatMap((row,j)=>beats.map((offset,i)=>withinBeat(row[i],due+offset,speed,names[j]+' reveal '+(i+1))))
    t.diagnostic('Reveal offsets '+timing.map(x=>x.toFixed(1)).join(', ')+' ms')
  })

  test('both palms clap on the agreed beat at '+speed+'x',t=>{
    const seen=[],previous=[]
    let due
    round(speed,names.map(()=>[{step:{do:'clap'}}]),(s,start)=>{
      due=start
      for(const [i,n] of names.entries()){
        const measured=measureEvent(s,n,previous[i]);previous[i]=measured.now
        if(measured.events.includes('claps')){
          assert.ok(gap(s.people[n].hand,s.people[n].left)<=.037)
          assert.equal(seen[i],undefined,'duplicate clap')
          seen[i]=s.time
        }
      }
    })
    t.diagnostic('Clap offsets '+names.map((n,i)=>withinBeat(seen[i],due,speed,n).toFixed(1)).join(', ')+' ms')
  })

  test('reciprocal high five meets on the agreed beat at '+speed+'x',t=>{
    const phases=[]
    for(const [distance,turn] of [[.54,0],[.86,0],[1.03,0],[.86,.6]]){
      let hit,due
      round(speed,names.map((_,i)=>[{step:{do:'greet',how:'high five',who:names[1-i]}}]),(s,start)=>{
        due=start
        const [p,q]=names.map(n=>s.people[n])
        if(p.action?.contact&&q.action?.contact&&gap(p.hand,q.hand)<=.037)hit??=s.time
      },{distance,turn})
      phases.push(withinBeat(hit,due,speed,distance+' m apart, '+turn+' rad turn').toFixed(1))
    }
    t.diagnostic('High five offsets '+phases.join(', ')+' ms')
  })
}

// What was left open about the quiet check: its suggestion reaches the turn, outcomes belong to one advice,
// its limits hold for two hours of steady failure, and nothing forgotten comes back through it.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {observe,adviceFor,mayReflect,limits} from '../web/observer.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const pause=()=>new Promise(r=>setImmediate(r)),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const evidence=turns=>{
  const run=spawnSync('py',['-3.11','-B','-X','utf8',new URL('./lab/evidence.py',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],{input:JSON.stringify(turns),encoding:'utf8',maxBuffer:1<<26})
  assert.equal(run.status,0,run.stderr);return JSON.parse(run.stdout)
}
const checks=text=>text.split('\n').filter(line=>line.startsWith('A quiet check'))
const bare=()=>({time:1000,minds:{Leo:{tasks:[],practice:[]}}})
const step=(s,op,ok,result='The way is closed.',more={})=>{s.time+=3;s.minds.Leo.practice.push({at:s.time,op,ok,result,...more})}
const look=s=>observe(s,'Leo'),show=(s,n='Leo')=>assert.ok(adviceFor(s.minds[n]),'a turn carried it')

// The real engine, with a scripted brain. The world stands still while the store answers.
async function play({decide,seconds,hear=[],free=false,bridge,each=()=>{},forget}){
  const s=createWorld(),turns=[];s.settings={...s.settings,auto:free,manner:'order',voice:false}
  for(const m of Object.values(s.minds))m.initiative=false
  s.minds.Leo.initiative=free
  let open=0
  const mind=(op,data)=>{open++;return bridge.mind(op,data).finally(()=>{open--})}
  const life=createLife(s,{mind,brain:async(kind,c)=>{
    turns.push({kind,name:c.name,at:s.time,c:structuredClone(c)})
    return c.name==='Leo'?decide(kind,c,s):{mode:'pass'}
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
  const left=[...hear]
  while(s.time<seconds){
    if(left[0]?.at<=s.time)life.hear('Leo','Room',left.shift().text,'Leo')
    each(s);tick(s,.05);life.step(.05);await pause()
    while(open)await pause()
  }
  for(let i=0;i<400&&s.minds.Leo.mindPending?.length;i++)await sleep(10)
  return {s,turns,told:turns.filter(q=>q.c.advice)}
}

test('the suggestion of an advice reaches the one line of the turn, for its own resident alone',async()=>{
  const bridge=mindBridge()
  try{
    const {turns,told}=await play({bridge,seconds:260,free:true,hear:[{at:20,text:'Leo, when you are done, turn around.'}],
      decide:kind=>kind==='choose'?{do:'own steps',idea:'wait for the rain',posture:'keep'}:
        kind==='hear'?{kind:'order',task:'Turn around',steps:[{do:'turn',degrees:180}],when:'after',finished:true}:
          kind==='act'?{steps:[{do:'wait',seconds:45}],then:'keep going'}:{mode:'pass'}})
    assert.ok(told.length>=1)
    assert.ok(told.every(q=>q.name==='Leo'))
    const lines=checks(evidence([told[0]])[0])
    assert.equal(lines.length,1)
    assert.match(lines[0],/Decide which comes first\. The way out: wait "pause" puts the work you are at aside\./)
    assert.ok(turns.filter(q=>q.name!=='Leo').every(q=>!q.c.advice))
  }finally{await bridge.close()}
})

test('an advice that was never given cannot be ignored',()=>{
  const s=bare()
  step(s,'sit',false);step(s,'sit',false)
  assert.ok(look(s).advice);show(s)
  for(let i=0;i<6;i++){
    step(s,'jump',false)  // Another step, in the five quiet minutes of this cause.
    assert.equal(look(s)?.ignored,undefined,'nothing was said about the jump')
  }
  s.time+=limits.SAME_CAUSE;step(s,'jump',false)
  assert.match(look(s).advice.advice,/^The step jump/,'it is said after the quiet minutes')
})

test('ignored counts belong to one advice, and stay through save and reload',()=>{
  let s=bare()
  step(s,'sit',false);step(s,'sit',false);assert.ok(look(s).advice);show(s)
  step(s,'sit',false);assert.equal(look(s).ignored.ignored,1)
  s.minds.Nia={tasks:[],practice:[]}
  s=JSON.parse(JSON.stringify(s))
  const nia=(ok=false)=>{s.time+=3;s.minds.Nia.practice.push({at:s.time,op:'sit',ok,result:'The way is closed.'});return observe(s,'Nia')}
  nia();assert.ok(nia().advice);show(s,'Nia');assert.equal(nia().ignored.ignored,1,'Nia starts at her own count')
  step(s,'sit',false);assert.equal(look(s).ignored.ignored,2)
  s.minds.Leo.observer.reflected=s.time
  s=JSON.parse(JSON.stringify(s))
  s.time+=limits.REFLECT_EVERY-1;assert.equal(mayReflect(s.minds.Leo,s.time),false)
  s.time+=1;assert.equal(mayReflect(s.minds.Leo,s.time),true)
})

test('a step that worked closes its advice, also when another result came right behind it',()=>{
  const s=bare()
  step(s,'sit',false);step(s,'sit',false);assert.ok(look(s).advice)
  step(s,'sit',true,'Sat down.');step(s,'turn',true,'Turned.')
  const {closed}=look(s)
  assert.equal(closed.cause,'same refusal');assert.equal(closed.outcome,'recovered')
  assert.equal(adviceFor(s.minds.Leo),null)
  assert.equal(look(s),null,'closed once')
})

test('a second advice for the same unmoved trouble says that the first was ignored',()=>{
  const s=bare(),m=s.minds.Leo
  m.doing={kind:'draw',mine:true,turn:5,sessionSeconds:300}
  const first=look(s).advice
  assert.equal(first.cause,'no progress');assert.equal(first.before,undefined);show(s)
  s.time+=limits.SAME_CAUSE;m.doing.sessionSeconds+=limits.SAME_CAUSE
  assert.equal(look(s).advice.before,'ignored')
})

test('an advice that no turn carried is not ignored, and only what comes after the turn counts',()=>{
  const s=bare();step(s,'sit',false);step(s,'sit',false);assert.ok(look(s).advice)
  for(let i=0;i<4;i++){step(s,'sit',false);assert.equal(look(s),null)}
  show(s);step(s,'sit',false);assert.equal(look(s).ignored.ignored,1)
  const t=bare(),m=t.minds.Leo;m.doing={kind:'draw',mine:true,turn:5,sessionSeconds:300}
  assert.ok(look(t).advice);t.time+=limits.SAME_CAUSE;m.doing.sessionSeconds+=limits.SAME_CAUSE
  assert.equal(look(t).advice.before,undefined)
})
const closes=(name,setup,change)=>test('not ignored: '+name,()=>{
  const s=bare(),m=s.minds.Leo;setup(m,s);const {advice}=look(s);show(s)
  s.time+=10;change(m,s);const {closed}=look(s)
  assert.deepEqual([closed.cause,closed.outcome],[advice.cause,'recovered']);assert.equal(adviceFor(m),null)
  s.time+=limits.SAME_CAUSE;setup(m,s);assert.equal(look(s).advice.before,undefined)
})
const drawing=m=>{m.doing={kind:'draw',mine:true,turn:5,sessionSeconds:250}}
const waits=(m,s)=>{m.doing={kind:'draw',mine:true,turn:1};m.tasks=[{id:4,must:true,status:'waiting',text:'Turn',at:s.time-200}]}
closes('confirmed progress at the same work',drawing,m=>{m.doing.sessionSeconds=m.doing.sessionProgress=260})
closes('the work was put aside for other work',drawing,m=>{m.doing={kind:'cook',mine:true,turn:1,sessionSeconds:5}})
closes('the listed work was paused',m=>{drawing(m);m.doing.row='j1';m.tasks=[{id:'j1',status:'active'}]},m=>{m.doing=null;m.tasks[0].status='paused';m.tasks[0].manual=true})
closes('the waiting order is being done',waits,m=>{m.tasks[0].status='active'})
closes('the next turn is small again',m=>{drawing(m);m.doing.sessionSeconds=5;m.observer={...m.observer,loads:[40000,40000,40000]}},m=>{m.observer.loads.push(900)})

test('an older save takes the later observer rows out of the store, and the next ones count',async()=>{
  const b=mindBridge(),s=bare(),m=s.minds.Leo,owner='11111111-aaaa-4aaa-8aaa-111111111111'
  const send=(at,outcome='')=>b.mind('event',{owner,rows:[{type:'observer',cause:'same refusal',evidence:{},advice:'Another way.',outcome,at}]})
  try{
    step(s,'sit',false);step(s,'sit',false);assert.ok(look(s).advice);show(s);await send(s.time)
    const save=JSON.stringify(s),then=s.time
    for(let i=0;i<2;i++)step(s,'sit',false),look(s)
    await send(s.time,'ignored')
    const old=JSON.parse(save)
    await b.mind('rebase',{time:old.time});await b.reopen()
    assert.deepEqual((await b.peek(owner)).events.map(e=>e.at),[then])
    step(old,'sit',false);assert.equal(look(old).ignored.ignored,1,'the count is that of the older save')
    await send(old.time,'ignored')
    assert.equal((await b.peek(owner)).events.length,2)
  }finally{await b.close()}
})

// Seeded courses on a bare work log: every mix of the causes, a look each second, a save and reload now and then.
test('the limits hold in fifty hostile two-hour courses, and a look changes only its own notes',()=>{
  const tally={advices:0,reflections:0}
  for(let seed=1;seed<=50;seed++){
    let x=seed*7919;const random=()=>(x=(x*48271)%2147483647)/2147483647
    let s=bare();const end=s.time+7200,said={},reflected=[];let heard=new Map()
    while(s.time<end){
      s.time+=1
      const m=s.minds.Leo
      if(random()<.3)m.practice=[...m.practice,{at:s.time,op:['sit','jump','go','take','operate'][Math.floor(random()*5)],ok:random()<.08,result:'Refused: '+Math.floor(random()*900)+' of 900.'}].slice(-100)
      if(random()<.004)m.doing=random()<.3?undefined:{kind:'draw',mine:true,turn:4,row:1+Math.floor(random()*3),sessionSeconds:random()*900}
      if(random()<.004)m.tasks=random()<.3?[]:[{id:9,must:true,status:'waiting',text:'Turn around',at:s.time-random()*300}]
      if(random()<.01)(m.observer??={}).loads=[1,2,3].map(()=>random()*60000)
      if(random()<.002)s=JSON.parse(JSON.stringify(s))
      const rest=()=>JSON.stringify({...s,minds:{Leo:{...s.minds.Leo,observer:0}}}),before=rest()
      const seen=look(s)
      assert.equal(rest(),before)
      if(seen?.advice){(said[seen.advice.cause]??=[]).push(s.time);heard.set(seen.advice.key,0);tally.advices++}
      if(random()<.2)adviceFor(m)
      if(seen?.ignored){
        assert.ok(heard.has(seen.ignored.key),'seed '+seed+': ignored without an advice')
        heard.set(seen.ignored.key,heard.get(seen.ignored.key)+1)
        if(seen.ignored.ignored>=2&&mayReflect(s.minds.Leo,s.time)){
          assert.ok(heard.get(seen.ignored.key)>=2)
          s.minds.Leo.observer.reflected=s.time;reflected.push(s.time);tally.reflections++
        }
      }
    }
    for(const [cause,times] of Object.entries(said))times.forEach((t,i)=>i&&assert.ok(t-times[i-1]>=limits.SAME_CAUSE,'seed '+seed+' '+cause))
    reflected.forEach((t,i)=>i&&assert.ok(t-reflected[i-1]>=limits.REFLECT_EVERY))
  }
  assert.ok(tally.reflections>0);console.log('fifty courses',JSON.stringify(tally))
})

// Two hours in the real engine: two steps refused again and again, work without progress, an order that waits, too much context.
test('two hours of failing in five ways: advices, reflections and the order stay inside the limits',async()=>{
  const bridge=mindBridge();let next=0,pages=0,bodies=0,seen=0
  try{
    const {s,turns}=await play({bridge,seconds:7200,free:true,hear:[{at:20,text:'Leo, when you are done, turn around.'}],
      decide:(kind,c,s)=>kind==='deepthink'?{answer:'I should try something else.'}:
        kind==='choose'?{do:'own steps',idea:'wait for the rain',posture:'keep'}:
          kind==='hear'?{kind:'order',task:'Turn around',steps:[{do:'turn',degrees:180}],when:'after',finished:true}:
            kind!=='act'?{mode:'pass'}:s.time%1200>900?{steps:Array.from({length:6},()=>({do:'write',text:('Page '+(++pages)+' about the slow work at the window and what I measured there. ').repeat(4).slice(0,255)})),then:'keep going'}:
              {steps:[{do:'wait',seconds:45}],then:'keep going'},
      each:s=>{
        const own=s.minds.Leo.practice.at(-1);if(own&&own!==seen&&own.op==='turn'&&own.result!=='Turned.')bodies++
        seen=own
        // The engine stops a repeated step by itself; these are written as it writes them.
        if(s.time<next)return
        next=s.time+5
        const t=s.time%600,p=s.minds.Leo.practice,add=row=>{p.push({at:s.time,...row});if(p.length>100)p.shift()}
        if(t<150)add({op:'collect',ok:false,result:'I need a free hand at the printer tray.'})
        else if(t<250)add({op:'operate',machine:'printer',cmd:{op:'print'},ok:false,result:'Cannot reserve 28 units. '+Math.round(t)+' free of 240.'})
        else if(t<256)add({op:'turn',ok:true,result:'Turned.'})
      }})
    const m=s.minds.Leo,rows=bridge.calls.filter(q=>q.op==='event'&&q.owner===m.residentId).flatMap(q=>q.rows).filter(r=>r.type==='observer')
    const count={},reflections=rows.filter(r=>/reflection/.test(r.outcome||'')),times={}
    for(const r of rows.filter(r=>r.advice&&!r.outcome)){count[r.cause]=(count[r.cause]||0)+1;(times[r.cause]??=[]).push(r.at)}
    console.log('two hours',JSON.stringify({advices:count,reflections:reflections.length,asked:turns.filter(q=>q.kind==='deepthink').length,turns:turns.length}))
    assert.deepEqual(Object.keys(count).sort(),['conflicting goals','context overload','no progress','same refusal'])
    for(const [cause,at] of Object.entries(times)){
      assert.ok(at.length<=24,cause)
      at.forEach((t,i)=>i&&assert.ok(t-at[i-1]>=limits.SAME_CAUSE-1,cause+' after '+(t-at[i-1])))
    }
    assert.ok(reflections.length>=1&&reflections.length<=12)
    reflections.forEach((r,i)=>i&&assert.ok(r.at-reflections[i-1].at>=limits.REFLECT_EVERY-1))
    for(const r of reflections)assert.ok(rows.some(a=>a.cause===r.cause&&a.advice&&!a.outcome&&a.evidence.step===r.evidence.step&&a.at<=r.at&&r.at-a.at<=limits.SAME_CAUSE),'an advice for this step came first')
    const thought=turns.filter(q=>q.kind==='deepthink')
    assert.equal(thought.length,reflections.length)
    assert.ok(thought.every(q=>!q.c.advice),'a reflection carries no advice')
    const order=m.tasks.find(r=>r.must)
    assert.equal(order.block,undefined,'the order keeps its tries')
    assert.ok(bodies<=1,'only the order itself turned the body, once its time came: '+bodies)
    assert.ok(turns.filter(q=>q.name!=='Leo').every(q=>!q.c.advice))
  }finally{await bridge.close()}
})

test('a word to forget does not come back through an advice, its evidence or a new advice about the same rows',async()=>{
  const bridge=mindBridge()
  const closed={op:'go',target:'lighthouse',ok:false,result:'The lighthouse is locked.'}
  let phase=0
  try{
    const {s,turns}=await play({bridge,seconds:420,hear:[{at:4,text:'Leo, forget the paint plan now.'},{at:30,text:'Leo, are you well?'},{at:340,text:'Leo, are you still well?'}],
      decide:(kind,c)=>kind==='hear'?{kind:'answer',answer:'Yes.',reply:'Yes.',finished:true,...(/forget/.test(c.text)?{forget:'lighthouse'}:{})}:{mode:'pass'},
      each:s=>{if(!phase&&s.time>1){phase=1;s.minds.Leo.practice.push({at:s.time,...closed},{at:s.time,...closed})}}})
    const m=s.minds.Leo,heard=turns.filter(q=>q.kind==='hear'&&q.name==='Leo')
    assert.equal(heard.length,3)
    assert.match(checks(evidence([heard[0]])[0]).join(),/lighthouse/,'the advice quotes it before')
    for(const q of heard.slice(1))assert.doesNotMatch(JSON.stringify(q.c.advice||'')+checks(evidence([q])[0]).join(),/lighthouse/i)
    const {events}=await bridge.peek(m.residentId)
    assert.doesNotMatch(JSON.stringify(events),/lighthouse/i,'no later row writes it down again')
    assert.doesNotMatch(JSON.stringify(m.observer||{}),/lighthouse/i,'nor does the save')
  }finally{await bridge.close()}
})

test('after a word to forget, an older order is named without its words, and a new refusal is told again',()=>{
  const s=bare(),m=s.minds.Leo
  m.doing={kind:'draw',mine:true,turn:1}
  m.tasks=[{id:4,must:true,status:'waiting',text:'Paint the lighthouse',at:s.time-200}]
  m.forgetRevision=1
  const {advice}=look(s)
  assert.equal(advice.cause,'conflicting goals')
  assert.doesNotMatch(JSON.stringify(advice),/lighthouse/i);assert.match(advice.advice,/An order has been waiting for 3 minutes/)
  m.tasks=[];delete m.doing
  assert.equal(look(s).closed.cause,'conflicting goals')
  step(s,'sit',false);step(s,'sit',false)
  assert.match(look(s).advice.advice,/The way is closed/)
})

import assert from 'node:assert/strict'
import {body,createWorld,enqueue,tick,upgrade} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {createTogether,scheduleStep} from '../web/together.js'
import {createMotionWatch,measureEvent} from '../web/motionwatch.js'
import {clockStamp} from '../web/clock.js'
import {createSpeech} from '../web/speech.js'
import {createRecorder} from '../web/recorder.js'

const rock=[1,1,1,1,1],paper=[0,0,0,0,0],two=[1,0,0,1,1]
const image='data:image/jpeg;base64,/9j/2Q=='
const fixture=()=>{
  const s=createWorld();s.practiceRoom=true
  Object.assign(s.people.Leo,body(0,.63,0))
  Object.assign(s.people.Nia,body(0,-.63,Math.PI))
  s.people.You.away=true;s.settings={auto:false}
  for(const n of ['Leo','Nia'])s.minds[n].initiative=false
  tick(s,.1)
  return s
}
const steps=(s,seconds)=>{for(let i=0;i<Math.round(seconds*60);i++)tick(s,1/60)}
const curls=(s,n)=>Object.values(s.people[n].motor.right.curl)
const matches=(curl,plan)=>curl.every((x,i)=>Math.abs(x-plan[i])<.05)
const handshake=(with_= 'Nia',plan=rock)=>({with:with_,what:'shared hand game',in:.7,beats:[0],mine:[{right:plan}],secret:true})

let rendered=0
for(let i=0;i<200;i++){
  const s=fixture(),prompts=[],layouts=new Map(),receipts=[],snapshots=[],answerDelay=1+i%9
  let callback,verify,together
  const first=[rock,paper,two][i%3],second=[two,rock,paper][i%3],began=s.time
  together=createTogether(s,{
    now:()=>s.time,report:(n,text)=>receipts.push({n,text}),capture:n=>{
      snapshots.push({n,at:s.time,hand:curls(s,n)})
      return image
    },prepare:(n,step)=>({run:()=>layouts.set(n,s.time)}),ask:(n,prompt,answer,valid)=>{
      prompts.push({n,prompt,state:JSON.stringify(s),status:together.status(n)});callback=answer;verify=valid
    }
  })
  const a=handshake('Nia',first)
  a.in=.4
  a.mine[0].step={do:'jump'}
  assert.equal(together.propose('Leo',a,1+(i+3)%9),null)
  assert.match(prompts[0].prompt.clock,/^\d\d:\d\d:\d\d$/)
  assert.equal(verify(),true)
  assert.ok(!JSON.stringify(prompts).includes('"mine"'))
  assert.ok(!JSON.stringify(receipts).includes('"right"'))
  s.time=began+answerDelay-1/60;tick(s,1/60)
  assert.equal(snapshots.length,0)
  assert.equal(together.accept(999,'Nia',[],1),false)
  const agreed=s.time
  assert.equal(callback([{right:second,step:{do:'jump'}}],answerDelay),true)
  assert.equal(callback([{right:paper}],9),false)
  assert.equal(verify(),false)
  const moved=receipts.filter(r=>r.text.includes('moved to'))
  assert.ok(moved.length>=2)
  assert.equal(moved.at(-1).text,moved.at(-2).text)
  steps(s,2.1)
  assert.equal(layouts.size,2)
  assert.equal(layouts.get('Leo'),layouts.get('Nia'))
  assert.ok(layouts.get('Leo')<agreed+1)
  assert.ok(snapshots.every(row=>row.at>=agreed))
  assert.equal(snapshots.length,8,JSON.stringify({i,answerDelay,layouts:[...layouts],at:s.time,snapshots,receipts}))
  const heard=Object.fromEntries(['Leo','Nia'].map(n=>[n,together.review(n)]))
  for(const n of ['Leo','Nia']){
    assert.deepEqual(heard[n].frames.map(f=>f.offset),[-.4,0,.3,.9])
    assert.equal(heard[n].frames.every(f=>f.image===image),true)
    assert.ok(heard[n].rows.length<=6)
    const partner=n==='Leo'?'Nia':'Leo',selection=n==='Leo'?second:first
    const shape=selection===rock?'all fingers closed':selection===paper?'all fingers straight':'index and middle straight, others closed'
    assert.ok(heard[n].rows.some(l=>l.includes(partner+' right hand: '+shape)),JSON.stringify(heard[n].rows))
    assert.ok(heard[n].rows.every(l=>!l.includes(' you won')&&!l.includes('scissors')&&!l.includes(n+' right hand')))
    assert.ok(matches(snapshots.filter(f=>f.n===n).at(-1).hand,n==='Leo'?first:second))
  }
  rendered+=snapshots.length
}

{
  const s=fixture(),receipts=[],started=[]
  let accept
  const t=createTogether(s,{now:()=>s.time,report:(n,what)=>receipts.push(what),ask:(_n,_q,fn)=>{accept=fn},
    perform:(n,row)=>{started.push([s.time,n,row]);return null}})
  assert.equal(t.propose('Leo',handshake()),null)
  assert.equal(accept(null,1),true)
  assert.equal(t.status('Leo'),null)
  assert.equal(t.propose('Leo',handshake()),null)
  s.people.Nia.away=true;steps(s,.05)
  assert.equal(t.status('Leo'),null)
  assert.ok(receipts.some(l=>l.includes('Nia declined'))&&receipts.some(l=>l.includes('Nia is unavailable')))
  assert.equal(accept([{right:rock}],1),false)
  s.people.Nia.away=false
  assert.equal(t.schedule('Leo',{do:'walk'},{in:.1}),null)
  assert.equal(t.schedule('Nia',{do:'turn'},{in:.1}),null)
  assert.equal(t.schedule('Leo',{do:'wait'},{at:'25:00:00'}),'Absolute time needs HH:MM:SS.')
  assert.equal(t.schedule('Leo',{do:'wait'},{when:'Nia coughs'}),'Choose a present person and a measured event.')
  steps(s,.15)
  assert.equal(started[0][0],started[1][0])
  assert.equal(t.schedule('Leo',{do:'say'},{when:'Nia says go'}),null)
  t.word('Nia','going');steps(s,.02);assert.equal(started.length,2)
  t.word('Nia','go!');steps(s,.02);assert.equal(started.length,3)
  assert.equal(scheduleStep(s,'Nia',{do:'look',at:'Leo'}),undefined)
  assert.equal(scheduleStep(s,'Nia',{do:'look',at:clockStamp(s),target:'Leo'}),null)
  steps(s,.02);assert.equal(started.at(-1)[2].at,'Leo')
  assert.equal(t.schedule('Leo',{do:'walk'},{at:'10:00:01'}),null)
  steps(s,1);assert.ok(Math.abs(started.at(-1)[0]-1)<1e-6)
}

{
  const s=fixture(),realNow=Date.now,fired=[]
  try{
    s.sky.sync=true
    Date.now=()=>new Date(2026,0,2,9,50).getTime()
    assert.equal(createTogether(s).schedule('Leo',{do:'turn'},{at:'10:00:00'}),null)
    Date.now=()=>new Date(2026,0,2,12,0).getTime()
    const restored=JSON.parse(JSON.stringify(s))
    const t=createTogether(restored,{perform:n=>fired.push(n)})
    steps(restored,.1);assert.deepEqual(fired,[])
    assert.equal(t.schedule('Nia',{do:'turn'},{at:'12:00:01'}),null)
    Date.now=()=>new Date(2026,0,2,12,0,1).getTime()
    steps(restored,.1);assert.deepEqual(fired,['Nia'])
  }finally{Date.now=realNow}
}

{
  const s=fixture(),others=['Rae','Sami','Jae','Ari'],group=['Leo','Nia',...others],starts=[],frames=[]
  for(const [i,n] of others.entries()){
    s.minds[n]=structuredClone(s.minds.Leo)
    s.people[n]=body(2+i*1.2,1,Math.PI)
  }
  const t=createTogether(s,{now:()=>s.time,ask:(_n,_q,answer)=>answer([{words:'two'}],1),
    say:n=>starts.push([n,s.time]),capture:n=>{frames.push([n,s.time]);return image}})
  assert.equal(t.propose('Leo',{with:group.slice(1),what:'count',in:.5,beats:[0],mine:[{words:'one'}]}),null)
  steps(s,1.6)
  assert.equal(starts.length,6);assert.equal(new Set(starts.map(([,at])=>at)).size,1)
  assert.equal(frames.length,24);assert.equal(new Set(frames.map(([,at])=>at)).size,4)
}

{
  const s=fixture(),motions=[],fired=[];s.practiceRoom=false
  const t=createTogether(s,{perform:(n,row,start)=>{enqueue(s,n,[{op:'walk',amount:1}]);start(n);fired.push(s.time)}})
  let old=measureEvent(s,'Nia').now
  assert.equal(t.schedule('Leo',{do:'walk'},{when:'Nia claps'}),null)
  enqueue(s,'Nia',[{op:'emote',target:'clap',amount:1}])
  for(let i=0;i<45;i++){
    tick(s,1/60)
    const measured=measureEvent(s,'Nia',old);old=measured.now
    if(measured.events.includes('claps'))motions.push(s.time)
    if(motions.length===1&&fired.length===1&&motions[0]===s.time){assert.equal(s.people.Leo.action?.op,'walk');assert.equal(s.people.Leo.action.t,0)}
  }
  assert.equal(motions.length,1);assert.deepEqual(fired,motions)
}

{
  const s=fixture(),watch=createMotionWatch(s)
  s.people.Nia.motor.right.curl={thumb:1,index:0,middle:0,ring:1,pinky:1}
  s.minds.Leo.vision=false
  watch.sample(['Leo'],['Nia'],[],true);assert.deepEqual(watch.rows('Leo'),[])
  s.minds.Leo.vision=true;s.people.Leo.yaw=Math.PI
  watch.sample(['Leo'],['Nia'],[],true);assert.deepEqual(watch.rows('Leo'),[])
  s.people.Leo.yaw=0
  watch.sample(['Leo'],['Nia'],[],true);assert.ok(watch.rows('Leo').some(r=>r.includes('index and middle straight')))
  assert.doesNotThrow(()=>upgrade(JSON.parse(JSON.stringify(s))))
}

{
  const s=fixture(),events=[]
  const speech=createSpeech(s,async()=>({ok:true,timeline:{seconds:.5,words:[[.01,0,4],[.28,5,2]]}}))
  const t=createTogether(s,{perform:()=>events.push(s.time)})
  const at=s.time,row={id:1,who:'Nia',text:'hold go',at,until:at+1,elapsed:0,moment:true}
  s.caption=row;speech.step(.12,.12)
  assert.equal(t.schedule('Leo',{do:'turn'},{when:'Nia says "go"'}),null)
  await speech.speak(row)
  assert.equal(row.audioDelay,.12)
  speech.step(.267,.267);tick(s,1/60);assert.deepEqual(events,[])
  speech.step(.016,.016);tick(s,1/60);assert.deepEqual(events,[s.time])
}

{
  const s=fixture(),questions=[]
  const recorded=[],archived=[]
  const recorder=createRecorder(async(_path,data)=>{recorded.push(...data.rows);return {}},()=>s)
  let reply,id=0
  const life=createLife(s,{ready:()=>true,model:()=>({ready:true,sees:true}),engaged:()=>false,changed(){},monotonic:()=>s.time,
    momentEyes:()=>image,archive:async(op,data)=>{archived.push({op,data});return {stored:data.rows?.length||0}},brain:(kind,c)=>{
      const q=++id;recorder.questionStart(q,c.name,kind,c)
      questions.push({kind,n:c.name,body:JSON.stringify(c)})
      const result=kind==='hear'?{together:{...handshake(),mine:[{right:paper,words:'sealed-start-word'}]}}:
        kind==='togetherReply'?new Promise(resolve=>{reply=resolve}):{}
      return Promise.resolve(result).then(value=>{recorder.questionEnd(q,value);return value})
    }})
  const turn=async()=>{for(let i=0;i<12;i++)await Promise.resolve()}
  life.hear('Leo','Room','Play simultaneously','Leo');await turn()
  assert.ok(reply,JSON.stringify({kinds:questions.map(q=>q.kind),error:s.minds.Leo.error,peer:s.minds.Nia.error,story:s.minds.Leo.story}))
  assert.ok(!JSON.stringify(questions).includes('sealed-start-word'))
  assert.ok(!JSON.stringify(s).includes('sealed-start-word'))
  steps(s,1);reply({mine:[{right:two,words:'sealed-reply-word'}]});await turn()
  assert.ok(!JSON.stringify(questions).includes('sealed-reply-word'))
  assert.ok(!JSON.stringify(s).includes('sealed-reply-word'))
  for(let i=0;i<180&&questions.filter(q=>q.kind==='togetherReview').length<2;i++){tick(s,1/60);life.step(1/60);await turn()}
  assert.equal(s.chat.filter(c=>c.text.startsWith('sealed-')).length,2)
  assert.equal(s.chat.find(c=>c.from==='Leo').at,s.chat.find(c=>c.from==='Nia').at)
  assert.equal(questions.filter(q=>q.kind==='togetherReview').length,2)
  assert.ok(questions.filter(q=>q.kind==='togetherReview').every(q=>JSON.parse(q.body).moment.frames.length===4))
  await recorder.close()
  assert.ok(recorded.some(q=>q.kind==='togetherReply'&&q.private&&q.answer===undefined),
    JSON.stringify({recorded:recorded.length,first:recorded[0]?.kind,together:recorded.filter(q=>q.kind==='togetherReply').map(q=>[q.phase,q.private])}))
  assert.doesNotMatch(JSON.stringify([...recorded,...archived]),/sealed-(?:start|reply)-word/)
}

{
  const s=fixture(),group=['Leo','Nia','Rae','Sami','Jae','Ari']
  s.settings.speed=10
  for(const [i,n] of ['Rae','Sami','Jae','Ari','Uma'].entries()){
    s.minds[n]=structuredClone(s.minds.Leo);s.people[n]=body(4+i*1.2,1,Math.PI)
  }
  const starts=[],t=createTogether(s,{ask:(n,_p,answer)=>answer([{step:{do:'lift'}}],1),prepare:()=>({run:()=>starts.push(s.time)})})
  assert.equal(t.propose('Leo',{with:group.slice(1),what:'lift together',in:.5,beats:[0],mine:[{step:{do:'lift'}}]},1),null)
  steps(s,2)
  assert.equal(starts.length,6);assert.equal(new Set(starts).size,1)
  assert.equal(t.propose('Leo',{with:'Nia',what:'cancel check',in:10,beats:[0],mine:[{}]},1),null)
  t.reset('Nia')
  assert.equal(t.status('Leo'),null)
}
console.log('200 rounds, 0 tick skew, '+rendered+' eye samples. Six-person, seal, refusal, loss, clap and voice timing checks passed.')

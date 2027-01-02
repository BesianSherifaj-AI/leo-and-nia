// Lines, voice and listeners stay together in time. The model is a stub with a real delay, the voice is a stub
// with a fixed speaking rate; the engine, the queue and the speech module are the real ones.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,housing,tick} from '../web/engine.js'
import {addResident} from '../web/cast.js'
import {createLife} from '../web/life.js'
import {createSpeech} from '../web/speech.js'
import {sentenceEnds,breakPoint,heardUntil,lineSeconds} from '../web/talkpace.js'

const LETTERS=15,DT=.05
const settle=()=>new Promise(resolve=>setImmediate(resolve))
const spokenSeconds=text=>text.length/LETTERS
const clip=text=>({seconds:spokenSeconds(text),words:[...text.matchAll(/\S+/g)].map(m=>[m.index/LETTERS,m.index,m[0].length])})

function room(answer,{think=3,prepare=.4,auto=true,names=['Leo','Nia'],guests=[]}={}){
  let q=7;const random=()=>((q=(Math.imul(q,1664525)+1013904223)>>>0)/4294967296)
  const s=createWorld(),timers=[],calls=[],chosen=[],starts=[],ends=[];let now=0
  s.rng=3;s.settings={...s.settings,auto,manner:'order'};s.people.You.away=false
  for(const n of ['Leo','Nia'])s.minds[n].initiative=auto&&names.includes(n)
  Object.assign(s.people.Leo,{x:0,z:1,yaw:0});Object.assign(s.people.Nia,{x:0,z:-.4,yaw:Math.PI})
  guests.forEach((n,i)=>{addResident(s,n,{},housing(s));s.minds[n].initiative=true;Object.assign(s.people[n],{x:3+i*1.3,z:1,yaw:0})})
  const after=(seconds,value)=>new Promise((yes,no)=>timers.push({at:now+seconds,run:()=>{try{yes(value())}catch(e){no(e)}}}))
  const api=async(path,data)=>{assert.equal(path,'speak');return after(prepare,()=>({ok:true,timeline:clip(data.text)}))}
  const speech=createSpeech(s,api)
  const brain=async(kind,c)=>{
    const call={kind,who:c.name,at:now,c:structuredClone({...c,image:undefined})};calls.push(call)
    return after(think,()=>{
      const r=answer(kind,c,call)
      const say=r?.say||r?.reply
      if(say)chosen.push({who:c.name,text:say,at:now,kind,call})
      return r
    })
  }
  const life=createLife(s,{brain,ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local',generation:1}),demo:()=>false,
    engaged:()=>false,eyes:()=>null,picture:()=>null,changed(){},speak:speech.speak,random,monotonic:()=>now})
  let last
  const run=async(seconds,until)=>{
    for(const end=now+seconds;now<end;){
      now+=DT
      for(const t of timers.filter(t=>t.at<=now)){timers.splice(timers.indexOf(t),1);t.run()}
      await settle()
      speech.step(DT,DT);tick(s,DT);life.step(DT)
      const c=s.caption&&s.time<=s.caption.until?s.caption:null
      if(c?.id!==last?.id){
        if(last)ends.push({...last,over:now})
        if(c)starts.push({id:c.id,who:c.who,text:c.text,at:now})
        last=c&&{id:c.id,who:c.who,text:c.text,began:now}
      }
      if(until?.())return true
    }
    return !until
  }
  return {s,life,speech,run,calls,chosen,starts,ends,room:()=>s.chat.filter(r=>r.channel==='Room'),get now(){return now}}
}
// Four sentences, 250 letters and more. Every line carries its own mark.
let mark=0
const monologue=()=>{const id='mark'+(++mark)+'x';return id+' I was thinking about the garden this evening. The tomatoes are nearly ripe and somebody should water them. '+
  'I also heard the piano from outside, and it sounded better than last week. Maybe we could play something together when the rain stops.'}
const marks=value=>new Set(JSON.stringify(value).match(/mark\d+x/g)||[])

test('two talkative residents: no line starts late, none answers an unheard line, nobody is asked over an unheard line',async()=>{
  let turn=0
  const r=room((kind,c)=>{
    const other=c.name==='Leo'?'Nia':'Leo',say=c.muted?'':monologue()
    if(kind==='choose')return {do:'talk',with:other,say}
    if(kind==='asked')return {answer:'yes, now',say}
    if(kind==='line')return {say,...(++turn%4===0?{then:'finished'}:{})}
    return {mode:'pass'}
  })
  await r.run(240)
  assert.ok(r.starts.length>=8,'they do talk: '+r.starts.length+' lines')
  const startOf=new Map(r.starts.map(q=>[[...marks(q.text)][0],q.at])),chosenBy=new Map(r.chosen.map(q=>[[...marks(q.text)][0],q.who]))
  for(const q of r.chosen){
    const at=startOf.get([...marks(q.text)][0])
    if(at===undefined)continue
    const own=r.ends.some(e=>e.who===q.who&&e.began<q.at+.01&&e.over>q.at)
    assert.ok(own||at-q.at<=9,q.who+' waited '+(at-q.at).toFixed(1)+' s with a line from '+q.kind)
  }
  for(const q of r.calls)for(const id of marks(q.c)){
    if(chosenBy.get(id)===q.who)continue
    assert.ok(startOf.get(id)<=q.at+DT,q.who+' was shown '+id+' at '+q.at.toFixed(1)+', before it was heard')
  }
  for(const q of r.calls){
    const waiting=r.chosen.filter(l=>l.who===q.who&&l.at<q.at&&(startOf.get([...marks(l.text)][0])??-1)>q.at+DT)
    assert.ok(!waiting.length||q.c.muted,q.who+' was asked for words in '+q.kind+' while an own line was still unheard')
  }
  // What was chosen and never said left the chat and was told to its speaker.
  const shown=new Set(r.room().flatMap(q=>[...marks(q.text)]))
  for(const q of r.chosen){
    const id=[...marks(q.text)][0]
    if(startOf.has(id)||q.at>r.now-12)continue
    assert.ok(!shown.has(id),id+' was never said but stands in the chat')
    assert.ok(r.calls.some(c=>c.who===q.who&&c.c.speechFacts?.includes('You did not say “'+id)),q.who+' was not told about '+id)
  }
  // Nobody takes two turns in a row in an open talk: the other one has the floor after every line.
  const turns=r.calls.filter(q=>q.kind==='line')
  for(const q of turns){const before=r.starts.findLast(l=>l.at<q.at);assert.ok(before.who!==q.who||r.calls.some(c=>c.at>=before.at&&c.at<q.at&&c.who!==q.who),q.who+' was asked to follow an own line at '+q.at.toFixed(1))}
})

test('a line that the talk overtook is dropped, and its speaker learns that nobody heard it',async()=>{
  const nia='I found a blue stone near the gate. It is still warm from the sun.',leo='Shall we paint the wall tomorrow?'
  const r=room((kind,c)=>kind==='choose'&&!c.speechFacts&&c.name==='Leo'?{do:'do nothing',say:leo}:{mode:'pass'},{names:['Leo']})
  assert.ok(await r.run(5,()=>r.calls.some(q=>q.who==='Leo')))
  // She begins while he is still thinking.
  await r.run(.5);r.life.caption('Nia',nia)
  await r.run(8)
  assert.deepEqual(r.chosen.map(q=>q.text),[leo])
  assert.deepEqual(r.starts.map(q=>q.text),[nia])
  assert.ok(!r.room().some(q=>q.text===leo))
  assert.ok(r.s.minds.Leo.story.some(t=>t.includes('You did not say “'+leo+'”: Nia began to speak before you.')))
  assert.ok(!JSON.stringify(r.s.minds.Nia).includes(leo))
  await r.run(60,()=>r.calls.some(q=>q.who==='Leo'&&q.c.speechFacts?.includes('You did not say')))
  const told=r.calls.find(q=>q.who==='Leo'&&q.c.speechFacts?.includes('You did not say'))
  assert.ok(told,'the next decision hears it')
})

test('a waiting line lapses when its listener has left',async()=>{
  const r=room(()=>({mode:'pass'}),{auto:false}),text='Nia, look at this.'
  r.life.caption('Leo',monologue(),null,{turn:{free:true}})
  await r.run(1)
  r.life.caption('Leo',text,null,{turn:{free:true}})
  Object.assign(r.s.people.Nia,{x:60,z:60})
  await r.run(25)
  assert.equal(r.starts.length,1)
  assert.ok(r.s.minds.Leo.story.some(t=>t.includes('“'+text+'”: Nia had left')))
})

test('an order of the host ends a monologue with its sentence and is answered first',async()=>{
  const r=room(kind=>kind==='hear'?{kind:'talk',reply:'Yes, I am coming to you.',steps:[],finished:true}:{mode:'pass'},{auto:false})
  const long=monologue()
  r.life.tell('Nia',long,null,{turn:{free:true}})
  await r.run(1.2)
  assert.equal(r.starts.length,1)
  r.life.tell('Leo','I will tell you about the boat later.',null,{turn:{free:true}})
  const at=r.now
  r.life.hear('Leo','Room','Where are you, Leo?','Leo')
  await r.run(12)
  const sentence=Math.max(...[0,...sentenceEnds(long),long.length].map((v,i,a)=>i?v-a[i-1]:0))/LETTERS
  const end=r.ends.find(q=>q.text===long)
  assert.ok(end.over-at<=sentence+.3,'stopped after '+(end.over-at).toFixed(1)+' s')
  assert.ok(end.over-end.began<spokenSeconds(long)-5)
  assert.equal(r.starts[1].who,'Leo');assert.equal(r.starts[1].text,'Yes, I am coming to you.')
  assert.ok(r.starts[1].at-at<=Math.max(3.4,sentence)+1)
  assert.ok(!r.starts.some(q=>q.text.includes('boat')),'his older free line gives way')
  // Everybody remembers only what was heard.
  const heard=r.room().find(q=>q.from==='Nia').text
  assert.ok(heard.endsWith('…')&&long.startsWith(heard.slice(0,-2)))
  assert.ok(!JSON.stringify(r.s.minds.Leo).includes('rain stops'))
  assert.ok(r.s.minds.Nia.story.some(t=>t.startsWith('You were interrupted',t.indexOf('You were'))&&t.includes('Not said: “')))
})

test('words that the host ordered are said to the end, whoever speaks',async()=>{
  const text=monologue()
  const r=room(kind=>kind==='hear'?{kind:'order',reply:'',steps:[{do:'say',text}],finished:true,when:'now'}:{mode:'pass'},{auto:false})
  r.life.hear('Leo','Room','Tell us about your evening, Leo.','Leo')
  assert.ok(await r.run(8,()=>r.starts.length))
  r.life.tell('Nia','That is nice.',null,{turn:{free:true}})
  await r.run(30)
  assert.deepEqual(r.starts.map(q=>q.text),[text,'That is nice.'])
  assert.ok(r.ends[0].over-r.ends[0].began>=spokenSeconds(text))
})

test('the speaker is told how long the last line really took',async()=>{
  const text=monologue()
  const r=room((kind,c)=>kind==='choose'&&c.name==='Leo'&&!r.chosen.length?{do:'do nothing',say:text}:{mode:'pass'},{names:['Leo']})
  await r.run(120,()=>r.calls.some(q=>/took \d+ seconds/.test(q.c.speechFacts||'')))
  const facts=r.calls.map(q=>q.c.speechFacts||'').find(t=>/took \d+ seconds/.test(t))
  assert.ok(facts)
  const seconds=Number(/had (\d+) letters and took (\d+) seconds/.exec(facts)[2])
  assert.ok(Math.abs(seconds-spokenSeconds(text))<=1.2,seconds+' s told, '+spokenSeconds(text).toFixed(1)+' s spoken')
})

test('an interrupted caption carries its stopping point and a stalled frame cannot move it',()=>{
  const s=createWorld(),speech=createSpeech(s,async()=>({}))
  s.caption={id:1,who:'Leo',text:'One. Two.',at:s.time,until:s.time+9,elapsed:0,stop:2}
  for(let i=0;i<10;i++){speech.step(.1,.1);s.time+=.1}
  assert.equal(speech.caption().stop,2)
  speech.step(.5,.25);s.time+=.25
  assert.ok(Math.abs(s.caption.until-s.time-.5)<.001)
})

test('sentence ends, stopping points and heard words',()=>{
  const text='First one. Second one! And a third?'
  assert.deepEqual(sentenceEnds(text).map(i=>text.slice(i)),['Second one! And a third?','And a third?'])
  const words=clip(text).words,seconds=spokenSeconds(text)
  const hit=breakPoint(text,.2,seconds,words)
  assert.equal(hit.at,11);assert.ok(hit.stop<11/LETTERS&&hit.stop>10/LETTERS)
  assert.equal(breakPoint(text,seconds-.1,seconds,words),null)
  assert.equal(text.slice(0,heardUntil(text,.5,seconds,words)),'First one.')
  const endless='word '.repeat(64).trim(),ends=sentenceEnds(endless)
  assert.ok(ends.length>=2&&ends.every((v,i)=>v-(ends[i-1]||0)<=140))
  assert.ok(Math.abs(lineSeconds(endless)-20.7)<.5)
})

test('a ready line of somebody else waits for a sentence, not for the whole monologue',async()=>{
  const r=room(()=>({mode:'pass'}),{auto:false}),long=monologue(),short='Wait, the soup is boiling over!'
  r.life.caption('Leo',long,null,{turn:{free:true}})
  await r.run(1)
  const at=r.now
  r.life.caption('Nia',short,null,{turn:{free:true}})
  await r.run(25)
  assert.deepEqual(r.starts.map(q=>q.text),[long,short])
  assert.ok(r.starts[1].at-at<=3+108/LETTERS+.5,'waited '+(r.starts[1].at-at).toFixed(1)+' s')
  assert.ok(r.s.minds.Leo.story.some(t=>t.includes('You were interrupted, because Nia wanted to speak.')))
})

test('two conversations in one room: no answer is thrown away because strangers to it spoke',async()=>{
  const mate={Leo:'Nia',Nia:'Leo',Mira:'Ben',Ben:'Mira'},r=room((kind,c)=>{
    const say=c.muted?'':monologue()
    if(kind==='choose')return {do:'talk',with:mate[c.name],say}
    if(kind==='asked')return {answer:'yes, now',say}
    return kind==='line'?{say}:{mode:'pass'}
  },{guests:['Mira','Ben']})
  await r.run(200)
  const lines=r.chosen.filter(q=>q.kind==='line'&&q.at<r.now-30),said=new Set(r.starts.map(q=>q.text))
  assert.ok(new Set(lines.map(q=>q.who)).size===4&&lines.length>=10,'everybody talks: '+lines.length)
  assert.deepEqual(lines.filter(q=>!said.has(q.text)).map(q=>q.who+' '+q.at.toFixed(1)),[])
})

test('a request that was never said aloud reaches nobody',async()=>{
  const text='Nia, could you water the tomatoes?',r=room(()=>({mode:'pass'}),{auto:false}),{Leo,Nia}=r.s.minds
  r.life.order('Leo',{text:'water the garden',steps:[{do:'ask',who:'Nia',text}],fin:true,soft:true,sourceKind:'resident',sourceName:'Leo'})
  // Somebody else is speaking, so the request has to wait.
  r.life.caption('Nia',monologue(),null,{})
  assert.ok(await r.run(5,()=>r.s.lines2.some(q=>q.text===text)),'the request waits for its turn')
  assert.equal(Nia.asks.filter(q=>q.text===text).length,1)
  r.life.hear('Leo','Room','Come here, Leo.','Leo')
  assert.ok(Leo.story.some(t=>t.includes('You did not say “'+text+'”')))
  assert.equal(Nia.asks.filter(q=>q.text===text).length,0)
  await r.run(25)
  assert.ok(!r.calls.some(q=>q.who==='Nia'&&JSON.stringify(q.c).includes(text)))
})

test('an old remark does not take the first turn from the one who opens a conversation',async()=>{
  const r=room((kind,c)=>kind==='choose'&&c.name==='Leo'?{do:'talk',with:'Nia'}:kind==='asked'?{answer:'yes, now'}:kind==='line'?{say:'Good evening.'}:{mode:'pass'},{names:['Leo'],auto:false})
  r.life.caption('Leo','What a quiet evening.',null,{turn:{free:true}})
  await r.run(30)
  r.s.settings.auto=true;r.s.minds.Leo.initiative=true
  assert.ok(await r.run(60,()=>r.calls.some(q=>q.kind==='line')))
  assert.equal(r.calls.find(q=>q.kind==='line').who,'Leo')
})

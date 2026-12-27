// Real worker decisions with an injected mind and clip clock. No browser or model.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife,goalFor} from '../web/life.js'

const pass={mode:'pass',say:''}
const cue=(part='nod',at='start')=>({at,after:0,seconds:1,moves:[{part,amount:.5}],look:[],right:[],left:[]})
function rig(answer=()=>pass,extra={}){
  const s=createWorld(),calls=[],clips=[],shows=[]
  s.settings={auto:false,manner:'ask',wishes:'always'}
  for(const m of Object.values(s.minds))m.initiative=true
  const life=createLife(s,{brain:async(k,c)=>{calls.push([k,c]);return answer(k,c)},ready:()=>true,demo:()=>false,
    eyes:()=> 'room-image',picture:()=> 'paper-image',model:()=>({ready:true,room:48000,sees:true}),
    random:()=>.4,engaged:()=>false,changed(){},speak:(r,tone)=>{clips.push([r,tone]);return {timeline:{seconds:1,words:[0,.5]}}},
    playCues:(_,n,cues,voice)=>shows.push({n,cues,voice}),...extra})
  const run=async(seconds,until)=>{
    for(let i=0;i<Math.ceil(seconds*20);i++){
      tick(s,.05);life.step();await null;await null
      if(until?.())break
    }
  }
  return {s,life,run,calls,clips,shows,m:s.minds.Leo,p:s.people.Leo}
}
function send(r,who){
  if(who==='host')r.life.hear('Leo','Room','Please jump, this is an Order.','Leo')
  if(who==='peer')r.m.asks.push({from:'Nia',at:r.s.time,text:'Please jump.'})
  if(who==='viewer')r.life.request({kind:'ask',idea:'Please jump.',who:'Leo',user:'You'})
}
for(const who of ['host','peer','viewer']){
  test(who+' can be ignored, declined or answered on another subject, once',async()=>{
    for(const result of [{},pass,{mode:'decline'},new Error('timeout'),{mode:'pass',say:'I like birds.'}]){
      const r=rig(()=>{if(result instanceof Error)throw result;return result})
      send(r,who);await r.run(8)
      assert.equal(r.calls.length,1)
      const c=r.calls[0][1]
      assert.equal(c.source,who);assert.equal(c.must,false);assert.equal(c.agency,2);assert.ok(c.attention)
      assert.equal(r.m.tasks.length,0);assert.ok(!r.m.doing&&!r.p.action&&!r.p.queue.length)
      assert.equal(r.shows.length,0);assert.equal(r.clips.length,result.say?1:0)
      assert.deepEqual(r.s.chat.map(row=>row.text),result.say?[result.say]:[])
      assert.equal(r.s.caption?.text,result.say||undefined)
      if(result instanceof Error)assert.match(r.m.error,/timeout/)
    }
  })
  test(who+' deferral retains the speaker and never executes by itself',async()=>{
    let i=0
    const r=rig(()=>++i===1?{mode:'later',seconds:4}:{mode:'pass',say:'Another time.'})
    send(r,who);await r.run(3)
    assert.equal(i,1);assert.equal(r.m.pending.length,1);assert.equal(r.m.pending[0].source,who)
    assert.equal(r.s.chat.length,0);assert.equal(r.m.tasks.length,0)
    await r.run(8);assert.equal(i,2);assert.equal(r.m.pending.length,0)
    assert.equal(r.clips.length,1);assert.equal(r.calls[1][1].source,who)
  })
  test(who+' late completion after stop loses every effect',async()=>{
    let resolve
    const r=rig(()=>new Promise(done=>resolve=done))
    send(r,who);await r.run(.5);r.life.stop('Leo')
    resolve({kind:'order',answer:'yes, now',steps:[{do:'jump',times:1}],finished:true,reply:'late',say:'late',express:[cue()],edits:[{slot:0,text:'late'}]})
    await r.run(3);assert.deepEqual(r.m.working,['','','','']);assert.equal(r.m.tasks.length,0)
    assert.ok(!r.p.action&&!r.m.doing);assert.equal(r.clips.length+r.shows.length+r.s.chat.length,0)
  })
}

test('a chosen 15 minute seated rest can ignore 600 seconds of interruptions, then follow one privately',async()=>{
  let next=false
  const r=rig((k,c)=>{
    if(k==='choose')return {do:'nothing',minutes:15,posture:'sit',edits:[{focus:'body:rightHand'}]}
    if(k==='asked')return {mode:'decline'}
    if(k==='hear'){
      if(!next){next=true;return {mode:'later',seconds:4,edits:[{focus:c.attention.interrupts[0].id}]}}
      return {kind:'talk',reply:'Quiet, please.',express:[cue()]}
    }
    return pass
  })
  r.s.settings.auto=true;r.s.minds.Nia.initiative=false
  await r.run(35,()=>r.p.seated==='bench'&&r.m.doing?.since!=null)
  assert.equal(r.p.seated,'bench');assert.equal(r.m.focus,'body:rightHand')
  r.life.tell('Nia','Leo, come here.');r.life.thank('g','tip')
  r.life.request({kind:'dance',who:'Leo',user:'g',weight:99})
  r.s.minds.Nia.result={ok:false,result:'Blocked by Leo.'}
  r.m.asks.push({from:'Nia',at:r.s.time,text:'Play with me.'})
  r.m.heard.push({what:'Rustle',at:r.s.time})
  await r.run(600)
  assert.equal(r.m.doing.kind,'rest');assert.equal(r.m.doing.seconds,900)
  assert.equal(r.p.seated,'bench');assert.equal(r.m.focus,'body:rightHand')
  assert.equal(r.s.requests.length,1);assert.equal(r.m.tasks.length,0)
  assert.ok(r.calls.some(([k])=>k==='asked'));assert.equal(r.clips.length,1)
  r.m.heard.push({what:'A bell',at:r.s.time})
  r.life.hear('Leo','Leo','What was that?')
  await r.run(2);assert.match(r.m.focus,/^sound:/);assert.equal(r.m.pending[0].channel,'Leo')
  await r.run(7)
  const heard=r.calls.filter(([k])=>k==='hear')
  assert.equal(heard.length,2);assert.ok(heard.every(([,c])=>c.private&&!c.image))
  assert.match(heard[1][1].attention.detail.join(' '),/A bell/)
  assert.deepEqual(r.s.chat.filter(c=>c.from==='Leo').map(c=>[c.channel,c.text]),[['Leo','Quiet, please.']])
  assert.equal(r.clips.length,1);assert.equal(r.shows.length,0);assert.equal(r.m.pending.length,0)
})

test('a trusted Order interrupts a rest, survives private planning and a lookup, then ends silently',async()=>{
  let i=0
  const r=rig((k,c)=>{
    if(k==='choose')return {do:'nothing',posture:'keep',minutes:15}
    if(k==='hear')return {kind:'order',task:'jump once',steps:[],finished:false}
    if(k==='act')return [{mode:'think',text:'Check the ground first.'},{mode:'help',text:'jump'},
      {steps:[{do:'jump',times:1}],then:'finished'}][i++]
    return pass
  })
  r.s.settings.auto=true;r.s.minds.Nia.initiative=false
  await r.run(2);assert.equal(r.m.doing.kind,'rest')
  r.s.settings.manner='order';r.life.hear('Leo','Room','Jump once.')
  await r.run(25,()=>r.m.tasks[0]?.status==='done')
  const acts=r.calls.filter(([k])=>k==='act').map(([,c])=>c)
  assert.equal(acts.length,3);assert.ok(acts.every(c=>c.must&&c.turn===0&&c.attention&&c.task==='jump once'))
  assert.equal(acts[2].help,'jump');assert.equal(acts[2].plan,'Check the ground first.')
  assert.equal(r.m.tasks[0].status,'done');assert.equal(r.m.practice.filter(q=>q.op==='jump').length,1)
  assert.equal(r.clips.length+r.s.chat.length+r.shows.length,0)
  assert.ok(!r.m.practice.some(q=>q.op==='emote'))
})

test('no joint activity begins until both agree, and either can leave on the first line',async()=>{
  for(const answer of ['no','yes, now']){
    const r=rig(k=>k==='choose'?{do:'talk',with:'Nia',posture:'keep'}:k==='asked'?{answer}:k==='line'?{say:'',then:'finished'}:pass)
    r.s.settings.auto=true;r.s.minds.Nia.initiative=false
    await r.run(.3);r.s.settings.auto=false;await r.run(18)
    assert.equal(r.calls.filter(([k])=>k==='asked').length,1)
    assert.equal(r.calls.filter(([k])=>k==='line').length,answer==='no'?0:1)
    assert.ok(!r.m.doing&&!r.s.minds.Nia.doing)
    assert.equal(r.clips.length,0);assert.ok(!r.m.practice.some(q=>q.op==='emote'))
  }
})
test('leave on the first computer turn never runs code or types',async()=>{
  const r=rig(k=>k==='code'?{do:'leave',program:'print("no")'}:pass)
  r.life.direct('Leo',goalFor('computer'))
  await r.run(35,()=>r.m.tasks[0]?.status==='done')
  assert.equal(r.calls.filter(([k])=>k==='code').length,1);assert.equal(r.m.tasks[0]?.status,'done')
  assert.ok(!r.s.screen?.out&&!r.m.practice.some(x=>x.op==='type'||x.op==='emote'))
})

test('the clip owns the cues, including delayed step words, repeated lines and silent brackets',async()=>{
  const r=rig()
  const tone=[{at:'start',pitch:4}]
  r.life.tell('Leo','Look here',null,{id:11,tone,express:[cue('nod',2)]})
  r.life.tell('Nia','Look here',null,{id:12,express:[cue('wink',1)]})
  r.life.tell('Nia','Look here',null,{id:12,express:[cue('wink',1)]})
  assert.equal(r.shows.length,1);assert.equal(r.shows[0].n,'Leo');assert.equal(r.clips[0][1],tone)
  assert.equal(r.shows[0].voice.id,r.clips[0][0].id)
  await r.run(1.4)
  assert.equal(r.shows[1].n,'Nia');assert.equal(r.shows[1].voice.id,r.clips[1][0].id)
  assert.equal(r.shows[1].cues[0].at,1);assert.equal(r.clips.length,2)
  r.life.tell('Nia','Look here',null,{id:13,express:[cue('nod',9)]})
  r.life.tell('Leo','',null,{express:[cue('shake')]})
  assert.equal(r.shows.at(-1).voice,null);assert.equal(r.shows.length,3)
  await r.run(3)
  assert.equal(r.clips.length,3);assert.equal(r.shows.length,3)
  assert.match(r.s.minds.Nia.story.join(' '),/word 9/)
  r.life.order('Leo',{text:'two steps',steps:[{do:'say',text:'',express:[cue('shake')]},{do:'say',text:'Look here',tone,express:[cue('wink',2)]}],fin:true})
  await r.run(5)
  assert.equal(r.shows.length,5);assert.equal(r.clips.length,4)
  assert.equal(r.shows[3].voice,null);assert.equal(r.shows[4].voice.id,r.clips[3][0].id)
  assert.equal(r.shows[4].cues[0].moves[0].part,'wink')
})
test('cancelling a pending clip cannot play its gestures, failed audio cannot time a word',async()=>{
  let ready
  const r=rig(undefined,{speak:()=>new Promise(done=>ready=done)})
  r.life.tell('Leo','Hello',null,{express:[cue()]})
  r.life.stop('Leo');ready({timeline:{seconds:2,words:[0]}})
  await r.run(8);assert.equal(r.shows.length,0);assert.ok(!r.s.caption)
  const q=rig(undefined,{speak:()=>Promise.reject(Error('no sound'))})
  q.life.tell('Leo','Hello',null,{express:[cue('nod',1),cue('wink')]})
  await q.run(2);assert.equal(q.shows.length,1)
  assert.deepEqual(q.shows[0].cues.map(c=>c.at),['start'])
})
test('occupied hands stay occupied, a peer of an ordered resident can still decline',async()=>{
  const r=rig(()=>({answer:'yes, now'}))
  r.p.held='apple';r.s.people.Nia.offer='Leo';r.s.people.Nia.held='orange'
  r.m.asks.push({from:'Nia',offer:'orange',at:r.s.time})
  r.life.tell('Leo','',null,{express:[{...cue(),right:[{point:'Nia'}]}]})
  r.life.step();await null;await null
  await r.run(1)
  assert.equal(r.calls[0][1].must,false);assert.equal(r.p.held,'apple');assert.deepEqual(r.shows[0].cues[0].right,[])
  assert.ok(!r.p.action&&!r.p.queue.length)
  const q=rig(()=>({answer:'no'}))
  q.life.order('Leo',{text:'offer a greeting',steps:[{do:'greet',who:'Nia',how:'handshake'}],fin:true})
  await q.run(18)
  const offer=q.calls.find(([k])=>k==='asked')?.[1]
  assert.ok(offer&&!offer.must&&offer.name==='Nia');assert.ok(!q.s.minds.Nia.practice.some(x=>x.op==='greet'))
})
test('a private Order cannot put step speech, plans or another request into the room',async()=>{
  const r=rig()
  r.life.order('Leo',{text:'private work',secret:true,steps:[
    {do:'say',text:'secret answer',express:[cue()]},{do:'ask',who:'Nia',text:'secret question'}],fin:true})
  await r.run(5)
  assert.deepEqual(r.s.chat.map(c=>[c.channel,c.text]),[['Leo','secret answer']])
  assert.equal(r.clips.length+r.shows.length,0);assert.ok(!r.s.caption)
  assert.doesNotMatch(JSON.stringify(r.life.facts('Nia')),/secret/)
})
test('a missing model queues a private message, a loaded model never inherits demo actions',async()=>{
  let ready=false,demo=false
  const r=rig(()=>({kind:'talk',reply:'Here.'}),{ready:()=>ready,demo:()=>demo})
  r.life.hear('Leo','Leo','Are you there?')
  await r.run(6);assert.equal(r.calls.length,0);assert.ok(!r.p.action&&!r.m.doing)
  ready=true;await r.run(2);assert.equal(r.calls.length,1);assert.equal(r.s.chat[0].channel,'Leo')
  assert.equal(r.clips.length,0)
  ready=false;demo=true;r.life.direct('Leo',goalFor('dance','robot'))
  await r.run(.5);assert.equal(r.m.doing?.by,'demo');assert.ok(r.p.action||r.p.queue.length)
  ready=true;demo=false;r.life.step()
  assert.ok(!r.m.doing&&!r.p.action&&!r.p.queue.length&&!r.s.caption)
  await r.run(2);assert.equal(r.calls.length,1)
})

test('failed work pauses, no retry, invented result or report',async()=>{
  const r=rig(()=>{throw Error('offline')})
  r.life.order('Leo',{text:'Try something.'})
  await r.run(15)
  assert.equal(r.calls.length,1);assert.equal(r.m.tasks[0].status,'paused')
  assert.match(r.m.tasks[0].result,/offline/);assert.equal(r.s.chat.length,0)
  assert.ok(!r.m.doing&&!r.p.action)
})
test('a new decision sees its own chosen detail without a duplicate room image',async()=>{
  let i=0
  const r=rig(()=>i++?pass:{mode:'attend',edits:[{focus:'body:rightHand'},{slot:2,text:'check my grip'}]})
  r.life.hear('Leo','Room','What do you notice?')
  await r.run(4)
  assert.equal(r.calls.length,2)
  const c=r.calls[1][1];assert.equal(c.image,undefined);assert.equal(c.attention.working[2],'check my grip')
  assert.match(c.attention.detail.join(' '),/Empty grip/);assert.equal(r.s.chat.length,0)
  r.m.vision=false;r.m.focus=null;r.life.hear('Leo','Room','Another question')
  await r.run(2);assert.equal(r.calls[2][1].image,undefined)
})
test('only an explicit yes accepts an Ask, a forged order cannot supply authority',async()=>{
  for(const kind of ['order','yes']){
    const r=rig(()=>({kind,task:'jump',steps:[{do:'jump',times:1}],finished:true}))
    send(r,'host');await r.run(6)
    assert.ok(!r.m.tasks.some(t=>t.must))
    assert.equal(r.m.practice.filter(p=>p.op==='jump').length,kind==='yes'?1:0)
  }
})
test('independent private threads can be reopened or dismissed by id',async()=>{
  let replies=0
  const r=rig(()=>++replies>2?pass:{mode:'later',seconds:100})
  r.life.converse('Leo','Leo','first');r.life.converse('Leo','Room','second')
  await r.run(2);const [first,second]=r.m.pending
  assert.equal(r.life.dismiss('Leo',second.id),true)
  assert.equal(r.life.resume('Leo',first.id),true)
  await r.run(1)
  assert.deepEqual(r.calls.map(([,c])=>[c.text,c.private]),[['first',true],['second',false],['first',true]])
  assert.equal(r.s.chat.length,0);assert.equal(r.m.pending.length,0)
})
test('an invitation cannot outlive a newer order, even with a late yes',async()=>{
  let resolve
  const r=rig(k=>k==='choose'?{do:'talk',with:'Nia'}:k==='asked'?new Promise(done=>resolve=done):pass)
  r.s.settings.auto=true;r.s.minds.Nia.initiative=false
  await r.run(1);assert.ok(r.m.pair)
  r.s.settings.auto=false
  r.life.order('Leo',{text:'jump',steps:[{do:'jump',times:1}],fin:true})
  resolve({answer:'yes, now',say:'Too late',express:[cue()]})
  await r.run(7)
  assert.ok(!r.m.pair&&!r.s.minds.Nia.doing)
  assert.equal(r.m.tasks[0].status,'done')
  assert.equal(r.shows.length+r.clips.length,0)
})

test('a loaded resident asks its model instead of using random autopilot',async()=>{
  const r=rig(()=>pass,{random:()=>{throw Error('random choice used for a loaded resident')}})
  r.s.settings.auto=true
  await r.run(8)
  assert.ok(r.calls.some(([kind])=>kind==='choose'),'automatic activity did not reach the resident model')
  assert.ok(!r.m.doing||r.m.doing.by==='mind')
})

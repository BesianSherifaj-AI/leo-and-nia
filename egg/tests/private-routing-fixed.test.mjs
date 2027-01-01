// Who may hear a spoken private message. The expected outcomes were written from the intended rules before this file
// was run against any engine. They are not recorded behaviour: where the game differs, the game is wrong.
//  - One private message is for the resident of its box alone. Calling anybody besides refuses it: no chat row, no mind
//    call, nothing queued, for anybody. Calling nobody, or exactly that resident, delivers it to that resident only.
//  - "Private to everyone" is one private message per chosen resident. The client marks each of them, also when a held
//    one is sent again, and never marks a single private message. A mark never reaches anybody but the box owner.
//  - A Stop halts everybody it names on every way in, also where the rest of the sentence is refused.
//  - Room and typed lines do not follow these rules and stay as they were.
// The real worker and the real client sender are used. Only the browser and the wire are stand-ins; no model runs.
import test from 'node:test'
import assert from 'node:assert/strict'
import {worker} from './fixtures/astra-worker.mjs'
import {createSpokenSend} from '../web/spokensend.js'

const task='Walk to the garden gate.'
const sorted=a=>[...a].sort()

async function world(t,{third=false,seed=false}={}){
  const w=await worker(t),s=await w.boot()
  await w.send('attach');await w.tick()
  const {host}=w.owner()
  if(third)host.add({name:'Leonard'})
  const crew=Object.keys(s.minds)
  for(const n of crew)s.minds[n].initiative=false
  if(seed)for(const n of crew)await w.send('chat',n,task,n,'order')
  await w.tick()
  const rows0=s.chat.length
  let from=w.packets.length
  const answers=()=>w.packets.slice(from).filter(p=>p[0]==='D').map(p=>JSON.parse(p.slice(1)).host?.heard).filter(Boolean)
  const asked=()=>w.packets.slice(from).filter(p=>p[0]==='T').map(p=>JSON.parse(p.slice(1))[2])
  const queues=()=>Object.fromEntries(crew.map(n=>{const m=s.minds[n];return [n,JSON.stringify([m.orders,m.pending,m.tasks,m.stoppedUntil??null])]}))
  const settle=async()=>{for(let i=0;i<4;i++)await w.tick()}
  // A spoken line straight to the worker, as any client could send it.
  const direct=(box,words,more={})=>w.send('chat',box,words,box,{spoken:true,ref:71,manner:'order',...more})
  // The same through the real client sender. live, busy and crew can change under it.
  const page={live:true,sent:[],rows:[]}
  function client(to,{secret=true}={}){
    const room={get live(){return page.live},s:{minds:Object.fromEntries(crew.map(n=>[n,{residentId:s.minds[n].residentId}]))},send(...a){page.sent.push(a);return true}}
    const group=to==='everyone'?JSON.stringify(crew):undefined,owner=room.s.minds[to]?.residentId
    const route=()=>JSON.stringify([1,7,'order',to,secret,owner,0,0,group])
    const row=kind=>(...a)=>{page.rows.push([kind,...a])}
    const send=createSpokenSend({room:()=>room,line:{words:row('words'),hold:row('hold'),refused:row('refused')},route,
      target:()=>({to,secret,owner,group,manner:'order'}),busy:()=>!!page.busy,sayNow:()=>true})
    return {page,say:words=>send(words,{mark:route(),live:true}),again:([,words,,options])=>send(words,{...options,retry:true}),
      async flush(){for(const packet of page.sent)await w.send(...packet)}}
  }
  const halted=n=>s.minds[n].stoppedUntil>s.time
  const hasTask=n=>s.minds[n].orders.some(o=>o.text===task)||s.minds[n].tasks.some(r=>r.text===task&&['active','waiting','paused'].includes(r.status))
  const has=(n,words)=>s.minds[n].orders.some(o=>o.text===words)
  return {w,s,crew,answers,asked,queues,settle,direct,client,halted,hasTask,has,rows:()=>s.chat.slice(rows0),mark(){from=w.packets.length}}
}

// Nothing for anybody: no row, no mind call, no queue touched, and the answer names whoever was called.
async function refuses(x,box,words,who,more){
  x.mark();const before=x.queues()
  await x.direct(box,words,more);await x.settle()
  const why=box+' box: '+words
  assert.deepEqual(x.answers().map(a=>[a.did,sorted(a.who),a.stopped]),[['refused',sorted(who),undefined]],why)
  assert.deepEqual(x.rows(),[],why+': no chat row')
  assert.deepEqual(x.asked().map(q=>q.name),[],why+': no mind call')
  assert.deepEqual(x.queues(),before,why+': nothing queued')
}
// Exactly one private delivery for each of these, and nothing for the others.
function delivered(x,who,words,why){
  assert.deepEqual(sorted(x.rows().map(r=>r.channel)),sorted(who),why+': rows')
  for(const r of x.rows())assert.deepEqual([r.text,r.spoken],[words,true],why)
  for(const n of x.crew)assert.equal(x.s.minds[n].orders.filter(o=>o.text===words).length,who.includes(n)?1:0,why+': queue of '+n)
  const asked=x.asked()
  assert.deepEqual(sorted(asked.map(q=>q.name)),sorted(who),why+': mind calls')
  for(const q of asked)assert.equal(q.private,true,why+': private to '+q.name)
}

const mirrored=[['Leo','Nia'],['Nia','Leo']]

test('one private message that calls anybody besides its resident reaches nobody, two residents, both ways round',async t=>{
  const x=await world(t)
  for(const [own,other] of mirrored){
    for(const words of [`${own}, ${other}, come here.`,`${other}, ${own}, come here.`,`${own} and ${other}, come here.`,
      `${other} is waiting. ${own}, ${other}, come here.`,`${own}, sit down. ${other}, come here.`,
      'Everyone, sit down.','Both of you, come here.','You two, come here.',`${own} and everyone, come here.`])
      await refuses(x,own,words,[own,other])
    for(const words of [`${other}, come here.`,`Hey ${other}, come here.`,`${own} is waiting. ${other}, come here.`,`${other} can I tell you a secret?`,
      // On lines of their own, as a recognizer may write them.
      `${own} is waiting\n${other}, come here.`,`${own} is waiting\r\n${other}, come here.`])
      await refuses(x,own,words,[other])
    await refuses(x,own,`${own} is waiting\n${other}, ${own}, come here.`,[own,other])
  }
})

test('one private message that calls anybody besides its resident reaches nobody, three residents',async t=>{
  const x=await world(t,{third:true})
  const all=['Leo','Nia','Leonard']
  for(const box of all){
    await refuses(x,box,'Everyone, sit down.',all)
    for(const words of ['Leo, Nia, Leonard, come here.'])await refuses(x,box,words,all)
  }
  // Leonard is not Leo and Leo is not Leonard, in front and after a description.
  for(const words of ['Leonard, come here.','Nia is waiting. Leonard, go to her.','Nia is waiting. Leonard: go to her.'])await refuses(x,'Leo',words,['Leonard'])
  for(const words of ['Leo, come here.','Nia is waiting. Leo, go to her.'])await refuses(x,'Leonard',words,['Leo'])
  for(const box of ['Leo','Leonard'])for(const words of ['Leo, Leonard, come here.','Leonard, Leo, come here.','Nia is waiting. Leo, Leonard, come.'])
    await refuses(x,box,words,['Leo','Leonard'])
  await refuses(x,'Nia','Leo, Leonard, come here.',['Leo','Leonard'])
})

test('one private message that calls nobody or exactly its resident reaches that resident alone',async t=>{
  for(const [own,other] of mirrored)for(const words of ['Please sit down.',`${own}, come here.`,`${other} is waiting. ${own}, go to the door.`,`Go to ${other}.`])
    await t.test(own+' box: '+words,async t=>{
      const x=await world(t)
      await x.direct(own,words);await x.settle()
      assert.deepEqual(x.answers().map(a=>[a.did,a.who]),[['sent',[own]]]);delivered(x,[own],words,words)
    })
  for(const [box,words] of [['Leo','Leo, come here.'],['Leonard','Leonard, come here.'],['Leonard','Nia is waiting. Leonard, go to her.']])
    await t.test('three residents, '+box+' box: '+words,async t=>{
      const x=await world(t,{third:true})
      await x.direct(box,words);await x.settle()
      assert.deepEqual(x.answers().map(a=>[a.did,a.who]),[['sent',[box]]]);delivered(x,[box],words,words)
    })
})

test('the client sends none of the refused ones and never marks a single private message',async t=>{
  const x=await world(t,{third:true})
  for(const [box,words] of [['Leo','Leo, Nia, come here.'],['Leo','Nia, come here.'],['Leo','Everyone, sit down.'],['Leo','Leonard, come here.'],
    ['Leonard','Leo, come here.'],['Leo','Nia is waiting. Leo, Leonard, come.'],['Nia','Leo, Nia, come here.']]){
    const c=x.client(box);c.page.sent.length=c.page.rows.length=0;c.say(words)
    assert.deepEqual([c.page.sent,c.page.rows.map(r=>r[0])],[[],['refused']],box+' box: '+words)
  }
  for(const [box,words] of [['Leo','Sit down.'],['Leo','Leo, sit down.'],['Leonard','Leonard, sit down.'],['Leo','Stop!'],['Leo','Nia, stop, sit down.']]){
    const c=x.client(box);c.page.sent.length=0;c.say(words)
    assert.deepEqual(c.page.sent.map(p=>[p[1],p[2],'group' in p[4]]),[[box,words,false]],box+' box: '+words)
  }
  // A single message that waited and is sent again is still a single one.
  const c=x.client('Leo');c.page.sent.length=c.page.rows.length=0
  c.page.busy=true;c.say('Leo, sit down.');c.page.busy=false;c.again(c.page.rows.at(-1))
  assert.deepEqual(c.page.sent.map(p=>[p[1],'group' in p[4]]),[['Leo',false]])
})

test('Private to everyone: every leg is marked and each chosen resident gets the words in private once',async t=>{
  for(const [words,third,who] of [
    ['Please sit down.',false,['Leo','Nia']],['Everyone, sit down.',false,['Leo','Nia']],['Leo, Nia, come here.',false,['Leo','Nia']],
    ['Nia, Leo, come here.',false,['Leo','Nia']],['Nia raised her hand. Look at her.',false,['Leo','Nia']],
    ['Nia is waiting. Leo, Nia, come here.',false,['Leo','Nia']],['Nia, come here.',false,['Nia']],['Nia is waiting. Leo, go to her.',false,['Leo']],
    ['Leo, Leonard, come here.',true,['Leo','Leonard']],['Everyone, sit down.',true,['Leo','Nia','Leonard']],['Leonard, come here.',true,['Leonard']]
  ])await t.test((third?'three residents: ':'two residents: ')+words,async t=>{
    const x=await world(t,{third}),c=x.client('everyone')
    c.say(words)
    assert.deepEqual(sorted(c.page.sent.map(p=>p[1])),sorted(who));assert.ok(c.page.sent.every(p=>p[4].group===true&&p[1]===p[3]))
    await c.flush();await x.settle()
    assert.deepEqual(x.answers().map(a=>a.did),who.map(()=>'sent'))
    // Only two minds are asked at a time. The third is asked once the first has answered.
    if(who.length>2){
      assert.equal(x.asked().length,2)
      const [[id]]=x.w.questions().slice(-2);await x.w.send('thought',id,{way:'think'});await x.w.tick()
    }
    delivered(x,who,words,words)
  })
})

test('a leg of Private to everyone that had to wait is still a leg when it is sent again',async t=>{
  for(const words of ['Leo, Nia, come here.','Everyone, sit down.','Nia raised her hand. Look at her.'])for(const twice of [false,true])
    await t.test(words+(twice?' (waits twice)':''),async t=>{
      const x=await world(t),c=x.client('everyone')
      c.page.live=false;c.say(words);c.page.live=true
      let held=c.page.rows.splice(0);assert.deepEqual([held.map(r=>r[0]),c.page.sent],[['hold','hold'],[]])
      if(twice){c.page.busy=true;held.forEach(c.again);c.page.busy=false;held=c.page.rows.splice(0);assert.deepEqual(held.map(r=>r[0]),['hold','hold'])}
      held.forEach(c.again)
      assert.deepEqual(c.page.sent.map(p=>[p[1],p[4].group]),[['Leo',true],['Nia',true]])
      await c.flush();await x.settle();delivered(x,['Leo','Nia'],words,words)
    })
})

test('a mark never carries words to anybody but the resident of that box',async t=>{
  const x=await world(t,{third:true})
  // A leg that does not call its own resident.
  await refuses(x,'Leo','Nia, come here.',['Nia'],{group:true});await refuses(x,'Leo','Nia, Leonard, come here.',['Nia','Leonard'],{group:true})
  await refuses(x,'Leo','Leonard, come here.',['Leonard'],{group:true});await refuses(x,'Leonard','Leo, come here.',['Leo'],{group:true})
  // Only the exact mark counts.
  for(const group of ['true',1,{},['Leo','Nia'],'everyone',null])await refuses(x,'Leo','Leo, Nia, come here.',['Leo','Nia'],{group})
  // A forged mark on a single message: the owner hears it, nobody else does.
  const words='Leo, Nia, come here.';x.mark();await x.direct('Leo',words,{group:true});await x.settle();delivered(x,['Leo'],words,'forged')
})

test('a Stop halts exactly those it names, alone or before an order, on every way in',async t=>{
  // [way, box or recipient, words, three residents, halted, who also gets the words as an order]
  for(const [way,to,words,third,halted,orders] of [
    ['direct','Leo','Stop!',false,['Leo'],[]],['direct','Leo','Nia, stop!',false,['Nia'],[]],['direct','Leo','Leo, Nia, stop!',false,['Leo','Nia'],[]],
    ['direct','Leo','Everyone, stop!',true,['Leo','Nia','Leonard'],[]],['direct','Leo','Leonard, stop!',true,['Leonard'],[]],
    ['client','Leo','Nia, stop!',false,['Nia'],[]],['client','Leo','Leo, Nia, stop!',false,['Leo','Nia'],[]],['client','everyone','Stop!',true,['Leo','Nia','Leonard'],[]],
    ['client','everyone','Nia, stop!',false,['Nia'],[]],['room','Leo','Nia, stop!',false,['Nia'],[]],['room','everyone','Stop!',false,['Leo','Nia'],[]],
    // An order follows. For the box owner alone it is heard; otherwise it is refused and the halt is reported.
    ['direct','Leo','Leo, stop, sit down.',false,['Leo'],['Leo']],
    ['direct','Leo','Nia, stop, sit down.',false,['Nia'],[]],['client','Leo','Nia, stop, sit down.',false,['Nia'],[]],
    ['direct','Leo','Leo, Nia, stop. Sit down.',false,['Leo','Nia'],[]],['client','Leo','Leo, Nia, stop. Sit down.',false,['Leo','Nia'],[]],
    ['direct','Nia','Leo, Nia, stop. Sit down.',false,['Leo','Nia'],[]],['client','Nia','Leo, Nia, stop. Sit down.',false,['Leo','Nia'],[]],
    ['direct','Leo','Everyone, stop. Sit down.',true,['Leo','Nia','Leonard'],[]],['client','Leo','Everyone, stop. Sit down.',true,['Leo','Nia','Leonard'],[]],
    ['direct','Leo','Leonard, stop, sit down.',true,['Leonard'],[]],['direct','Leo','Leo, stop. Nia, sit down.',false,['Leo'],[]],
    // Somebody else is called after the order.
    ['direct','Leo','Leo, stop and sit down. Nia, come here.',false,['Leo'],[]],['client','Leo','Leo, stop and sit down. Nia, come here.',false,['Leo'],[]],
    ['direct','Nia','Nia, stop then sit down. Leo, come here.',false,['Nia'],[]],['client','Nia','Nia, stop then sit down. Leo, come here.',false,['Nia'],[]],
    // The group: each chosen one is halted and gets the order.
    ['client','everyone','Leo, Nia, stop. Sit down.',false,['Leo','Nia'],['Leo','Nia']],
    ['client','everyone','Everyone, stop. Sit down.',true,['Leo','Nia','Leonard'],['Leo','Nia','Leonard']],
    ['client','everyone','Leo, Nia, stop. Leo, Nia, sit down.',false,['Leo','Nia'],['Leo','Nia']],
    ['client','everyone','Stop, Leo, then sit down.',false,['Leo'],['Leo']],
    ['client','everyone','Stop, Leo and Nia, then sit down.',true,['Leo','Nia'],['Leo','Nia']],
    ['room','Leo','Leo, Nia, stop. Sit down.',false,['Leo','Nia'],['Leo','Nia']]
  ])await t.test([way,to,words,third?'three residents':''].filter(Boolean).join(' | '),async t=>{
    const x=await world(t,{third,seed:true})
    for(const n of x.crew)assert.ok(x.hasTask(n),'seeded '+n)
    x.mark();const before=x.queues()
    if(way==='direct')await x.direct(to,words)
    else{const c=x.client(to,{secret:way!=='room'});c.say(words);await c.flush()}
    for(const n of x.crew){
      assert.equal(x.halted(n),halted.includes(n),'halted '+n)
      if(halted.includes(n))assert.equal(x.hasTask(n),false,'earlier order of '+n)
      else assert.equal(x.queues()[n],before[n],'untouched '+n)
      assert.equal(x.has(n,words),orders.includes(n),'order of '+n)
    }
    const answers=x.answers();assert.ok(answers.length>0)
    assert.deepEqual(sorted(new Set(answers.flatMap(a=>a.did==='stopped'?a.who:a.stopped||[]))),sorted(halted),'reported as stopped')
    for(const a of answers)if(a.did==='sent')assert.ok(a.who.every(n=>orders.includes(n)))
    if(!orders.length)assert.ok(answers.every(a=>a.did!=='sent'))
  })
})

test('Room and typed lines are not touched by the private rules or by a mark',async t=>{
  // [channel, recipient, words, spoken, mark, who hears]
  for(const [channel,to,words,spoken,group,who] of [
    ['Room','Leo','Leo, Nia, come here.',true,false,['Leo','Nia']],['Room','Leo','Leo, Nia, come here.',true,true,['Leo','Nia']],
    ['Room','Leo','Nia, come here.',true,false,['Nia']],['Room','Leo','Nia, come here.',true,true,['Nia']],
    ['Room','everyone','Everyone, sit down.',true,false,['Leo','Nia']],['Room','Leo','Nia raised her hand. Look at her.',true,false,['Leo']],
    ['Room','everyone','Everyone, sit down.',false,false,['Leo','Nia']],['Room','anyone','Nia, come here.',false,false,['Nia']],
    ['Leo','Leo','Leo, Nia, come here.',false,false,['Leo']],['Leo','Leo','Nia is waiting. Go to her.',false,false,['Leo']]
  ])await t.test([channel,to,words,spoken?'spoken':'typed',group?'marked':''].filter(Boolean).join(' | '),async t=>{
    const x=await world(t)
    await x.w.send('chat',channel,words,to,spoken?{spoken:true,ref:3,manner:'order',...(group?{group:true}:{})}:'order');await x.settle()
    assert.deepEqual(x.rows().map(r=>[r.channel,r.text,!!r.spoken]),[[channel,words,spoken]])
    for(const n of x.crew)assert.equal(x.has(n,words),who.includes(n),n)
    const asked=x.asked();assert.deepEqual(sorted(asked.map(q=>q.name)),sorted(who))
    for(const q of asked)assert.equal(q.private===true,channel!=='Room')
    assert.deepEqual(x.answers().map(a=>[a.did,sorted(a.who)]),spoken?[['sent',sorted(who)]]:[])
  })
})

// The owner's decision of 1 January 2027: whoever is called in a later sentence counts too, also behind a greeting or
// without a comma, and the refusal names the residents called, not merely the name the words begin with.
// [words for the box of own, who is called]
const laterCalls=(own,other)=>[
  [`${own}, sit down. Hey ${other}, come here.`,[own,other]],
  [`Sit down. ${other}, come here.`,[other]],
  [`Sit down. Hey ${other}, come here.`,[other]],
  [`${own}, sit down. ${other} come here.`,[own,other]],
  [`Sit down. ${other} come here.`,[other]],
  [`Sit down! Okay, ${other}: come here.`,[other]],
  [`Sit down; then ${other}, come here.`,[other]],
  [`Sit down\n${other}, come here.`,[other]],
  [`Sit down\r\nHey ${other} come here.`,[other]],
  [`${own}, sit down. Everyone, come here.`,[own,other]],
  [`${own}, sit down. Hey everybody, come here.`,[own,other]],
  [`${own}, sit down. You two come here.`,[own,other]],
  [`${other} is waiting. ${own}, and ${other}, come here.`,[own,other]],
  [`Sit down. ${own} and ${other}, come here.`,[own,other]],
  [`Sit down. ${other} and ${own}, come here.`,[own,other]],
  [`${other}, come here. Hey ${own}, sit down.`,[own,other]],
  [`${own}, sit down. Come here, ${other}.`,[own,other]],
  [`${own}, sit down, ${other}, come here.`,[own,other]],
  [`${own}, sit down. ${other} can you come here?`,[own,other]],
  [`${own}, sit down. ${other}!`,[own,other]]
]
test('somebody else called in a later sentence: nothing reaches anybody and the refusal names who is called',async t=>{
  for(const [own,other] of mirrored)for(const [words,who] of laterCalls(own,other))
    await t.test(own+' box: '+JSON.stringify(words),async t=>{
      const x=await world(t)
      await refuses(x,own,words,who)
      const c=x.client(own);c.say(words)
      assert.deepEqual(c.page.sent,[],'nothing leaves the client')
      assert.deepEqual(c.page.rows.map(r=>r[0]),['refused'])
      const notice=c.page.rows[0][2]
      assert.equal(notice.english,'Not sent. Private is set to {to}, but you said {names}.')
      assert.deepEqual([notice.values.to,sorted(notice.values.names.split(', '))],[own,sorted(who)])
    })
  await t.test('three residents, whole names',async t=>{
    const x=await world(t,{third:true})
    await refuses(x,'Leo','Leo, sit down. Hey Leonard, come here.',['Leo','Leonard'])
    await refuses(x,'Leo','Sit down. Leonard, come here.',['Leonard']);await refuses(x,'Leonard','Sit down. Leo come here.',['Leo'])
    await refuses(x,'Nia','Nia, sit down. Hey Leo and Leonard, come here.',['Leo','Nia','Leonard'])
  })
})

test('somebody else only talked about in a later sentence: the box owner alone still hears it',async t=>{
  for(const [own,other] of mirrored)for(const words of [`${own}, sit down. ${other} is waiting.`,`Sit down. ${other} raised a hand.`,
    `${own}, look. ${other}'s coat is here.`,`${own}, sit down. ${own}, look at ${other}.`,`Sit down. Hey ${own}, go to ${other}.`,
    `${own}, sit down. Everyone is waiting.`,`${own}, sit down. ${own} and ${other} are friends.`,`Put it down. Both hands up.`,
    `${own}, sit down. ${other} never wants tea.`,`Look at the cat, ${other}, and the ball.`])
    await t.test(own+' box: '+words,async t=>{
      const x=await world(t),c=x.client(own)
      c.say(words);assert.deepEqual(c.page.sent.map(p=>[p[1],p[2],p[3]]),[[own,words,own]])
      await c.flush();await x.settle();delivered(x,[own],words,words)
    })
})

test('a Stop still halts exactly those it names when somebody else is called in a later sentence',async t=>{
  for(const [own,other] of mirrored)for(const way of ['direct','client'])for(const [words,halted] of [
    [`${own}, stop. Hey ${other}, come here.`,[own]],[`Stop. Hey ${other}, come here.`,[own]],[`${own}, stop and sit down. ${other} come here.`,[own]],
    [`${other}, stop. Hey ${own}, sit down.`,[other]]])
    await t.test([way,own+' box',words].join(' | '),async t=>{
      const x=await world(t,{seed:true});x.mark()
      if(way==='direct')await x.direct(own,words)
      else{const c=x.client(own);c.say(words);await c.flush()}
      for(const n of x.crew){assert.equal(x.halted(n),halted.includes(n),'halted '+n);assert.equal(x.has(n,words),false,'no order for '+n)}
      const answers=x.answers()
      assert.deepEqual(answers.map(a=>[a.did,a.stopped]),[['refused',halted]])
      assert.deepEqual(x.rows(),[])
    })
})

// Close-out of the same decision, 1 January 2027. Written before the fix, from the rules at the top of this file:
//  - Somebody called behind a joining word (and, then, dhe) or a comma inside a sentence is called too.
//  - "Private to everyone" goes to exactly those called, wherever they are called. Words that begin without calling or
//    describing anybody are for all chosen, as fixed earlier for "I asked / Nia, are you ready?" (decisions.mjs).
//    A Stop that names nobody halts all chosen.
//  - A remark about somebody, with nothing that sets the name apart and no greeting before it, calls nobody.
const midCalls=(own,other)=>[
  [`Go to the door and ${other}, then come here.`,[other]],
  [`Walk to the gate and ${other}, then wait.`,[other]],
  [`The cat and ${other}, they need you to come here.`,[other]],
  [`Sit down and ${other}, come here.`,[other]],
  [`Sit down, and ${other}, come here.`,[other]],
  [`Sit down then ${other}, come here.`,[other]],
  [`Sit down and then ${other}: come here.`,[other]],
  [`Ulu dhe ${other}, eja këtu.`,[other]],
  [`Sit down and hey ${other}, come here.`,[other]],
  [`Sit down and ${other} come here.`,[other]],
  [`Sit down, ${other} come here.`,[other]],
  [`Sit down, hey ${other}, come here.`,[other]],
  [`Sit down and everyone, come here.`,[own,other]],
  [`${own}, sit down and ${other}, come here.`,[own,other]],
  [`${own}, sit down. Look up and ${other}, come here.`,[own,other]],
  [`Go to the door and ${other}, come here.`,[other]],
  [`Sit down ${other}, come here.`,[other]],
  // The listener named at the end, behind a description of the box owner.
  [`${own} is waiting. Go to her, ${other}.`,[other]],
  // A greeting before the name calls, whatever follows.
  [`Sit down. Hey ${other} jumps are fun.`,[other]]
]
test('somebody else called behind a joining word: nothing reaches anybody and the refusal names who is called',async t=>{
  for(const [own,other] of mirrored)for(const [words,who] of midCalls(own,other))
    await t.test(own+' box: '+words,async t=>{
      const x=await world(t)
      await refuses(x,own,words,who)
      const c=x.client(own);c.say(words)
      assert.deepEqual(c.page.sent,[],'nothing leaves the client')
      assert.deepEqual(c.page.rows.map(r=>r[0]),['refused'])
      assert.deepEqual(sorted(c.page.rows[0][2].values.names.split(', ')),sorted(who))
    })
  await t.test('three residents, whole names',async t=>{
    const x=await world(t,{third:true})
    await refuses(x,'Leo','Sit down and Leonard, come here.',['Leonard']);await refuses(x,'Leonard','Sit down and Leo, come here.',['Leo'])
    await refuses(x,'Leo','Sit down and Nia, and Leonard, come here.',['Nia','Leonard'])
  })
})

test('a remark about somebody else is no call: the box owner alone hears it',async t=>{
  for(const [own,other] of mirrored)for(const words of [`Sit down. ${other} jumps first.`,`${own}, sit down. ${other} sleeps here.`,
    `Sit down. ${other} quickly runs to the door.`,`Sit down. ${other} ran away.`,`Sit down. ${other} and ${own} are friends.`,`Sit down. Then ${other} jumps.`,
    `I like you and ${other}, you are kind.`,`The cat and ${other}, they play.`,
    `${own}, the cat and ${other} come here often.`,`Sit down. ${other} in the garden is happy.`,
    `Go to the cat and ${other}, please.`,`Look at the cat and ${other}, then sit down.`,`Look at the cat and ${other}.`,
    `The cat and ${other} are here.`,`Sit down and look at ${other}.`,`Sit down and ${other} jumps first.`])
    await t.test(own+' box: '+words,async t=>{
      const x=await world(t),c=x.client(own)
      c.say(words);assert.deepEqual(c.page.sent.map(p=>[p[1],p[2],p[3]]),[[own,words,own]])
      await c.flush();await x.settle();delivered(x,[own],words,words)
    })
  // The same words with the name set apart are a call.
  for(const [own,other] of mirrored){
    const x=await world(t)
    await refuses(x,own,`Sit down. ${other}, jump first.`,[other]);await refuses(x,own,`Sit down. ${other} jump first.`,[other])
  }
})

test('Private to everyone: exactly those called get the words, also called in a later sentence or behind a joining word',async t=>{
  for(const [words,third,who] of [
    ['Leo, sit down. Hey Nia, come here.',false,['Leo','Nia']],['Nia, sit down. Hey Leo, come here.',false,['Leo','Nia']],
    ['Leo, sit down. Nia come here.',false,['Leo','Nia']],['Leo, sit down and Nia, come here.',false,['Leo','Nia']],
    ['Leo, sit down\nHey Nia, come here.',false,['Leo','Nia']],['Leo, sit down. Come here, Nia.',false,['Leo','Nia']],
    ['Leo, sit down. Everyone, come here.',false,['Leo','Nia']],
    ['Leo, sit down. Hey Nia, come here.',true,['Leo','Nia']],['Leo, sit down. Hey Leonard, come here.',true,['Leo','Leonard']],
    ['Leo, sit down. Nia jumps first.',false,['Leo']],['Leo, sit down. Nia is waiting.',true,['Leo']],
    ['Nia is waiting. Go to her, Leo.',false,['Leo']],['Hey Nia, come here.',true,['Nia']],
    ['Sit down. Nia jumps first.',false,['Leo','Nia']],['Sit down. Nia, come here.',false,['Leo','Nia']],
    ['Sit down and Nia, come here.',true,['Leo','Nia','Leonard']]
  ])await t.test((third?'three residents: ':'two residents: ')+JSON.stringify(words),async t=>{
    const x=await world(t,{third}),c=x.client('everyone')
    c.say(words)
    assert.deepEqual(sorted(c.page.sent.map(p=>p[1])),sorted(who));assert.ok(c.page.sent.every(p=>p[4].group===true&&p[1]===p[3]))
    await c.flush();await x.settle()
    assert.deepEqual(x.answers().map(a=>a.did),who.map(()=>'sent'))
    // Only two minds are asked at a time. The third is asked once the first has answered.
    if(who.length>2){const [[id]]=x.w.questions().slice(-2);await x.w.send('thought',id,{way:'think'});await x.w.tick()}
    delivered(x,who,words.replace(/\n/g,' '),words)
  })
  // The mark still opens nothing for a resident who is not called.
  const x=await world(t,{third:true})
  await refuses(x,'Leonard','Leo, sit down. Hey Nia, come here.',['Leo','Nia'],{group:true})
})

test('a Stop is kept on every path when somebody else is called behind it',async t=>{
  // [way, box, words, three residents, halted, who gets the words as an order]
  const rows=[
    ['everyone','Leo, stop. Hey Nia, come here.',false,['Leo'],['Nia']],['everyone','Nia, stop. Hey Leo, come here.',false,['Nia'],['Leo']],
    ['everyone','Leo, stop. Hey Nia, come here.',true,['Leo'],['Nia']],
    ['everyone','Leo, stop. Sit down. Hey Nia, come here.',false,['Leo'],['Leo','Nia']],
    ['everyone','Stop. Hey Nia, come here.',false,['Leo','Nia'],['Leo','Nia']],['everyone','Stop. Sit down.',false,['Leo','Nia'],['Leo','Nia']],
    ['everyone','Stop. Come here, Nia.',false,['Leo','Nia'],['Nia']],
    ['everyone','Leo, Nia, stop. Leo, sit down. Hey Nia, come here.',true,['Leo','Nia'],['Leo','Nia']]]
  for(const [own,other] of mirrored)rows.push(
    [own,`Stop. Go to the door and ${other}, then come here.`,false,[own],[]],
    [own,`${own}, stop. Go to the door and ${other}, then come here.`,false,[own],[]],
    [own,`Stop. ${other} is it safe to tell you?`,false,[own],[]],[own,`Stop and ${other}, come here.`,false,[own],[]],
    [own,`${own}, stop and sit down and ${other}, come here.`,false,[own],[]],[own,`Stop. Come here, ${other}.`,false,[own],[]],[own,`Stop. ${other} jumps first.`,false,[own],[own]])
  for(const [box,words,third,halted,orders] of rows)for(const way of box==='everyone'?['client']:['direct','client'])
    await t.test([way,box,words,third?'three residents':''].filter(Boolean).join(' | '),async t=>{
      const x=await world(t,{third,seed:true});x.mark();const before=x.queues()
      if(way==='direct')await x.direct(box,words)
      else{const c=x.client(box);c.say(words);await c.flush()}
      for(const n of x.crew){
        assert.equal(x.halted(n),halted.includes(n),'halted '+n)
        assert.equal(x.hasTask(n),!halted.includes(n),'earlier order of '+n)
        if(!halted.includes(n)&&!orders.includes(n))assert.equal(x.queues()[n],before[n],'untouched '+n)
        assert.equal(x.has(n,words),orders.includes(n),'order of '+n)
      }
      const answers=x.answers()
      assert.deepEqual(sorted(new Set(answers.flatMap(a=>a.stopped||[]))),sorted(halted),'reported as stopped')
      assert.deepEqual(sorted(answers.filter(a=>a.did==='sent').flatMap(a=>a.who)),sorted(orders))
      assert.deepEqual(sorted(x.rows().map(r=>r.channel)),sorted(orders))
    })
})

test('direct private refusals include every name called on separate lines',async t=>{
  const x=await world(t,{third:true})
  for(const suffix of ['Leo, Leonard, come here.','Leo, answer.\nLeonard, come here.'])
    await t.test(suffix,()=>refuses(x,'Leo','Nia is waiting\n'+suffix,['Leo','Leonard']))
})

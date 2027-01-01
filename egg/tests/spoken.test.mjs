import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {god} from '../web/god.js'
import {quick} from '../web/orders.js'
import {addressed,called,stopping,spokenTarget,withoutAddress,stopPrefix,stopTargets,conditionalStop} from '../web/spoken.js'

function rig(on=true){
  const s=createWorld();for(const m of Object.values(s.minds))m.initiative=false
  const seen=[]
  const life=createLife(s,{brain:async(kind,c)=>{
    // A short spoken sentence is asked in the short turn first. This mind passes each one on to its full turn.
    if(kind==='quick'){seen.push(['hear',{...c,text:c.quick.heard.map(q=>q.text).join(' ')}]);return {way:'think'}}
    seen.push([kind,c]);return {kind:'talk',reply:'',steps:[],finished:true,remember:'',when:'now',task:'',say:'',gesture:'none'}},ready:()=>on,demo:()=>!on,engaged:()=>false,changed(){},speak(){}})
  const host=god(s,life)
  const run=async(seconds)=>{for(let i=0;i<seconds*20;i++){tick(s,.05);life.step();await null;await null}}
  return {s,life,host,seen,run}
}

test('spoken words never run quick orders without a mind',async()=>{
  const phrases=['wave','nod','bow','shake your head','thumbs up','raise your hands','raise your right hand','raise your left hand','crouch','wave to me','wave at me','wave hello','nod your head','take a bow','give me a thumbs up','hands up','put your hands up','raise your arms','lift your right hand','lift your left hand','crouch down','duck','jump','turn around','turn left','turn right','sit down','stand up','get up']
  for(const sentence of phrases){
    const {s,host,seen,run}=rig(false);assert.ok(quick(s,'Leo',sentence),sentence)
    const before=[s.people.Leo.x,s.people.Leo.z];const result=host.chat('Room',sentence,'Leo',false,false,{spoken:true,ref:1})
    await run(2)
    assert.equal(result.did,'offline',sentence);assert.deepEqual([s.people.Leo.x,s.people.Leo.z],before,sentence)
    assert.equal(s.chat.length,0,sentence);assert.equal(seen.filter(x=>x[0]==='hear').length,0,sentence)
  }
})

test('spoken targeting gives names priority over groups and private recipients',()=>{
  for(const sentence of ['Put both hands up','Nia, put both hands up','Leo, put both your hands down','All right, Nia, move forward','Nia, come here, guys are waiting']){
    const {host,seen}=rig();let to=sentence.startsWith('Nia,')?'Nia':undefined
    host.chat('Room',sentence,to,true,false,{spoken:true,ref:4});assert.equal(seen.filter(x=>x[0]==='hear').length, sentence.startsWith('Nia,')||sentence.startsWith('Leo,')||sentence.startsWith('All right')||sentence==='Put both hands up'?1:2,sentence)
    if(sentence.startsWith('Nia,')||sentence.startsWith('All right'))assert.equal(seen.find(x=>x[0]==='hear')[1].name,'Nia')
  }
  assert.equal(spokenTarget('Leo, sit down',{names:['Leo','Nia'],to:'Nia',secret:true}).refused,'private')
})

// Orders through the real room route. Left: who must hear it as an order.
const routed=[
  // A second name that is described, not spoken to.
  ['Leo, Nia raised her hand. Look at her.',['Leo']],
  ['Leo, Nia wants you to press her hand.',['Leo']],
  ['Leo, Nia will hold her arm up. Press gently.',['Leo']],
  ['Leo, Nia s hands are up. Press one down.',['Leo']],
  ["Leo, Nia's hand is up, press it.",['Leo']],
  ['Leo, Nia holds her hands up. Press one.',['Leo']],
  ['Leo, Nia can go first.',['Leo']],
  ['Leo, Nia wants a hug.',['Leo']],
  ['Leo, Nia needs help.',['Leo']],
  ['Leo, Nia has an apple, take it.',['Leo']],
  ['Leo, Nia does not want that.',['Leo']],
  ['Leo, Nia is waiting, can you see her?',['Leo']],
  ['Nia, Leo was first. Now you jump.',['Nia']],
  // Both are spoken to: plural address, an obligation on the second one, a question to both.
  ['Leo, Nia, dance.',['Leo','Nia']],
  ['Leo and Nia, dance.',['Leo','Nia']],
  ['Leo, Nia dance.',['Leo','Nia']],
  ['Leo, Nia hands up!',['Leo','Nia']],
  ['Leo, Nia need to stop.',['Leo','Nia']],
  ['Leo, Nia feed the cat.',['Leo','Nia']],
  ['Leo, Nia focus on me.',['Leo','Nia']],
  ['Leo, Nia has to jump and you too.',['Leo','Nia']],
  ['Leo, Nia must wait here.',['Leo','Nia']],
  ['Leo Nia is the lamp on?',['Leo','Nia']],
  ['Leo, Nia, is the lamp on?',['Leo','Nia']],
  ['Leo, Nia are you ready?',['Leo','Nia']],
  ['Leo, Nia can you jump?',['Leo','Nia']],
  ['Leo, Nia, has anyone seen the apple?',['Leo','Nia']],
  ['Leo, Nia and you should dance.',['Leo','Nia']],
  ['Leo, Nia raised her hand. Nia, keep it up.',['Leo','Nia']]
]
// Not decidable from the words once punctuation is lost. Recorded as what the parser does today, not as correct.
const ambiguous=[
  ['Leo, Nia is the tallest, right?',['Leo','Nia'],'reads as a question to both; may be a remark to Leo about Nia'],
  ['Leo, Nia is your turn to jump.',['Leo'],'garbled; may have meant Nia'],
  ['Leo, Nia left foot forward.',['Leo','Nia'],'"left" may be a verb about Nia or a side for both'],
  ['Leo, Nia jumps first.',['Leo','Nia'],'a verb outside the closed list still reaches both']
]

test('a second name is an addressee only when it is spoken to, through the real room route',async()=>{
  for(const [text,who,why] of [...routed,...ambiguous]){
    const {host,seen,run}=rig()
    host.chat('Room',text,'anyone',true,false,'order')
    await run(.4)
    const heard=seen.filter(([kind])=>kind==='hear').map(([,c])=>[c.name,c.source,c.must,c.text])
    assert.deepEqual(heard,who.map(n=>[n,'host',true,text]),text+(why?' ('+why+')':''))
  }
  for(const [text,who] of [...routed,...ambiguous])assert.deepEqual(addressed(text,['Leo','Nia']).names,who,text)
})

test('a description never takes an order from the chosen, private, group or later-named listener',async()=>{
  // [channel, chosen recipient, words, who hears it (p = in private)]
  for(const [channel,to,text,who] of [
    // The host chose the listener by hand; the sentence opens by describing the other one.
    ['Room','Leo','Nia raised her hand. Look at her.',['Leo']],
    ['Room','Leo','Nia wants you to press her hand.',['Leo']],
    ['Room','Leo','Nia s hands are up. Press one down.',['Leo']],
    // A private box stays private and with its owner.
    ['Nia','Nia','Leo is waiting. Go to him.',['Nia p']],
    ['Nia','Nia','Nia, Leo is waiting. Go to him.',['Nia p']],
    // Group forms reach both, whoever is described after them.
    ['Room','anyone','You two, Nia has the ball, pass it around.',['Leo','Nia']],
    ['Room','anyone','Everyone, Leo is holding the door. Go through.',['Leo','Nia']],
    ['Room','anyone','Both of you, Nia wants to dance.',['Leo','Nia']],
    // A listener named later in a sentence of their own is added, or is the only one.
    ['Room','anyone','Leo, Nia wants a hug. Then Nia, hug him back.',['Leo','Nia']],
    ['Room','anyone','Nia is waiting. Leo, go to her.',['Leo']],
    // An explicit name still wins over the box the host had open (rule from before this change).
    ['Room','Nia','Leo, Nia raised her hand. Look at her.',['Leo']]
  ]){
    const {host,seen,run}=rig()
    host.chat(channel,text,to,true,false,'order')
    await run(.4)
    const heard=seen.filter(([kind])=>kind==='hear').map(([,c])=>c.name+(c.private?' p':''))
    assert.deepEqual(heard,who,text)
  }
})

// A name that opens the sentence: a genuine question to that person against a description of that person.
const opens={
  // The helper verb has its subject behind it, or a comma sets the name apart.
  question:['Nia can I tell you a secret?','Nia can I tell you a secret','Nia may I ask you something','Nia did he hurt you',
    'Nia is Leo here?','Nia, can I tell you a secret?','Nia, is Leo here','Nia, has the ball gone?',
    'Nia is it safe to tell you my secret?','Nia is there anything I can do for you?','Nia is everyone ready?','Nia is it okay if I sit'],
  // About Nia, also as a question about her to somebody else. A question mark alone is no address.
  description:['Nia raised her hand. Look at her.','Nia can go first.','Nia is waiting. Go to her.','Nia has her hands up. Press one.',
    'Nia wants you to press her hand.','Nia has the ball?','Nia is my friend, right?','Nia has Leo’s ball?','Nia is tired?',
    'Nia has Leo s ball?','Nia is Leo s partner?','Nia has Leo on the phone?','Nia has Leo with her?','Nia had Leo waiting?',
    'Nia did Leo a favor?','Nia has it. Take it from her.','Nia is there. Go to her.','Nia did it first.'],
  // Not decidable from the words: each may be said to Nia or about her. Recorded as what the parser does today
  // (nobody is named, the chosen recipient hears it), not as correct.
  unresolved:[['Nia is the lamp on?',[],'may ask Nia with the comma lost'],
    ['Nia is my hand cold?',[],'may ask Nia with the comma lost'],
    ['Nia can your arm move?',[],'may ask Nia, or ask somebody else about Nia'],
    ['Nia is Leo here',[],'no question mark: may ask Nia about Leo'],
    ['Nia has Leo eaten?',[],'may ask Nia about Leo; behind has, had, does and did a name is as often an object'],
    ['Nia did Leo hurt you?',[],'the same: reads as a remark about Nia although it most likely asks her']]
}

test('a genuine question to the opening name is an address, a description of it is not',()=>{
  const names=['Leo','Nia']
  for(const text of opens.question)assert.deepEqual(addressed(text,names).names,['Nia'],text)
  for(const text of opens.description)assert.deepEqual(addressed(text,names).names,[],text)
  for(const [text,who,why] of opens.unresolved)assert.deepEqual(addressed(text,names).names,who,text+' ('+why+')')
  // Listeners named later are read like any address, also two in a row.
  assert.deepEqual(addressed('Nia is waiting. Leo, Nia, come here',names).names,['Leo','Nia'])
  assert.deepEqual(addressed('Nia is waiting. Leo, go to her.',names).names,['Leo'])
  assert.deepEqual(addressed('Nia raised her hand. Leo and Nia, clap.',names).names,[])  // characterization: joined names need a comma after them
  assert.deepEqual(addressed('Nia raised her hand. Leo, Nia is tired, help her.',names).names,['Leo'])
})

// Everything one sentence caused: each channel row, and each call to a mind in order. One spoken line is one
// channel row and, for its listener, the short turn followed by the full turn (this rig passes the short one on).
const delivery=(s,seen)=>({chat:s.chat.map(c=>[c.channel,c.text]),
  minds:seen.map(([,c])=>[c.name,c.quick?'short':'full',c.private===true])})

test('the spoken private box refuses a genuine address to the other one and sends nothing, and still takes a description',async()=>{
  for(const text of opens.question){
    const {s,host,seen,run}=rig()
    const r=host.chat('Leo',text,'Leo',true,false,{spoken:true,ref:2});await run(.4)
    assert.equal(r.did,'refused',text)
    assert.deepEqual(delivery(s,seen),{chat:[],minds:[]},text+': no channel row and no mind call, for Leo or for Nia')
    for(const m of Object.values(s.minds))assert.equal((m.pending||[]).length+(m.orders||[]).length,0,text)
  }
  // A description of Nia is not sent to Leo's box either: the words do not say whom they are for.
  // This refuses genuine remarks about her too. Calling Leo by name sends them.
  for(const text of opens.description){
    const {s,host,seen,run}=rig()
    const r=host.chat('Leo',text,'Leo',true,false,{spoken:true,ref:2});await run(.4)
    assert.deepEqual([r.did,r.who],['refused',['Nia']],text)
    assert.deepEqual(delivery(s,seen),{chat:[],minds:[]},text)
    for(const m of Object.values(s.minds))assert.equal((m.pending||[]).length+(m.orders||[]).length,0,text)
    const again=rig(),said='Leo, '+text
    const sent=again.host.chat('Leo',said,'Leo',true,false,{spoken:true,ref:2});await again.run(.4)
    // Where the words read as said to both ("Leo, Nia has the ball?"), the engine refuses as the client does.
    if(spokenTarget(said,{names:['Leo','Nia'],to:'Leo',secret:true}).refused){
      assert.equal(sent.did,'refused',said);assert.deepEqual(delivery(again.s,again.seen),{chat:[],minds:[]},said);continue
    }
    assert.equal(sent.did,'sent',said)
    assert.deepEqual(delivery(again.s,again.seen),{chat:[['Leo',said]],minds:[['Leo','short',true],['Leo','full',true]]},said)
  }
  // Her own private box takes the question to her.
  const {s,host,seen,run}=rig()
  const r=host.chat('Nia','Nia can I tell you a secret?','Nia',true,false,{spoken:true,ref:2});await run(.4)
  assert.equal(r.did,'sent')
  assert.deepEqual(delivery(s,seen),{chat:[['Nia','Nia can I tell you a secret?']],minds:[['Nia','short',true],['Nia','full',true]]})
})

test('in the Room a genuine question reaches the one it names, a description stays with the chosen one',async()=>{
  for(const [texts,who] of [[opens.question,'Nia'],[opens.description,'Leo']])for(const text of texts){
    const {host,seen,run}=rig()
    host.chat('Room',text,'Leo',true,false,'order');await run(.4)
    assert.deepEqual(seen.filter(([kind])=>kind==='hear').map(([,c])=>c.name),[who],text)
  }
  const {host,seen,run}=rig()
  host.chat('Room','Nia is waiting. Leo, Nia, come here','anyone',true,false,'order');await run(.4)
  assert.deepEqual(seen.filter(([kind])=>kind==='hear').map(([,c])=>c.name),['Leo','Nia'])
})

// One sentence through every route, with everything it caused. The host has Leo chosen each time.
async function routes(text){
  const names=['Leo','Nia']
  const one=async(channel,to,manner)=>{
    const {s,host,seen,run}=rig()
    const r=host.chat(channel,text,to,true,false,manner);await run(.4)
    return {did:typeof r==='string'?'note':r?.did,...delivery(s,seen),queued:Object.values(s.minds).reduce((sum,m)=>sum+(m.pending||[]).length+(m.orders||[]).length,0)}
  }
  return {parser:addressed(text,names),client:spokenTarget(text,{names,to:'Leo',secret:true}),
    typed:await one('Room','Leo','order'),spoken:await one('Room','Leo',{spoken:true,ref:3}),
    open:await one('Room','anyone',{spoken:true,ref:3}),box:await one('Leo','Leo',{spoken:true,ref:3})}
}
const typedTo=who=>who.map(n=>[n,'full',false]),spokenTo=who=>[...who.map(n=>[n,'short',false]),...who.map(n=>[n,'full',false])]
// Who must hear it in the Room (typed and spoken alike), what the parser names, and what Leo's private box does.
// opened: the name the sentence begins with without addressing it.
async function everyRoute(text,{names,all=false,opened,room,box},note=''){
  const r=await routes(text),why=text+(note?' ('+note+')':'')
  assert.deepEqual(r.parser,opened?{names,all,opened}:{names,all},why)
  // The client refuses before the wire when a name other than the box owner is addressed, and when the words
  // begin with another name and call nobody.
  assert.deepEqual(r.client,names.length&&(names.length!==1||names[0]!=='Leo')?{refused:'private',said:names}:
    !names.length&&opened&&opened!=='Leo'?{refused:'unclear',said:[opened]}:{},why)
  assert.equal(box,r.client.refused?'refused':'sent',why+': the engine guard agrees with the client')
  assert.deepEqual([r.typed.chat,r.typed.minds],[[['Room',text]],typedTo(room)],why+': typed Room')
  for(const way of ['spoken','open']){
    assert.equal(r[way].did,'sent',why+': '+way)
    assert.deepEqual([r[way].chat,r[way].minds],[[['Room',text]],spokenTo(room)],why+': spoken Room, '+way)
  }
  if(box==='refused')assert.deepEqual(r.box,{did:'refused',chat:[],minds:[],queued:0},why+': private box of Leo')
  else assert.deepEqual([r.box.did,r.box.chat,r.box.minds],['sent',[['Leo',text]],[['Leo','short',true],['Leo','full',true]]],why+': private box of Leo')
}

// Both named or a group: the client refuses Leo's private box, and the engine sent directly refuses it too and delivers nothing.
async function groupRoute(text,{names,all,opened,room},note=''){
  const r=await routes(text),why=text+(note?' ('+note+')':'')
  assert.deepEqual(r.parser,opened?{names,all,opened}:{names,all},why)
  assert.deepEqual(r.client,{refused:'private',said:names},why)
  assert.deepEqual([r.typed.chat,r.typed.minds],[[['Room',text]],typedTo(room)],why+': typed Room')
  for(const way of ['spoken','open'])assert.deepEqual([r[way].did,r[way].chat,r[way].minds],['sent',[['Room',text]],spokenTo(room)],why+': spoken Room, '+way)
  assert.deepEqual(r.box,{did:'refused',chat:[],minds:[],queued:0},why+': private box of Leo, sent directly')
}

test('a question to the opening name reaches only that name on every route, typed and spoken, and never Leo’s private box',async()=>{
  const toNia={names:['Nia'],room:['Nia'],box:'refused'}
  for(const text of ['Nia can I tell you a secret?','Nia can I tell you a secret','Nia is it safe to tell you my secret?',
    'Nia is there anything I can do for you?','Nia is it raining?','Nia is Leo here?','Nia is everyone ready?','Nia, is the lamp on?'])
    await everyRoute(text,toNia)
})

test('a description of Nia, also as a question about her, stays with the chosen one on every route',async()=>{
  // In the Room the chosen one hears it. Leo's private box does not take it: see the private guard below.
  const toLeo={names:[],opened:'Nia',room:['Leo'],box:'refused'}
  for(const text of ['Nia raised her hand. Look at her.','Nia has the ball?','Nia has Leo on the phone?','Nia has Leo with her?',
    'Nia had Leo waiting?','Nia did Leo a favor?','Nia has Leo s ball?','Nia is Leo s partner?','Nia has Leo’s ball?'])
    await everyRoute(text,toLeo)
  // A remark about Nia behind the later listener adds nobody.
  await everyRoute('Nia is waiting. Leo, Nia has the ball?',{names:['Leo'],opened:'Nia',room:['Leo'],box:'sent'})
})

test('group and two-name addresses still reach both on every route',async()=>{
  const both=['Leo','Nia']
  for(const [text,all,opened] of [['Everyone, come here.',true],['Everyone, Nia has the ball.',true],['Nia is waiting. Everyone, come here.',true],
    ['Leo and Nia, dance.',false],['Nia is waiting. Leo, Nia, come here',false,'Nia']])
    // The client refuses these before the wire. Sent directly, the engine refuses them as well: one private
    // message is for its resident alone. Only a marked leg of "Private to everyone" may call several.
    await groupRoute(text,{names:both,all,opened,room:both})
})

test('characterization: wordings that the words alone do not decide, and inherited routing risks, as they behave today',async()=>{
  // Not claims of correct routing. Each may deliver a genuine question to the chosen one instead of Nia, or the reverse.
  // In the Room these still go to the chosen one, so a genuine question to Nia can reach Leo there. OPEN, not solved.
  const toLeo={names:[],opened:'Nia',room:['Leo'],box:'refused'},toNia={names:['Nia'],room:['Nia'],box:'refused'},both=['Leo','Nia']
  for(const [text,note] of [['Nia is the lamp on?','may ask Nia with the comma lost; the parent sent it to Nia'],
    ['Nia is my hand cold?','may ask Nia; the parent sent it to Nia'],
    ['Nia has Leo eaten?','most likely asks Nia; the parent sent it to Nia'],
    ['Nia is Leo here','no question mark; the parent sent it to Nia'],
    ['Nia is waiting. Go to her, Leo.','inherited: the listener named at the end is not read; in the Room it reaches Leo only because he is chosen, and his private box refuses it']])
    await everyRoute(text,toLeo,note)
  await everyRoute('So Nia is waiting. Go to her.',toNia,'inherited: a filler word before the name makes a description an address')
  await groupRoute('Nia told everyone she is tired. Leo, go check.',{names:both,all:true,room:both},'inherited: an incidental group word reaches both')
  // OPEN in the Room: a joining word drops the second one called. Leo's private box does not take words that also call
  // Nia (owner's decision of 1 January 2027): refused on both sides, both called are named, nothing is delivered.
  const joined=await routes('Nia is waiting. Leo, and Nia, come here')
  assert.deepEqual(joined.parser,{names:['Leo'],all:false,opened:'Nia'})
  assert.deepEqual([joined.typed.chat,joined.typed.minds],[[['Room','Nia is waiting. Leo, and Nia, come here']],typedTo(['Leo'])])
  for(const way of ['spoken','open'])assert.deepEqual([joined[way].did,joined[way].chat,joined[way].minds],['sent',[['Room','Nia is waiting. Leo, and Nia, come here']],spokenTo(['Leo'])],way)
  assert.deepEqual(joined.client,{refused:'private',said:['Leo','Nia']})
  assert.deepEqual(joined.box,{did:'refused',chat:[],minds:[],queued:0})
  assert.deepEqual(addressed('Nia is waiting. Leonard, go to her',['Leo','Nia','Leonard']).names,['Leonard'],'whole names: Leonard is called, Leo is not matched')
  await groupRoute('Nia raised her hand. Is everyone ready?',{names:both,all:true,room:both},'a group question after a description; the parent sent it to Nia only')
})

test('a private box does not take spoken words that begin with the other one’s name and call nobody, for either resident',async()=>{
  const nothing={chat:[],minds:[],queued:0}
  const box=async(owner,text)=>{
    const {s,host,seen,run}=rig()
    const r=host.chat(owner,text,owner,true,false,{spoken:true,ref:5});await run(.4)
    return {did:r.did,who:r.who,...delivery(s,seen),queued:Object.values(s.minds).reduce((sum,m)=>sum+(m.pending||[]).length+(m.orders||[]).length,0)}
  }
  // queued is left out for a sent line: the owner's own order may be waiting there, which is the delivery itself.
  const sentTo=(owner,text)=>({did:'sent',who:[owner],chat:[[owner,text]],minds:[[owner,'short',true],[owner,'full',true]]})
  const sent=async(owner,text)=>{const {queued,...rest}=await box(owner,text);return rest}
  for(const [owner,other] of [['Leo','Nia'],['Nia','Leo']]){
    const names=['Leo','Nia'],client=text=>spokenTarget(text,{names,to:owner,secret:true})
    // The four questions the words do not decide, with and without their question mark, and plain descriptions.
    // Refusing a genuine description is the price: the host says the owner's name and it is sent.
    const open=[`${other} is the lamp on`,`${other} is my hand cold`,`${other} has ${owner} eaten`,`${other} did ${owner} hurt you`]
    const about=[`${other} raised a hand. Look.`,`${other} is waiting. Go there.`,`${other} has the ball.`,`${other} has ${owner} s ball.`,`${other} is waiting. Go there, ${owner}.`]
    for(const text of [...open,...open.map(q=>q+'?'),...about]){
      assert.deepEqual(client(text),{refused:'unclear',said:[other]},owner+' box: '+text)
      assert.deepEqual(await box(owner,text),{did:'refused',who:[other],...nothing},owner+' box: '+text)
      // Said again with the owner called in a later sentence, it is sent to the owner alone.
      const later=text.replace(/[.?]?$/,'. ')+owner+', answer me.'
      assert.deepEqual(client(later),{},owner+' box: '+later)
      assert.deepEqual(await sent(owner,later),sentTo(owner,later),owner+' box: '+later)
      // With the owner's name in front it is sent to the owner alone too. One exception is older than this guard
      // and is kept: "Leo, Nia is the lamp on?" is read as said to both, so the client names both and sends nothing.
      const front=owner+', '+text,two=/ is the lamp on\?$/.test(text)
      assert.deepEqual(client(front),two?{refused:'private',said:[owner,other]}:{},owner+' box: '+front)
      if(two)assert.deepEqual(await box(owner,front),{did:'refused',who:[owner,other],...nothing},owner+' box: '+front+' (sent directly, the engine refuses as the client does)')
      else assert.deepEqual(await sent(owner,front),sentTo(owner,front),owner+' box: '+front)
      // Calling the other one later does not send it to the owner: the private conflict is named.
      const away=text.replace(/[.?]?$/,'. ')+other+', answer me.'
      assert.deepEqual(client(away),{refused:'private',said:[other]},owner+' box: '+away)
      assert.deepEqual(await box(owner,away),{did:'refused',who:[other],...nothing},owner+' box: '+away)
    }
    // Controls that must keep working: the owner's own name in front, a mere mention, and no name at all.
    for(const text of [`${owner} is the lamp on?`,`${owner} raised a hand. Good.`,`Go to ${other}.`,`Tell me about ${other}.`,'Is the lamp on?']){
      assert.deepEqual(client(text),{},owner+' box: '+text)
      assert.deepEqual(await sent(owner,text),sentTo(owner,text),owner+' box: '+text)
    }
    // A Stop is a control, not ordinary speech, and the guard does not hold it back. Its effects are the parent's,
    // recorded whole. They differ from a refused line: a Stop does write its row in the owner's channel and halts.
    const halt=async text=>{
      const {s,host,seen,run}=rig()
      const r=host.chat(owner,text,owner,true,false,{spoken:true,ref:6});await run(.4)
      return {did:r.did,who:r.who,chat:s.chat.map(c=>[c.channel,c.text]),calls:seen.map(([kind,c])=>[kind,c.name,c.private===true]),
        queued:Object.values(s.minds).reduce((sum,m)=>sum+(m.pending||[]).length+(m.orders||[]).length,0)}
    }
    // A bare Stop halts the owner. The one mind call is the halted owner's own short remark, in private. The
    // other resident is neither halted nor called.
    assert.deepEqual(await halt('Stop.'),{did:'stopped',who:[owner],chat:[[owner,'Stop.']],calls:[['remark',owner,true]],queued:0})
    // A Stop that names the other one halts that one from this box, as before: explicit, and the row stays in
    // the owner's channel. No mind is called and nothing is delivered to the other one as speech.
    assert.deepEqual(await halt(other+', stop.'),{did:'stopped',who:[other],chat:[[owner,other+', stop.']],calls:[],queued:0})
    assert.deepEqual(client(other+', stop.'),{})
    // A Stop with ordinary words for the other one behind it: the halt takes effect, the words are not sent.
    const mixed=await halt(other+', stop, sit down')
    assert.deepEqual([mixed.did,mixed.chat,mixed.calls,mixed.queued],['refused',[],[],0])
  }
})

test('a Stop in front keeps its own rules when a question to the other one follows',async()=>{
  // Unchanged from the parent, recorded with full delivery sets.
  const named=await routes('Leo, stop. Nia can I ask you something?')
  assert.deepEqual(named.spoken,{did:'refused',chat:[],minds:[],queued:0})
  assert.deepEqual(named.box,{did:'refused',chat:[],minds:[],queued:0})
  assert.deepEqual(named.typed.minds,[])
  // Characterization of an inherited risk: behind a bare Stop the question to Nia is not read as an address.
  const bare=await routes('Stop. Nia is it safe to tell you?')
  assert.deepEqual(bare.spoken.minds,spokenTo(['Leo']))
  assert.deepEqual(bare.open.minds,spokenTo(['Leo','Nia']))
  // Owner's decision of 1 January 2027: Leo's private box does not take the question to Nia.
  assert.deepEqual(bare.box,{did:'refused',chat:[],minds:[],queued:0})
})

test('a Stop that mentions the other resident halts only the one it names',()=>{
  const names=['Leo','Nia']
  for(const text of ['Leo, stop. Nia is not ready.','Leo, stop pressing Nia.','Leo stop, Nia wants to rest.']){
    const stop=stopping(text,names)
    assert.ok(stop,text)
    assert.deepEqual(stopTargets(text,names,stop),{names:['Leo'],all:false},text)
  }
  // Characterization, not a settled rule: with the name behind the Stop and a second sentence about the other
  // one, no name is taken today. Recorded so that a change is noticed.
  const text='Stop, Leo. Nia wants to rest.'
  assert.deepEqual(stopTargets(text,names,stopping(text,names)),{names:[],all:false})
})

test('a room order can describe another resident without addressing them',async()=>{
  for(const [text,who] of [
    ['Leo, Nia is holding both hands up in front of you. Gently press one of Nia s hands down with your hand.',['Leo']],
    ['Nia, Leo has both hands up. Look at him.',['Nia']],
    ["Leo, Nia's hands are up. Look at her.",['Leo']],
    ['Leo, Nia, raise your hands.',['Leo','Nia']],
    ['Leo and Nia, raise your hands.',['Leo','Nia']],
    ['Leo, Nia is waiting. Nia, raise your hands.',['Leo','Nia']]
  ]){
    const {host,seen,run}=rig()
    host.chat('Room',text,'anyone',true,false,'order')
    await run(.4)
    const heard=seen.filter(([kind])=>kind==='hear').map(([,c])=>[c.name,c.source,c.must,c.text])
    assert.deepEqual(heard,who.map(n=>[n,'host',true,text]),text)
  }
})

test('spoken stops work in ask and order modes, with or without a mind',()=>{
  for(const awake of [true,false])for(const manner of ['ask','order'])for(const sentence of ['No, stop!','Oh stop.','Stop','Nia, stop','Mos lëviz','Stop it.']){
    const {s,host}=rig(awake);s.settings.manner=manner
    const result=host.chat('Room',sentence,undefined,awake,false,{spoken:true,ref:1,unsure:true})
    assert.equal(result.did,'stopped',sentence);assert.ok(s.chat.length,sentence)
  }
  for(const sentence of ['Wait for me at the table','Pause the music please','Hold on to the ball'])assert.equal(stopping(sentence,['Leo','Nia']),null,sentence)
})

test('spoken private messages refuse mismatched names and preserve draft state',()=>{
  const {s,host,seen}=rig();s.drafts.Nia='typed draft'
  const bad=host.chat('Nia','Leo, sit down','Nia',true,false,{spoken:true,ref:2});assert.equal(bad.did,'refused');assert.equal(seen.length,0);assert.equal(s.chat.length,0)
  const stop=host.chat('Nia','Leo, stop','Nia',false,false,{spoken:true,ref:3});assert.equal(stop.did,'stopped')
  const sent=host.chat('Nia','Sit down','Nia',true,false,{spoken:true,ref:4});assert.equal(sent.did,'sent');assert.equal(seen.find(x=>x[0]==='hear')[1].private,true);assert.equal(s.chat.at(-1).channel,'Nia');assert.equal(s.drafts.Nia,'typed draft')
})

test('the full turn of spoken words matches the typed one and keeps the full stopping sentence',async()=>{
  const typed=rig(),spoken=rig()
  typed.host.chat('Room','Nia, wave',undefined,true)
  spoken.host.chat('Room','Nia, wave',undefined,true,false,{spoken:true,ref:8})
  await typed.run(.4);await spoken.run(.4)
  const full=r=>r.seen.find(x=>x[0]==='hear'&&!x[1].quick)[1],a=full(typed),b=full(spoken)
  assert.deepEqual(Object.keys(b).sort(),Object.keys(a).sort())
  for(const key of ['name','must','free','private','source','agency','to','persona','held','people','places'])assert.deepEqual(b[key],a[key],key)
  const unclear=rig();unclear.host.chat('Room','Nia, wave',undefined,true,false,{spoken:true,ref:9,unsure:true});await unclear.run(.4)
  const unclearContext=full(unclear)
  assert.equal(unclearContext.text,'Nia, wave');assert.match(unclearContext.to,/\(spoken, not heard clearly\)$/)
  const s=createWorld();for(const m of Object.values(s.minds))m.initiative=false
  const life=createLife(s,{brain:async()=>({kind:'order',task:'',steps:[],finished:true,remember:'',when:'now',reply:'',say:'',gesture:'none'}),ready:()=>true,demo:()=>false,engaged:()=>false,changed(){},speak(){}})
  const host=god(s,life);host.chat('Room','Nia, wave',undefined,true,false,{spoken:true,unsure:true});for(let i=0;i<4;i++){tick(s,.05);life.step();await null;await null}
  assert.equal((s.minds.Nia.tasks||[]).some(t=>t.text?.includes('not heard clearly')),false)
  assert.equal(s.minds.Nia.doing?.idea?.includes('not heard clearly')||false,false)
  const stopped=rig();stopped.host.chat('Room','Stop, sit down',undefined,true,false,{spoken:true,ref:10})
  await stopped.run(.4)
  assert.equal(stopped.seen.find(x=>x[0]==='hear')[1].text,'Stop, sit down')
})

test('addressed and stopping examples',()=>{
  const names=['Leo','Nia']
  for(const [text,want] of [['Nia, both hands up',['Nia']],['Leo and Nia, dance',['Leo','Nia']],['Leo, Nia, dance',['Leo','Nia']],['Leo dhe Nia, ejani',['Leo','Nia']],['Leo, sit down. Nia, jump.',['Leo','Nia']],['all right, Nia, move',['Nia']],['everyone move',['Leo','Nia']],['both turn left',['Leo','Nia']],['both hands up',[]],['Both of your hands up',[]],['Both of them',[]],['All your fingers open',[]],['All the way up',[]],['All of your fingers',[]],['All fingers open',[]],['All feet on the floor',[]],['All right',[]],['All done',[]],['All good',[]],['All in',[]],['All set',[]],['come here, Nia',['Nia']],['What do you think about Nia?',[]],['Look at Leo',[]],['north Leo',['Leo']]])assert.deepEqual(addressed(text,names).names,want,text)
  assert.equal(addressed('Nia, sit down and everybody wave',names).all,false)
  assert.equal(addressed('Nia and everybody, wave',names).all,true)
  for(const text of ['No, stop!','Oh stop.','Stop','Can you stop?','Stop it.','No. Stop it.','Oh, Nia, stop!','Stop please, Nia'])assert.equal(stopping(text,names)?.only,true,text)
  for(const text of ['Stop, sit down','Stop and come here','Stop. Nia, sit down.'])assert.equal(stopping(text,names)?.only,false,text)
  for(const text of ['Walk to the wall, then stop.','Go to the bus stop','Bring the ball, stop at the door','Tell Nia to wait','Is that enough?'])assert.equal(stopping(text,names),null,text)
  assert.equal(stopping('Later. Stop.',names),null)
  assert.equal(stopping('Later. Stop.',names,{misheard:true})?.only,true)
  assert.equal(stopping('stop dancing',names)?.only,true)
  for(const text of ["Don't stop",'Do not stop','I will not stop','Nia said stop','Wait for me at the table','Pause the music please','Hold on to the ball','Enough of that song'])assert.equal(stopping(text,names),null,text)
})

test('spoken stops cancel only the addressed running actions',async()=>{
  const s=createWorld();for(const m of Object.values(s.minds))m.initiative=false
  const life=createLife(s,{brain:async(kind,c)=>kind==='hear'?{
    kind:'order',task:c.text,reply:'',finished:true,remember:'',when:'now',say:'',gesture:'none',
    steps:c.name==='Leo'?[{do:'follow',who:'You',seconds:0}]:[{do:'circle',around:'lamp',times:9}]
  }:{kind:'talk',reply:'',steps:[],finished:true,remember:'',when:'now',task:'',say:'',gesture:'none'},ready:()=>true,demo:()=>false,engaged:()=>false,changed(){},speak(){}})
  const host=god(s,life),run=async(seconds)=>{for(let i=0;i<seconds*20;i++){tick(s,.05);life.step();await null;await null}}
  host.chat('Room','Leo, follow me',undefined,true)
  host.chat('Room','Nia, walk around the lamp 9 times',undefined,true)
  await run(4)
  assert.ok(s.people.Leo.action)
  assert.ok(s.people.Nia.action)
  host.chat('Room','Nia, stop',undefined,true,false,{spoken:true,ref:31})
  assert.equal(s.people.Nia.action,null)
  assert.ok(s.people.Leo.action)
  for(const sentence of ['Wait for me at the table','Pause the music please']){
    const before=[s.people.Leo.action,s.people.Nia.action]
    host.chat('Room',sentence,undefined,true,false,{spoken:true,ref:32})
    assert.deepEqual([s.people.Leo.action,s.people.Nia.action],before,sentence)
  }
  host.chat('Room','Stop, sit down',undefined,true,false,{spoken:true,ref:33})
  assert.equal(s.people.Leo.action,null)
  assert.equal(s.people.Nia.action,null)
})

test('offline spoken stops do not leave actions or doing state',()=>{
  for(const manual of [false,true]){
    const {s,host}=rig(false)
    const result=host.chat('Room','Stop',undefined,false,manual,{spoken:true,ref:44})
    assert.equal(result.did,'stopped')
    for(const n of Object.keys(s.minds)){
      assert.ok(!s.people[n].action)
      assert.ok(!s.minds[n].doing)
    }
  }
})

test('an unclear name goes to the only resident it can be, and never past a private box',()=>{
  const names=['Leo','Nia']
  for(const text of ['Leda, sit down.','Leia, put your hands up.'])assert.deepEqual(called(text,names,true).names,['Leo'],text)
  for(const text of ['Later. Sit down.','Later.','Left, a little more.'])assert.deepEqual(called(text,names,true).names,[],text)
  assert.deepEqual(called('Left, a little more.',names,true,'Nia').names,[])
  assert.deepEqual(called('Leda, sit down.',names,false).names,[]);assert.deepEqual(called('Look, a ball.',names,true).names,[])
  assert.deepEqual(called('Later, sit down.',['Leo','Lina'],true).names,[]);assert.deepEqual(called('Later.',names,true).names,[])
  const {s,host,seen}=rig()
  assert.equal(host.chat('Nia','Leda, sit down.','Nia',true,false,{spoken:true,ref:1,unsure:true}).did,'refused');assert.equal(s.chat.length,0)
  assert.deepEqual(host.chat('Room','Leda, sit down.',undefined,true,false,{spoken:true,ref:2,unsure:true}).who,['Leo'])
  assert.match(seen.find(x=>x[0]==='hear')[1].text,/^Leda, sit down\./)
  assert.deepEqual(host.chat('Room','Later. Stop.',undefined,true,false,{spoken:true,ref:3,unsure:true}).who,['Leo','Nia'])
})

function counted(on=true){
  const r=rig(on),stops=[],stop=r.life.stop
  r.life.stop=(n,seconds)=>{stops.push([n,seconds]);return stop(n,seconds)}
  return {...r,stops,asks:()=>r.seen.filter(x=>x[0]==='hear')}
}
const order=(r,text,to,{channel='Room',awake=true,unsure=false}={})=>r.host.chat(channel,text,to,awake,false,{spoken:true,ref:1,unsure})
const pure=['Stop, stop!','Stop! Stop!','Stop. Stop.','Stop, stop, stop.','Stop, please.','Stop, Leo!','Stop! Nia!','Stop, Leo and Nia.','Stop, now!','Stop, both of you!','Stop, everyone.','Wait, wait!','Wait, Leo.','Ndal, ndal!','Hold on, hold on.','Freeze, Nia!','Leo! Stop! Stop!','Stop, Leo, stop!','Stop right there.','I said stop!','No, no, no, stop!','Hey, stop that!',"Stop, don't move!",'Stop, don’t move!','Guys, stop!','All right, stop!','Stop, stop dancing!','...Stop.','- Stop.','"Stop."','“Stop!”','… Leo, stop.']

test('the usual forms of a Stop halt for good and are no order, spoken and typed',()=>{
  for(const text of pure){
    const said=counted();assert.equal(order(said,text).did,'stopped',text)
    const typed=counted();typed.host.chat('Room',text,undefined,true)
    for(const r of [said,typed]){assert.ok(r.stops.length&&r.stops.every(x=>x[1]===45),text+' '+JSON.stringify(r.stops));assert.equal(r.asks().length,0,text)}
  }
})

test('a Stop with an order behind it halts and keeps the whole sentence for the mind',()=>{
  for(const text of ['Stop, sit down','Stop, stop, sit down','Stop it, sit down','Stop Leo, sit down','Stop then sit down','Stop. Nia, sit down.','Stop, wait for me at the table','Stop, Nia, come here','Stop and come here']){
    const r=counted(),a=order(r,text);assert.equal(a.did,'sent',text);assert.ok(r.stops.length&&r.stops.every(x=>x[1]===4),text);assert.deepEqual(a.stopped,a.who,text)
    assert.ok(r.asks().length&&r.asks().every(x=>x[1].text===text),text)
  }
})

test('a bare Stop means everybody it names, wherever the name stands',()=>{
  for(const [text,to,want] of [['Stop, Leo, stop!','Nia',['Leo']],['Stop, Leo and Nia.','Nia',['Leo','Nia']],['Stop, everyone.','Nia',['Leo','Nia']],['Stop, Leo, now!','Nia',['Leo']],['Stop, stop!','Nia',['Nia']],['Stop, stop!',undefined,['Leo','Nia']]])
    assert.deepEqual(order(counted(),text,to).who,want,text)
  const r=counted(),a=order(r,'Stop, Leo!','Nia',{channel:'Nia'});assert.deepEqual([a.did,a.who,r.stops],['stopped',['Leo'],[['Leo',45]]])
})

test('typed orders keep their words behind the address',()=>{
  for(const [text,want] of [['Two steps forward','Two steps forward'],['Leo, two steps forward','two steps forward'],['Nia!!!, walk','walk'],["Nia's turn","Nia's turn"],["you'd better","you'd better"]])assert.equal(withoutAddress(text,['Leo','Nia']),want)
})

test('both and all in front of a part of the body reach one, groups reach everybody',()=>{
  for(const text of ['Both of your hands up','All your fingers open','All the way up','All of your fingers','Both feet on the floor','A bit more forward, all right?','Are you all right?','OK Leo, everybody is waiting'])assert.equal(order(counted(),text).who.length,1,text)
  for(const text of ['Put your hands up, both of you','Come here, guys','Sit down, everyone','Both turn left','All sit down','You two, dance'])assert.equal(order(counted(),text).who.length,2,text)
})

test('an unclear first word never takes the order from the one he chose',()=>{
  for(const text of ['Left, a little more.','Lift, both hands up.','Later, come to me.','Leda, sit down.'])assert.deepEqual(order(counted(),text,'Nia',{unsure:true}).who,['Nia'],text)
  for(const text of ['Left, a little more.','Lower, please, a bit.','No, a bit higher.'])assert.equal(order(counted(),text,'Nia',{channel:'Nia',unsure:true}).did,'sent',text)
  for(const text of ['Left, a little more.','No, sit down.','Near, please come.'])assert.deepEqual(called(text,['Leo','Nia'],true).names,[],text)
  assert.equal(spokenTarget('Leda, sit down.',{names:['Leo','Nia'],to:'Nia',secret:true,unsure:true}).refused,'private')
})

test('without a mind, and when refused, the answer says who was halted',()=>{
  const off=order(counted(false),'Stop, sit down',undefined,{awake:false});assert.deepEqual([off.did,off.stopped],['offline',['Leo','Nia']])
  const r=counted(),no=order(r,'Leo, stop, sit down','Nia',{channel:'Nia'});assert.deepEqual([no.did,no.stopped,r.stops,r.s.chat.length],['refused',['Leo'],[['Leo',4]],0])
})

test('a spoken Stop keeps its own address when the next sentence names someone else',()=>{
  for(const channel of ['Room','Nia']){
    const r=counted()
    const a=order(r,'Nia, stop! Leo, jump.','Nia',{channel})
    assert.equal(a.did,'refused')
    assert.deepEqual(a.stopped,['Nia'])
    assert.deepEqual(r.stops,[['Nia',45]])
    assert.equal(r.asks().length,0)
    assert.equal(r.s.chat.length,0)
  }
  const r=counted()
  order(r,'Nia, stop when you get there.','Nia')
  assert.deepEqual(r.stops,[])
})

test('a trailing pair on a spoken Stop keeps the continuation with those two residents',()=>{
  const r=counted()
  r.host.add({name:'Mira'})
  const a=order(r,'Stop, Leo and Nia!!! Jump.')
  assert.deepEqual(a.stopped,['Leo','Nia'])
  assert.deepEqual(r.stops,[['Leo',4],['Nia',4]])
  assert.deepEqual(r.asks().map(([,c])=>c.name),['Leo','Nia'])
})

test('an unsure conflicting address never redirects a chosen public recipient or sends a guessed correction',()=>{
  for(const text of ['Nia Forward','Nia, farewell.','Nia Farid','Nia and Leo, jump.','Everyone, sit down.']){
    const r=counted(),a=order(r,text,'Leo',{unsure:true})
    assert.equal(a.did,'refused',text)
    assert.deepEqual([r.s.chat,r.asks(),r.stops],[[],[],[]],text)
  }
  const r=counted()
  assert.deepEqual(order(r,'Nia, wave.','Leo').who,['Nia'])
  for(const text of ['Move forward.','Leo, wave.','Look at Nia.']){
    const m=counted(),a=order(m,text,'Leo',{unsure:true})
    assert.deepEqual([a.did,a.who,a.unsure],['sent',['Leo'],true],text)
    assert.equal(m.s.chat[0].text,text)
  }
})

test('uncertain name conflicts keep direct Stop but never execute a following order',()=>{
  for(const channel of ['Room','Leo']){
    const r=counted(),a=order(r,'Nia, stop, sit down.','Leo',{channel,unsure:true})
    assert.deepEqual([a.did,a.stopped,r.stops,r.asks(),r.s.chat],['refused',['Nia'],[['Nia',4]],[],[]])
    const m=counted(),b=order(m,'Nia, stop!','Leo',{channel,unsure:true})
    assert.deepEqual([b.did,b.who,m.stops],['stopped',['Nia'],[['Nia',45]]])
  }
})

test('punctuation before a condition does not make a spoken Stop immediate',()=>{
  for(const text of ['Nia, stop, when you reach the bench.','Leo, stop — if you hear me.','Wait, unless I come back.']){
    const r=counted()
    assert.equal(stopping(text,['Leo','Nia'],{misheard:true}),null,text)
    order(r,text,'Nia',{unsure:true})
    assert.deepEqual(r.stops,[],text)
  }
  assert.equal(stopping('Nia, stop! When can you go?', ['Nia'])?.only,false)
})

test('A later standalone Stop overrides a condition without taking names from it',()=>{
  const names=['Leo','Nia']
  for(const text of ['Leo, stop, when I clap. Stop!','Leo, stop, when I clap. Actually stop now.','Leo, stop, when I clap. Leo, stop now!',
    'Leo, stop — if Nia claps. Actually, stop right now!','Leo, stop, when everyone claps; stop!']){
    const r=counted(),stop=stopping(text,names)
    assert.equal(stop?.only,true,text)
    assert.equal(conditionalStop(text,names),false,text)
    assert.equal(stopPrefix(text,names),'Leo, stop',text)
    assert.deepEqual(stopTargets(text,names,stop).names,['Leo'],text)
    assert.equal(order(r,text,'Leo',{unsure:true}).did,'stopped',text)
    assert.deepEqual(r.stops,[['Leo',45]],text)
    assert.equal(r.asks().length,0,text)
  }
  for(const tail of ['Say stop.','Actually do not stop.','Stop when I clap.','Stop?','“Stop!”','Stop, then walk.','Nia, stop!']){
    const text='Leo, stop, when I clap. '+tail
    assert.equal(conditionalStop(text,names),true,text)
    assert.equal(stopping(text,names,{misheard:true}),null,text)
    assert.equal(stopPrefix(text,names),'',text)
  }
})

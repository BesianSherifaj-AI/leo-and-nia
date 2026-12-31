import test from 'node:test'
import assert from 'node:assert/strict'
import {bindLiveMic,createMic} from '../web/mic.js'

const idle=async()=>{for(let i=0;i<6;i++)await new Promise(resolve=>setImmediate(resolve))}

// A browser of paper: frame(1) is 128 ms of speech, frame(0) of quiet. The clock moves only here.
function page(t,{delay=0,settings={echoCancellation:true},locks=null,liveMic=false,refuseExact=false}={}){
  let node,context,track,clock=1000,opened=0,closed=0,cloned=0,cloneClosed=0
  const log=[],asked=[],requests=[],texts=[],doc=Object.assign(new EventTarget(),{hidden:false,activeElement:null}),win=new EventTarget()
  const devices=Object.assign(new EventTarget(),{rows:[{kind:'audiooutput',deviceId:'a',groupId:'1',label:'Loudspeaker'},{kind:'audioinput',deviceId:'m',groupId:'2',label:'Microphone'}],
    async enumerateDevices(){return this.rows},
    async getUserMedia({audio}){
      asked.push(audio.echoCancellation)
      if(refuseExact&&audio.echoCancellation?.exact)throw Object.assign(Error('no'),{name:'OverconstrainedError'})
      if(!this.rows.some(row=>row.kind==='audioinput'))throw new DOMException('missing','NotFoundError')
      opened++;log.push('main')
      const input=track=Object.assign(new EventTarget(),{readyState:this.inputEnded?'ended':'live',stop(){closed++},getSettings:()=>settings})
      return {getTracks:()=>[input],getAudioTracks:()=>[input],clone(){cloned++;return {getTracks:()=>[{stop(){cloneClosed++}}]}}}
    }})
  const old=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{mediaDevices:devices}})
  t.mock.method(performance,'now',()=>clock)
  t.mock.timers.enable({apis:['setTimeout','setInterval']})
  globalThis.document=doc;globalThis.addEventListener=win.addEventListener.bind(win)
  globalThis.AudioContext=class{constructor(){context=this}destination={};audioWorklet={addModule:async()=>{}};state='running';currentTime=0;async resume(){}async close(){}createMediaStreamSource(){return {connect(){},disconnect(){}}}}
  globalThis.AudioWorkletNode=class{constructor(){node=this}port={postMessage:g=>{this.generation=g},close(){}};connect(){}disconnect(){}}
  t.after(()=>{
    Object.defineProperty(globalThis,'navigator',old)
    for(const k of ['document','addEventListener','AudioContext','AudioWorkletNode'])delete globalThis[k]
  })
  let reply=null,holdFinal=false,releaseFinal
  t.mock.method(globalThis,'fetch',async(url,{body,headers})=>{
    const at=new URL(url,'http://localhost'),phase=at.searchParams.get('phase')
    if(at.pathname==='/api/listening')return Response.json({vad:true})
    requests.push({phase,id:headers['X-Listen-Id'],hint:at.searchParams.get('hint'),echo:headers['X-Listen-Echo'],size:body.size})
    if(reply){const r=reply;return r()}
    if(phase==='activity'){const tag=new Uint8Array(await body.arrayBuffer()).at(-1);return Response.json({speech:tag>0,speechEndMs:128,overlap:tag===2})}
    if(phase==='final'&&holdFinal){await new Promise(resolve=>{releaseFinal=resolve});if(reply)return reply()}
    const next=texts.shift()??''
    return Response.json(typeof next==='string'?{text:next,language:'en'}:next)
  })
  const said=[],shown=[],notes=[],states=[],made=[],world={route:'Nia',paused:false,caption:[]},prefs={liveMic,liveMicDelay:delay}
  const room={state:{clear:false,found:false,delay:0,windows:0},resets:0,reset(){room.resets++;room.state={clear:false,found:false,delay:0,windows:0}}}
  const button={dataset:{},setAttribute(k,v){this[k]=v}}
  const box=Object.assign(new EventTarget(),{value:'',selectionStart:0,selectionEnd:0,maxLength:1800,setSelectionRange(){}})
  const live=bindLiveMic({key:'k',room:()=>({s:{items:{}}}),box,button,preview:{firstElementChild:{},lastElementChild:{}},countdown:{style:{setProperty(){}}},
    form:{requestSubmit(){made.push(box.value);box.value='';live.sent()}},route:()=>world.route,prefs,save(){},refresh(){},caption:()=>world.caption,notify:m=>notes.push(String(m)),
    names:()=>['Leo','Nia'],paused:()=>world.paused,say:(words,told)=>said.push([words,told]),show:(words,why,told)=>shown.push([words,String(why),told]),
    status:s=>states.push(s),makeRoom:({media})=>{
      let stream
      return Object.assign(room,{start(){stream=media().getUserMedia();log.push('clone')},stop(){stream?.getTracks().forEach(t=>t.stop());stream=null}})
    },locks})
  t.after(()=>live.set(false))
  return {live,said,shown,notes,states,log,asked,requests,room,world,prefs,button,box,devices,made,settings,
    get opened(){return opened},get closed(){return closed},get cloned(){return cloned},get cloneClosed(){return cloneClosed},
    endInput(){track.dispatchEvent(new Event('ended'))},get now(){return clock},wait(ms){clock+=ms;context.currentTime+=ms/1000},
    answer(r){reply=r},
    holdFinal(){holdFinal=true},releaseFinal(){holdFinal=false;releaseFinal?.();releaseFinal=null},
    write(text){texts.push(text)},
    hide(){doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'))},
    async on(){live.connection(true);live.world();live.set(true);await idle()},
    burst(n,tag=1){for(let i=0;i<n;i++){const pcm=new Uint8Array(4096);pcm[4095]=tag;node.port.onmessage?.({data:{generation:node.generation,pcm:pcm.buffer,end:context.currentTime}})}},
    async frame(tag){clock+=128;context.currentTime+=.128;const pcm=new Uint8Array(4096);pcm[4095]=tag;node.port.onmessage?.({data:{generation:node.generation,pcm:pcm.buffer,end:context.currentTime}});await idle()},
    async speechFrames(count,tag=1){for(let i=0;i<count;i++)await this.frame(tag)},
    // One spoken sentence and the quiet after it.
    async sentence(text,tag=1,length=6){texts.push(text);for(let i=0;i<length;i++)await this.frame(tag);for(let i=0;i<4;i++)await this.frame(0)}}
}

test('he just talks: one sentence goes once, at once, to the one he had chosen when he began',async t=>{
  const p=page(t);await p.on();p.live.talked()
  const talk=p.sentence('Move forward a little bit.')
  await idle();p.world.route='Leo';p.live.destination();p.live.sent()
  await talk
  assert.deepEqual(p.said,[['Move forward a little bit.',{mark:'Nia',unsure:false}]])
  assert.deepEqual(p.shown,[])
  assert.equal(p.requests.some(r=>r.phase==='partial'),false)
  assert.equal(p.box.value,'')
})

test('Stop holds an earlier sentence still being written, then later sentences go through',async t=>{
  const p=page(t);await p.on();p.holdFinal()
  await p.sentence('Leo, come here.')
  p.live.halted('Leo')
  p.releaseFinal();await idle()
  assert.deepEqual(p.said,[])
  assert.equal(p.shown[0][1],'You pressed Stop after you said this.')
  await p.sentence('Leo, come here.')
  assert.equal(p.said.length,1)
})

test('a spoken Stop still goes out before its halt arrives',async t=>{
  const p=page(t);await p.on()
  await p.sentence('Stop!')
  p.live.halted('Nia')
  assert.deepEqual(p.said.map(row=>row[0]),['Stop!'])
})

test('a Nia halt leaves a Leo sentence being written alone',async t=>{
  const p=page(t);await p.on();p.holdFinal()
  await p.sentence('Leo, come here.')
  p.live.halted('Nia')
  p.releaseFinal();await idle()
  assert.deepEqual(p.said.map(row=>row[0]),['Leo, come here.'])
})

test('an all-resident halt holds a sentence being written',async t=>{
  const p=page(t);await p.on();p.holdFinal()
  await p.sentence('Leo, come here.')
  p.live.halted()
  p.releaseFinal();await idle()
  assert.deepEqual(p.said,[])
  assert.equal(p.shown.at(-1)[1],'You pressed Stop after you said this.')
})

test('a named resident halt holds an unnamed sentence',async t=>{
  const p=page(t);await p.on();p.live.talked();p.holdFinal()
  await p.sentence('Come here.')
  p.live.halted('Nia')
  p.releaseFinal();await idle()
  assert.deepEqual(p.said,[])
  assert.equal(p.shown.at(-1)[1],'You pressed Stop after you said this.')
})

test('a V halt uses the moment V was pressed',async t=>{
  const p=page(t);await p.on();p.holdFinal()
  await p.sentence('Leo, come here.')
  p.live.pushToTalk(true)
  p.live.halted(undefined,{held:true})
  p.live.pushToTalk(false)
  p.releaseFinal();await idle()
  assert.deepEqual(p.said,[])
  assert.equal(p.shown.at(-1)[1],'You pressed Stop after you said this.')
})

test('V closes the microphone at once and keeps the finished sentence',async t=>{
  const p=page(t);await p.on();p.holdFinal()
  await p.sentence('Leo, come here.')
  p.live.pushToTalk(true);p.releaseFinal();await idle()
  assert.equal(p.said[0][0],'Leo, come here.')
  assert.ok(p.closed>0)
})

test('a hidden tab keeps the finished sentence',async t=>{
  const p=page(t);await p.on();p.holdFinal()
  await p.sentence('Leo, come here.')
  p.hide();p.releaseFinal();await idle()
  assert.equal(p.said[0][0],'Leo, come here.')
})

test('a lost link keeps the finished sentence',async t=>{
  const p=page(t);await p.on();p.holdFinal()
  await p.sentence('Leo, come here.')
  p.live.connection(false);p.releaseFinal();await idle()
  assert.equal(p.said[0][0],'Leo, come here.')
})

test('switching off keeps the finished sentence',async t=>{
  const p=page(t);await p.on();p.holdFinal()
  await p.sentence('Leo, come here.')
  p.live.set(false);p.releaseFinal();await idle()
  assert.equal(p.said[0][0],'Leo, come here.')
})

test('a paused game shows a finished sentence instead of sending it',async t=>{
  const p=page(t);await p.on();p.holdFinal()
  await p.sentence('Leo, come here.')
  p.world.paused=true;p.live.world();p.releaseFinal();await idle()
  assert.equal(p.said.length,0)
  assert.equal(p.shown.at(-1)[1],'The game was paused, so this was not sent.')
})

test('a slow cold correction survives the old timeout and goes to review',async t=>{
  const p=page(t);await p.on();p.holdFinal()
  await p.sentence('Leo, come here.')
  p.wait(16000);t.mock.timers.tick(16000);p.releaseFinal();await idle()
  assert.deepEqual(p.said,[])
  assert.equal(p.shown.at(-1)?.[0],'Leo, come here.')
  assert.equal(p.shown.at(-1)?.[1],'Understood late, so it was not sent.')
})

test('a Stop for Nia does not hold Leo and a waiting name is shown',async t=>{
  const p=page(t);await p.on()
  p.live.halted('Nia')
  await p.sentence('Leo, come here.')
  assert.equal(p.said.length,1)
  await p.sentence('Nia.',1,3)
  p.live.halted('Nia')
  assert.equal(p.shown.at(-1)[1],'Only a name or a thing was heard.')
})

test('the room check clones the same echo-cancelled input without reopening the device',async t=>{
  const p=page(t);await p.on()
  assert.deepEqual(p.asked,[{exact:true}])
  assert.deepEqual(p.log,['main','clone'])
  assert.equal(p.cloned,1)
  assert.equal(p.states.at(-1).removed,true)
  p.live.set(false)
  assert.equal(p.closed,1)
  assert.equal(p.cloneClosed,1)
})

test('the live microphone reopens when an input returns after unplugging',async t=>{
  const p=page(t);await p.on()
  p.devices.rows=p.devices.rows.slice(0,1)
  p.endInput()
  p.devices.dispatchEvent(new Event('devicechange'));t.mock.timers.tick(500);await idle()
  assert.equal(p.notes.at(-1),'There is no microphone.')
  assert.equal(p.prefs.liveMic,true)
  assert.equal(p.opened,1)
  p.devices.rows.push({kind:'audioinput',deviceId:'new',groupId:'9',label:'Headset'})
  p.devices.dispatchEvent(new Event('devicechange'));t.mock.timers.tick(500);await idle()
  assert.equal(p.opened,2)
  await p.sentence('Leo, come here.')
  assert.deepEqual(p.said.map(row=>row[0]),['Leo, come here.'])
})

test('an input that ended while opening never reaches the listening state',async t=>{
  const p=page(t);p.devices.inputEnded=true;await p.on()
  assert.equal(p.button.dataset.state,'off')
  assert.equal(p.closed,1)
  assert.equal(p.cloned,0)
  assert.equal(p.notes.at(-1),'The microphone was disconnected.')
  p.devices.inputEnded=false
  t.mock.timers.tick(2000);await idle()
  assert.equal(p.button.dataset.state,'on')
})

test('a short word followed by quiet survives closing the microphone',async t=>{
  const p=page(t);await p.on();p.write('Stop!')
  for(const tag of [1,0,0])await p.frame(tag)
  p.live.pushToTalk(true);await idle()
  assert.deepEqual(p.said.map(row=>row[0]),['Stop!'])
})

test('a microphone without exact echo removal still opens, with the strict rules',async t=>{
  const p=page(t,{refuseExact:true,settings:{echoCancellation:false}});await p.on()
  assert.deepEqual(p.asked,[{exact:true},true])
  p.world.caption=['I like the garden.'];await p.frame(0);p.world.caption=[]
  await p.frame(0);await p.frame(0)
  await p.sentence('Leo, come here.')
  assert.deepEqual(p.said,[])
  assert.equal(p.shown.length,1)
})

test('words over a resident are shown and not sent, and a mixed packet does not switch the text check off',async t=>{
  const p=page(t);await p.on()
  p.world.caption=['Nia, look at this.']
  await p.sentence('Nia, look at this.',2)
  assert.deepEqual([p.said,p.shown],[[],[]])
  await p.sentence('Leo, take two steps back and wave at me.',2)
  assert.deepEqual(p.said,[])
  assert.equal(p.shown[0][0],'Leo, take two steps back and wave at me.')
  // The line is over. Its words a little later are still not his.
  p.world.caption=[];p.wait(3000)
  await p.sentence('Nia, look at this.',2)
  assert.deepEqual(p.said,[])
  await p.sentence('Leo, take two steps back.')
  assert.deepEqual(p.said.map(r=>r[0]),['Leo, take two steps back.'])
})

test('with headphones he may talk over them, but a line of another window keeps the careful rules',async t=>{
  const p=page(t);await p.on()
  p.room.state={clear:true,found:false,delay:0,windows:6}
  p.world.caption=['I would like to paint the water first.']
  await p.sentence('Leo, come here.')
  assert.deepEqual(p.said,[],'the sound of another window was never measured')
  p.world.caption=[];p.wait(3000)
  await p.sentence('Leo, come here.')
  assert.equal(p.said.length,1)
})

test('Stop counts over a talking resident',async t=>{
  const p=page(t);await p.on()
  p.world.caption=['I like the garden.']
  await p.sentence('Stop!')
  assert.deepEqual(p.said.map(r=>r[0]),['Stop!'])
})

test('words cut off by V are shown, a first sound alone is not, and a cut Stop still goes out',async t=>{
  const p=page(t);await p.on()
  p.write('Leo, walk to the');await p.speechFrames(5)
  p.live.pushToTalk(true);await idle()
  assert.deepEqual(p.said,[])
  assert.deepEqual(p.shown.map(row=>row.slice(0,2)),[['Leo, walk to the','The microphone closed before the end of this sentence.']])
  p.live.pushToTalk(false);await idle()
  const before=p.requests.filter(r=>r.phase==='final').length
  await p.speechFrames(1)
  p.live.pushToTalk(true);await idle()
  assert.equal(p.requests.filter(r=>r.phase==='final').length,before)
  p.live.pushToTalk(false);await idle()
  p.write('Stop!');await p.speechFrames(5)
  p.live.pushToTalk(true);await idle()
  assert.deepEqual(p.said.map(row=>row[0]),['Stop!'])
})

test('V a quarter of a second after his last word: the sentence was finished and goes out',async t=>{
  const p=page(t);await p.on()
  p.write('Leo, come here.');await p.speechFrames(5);await p.speechFrames(2,0)
  assert.equal(p.requests.some(r=>r.phase==='final'),false)
  p.live.pushToTalk(true);await idle()
  assert.deepEqual([p.said.map(row=>row[0]),p.shown],[['Leo, come here.'],[]])
})

test('the sound that is still being checked when the microphone closes belongs to the sentence',async t=>{
  const p=page(t);await p.on()
  p.write('Leo, walk to the lamp');await p.speechFrames(4)
  p.answer(()=>new Promise(()=>{}));await p.speechFrames(2)
  p.answer(null);p.live.pushToTalk(true);await idle()
  assert.equal(p.requests.findLast(r=>r.phase==='final').size,6*4096)
})

test('a stall drops the old sound and the listening goes on',async t=>{
  const p=page(t);await p.on()
  p.burst(16);await idle()
  assert.deepEqual(p.notes,['I lost a moment of sound. Please say it again.'])
  assert.equal(p.prefs.liveMic,true)
  assert.equal(p.closed,0)
  for(let i=0;i<4;i++)await p.frame(0)
  await p.sentence('Leo, come here.')
  assert.deepEqual(p.said.map(r=>r[0]),['Leo, come here.'])
})

test('a stall closes the lost draft segment so the next sentence reaches the text box',async t=>{
  const p=page(t,{delay:null});await p.on()
  await p.frame(1)
  p.burst(16);await idle()
  assert.deepEqual(p.notes,['I lost a moment of sound. Please say it again.'])
  await p.sentence('Leo, come here.')
  assert.equal(p.box.value,'Leo, come here.')
})

test('while the game is paused the microphone is closed',async t=>{
  const p=page(t);await p.on()
  p.world.paused=true;p.live.world();await idle()
  assert.equal(p.closed,1)
  assert.equal(p.states.at(-1).state,'paused')
  await p.frame(1)
  p.world.paused=false;p.live.world();await idle()
  assert.equal(p.opened,2)
  assert.equal(p.states.at(-1).state,'on')
  await p.sentence('Leo, come here.')
  assert.equal(p.said.length,1)
})

test('switched on while paused it opens when the game goes on',async t=>{
  const p=page(t);p.world.paused=true;await p.on()
  assert.equal(p.opened,0)
  p.world.paused=false;p.live.world();await idle()
  assert.equal(p.opened,1)
})

test('one window listens: the newer one takes the place',async t=>{
  let holder=null
  const locks={request(name,options,run){
    assert.deepEqual([name,options],['egg-listen',{steal:true}])
    holder?.(Object.assign(Error('stolen'),{name:'AbortError'}))
    return new Promise((resolve,reject)=>{holder=reject;Promise.resolve(run({})).then(resolve)})
  }}
  const p=page(t,{locks});await p.on()
  const id=()=>{return p.requests.at(-1).id}
  await p.frame(0);const first=id()
  locks.request('egg-listen',{steal:true},()=>new Promise(()=>{})).catch(()=>{});await idle()
  assert.equal(p.prefs.liveMic,false)
  assert.equal(p.closed,1)
  assert.deepEqual(p.notes,['Another window is listening now.'])
  p.wait(5000);p.live.set(true);await idle();await p.frame(0)
  assert.ok(Number(id())>Number(first))
  assert.equal(p.prefs.liveMic,true)
})

test('the server says that another window listens: this one goes off and says it once',async t=>{
  const p=page(t);await p.on()
  p.answer(()=>Response.json({error:'Another window is listening now.'},{status:400}))
  await p.frame(0)
  assert.equal(p.prefs.liveMic,false)
  assert.deepEqual(p.notes,['Another window is listening now.'])
})

test('a saved switch opens nothing after a start',async t=>{
  const p=page(t,{liveMic:true});p.live.world();await idle()
  assert.equal(p.opened,0)
})

test('a name, a breath and the rest are one sentence; a name alone is only shown',async t=>{
  const p=page(t);await p.on()
  await p.sentence('Nia.',1,3)
  assert.deepEqual(p.said,[])
  await p.sentence('Put your hands up.')
  assert.deepEqual(p.said.map(r=>r[0]),['Nia, Put your hands up.'])
  await p.sentence('Leo,',1,3)
  t.mock.timers.tick(3000)
  assert.equal(p.said.length,1)
  assert.deepEqual(p.shown.map(r=>r.slice(0,2)),[['Leo','Only a name or a thing was heard.']])
})

test('after a long time without a word to them a sentence needs a name',async t=>{
  const p=page(t);await p.on()
  p.wait(80000)
  await p.sentence('Yes, I will call the bank tomorrow.')
  assert.deepEqual(p.said,[])
  assert.equal(p.shown.length,1)
  await p.sentence('Leo, come here.')
  p.wait(60000)
  await p.sentence('A little closer.')
  assert.deepEqual(p.said.map(r=>r[0]),['Leo, come here.','A little closer.'])
})

test('off and on again: the old sentence and the new one arrive in their order',async t=>{
  const p=page(t);await p.on();p.holdFinal()
  await p.sentence('Leo, come here.')
  p.live.set(false);await idle();p.live.set(true);await idle()
  await p.sentence('Nia, sit down.')
  p.releaseFinal();await idle();await idle()
  assert.deepEqual(p.said.map(row=>row[0]),['Leo, come here.','Nia, sit down.'])
})

test('a sentence that could not be written down after the microphone closed is not lost without a word',async t=>{
  const p=page(t);await p.on();p.holdFinal()
  await p.sentence('Leo, come here.')
  p.live.pushToTalk(true)
  p.answer(()=>Response.json({error:'broken'},{status:500}));p.releaseFinal();await idle()
  assert.deepEqual(p.notes,['I lost your last sentence. Please say it again.'])
  p.answer(null);p.live.pushToTalk(false);await idle()
  assert.equal(p.states.at(-1).state,'on')
})

test('a stall of the page does not take the sentence that was finished before it',async t=>{
  const p=page(t);await p.on();p.holdFinal()
  await p.sentence('Leo, come here.')
  p.burst(16);await idle();p.releaseFinal();await idle()
  assert.deepEqual(p.said.map(row=>row[0]),['Leo, come here.'])
})

test('his short answer in the words of a resident is shown with its reason',async t=>{
  const p=page(t);await p.on()
  p.world.caption=['Shall I sit down on the chair?']
  await p.sentence('Sit down.',2)
  assert.deepEqual(p.said,[])
  assert.deepEqual(p.shown.map(row=>[row[0],row[1],row[2].like]),[['Sit down.','This sounds like something a resident just said.',true]])
})

for(const gap of [20000,60000])test('a phone call, one sentence every '+gap/1000+' s, ends as orders after three minutes at the latest',async t=>{
  const p=page(t);await p.on()
  await p.sentence('Leo, come here.');const begun=p.now,late=[]
  for(let i=0;i<20;i++){
    p.wait(gap);const sent=p.said.length;await p.sentence('And then I told him that it is fine.')
    if(p.said.length>sent&&p.now-begun>180000)late.push(p.now-begun)
  }
  assert.deepEqual(late,[])
  assert.ok(p.shown.length>=10)
})

test('the unnamed rule needs both a recent talk and a recent sure talk',async t=>{
  const p=page(t);await p.on()
  await p.sentence('Yes, I can do that now.')
  assert.equal(p.shown.length,1)
  await p.sentence('Leo, come here.')
  for(let i=0;i<8;i++){p.wait(20000);await p.sentence('Come a little closer.')}
  assert.equal(p.said.filter(row=>row[0]==='Come a little closer.').length,8)
  p.wait(20000);await p.sentence('Come a little closer.')
  assert.equal(p.shown.at(-1)[0],'Come a little closer.')
  p.wait(20*60*1000);await p.sentence('A little closer.')
  assert.equal(p.shown.at(-1)[0],'A little closer.')
  p.live.talked();await p.sentence('A little closer.')
  assert.equal(p.said.at(-1)[0],'A little closer.')
})

test('words that the recogniser doubts carry the note, and hopeless ones are shown',async t=>{
  const p=page(t);await p.on()
  await p.sentence({text:'Leo, tell me',unsure:true,poor:false})
  await p.sentence({text:'They are mad',unsure:true,poor:true})
  assert.deepEqual(p.said,[['Leo, tell me',{mark:'Nia',unsure:true}]])
  assert.equal(p.shown[0][1],'I could not make that out well.')
})

test('other headphones or loudspeakers start the measuring again, the own microphone alone does not',async t=>{
  const p=page(t);await p.on()
  p.devices.rows.reverse()
  p.devices.dispatchEvent(new Event('devicechange'));t.mock.timers.tick(500);await idle()
  assert.equal(p.room.resets,0)
  p.devices.rows.reverse()
  p.settings.echoCancellation=false
  p.devices.rows=[{...p.devices.rows[0],groupId:'9',label:'Headphones'},p.devices.rows[1]]
  p.devices.dispatchEvent(new Event('devicechange'));t.mock.timers.tick(500);await idle()
  assert.equal(p.room.resets,1)
  assert.equal(p.opened,1)
  assert.equal(p.states.at(-1).removed,false)
  p.devices.rows=[p.devices.rows[0],{...p.devices.rows[1],groupId:'9',label:'Headset'}]
  p.devices.dispatchEvent(new Event('devicechange'));t.mock.timers.tick(500);await idle()
  assert.equal(p.room.resets,2)
  assert.equal(p.opened,2)
})

test('Escape drops the sentence that is being said',async t=>{
  const p=page(t);await p.on()
  assert.equal(p.live.escape(),false)
  await p.frame(1);await p.frame(1)
  assert.equal(p.live.escape(),true)
  for(let i=0;i<5;i++)await p.frame(0)
  assert.deepEqual([p.said,p.shown],[[],[]])
})

test('holding V closes the open microphone and it comes back afterwards',async t=>{
  const p=page(t);await p.on()
  p.live.pushToTalk(true);await idle()
  assert.deepEqual([p.closed,p.states.at(-1).state],[1,'held'])
  p.live.pushToTalk(false);await idle()
  assert.equal(p.opened,2)
})

test('who chose to wait some seconds gets the words into the field and the countdown',async t=>{
  const p=page(t,{delay:2000});await p.on()
  await p.sentence('Leo, come here.')
  assert.equal(p.box.value,'Leo, come here.')
  assert.deepEqual(p.said,[])
  p.wait(2000);t.mock.timers.tick(100);await idle()
  assert.deepEqual(p.made,['Leo, come here.'])
})

test('a Stop cancels a delayed sentence so it cannot send itself',async t=>{
  const p=page(t,{delay:1000});await p.on()
  await p.sentence('Leo, come here.')
  assert.equal(p.box.value,'Leo, come here.')
  p.live.halted('Leo')
  p.wait(3000);t.mock.timers.tick(3100);await idle()
  assert.deepEqual(p.made,[])
})

test('with a wait: a sentence still being written when V is pressed is shown, not lost',async t=>{
  const p=page(t,{delay:2000});await p.on();p.holdFinal()
  await p.sentence('Leo, come here.')
  p.live.pushToTalk(true);p.releaseFinal();await idle()
  assert.deepEqual([p.made,p.box.value],[[],''])
  assert.deepEqual(p.shown.map(row=>row.slice(0,2)),[['Leo, come here.','Press Send.']])
})

test('with a wait: a name opens the talk there too',async t=>{
  const p=page(t,{delay:2000});await p.on()
  await p.sentence('Leo, come here.');await p.sentence('A little closer.')
  assert.equal(p.box.value,'Leo, come here. A little closer.')
})

function voiceNote(t,make=createMic){
  const draft=[],issues=[],old=globalThis.MediaRecorder
  globalThis.MediaRecorder=class{
    start(){this.state='recording';this.onstart()}
    stop(){this.state='inactive';this.ondataavailable({data:new Blob(['note'])});this.onstop()}
  }
  const mic=make({button:{},echoCancellation:true,state(){},fail:e=>issues.push(String(e)),
    api:async method=>method==='listen'?{text:'private note'}:{},done:words=>draft.push(words)})
  t.after(()=>{mic.stop();if(old)globalThis.MediaRecorder=old;else delete globalThis.MediaRecorder})
  return {mic,draft,issues}
}

test('a private note turns Live off, cancels unfinished recognition and cannot restart it on reconnect',async t=>{
  const p=page(t),note=voiceNote(t)
  await p.on()
  p.holdFinal()
  await p.sentence('Leo, come here.')
  await note.mic.start()
  assert.equal(p.opened-p.closed,1)
  assert.equal(p.prefs.liveMic,false)
  p.releaseFinal()
  await p.speechFrames(6)
  note.mic.stop()
  p.live.connection(false);p.live.connection(true)
  t.mock.timers.tick(65000);await idle()
  assert.deepEqual(note.draft,['private note'])
  assert.deepEqual([p.said,p.made,p.shown],[[],[],[]])
  assert.equal(p.closed,2)
  assert.equal(p.opened,2)
  assert.ok(p.notes.includes('I lost your last sentence. Please say it again.'))
  p.live.set(true);await idle()
  assert.equal(p.opened,3)
})

test('same-origin tabs refuse a busy mic in both directions without queuing or retrying on reconnect',async t=>{
  const other=await import('../web/mic.js?phone-tab')
  const p=page(t),note=voiceNote(t,other.createMic)
  let occupied=false
  navigator.locks={async request(key,options,run){
    assert.equal(key,'egg-microphone')
    assert.ok(options.ifAvailable)
    if(occupied)return run(null)
    occupied=true
    try{return await run({})}finally{occupied=false}
  }}
  await p.on()
  await note.mic.start()
  assert.equal(note.mic.on,false)
  assert.equal(note.issues.length,1)
  p.live.set(false);await idle()
  assert.equal(p.opened,1)
  await note.mic.start()
  assert.equal(note.mic.on,true)
  p.live.set(true);await idle()
  assert.equal(p.prefs.liveMic,false)
  note.mic.stop();await idle()
  p.live.connection(false);p.live.connection(true);await idle()
  assert.equal(p.opened,2)
  assert.equal(p.closed,2)
  assert.deepEqual(note.draft,['private note'])
  assert.deepEqual([p.said,p.made],[[],[]])
})

test('a doubtful name before a breath stays doubtful and cannot open a conversation',async t=>{
  const p=page(t);await p.on()
  await p.sentence({text:'Leo.',unsure:true,poor:false},1,3)
  await p.sentence('Put your hands up.')
  assert.deepEqual(p.said,[['Leo, Put your hands up.',{mark:'Nia',unsure:true}]])
  await p.sentence('Move forward.')
  assert.equal(p.shown.at(-1)[0],'Move forward.')
  assert.equal(p.said.length,1)
})

test('an unintelligible name does not attach to another sentence',async t=>{
  const p=page(t);await p.on()
  await p.sentence({text:'Leo.',unsure:true,poor:true},1,3)
  await p.sentence('Move forward.')
  assert.deepEqual(p.said,[])
  assert.deepEqual(p.shown.map(row=>row[0]),['Leo.','Move forward.'])
})

test('a Live delay cannot turn an unsure sentence into a confident automatic send',async t=>{
  const p=page(t,{delay:1000});await p.on()
  await p.sentence({text:'Leo, tell me',unsure:true,poor:false})
  assert.equal(p.box.value,'')
  assert.equal(p.shown[0][2].unsure,true)
  assert.equal(p.shown[0][2].mark,'Nia')
  p.wait(3000);t.mock.timers.tick(3100);await idle()
  assert.deepEqual(p.made,[])
  await p.sentence('Nia, sit down.')
  assert.equal(p.box.value,'Nia, sit down.')
})

for(const [text,halt] of [['Stop it.','Stop it.'],['No, stop!','No, stop!'],['Leo, Stop!','Leo, Stop!'],
  ['Nia, stop, sit down.','Nia, stop'],['Leo, stop, sit down.','Leo, stop'],['Stop, Leo, sit down.','Stop, Leo']]){
  test('timed Live keeps a pending walk separate from '+text,async t=>{
    const p=page(t,{delay:2500});await p.on()
    await p.sentence('Nia, walk to the bench.')
    await p.sentence({text,unsure:true,poor:false})
    assert.deepEqual(p.said,[[halt,{mark:'Nia',unsure:true}]])
    assert.equal(p.box.value,'')
    assert.equal(p.shown[0][0],'Nia, walk to the bench.')
    assert.equal(p.shown[0][2].mark,'Nia')
    if(halt!==text)assert.deepEqual(p.shown[1],[text,'I could not make that out well.',{mark:'Nia',unsure:true}])
    p.wait(4000);t.mock.timers.tick(4100);await idle()
    assert.deepEqual(p.made,[])
    await p.sentence('Leo, wave.')
    assert.equal(p.box.value,'Leo, wave.')
  })
}

test('timed Live keeps the poor, overlap, conditional and manual Stop guards in force',async t=>{
  const p=page(t,{delay:1000});await p.on()
  await p.sentence({text:'Leo, stop, sit down.',poor:true,unsure:true})
  await p.sentence({text:'Nia, stop when you get there.',unsure:true})
  assert.deepEqual(p.said,[])
  assert.equal(p.shown.length,2)
  p.live.delay('never')
  await p.sentence('Stop!')
  assert.deepEqual(p.said,[])
  assert.deepEqual(p.made,[])
})

test('a deliberate Stop cannot erase or send a typed draft',async t=>{
  const p=page(t,{delay:1000});await p.on()
  p.box.value='my own words';p.box.dispatchEvent(new Event('input'))
  await p.sentence('Stop!')
  assert.equal(p.box.value,'my own words')
  assert.equal(p.said.length,1)
  p.wait(4000);t.mock.timers.tick(4100);await idle()
  assert.deepEqual(p.made,[])
})

for(const mode of ['hidden','paused','focused','V','offline','never']){
  test('reviewed words stay manual after another phrase following '+mode,async t=>{
    const p=page(t,{delay:mode==='never'?'never':2000});await p.on()
    const prior='Nia, remember the red book.'
    await p.sentence(prior)
    if(mode==='hidden')p.hide()
    if(mode==='paused'){p.world.paused=true;p.live.world()}
    if(mode==='focused')document.activeElement=p.box
    if(mode==='V')p.live.pushToTalk(true)
    if(mode==='offline')p.live.connection(false)
    p.wait(3000);t.mock.timers.tick(3100);await idle()
    assert.deepEqual(p.made,[])
    if(mode==='hidden'){document.hidden=false;document.dispatchEvent(new Event('visibilitychange'))}
    if(mode==='paused'){p.world.paused=false;p.live.world()}
    if(mode==='focused')document.activeElement=null
    if(mode==='V')p.live.pushToTalk(false)
    if(mode==='offline')p.live.connection(true)
    if(mode==='never')p.live.delay(2000)
    await idle();await p.sentence('Nia, wave.')
    p.wait(3000);t.mock.timers.tick(3100);await idle()
    assert.deepEqual(p.made,[])
    assert.ok(p.box.value.includes(prior)||p.shown.some(row=>row[0]===prior))
  })
}

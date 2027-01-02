// No renderer, server, files, model or timers. Exercise the real worker loop,
// including life dispatch, asynchronous JPEG sheets and the outgoing envelope.
import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {musicCommand} from '../web/band.js'
import {withDesk} from '../web/deskstations.js'
import {bodyPlan,bodiesDressed} from '../web/scene.js'
const jpeg=k=>'data:image/jpeg;base64,'+Buffer.from(k).toString('base64')
const decode=data=>Buffer.from(data.split(',')[1],'base64').toString()
const flush=async()=>{for(let i=0;i<60;i++)await Promise.resolve()}
const status=(generation,provider)=>({isolated:true,generation,provider,model:'same',
  ready:provider!=='manual',sees:provider!=='manual',remoteOnly:provider!=='local'})
let boot=0
test('worker scene uses the standard body factory and drawable-body readiness',()=>{
  const assetHeaders={Authorization:'fixture'},people=()=>assert.fail('owner body factory reached the worker')
  const owner={people,studioBodies:true,assetHeaders}
  assert.deepEqual(bodyPlan({eyes:true,assetHeaders}),{factory:null,headers:null,quality:'low'})
  assert.deepEqual(bodyPlan({...owner,eyes:true}),{factory:null,headers:null,quality:'low'})
  assert.deepEqual(bodyPlan(owner),{factory:people,headers:assetHeaders,quality:'high'})
  const residents={Leo:{},Nia:{}},s={settings:{bodies:'real'},people:residents}
  const ready=new Set(['Leo','Nia']),bodies={ready:(name,complete)=>!complete&&ready.has(name)}
  assert.ok(bodiesDressed(s,residents,bodies),'drawable bodies suffice while detailed work is pending')
  ready.delete('Nia')
  assert.equal(bodiesDressed(s,residents,bodies),false)
  s.people.Nia.away=true
  assert.equal(bodiesDressed(s,residents,bodies),true)
})
async function fixture(t,initial,run){
  const kernel=new URL('../web/worker.js?fixture='+(++boot),import.meta.url).href
  const stubs={
    './recorder.js':'export const createRecorder=()=>globalThis.fixtureRecorder',
    './scene.js':'export const createSceneAsync=async()=>globalThis.fixtureScene',
    './physics.js':'export const initPhysics=async()=>{}',
    './picture-tasks.js':'export const nextTask=()=>Promise.resolve()'
  }
  const hooks=registerHooks({resolve(specifier,context,next){
    const source=context.parentURL===kernel&&stubs[specifier]
    return source?{url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true}:next(specifier,context)
  }})
  let ms=0,loop,socket,pending,decodeGate
  const origin=1800000000000,recorded=[]
  t.mock.method(Date,'now',()=>origin+ms)
  const captures=[],packets=[],canvas=new EventTarget()
  const globals={
    window:{},performance:{now:()=>ms},setInterval(fn){loop=fn;return 1},clearInterval(){},
    setTimeout(){return 1},clearTimeout(){},
    fixtureRecorder:{
      questionStart(id,n,kind,c){recorded.push(JSON.stringify(c))},
      questionEnd(){},host(){},tick(){},async close(){}
    },
    fixtureScene:{
      prepareEyes(){},setScenery(){},focusEyes(){},built:()=>true,dressed:()=>true,dispose(){},
      capture(s,n,scope,tags){
        const id=n+'-'+ms+'-'+tags.view
        captures.push(id)
        return pending?.promise||Promise.resolve(jpeg(id))
      }
    },
    createImageBitmap:async blob=>{
      if(decodeGate)await decodeGate.promise
      return {id:await blob.text(),close(){}}
    },
    document:{getElementById:()=>canvas,createElement(){
      const tiles=[],labels=[]
      return {getContext:()=>({drawImage(b){tiles.push(b.id)},fillRect(){},strokeRect(){},
        fillText(v){labels.push(v)},measureText:v=>({width:v.length*6})}),
        toDataURL:()=>jpeg(JSON.stringify({tiles,labels}))}
    }},
    WebSocket:class{
      readyState=1
      constructor(){socket=this}
      send(packet){packets.push(packet)}
    },
    async fetch(path){
      assert.ok(['/api/load','/api/status','/api/stagefeed'].includes(path),path)
      return {ok:true,json:async()=>path==='/api/status'?initial:{revision:0}}
    }
  }
  const old=new Map()
  for(const [key,value] of Object.entries(globals)){
    old.set(key,Object.getOwnPropertyDescriptor(globalThis,key))
    Object.defineProperty(globalThis,key,{configurable:true,writable:true,value})
  }
  t.after(()=>{
    if(socket){socket.readyState=3;socket.onclose()}
    hooks.deregister()
    for(const [k,v] of old)if(v)Object.defineProperty(globalThis,k,v);else delete globalThis[k]
  })
  await import(kernel)
  await window.boot('','')
  const {s,life}=window.egg
  s.settings.auto=false
  for(const m of Object.values(s.minds))m.initiative=false
  const input=async(...args)=>{socket.onmessage({data:JSON.stringify(args)});await flush()}
  const tick=async count=>{for(let i=0;i<count;i++){ms+=15;loop();await flush()}}
  const questions=()=>packets.filter(p=>p[0]==='T').map(p=>JSON.parse(p.slice(1)))
  return run({input,tick,s,life,questions,packets,recorded,captures,origin,
    get ms(){return ms},advance(dt){ms+=dt},
    delayCapture(){pending=Promise.withResolvers()},resumeCapture(image){pending.resolve(image);pending=null},
    delayDecode(){decodeGate=Promise.withResolvers()},resumeDecode(){decodeGate.resolve();decodeGate=null}})
}

test('private frames reach only the current decision and route while viewer is detached',t=>fixture(t,status(0,'manual'),async rig=>{
  const {input,tick,s,life,questions,packets,recorded,captures,origin}=rig
  await input('studio',false);await input('detach')
  await tick(50)
  assert.equal(captures.length,0)
  await input('model',{...status(1,'local'),sees:false})
  await tick(50)
  assert.equal(captures.length,0)
  await input('model',status(2,'local'))
  function namesSeen(n){return captures.some(key=>key.startsWith(n+'-'))}
  assert.equal(questions().length,0)
  const began=rig.ms
  await tick(130)
  assert.ok(namesSeen('Leo')&&namesSeen('Nia'))
  for(const n of ['Leo','Nia']){
    life.hear(n,'Room','fixture')
    await flush()
    const [id,kind,c,generation]=questions().at(-1)
    assert.equal(generation,2);assert.equal(kind,'hear');assert.equal(c.name,n)
    assert.match(c.motion.legend,/4 eye views/)
    const frame=JSON.parse(decode(c.image))
    assert.ok(frame.labels.some(label=>label.includes(n)))
    const {tiles,labels}=JSON.parse(frame.tiles[0])
    assert.equal(questions().at(-1).length,4)
    assert.equal(c._eyeCapturedAt,origin+Number(tiles.at(-1).split('-')[1]))
    assert.equal(tiles.length,4)
    assert.equal(new Set(tiles).size,4)
    assert.equal(tiles.at(-1),captures.filter(k=>k.startsWith(n+'-')).at(-1))
    assert.ok(tiles.every(k=>k.startsWith(n+'-')&&Number(k.split('-')[1])>began))
    assert.equal(labels.length,4)
    assert.ok(labels.every(v=>/^\d\d:\d\d:\d\d\.\d$/.test(v)))
    assert.equal(c.social,undefined)
    if(n==='Leo')await input('thought',id,{mode:'pass'})
  }
  assert.doesNotMatch(JSON.stringify(s),/data:image\/jpeg/)
  assert.ok(!packets.some(p=>p[0]!=='T'&&p.includes('data:image/jpeg')))
  const last=questions().at(-1)[0]
  s.lines2=[{who:'Nia',text:'queued fixture'}]
  s.minds.Leo.pending.push({channel:'Leo',kind:'hear',data:{text:'private fixture'}})
  await input('model',status(3,'vast'))
  assert.equal(s.lines2.length,0)
  assert.equal(s.minds.Leo.pending.length,0)
  assert.ok(packets.includes('C'+last))
  await input('model',status(1,'local'))
  await input('thought',last,{reply:'discarded',kind:'talk'})
  assert.doesNotMatch(JSON.stringify(s),/discarded/)
  const count=captures.length
  await input('pause',true);await tick(10)
  assert.equal(captures.length,count)
  await input('pause',false)
  rig.delayCapture()
  life.hear('Leo','Leo','cancelled fixture')
  await flush()
  await input('model',status(4,'vast'))
  rig.resumeCapture(jpeg('stale'));await flush()
  assert.equal(questions().length,2)
  // A changed route retires the stale picture and preserves both unanswered orders.
  assert.deepEqual(['Leo','Nia'].map(n=>s.minds[n].orders.map(q=>q.text)),[['cancelled fixture'],['fixture']])
  await tick(15)
  const [retry,,context,route]=questions().at(-1)
  assert.deepEqual([questions().length,context.text,context.private,route],[3,'cancelled fixture',true,4])
  await input('thought',retry,{kind:'talk',finished:true})
  await tick(1)
  const [other,,next]=questions().at(-1)
  assert.deepEqual([questions().length,next.name,next.text],[4,'Nia','fixture'])
  await input('thought',other,{kind:'talk',finished:true})
  life.hear('Leo','Room','fresh fixture');await flush()
  assert.equal(questions().length,5)
  assert.equal(questions().at(-1)[3],4)
  assert.ok(!packets.join('').includes(jpeg('stale')))
  await input('thought',questions().at(-1)[0],{mode:'pass'})
  await tick(70)
  // Let every cached sample expire during decode while the look is valid.
  rig.delayDecode()
  const before=captures.length
  life.hear('Leo','Room','expired strip');await flush()
  assert.equal(questions().length,5)
  rig.advance(1900)
  rig.delayCapture()
  rig.resumeDecode();await flush()
  assert.equal(captures.length,before+1)
  assert.equal(captures.at(-1),'Leo-'+rig.ms+'-wide')
  const started=origin+rig.ms
  rig.advance(20);rig.resumeCapture(jpeg('replacement'));await flush()
  const replacement=questions().at(-1)
  assert.equal(replacement[2].image,jpeg('replacement'))
  assert.equal(replacement[2]._eyeCapturedAt,started)
  assert.match(replacement[2].motion.legend,/magnifies/)
  await input('thought',replacement[0],{mode:'pass'})

  await input('model',status(5,'local'))
  rig.delayCapture()
  life.hear('Leo','Room','no picture');await flush()
  rig.resumeCapture(null);await flush()
  const missing=questions().at(-1)
  assert.equal(missing[3],5)
  assert.match(missing[2].eyeLine,/No current eye picture/)
  assert.ok(!('image' in missing[2])&&!('_eyeCapturedAt' in missing[2]))
  await input('thought',missing[0],{mode:'pass'})

  await tick(75)
  rig.delayDecode()
  const mark=captures.length,total=questions().length
  life.hear('Leo','Leo','superseded strip');await flush()
  await input('model',status(6,'vast'))
  await input('model',status(7,'local'))
  await input('model',status(5,'vast'))
  rig.resumeDecode();await flush()
  assert.equal(captures.length,mark)
  assert.equal(questions().length,total)
  life.hear('Leo','Room','new route');await flush()
  assert.equal(questions().at(-1)[3],7)
  assert.equal(questions().at(-1)[2]._eyeCapturedAt,origin+rig.ms)
  assert.equal(recorded.length,questions().length)
  assert.ok(recorded.every(c=>!c.includes('_eyeCapturedAt')))
  assert.ok(!JSON.stringify(s).includes('_eyeCapturedAt'))
  assert.ok(!packets.some(p=>p[0]!=='T'&&p.includes('_eyeCapturedAt')))
}))

test('legacy launches keep deferred camera startup, demo and three-field decisions',t=>
  fixture(t,{ready:false,demo:true,sees:false},async({input,tick,life,questions,packets,captures})=>{
    await input('attach');await tick(3)
    const first=JSON.parse(packets.find(p=>p.startsWith('A')).slice(1))
    assert.equal(first.snap.engine.label,'Scripted demo, no AI')
    assert.equal(questions().length,0)
    await input('studio',true)
    await input('model',{ready:true,sees:true,model:'fixture'})
    await tick(40)
    assert.equal(captures.length,0)
    life.hear('Leo','Room','legacy fixture');await flush()
    const q=questions().at(-1)
    assert.equal(q.length,3)
    assert.ok(q[2].image)
    assert.ok(!('_eyeCapturedAt' in q[2]))
    await input('stop','Leo')
    assert.ok(!packets.some(p=>p.startsWith('C')))
  }))

test('viewer gets cloth on attach and changed revisions only, never private frames',t=>
  fixture(t,status(0,'manual'),async({input,tick,s,packets,questions})=>{
    await tick(40)
    const frame=async(full,changed)=>{
      packets.length=0
      await input('pause',true)
      await tick(1)
      const packet=JSON.parse(packets.find(p=>p.startsWith('A')).slice(1))
      assert.equal(packet.full,full)
      assert.equal(Object.hasOwn(packet.snap,'clothPanel'),changed)
      assert.ok(packets.every(p=>!p.includes('_eyeCapturedAt')&&!p.includes('data:image/jpeg')))
      assert.equal(questions().length,0)
      if(changed){
        const panel=packet.snap.clothPanel
        assert.deepEqual(Object.keys(panel).sort(),['broken','pos','rev'])
        assert.equal(panel.rev,s.clothPanel.rev)
        assert.deepEqual(panel.broken,s.clothPanel.broken)
        assert.ok(Math.abs(panel.pos[260]-s.clothPanel.pos[260])<.001)
      }
    }
    await input('attach')
    await frame(true,true)
    await frame(false,false)
    s.clothPanel.pos[260]+=.12;s.clothPanel.rev++
    await frame(false,true)
    s.clothPanel.broken.push(25);s.clothPanel.rev++
    await frame(false,true)
    await frame(false,false)
    await input('detach');await input('attach')
    await frame(true,true)
  }))

test('manual Ask stays offline and a manual order survives route selection',t=>
  fixture(t,status(0,'manual'),async({input,tick,s,packets,questions,life})=>{
    await input('attach');await input('pause',true);await tick(1)
    s.settings.manner='ask'
    await input('chat','Room','turn left','Leo')
    assert.ok(packets.some(p=>p.startsWith('H')&&/offline/.test(JSON.parse(p.slice(1)).note)))
    assert.equal(s.people.Leo.queue.length,0)
    s.settings.manner='order'
    assert.equal(life.act('Leo',[{do:'turn',degrees:90},{do:'take',what:'missing fixture'}]),false)
    assert.equal(s.people.Leo.queue.length,0)
    await input('chat','Room','turn left','Leo')
    const queue=structuredClone(s.people.Leo.queue)
    assert.ok(queue.length>0)
    await input('model',status(1,'local'))
    assert.deepEqual(s.people.Leo.queue,queue)
    assert.equal(questions().length,0)
  }))

test('Vast queues before each autonomous look and refreshes the second clock',t=>
  fixture(t,status(1,'vast'),async rig=>{
    const {input,tick,s,questions,origin}=rig
    await input('detach')
    await tick(80)
    s.settings.auto=true
    for(const m of Object.values(s.minds))m.initiative=true
    await tick(90)
    assert.deepEqual(questions().map(q=>q[1]),['choose'])
    const [id,,first]=questions()[0]
    await tick(360)
    assert.equal(questions().length,1)
    await input('thought',id,{mode:'help',text:'eyes'})
    await tick(3)
    assert.equal(questions().length,2)
    const [secondId,kind,second]=questions()[1]
    assert.equal(kind,'choose')
    assert.deepEqual([first.name,second.name].sort(),['Leo','Nia'])
    assert.notEqual(first.clock,second.clock)
    assert.ok(second._eyeCapturedAt-first._eyeCapturedAt>2000)
    assert.ok(origin+rig.ms-second._eyeCapturedAt<2000)
    for(const c of [first,second]){
      assert.ok(decode(c.image).includes(c.name))
      assert.ok(!decode(c.image).includes(c.peer+'-'))
    }
    await input('model',status(2,'manual'))
    await input('thought',secondId,{say:'late reply'})
    await tick(10)
    assert.equal(questions().length,2)
    assert.doesNotMatch(JSON.stringify(s),/late reply/)
  }))

test('both residents have all four private Mind fields while public and Stage packets omit them',t=>
  fixture(t,status(0,'manual'),async({input,tick,s,packets,origin})=>{
    await input('pause',true)
    for(const n of ['Leo','Nia']){
      s.minds[n].thought='private thought '+n
      s.minds[n].thoughtAt=origin
      s.minds[n].perception={kind:'heard',text:'private perception '+n,at:origin}
      s.minds[n].doing={kind:'task',job:{text:'private step '+n},jobs:[{do:'look',to:'private target '+n}]}
    }
    await input('attach');await tick(3)
    const entries=audience=>packets.filter(p=>p.startsWith(audience)).map(p=>JSON.parse(p.slice(1)))
    const director=entries('D').find(p=>p.host?.minds)
    const fields=['thoughtAt','modelState','perception','action']
    assert.ok(director)
    for(const n of ['Leo','Nia']){
      const m=director.host.minds[n]
      assert.equal(m.thoughtAt,origin)
      assert.equal(m.modelState,'none')
      assert.deepEqual(m.perception,{kind:'heard',text:'private perception '+n,at:origin})
      assert.deepEqual(m.action,{now:'private step '+n,next:'look private target '+n})
    }
    assert.ok(entries('A').some(p=>p.snap?.minds?.Leo&&p.snap?.minds?.Nia))
    for(const audience of ['A','S','P']){
      const sent=entries(audience)
      assert.ok(sent.length,audience)
      for(const p of sent){
        assert.doesNotMatch(JSON.stringify(p),/private thought|private perception|private step|private target|"(?:thoughtAt|modelState|perception)"\s*:/)
        assert.ok(!p.host?.minds,audience)
        for(const m of Object.values(p.snap?.minds||{}))for(const field of fields)
          assert.ok(!Object.hasOwn(m,field),audience+' '+field)
      }
    }
  }))

test('the Music action envelope delivers pause and replay feedback for both Egg PCs',t=>
  fixture(t,status(0,'manual'),async({input,tick,s,packets})=>{
    await input('attach');await tick(3)
    const feedback=()=>packets.filter(p=>p.startsWith('D')).map(p=>JSON.parse(p.slice(1))).filter(p=>p.ran).at(-1).ran
    for(const pc of ['leo','nia']){
      const title='Open score '+pc
      withDesk(s,pc,()=>{
        musicCommand(s,'You',{action:'write',abc:'D8 | Z',title:'Other draft'})
        musicCommand(s,'Nia',{action:'studio',abc:'C8 | Z',title})
      })
      await input('program','app','pause','music',pc)
      assert.match(feedback().text,/Paused at the start/)
      assert.equal(feedback().pc,pc)
      withDesk(s,pc,()=>{
        assert.equal(s.desk.doc.title,title)
        assert.equal(s.desk.doc.playing,false)
      })
      s.pcs[pc].input='linux'
      await input('program','app','pause','music',pc)
      assert.equal(feedback().text,'Nothing is playing')
      assert.equal(s.pcs[pc].input,'linux')
      await input('program','app','play','music',pc)
      assert.equal(s.tune.title,title)
      await input('program','app','stop','music',pc)
      assert.equal(s.tune.over,true)
      withDesk(s,pc,()=>assert.equal(s.desk.doc.title,title))
      await input('program','app','play','music',pc)
      assert.equal(s.tune.title,title)
      await input('program','app','stop','music',pc)
    }
  }))

test('the private Mind packet uses the activity title shown at the top of the panel',t=>
  fixture(t,status(0,'manual'),async({input,tick,s,packets})=>{
    await input('pause',true)
    s.minds.Leo.doing={kind:'draw',title:'A sunset'}
    s.minds.Nia.doing={kind:'music',title:'Evening song'}
    await input('attach');await tick(3)
    const minds=packets.filter(p=>p.startsWith('D')).map(p=>JSON.parse(p.slice(1))).find(p=>p.host?.minds).host.minds
    for(const [n,title] of [['Leo','A sunset'],['Nia','Evening song']]){
      assert.ok(minds[n].label)
      assert.equal(minds[n].action.now,minds[n].label+': '+title)
    }
  }))

test('resident view result keeps the capture time even if the answer arrives later',t=>
  fixture(t,status(1,'local'),async rig=>{
    const {life,input,questions,s,origin}=rig
    await input('model',status(1,'local'));await rig.tick(130)
    life.hear('Leo','Room','Look around');await flush()
    const [id,,context]=questions().at(-1)
    const captured=context._eyeCapturedAt
    assert.ok(captured>=origin)
    rig.advance(12000)
    await input('thought',id,{kind:'talk',finished:true,see:'a green table'})
    assert.deepEqual(s.minds.Leo.perception,{kind:'saw',text:'a green table',at:captured})
  }))

test('private model status follows the wire request during capture, response, error and cancellation',t=>
  fixture(t,status(1,'local'),async rig=>{
    const {input,tick,life,questions,packets}=rig
    await input('model',status(1,'local'));await input('attach');await tick(130)
    const current=()=>packets.filter(p=>p.startsWith('D')).map(p=>JSON.parse(p.slice(1))).filter(p=>p.host?.minds).at(-1).host.minds.Leo
    rig.delayCapture();rig.delayDecode()
    const count=questions().length
    life.hear('Leo','Room','Look around');await flush()
    await tick(10)
    assert.equal(questions().length,count)
    assert.equal(current().modelState,'waiting')
    assert.equal(current().thinking,'hear')
    rig.resumeCapture(jpeg('current view'));rig.resumeDecode()
    await tick(16)
    assert.equal(questions().length,count+1)
    assert.equal(current().modelState,'thinking')
    await input('thought',questions().at(-1)[0],{kind:'talk',finished:true})
    await tick(16)
    assert.equal(current().modelState,'idle')
    for(const end of ['error','cancel']){
      life.hear('Leo','Room','Look around');await tick(16)
      assert.equal(current().modelState,'thinking')
      if(end==='error')await input('thought',questions().at(-1)[0],null,'Model failed.')
      else await input('model',status(2,'manual'))
      await tick(16)
      // After the cancellation no model is ready any more, and the host reads that.
      assert.equal(current().modelState,end==='cancel'?'none':'idle')
    }
  }))

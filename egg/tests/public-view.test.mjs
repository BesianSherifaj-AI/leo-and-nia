import test from 'node:test'
import assert from 'node:assert/strict'
import {publicActivity,publicView} from '../web/public-view.js'
import {residentLook,residentSize} from '../web/bodies.js'
import {createWorld} from '../web/engine.js'
import {catalog} from '../web/agenda.js'
import {readFileSync} from 'node:fs'
import {connect} from '../web/remote.js'
import {realWorker} from './screen-rig.mjs'
import {personSnapshot} from '../web/snapshot.js'
import {fittedScene} from './fitted-scene.mjs'
import {muscleNames} from '../web/muscles.js'
import {Group} from '../web/vendor/three.module.min.js'
import {createBeaters,createSpoon} from '../web/motion/props.js'
import {activity} from './lab/movement-live.mjs'
import {look,looks} from '../web/cast.js'
import {studioOutfit} from '../web/studio-wear.mjs'

test('Stage receives numeric muscle effort without command text or private fields',()=>{
  const action={op:'muscle',muscle:'biceps',level:.82,side:'both',cmd:'tense',text:'PRIVATE',thought:'PRIVATE'}
  const send=p=>publicView('A',{snap:{people:{Leo:p}}}).snap.people.Leo.action
  const expected={op:'muscle',muscleIndex:muscleNames.indexOf('biceps'),muscleLevel:.82,side:'both'}
  assert.deepEqual(send(personSnapshot({action})),expected)
  assert.deepEqual(send({action:expected}),expected)
  assert.equal(action.muscleIndex,undefined)
  for(const secret of ['PRIVATE',{name:'PRIVATE'},['PRIVATE'],true,Infinity]){
    assert.deepEqual(send({action:{op:'muscle',muscle:secret,muscleIndex:secret,muscleLevel:secret,level:secret}}),{op:'muscle'})
  }
})

test('fitted contact geometry survives both public projections with bounded numbers and fixed finger names',()=>{
  const secret='PRIVATE',axis={x:1,y:0,z:0,weight:.8},pad={x:-5,y:.79,z:1,weight:1}
  const motor={left:{keyed:1,seatedKeys:true,axis,keyNormal:{x:0,y:-1,z:0},pads:{index:pad},hover:{thumb:pad}},
    right:{gripAxis:axis,musicAim:{x:1,y:0,z:0}}}
  const p={x:0,y:0,z:0,yaw:0,motor:structuredClone(motor),handActivity:{left:secret}}
  Object.assign(p.motor.left,{text:secret,keyNormal:{x:secret,y:-1,z:0},axis:{...axis,x:8},
    pads:{index:{...pad,x:1e9,weight:2,pressWeight:.9,name:secret},secret:pad},
    hover:{thumb:{...pad,private:secret},pinky:{...pad,y:Infinity}}})
  Object.assign(p.motor.right.gripAxis,{text:secret,pitch:secret})
  p.motor.right.seatedKeys=secret
  const packet=fittedScene({Leo:p})
  const out=publicView('A',{snap:{people:packet}}).snap.people.Leo
  assert.deepEqual(out.motor,{left:{keyed:1,seatedKeys:true,axis:{y:0,z:0},keyNormal:{y:-1,z:0},
    pads:{index:{y:.79,z:1,pressWeight:.9}},hover:{thumb:pad,pinky:{x:-5,z:1,weight:1}}},
    right:motor.right})
  assert.ok(!JSON.stringify(out).includes(secret))
})

// Every window draws the pose the worker published: the approach of the body, the tool in the hand, the look and the breath.
test('viewers see the held spoon, sticks and pen grip, the approach, eye contact and breathing',()=>{
  const point={x:3.5,y:1,z:5},secret='PRIVATE'
  const p={x:0,y:0,z:0,yaw:0,pitch:0,crouch:0,
    face:{breathDepth:.8,breathRate:.2,gaze:{x:1,y:1.6,z:2,byEyes:true,peer:'Nia'}},
    action:{op:'cook',t:1,spoon:{tip:point,grip:point},bowed:.1,came:true,run:true,both:false,standing:true,riseFloor:false},
    motor:{approach:{x:.1,z:.2,yaw:.3,bend:1,shift:.01,drop:.02,lean:.1,turn:.2,crouch:.3},boarding:.2,boardWork:.9,boardHigh:.4,seatSway:{x:.1,z:.2},
      left:{stick:{...point,instrument:'drums'}},right:{nib:{tip:point,weight:1,upright:true,pads:{thumb:{...point,weight:1}}}}}}
  const send=p=>fittedScene({Leo:p}).Leo
  assert.deepEqual(send(p),p)
  // The same places never carry words.
  const bad=structuredClone(p)
  bad.face.breathDepth=bad.face.breathRate=secret;bad.face.gaze.peer={name:secret}
  Object.assign(bad.action,{bowed:secret,came:secret,run:secret,both:secret,standing:secret,riseFloor:secret,spoon:{tip:{...point,text:secret},grip:secret,name:secret}})
  Object.assign(bad.motor,{boarding:secret,boardWork:secret,boardHigh:secret,seatSway:{x:secret,note:secret},approach:{x:secret,text:secret}})
  bad.motor.left.stick.instrument=bad.motor.left.stick.name=secret
  Object.assign(bad.motor.right.nib,{upright:secret,pads:{thumb:{x:secret},[secret]:point}})
  assert.ok(!JSON.stringify(send(bad)).includes(secret))
})

test('a cook and a drummer keep their spoon and sticks on the way to a window',()=>{
  const drawn=(job,make)=>{
    const a=activity(job),body={meshes:[1],root:new Group()}
    a.step(150)
    make(body)(fittedScene({[a.n]:a.p})[a.n])
    return body.root.children.filter(o=>o.visible).length
  }
  assert.equal(drawn('cook',createSpoon),1)
  assert.equal(drawn('drums',createBeaters),2)
})

test('the stream dresses Leo and Nia in the same clothes, colours and hair as the Studio',()=>{
  for(const [name,change] of [['Leo',{}],['Nia',{style:'ponytail',hair:'#893c27',roots:'#201b20'}],['Leo',{beard:14,shirt:'#4965a3'}],['Nia',{outfit:'sporty'}],
    ['Nia',{wear:{ids:['summer-dress','boots'],colours:{'summer-dress':{color:'#4965a3',pattern:'checks'}}}}],
    ['Leo',{wear:{ids:['hoodie','chinos'],colours:{hoodie:{color:'#112233',sleeve:'short',print:'7',lines:[[0,1,2,3,'#ffeedd',.2]]}}}}]]){
    const own=look({...looks[name],...change}),seen=publicView('A',{snap:{cast:{[name]:{look:own}}}}).snap.cast[name].look
    assert.deepEqual(studioOutfit(name.toLowerCase(),seen),studioOutfit(name.toLowerCase(),own))
    for(const k of ['style','hair','roots','skin','beard','shirt'])assert.equal(seen[k],own[k],name+' '+k)
  }
})

const ink=[0,1,2,3,'#ffeedd',.2,'ink',{layer:'main',pressure:[.2,.5],tool:'ink',fill:'blue',pattern:'plain',paper:'wall',place:'easel',trace:[1,2,3,4]}]
const form={id:'shape',shape:'custom',make:5,role:'frame',ref:'arch',finish:'wood',line:2}
const solid={ref:'arch',data:{root:'one',nodes:[{id:'one',op:'form',shape:'box'}]}}
const asset={kind:'mesh',hash:'a'.repeat(64),bytes:300,format:'mesh',bounds:[1,.2,.3],triangles:3,sourceSize:1,surface:1}
const desk={app:'printer',rev:1,by:'Leo',at:1,screen:8,doc:{points:[{name:'Door',x:1,z:4,kind:'place'}]},ui:{theme:'Forest',max:true,position:[3,4],quiet:false,off:false,wh:1,watts:42,slide:1}}
const pc={gesture:{by:'Leo',at:2,until:3,mouse:false,rate:8,count:3},desk,screen:{by:'Leo',at:1,id:8,off:false},
  monitor:{w:320,h:180,bg:'#fff',serial:1,frames:2,by:'Leo',running:true,graphic:true,visual:3,ms:9,ops:[],tones:[[1,220,.2]]}}
const title={by:'Nia',title:'Dawn',series:'Skies'}
const scene={
  sky:{light:7,planets:[{name:'Mars',mag:-1}]},scope:{ra:12,dec:3,fov:8},clothPanel:{rev:3,pos:[.1],broken:[12]},
  engine:{ready:false,label:'Scripted demo, no AI'},minds:{Leo:{label:'Drawing',icon:'✎'},Nia:{label:'Deciding what to do'}},
  people:{Leo:{brace:'left',recline:.4,pointing:'ball',flying:true,edgeTilt:.2,lastTransfer:{from:'Leo',to:'Nia',item:'ball',at:1},posture:{relax:.5},pedals:{press:.2},goals:{leftElbow:{x:1},right:{palm:'up'}},joints:{headYaw:5},knees:{left:{x:2}},elbows:{right:{y:1}},
    lean:{left:1},fall:{at:5},teleportEffect:{until:4,from:{z:2}},face:{v:{jawOpen:.3},pulls:{mouthSmileLeft:.5},skin:{blush:.3,tears:.2},breath:true},
    action:{op:'scope',begin:2,on:1,arrived:true,nib:'front',seconds:4,az:2,alt:3,fov:5}}},
  cast:{Leo:{look:{body:'man',face:{jaw:.1,age:.3},makeup:{lids:'#223344'},wear:{colours:{shirt:{color:'#112233',pattern:'checks',sleeve:'short',print:'art',lines:[ink]},hat:'#abcdef'}}}},
    Nia:{look:{face:[.3,.4]}}},
  pcs:{leo:pc,nia:pc},desk,screen:pc.screen,monitor:pc.monitor,
  phoneDisplays:{phone:{background:'sand',app:'Map',map:[{id:'Door',x:0,z:4}],silent:true,buzz:12,time:'11:00'}},
  wildlife:{list:[{trust:{You:2},learned:['sit']}],food:[{available:true}],events:[{id:1,kind:'cluck',animal:'hen',at:2,egg:3,food:'seed'}]},
  garden:[{grown:.1,water:.5}],game:{score:{Leo:3,draw:1},last:{cell:3}},soccer:{lost:0,teams:{Leo:'red',Nia:'blue'}},
  arena:{league:{game:'race',closed:true,rows:[{name:'Leo',points:1,diff:1,played:1,out:false}]},votes:{race:2},cheers:[1,0],
    match:{id:2,players:['Leo','Nia'],game:'tennis',phase:'play',left:2,round:1,rounds:3,score:[0,1],event:3,note:'Point',winner:1,cue:{sound:'hit'},ball:{vx:2,vy:3,vz:4,seat:1,age:.2,bounced:true},route:[{x:0}],leg:[1,0],rebound:{at:3},grid:['a'],gear:[{side:1,blade:.2,tech:'guard'}]}},
  gear:{car:{brake:true,throttle:.5,signal:'left',lights:true,wipers:true,doors:{1:.7},boot:true,belts:{'-1':true},bounce:.1,damage:.2,horn:3,warning:'tree',trailer:{x:1}},
    machine:{massKg:2,centreM:[0,1,2],pose:{wheel:{angle:.1,qx:0,qy:0,qz:0,qw:1}},damage:{lamp:true},physics:'running',readings:{wheel:{radSec:3}},faults:[{part:'wheel',port:'shaft',code:'stall'}],smoke:{motor:2},controls:{dial:1},signals:{led:{on:true,phase:.3,lit:.5,lumens:4,smoke:false,plus:2}},display:{part:'panel',frame:pc.monitor}}},
  things:[{ref:'rig',tone:3,seat:[1,0,0],chassis:{single:true,two:false,cabin:true,kW:3,kg:4,thrust:1,paint:'red',hip:.5},body:'arch',components:[{ratings:{grip:1}}],assembly:'drive',bodyKg:5,what:'ride as driver or passenger',rider:'Leo',passenger:'Nia',madePaint:'#114488',printSpan:.4,printed:{span:.4,assets:{arch:solid}},parts:[{glow:true}],made:asset,madeSound:asset,madeSize:2,appearance:'frame',half:[1,2,3],kg:4,links:[]}],
  madeAssets:{one:asset},madeSoundEvent:{asset},printer:{more:2,next:[{f:form}]},fabrication:{queue:[{remaining:3,cost:1,paused:false}]},
  printPiece:{kind:'solid',ref:'arch',assets:{arch:solid},span:1,unit:1,large:true,block:'a',model:true,thing:{id:'toy'}},
  work:{solids:{arch:solid}},types:{arch:{form:'custom',version:1,at:1,parent:'old',rules:[{when:'powered',seconds:1}],base:{drawing:3,colors:{a:'#112233'},paths:[{cx:2,cy:4,stroke:'red','stroke-width':2}]},ref:'arch',litColor:'blue',glow:true,faces:{north:{color:'red'}},assets:{arch:solid}}},
  materials:{bronze:{clear:.2,grain:.3,sheen:.1,scatter:0,iris:1,heat:5,conductivity:3,conducts:true,slippery:false,burns:false,breaks:true,ior:1,wear:.1,density:2,strength:3,friction:.4,coat:.8,brush:1,bumps:2,floats:false,family:'metal',process:'alloy',group:'metal'}},
  materialSample:{recipe:{color:'red'}},paint:[{nx:1,ny:2,nz:3}],forms:[form],gallery:[{slot:1,series:'Sky',lines:[ink]}],
  makes:[{plan:true}],boardTitle:title,gardenTitle:title,plot:{helpers:['Nia']},poll:{options:[{kind:'dance'}]},
  events:[{kind:'thanks',text:'Jo · gift',ask:'Jo'},{kind:'garden',text:'planted a carrot'},{kind:'game',text:'won'}],
  musicKeys:[{midi:61,velocity:12,source:'1234.5'}],musicIndex:{songs:[{author:'Nia',version:3}]},
  tune:{author:'Leo',meter:'4/4',studio:true,device:'piano',radio:false,players:['Leo'],instruments:['piano'],credits:[{by:'Leo'}],levels:{piano:.2},notes:[[{bar:2,pedal:.2,patch:{attack:.1,release:.2}}]]}
}

test('full and delta packets survive worker and window with all public fields intact',()=>{
  const packets=[
    ...['Music','Radio','Timer','Alarm','Calendar','Torch','Silent','Case','Background','Settings','Charge'].map(app=>['A',{snap:{phoneDisplays:{one:{app}}}}]),
    ['A',{full:true,snap:scene,sheets:{wall:[ink]}}],
    ['A',{snap:{time:5},forms:[[form],['gone']],blocks:[['1,1,1',['stone']]],inks:{garden:[ink]},inkTail:{wall:[0,[ink]]}}],
    ['A',{closed:true}],['S',{host:{damaged:['Damaged entry']}}],
    ['P',{host:{phone:{names:['Leo'],call:{live:['Leo'],ringing:['You'],from:'Leo',at:1,next:5,lines:[]}}}}],
    ...['Stop first.','Ask recorded in chat only. Mind is offline. Connect a model and send again for a reply.',
      'Activity unavailable while offline. Use a built-in order or Stage.','Planning is offline. Use a built-in order or Stage.',
      'Chat only. No residents are here.',
      'Chat only. The recipient and the address disagree. Check both before sending an order.',
      'Chat only. Try “walk two steps forward”, “turn right” or “jump”. Ask needs a connected model.',
      'Order could not start. Check the resident panel.',
      'Message not sent. Check the text and recipient.',
      'Sounded the horn.','Signalling left.','Signalling right.','Indicators off.','Dents repaired.','No boot fitted.','No wipers fitted.',
      'lights on.','lights off.','wipers on.','wipers off.','boot on.','boot off.'].map(note=>['H',{note}])
  ]
  for(const [kind,body] of packets){
    assert.deepEqual(publicView(kind,body),body)
    assert.deepEqual(publicView(kind,publicView(kind,body)),body)
  }
})

test('private data beside restored fields stays out of the public feed',()=>{
  const secret='Orchid778'
  const packets=[
    ['A',{snap:{sky:{lat:secret},clothPanel:{broken:[{secret}]},engine:{label:secret},people:{Leo:{action:{text:secret,script:secret},face:{pulls:{jaw:secret}}}},
      cast:{Leo:{look:{wear:{colours:{hat:{photo:secret}}}}}},phoneDisplays:{one:{screen:secret,app:secret,image:secret,chat:secret,rows:[secret],ringing:secret}},
      minds:{Leo:{icon:secret,label:secret,doing:{title:secret}}},events:[{kind:'chat',text:secret},{kind:'game',text:secret},{kind:'garden',text:secret},{kind:'thanks',secret:true,text:secret}],
      wildlife:{list:[{learned:[secret]}]},musicKeys:[{source:secret}],things:[{what:secret,made:{source:secret}}],types:{a:{chip:secret}},
      monitor:{ops:[secret],out:secret},screen:{program:secret,text:secret},pcs:{nia:{gesture:{text:secret},desk:{app:'messages',doc:{summary:secret,messages:[secret]},ui:{notices:[secret]}}}},
      work:{solids:{draft:{name:secret}}},pcCaps:{leo:secret},deskPhotos:[secret],fileIndex:[{preview:secret}],notes:{a:secret},future:secret}}],
    ['H',{note:'Ask recorded in chat only. Mind is offline. '+secret}],['S',{host:{damaged:[secret]}}],
    ['P',{host:{phone:{messages:[secret],call:{next:secret,lines:[secret]}}}}]
  ]
  for(const [kind,body] of packets){
    assert.ok(!JSON.stringify(publicView(kind,body)).includes(secret))
  }
})

test('public projections discard settings replies and adjacent transaction metadata',()=>{
  const metadata={
    'settings.ack':{opId:'private-operation',revisionAfter:9},
    'settings.read':{readId:'private-query',revision:9,active:{language:'private-value'}},
    'settings.session':{resumeToken:'private-token'},
    revision:9,revisionAfter:9,ownerEpoch:'private-epoch',ownerTick:1,appliedTick:1,sampleSeq:2,
    deadline:120000,opId:'private-operation',pending:9,active:9,ops:9
  }
  const allowed={A:{snap:{time:4}},H:{note:'Stop first.'},S:{host:{inside:true,settings:{speed:2}}},
    P:{host:{phone:{names:['Leo']}}},X:null}
  for(const kind of ['A','H','S','P','X']){
    assert.equal(publicView(kind,metadata),null)
    const shown=publicView(kind,{snap:{time:4},...metadata})
    assert.equal(JSON.stringify(shown).includes('private-'),false)
    assert.deepEqual(shown,kind==='A'?allowed.A:null)
    const base=allowed[kind]
    const polluted=base&&Object.fromEntries(Object.entries(base).map(([key,value])=>
      [key,value&&typeof value==='object'?{...value,...metadata}:value]))
    if(kind==='S')Object.assign(polluted.host.settings={...base.host.settings},metadata)
    if(kind==='P')Object.assign(polluted.host.phone={...base.host.phone},metadata)
    assert.deepEqual(publicView(kind,{...polluted,...metadata}),base)
  }
})

test('paused Director gets a single complete update per heartbeat, Stage only gets the damage warning',t=>realWorker(t,async r=>{
  r.s.damaged={'private title':{}}
  r.s.minds.Leo.feeling='private feeling'
  await r.input('pause',true)
  await r.input('attach')
  await r.tick(201)
  const read=k=>r.packets.filter(p=>p[0]===k).map(p=>JSON.parse(p.slice(1)))
  for(const k of 'ASD')assert.equal(read(k).length,3,k)
  assert.deepEqual(read('S')[0].host.damaged,['Damaged entry'])
  assert.deepEqual(read('D')[0].host.damaged,['private title'])
  assert.ok(read('D').every(p=>p.privateScene.minds.Leo.feeling==='private feeling'&&p.host.settings))
  assert.ok(!r.packets.some(p=>'ASPH'.includes(p[0])&&p.includes('private ')))
}))

// A paused world with the given state, and what the last public and Director packets say.
const heard=(t,change,check)=>realWorker(t,async r=>{
  await r.input('pause',true)
  await change(r)
  await r.input('attach')
  await r.tick(120)
  const last=(k,has)=>r.packets.filter(p=>p[0]===k).map(p=>JSON.parse(p.slice(1))).findLast(has)
  await check(last('A',p=>p.snap?.minds).snap,last('D',p=>p.privateScene?.minds).privateScene,r)
})

test('the stage shows viewers their own filtered chat within fixed limits and nothing else',()=>{
  const send=stage=>publicView('A',{snap:{stage}}).snap.stage
  const chat={enabled:true,current:{who:'both',mode:'ask',user:'Aria',text:'Dance like robots'},
    poll:{left:23,options:[{who:'Nia',text:'Spin',votes:34},{who:'Leo',text:'Wave',votes:0}]},
    thanks:{user:'Sam'},refusal:{text:'Please keep stage wishes kind, safe and family-friendly.'}}
  assert.deepEqual(send({chat}),{chat})
  const secret='Orchid778',long='x'.repeat(111)
  const noisy={enabled:secret,queue:[secret],waiting:secret,notice:secret,
    current:{...chat.current,id:secret,kind:secret,viewer:secret,mode:secret,who:secret,user:'x'.repeat(27),text:long},
    poll:{left:1e9,voters:[secret],options:[{id:secret,user:secret,who:'Leo',text:'a <b>',votes:-1}]},
    thanks:{id:secret,user:'a\nb'},refusal:{id:secret,text:secret}}
  assert.deepEqual(send({chat:noisy,people:{Leo:{on:true,override:true,mirror:true}}}),
    {chat:{current:{},poll:{options:[{who:'Leo'}]},thanks:{},refusal:{}},people:{Leo:{on:true}}})
})

test('viewers read a fixed activity name, never the words of a task or a raw kind',t=>heard(t,({s})=>{
  s.minds.Leo.doing={kind:'task',idea:'Orchid778 under the stairs',at:1}
  s.minds.Nia.doing={kind:'draw',drawPhase:'Waiting for Leo',at:1}
  s.people.Nia.held='pen1'
},(a,d)=>{
  assert.equal(a.minds.Leo.label,'Busy')
  assert.equal(a.minds.Nia.label,'Paused')   // this test pauses the world, so the true state of the drawing is paused
  assert.ok(!JSON.stringify(a.minds).includes('Orchid778'))
  assert.equal(d.minds.Leo.label,'Orchid778 under the stairs')
  assert.equal(d.minds.Nia.label,'Paused')
}))

test('viewers can tell who works on the same building',t=>heard(t,({s})=>{
  s.minds.Leo.doing={kind:'build',on:12.5,at:1}
  s.minds.Nia.doing={kind:'site',make:7,on:'Orchid778',at:1}
},a=>{
  assert.equal(a.minds.Leo.doing.on,12.5)
  assert.equal(a.minds.Nia.doing.make,7)
  assert.ok(!('on' in a.minds.Nia.doing))
  const doing={kind:'site',on:'Orchid778',make:{idea:'Orchid778'}}
  assert.deepEqual(publicView('A',{snap:{minds:{Leo:{doing}}}}).snap.minds.Leo.doing,{kind:'site'})
}))

test('the director of the stream hears that a drawing is finished',t=>heard(t,({s})=>{
  s.minds.Leo.doing={kind:'draw',finished:true,at:1}
  s.minds.Nia.doing={kind:'draw',at:1}
},a=>{
  assert.equal(a.minds.Leo.doing.finished,true)
  assert.equal(a.minds.Nia.doing.finished,false)
  assert.deepEqual(publicView('A',{snap:{minds:{Leo:{doing:{finished:'Orchid778'}}}}}).snap.minds.Leo.doing,{})
}))

test('the height and build of a resident reach every window as bounded numbers',()=>{
  const send=look=>publicView('A',{snap:{cast:{Kim:{look}}}}).snap.cast.Kim.look
  const look={size:1,height:1.9,build:-.4}
  assert.deepEqual(send(look),look)
  assert.deepEqual(residentLook('Kim',send(look)).build,-.4)
  assert.equal(residentSize('nia',send(look)),1.9/1.68)
  for(const bad of ['Orchid778',{name:'Orchid778'},9,NaN,true])assert.deepEqual(send({height:bad,build:bad}),{})
})

test('a new world shows no goal until the host names one',t=>heard(t,()=>{},async(a,d,r)=>{
  assert.equal(a.show.goal.label,'')
  const goal={label:'Fill the valley together',target:5,mode:'manual',now:2}
  await r.input('setting','goal',goal);await r.tick(120)
  assert.deepEqual(JSON.parse(r.packets.findLast(p=>p[0]==='A'&&p.includes('"show"')).slice(1)).snap.show.goal,goal)
}))

test('a goal that an older world saved keeps working',t=>{
  const state=createWorld()
  state.settings.goal={label:'Ten towers',target:10,mode:'manual',now:4}
  return realWorker(t,async r=>{
    await r.input('pause',true);await r.input('attach');await r.tick(120)
    const sent=JSON.parse(r.packets.findLast(p=>p[0]==='A'&&p.includes('"show"')).slice(1)).snap.show.goal
    assert.deepEqual(sent,{label:'Ten towers',target:10,mode:'manual',now:4})
  },{state:JSON.parse(JSON.stringify(state))})
})

test('viewers learn whether chat is read, and the hints wait for it',t=>heard(t,()=>{},async(a,d,r)=>{
  assert.equal(a.show.chatLive,false)
  const show=()=>JSON.parse(r.packets.findLast(p=>p[0]==='A'&&p.includes('"show"')).slice(1)).snap.show
  await r.input('chatLive',true);await r.tick(120)
  assert.equal(show().chatLive,true)
  await r.input('chatLive','my_channel');await r.tick(120)
  assert.equal(show().chatLive,false)
  const page=name=>readFileSync(new URL('../web/'+name,import.meta.url),'utf8')
  assert.match(page('live.html'),/id="hint" hidden/)
  assert.match(page('live.js'),/\$\('hint'\)\.hidden=s\.show\.chatLive!==true/)
}))

test('every catalog activity has a public name and the stream page never prints the kind',()=>{
  for(const {label} of Object.values(catalog))assert.equal(publicActivity(label),label)
  assert.equal(publicActivity('Listening to the stream'),'Listening to the stream')
  for(const hidden of ['Listening to you','Busy for you','Waiting for Leo','water the tulips',undefined])assert.equal(publicActivity(hidden),undefined)
  assert.doesNotMatch(readFileSync(new URL('../web/live.js',import.meta.url),'utf8'),/\|\|d\?\.kind/)
})

test('Director applies both halves before callback and keeps intervening scene deltas',async t=>{
  let socket,observed
  t.mock.method(globalThis,'fetch',async()=>({json:async()=>({role:'host',url:'fixture'})}))
  const saved=globalThis.WebSocket
  globalThis.WebSocket=class{constructor(){socket=this}close(){}}
  const room=connect('fixture',{feed:'D',change:k=>{if(k==='host')observed=[room.s.minds.Leo.feeling,room.h.saved]}})
  t.after(()=>{room.dispose();globalThis.WebSocket=saved})
  for(let i=0;i<10;i++)await Promise.resolve()
  const give=p=>socket.onmessage({data:JSON.stringify(p)})
  give({full:true,snap:{time:1,minds:{Leo:{}}}})
  give({host:{saved:'Saved'},privateScene:{minds:{Leo:{feeling:'private'}}}})
  assert.deepEqual(observed,['private','Saved'])
  give({privateScene:{phoneDisplays:{p:{screen:'private'}}}})
  assert.equal(room.s.phoneDisplays.p.screen,'private')
})

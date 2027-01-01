import {createWorld,enqueue,halt,snapPose,tick,createStage,applyImpulse} from '../../web/engine.js'
import {danceMoves} from '../../web/activities.js'
import {greetings} from '../../web/open.js'
import {pianoReady} from '../../web/fingering.js'
import {stations} from '../../web/places.js'
import {place,middle,put} from '../../web/grid.js'
import {startRoads} from '../../web/vehicle.js'
import {storeAt} from '../../web/store.js'
import {spawnThing} from '../../web/kits.js'
import {installConsoleRig} from '../../web/world/console-world.js'
import {god} from '../../web/god.js'
import {fixture as arenaFixture} from './arena.mjs'
import * as engine from '../../web/engine.js'

const PI=Math.PI,sides=['Leo','Nia']
const key=(t,values)=>({t,values})
const score=[key(0,{rightShoulder:0}),key(.6,{rightShoulder:72,rightElbow:40,torsoYaw:24}),
  key(1.2,{rightShoulder:0,rightElbow:0,torsoYaw:0,turn:45,step:.45})]
const path=[[.54,.59],[.55,.62],[.57,.6],[.59,.64]]
const line=[.54,.59,.59,.64,'#123456',.006,null]
const set=(p,x,z,yaw=0)=>Object.assign(p,{x,z,yaw})
const mark=(s,id,x,y,z,motion={})=>Object.assign(s.items[id],{x,y,z,vx:0,vy:0,vz:0},motion)
const spot=id=>({p})=>Object.assign(p,stations[id][0])
const paired=({p,q})=>{set(p,0,2,0);set(q,0,1.12,PI);q.away=false}
const facing=({p,q})=>{set(p,0,2,PI);set(q,0,2.67,0);q.away=false}
// The other resident agrees to contact beforehand.
const yielding=c=>{facing(c);enqueue(c.s,c.other,[act('contact-stance',{to:c.name,mode:'yield',tension:0})])}
const propAt=(id,y=.13,z=1.55)=>({s})=>mark(s,id,.03,y,z)
const boardAt=tool=>({s,p})=>{set(p,0,-3.36);p.held=tool;if(tool==='eraser')s.lines.push(line.slice())}
const make=(name,kind='box')=>({name,size:'hand',does:[],parts:[{name:'piece',shape:kind,at:[5,5,5],size:[2,2,2]}]})
const drive=({s,p})=>{
  set(p,0,28)
  s.things.push({id:'trialcart',name:'Trial Cart',size:'ride',done:1,parts:[],does:['drive'],
    x:0,y:0,z:26.3,yaw:0,big:2,v:0,speed:3})
}
const car=({s,p})=>{set(p,-3,30);startRoads(s)}
const scene=(seconds,actions=[],setup,extra={})=>({seconds,actions,setup,...extra})
const act=(op,params={})=>({op,...params})
const one=(op,params,seconds=1.8,setup,extra)=>scene(seconds,[act(op,params)],setup,extra)
const seedNoise=seed=>{let rng=seed>>>0;return ()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/2**32-.5)}

export const humanCases={
  idle:scene(1.6),
  'console-contact':scene(2,({s})=>[act('console-contact',{rig:'study',event:{
    op:'power',deviceId:s.worldSim.consoleLinks.study.devices.console,on:true
  }})],({s,p})=>{
    // Put the switch just in front of the right shoulder. The motor reaches it.
    set(p,0,2)
    const devices={}
    for(const [i,role] of ['console','supply','tv','controller','powerLead1','powerLead2','controllerCable','videoCable'].entries()){
      const kind={supply:'voltmeter',tv:'screen'}[role]
      const design=kind?{v:2,name:role,size:'hand',parts:[{id:kind,kind,at:[0,0,0]}],links:[]}:make(role)
      const {id}=spawnThing(s,design,{x:i?2+i*.3:.10,y:1,z:i?4:1.46})
      Object.assign(s.items[id],{y:1,half:[.14,.05,.09],fixed:100})
      devices[role]=id
    }
    installConsoleRig(s,'study',{devices,sourcePart:'voltmeter',screenPart:'screen'})
  }),
  'bench-use':one('bench-use',{tool:'t92',target:'t91',hand:'right'},1.5,({s,p})=>{
    // Seat a held nail in a fixed board within reach of the right hand.
    for(const [id,benchKind] of [['t91','wood'],['t92','nail']])
      s.items[id]={benchKind,x:p.x+.28,y:1.04,z:p.z+.24,vx:0,vy:0,vz:0,kg:.5,half:[.03,.03,.03],fixed:100}
    p.held='t92'
  }),
  lie:scene(4.5,[act('sitdown'),act('lie'),act('getup')]),
  catch:one('catch',{target:'ball',amount:1},1.7,({s})=>mark(s,'ball',.24,1.25,.85,{vz:2.8,vy:1.6})),
  approach:one('approach',{target:'center'},2.3),
  look:one('look',{target:'piano'}),
  turn:one('turn',{amount:180},2.2),
  tilt:one('tilt',{amount:55}),
  walk:one('walk',{amount:1.8},2.2),
  'walk-back':one('walk',{amount:-1.2},1.9),
  'change-course':scene(3.8,[act('walk',{amount:2}),act('sidestep',{amount:.6}),act('walk',{amount:-1})]),
  sidestep:one('sidestep',{amount:1.2},1.9),
  jump:one('jump',{how:'high'},2.2),
  crouch:scene(2,[act('crouch',{amount:.56}),act('stand')]),
  raise:one('raise',{target:'left',amount:1.96},2),
  salute:one('salute',{target:'left'}),
  wave:one('wave',{target:'right'}),
  take:one('take',{target:'ball',hand:'left'},2.4,propAt('ball')),
  drop:one('drop',{},2.5,({p})=>{p.held='ball'}),
  place:one('place',{target:'floor'},2.5,({p})=>{p.held='apple'}),
  throw:one('throw',{amount:5},2,({p})=>{p.held='ball'}),
  push:one('push',{target:'cube'},2.7,propAt('cube',.26,1.34)),
  give:scene(3,({other})=>[act('give',{target:other})],c=>{paired(c);c.p.held='apple'}),
  accept:scene(3,({other})=>[act('accept',{target:other})],c=>{paired(c);c.q.held='apple';c.q.offer=c.name;
    const a={x:0,y:1.12,z:1.56};Object.assign(c.s.items.apple,a);Object.assign(c.q.hand,a)}),
  stow:one('stow',{target:'pocket'},1.6,({p})=>{p.held='apple'}),
  retrieve:one('retrieve',{target:'pocket'},1.6,({p})=>{p.pocket='apple'}),
  swap:one('swap',{},1.6,({p})=>{p.held='apple';p.heldLeft='orange'}),
  draw:one('draw',{target:'board',points:path},3,boardAt('pen')),
  'draw-fast':one('draw',{target:'board',points:path},3,c=>{boardAt('pen')(c);c.s.minds[c.name].pace=20}),
  erase:one('erase',{target:'board',points:path},3,boardAt('eraser')),
  spray:one('spray',{target:'floor'},1.7,({p})=>{p.held='spray'}),
  pose:one('pose',{joint:'rightHip',amount:100},2.1),
  gaze:one('gaze',{target:'center',amount:35}),
  sit:one('sit',{target:'bench'},2.3,({p})=>set(p,-3,-.835,PI)),
  stand:scene(2.9,[act('sit',{target:'bench'}),act('stand')],({p})=>set(p,-3,-.835,PI)),
  wipe:one('wipe',{target:'board'},4,boardAt('eraser')),
  search:one('search',{target:'ball'},3.2),
  hold:one('hold',{amount:.6}),
  rest:scene(2.2,[act('pose',{joint:'leftElbow',amount:115}),act('rest')]),
  build:one('build',{target:'block',amount:3},1.1,({s,p})=>{s.creative=true;set(p,3.45,2.35)}),
  move:one('move',{keys:score},2.4),
  posture:one('posture',{posture:{weight:.6,lean:.25,relax:.6}}),
  muscle:one('muscle',{cmd:'tense',muscle:'biceps',side:'both',level:.3,seconds:.6}),
  station:one('station',{target:'piano'},2.2,spot('piano')),
  hang:one('hang',{text:'Movement study'},2.4,({s,p})=>{set(p,0,-3.36);s.lines.push(line.slice())}),
  blueprint:one('blueprint',{cells:[[5,0,5,'#228833']]},3.3,({p})=>set(p,-3.1,1.1,PI)),
  lay:one('lay',{},3.8,({s,p,name})=>{
    set(p,-3.1,1.6,PI);s.plot={by:name,name:'Study',cells:[[5,0,5,'#228833']],done:0,helpers:[name]}
  }),
  ship:one('ship',{},2.6,({s,name})=>{s.plot={by:name,name:'Study',cells:[[5,0,5,'#228833']],done:1,helpers:[name]}}),
  perform:one('perform',{notes:[[0,60,.23],[.2,63,.23],[.4,67,.23]],quiet:true},2.6,({s,p})=>Object.assign(p,pianoReady(s))),
  dance:one('dance',{moves:[{move:'step left',tenths:6},{move:'turn right',tenths:8},{move:'clap',tenths:7}]},2.7),
  emote:one('emote',{target:'happy',amount:2},2.5),
  'contact-stance':scene(1.2,({other})=>[act('contact-stance',{to:other,mode:'yield',tension:0})],facing),
  'resident-push':scene(2.6,({other})=>[act('resident-push',{to:other,part:'torso',direction:'away',strength:.6})],yielding),
  'resident-guide':scene(3.9,({other})=>[act('resident-guide',{to:other,part:'head',angle:24,secondary:-8})],yielding),
  'resident-lift':scene(3.4,({other})=>[act('resident-lift',{to:other})],yielding),
  'resident-down':scene(7,({other})=>[act('resident-lift',{to:other}),act('resident-down',{to:other})],yielding),
  highfive:scene(2.5,({other})=>[act('highfive',{target:other})],c=>{paired(c);enqueue(c.s,c.other,[act('highfive',{target:c.name})])}),
  plant:one('plant',{amount:1,target:'tomato'},3,spot('garden')),
  water:one('water',{amount:1},3,c=>{spot('garden')(c);c.s.garden[0]={seed:'tomato',grown:.5,water:.1}}),
  harvest:one('harvest',{amount:1},3,c=>{spot('garden')(c);c.s.garden[0]={seed:'tomato',grown:1,water:1}}),
  shoot:one('shoot',{throw:{power:52,arc:59,aim:0}},3,({p})=>{Object.assign(p,stations.hoop[0]);p.held='ball'}),
  mark:one('mark',{amount:5},2,({p,q})=>{Object.assign(p,stations.game[0]);Object.assign(q,stations.game[1]);q.away=false}),
  lights:one('lights',{target:'day'},2,spot('lamp')),
  stargaze:one('stargaze',{target:'moon',amount:3},3.4,spot('telescope')),
  write:one('write',{text:'Movement study'},3.9),
  nap:scene(7,[act('sit',{target:'bench'}),act('nap',{amount:5})],({p})=>set(p,-3,-.835,PI)),
  eat:one('eat',{},4,({p})=>{p.held='apple'}),
  weather:one('weather',{target:'clear'},2.6,spot('telescope')),
  hair:one('hair',{choice:'same'},2.5,spot('wardrobe')),
  arena:one('arena',{command:'status'},1.1),
  phone:one('phone',{script:'help'},1.5,({s,p,name})=>{
    const d=s.phones[name];d.pocket=null;p.held=d.id;s.items[d.id]={x:p.x,y:1,z:p.z}
  }),
  garage:one('garage',{kind:'pickup',x:6,z:-28},1.1),
  road:one('road',{kind:'circuit'},1.1),
  editor:one('editor',{cmd:{op:'preview',name:'study',source:'box 0 0 1 1 1'}},1.1),
  material:one('material',{recipe:'help'},1.1),
  control:one('control',{thing:'trial',part:'lever',value:1},1.1),
  animal:one('animal',{animal:'Milo',action:'pet'},2.5,({p})=>set(p,8.9,6)),
  go:one('go',{to:{x:0,z:.3},near:.12},2.4),
  'go-run':one('go',{how:'run',to:{x:0,z:-2},near:.12},2.8),
  'go-fly':one('go',{how:'fly',to:{x:2,z:30},height:2},4,({p})=>set(p,1,27)),
  'go-teleport':one('go',{how:'teleport',to:'field'},1.8),
  follow:scene(3.2,({other})=>[act('follow',{to:other,seconds:2.2})],c=>{paired(c);enqueue(c.s,c.other,[act('walk',{amount:-2})])}),
  circle:scene(2.5,({other})=>[act('circle',{to:other,times:.2,radius:.9})],paired),
  point:one('point',{to:{x:0,z:1},seconds:1}),
  body:one('body',{frames:[{time:.42,joints:{rightShoulder:52,rightElbow:34},crouch:.2},{time:.6,turn:45,side:.18}]},2.1),
  greet:scene(3,({other})=>[act('greet',{kind:'handshake',to:other})],c=>{paired(c);enqueue(c.s,c.other,[act('greet',{kind:'handshake',to:c.name})])}),
  kick:one('kick',{to:{x:0,z:28},power:35},2.6,({s,p})=>{set(p,0,31);mark(s,'football',0,.1,30.4)}),
  dribble:one('dribble',{to:{x:0,z:28},seconds:1.3},2.8,({s,p})=>{set(p,0,31);mark(s,'football',0,.1,30.4)}),
  guard:one('guard',{to:{x:0,z:30},seconds:1.2},2.1,({p})=>set(p,0,31)),
  toss:one('toss',{to:{x:0,z:1},power:35},2.1,({p})=>{p.held='ball'}),
  blocks:one('blocks',{list:[[4,0,61,'wood']]},2.2,({p})=>set(p,2,31.15)),
  collect:one('collect',{id:'p1'},1.7,spot('fabricator')),
  operate:one('operate',{machine:'printer',cmd:{op:'status'}},.5,spot('fabricator')),
  assemble:one('assemble',{id:'indicator'},.5),
  press:one('press',{at:[4,0,61]},2.2,({s,p})=>{set(p,2.25,31.2);place(s,4,0,61,'lever')}),
  make:one('make',{thing:make('Study')},3.7),
  drink:scene(3,({s})=>[act('drink',{id:s.things[0].id})],({s,p})=>{
    set(p,11.5,4,-PI/2)
    god(s,{}).thing('spawn','fountain',{x:8.4,z:4}).on=true
  }),
  fire:one('fire',{id:'trialtool',to:{x:0,z:1}},2.1,({s,p})=>{
    s.things.push({...make('Study light'),id:'trialtool',done:1,does:['light']})
    s.items.trialtool={x:0,y:1,z:1.8};p.held='trialtool'
  }),
  ride:one('ride',{id:'trialcart'},2,drive),
  drive:scene(5,[act('ride',{id:'trialcart'}),act('drive',{to:{x:2,z:22}})],drive),
  off:scene(2.6,[act('ride',{id:'trialcart'}),act('off')],drive),
  'car-drive':scene(16,({s})=>[act('ride',{id:s.things[0].id}),act('drive',{to:{x:0,z:38},kmh:18}),act('off')],car),
  lean:one('lean',{amount:.5},1.7),
  climb:one('climb',{},3.2,({s,p})=>{
    const [x,z]=[4,62];for(let y=0;y<6;y++)put(s,x,y,z,['ladder',0,0,0])
    for(let y=0;y<6;y++)for(let r=1;r<=3;r++)put(s,x,y,z-r,['wood',0,0,0])
    const q=middle(x,0,z);set(p,q.x,q.z)
  }),
  sitdown:one('sitdown',{},1.8),
  getup:scene(2.3,[act('sitdown'),act('getup')]),
  face:one('face',{to:'piano',seconds:1}),
  handover:scene(3,({other})=>[act('give',{target:other}),act('handover',{to:other,seconds:.65})],c=>{paired(c);c.p.held='apple'}),
  forms:one('forms',{list:[{shape:'box',x:2,y:.35,z:30,w:.5,h:.7,d:.5,color:'tan',mat:'wood'}]},2.7,({p})=>set(p,2,31.1)),
  unform:scene(2.8,[act('forms',{list:[{shape:'box',x:2,y:.35,z:30,w:.5,h:.7,d:.5,color:'tan',mat:'wood'}]})],({p})=>set(p,2,31.1),{
    step(c){if(!c.removing&&c.s.forms.length){c.removing=true;enqueue(c.s,c.name,[act('unform',{ids:[c.s.forms[0].id]})])}}
  }),
  label:one('label',{at:[4,0,61],text:'study'},2.1,({s,p})=>{set(p,2.25,31.2);place(s,4,0,61,'sign')}),
  store:one('store',{what:'wood',count:1},2.1,c=>{spot('chest')(c);c.p.bag={wood:2}}),
  fetch:one('fetch',{what:'wood',count:1},2.1,c=>{spot('chest')(c);storeAt(c.s,'egg').blocks.wood=2}),
  examine:one('examine',{name:'ball',to:'ball'},2.9,({p})=>{p.held='ball'}),
  cook:one('cook',{put:['apple'],dish:'Stewed apple',seconds:5},7.5,spot('kitchen')),
  type:one('type',{text:'Study text.',seconds:1.4},2.5,spot('computer')),
  scope:one('scope',{az:32,alt:30,fov:8,seconds:1},3.2,spot('telescope')),
  'carry-cube':scene(5.4,[act('take',{target:'cube'}),act('walk',{amount:1.1}),act('drop')],propAt('cube',.26,1.43)),
  'fall-rise':scene(4,[],undefined,{step(c){
    if(!c.impulse){c.impulse=applyImpulse(c.s,c.name,{x:190,z:-6})}
    if(!c.rising&&c.s.time>1.6&&c.p.fall?.phase==='down'){c.rising=true;enqueue(c.s,c.name,[act('getup')])}
  }}),
  'take-distant':one('take',{target:'ball'},.5,propAt('ball',.125,-.55)),
  'draw-too-high':one('draw',{target:'board',points:[[.54,0],[.58,.2]]},3,boardAt('pen')),
  'walk-steps':one('go',{to:{x:12.45,z:4.2},near:.12},4.4,({s,p})=>{
    set(p,12.45,7.4);put(s,24,0,11,['stone',0,0,0]);put(s,24,0,10,['stone',0,0,0])
  }),
  'hold-distant':scene(1.1,[],({stage,name})=>stage.hold(name,'right',[2.1,1.95,1.1])),
  'hold-behind':scene(1.1,[],({stage,name})=>stage.hold(name,'left',[-.24,1.46,2.65])),
  'stop-walk':one('walk',{amount:4.2},2.1,undefined,{cancelAt:.61}),
  'stop-arm':one('raise',{target:'right',amount:1.95},1.7,undefined,{cancelAt:.29}),
  'stop-step-turn':one('turn',{amount:-165},1.7,undefined,{cancelAt:.31})
}

for(const name of danceMoves)humanCases['dance/' + name]=one('dance',{moves:[{move:name,tenths:9}]},1.55)
for(const kind of greetings)humanCases['greet/' + kind]=scene(4.5,({other})=>[act('greet',{kind,to:other,pats:2,seconds:2.2})],c=>{
  paired(c);enqueue(c.s,c.other,[act('greet',{kind,to:c.name,seconds:2.2})])
})
for(const [game,move,reach] of [['boxing','jab',.79],['fencing','thrust',1.23],['wrestling','push',.77],['duel','hold',3]]){
  humanCases['arena/' + game]=scene(2.2,[act('arena',{command:game==='duel'?'shoot 8 10 0':'status'})],
    ({s,q,name})=>{
      q.away=false
      const arena=arenaFixture(s,engine,game,name==='Nia'?null:move,reach,'open')
      if(name==='Nia'&&game!=='duel'){
        arena(0,'plan orthodox '+reach+' open 70 hold,hold,hold')
        arena(1,'plan orthodox '+reach+' high 70 hold,'+move+',hold')
      }
    })
}
for(const [cmd,params] of Object.entries({
  try:{keys:score},play:{name:'study'},edit:{name:'study',changes:[{t:.6,values:{rightShoulder:58}}]},
  routine:{routine:[{name:'study',keys:score}]},keep:{name:'saved study'},teach:{name:'study'},learn:{name:'study'},
  review:{}
}))humanCases['move/' + cmd]=scene(3.8,({name,other})=>[act('move',{cmd,...params,...(cmd==='teach'?{to:other}:cmd==='learn'?{by:other}:{})})],c=>{
  if(['play','edit','teach','learn'].includes(cmd))c.s.moves.push({name:'study',by:cmd==='learn'?c.other:c.name,keys:score})
  if(cmd==='learn')c.s.moveLessons.push({name:'study',by:c.other,to:c.name,keys:score})
  if(['keep','review'].includes(cmd))enqueue(c.s,c.name,[act('move',{name:'study',keys:[key(.4,{headYaw:8}),key(.8,{headYaw:0})]})])
})

export function runHumanCase(key,{name='Leo',speed=1,seed=1,onFrame=()=>{},cancelAt,seconds}={}){
  if(!Object.hasOwn(humanCases,key)||!sides.includes(name)||!(speed>0))throw Error('Invalid human case')
  const spec=humanCases[key],s=createWorld(),other=sides.find(side=>side!==name),p=s.people[name],q=s.people[other]
  const rng=seedNoise(seed),stage=createStage(s)
  s.settings={...s.settings,speed};s.rng=seed>>>0
  s.people.You.away=true;q.away=true
  set(p,rng()*.08,2+rng()*.08,rng()*.1);set(q,-3,4)
  const context={s,p,q,stage,name,other}
  spec.setup?.(context)
  snapPose(s,name);snapPose(s,other)
  const actions=typeof spec.actions==='function'?spec.actions(context):spec.actions
  if(actions.length)enqueue(s,name,actions)
  const cancel=cancelAt??spec.cancelAt,duration=seconds??spec.seconds,start=s.time
  const seen=new Set(),receipts=[]
  let index=0,sample=0,last,cancelled=false
  const frame=(dt,display)=>{
    const result=s.minds[name].result
    if(result&&result!==last){receipts.push(result);seen.add(result.op);last=result}
    if(p.action?.op)seen.add(p.action.op)
    onFrame({key,name,s,p,index:index++,sample,time:s.time-start,dt,display})
  }
  frame(0,true)
  while(s.time-start<duration-1e-8){
    sample++
    let remaining=Math.min(.015*speed,duration-(s.time-start))
    while(remaining>1e-8){
      if(!cancelled&&Number.isFinite(cancel)&&s.time-start+1e-8>=cancel){
        halt(s,name)
        cancelled=true
      }
      spec.step?.(context)
      const dt=Math.min(remaining,1/60)
      remaining-=dt
      tick(s,dt)
      frame(dt,remaining<=1e-8)
    }
  }
  return {...context,seen,receipts,frames:index,samples:sample,cancelled}
}

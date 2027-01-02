// Run directly with Node. The bundled parser avoids downloads and evaluating scanned code.
import assert from 'node:assert/strict'
import {readFileSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {createRequire} from 'node:module'
import {spawnSync} from 'node:child_process'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {next} from '../web/agenda.js'
import {between} from '../web/remote.js'
import {createFace} from '../web/face.js'
import * as T from '../web/vendor/three.module.min.js'

if(!process.execArgv.includes('--expose-internals')){
  const child=spawnSync(process.execPath,['--expose-internals',fileURLToPath(import.meta.url)],{stdio:'inherit'})
  process.exit(child.status??1)
}
const require=createRequire(import.meta.url)
const {parse}=require('internal/deps/acorn/acorn/dist/acorn')
const {fullAncestor}=require('internal/deps/acorn/acorn-walk/dist/walk')
const web=file=>new URL('../web/'+file,import.meta.url)
const line=(stem,re)=>{
  const file=stem+'.js',i=readFileSync(web(file),'utf8').split('\n').findIndex(l=>re.test(l))
  return 'egg/web/'+file+':'+(i+1||1)
}
const issues=new Set()
let passed=0
async function test(name,fn){
  try{await fn();passed++}catch(e){issues.add(name+' '+e.message.split('\n')[0])}
}

// Bounded, local data and control flow. File-local aliases and helper returns
// are followed. Reflection, dynamic dispatch and cross-file calls need review.
function scan(src,file='fixture'){
  const tree=parse(src,{ecmaVersion:'latest',sourceType:'module',locations:true})
  const text=n=>n?src.slice(n.start,n.end):''
  const fn=n=>/Function/.test(n.type)
  const name=n=>n?.name??n?.property?.name??n?.value
  const report=(n,path)=>out.set(n.loc.start.line,file+':'+n.loc.start.line+' '+path)
  const out=new Map(),scopes=new Map(),sinks=new Map(),nodes=[]
  const binding=(scope,key,value)=>{
    if(!scopes.has(scope))scopes.set(scope,new Map())
    scopes.get(scope).set(key,value)
  }
  const objects={},refs=new Map(),returnScopes=new Map()
  fullAncestor(tree,(n,_,stack)=>{
    const a=stack.slice(0,-1),scope=a.findLast(fn)||tree
    const block=a.findLast(p=>p.type==='BlockStatement'||fn(p))||tree
    if(n.type==='Identifier'&&a.at(-1)?.id!==n){
      if(!refs.has(n.name))refs.set(n.name,[])
      refs.get(n.name).push([n,a])
    }
    if(n.type==='VariableDeclarator'&&n.id.name&&n.init){
      binding(a.at(-1)?.kind==='var'?scope:block,n.id.name,n.init)
      if(n.init.type==='ObjectExpression')objects[n.id.name]=n.init
    }
    if(n.type==='AssignmentExpression'&&n.left.type==='Identifier'&&n.operator==='=')
      binding(a.findLast(p=>scopes.get(p)?.has(n.left.name))||scope,n.left.name,n.right)
    if(n.type==='FunctionDeclaration')binding(block,n.id.name,n)
    if(n.type==='ReturnStatement'&&n.argument){
      ;(scope.returns??=[]).push(n.argument)
      returnScopes.set(n.argument,a)
    }
    if(['CallExpression','AssignmentExpression','Property','VariableDeclarator'].includes(n.type))nodes.push([n,a])
  })
  const find=(a,key)=>a.map(s=>scopes.get(s)?.get(key)).findLast(Boolean)
  const children=n=>Object.values(n).flat().filter(v=>v?.type)
  function fromWords(n,a,seen=new Set()){
    if(!n||seen.has(n)||seen.size>20||fn(n)||n.type==='Literal')return false
    seen.add(n)
    if(/^(text|words|msg|message|caption|feeling|idea|say|speech|reply)$/i.test(name(n)))return true
    if(n.type==='Identifier')return fromWords(find(a,n.name),a,seen)
    if(n.type==='MemberExpression')return fromWords(n.object,a,seen)||(n.computed&&fromWords(n.property,a,seen))
    return children(n).some(c=>fromWords(c,a,seen))
  }
  const cause=(n,a,seen=new Set())=>{
    if(!n||fn(n)||seen.has(n)||seen.size>90)return ''
    seen.add(n)
    const raw=text(n),key=name(n)
    if(n.type==='Identifier'){
      if(/^(dt|elapsed|elapsedMs|ticks|time|timer|secondsSince)$/.test(key))return 'timer'
      if(/^(random|pick)$/.test(key))return 'random'
      const x=find(a,key)
      if(x&&!fn(x)){
        const via=cause(x,a,seen)
        if(via)return via+' -> '+key
      }
    }
    if(n.type==='MemberExpression'){
      if(/^(time|elapsed|elapsedMs|ticks)$/.test(key)||/^(clock|info)\.(t|dt)$/.test(raw))return 'timer'
      if(raw==='Math.random')return 'random'
      return cause(n.object,a,seen)||(n.computed?cause(n.property,a,seen):'')
    }
    if(n.type==='CallExpression'){
      const k=name(n.callee)
      if(/^(random|pick|choice|randomInt)$/.test(k))return 'random'
      if(/^(now|setInterval|setTimeout)$/.test(k))return 'timer'
      if(/^(test|match|includes|startsWith|endsWith|search|indexOf)$/.test(k)&&fromWords(n,a))return 'keyword'
      const helper=find(a,k)
      if(helper&&fn(helper)){
        if(n.arguments.some(x=>fromWords(x,a))&&/\.(test|match|includes|startsWith|endsWith)\(/.test(text(helper.body))&&text(helper.body).length<240)return 'keyword -> '+k
        for(const val of helper.returns||[helper.body]){
          if(val.type==='BlockStatement')continue
          const via=cause(val,returnScopes.get(val)||[...a,helper],seen)
          if(via)return via+' -> '+k
        }
      }
    }
    if(n.type==='Property')return name(n.key)==='at'?'':cause(n.value,a,seen)
    for(const c of children(n)){
      const via=cause(c,a,seen)
      if(via)return via
    }
    return ''
  }
  // A loaded worker may be paused. In that case ready() is false and demo() must still be false.
  function loaded(n,a,paused){
    const raw=text(n).replace(/\s/g,'')
    if(raw==='model.ready'||raw==='a.mine'||raw==='m.doing.mine'||raw==='m.doing?.mine')return true
    if(raw==='demo()')return false
    if(raw==='paused')return paused
    if(raw==='ready()')return !paused
    if(n.type==='Identifier'&&text(find(a,n.name))==='!demo()')return true
    if(n.type==='UnaryExpression'&&n.operator==='!'){
      const x=loaded(n.argument,a,paused)
      return x===undefined?x:!x
    }
    if(n.type==='LogicalExpression'){
      const l=loaded(n.left,a,paused),r=loaded(n.right,a,paused)
      if(n.operator==='&&')return l===false||r===false?false:l&&r
      if(n.operator==='||')return l===true||r===true?true:l===false?r:undefined
    }
  }
  const exits=n=>n.type==='ReturnStatement'||(n.type==='BlockStatement'&&n.body.at(-1)?.type==='ReturnStatement')
  const controls=(n,a)=>{
    let path=''
    for(const [i,p] of a.entries()){
      const sub=a[i+1]||n
      if(p.type==='BlockStatement'){
        for(const prev of p.body){
          if(prev.start>=sub.start)break
          if(prev.type==='IfStatement'&&exits(prev.consequent)&&loaded(prev.test,a,false)===true&&loaded(prev.test,a,true)===true)return null
        }
      }
      if(p.type==='CallExpression'&&/^set(Timeout|Interval)$/.test(name(p.callee)))path='timer'
      if(p.type==='IfStatement'||p.type==='ConditionalExpression'||p.type==='LogicalExpression'&&sub===p.right){
        const cond=p.test||p.left
        if(cond===sub)continue
        const yes=sub===p.consequent||p.operator==='&&'
        if([true,false].every(pause=>loaded(cond,a,pause)===!yes))return null
        path=cause(cond,a)||path
      }
    }
    return path
  }
  const overridden=new Set(objects.own?.properties.map(p=>name(p.key)))
  const demoOnly=new Set(objects.policies?.properties.filter(p=>overridden.has(name(p.key))).map(p=>p.value))
  // Only exclude a helper if every reference is a direct call guarded by demo(),
  // including the call from autopilot. A leaked alias must reopen the audit.
  for(const key of ['autopilot','fromLibrary','demoGoal']){
    const uses=refs.get(key)
    if(!uses?.length)continue
    const helper=find(uses[0][1],key)
    if(helper?.type==='FunctionDeclaration'&&uses.every(([n,a])=>{
      const call=a.at(-1)
      return call?.callee===n&&call.type==='CallExpression'&&find(a,key)===helper&&
        (a.some(x=>demoOnly.has(x))||controls(call,a.slice(0,-1))===null)
    }))demoOnly.add(helper)
  }
  const relevant=nodes.filter(([n,a])=>!a.some(x=>demoOnly.has(x))&&controls(n,a)!==null)
  const sinkNames=/^(say|speak|tell|reply|caption|enqueue|start|gesture|emote|smile|shape|setFeeling|setEmotion|act|order)$/
  function sink(n,a){
    if(n.type==='CallExpression'){
      let k=name(n.callee)
      const alias=find(a,k)
      if(alias?.type==='Identifier')k=alias.name
      if(k==='say'&&/\.(?:heard|log)\.push\(/.test(text(alias)))return
      if(k==='act'&&n.arguments.length>1&&alias?.params?.at(-1)?.name==='dt')return
      if(k==='speak'&&text(n.arguments[0])==='s.caption')return
      if(sinkNames.test(k))return k
      return sinks.get(alias)
    }
    if(n.type==='AssignmentExpression'){
      const lhs=text(n.left)
      if(lhs.endsWith('.speaking')&&(n.right.value===false||lhs.includes('next.who')))return
      if(/(?:^|\.)(?:feeling|emotion|gesture|expression|smile|mouthSmile\w*|action|speaking|say|face|gaze)$/.test(lhs)||/^(?:mouth\.scale|head\.rotation|eye\w*\.rotation|(?:p\.)?face\.v)\./.test(lhs))return lhs
      if(/^data\.(pick|style|styles|seed|sit|piece|open)$/.test(lhs))return lhs
      if(lhs==='m.doing.seconds')return 'interrupt rest'
    }
  }
  // Include calls to wrappers such as emit(line) { tell(name,line) }.
  for(const [n,a] of relevant){
    const k=sink(n,a),owner=a.findLast(fn)
    if(k&&owner&&(owner.body===n||owner.body.body?.length===1&&owner.body.body[0].expression===n))sinks.set(owner,k)
  }
  for(const [n,a] of relevant){
    const val=n.type==='Property'?n.value:n.init
    if(n.type==='Property'&&name(n.key)==='sit'&&controls(n,a)==='keyword')report(n,'keyword -> sit')
    if(n.type==='VariableDeclarator'&&n.id.name==='shut'&&cause(n.init,a)&&!text(a.findLast(fn)).includes('.blink'))report(n,'timer -> blink without override')
    if(n.type==='AssignmentExpression'&&text(n.left)==='torso.scale.x'&&cause(n.right,a)&&!text(a.findLast(fn)).includes('.breath'))report(n,'timer -> breathing without override')
    if(n.type==='CallExpression'&&name(n.callee)==='createLife'&&!n.arguments[1]?.properties?.some(p=>name(p.key)==='demo'))
      report(n,'missing loaded-model demo gate')
    if(name(n.key||n.id)==='demo'&&val&&fn(val)&&[true,false].some(p=>loaded(val.body,a,p)!==false))
      report(n,'loaded or paused -> demo gate')
    const k=sink(n,a)
    if(!k)continue
    const args=n.arguments||[n.right],target=args.at(-1),key=args[0]?.value
    // Reflexes: blink, breath, balance and soft tissue. Mouth shapes require sound.
    if(k==='shape'&&(/^eyeBlink(Left|Right)$/.test(key)||/^viseme_/.test(key)&&/\bmouth\b/.test(text(target))))continue
    // Caption expiry schedules display only. Still audit the words, tone and call guards.
    const row=k==='speak'&&args[0]?.type==='Identifier'&&find(a,args[0].name)
    const inputs=row?.type==='ObjectExpression'&&row.properties.some(p=>name(p.key)==='text')
      ?[...row.properties.filter(p=>p.computed||name(p.key)!=='until'),...args.slice(1)]:args
    let why=inputs.map(x=>cause(x,a)).find(Boolean)||controls(n,a)
    if(!why&&['say','speak','tell','reply','caption','smile','setFeeling','setEmotion'].includes(k)&&args.some(x=>x.type==='Literal'&&typeof x.value==='string'&&x.value))why='scripted'
    if(!why&&/(\.feeling|\.emotion|\.smile|\.mouthSmile\w*|\.gesture)$/.test(k)&&target.type==='Literal'&&target.value)why='scripted'
    if(!why&&k==='shape'&&/^mouthSmile/.test(key)&&target.value>0)why='scripted'
    if(why)report(n,why+' -> '+k)
  }
  return [...out.values()]
}

await test('scanner controls',()=>{
  const demo='function demoGoal(){data.pick=Math.random()} function autopilot(){return demoGoal()} if(demo())autopilot();'
  assert.deepEqual(scan(demo),[])
  for(const leak of ['demoGoal()', 'if(!ready())autopilot()', 'const alias=demoGoal;alias()'])
    assert(scan(demo+leak).some(row=>row.includes('random -> data.pick')),leak+' bypass missed')
  const sibling='{const job={idea:text}; const size=text}'
  assert.deepEqual(scan('{const job=result.job; if(["hand"].includes(job.size)) act(job)}'+sibling),[])
  assert(scan('{const job=result.job; if(["wave"].includes(job.idea)) act(job)}'+sibling).some(x=>x.includes('keyword')))
  assert(scan('function choose(){const q=Math.random(); return q} speak(choose())').some(x=>x.includes('random')))
  const caption='const at=s.time,row={text,at,until:at+2};'
  assert.deepEqual(scan(caption+'speak?.(row,by.tone)'),[])
  assert(scan(caption+'if(at>2)speak?.(row,by.tone)').some(x=>x.includes('timer')))
  assert(scan('const row={text:s.time>2?a:b,until:s.time+2};speak(row)').some(x=>x.includes('timer')))
  for(const [rule,code] of [
    ['random','const r=Math.random; const line=()=>r()<.5?"hi":"bye"; speak(line())'],
    ['keyword','const happy=t=>/happy/.test(t); const messageCopy=text; const b=happy(messageCopy); if(b) body.shape("mouthSmileLeft",1)'],
    ['timer','function move(){enqueue(s,n,[{op:"dance"}])} setTimeout(()=>move(),200)'],
    ['scripted','m.feeling="cheerful"'],
    ['demo','const cfg={demo:()=>!ready()&&model.demo}'],
    ['timer','const e=info.t+1; if(e>12) p.gesture={right:{}}'],
    ['scripted','if(order)reply("Delighted!")']
  ])assert(scan(code).some(row=>row.includes(rule)),rule+' injection missed')
  assert.deepEqual(scan('const cfg={demo:()=>!model.ready&&model.demo};if(!model.ready)tell(n,pick(lines));if(demo())p.feeling="joy";if(order)enqueue(s,n,order.steps);m.feeling=r.feeling;body.shape("mouthSmileLeft",p.face.v.mouthSmileLeft);body.shape("eyeBlinkLeft",Math.sin(info.t));body.shape("viseme_aa",info.mouth.shapes.viseme_aa);soft.position.y+=dt*speed;pelvis.position.y+=breath(dt)'),[])
})
for(const stem of 'worker agenda life agent goals activities engine scene express face motion soft open orders attention cues mind senses touch workbench workshop'.split(' ')){
  const url=web(stem+'.js'),file='egg/web/'+stem+'.js'
  if(!existsSync(url)){issues.add(file+':1 missing module');continue}
  for(const issue of scan(readFileSync(url,'utf8'),file))issues.add(issue)
}
const audit=spawnSync(process.platform==='win32'?'py':'python3',[
  ...(process.platform==='win32'?['-3.11']:[]),'-B',fileURLToPath(new URL('./freedom.py',import.meta.url)),'--audit'
],{stdio:'inherit'})
if(audit.status===null)issues.add('Python audit unavailable '+audit.error)


function rig(brain){
  const s=createWorld(),spoken=[],calls=[],model={ready:true,demo:true,room:48000}
  s.time=65
  s.settings={auto:true,manner:'ask'}
  for(const [name,m] of Object.entries(s.minds))m.initiative=name==='Leo'
  const life=createLife(s,{model:()=>model,ready:()=>true,demo:()=>!model.ready&&model.demo,
    brain:(kind,c)=>{calls.push([kind,c]);return brain(kind,c)},picture:()=>null,eyes:()=>null,
    engaged:()=>false,changed(){},random:()=>.2,speak:c=>{spoken.push(c.text);return {timeline:{seconds:1,words:[0]}}}})
  async function step(count=40){
    for(let i=0;i<count;i++){tick(s,.05);life.step();await null;await null}
  }
  return {s,life,step,spoken,calls}
}
for(const say of ['', 'I can hear the rain.'])await test('egg/web/life.js loaded choice',async()=>{
  const choices=[]
  const {s,step,spoken}=rig(async(kind,c)=>{
    if(kind==='choose')choices.push(c)
    return {do:'nothing',minutes:2,feeling:'curious',say}
  })
  await step()
  assert(choices.some(c=>c.agency===2&&!c.muted&&!c.quiet&&c.options.includes('nothing')),'no non-quiet choice with inactivity')
  assert.equal(s.minds.Leo.feeling,'curious')
  assert.equal(s.minds.Leo.doing?.kind,'rest')
  assert.deepEqual(spoken,say?[say]:[])
})
await test(line('life',/function converse/),async()=>{
  const {s,life,step,spoken,calls}=rig(async()=>({say:''}))
  s.settings.auto=false
  life.converse('Leo','Room','Hello.')
  await step()
  assert.deepEqual(calls.map(([kind])=>kind),['reply'])
  assert(!s.minds.Leo.error&&!s.chat.length&&!spoken.length,'reply -> silence overwritten or rejected')
})
await test(line('life',/function hear\(/),async()=>{
  const {s,life,step,calls}=rig(async()=>{throw Error('offline failure')})
  s.settings.auto=false
  life.hear('Leo','Room','Please draw a tree','Leo')
  await step()
  assert.deepEqual(calls.map(([kind,c])=>[kind,c.source,c.must]),[['hear','host',false]])
  assert.match(s.minds.Leo.error,/offline failure/)
  assert(!s.minds.Leo.doing&&!s.minds.Leo.tasks.length,'failed Ask -> unchosen order')
})
await test(line('life',/function selection/),async()=>{
  const {s,step}=rig(async()=>({do:'nothing',minutes:2,idea:'I do not want to sit on a bench.',say:''}))
  await step(8)
  assert.equal(s.minds.Leo.doing?.kind,'rest')
  assert.equal(s.minds.Leo.doing.posture,'keep')
  assert(!s.minds.Leo.doing.sit,'negated keyword -> sit while choosing nothing')
})
await test(line('life',/function pair\(/),async()=>{
  const {s,step,calls}=rig(async kind=>kind==='choose'?{do:'talk',with:'Nia',say:''}:{answer:'no',say:''})
  await step()
  assert(calls.some(([kind,c])=>kind==='asked'&&c.name==='Nia'&&c.pair&&c.source==='peer'),'no invitation offered')
  assert(!s.minds.Nia.doing&&!s.minds.Leo.doing&&!s.minds.Leo.pair,'joint activity without consent')
})
await test(line('agenda',/target:over\.who/),()=>{
  const {s}=rig(async()=>({say:''}))
  s.minds.Leo.doing={mine:true,kind:'game',played:true,at:s.time}
  Object.assign(s.game,{over:s.time,cells:['Leo','Leo','Leo','','','','','','']})
  const reaction=next(s,'Leo')?.act?.find(a=>a.op==='emote')
  assert.equal(s.minds.Leo.doing.told,'Leo won')
  assert(!reaction,'winner -> scripted '+reaction?.target)
})
await test('egg/web/remote.js interpolation',()=>{
  const snapshot=v=>({time:v,people:{Leo:{x:0,y:0,z:0,face:{v:{mouthSmileLeft:v,mouthSmileRight:0},blink:false,head:{turn:v}},motor:{right:{x:v}}}}})
  const a=snapshot(0),b=snapshot(1)
  for(const t of [0,.25,.5,1])assert.deepEqual(between(a,b,t).people,snapshot(t).people)
  assert.deepEqual(a,snapshot(0));assert.deepEqual(b,snapshot(1))
})

const dt=1/60,blink=/^eyeBlink(Left|Right)$/
const express=existsSync(web('express.js'))?await import(web('express.js')):null
// Only GLB metadata is needed. Recreate the bone hierarchy and spy on all
// morph influences, including writes that bypass the body's shape setter.
function makeBody(name){
  const who=name.toLowerCase(),b=readFileSync(web('models/'+who+'.glb'))
  const gltf=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)))
  const root=new T.Group(),bones={},rest={},faces=[]
  const nodes=gltf.nodes.map(o=>{
    const bone=new T.Bone()
    bone.name=o.name||''
    if(o.translation)bone.position.fromArray(o.translation)
    if(o.rotation)bone.quaternion.fromArray(o.rotation)
    if(o.scale)bone.scale.fromArray(o.scale)
    if(o.matrix)new T.Matrix4().fromArray(o.matrix).decompose(bone.position,bone.quaternion,bone.scale)
    return bone
  })
  gltf.nodes.forEach((o,i)=>{for(const child of o.children||[])nodes[i].add(nodes[child])})
  const model=new T.Group()
  root.add(model);model.rotation.y=Math.PI
  for(const i of gltf.scenes[gltf.scene||0].nodes)model.add(nodes[i])
  root.updateMatrixWorld(true)
  for(const i of gltf.skins[0].joints){
    const bone=nodes[i]
    bones[bone.name]=bone
    rest[bone.name]={p:bone.position.clone(),q:bone.quaternion.clone(),at:bone.getWorldPosition(new T.Vector3())}
  }
  const names=new Set()
  for(const m of gltf.meshes){
    const keys=m.extras?.targetNames
    if(!keys)continue
    keys.forEach(k=>names.add(k))
    faces.push({name:m.name,morphTargetDictionary:Object.fromEntries(keys.map((k,i)=>[k,i])),morphTargetInfluences:keys.map(()=>0)})
  }
  assert.equal(names.size,67,'need 67 morph targets')
  const shape=(key,value)=>{
    for(const m of faces){
      const i=m.morphTargetDictionary[key]
      if(i!==undefined)m.morphTargetInfluences[i]=value
    }
  }
  return {who,root,bones,rest,faces,meshes:faces,shapes:[...names],shape}
}
function faceRun(name,create,mode='idle',worker=express){
  const s=createWorld(),p=s.people[name],body=makeBody(name),face=create(body,{name})
  // Motion rotates the root before each face update. Without this transform
  // the very first frame incorrectly counts the entire spawn yaw as a look.
  body.root.rotation.y=-p.yaw
  body.root.position.set(p.x,p.y,p.z)
  p.pitch=0
  Object.assign(p.joints,{eyeYaw:0,eyePitch:0,headYaw:0,headPitch:0})
  worker?.start(s,name,[],null)
  p.face??={v:{},ease:0,head:{turn:0,nod:0,tilt:0},gaze:null,blink:true,breath:true,lids:null}
  if(mode==='override')p.face.blink=p.face.breath=false
  const alive=mode!=='paused'
  const eyes=()=>['eye_l','eye_r','head','neck_01'].map(k=>{
    const b=body.bones[k]
    return {k,at:b.position.clone(),q:b.quaternion.clone()}
  })
  const refs=body.faces.flatMap(m=>Object.entries(m.morphTargetDictionary).map(([k,i])=>[k,m.morphTargetInfluences,i]))
  const weights=k=>Math.max(...refs.filter(([key])=>key===k).map(([,v,i])=>v[i]))
  function frame(i,mouth=null){
    s.time=i*dt
    const text=['Hello!','I am happy.','That was sad.','Smile.',''][Math.floor(i/120)%5]
    p.speaking=i%90>45
    s.caption={who:name,text,elapsed:i%120*dt}
    s.minds[name].feeling=i%240<120?'joy':'worry'
    if(worker&&alive)worker.step(s,dt)
    face.update(p,{t:s.time,dt,alive,s,name,mouth})
  }
  if(mode==='choice'||mode==='audio'){
    const smile=mode==='choice',target=smile?'mouthSmileLeft':'viseme_aa'
    let peak=0
    for(let i=0;i<180;i++){
      const active=i>=10&&i<40
      if(smile)p.face.v=active?{mouthSmileLeft:.8}:{}
      frame(i,!smile&&active?{shapes:{viseme_aa:.8}}:null)
      if(active)peak=Math.max(peak,weights(target))
      if(smile)assert(weights('mouthSmileRight')<1e-5,'unchosen opposite smile')
      if(!smile)for(const [k,v,j] of refs){
        const lips=/^(viseme_|jaw|tongue|mouth(?!Smile|Frown|Dimple))/.test(k)
        if(!blink.test(k)&&!lips)
          assert(Math.abs(v[j])<1e-5,k+' invented during speech')
      }
      if(i<10||i===179)assert(weights(target)<1e-4,target+' outside cue or did not release')
    }
    assert(peak>.2,target+' never responded')
    return
  }
  let blinks=0
  const first=eyes()
  for(let i=0;i<3600;i++){
    frame(i)
    for(const [j,{k,at,q}] of eyes().entries()){
      // q and -q are the same orientation. Only unrestrained eyes have the
      // tiny fixation corrections measured in face.test.mjs.
      const limit=mode==='idle'&&k.startsWith('eye_')?.21*Math.PI/180:1e-6
      if(!(at.distanceTo(first[j].at)<=1e-6&&Math.abs(q.length()-1)<1e-6&&
          q.normalize().angleTo(first[j].q.clone().normalize())<=limit))throw Error(k+' moved at tick '+i)
    }
    if(p.gesture?.left||p.gesture?.right)throw Error('gesture without cue at tick '+i)
    if(p.face?.gaze||Object.values(p.face?.head||{}).some(Boolean))throw Error('gaze or head cue invented at tick '+i)
    if(Object.entries(p.face?.v||{}).some(([k,v])=>!blink.test(k)&&v))throw Error('expression invented at tick '+i)
    for(const [k,v,j] of refs){
      const x=v[j]
      if(!Number.isFinite(x)||x<0||x>1)throw Error(k+' invalid weight at tick '+i)
      if(x<=1e-6)continue
      if(mode==='idle'&&blink.test(k)){if(x>.2)blinks++;continue}
      throw Error(k+' without cue at tick '+i)
    }
  }
  if(mode==='idle')assert(blinks>0,'no blink in 3600 ticks')
}
await test('face controls',()=>{
  const simulate=b=>({update:(p,i)=>{
    b.shape('eyeBlinkLeft',+(i.alive&&p.face.blink&&i.t%4<.1))
    b.shape('mouthSmileLeft',p.face.v.mouthSmileLeft||0)
    b.shape('viseme_aa',i.mouth?.shapes.viseme_aa||0)
  }})
  for(const mode of ['idle','override','paused','choice','audio'])faceRun('Leo',simulate,mode,null)
  assert.throws(()=>faceRun('Leo',b=>({update:()=>b.shape('mouthSmileLeft',.5)}),'idle',null),/mouthSmileLeft without cue/)
  assert.throws(()=>faceRun('Leo',b=>({update:()=>b.bones.eye_l.rotateY(.005)}),'idle',null),/eye_l moved/)
  assert.throws(()=>faceRun('Leo',b=>({update:()=>b.bones.eye_r.rotateY(.0005)}),'override',null),/eye_r moved/)
  assert.throws(()=>faceRun('Leo',b=>({update:(p,i)=>{
    simulate(b).update(p,i)
    if(i.mouth)b.shape('mouthSmileLeft',.5)
  }}),'audio',null),/mouthSmileLeft invented during speech/)
  assert.throws(()=>faceRun('Leo',()=>({update(){}}),'idle',null),/no blink/)
})
if(express)await test(line('express',/function start/),()=>{
  const s=createWorld(),p=s.people.Leo
  express.start(s,'Leo',[{at:'start',seconds:0,moves:[{part:'mouth corners up',amount:.8}]}],null)
  for(let i=0;i<60;i++)express.step(s,dt)
  assert(p.face?.v?.mouthSmileLeft>.2,'start did not apply a chosen expression')
  express.start(s,'Leo',['release'],null)
  for(let i=0;i<120;i++)express.step(s,dt)
  assert(!(p.face?.v?.mouthSmileLeft>1e-4),'release did not clear the expression')
})
const faceFile=line('face',/function createFace/)
for(const who of ['Leo','Nia'])for(const mode of ['idle','override','paused','choice','audio'])
  await test(faceFile+' '+who+' '+mode,()=>faceRun(who,createFace,mode))
for(const row of issues)console.log(row)
const failed=issues.size+(audit.status||0)
console.log('pass',passed,'fail',failed)
process.exitCode=failed?1:0


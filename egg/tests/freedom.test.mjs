<<<<<<< here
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
  const objects={}
  fullAncestor(tree,(n,_,stack)=>{
    const a=stack.slice(0,-1),scope=a.findLast(fn)||tree
    if(n.type==='VariableDeclarator'&&n.id.name&&n.init){
      binding(scope,n.id.name,n.init)
      if(n.init.type==='ObjectExpression')objects[n.id.name]=n.init
    }
    if(n.type==='AssignmentExpression'&&n.left.type==='Identifier'&&n.operator==='=')binding(scope,n.left.name,n.right)
    if(n.type==='FunctionDeclaration')binding(scope,n.id.name,n)
    if(n.type==='ReturnStatement'&&n.argument)(scope.returns??=[]).push(n.argument)
    if(['CallExpression','AssignmentExpression','Property','VariableDeclarator'].includes(n.type))nodes.push([n,a])
  })
  const find=(a,key)=>a.map(s=>scopes.get(s)?.get(key)).findLast(Boolean)
  const children=n=>Object.values(n).flat().filter(v=>v?.type)
  function fromWords(n,a,seen=new Set()){
    if(!n||seen.has(n)||seen.size>20||fn(n)||n.type==='Literal')return false
    seen.add(n)
    if(/^(text|words|msg|message|caption|feeling|idea|say|speech|reply)$/i.test(name(n)))return true
    if(n.type==='Identifier')return fromWords(find(a,n.name),a,seen)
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
          const via=cause(val,[...a,helper],seen)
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
  // After need's three early returns no model-owned activity can reach its library.
  // A new call outside these guards must make the helper visible again.
  const calls=nodes.filter(([n])=>n.type==='CallExpression'&&name(n.callee)==='fromLibrary')
  if(calls.length&&calls.every(([n,a])=>{
    const prior=a.findLast(fn)?.body?.body?.filter(p=>p.end<n.start&&p.type==='IfStatement'&&exits(p.consequent))||[]
    const gates=prior.map(p=>text(p.test).replace(/\s/g,''))
    return gates.includes("a.mine&&what!=='move'&&what!=='line'")&&gates.includes("what==='move'")&&gates.includes("what==='line'")
  }))demoOnly.add(find(calls[0][1],'fromLibrary'))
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
      if(/^data\.(pick|style|styles|seed|sit|piece|open)$/.test(lhs)){
        // Weather is a world setting. Only the demo consumes dance styles
        // and the random unrequested seed. Loaded turns ask for moves/steps.
        const branch=a.filter(p=>p.type==='IfStatement').map(p=>text(p.test))
        if(branch.includes("kind==='weather'"))return
        if(branch.includes("kind==='dance'")&&overrides.dance&&!/\.styles?\b/.test(overrides.dance))return
        if(branch.includes("kind==='garden'")&&lhs==='data.pick'&&overrides.garden&&!/\.pick\b/.test(overrides.garden))return
        return lhs
      }
      if(lhs==='m.doing.seconds')return 'interrupt rest'
    }
  }
  // Include calls to wrappers such as emit(line) { tell(name,line) }.
  if(file.endsWith('/agenda.js'))for(const p of objects.own?.properties||[])overrides[name(p.key)]=text(p.value)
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
    let why=args.map(x=>cause(x,a)).find(Boolean)||controls(n,a)
    if(!why&&['say','speak','tell','reply','caption','smile','setFeeling','setEmotion'].includes(k)&&args.some(x=>x.type==='Literal'&&typeof x.value==='string'&&x.value))why='scripted'
    if(!why&&/(\.feeling|\.emotion|\.smile|\.mouthSmile\w*|\.gesture)$/.test(k)&&target.type==='Literal'&&target.value)why='scripted'
    if(!why&&k==='shape'&&/^mouthSmile/.test(key)&&target.value>0)why='scripted'
    if(why)report(n,why+' -> '+k)
  }
  return [...out.values()]
}

const overrides={}
await test('scanner controls',()=>{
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
for(const stem of 'worker agenda life agent goals activities engine scene express face motion soft open orders'.split(' ')){
  const url=web(stem+'.js'),file='egg/web/'+stem+'.js'
  if(!existsSync(url)){issues.add(file+':1 missing module');continue}
  for(const issue of scan(readFileSync(url,'utf8'),file))issues.add(issue)
}
const audit=spawnSync(process.platform==='win32'?'py':'python3',[
  ...(process.platform==='win32'?['-3.11']:[]),'-B',fileURLToPath(new URL('./freedom.py',import.meta.url)),'--audit'
],{stdio:'inherit'})
if(audit.status===null)issues.add('Python audit unavailable '+audit.error)


function rig(brain){
  const s=createWorld(),spoken=[],model={ready:true,demo:true}
  s.time=65
  s.settings={auto:true,manner:'ask'}
  for(const [name,m] of Object.entries(s.minds))m.initiative=name==='Leo'
  const life=createLife(s,{model:()=>model,ready:()=>true,demo:()=>!model.ready&&model.demo,
    brain,picture:()=>null,eyes:()=>null,engaged:()=>false,changed(){},random:()=>.2,speak:c=>spoken.push(c.text)})
  async function step(count=40){
    for(let i=0;i<count;i++){tick(s,.05);life.step();await null}
  }
  return {s,life,step,spoken}
}
for(const say of ['', 'I can hear the rain.'])await test('egg/web/life.js loaded choice',async()=>{
  const choices=[]
  const {s,step,spoken}=rig(async(kind,c)=>{
    if(kind==='choose')choices.push(c)
    return {do:'nothing',minutes:2,feeling:'curious',say}
  })
  await step()
  assert(choices.some(c=>!c.quiet&&c.options.includes('nothing')),'no non-quiet choice with inactivity')
  assert.equal(s.minds.Leo.feeling,'curious')
  assert.equal(s.minds.Leo.doing?.kind,'rest')
  assert.deepEqual(spoken,say?[say]:[])
})
await test(line('life',/use:r=>r\.say\?reply/),async()=>{
  const {s,life,step,spoken}=rig(async()=>({say:''}))
  s.settings.auto=false
  life.converse('Leo','Room','Hello.')
  await step()
  assert(!spoken.length,'reply -> silence overwritten by '+spoken[0])
})
await test(line('life',/if\(wish\)return void order/),async()=>{
  const {s,life,step}=rig(async()=>{throw Error('offline failure')})
  s.settings.auto=false
  life.hear('Leo','Room','Please draw a tree','Leo')
  await step()
  assert(!s.minds.Leo.doing&&!s.minds.Leo.tasks.length,'failed Ask -> unchosen order')
})
await test(line('life',/if\(kind==='rest'\)return start/),async()=>{
  const {s,step}=rig(async()=>({do:'nothing',minutes:2,idea:'I do not want to sit on a bench.',say:''}))
  await step(8)
  assert.equal(s.minds.Leo.doing?.kind,'rest')
  assert(!s.minds.Leo.doing.sit,'negated keyword -> sit while choosing nothing')
})
await test(line('agenda',/s\.minds\[peer\]\.doing=/),async()=>{
  const {s,step}=rig(async()=>({do:'talk',with:'Nia',say:''}))
  await step(8)
  assert(!s.minds.Nia.doing,'another resident chose -> Nia assigned '+s.minds.Nia.doing?.kind+' without consent')
})
await test(line('agenda',/target:over\.who/),()=>{
  const {s}=rig(async()=>({say:''}))
  s.minds.Leo.doing={mine:true,kind:'game',played:true,at:s.time}
  Object.assign(s.game,{over:s.time,cells:['Leo','Leo','Leo','','','','','','']})
  const reaction=next(s,'Leo')?.act?.find(a=>a.op==='emote')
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

=======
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
>>>>>>> team 6

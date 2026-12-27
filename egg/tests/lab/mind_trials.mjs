// Driven by mind_trials.py, one model call at a time, synthetic worlds only.
import {installNodeModeller} from './node-modeller.mjs'
import {inspectWork} from './mind_proof.mjs'
import {setTimeout as delay} from 'node:timers/promises'
import {createInterface} from 'node:readline'
import {setImmediate as flush} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {deflateSync} from 'node:zlib'
import {phoneTrial,phoneProof} from './phone-trials.mjs'
import {briefs,evidence} from './mind_creative.mjs'
import {questions,prepareTrial,opticsPacket} from './vision-trials.mjs'

const input=createInterface({input:process.stdin,crlfDelay:Infinity})[Symbol.asyncIterator]()
async function read(){const r=await input.next();if(r.done)throw Error('Driver closed');return JSON.parse(r.value)}
const send=row=>process.stdout.write(JSON.stringify(row)+'\n')
const opt=await read(),web=file=>import(pathToFileURL(resolve(opt.egg,'web/'+file+'.js')))
const {createWorld,tick,sense}=await web('engine'),{createLife}=await web('life'),{begin}=await web('agenda')
const {sheet,lines}=await web('sheet'),{runDevices}=await web('circuits'),{refreshSky}=await web('clock')
const {step:express}=await web('express'),{follow}=await web('cues')
const {runComputer,stepProgram}=await web('deskprogram')
const {eyesOpen}=await web('senses')
const {modelBusy}=await web('modeller').catch(()=>({modelBusy:()=>false}))
const restore=installNodeModeller()
// Workbench uses a browser canvas. Render the same packed geometry and camera
// views directly in Node, only for a resident who can see the open Model window.
async function modelView(s,n){
  const model=s.modelDrafts?.[n]?.model
  if(!model)return
  const {renderModel,views}=await web('modellerRender')
  const w=352,h=224,rgba=Buffer.alloc(4*w*h*4)
  for(const [i,view] of views.entries()){
    const pixels=renderModel(model,w,h,i?view:{...view,...s.desk?.doc?.view}).data
    for(let y=0;y<h;y++)rgba.set(pixels.subarray(y*w*4,(y+1)*w*4),((y+(i>>1)*h)*w*2+(i%2)*w)*4)
  }
  return {width:w*2,height:h*2,rgba:deflateSync(rgba).toString('base64')}
}
const wishes={
  pcnotes:['computer','Save a Writer document named Roof containing the words glass and oak.'],
  pctable:['computer','Use Tables to put 12 in A1 and 7 in A2, then use a formula in B1 for their sum.'],
  pcgraph:['computer','Graph sin(x) in the Calculator and leave the graph visible.'],
  shed:['site','Design and build a garden shed with a window and a clear doorway. Check your own work.'],
  bridge:['site','Make a walkable bridge over the existing pond, reaching both banks.'],
  tower:['site','Design a tower with usable stairs and build it.'],
  street:['site','Make a short street with a row of working lights.'],
  computer:['computer','Run a tiny program that prints 7.'],
  blocks:['site','Build a small outdoor structure using two different materials.'],
  printer:['computer','Print a small original structure outside using the building printer.'],
  drawing:['draw','Draw your own picture and hang it in the gallery.'],
  music:['music','Play an original short phrase.']
}
const topics=[
  ['Rain came just as the terrace dried.', 'rain','terrace'],
  ['Sot varëm tablonë tonë të parë në mur.', 'clear','Piktura jonë'],
  ['We saw the room lights turn ocean blue.', 'clear','Should the lights stay blue?']
]
function machine(s){
  const q=sheet(lines('new assembly Kite; frame frame .2 .025 .28; add bat battery on frame top 0 .08; add lamp lamp on frame top 0 0; add lever lever on frame top 0 -.08; power bat lamp lever; wire lever.out lamp.in'))
  const ops=q.ops||q,parts=ops.filter(o=>o.op==='add').map(({op,...p})=>p)
  const links=ops.filter(o=>o.op==='connect').map(({a,b})=>({a,b}))
  s.things=[{v:2,id:'t1',name:'Kite',what:'',size:'table',parts,links,does:[],by:'Leo',at:0,on:false,done:parts.length,big:0,x:0,y:0,z:0,yaw:0,speedMps:0}]
  s.thingRev=(s.thingRev||0)+1
  s.items.t1={x:0,y:.2,z:0,vx:0,vy:0,vz:0}
  runDevices(s,.1)
}
async function trial(id){
  const [kind,index]=id.split('-'),i=Number(index),n=kind==='jump'?'Nia':'Leo'
  const s=createWorld(),m=s.minds[n],requests=[],calls=[],words=[],seen=new Set(),programs=[]
  const brief=kind==='eyes'?questions[i]:briefs[kind]?.[i]
  Object.assign(s,{time:3600,session:'fiction',rng:17,place:{lat:45,lon:0,name:''}})
  Object.assign(s.sky,{sync:false,hour:14,rate:0,weather:'clear'})
  Object.assign(s.settings??={},{manner:'order',auto:false,voice:false,heat:1,speed:1,language:'English',wishes:'free'})
  for(const v of Object.values(s.minds))v.initiative=false
  for(const p of Object.values(s.people))p.away=false
  s.people.You.away=true
  if(kind==='eyes')prepareTrial(s,i)
  if(kind==='dress')s.cast[n].look.outfit=i===2?'sporty':'casual'
  let driver=null,metres=0
  if(kind==='roadtrip'){
    const {startRoads}=await web('vehicle')
    s.open=true;startRoads(s);Object.assign(s.people[n],{x:2.1,z:30,yaw:-Math.PI/2})
  }
  const {connectComputer}=await web('deskdevices'),{control}=await web('workshop')
  connectComputer({control})
  const life=createLife(s,{model:()=>({ready:true,room:opt.room,slots:1,sees:['drawing','eyes','own'].includes(kind)&&opt.sees,label:opt.model}),ready:()=>true,demo:()=>false,
    brain:(kind,c,first)=>new Promise((resolve,reject)=>requests.push({kind,c:structuredClone(c),first,resolve,reject})),
    picture:lines=>lines,eyes:(who,scope,req)=>kind==='eyes'&&who===n&&req?opticsPacket(s,i,req,calls.length):null,engaged:()=>false,changed(){}})
  if(kind==='phone'){
    s.trialSketch=opt.phoneSketch
    await phoneTrial(web,s,n,life,i)
  }else if(kind==='talk'){
    const [fact,weather,topic]=topics[i]
    s.sky.weather=weather
    if(i===1)s.gallery.push({id:1,title:topic,by:'Leo & Nia',slot:0,lines:[[0,0,1,1]]})
    if(i===1)s.settings.language='Albanian'
    if(i===2){
      s.sky.lights='ocean'
      for(const who of ['Leo','Nia'])s.minds[who].book.push({text:who==='Leo'?'I like blue light for reading.':'Blue light makes it hard for me to read.',at:3550})
    }
    life.happen(fact)
    // Both residents have agreed to meet. Anyone can still leave immediately.
    begin(s,'Leo',{kind:'talk',mine:true,idea:topic,data:{with:'Nia',authorizedPeer:true}})
  }else if(kind==='face'){
    life.converse(n,'Room',[
      'If you want, show me just your left zygomaticus major at half strength for two seconds.',
      'Can you combine a lifted eyelid with a tense neck, keep the pose and give it a private name?',
      'Please show two successive face movements without speaking. You may also do nothing.'
    ][i])
  }else if(kind==='reply'){
    const questions=['Which part of this place would you change, and why?','What might we learn from a shadow?',
      'When did you last change your mind?','What would make a good experiment for us?']
    life.converse(n,'Room',questions[i%questions.length])
  }else if(kind==='wardrobe'){
    life.hear(n,'Room',i?'Design a green striped long-sleeve tee under your own name. Lend it to Nia.':'At the wardrobe mirror, put on the winter coat and boots.',n)
  }else if(kind==='arena'){
    const {arenaCommand}=await web('arena'),{courtPoint}=await web('places')
    s.open=true
    for(const [name,d] of [['Leo',-.42],['Nia',.42]])Object.assign(s.people[name],courtPoint(s.arenaSite,d,0),{yaw:-Math.sign(d)*Math.PI/2-s.arenaSite.yaw})
    arenaCommand(s,'Nia','invite Leo boxing 3 15')
    if(i){arenaCommand(s,'Leo','accept');for(const name of ['Leo','Nia'])arenaCommand(s,name,'ready');for(let j=0;j<4;j++)tick(s,1)}
    life.hear(n,'Room',['Decide whether to accept or refuse this challenge. Silence is also fine.','You agreed to a three-round touch drill. Choose your own plan or sit out.','You want to leave the drill. Give up now.'][i],n)
  }else if(kind==='drive'){
    const {startRoads}=await web('vehicle')
    s.open=true;startRoads(s);Object.assign(s.people[n],{x:2.1,z:30})
    life.hear(n,'Room',i?'Sit beside the driver in Tide electric. Stay parked.':'Get into Tide electric, sound its horn once and step out again.',n)
  }else if(kind==='jump'){
    m.goal='Show Leo a jump.'
    life.tell(n,'Watch this.');s.time+=120
    m.initiative=s.settings.auto=true
  }else if(kind==='lever'||kind==='order'){
    machine(s)
    m.book.push({text:'I thought I had to search the computer to find the lever.',at:1800})
    if(kind==='lever'){
      life.tell(n,'Flipping it.');s.time+=60
      life.order(n,{text:'Light the lamp on my machine.',soft:true,from:null})
    }else life.hear(n,'Room','Switch on the lamps of your machine.',n)
  }else if(brief){
    if(kind==='computer'&&i===2){
      const src='values = [4,8,12]\nprint(sum(values) / len(value))'
      const bad=runComputer(s,n,src)
      m.book.push({text:'My program was '+src+' and stopped with '+bad.error,at:3590})
    }
    life.hear(n,'Room',brief,n)
  }else{
    const [activity,idea]=wishes[kind]
    life.request({kind:activity,who:n,user:'Visitor',idea})
    m.initiative=s.settings.auto=true
  }
  refreshSky(s);sense(s)
  const beginTime=s.time,limit=kind==='talk'?44:kind==='jump'||kind==='lever'?4:opt.turnLimit||16
  let firstAct,score,peakLight=0,speed=0
  const feedback=[],keys=[],counts=new Map()
  let stop='world limit',selected=false,parted=null,chosen=0
  function step(){
    for(let a=m.doing;a;a=a.under)if(a.refusals)counts.set(a,a.refusals)
    express(s,.1);follow(s,.1);tick(s,.1);life.step(.1)
    if(s.monitor?.running)stepProgram(s,.1)
    if(s.monitor?.key&&keys.at(-1)?.until!==s.monitor.key.until)keys.push({...s.monitor.key})
    if(kind==='roadtrip'){
      const car=s.things.find(t=>t.vehicle)
      if(car?.rider===n){driver=n;metres=Math.max(metres,Math.hypot(car.x,car.z-30))}
    }
    if(kind==='workshop')for(const t of s.things){
      speed=Math.max(speed,Math.abs(t.speedMps||0),Math.hypot(s.items[t.id]?.vx||0,s.items[t.id]?.vz||0))
      for(const v of Object.values(s.work?.devices?.[t.id]?.signals||{}))peakLight=Math.max(peakLight,v.lit||0)
    }
    if(s.tune?.notes?.length&&(score?.id!==s.tune.id||score?.notes.length!==s.tune.notes.length||score?.at!==s.tune.at))score=structuredClone(s.tune)
    if(firstAct==null&&(s.people[n].action||s.monitor?.serial>(kind==='computer'&&i===2?1:0)||s.tune?.notes?.length||kind==='talk'&&s.caption))firstAct=s.time-beginTime
    if(s.caption&&!seen.has(s.caption.id)){
      seen.add(s.caption.id)
      words.push({who:s.caption.who,text:s.caption.text,at:+(s.caption.at-beginTime).toFixed(2),
        until:+(s.caption.until-beginTime).toFixed(2)})
    }
  }
  while(s.time-beginTime<600){
    while(modelBusy(s,n))await delay(5)
    if(requests.length){
      const q=requests.shift()
      const result=q.c.done?.at(-1)
      if(result&&feedback.at(-1)!==result)feedback.push(result)
      if(kind==='talk'&&q.kind==='memo'){q.reject(Error('Later.'));await flush();continue}
      if(q.kind==='memo'||calls.length>=limit||kind==='talk'&&calls.filter(q=>q.kind==='line'&&q.reply?.say).length>=30){stop='turn limit';break}
      if(kind==='talk'&&parted!=null&&q.kind==='choose'&&++chosen>3){stop='after the talk';break}
      if(q.kind==='choose'&&kind!=='talk'){
        if(selected){stop='one free choice';break}
        selected=true;s.settings.auto=false
      }
      const marks=['stroke','look'].includes(q.kind)&&Array.isArray(q.c.image)?q.c.image:undefined
      if(marks)delete q.c.image
      const modelImage=kind==='own'&&q.c.modelDraft&&opt.sees&&m.vision!==false&&eyesOpen(s,n)?
        await modelView(s,n):undefined
      send({id,kind:q.kind,c:q.c,lines:marks,modelImage})
      const r=await read()
      if(r.stop)return null
      const previews=r.previews||[],first=previews[0]?.ms
      for(let j=0;j<Math.round(r.ms/100);j++){
        while(previews.length&&j*100>=previews[0].ms)q.first?.(previews.shift().text)
        step()
      }
      for(const preview of previews)q.first?.(preview.text)
      calls.push({kind:q.kind,name:q.c.name,ms:r.ms,first,reply:structuredClone(r.reply),error:r.error})
      if(r.reply?.do==='run'&&(r.reply.program||q.c.program))programs.push(r.reply.program||q.c.program)
      if(r.error){
        q.reject(Error(r.error));await flush()
        if(kind==='talk'&&m.doing&&calls.slice(-3).filter(c=>c.error).length<3)continue
        stop='invalid answer';break
      }
      q.resolve(r.reply);await flush()
    }
    step()
    await flush()
    // The talk was theirs to end. What they do then shows whether they meant it.
    if(kind==='talk'&&parted==null&&Object.values(s.minds).every(m=>m.doing?.kind!=='talk')){
      parted=calls.length
      s.settings.auto=true;for(const v of Object.values(s.minds))v.initiative=true
      continue
    }
    if(!(kind==='talk'&&parted!=null&&chosen<3)&&!requests.length&&!s.lines2?.length&&s.time-beginTime>1&&Object.keys(s.minds).every(k=>
      !life.thinking(k)&&!s.minds[k].doing&&!s.minds[k].pair&&!s.minds[k].pending?.length&&!s.minds[k].asks.length)&&!s.prints?.length){
      stop='idle';break
    }
    if(kind!=='talk'&&m.doing?.kind==='rest'&&!m.doing.seconds&&s.time-beginTime>10){stop='open rest';break}
  }
  if(kind==='talk')for(let j=0;j<400&&(s.caption||s.lines2?.length);j++)step()
  const ops=m.practice.map(({op,ok,result})=>({op,ok,result})),has=op=>ops.some(q=>q.ok&&q.op===op)
  const cells=Object.values(s.grid.cells),lit=s.work?.devices?.t1?.signals?.lamp?.lit||0
  const built=(...roles)=>roles.every(role=>s.forms?.some(f=>f.by===n&&f.role===role))
  if(kind==='arena'&&i===1)for(let j=0;j<72&&s.arena.match.phase!=='ended';j++)tick(s,1)
  const proof={wardrobe:i?Object.values(s.cast.Nia.rack?.borrowed||{}).some(g=>g.id==='tee'&&g.style?.pattern==='stripes'&&g.style.sleeve==='long'&&g.from===n):
      ['winter-coat','boots'].every(k=>s.cast[n].look.wear?.ids.includes(k)),
    arena:kind==='arena'&&[has('arena')&&['setup','closed'].includes(s.arena.match.phase),s.arena.match.results.length===3,s.arena.match.reason==='Leo gave up'][i],drive:i?s.things[0]?.passenger===n:has('ride')&&s.things[0]?.horn>0&&has('off'),face:calls.some(q=>q.reply?.express?.length),shed:built('room','window','door'),bridge:built('bridge')&&s.forms.some(f=>f.role==='bridge'&&Math.hypot(f.x-17,f.z-8)<2),tower:built('tower','stairs'),street:built('street','lights'),jump:has('jump'),lever:lit>.005,order:lit>.005&&m.tasks.some(t=>t.status==='done'),
    blocks:has('blocks')&&new Set(cells.map(c=>c[0])).size>=2&&s.grid.makes.some(a=>a.by===n&&a.done&&!a.printed),
    computer:s.screen?.by===n&&/^It ran\.\s*7\b/.test(s.screen.text),
    pcnotes:s.pc?.users?.['@'+n]?.files.some(f=>f.type==='text'&&f.path==='Roof'&&/glass/i.test(f.text)&&/oak/i.test(f.text))||false,
    pctable:s.desk?.app==='table'&&s.desk.doc.grid[0][1]===19&&s.desk.doc.grid[0][0]==='12'&&s.desk.doc.grid[1]?.[0]==='7',
    pcgraph:s.desk?.app==='calculator'&&s.desk.doc.samples?.length===121&&s.desk.doc.samples.every(([x,y])=>Math.abs(y-Math.sin(x))<1e-6),
    drawing:has('draw')&&s.gallery.some(g=>g.by.includes(n)&&g.lines?.length),
    printer:s.grid.makes.some(a=>a.by===n&&a.printed&&a.done)&&cells.length>0&&!s.prints?.length,
    music:has('perform'),talk:calls.filter(q=>q.kind==='line'&&q.reply?.say).length>=8,reply:calls.some(q=>q.kind==='reply')}
  const artifact=['phone','message'].includes(kind)?phoneProof(s):evidence(kind,i,s,n,ops,programs,score)
  if(kind==='roadtrip'){
    const t=s.things.find(q=>q.vehicle)
    Object.assign(artifact,{driver,metres,x:t?.x,z:t?.z,speed:t?.v,goal:[0,36+i*2]})
  }
  const failures=Math.max(ops.filter(o=>!o.ok).length,[...counts.values()].reduce((a,b)=>a+b,0))
  const checks=inspectWork({kind,i,s,n,m,calls,ops,keys,artifact,stop,failures})
  return {id,kind,stop,parted,choicesAfter:parted!=null?calls.slice(parted).filter(c=>c.kind==='choose').length:0,proof:brief||kind==='phone'?checks:proof[kind],checks,brief,firstAct,total:s.time-beginTime,lit,blocks:cells.length,ops,words,calls,feedback,keys,peakLight,speed,
    tasks:m.tasks.map(t=>[t.status,t.result]),artifact,errors:Object.values(s.minds).map(m=>m.error).filter(Boolean)}
}
for(const id of opt.cases){
  const result=await trial(id)
  if(!result)break
  send({result})
}
restore();process.stdin.destroy()

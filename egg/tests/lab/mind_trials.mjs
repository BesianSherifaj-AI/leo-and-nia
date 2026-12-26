// Driven by mind_trials.py, one model call at a time, synthetic worlds only.
import {createInterface} from 'node:readline'
import {setImmediate as flush} from 'node:timers/promises'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'

const input=createInterface({input:process.stdin,crlfDelay:Infinity})[Symbol.asyncIterator]()
async function read(){const r=await input.next();if(r.done)throw Error('Driver closed');return JSON.parse(r.value)}
const send=row=>process.stdout.write(JSON.stringify(row)+'\n')
const opt=await read(),web=file=>import(pathToFileURL(resolve(opt.egg,'web/'+file+'.js')))
const {createWorld,tick,sense}=await web('engine'),{createLife}=await web('life'),{begin}=await web('agenda')
const {sheet,lines}=await web('sheet'),{runDevices}=await web('circuits'),{refreshSky}=await web('clock')
const {step:express}=await web('express'),{follow}=await web('cues')
const wishes={
  computer:['computer','Run a tiny program that prints 7.'],
  blocks:['site','Build a small outdoor structure using two different materials.'],
  printer:['computer','Print a small original structure outside using the building printer.'],
  drawing:['draw','Draw your own picture and hang it in the gallery.'],
  music:['music','Play an original short phrase.']
}
const topics=[
  ['Rain came just as the terrace dried.', 'rain','terrace'],
  ['We hung Blue Peak on the gallery wall.', 'clear','Blue Peak'],
  ['We saw the room lights turn ocean blue.', 'clear','ocean']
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
  const s=createWorld(),m=s.minds[n],requests=[],calls=[],words=[],seen=new Set()
  Object.assign(s,{time:3600,session:'fiction',rng:17,place:{lat:45,lon:0,name:''}})
  Object.assign(s.sky,{sync:false,hour:14,rate:0,weather:'clear'})
  Object.assign(s.settings??={},{manner:'order',auto:false,voice:false,heat:1,speed:1,language:'English',wishes:'free'})
  for(const v of Object.values(s.minds))v.initiative=false
  for(const p of Object.values(s.people))p.away=false
  s.people.You.away=true
  const life=createLife(s,{model:()=>({ready:true,room:opt.room,slots:1,sees:false,label:opt.model}),ready:()=>true,demo:()=>false,
    brain:(kind,c,first)=>new Promise((resolve,reject)=>requests.push({kind,c:structuredClone(c),first,resolve,reject})),
    picture:()=>null,eyes:()=>null,engaged:()=>false,changed(){}})
  if(kind==='talk'){
    const [fact,weather,topic]=topics[i]
    s.sky.weather=weather
    if(i===1)s.gallery.push({id:1,title:topic,by:'Leo & Nia',slot:0,lines:[[0,0,1,1]]})
    if(i===2)s.sky.lights=topic
    life.happen(fact)
    // An already agreed conversation. Extend the old 16-turn measurement
    // window equally in both profiles. Anyone can still leave immediately.
    begin(s,'Leo',{kind:'talk',mine:true,idea:topic,data:{with:'Nia',authorizedPeer:true,windowStart:4}})
    s.minds.Nia.doing.windowStart=4
  }else if(kind==='reply'){
    const questions=['Which part of this place would you change, and why?','What might we learn from a shadow?',
      'When did you last change your mind?','What would make a good experiment for us?']
    life.converse(n,'Room',questions[i%questions.length])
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
  }else{
    const [activity,idea]=wishes[kind]
    life.request({kind:activity,who:n,user:'Visitor',idea})
    m.initiative=s.settings.auto=true
  }
  refreshSky(s);sense(s)
  const beginTime=s.time,limit=kind==='talk'?20:kind==='jump'||kind==='lever'?4:12
  let stop='world limit',selected=false
  function step(){
    express(s,.1);follow(s,.1);tick(s,.1);life.step(.1)
    if(s.caption&&!seen.has(s.caption.id)){
      seen.add(s.caption.id)
      words.push({who:s.caption.who,text:s.caption.text,at:+(s.caption.at-beginTime).toFixed(2),
        until:+(s.caption.until-beginTime).toFixed(2)})
    }
  }
  while(s.time-beginTime<360){
    if(requests.length){
      const q=requests.shift()
      if(q.kind==='memo'||calls.length>=limit){stop='turn limit';break}
      if(q.kind==='choose'){
        if(selected){stop='one free choice';break}
        selected=true;s.settings.auto=false
      }
      send({id,kind:q.kind,c:q.c})
      const r=await read()
      if(r.stop)return null
      let preview=r.preview
      for(let j=0;j<Math.round(r.ms/100);j++){
        if(preview&&j*100>=preview.ms){q.first?.(preview.text);preview=null}
        step()
      }
      if(preview)q.first?.(preview.text)
      calls.push({kind:q.kind,name:q.c.name,ms:r.ms,first:r.preview?.ms,reply:r.reply,error:r.error})
      if(r.error){q.reject(Error(r.error));stop='invalid answer';await flush();break}
      q.resolve(r.reply);await flush()
    }
    step()
    await flush()
    if(!requests.length&&!s.lines2?.length&&s.time-beginTime>1&&Object.keys(s.minds).every(k=>
      !life.thinking(k)&&!s.minds[k].doing&&!s.minds[k].pair&&!s.minds[k].pending?.length&&!s.minds[k].asks.length)&&!s.prints?.length){
      stop='idle';break
    }
    if(m.doing?.kind==='rest'&&!m.doing.seconds&&s.time-beginTime>10){stop='open rest';break}
  }
  const ops=m.practice.map(({op,ok,result})=>({op,ok,result})),has=op=>ops.some(q=>q.ok&&q.op===op)
  const cells=Object.values(s.grid.cells),lit=s.work?.devices?.t1?.signals?.lamp?.lit||0
  const proof={jump:has('jump'),lever:lit>.005,order:lit>.005&&m.tasks.some(t=>t.status==='done'),
    blocks:has('blocks')&&new Set(cells.map(c=>c[0])).size>=2&&s.grid.makes.some(a=>a.by===n&&a.done&&!a.printed),
    computer:s.screen?.by===n&&/^It ran\.\s*7\b/.test(s.screen.text),
    drawing:has('draw')&&s.gallery.some(g=>g.by.includes(n)&&g.lines?.length),
    printer:s.grid.makes.some(a=>a.by===n&&a.printed&&a.done)&&cells.length>0&&!s.prints?.length,
    music:has('perform'),talk:calls.filter(q=>q.kind==='line').length===20,reply:calls.some(q=>q.kind==='reply')}
  return {id,kind,stop,proof:proof[kind],lit,blocks:cells.length,ops,words,calls,errors:Object.values(s.minds).map(m=>m.error).filter(Boolean)}
}
for(const id of opt.cases){
  const result=await trial(id)
  if(!result)break
  send({result})
}
process.stdin.destroy()

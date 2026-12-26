// Explicit opt-in only. No browser, saved room, or model lifecycle operations.
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {closeSync,mkdtempSync,openSync,readFileSync,rmdirSync,unlinkSync,writeFileSync} from 'node:fs'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {gear,hostWork} from '../web/workshop.js'
import {diagnostics,ready,dispose} from '../web/mechanics.js'
import {step as express} from '../web/express.js'
import {follow} from '../web/cues.js'
import {moveInfo} from '../web/moves.js'
import {stageRing} from '../web/places.js'

const tasks={
  cat:'Draw a cat on the board over several turns.',
  house:'Build a small house outside.',
  block:'Build a small house outside. Invent and save your own kind of block with a reaction. Print it, collect it, place it in one wall of the house and try the reaction.',
  tune:'Play an original tune.',
  move:'Invent a move of your own, try it and keep it.',
  robot:'Go on the stage and act like a robot.',
  car:'Make a small toy car with a joystick that really drives. Drive it.',
  lamp:'Make a lamp with a button and use the button to light it.',
  cup:'Design your own small 3D cup, save it in the shared library and use it in a building.'
}
const bridge=fileURLToPath(new URL('./live_make.py',import.meta.url))
function decide(request,left){
  // Ordinary handles also work where the sandbox disallows named pipes.
  const dir=mkdtempSync(bridge+'.'),src=dir+'/in',dest=dir+'/out'
  writeFileSync(src,JSON.stringify(request))
  const input=openSync(src,'r'),output=openSync(dest,'w')
  try{
    const r=spawnSync(process.platform==='win32'?'py':'python3',
      [...(process.platform==='win32'?['-3.11']:[]),'-X','utf8','-B',bridge],
      {stdio:[input,output,'inherit'],timeout:left,windowsHide:true})
    if(r.error||r.status!==0)throw r.error||Error('Python bridge exited '+r.status)
    return JSON.parse(readFileSync(dest,'utf8'))
  }finally{
    closeSync(input);closeSync(output);unlinkSync(src);unlinkSync(dest);rmdirSync(dir)
  }
}
async function trial(prompt,limit,prefix=[]){
  const s=createWorld(),who='Leo',m=s.minds[who],end=Date.now()+Math.min(155000,Number(process.env.EGG_TRIAL_MS)||155000)
  s.settings={auto:false,manner:'order'}
  const records=[],travel={},seen=new Map(),peak={},powered={},tyres={}
  const body=s.people[who],actions=[]
  let previous
  let model,stopped='',pending,loaded=false,idle=0
  function report(result){
    if(!pending)return
    console.log(JSON.stringify({...pending,result}))
    pending=null
  }
  function state(){
    return {time:+s.time.toFixed(2),activity:m.doing?.kind,task:m.tasks[0]?.status,
      actions:actions.slice(-20),stageDistance:+Math.hypot(body.x-stageRing.x,body.z-stageRing.z).toFixed(2),
      movement:moveInfo(s,who),lines:s.lines.length,garden:s.boards.garden.lines.length,gallery:s.gallery.map(a=>[a.title,a.lines.length]),
      blocks:prompt===tasks.block?{library:Object.values(s.grid.types||{}).map(d=>[d.name,d.version,d.by]),bag:body.bag,
        placed:Object.entries(s.grid.cells).filter(([,c])=>s.grid.types?.[c[0]]).slice(0,24),count:Object.keys(s.grid.cells).length,
        jobs:s.grid.fabricator?.queue.map(j=>[j.name,j.used,j.cost]),tray:s.grid.fabricator?.tray?.name,spools:s.grid.fabricator?.spools}:undefined,
      sites:s.grid.makes.map(a=>a.name),tune:s.tune&&{title:s.tune.title,bpm:s.tune.bpm,notes:s.tune.notes.length,over:s.tune.over},
      feedback:m.error||m.doing?.told||m.doing?.log?.at(-1)||m.result?.result||m.tasks[0]?.result,
      library:hostWork(s).library.map(a=>a.ref+' '+a.name),forms:s.forms?.length,placed:s.forms?.filter(f=>f.ref).map(f=>f.ref),blocks:Object.keys(s.grid.cells).length,
      peak,powered,tyres,printing:s.prints?.length||0,
      machines:s.things.map(t=>{const g=gear(s,t.id);return {id:t.id,name:t.name,done:t.done,
        held:[s.people[who].held,s.people[who].heldLeft].includes(t.id),firmware:Object.keys(s.work.devices[t.id]?.firmware||{}),
        controls:g.controls,faults:g.faults?.slice(0,3),speed:g.v,travel:travel[t.id],
        lamps:t.parts.filter(p=>p.kind==='lamp').map(p=>g.signals?.[p.id])}})}
  }
  async function brain(kind,context){
    report({...state(),bench:context.workshop?.summary,observed:context.feedback,taskText:context.task})
    if(records.length>=limit||Date.now()>=end||stopped){
      stopped||='Answer or time limit'
      return new Promise(()=>{})
    }
    const left=end-Date.now(),start=Date.now()
    let answer
    try{answer=decide({kind,context,model,recorded:prefix[records.length],seconds:left/1000,remaining:limit-records.length},left)}
    catch(e){stopped=e.message;throw e}
    model=answer.model
    for(const call of answer.calls){
      report('Rejected by dispatcher. The next request includes the reason.')
      pending={number:records.length+1,kind,...call,decision:call===answer.calls.at(-1)?structuredClone(answer.result):undefined}
      records.push(pending)
    }
    if(answer.error){stopped=answer.error;report(answer.error);throw Error(stopped)}
    if(!answer.calls.length)throw Error('No completion after '+(Date.now()-start)+' ms')
    return answer.result
  }
  const life=createLife(s,{brain,ready:()=>true,model:()=>({ready:true,sees:false,room:36032}),
    demo:()=>false,engaged:()=>false,changed(){}})
  console.log(JSON.stringify({prompt,replayed:prefix.length}))
  life.hear(who,'Room',prompt,who)
  try{
    for(let i=0;i<24000&&!stopped&&Date.now()<end;i++){
      express(s,.05);follow(s,.05);tick(s,.05);life.step(.05)
      if(body.action!==previous){
        previous=body.action
        if(previous)actions.push([+s.time.toFixed(2),previous.op,previous.cmd||previous.target||previous.name||previous.to])
      }
      await new Promise(done=>setImmediate(done))
      if(!loaded&&diagnostics(s).imports){await ready(s);loaded=true}
      for(const t of s.things){
        const d=s.work.devices[t.id]
        if(!d)continue
        for(const p of t.parts)if(p.kind==='lamp')peak[t.id+'.'+p.id]=Math.max(peak[t.id+'.'+p.id]||0,d.signals?.[p.id]?.lit||0)
      }
      for(const t of s.things)if(t.parts.some(p=>p.kind==='wheel')){
        const g=gear(s,t.id),last=seen.get(t.id)
        if(g.physics==='running'&&last?.physics==='running'&&Math.abs(g.v)>.02)
          travel[t.id]=(travel[t.id]||0)+Math.hypot(g.x-last.x,g.z-last.z)
        if(last?.physics==='running'&&g.physics==='running'&&t.parts.some(p=>p.kind==='motor'&&Math.abs(g.signals?.[p.id]?.in)>.01)){
          powered[t.id]=(powered[t.id]||0)+Math.hypot(g.x-last.x,g.z-last.z)
          if(t.parts.some(p=>p.kind==='wheel'&&g.readings?.[p.id]?.contact))tyres[t.id]=true
        }
        seen.set(t.id,g)
      }
      if(!s.prints?.length&&!life.thinking(who)&&!m.doing&&!s.people[who].action&&!m.pending?.length&&
        !m.tasks.some(t=>['waiting','active','thinking','executing'].includes(t.status))&&i>20){
        if(++idle>12)break // Allow signal propagation through several circuit ticks.
      }else idle=0
    }
    // An accepted print job continues independently after the last decision.
    for(let i=0;s.prints?.length&&i<12000&&Date.now()<end;i++)tick(s,.1)
    report(state())
    console.log(JSON.stringify({model,stopped:stopped||(Date.now()>=end?'Deadline':'Finished'),
      answers:records.length,promptTokens:records.reduce((a,r)=>a+r.prompt,0),
      outputTokens:records.reduce((a,r)=>a+r.output,0),...state()}))
    if(stopped&&stopped!=='Answer or time limit')process.exitCode=1
  }finally{dispose(s)}
}
if(process.argv[2]==='--live'){
  const task=process.argv[3]||'car'
  const prompt=tasks[task]||task,limit=Number(process.argv[4])||12
  let prefix=[]
  if(process.argv[5]==='--prefix'){
    const bytes=readFileSync(process.argv[6])
    const [head,...rows]=bytes.toString(bytes[0]===255?'utf16le':'utf8').replace(/^\uFEFF/,'').trim().split(/\r?\n/).map(JSON.parse)
    const count=Number(process.argv[7])
    if(head.prompt!==prompt||!(count>0&&count<=limit&&count<=rows.length)||!rows[count-1].raw)
      throw Error('Use an unchanged prefix from a trial with the same prompt')
    prefix=rows.slice(0,count)
  }
  await trial(prompt,limit,prefix)
}

// node egg/tests/live_all.mjs                      offline coverage check
// node egg/tests/live_all.mjs --live --run trial  live, never loads a model
// Add --ids id1,id2 or --calls 6. --resume skips finished rows. --replay uses recorded answers.
// Continue capped trials in a new run with --live --from trial --run longer --ids ... --calls 9 --seconds 180.
import assert from 'node:assert/strict'
import {mkdirSync,appendFileSync,existsSync,readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {parseArgs} from 'node:util'
import {setImmediate as flush} from 'node:timers/promises'
import {createWorld,tick,sense} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {god} from '../web/god.js'
import {catalog} from '../web/agenda.js'
import {createSpeech} from '../web/speech.js'
import {step as express} from '../web/express.js'
import {follow} from '../web/cues.js'
import {refreshSky} from '../web/clock.js'
import {setFeelText} from '../web/senses.js'
import {feelText} from '../web/touch.js'
import {ModelQueue,root,host as startHost} from './lab/live_queue.mjs'
import * as scenarios from './lab/live_cases.mjs'
const {cases,setup,start,advance}=scenarios

const bool={type:'boolean'},str={type:'string'}
const {values:opt}=parseArgs({options:{live:bool,hosted:bool,replay:bool,resume:bool,list:bool,
  'require-finished':bool,ids:str,run:str,from:str,calls:str,seconds:str}})
assert(!opt.live||!opt.replay,'Choose either --live or --replay')
const tag=opt.run||'live_all',maxCalls=Number(opt.calls||4),seconds=Number(opt.seconds||100)
assert(/^[a-zA-Z0-9_-]{1,48}$/.test(tag),'Use a simple run name')
if(opt.from)assert(opt.live&&opt.ids&&opt.from!==tag&&/^[a-zA-Z0-9_-]{1,48}$/.test(opt.from),'Use --live, --ids and separate run names')
assert(Number.isInteger(maxCalls)&&maxCalls>0&&maxCalls<=100&&seconds>=1&&seconds<=3600)
const folder=join(root,'work',tag),queue=new ModelQueue()
const append=(file,row)=>appendFileSync(join(folder,file),JSON.stringify(row)+'\n')
function records(file,dir=folder){
  const path=join(dir,file)
  return existsSync(path)?readFileSync(path,'utf8').split(/\r?\n/).filter(Boolean).map(x=>JSON.parse(x)):[]
}
const selected=opt.ids?opt.ids.split(',').map(id=>cases.find(c=>c.id===id)||assert.fail('Unknown case '+id)):cases
assert.equal(new Set(selected).size,selected.length,'Duplicate case id')
const round=x=>Math.round(x*1000)/1000
setFeelText(feelText)
const clock=()=>performance.now()
const atRest=(s,life)=>Object.keys(s.minds).every(n=>{
  const m=s.minds[n],p=s.people[n]
  return !life.thinking(n)&&!m.doing&&!m.pair&&!m.pending?.length&&!m.asks?.length&&!p.action&&!p.queue.length&&!p.air
})

async function run(c,profile,saved,original,prefix){
  // A resumed run can contain several budgets. Use each case's own ending.
  const limit=original?.limits?.calls??(original?.stop==='question limit'?original.questions:
    original?original.questions+1:maxCalls)
  const horizon=original?.limits?.seconds??seconds
  const s=createWorld(),requests=[],log={calls:[],ops:[],words:[],events:[],errors:[]}
  const wall=clock(),before=queue.waitMs
  Object.assign(s,{session:'synthetic',time:3600,rng:17,place:{lat:45,lon:0,name:''}})
  Object.assign(s.sky,{sync:false,hour:14,rate:0,weather:'clear'})
  refreshSky(s)
  Object.assign(s.settings??={},{manner:'order',language:'English',speed:1,heat:1,auto:false,voice:false})
  const model={ready:true,sees:false,room:profile.room,slots:1,label:profile.model}
  const speech=createSpeech(s,()=>{throw Error('Unexpected voice request')})
  // Freeze each question as it leaves the simulated worker, just like socket.send().
  function brain(kind,context){
    const data=JSON.parse(JSON.stringify(context))
    return new Promise((resolve,reject)=>requests.push({kind,data,resolve,reject,at:s.time}))
  }
  const life=createLife(s,{model:()=>model,ready:()=>true,demo:()=>false,eyes:()=>null,
    picture:()=>null,engaged:()=>false,changed(){},brain,speak:speech.speak})
  const host=god(s,life)
  setup(s,life,c)
  sense(s)
  const begin=s.time,offset={},captions=new Set()
  let eventId=s.eventId||0
  for(const [name,m] of Object.entries(s.minds))offset[name]=m.results||0
  function collect(){
    for(const [name,m] of Object.entries(s.minds)){
      const count=(m.results||0)-(offset[name]||0)
      if(count>0)for(const row of m.practice.slice(-count))log.ops.push({...row,name})
      offset[name]=m.results||0
      if(m.error&&!log.errors.includes(m.error))log.errors.push(m.error)
    }
    for(const row of s.events||[])if(row.id>eventId){
      eventId=row.id;log.events.push({...row})
    }
    if(s.caption&&!captions.has(s.caption.id)){
      captions.add(s.caption.id)
      const {who,text,at}=s.caption
      log.words.push({who,text,at})
    }
  }
  function step(){
    const dt=.05
    speech.step(dt,dt);express(s,dt);follow(s,dt);tick(s,dt);life.step(dt);host.step()
    collect();advance(s,life,c,log)
  }
  start(s,life,c)
  await flush()
  let idle=0,stop='idle',cursor=0
  const pendingNow=()=>requests.map(({kind,data})=>[kind,data.name])
  function checkRecording(row){
    assert.equal(cursor,saved.length,c.id+' unused decisions')
    assert.equal(round(s.time-begin),row.elapsed,c.id+' changed duration')
    // Compare the same JSON representation that was recorded. Some operations
    // have an undefined target, which is omitted when written to JSONL.
    for(const key of ['ops','words','events','errors'])
      assert.deepEqual(JSON.parse(JSON.stringify(log[key])),row[key],c.id+' changed '+key)
    assert.deepEqual(pendingNow(),row.pending,c.id+' changed pending queue')
  }
  let verified=!prefix
  while(s.time-begin<horizon){
    if(!verified&&round(s.time-begin)>=prefix.elapsed){
      checkRecording(prefix)
      for(const entry of saved)append('raw.jsonl',{...entry,from:opt.from})
      verified=true
    }
    if(requests.length){
      if(!opt.live&&!opt.replay){stop='offline';break}
      if(cursor>=limit){stop='question limit';break}
      const {kind,data,resolve,reject,at}=requests.shift(),name=data.name
      let a
      if(saved&&(!verified||original)){
        const entry=saved[cursor]
        assert(entry&&entry.turn===cursor+1&&entry.kind===kind&&entry.name===name&&entry.at===round(at-begin),
          c.id+' decision '+(cursor+1)+' diverged from recording')
        a=entry
      }else{
        a=await queue.ask(kind,data)
        append('raw.jsonl',{case:c.id,turn:cursor+1,kind,name,at:round(at-begin),...a})
      }
      cursor++
      // Queue contention is outside the test. Let the real body keep acting
      // during the measured inference time, including any interrupted action.
      for(let i=0;i<Math.round(a.ms/50);i++)step()
      log.calls.push({kind,name,at,ms:a.ms,reply:structuredClone(a.reply),error:a.error})
      if(a.ok)resolve(structuredClone(a.reply))
      else reject(Error(a.error))
      await flush();collect()
      if(!a.ok){
        stop=a.error||'model error'
        if(opt.live&&/deadline|timed out|unavailable or changed/.test(stop))await queue.close()
        break
      }
      idle=0
    }
    step()
    await flush()
    if(!requests.length&&atRest(s,life)&&!s.lines2?.length){
      if(++idle>=20&&s.time-begin>=(c.minSeconds||0))break
    }else idle=0
  }
  if(s.time-begin>=horizon)stop='world time limit'
  const elapsed=round(s.time-begin)
  if(!opt.live&&!opt.replay)return {id:c.id,stop,elapsed,requests:requests.length,ops:log.ops.length}
  assert(verified,c.id+' did not reach previous endpoint')
  const pending=pendingNow()
  if(original){
    checkRecording(original)
    assert.equal(stop,original.stop,c.id+' changed stop')
  }
  const result=scenarios.evaluate(s,c,{...log,stop,pending})
  const ms=log.calls.reduce((sum,a)=>sum+a.ms,0)
  const tasks=Object.entries(s.minds).flatMap(([name,m])=>m.tasks.map(({status,result})=>({name,status,result})))
  return {id:c.id,activity:c.activity,mode:c.mode,text:c.text,...result,stop,elapsed,
    limits:original?.limits??(original?undefined:{calls:limit,seconds:horizon}),
    continued:original?.continued??(prefix?{from:opt.from,turns:prefix.questions}:undefined),
    modelSeconds:round(ms/1000),wallSeconds:original?.wallSeconds??round((prefix?.wallSeconds||0)+(clock()-wall-queue.waitMs+before)/1000),
    questions:cursor,pending,tasks,...log}
}

const yes=v=>v===true?'yes':v===false?'no':'?'
const header='Case                     Words    Done    Calls   LM s  World s   Outcome / evidence'
const words=r=>!r.words.length?'silent':r.match==null&&r.evidence?.claims?.some(q=>q.match===true)?'part':yes(r.match)
const row=r=>[r.id.padEnd(24),words(r).padEnd(8),(yes(r.finished)+(r.evidence?.status==='achieved-pending'?'+':r.evidence?.status==='achieved-error'?'!':'')).padEnd(7),
  String(r.questions).padStart(4),r.modelSeconds.toFixed(1).padStart(6),r.elapsed.toFixed(1).padStart(7),
  ' ',r.reason?.includes(r.stop)||r.stop==='idle'?'':r.stop,r.reason||''].filter(Boolean).join(' ').trimEnd().replace(/[\r\n]+/g,' ')
async function main(){
  assert(cases.length>=40&&new Set(cases.map(c=>c.id)).size===cases.length)
  for(const k of Object.keys(catalog))for(const mode of ['solo','together'])
    assert(cases.some(c=>c.activity===k&&c.mode===mode),k+' '+mode+' absent')
  if(opt.list){for(const c of selected)console.log(c.id,c.text);return}
  if(!opt.live&&!opt.replay){
    const checked=[]
    for(const c of selected)checked.push(await run(c,{room:48000,model:'offline'}))
    for(const check of checked)assert(check.requests>0,check.id+' did not reach the decision boundary')
    console.log(checked.length,'offline situations,',Object.keys(catalog).length,'activities × two modes,',
      checked.filter(c=>c.requests).length,'reached a decision. fail 0')
    return
  }
  const old=records('cases.jsonl'),prior=new Map(old.map(v=>[v.id,v]))
  if(opt.live&&!opt.resume&&existsSync(folder))throw Error('Run exists. Use a new --run or --resume')
  if(opt.replay&&!old.length)throw Error('No completed cases to replay')
  mkdirSync(folder,{recursive:true})
  const raw=records('raw.jsonl'),byCase=Map.groupBy(raw,r=>r.case)
  const todo=selected.filter(c=>opt.replay?prior.has(c.id):!prior.has(c.id))
  const source=opt.from&&join(root,'work',opt.from)
  const prefixes=new Map(source?records('cases.jsonl',source).map(v=>[v.id,v]):[])
  const earlier=source&&Map.groupBy(records('raw.jsonl',source),r=>r.case)
  if(source)for(const c of todo){
    const p=prefixes.get(c.id)
    assert(['question limit','world time limit'].includes(p?.stop)&&p.questions<maxCalls&&p.elapsed<seconds&&
      earlier.get(c.id)?.length===p.questions,'Need a capped case and larger limits for '+c.id)
  }
  if(opt.live&&todo.some(c=>byCase.has(c.id)))throw Error('Interrupted raw record. Preserve it and use a new --run for unfinished cases.')
  const config=join(folder,'model.json')
  const profile=opt.live&&todo.length?await queue.open():JSON.parse(readFileSync(config,'utf8'))
  if(opt.live){
    if(source)assert.deepEqual(profile,JSON.parse(readFileSync(join(source,'model.json'),'utf8')),'Different model or schema')
    assert.equal(profile.profile==='require-finished',!!opt['require-finished'],'Unexpected schema variant')
    if(existsSync(config)){
      const priorProfile=JSON.parse(readFileSync(config,'utf8'))
      assert.equal(priorProfile.model,profile.model)
      assert.equal(priorProfile.profile,profile.profile,'Use separate run names for variants')
    }
    else writeFileSync(config,JSON.stringify(profile))
  }
  console.log(header)
  const rows=[]
  for(const c of todo){
    const r=await run(c,profile,opt.replay?byCase.get(c.id)||[]:earlier?.get(c.id),prior.get(c.id),prefixes.get(c.id))
    if(opt.live)append('cases.jsonl',r)
    rows.push(r);console.log(row(r))
  }
  await queue.close()
  if(opt.replay)writeFileSync(join(folder,'replay.jsonl'),rows.map(r=>JSON.stringify(r)).join('\n')+'\n')
  const table=[header,...(opt.live?[...old,...rows]:rows).map(row)].join('\n')+'\n'
  const key='Words: part = some claims verified, others unclear. ? = unverified. Done: yes+ = observed, follow-up open. yes! = observed, follow-up failed. ? = unresolved. LM time excludes slot waits.\n'
  writeFileSync(join(folder,opt.live?'table.txt':'replay.txt'),table+key)
  console.log(key.trim())
  console.log(rows.length,'cases,',rows.reduce((n,r)=>n+r.questions,0),'questions,',
    rows.filter(r=>r.finished===true).length,'finished,',rows.filter(r=>r.match===false).length,'contradictions')
}
if(opt.live&&!opt.hosted)await startHost()
else try{await main()}finally{await queue.close();if(opt.hosted)process.stdin.destroy()}

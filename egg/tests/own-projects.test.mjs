// A resident's own projects: opened from their own goal, moved only by what the engine confirms, kept in the save,
// after every order of the host, and seen by the other resident only when shared. Engine, store and prompt text are real.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,tick,upgrade} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {record} from '../web/activities.js'
import {MOST,OPEN,closeProject,describe,measure,openProject,readSteps} from '../web/projects.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const pause=()=>new Promise(r=>setImmediate(r)),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const nothing={do:'nothing',minutes:1}
const evidence=turns=>{
  const run=spawnSync('py',['-3.11','-X','utf8',new URL('./lab/evidence.py',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],{input:JSON.stringify(turns),encoding:'utf8',maxBuffer:1<<26})
  assert.equal(run.status,0,run.stderr);return JSON.parse(run.stdout)
}
function world(){
  const s=createWorld();s.settings={...s.settings,auto:true,manner:'order',voice:false}
  Object.assign(s.people.Leo,{x:-.5,z:2});Object.assign(s.people.Nia,{x:2,z:1})
  s.minds.Leo.initiative=true;s.minds.Nia.initiative=false
  return s
}
// free: what Leo answers in his free time. bed: his choice at the garden beds.
function mk(s,mind,seen,free,bed=()=>'plant'){
  return createLife(s,{mind,brain:async(kind,c)=>{
    seen.push({kind,name:c.name,at:s.time,c:structuredClone(c)})
    if(kind==='choose')return c.name==='Leo'&&free(c)||{...nothing}
    if(kind==='step'){const want=bed(c);return {next:want&&c.options.find(o=>o.startsWith(want))||'finished here'}}
    if(kind==='hear'&&/forget/.test(c.text))return {kind:'chat',reply:'Forgotten.',forget:'songs'}
    if(kind==='hear')return /raise|clap/i.test(c.text)?{kind:'order',steps:[{do:'clap'}],finished:true}:{kind:'answer',answer:'Yes.',finished:true}
    if(kind==='act')return {steps:[],then:'finished'}
    if(kind==='note')return {text:'The beds are planted.'}
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
}
async function run(s,life,seconds,until){
  let days=0,hour=s.sky.hour
  for(let t=0;t<seconds&&!until?.();t+=.05){tick(s,.05);life.step(.05);if(s.sky.hour<hour)days++;hour=s.sky.hour;await pause()}
  return days
}
const settled=async s=>{for(let i=0;i<400&&Object.values(s.minds).some(m=>m.mindPending?.length);i++)await sleep(10)}
const at=(s,title)=>s.minds.Leo.projects?.find(p=>p.title===title)?.steps.map(q=>q.have)

test('an own project over several game days: opened, measured, interrupted by the host, saved, finished',async()=>{
  let s=world();s.sky.sync=false;s.sky.rate=8  // One game day is three minutes here.
  const bridge=mindBridge(),seen=[],leo=s.minds.Leo.residentId,nia=s.minds.Nia.residentId
  let phase='goal',planted=0
  const free=c=>{
    if(phase==='goal'){phase='open';return {...nothing,goal:'Green corner'}}
    if(phase==='open'&&c.options.includes(OPEN)){phase='idle';return {do:OPEN,idea:'plant 2 beds; water 1 bed',with:'Nia'}}
    const on=c.options.find(o=>o.startsWith('go on with own project'))
    if(phase==='work'&&on){planted=0;return {do:on}}
    return {...nothing}
  }
  const bed=()=>planted++?'':phase==='work'?'plant':''
  try{
    let life=mk(s,bridge.mind,seen,free,bed),days=await run(s,life,600,()=>s.minds.Leo.projects?.length)
    assert.deepEqual(at(s,'Green corner'),[0,0],'opened with its steps')
    await settled(s)
    // Talk and idle time move nothing. Nor does Nia's work.
    life.hear('Leo','Room','Leo, how is your project going?','Leo')
    await run(s,life,20);record(s,'Nia','garden','planted a tomato');days+=await run(s,life,170)
    assert.deepEqual(at(s,'Green corner'),[0,0])
    const asked=seen.find(q=>q.kind==='hear'&&/project/.test(q.c.text))
    assert.match(evidence([asked])[0],/Your own projects: “Green corner”: plant 2 beds 0 of 2; water 1 bed 0 of 1 \(shared\)\./)
    // The work itself, stopped by an order before the seed is in the bed.
    phase='work'
    await run(s,life,300,()=>s.minds.Leo.doing?.kind==='garden'&&s.people.Leo.action)
    assert.equal(s.minds.Leo.doing?.kind,'garden')
    const from=seen.length
    life.hear('Leo','Room','Leo, clap your hands.','Leo')
    await run(s,life,120,()=>s.minds.Leo.tasks.some(r=>r.must&&r.status==='done'))
    assert.ok(s.minds.Leo.tasks.some(r=>r.must&&r.status==='done'),'the order is done')
    assert.deepEqual(at(s,'Green corner'),[0,0],'the order came before the project')
    assert.ok(!seen.slice(from).some(q=>q.kind==='act'&&q.c.must&&q.c.ownProjects),'an order turn carries no project')
    days+=await run(s,life,400,()=>at(s,'Green corner')?.[0]===1)
    assert.deepEqual(at(s,'Green corner'),[1,0]);assert.equal(s.garden.filter(Boolean).length,1)
    phase='idle';await settled(s)
    // What the two can read of it.
    const hers=(await bridge.peek(nia,{words:'corner'})).social
    assert.deepEqual(hers.map(r=>[r.kind,r.mine,r.by,r.text]),[['project',false,leo,'Green corner (plant 2 beds 1 of 2; water 1 bed 0 of 1)']])
    life.hear('Nia','Room','Nia, what grows in the green corner?','Nia');await run(s,life,20,()=>seen.at(-1).name==='Nia'&&seen.at(-1).kind==='hear')
    assert.match(evidence([seen.findLast(q=>q.name==='Nia'&&q.kind==='hear')])[0],/Shared project with Leo: Green corner \(plant 2 beds 1 of 2/)
    // Saved, closed and opened again.
    s=JSON.parse(JSON.stringify(s));upgrade(s);await bridge.reopen();life=mk(s,bridge.mind,seen,free,()=>planted++?'':s.minds.Leo.projects?.[0].steps[0].have<2?'plant':'water')
    assert.deepEqual(at(s,'Green corner'),[1,0])
    days+=await run(s,life,200);assert.deepEqual(at(s,'Green corner'),[1,0],'a reload counts nothing twice')
    phase='work';days+=await run(s,life,900,()=>!s.minds.Leo.projects)
    assert.equal(s.minds.Leo.projects,undefined,'finished and off the list')
    assert.ok(days>=2,days+' days');await settled(s)
    assert.equal((await bridge.peek(nia,{words:'corner'})).social[0].status,'kept')
    assert.match((await bridge.peek(nia,{words:'corner'})).social[0].text,/plant 2 beds done; water 1 bed done/)
    assert.ok(s.minds.Leo.story.some(l=>/Your own project is finished/.test(l)))
  }finally{await bridge.close()}
})

test('a private project stays with its maker; he can drop it; an older save brings it back as it was',async()=>{
  const s=world(),bridge=mindBridge(),seen=[],leo=s.minds.Leo.residentId,nia=s.minds.Nia.residentId
  let drop=false
  s.minds.Leo.goal='Quiet songs'
  const free=c=>c.options.includes(OPEN)?{do:OPEN,idea:'play 2 songs'}:drop&&{do:c.options.find(o=>o.startsWith('drop own project'))}
  try{
    const life=mk(s,bridge.mind,seen,free)
    await run(s,life,60,()=>s.minds.Leo.projects);await settled(s)
    assert.deepEqual((await bridge.peek(nia,{words:'quiet songs'})).social,[])
    assert.equal((await bridge.peek(leo,{words:'quiet songs'})).social[0].private,true)
    const old=JSON.parse(JSON.stringify(s))
    drop=true;await run(s,life,200,()=>!s.minds.Leo.projects);await settled(s)
    assert.equal(s.minds.Leo.projects,undefined)
    assert.equal((await bridge.peek(leo,{words:'quiet songs'})).social[0].status,'dropped')
    drop=false;await bridge.reopen()
    const again=mk(old,bridge.mind,seen,free);await run(old,again,5);await settled(old)
    assert.equal(old.minds.Leo.projects.length,1)
    assert.equal((await bridge.peek(leo,{words:'quiet songs'})).social[0].status,'open')
    // A word to forget takes the project with it.
    again.hear('Leo','Leo','Leo, forget everything about songs.','Leo');await run(old,again,20,()=>!old.minds.Leo.projects);await settled(old)
    assert.equal(old.minds.Leo.projects,undefined)
    assert.deepEqual((await bridge.peek(leo,{words:'quiet songs'})).social,[])
  }finally{await bridge.close()}
})

test('only own confirmed results count, each once; a house counts when it stands',()=>{
  const s=createWorld(),m=s.minds.Leo
  record(s,'Leo','garden','planted a tomato')
  const {project:p}=openProject(s,'Leo','Yard','plant 2 beds; build a shed; draw 1 picture')
  assert.deepEqual(p.steps.map(q=>q.kind),['garden','site','draw'])
  const have=()=>p.steps.map(q=>q.have)
  assert.deepEqual(measure(s,'Leo'),[]);assert.deepEqual(have(),[0,0,0],'nothing from before')
  record(s,'Leo','garden','watered the tomato');record(s,'Leo','draw','left a drawing unfinished');record(s,'Nia','garden','planted a tomato')
  measure(s,'Leo');assert.deepEqual(have(),[0,0,0])
  // Work of an order is the host's, also when its result lands as it ends.
  m.doing={kind:'garden',must:true};measure(s,'Leo');record(s,'Leo','garden','planted a tomato');m.doing=null
  measure(s,'Leo');assert.deepEqual(have(),[0,0,0])
  record(s,'Leo','garden','planted a tomato');measure(s,'Leo');measure(s,'Leo');assert.deepEqual(have(),[1,0,0])
  record(s,'Leo','site','sent “Shed” to the flying printer');measure(s,'Leo');assert.deepEqual(have(),[1,0,0],'sent is not built')
  m.doing={kind:'task',must:true};measure(s,'Leo')
  record(s,'Leo','site','“Barn” now stands outside');measure(s,'Leo');assert.deepEqual(have(),[1,0,0])
  record(s,'Leo','site','“Shed” now stands outside');measure(s,'Leo');assert.deepEqual(have(),[1,1,0])
  assert.match(describe(p),/plant 2 beds 1 of 2; build a shed done; draw 1 picture 0 of 1/)
})

test('limits and wrong steps are refused with the reason; no project leaves no trace',()=>{
  const s=createWorld(),m=s.minds.Leo
  const before=JSON.stringify(m);measure(s,'Leo');assert.equal(JSON.stringify(m),before)
  assert.match(openProject(s,'Leo','Peace','think about life').why,/cannot measure “think about life”/)
  assert.match(openProject(s,'Leo','Peace','').why,/no steps/)
  assert.match(readSteps('plant 900 herbs').why,/1 to 20/)
  assert.equal(JSON.stringify(m),before)
  assert.deepEqual(readSteps('1. plant three herbs 2. build a tower 5 metres high, then write a note').steps.map(q=>[q.kind,q.need]),[['garden',3],['site',1],['write',1]])
  for(let i=0;i<MOST;i++)assert.ok(openProject(s,'Leo','P'+i,'cook 1 soup').project)
  assert.match(openProject(s,'Leo','P9','cook 1 soup').why,/already have 3/)
  assert.equal(m.projects.length,3)
  for(const p of m.projects)closeProject(m,p)
  assert.equal(m.projects,undefined)
})

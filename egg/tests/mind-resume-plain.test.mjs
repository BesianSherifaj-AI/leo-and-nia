// Work without a machine is put aside for an order of the host and taken up again. Engine, store and the
// text a resident reads are the real ones; only the choices are scripted. Printer: mind-continuity.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {checkpoint} from '../web/taskcontext.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const pause=()=>new Promise(r=>setImmediate(r)),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const evidence=turns=>{
  const run=spawnSync('py',['-3.11','-X','utf8',new URL('./lab/evidence.py',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],{input:JSON.stringify(turns),encoding:'utf8',maxBuffer:1<<26})
  assert.equal(run.status,0,run.stderr);return JSON.parse(run.stdout)
}
const settled=async m=>{for(let i=0;i<400&&m.mindPending?.length;i++)await sleep(10);assert.equal(m.mindPending?.length||0,0,'the store has every row')}
const bring=what=>[{do:'take',what},{do:'go',to:'table'},{do:'drop'}]
const did=(s,op,what)=>s.minds.Leo.practice.filter(r=>r.op===op&&r.ok&&(!what||(r.target+' '+r.result).includes(what)))
// What a resident can read of the work so far: the summary from the store and the results of this work.
const told=c=>[c.recall?.resume?.summary,...(c.done||[])].join(' ')
// Brings what the text of the turn does not say is brought already.
const carrier=(kind,c)=>{
  const text=told(c),left=['cube','ball'].find(w=>!new RegExp('Released '+w).test(text))
  return left?{steps:bring(left),then:'keep going',nextStep:left==='cube'?'fetch the ball':'see whether both are there'}:{steps:[],then:'finished'}
}
const lines=[['floor','line 20 60 60 60'],['wall','line 60 60 60 30'],['roof','line 60 30 20 30']]
const cases={
  errand:{
    name:'an errand on order',order:'Leo, bring the cube and the ball to the table.',hear:{kind:'order',steps:bring('cube'),finished:false},act:carrier,
    cut:s=>did(s,'take').length===2,             // On the way with the second thing: two steps of the plan are open.
    title:/bring the cube and the ball/,private:/Both hands hold the cube|Released cube/,
    once(s){assert.deepEqual([did(s,'take','cube').length,did(s,'take','ball').length,did(s,'drop').length],[1,1,2])},
  },
  own:{
    name:'own steps, chosen freely',choose:{do:'own steps',idea:'put the cube and the ball on the table'},act:carrier,
    cut:s=>did(s,'drop').length===1,             // Between two decisions: only the text says what is brought already.
    title:/put the cube and the ball/,private:/Both hands hold the cube|Released cube/,
    once(s){assert.deepEqual([did(s,'take','cube').length,did(s,'take','ball').length,did(s,'drop').length],[1,1,2])},
  },
  cook:{
    name:'cooking on order',order:'Leo, cook potato soup.',hear:{kind:'order',steps:[{do:'start',activity:'cook',idea:'soup'}],finished:false},
    act:(kind,c)=>/: finished/.test((c.done||[]).at(-1))?{steps:[],then:'finished'}:{steps:[{do:'start',activity:'cook',idea:'soup'}],then:'keep going'},
    cut:s=>s.pot,title:/cook potato soup/,private:/my soup/,
    once(s){assert.deepEqual([did(s,'cook').length,did(s,'eat').length,s.pot??null],[1,1,null])},
  },
  draw:{
    name:'a drawing, chosen freely',choose:{do:'drawing or painting',idea:'a house'},
    cut:s=>did(s,'draw').length===1&&s.people.Leo.action?.op==='draw',
    title:/a house/,private:/ink dark line/,
    once(s){assert.deepEqual(lines.map(([part])=>did(s,'draw',part).length),[1,1,1])},
  },
}
function rig(s,b,seen,job){
  return createLife(s,{mind:b.mind,brain:async(kind,c)=>{
    seen.push({kind,at:s.time,c:structuredClone(c)})
    const away=/telescope|bench/.exec(c.text||c.task||'')?.[0]
    if(away&&kind==='hear')return {kind:'order',steps:[{do:'go',to:away}],finished:false}
    if(away&&kind==='act')return /go to piano/.test((c.done||[]).join())||away!=='bench'?{steps:[],then:'finished'}:{steps:[{do:'go',to:'piano'}],then:'keep going'}
    if(c.name!=='Leo')return {mode:'pass'}
    if(kind==='hear')return job.hear
    if(kind==='act')return job.act(kind,c)
    if(kind==='cook')return {put:['potato','water'],seconds:36,then:'eat it',dish:'my soup'}
    if(kind==='choose')return {do:c.options.find(o=>o.startsWith('go on with: '))||job.choose?.do,with:'alone',minutes:0,...(job.choose?{idea:job.choose.idea}:{})}
    if(kind==='stroke'){
      const i=(c.done||[]).filter(l=>/ink/.test(l)).length,[part,d]=lines[i]
      return {title:'House',strokes:[{d,part}],then:i===2?'finished':'keep going'}
    }
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:16384,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
}
const rows=b=>b.calls.filter(c=>c.op==='event').flatMap(c=>c.rows).filter(r=>r.type==='task')
async function until(s,life,done,what,frames=6000){
  for(let i=0;i<frames;i++){if(done())return;tick(s,.05);life.step(.05);await pause()}
  assert.fail('never happened: '+what+' '+JSON.stringify(s.minds.Leo.tasks.map(r=>[r.text,r.status,r.result])))
}
const ended=(s,job)=>s.minds.Leo.tasks.some(r=>job.title.test(r.text)&&r.status==='done')
// Runs until the host's order has put the work aside. Returns the save from before the order, too.
async function interrupted(job){
  const s=createWorld();s.settings={...s.settings,auto:!!job.choose,manner:'order',voice:false};s.pantry.potato=6
  if(job.choose)s.minds.Leo.initiative=true
  const b=mindBridge(),seen=[];await b.peek(s.minds.Leo.residentId)
  const life=rig(s,b,seen,job),m=s.minds.Leo
  if(job.order)life.hear('Leo','Room',job.order,'Leo')
  let before
  await until(s,life,()=>{if(!before&&s.time>2)before=JSON.parse(JSON.stringify(s));return job.cut(s)},'the middle of the work')
  const from=seen.length
  life.hear('Leo','Room','Leo, go to the bench and then go to the piano.','Leo')
  await until(s,life,()=>m.tasks.some(r=>r.status==='paused'&&r.ctx),'put aside')
  await settled(m)
  const row=rows(b).findLast(r=>r.status==='suspended')
  return {s,b,seen,life,before,from,row}
}
async function story(key,restart){
  const job=cases[key],r=await interrupted(job)
  let {s,b,seen,life}=r
  life.hear('Nia','Room','Nia, go to the telescope.','Nia')
  if(restart){
    // The game is closed while the work is put aside and opened again from its save.
    s=JSON.parse(JSON.stringify(s));await b.reopen();life=rig(s,b,seen,job)
  }
  await until(s,life,()=>ended(s,job)&&s.minds.Nia.tasks.every(q=>q.status==='done'),'the work is finished')
  await settled(s.minds.Leo)
  const turns=seen.slice(r.from),leo=turns.filter(q=>q.c.name==='Leo')
  return {...r,s,job,leo,nia:turns.filter(q=>q.c.name==='Nia'),back:leo.filter(q=>q.c.recall?.resume)}
}

for(const key of ['errand','own','cook','draw'])for(const restart of [false,true])
test(cases[key].name+' is put aside and taken up again'+(restart?', across a restart':''),{timeout:60000},async()=>{
  const {s,b,row,job,leo,nia,back}=await story(key,restart)
  try{
    // The checkpoint.
    assert.match(row.title,job.title)
    // Nothing of it is in the turns of the order in between, except that it waits.
    const away=leo.filter(q=>/bench/.test(q.c.text||q.c.task||''))
    assert.deepEqual(away.map(q=>q.kind),['hear','act','act'])
    for(const q of away){assert.equal(q.c.recall?.resume,undefined);assert.doesNotMatch((q.c.done||[]).join(' '),job.private)}
    // The body's own last three results are in every turn, whatever they were for.
    const read=evidence([away[1]])[0].replace(/^Recently, body results:.*$/m,'')
    assert.match(read,/Put aside for later: /);assert.doesNotMatch(read,/You are back at work/)
    assert.doesNotMatch(read,job.private)
    // Finished, and nothing was done twice.
    job.once(s)
    assert.ok(s.minds.Leo.tasks.every(q=>q.status==='done'))
    assert.deepEqual(rows(b).filter(r=>r.id===row.id).map(r=>r.status).at(-1),'done')
    assert.deepEqual((await b.peek(s.minds.Leo.residentId)).tasks,[])
    // Back at the work: the summary comes once or twice, short, and then no more.
    if(key!=='draw'){
      assert.ok(back.length>=1&&back.length<=2,back.length+' turns carried the checkpoint')
      const [again]=evidence([back[0]])
      assert.equal(again.split('You are back at work you had put aside').length,2)
      assert.match(again,job.title);assert.ok(again.length<6000,again.length+' characters')
      assert.equal(back[0].c.recall.resume.summary,row.summary)
    }
    // Nia sees none of it.
    assert.ok(nia.some(q=>q.kind==='hear'))
    for(const q of nia)assert.deepEqual([q.c.recall?.resume,q.c.recall?.tasks],[undefined,undefined])
    for(const text of evidence(nia.filter(q=>['hear','act'].includes(q.kind))))assert.doesNotMatch(text,/You are back at work|Put aside for later/)
    assert.deepEqual((await b.peek(s.minds.Nia.residentId)).tasks,[])
  }finally{await b.close()}
})

test('the checkpoint says what the engine confirmed, what is open and what comes next',{timeout:60000},async t=>{
  for(const key of ['errand','own','cook','draw'])await t.test(cases[key].name,async()=>{
    const {b,row}=await interrupted(cases[key])
    try{
      if(key==='errand'){
        assert.match(row.summary,/^Confirmed: .*Released cube from both hands.*Right hand holds ball/)
        assert.deepEqual(row.checkpoint.steps,[...bring('cube'),{do:'take',what:'ball'}])
        assert.deepEqual(row.checkpoint.left,['go table','drop'])
        assert.equal(row.checkpoint.next,'see whether both are there')
        assert.match(row.summary,/Still to do when you left: go table, drop/)
      }
      if(key==='own')assert.match(row.summary,/^So far: .*Released cube from both hands/)
      if(key==='cook'){assert.deepEqual(row.checkpoint.left,['cook “my soup”']);assert.match(row.summary,/Still to do when you left: cook “my soup”/)}
      if(key==='draw'){assert.match(row.summary,/floor/);assert.deepEqual(row.checkpoint.left,['draw “a house”'])}
    }finally{await b.close()}
  })
})

test('a dish the kitchen refused is a refusal in the checkpoint and confirms nothing',()=>{
  const s=createWorld(),row={id:'j1',text:'Leo, cook potato soup.'}
  const state={kind:'task',row:'j1',log:[],stepReceipts:{count:2,rows:[{step:{do:'start',activity:'cook'},ok:true,result:''},{step:{put:['potato'],seconds:36,then:'eat it'},ok:false,result:'There is not enough potato'}]}}
  assert.equal(checkpoint(s,'Leo',row,state,{dry:true}).summary,'Last refusal: There is not enough potato')
})

test('an older save does not know the newer checkpoint',{timeout:90000},async t=>{
  for(const key of ['errand','own','cook','draw'])await t.test(cases[key].name,async()=>{
    const job=cases[key],{b,seen,before,row}=await interrupted(job)
    try{
      const id=before.minds.Leo.residentId
      assert.equal((await b.peek(id)).tasks.length,1)
      await b.reopen();await b.mind('rebase',{time:before.time})
      assert.deepEqual((await b.peek(id)).tasks,[])
      const from=seen.length,life=rig(before,b,seen,job)
      await until(before,life,()=>ended(before,job)||before.minds.Leo.tasks.length===0&&before.time>90,'the older world goes on')
      // Work of their own waits after every start of the game, with what this older world knows of it.
      for(const q of seen.slice(from)){
        if(job.order)assert.deepEqual([q.c.recall?.resume,q.c.recall?.tasks],[undefined,undefined])
        if(q.c.recall?.resume)assert.notEqual(q.c.recall.resume.summary,row.summary)
      }
      assert.deepEqual((await b.peek(id)).tasks,[])
    }finally{await b.close()}
  })
})

// ---------- Open faults, each with its cause. The fixes lie in life.js and wait for its owner. ----------
test('the next step of the work put aside is not the open intention of the order in between',{timeout:60000,
  },async()=>{
  const {b,leo}=await story('errand',false)
  try{
    const away=leo.filter(q=>q.kind==='act'&&/bench/.test(q.c.task))
    assert.ok(away.length)
    for(const q of away)assert.equal(q.c.nextStep,'')
    assert.doesNotMatch(evidence([away[0]])[0],/Your open intention.*see whether both are there/)
  }finally{await b.close()}
})
test('cooking that an order interrupted goes on by itself and is not reported as a refusal',{timeout:60000,
  todo:'life.js suspend() keeps b.served although the pot is gone; agenda.js cook() then ends with “No cooking result”'},async()=>{
  const {s,b,leo}=await story('cook',false)
  try{
    for(const q of leo)assert.doesNotMatch((q.c.done||[]).join(' '),/No cooking result/)
    assert.equal(s.minds.Leo.practice.filter(r=>r.op==='cook').length,1)
  }finally{await b.close()}
})

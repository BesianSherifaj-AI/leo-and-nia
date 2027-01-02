// Work without a machine is put aside for an order of the host and taken up again. Engine, store and the
// text a resident reads are the real ones; only the choices are scripted. Printer: mind-continuity.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,enqueue,halt,tick} from '../web/engine.js'
import {createLife,goalFor} from '../web/life.js'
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
  // Keep Nia's route to the telescope clear of Leo leaving the table for the bench.
  if(job===cases.own)s.people.Nia.z=-2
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
      b.slow(500)  // The last row of finished work is then still on its way when the work itself is over.
      const from=seen.length,life=rig(before,b,seen,job)
      await until(before,life,()=>ended(before,job)||before.minds.Leo.tasks.length===0&&before.time>90,'the older world goes on')
      // Work of their own waits after every start of the game, with what this older world knows of it.
      for(const q of seen.slice(from)){
        if(job.order)assert.deepEqual([q.c.recall?.resume,q.c.recall?.tasks],[undefined,undefined])
        if(q.c.recall?.resume)assert.notEqual(q.c.recall.resume.summary,row.summary)
      }
      await settled(before.minds.Leo)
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
test('cooking that an order interrupted goes on by itself and is not reported as a refusal',{timeout:60000},async()=>{
  const {s,b,leo,back}=await story('cook',false)
  try{
    for(const q of leo)assert.doesNotMatch((q.c.done||[]).join(' '),/No cooking result/)
    assert.equal(s.minds.Leo.practice.filter(r=>r.op==='cook').length,1)
    assert.equal(s.pantry.potato,5,'one potato, taken once')
    assert.ok(back.every(q=>q.kind==='act'),'the recipe is not asked for again')
  }finally{await b.close()}
})

// ---------- The pot while its cook is away ----------
// The engine takes a pot without its cook off the stove. Its food waits with the work: it neither cooks nor burns.
const away={text:'Turn around.',steps:[{do:'turn',degrees:45}],fin:true}
function kitchen({then='take it along',direct=false,recipe,act}={}){
  const s=createWorld(),turns=[],asked=[]
  s.settings={...s.settings,auto:false,manner:'order',voice:false};s.pantry.potato=1;s.pantry.carrot=1
  const open=world=>createLife(world,{brain:async(kind,c)=>{
    if(kind==='cook'){asked.push(c.name);return recipe?.(asked.length,c)||{put:['potato','water'],seconds:36,dish:'soup',then}}
    if(kind==='act'){turns.push(c);return act?.(turns.length,c)||{steps:[],then:'finished'}}
    if(kind==='step')return {next:c.options[0]}
    if(kind==='asked')return {answer:'yes, now'}
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:48000,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,changed(){}})
  const k={s,turns,asked,stirred:0,life:open(s),
    // Real stirring time of this resident, measured at the body.
    async run(done,what,frames=6000){
      for(let i=0;i<frames;i++){
        if(done(k.s))return
        const q=k.s.people.Leo.action,was=q?.op==='cook'&&q.began!=null?q.workElapsed:null
        tick(k.s,.05)
        if(was!=null)k.stirred+=(k.s.people.Leo.action===q?q.workElapsed:36)-was
        k.life.step(.05);await pause()
      }
      assert.fail('never happened: '+what+' '+JSON.stringify(k.s.minds.Leo.tasks.map(r=>[r.text,r.status,r.result,r.block?.reason])))
    },
    reload(){k.s=JSON.parse(JSON.stringify(k.s));k.life=open(k.s)},
    get soup(){return k.s.minds.Leo.tasks.find(r=>r.text==='Cook soup.')},
    get cooks(){return k.s.minds.Leo.practice.filter(r=>r.op==='cook')},
    get pot(){let a=k.soup.state||k.s.minds.Leo.doing;while(a.under)a=a.under;return a.pot},
    get dishes(){return k.s.things.filter(t=>t.food).map(t=>[t.food.parts.join(' '),t.food.state])},
  }
  k.life.order('Leo',{text:'Cook soup.',...(direct?{goal:goalFor('cook','soup')}:{steps:[{do:'start',activity:'cook'}],fin:true})})
  return k
}
const stirring=seconds=>s=>s.pot?.by==='Leo'&&s.people.Leo.action?.workElapsed>=seconds
function cookedOnce(k){
  assert.deepEqual(k.cooks.map(r=>r.ok),[true]);assert.deepEqual(k.dishes,[['potato water','done just right']])
  assert.deepEqual([k.s.pantry.potato,k.s.pot??null,k.asked.length],[0,null,1])
  // The first stir of each start shares its tick with the last step to the stove.
  assert.ok(Math.abs(k.stirred-36)<.5,'stirred '+k.stirred+' s in all')
  assert.deepEqual(k.s.minds.Leo.recent.filter(r=>r.kind==='cook').map(r=>r.ok),[true])
  assert.equal(k.s.events.filter(e=>e.kind==='cook').length,1)
}
for(const restart of [false,true])test('the same pot goes on where it was'+(restart?', across a save while it waits':''),async()=>{
  const k=kitchen();await k.run(stirring(20),'stirring')
  k.life.order('Leo',away)
  const held=JSON.parse(JSON.stringify(k.pot))
  assert.deepEqual([k.s.pot??null,k.soup.status,held.parts],[null,'paused',['potato','water']]);assert.ok(held.done>=20)
  if(restart)k.reload()
  await k.run(s=>s.minds.Leo.tasks.find(r=>r.text==='Turn around.').status==='done','the order')
  assert.deepEqual(JSON.parse(JSON.stringify(k.pot)),held,'it does not cook while he is away')
  await k.run(()=>k.soup.status==='done','the soup');cookedOnce(k)
  const plain=kitchen(),real=q=>+/cooked in ([\d.]+) real s/.exec(q.cooks[0].result)[1]
  await plain.run(()=>plain.soup.status==='done','soup without an interruption');cookedOnce(plain)
  assert.ok(real(k)>=real(plain)-.1&&real(k)<real(plain)+4,real(k)+' s, uninterrupted '+real(plain)+' s')
})
test('a save right after the pot is back on the stove keeps the food',async()=>{
  const k=kitchen();await k.run(stirring(20),'stirring');k.life.order('Leo',away)
  for(let i=0;i<6000&&!(k.soup.status==='active'&&k.s.pot);i++){k.life.step(.05);await pause();tick(k.s,.05)}
  assert.ok(k.s.pot,'back at the stove');k.reload()
  k.stirred=20+k.s.people.Leo.action.workElapsed
  await k.run(()=>k.soup.status==='done','the soup')
  assert.deepEqual([k.cooks.length,k.dishes,k.s.pantry.potato],[1,[['potato water','done just right']],0])
})
test('cooking interrupted twice is still one pot and one cooking time',async()=>{
  const k=kitchen()
  for(const at of [8,20]){await k.run(stirring(at),'stirring '+at);k.life.order('Leo',away);await k.run(()=>k.soup.status==='active','back')}
  await k.run(()=>k.soup.status==='done','the soup');cookedOnce(k)
})
test('the second order arrives in the moment the pot is back, before its food is in it',async()=>{
  const k=kitchen();await k.run(stirring(20),'stirring');k.life.order('Leo',away)
  for(let i=0;i<6000&&!(k.soup.status==='active'&&k.s.pot);i++){k.life.step(.05);await pause();tick(k.s,.05)}
  const before=k.pot.done
  k.life.order('Leo',{...away,text:'Turn again.'})
  assert.ok(k.pot.done>=before);assert.deepEqual(k.pot.parts,['potato','water'])
  await k.run(()=>k.soup.status==='done','the soup')
  assert.deepEqual([k.cooks.length,k.dishes,k.s.pantry.potato],[1,[['potato water','done just right']],0])
})
test('an order on the way to the stove takes nothing and the recipe still counts',async()=>{
  const k=kitchen();await k.run(s=>s.people.Leo.action?.op==='cook'&&s.people.Leo.action.began==null,'the last step to the stove')
  k.life.order('Leo',away)
  assert.deepEqual([k.s.pantry.potato,k.s.pot??null,k.pot.begun],[1,null,undefined])
  await k.run(()=>k.soup.status==='done','the soup');cookedOnce(k)
})
test('hands the order filled are his to empty first, and then the same pot goes on',async()=>{
  const k=kitchen({act:(i,c)=>/hand is occupied/.test((c.done||[]).at(-1))?{steps:[{do:'drop'},{do:'start',activity:'cook'}],then:'finished'}:null})
  await k.run(stirring(10),'stirring')
  k.life.order('Leo',{text:'Take the cube.',steps:[{do:'take',what:'cube'}],fin:true})
  await k.run(()=>k.cooks.length,'the soup')
  assert.deepEqual([k.cooks[0].ok,k.dishes,k.s.pantry.potato,k.asked.length],[true,[['potato water','done just right']],0,1])
  assert.ok(Math.abs(k.stirred-36)<.5)
})
for(const direct of [true,false])for(const who of ['Nia','You'])test((who==='You'?'the host':who)+' at the stove is an honest refusal for '+(direct?'a direct order':'a step of a task')+', and the food waits',async()=>{
  let free=false
  const k=kitchen({direct,act:()=>free&&!k.cooks.at(-1).ok?{steps:[{do:'start',activity:'cook'}],then:'finished'}:null});await k.run(stirring(20),'stirring')
  k.life.order('Leo',away)
  const other={parts:['carrot'],by:who,at:k.s.time,seconds:120,state:'raw'};k.s.pot=other
  await k.run(()=>k.cooks.length,'the refusal');const why=k.cooks[0].result
  assert.match(why,/Somebody is using the pot/)
  await k.run(()=>k.soup.block,'the order hears it')
  assert.ok(k.soup.block.reason.startsWith(why))
  // Nobody else's pot becomes his.
  assert.equal(k.s.pot,other);assert.deepEqual(other.parts,['carrot']);assert.equal(k.dishes.length,0);assert.equal(k.s.pantry.potato,0)
  assert.match(k.soup.block.reason,/The food I had begun to cook waits and goes on when I start cooking again$/)
  await k.run(()=>k.soup.status==='paused','the order rests');assert.ok(k.pot.done>=20)
  if(!direct)assert.match(k.turns[0].done.join(' '),/Somebody is using the pot.*begun to cook waits/)
  free=true;k.s.pot=null;k.life.task('Leo','now',k.soup.id)
  await k.run(()=>k.dishes.length,'the soup after Play')
  assert.deepEqual([k.dishes,k.s.pantry.potato],[[['potato water','done just right']],0]);assert.ok(Math.abs(k.stirred-36)<.5)
})
test('the resumed pot taken off the stove again without an order is a failure as before',async()=>{
  const k=kitchen();await k.run(stirring(8),'stirring');k.life.order('Leo',away)
  await k.run(s=>s.minds.Leo.doing?.kind==='cook'&&stirring(12)(s),'stirring again');halt(k.s,'Leo')
  await k.run(()=>k.soup.block,'the failure')
  assert.equal(k.soup.block.reason,'No cooking result');assert.deepEqual([k.cooks.length,k.pot],[0,undefined])
})
test('another cooking order in between gets its own pot, and the first one goes on after it',async()=>{
  const k=kitchen({recipe:i=>i===2?{put:['carrot','water'],seconds:36,dish:'carrots',then:'eat it'}:null})
  await k.run(stirring(20),'stirring')
  k.life.order('Leo',{text:'Cook carrots.',steps:[{do:'start',activity:'cook'}],fin:true})
  await k.run(()=>k.soup.status==='done','the soup')
  assert.deepEqual(k.cooks.map(r=>[r.ok,/“(.*?)”/.exec(r.result)[1]]),[[true,'carrots'],[true,'soup']])
  assert.deepEqual(k.dishes,[['potato water','done just right']])  // The carrots are eaten.
  assert.deepEqual([k.s.pantry.potato,k.s.pantry.carrot,k.asked.length],[0,0,2]);assert.ok(Math.abs(k.stirred-72)<.5,String(k.stirred))
})
test('Nia cooks while his pot waits: two cooks, two dishes, nothing mixed up',async()=>{
  const k=kitchen({recipe:(i,c)=>c.name==='Nia'?{put:['carrot','water'],seconds:20,dish:'carrots',then:'take it along'}:null})
  await k.run(stirring(20),'stirring')
  k.life.order('Leo',{text:'Wait.',steps:[{do:'go',to:'piano'},{do:'wait',seconds:60}],fin:true})
  k.life.order('Nia',{text:'Cook carrots.',steps:[{do:'start',activity:'cook'}],fin:true})
  await k.run(s=>s.minds.Nia.tasks.some(r=>r.status==='done'),'her dish')
  k.life.order('Nia',{text:'Go to the bench.',steps:[{do:'go',to:'bench'}],fin:true})  // The kitchen has one place.
  await k.run(()=>k.soup.status==='done','the soup')
  assert.deepEqual(k.s.things.filter(t=>t.food).map(t=>[t.by,t.food.parts[0]]),[['Nia','carrot'],['Leo','potato']])
  assert.doesNotMatch(JSON.stringify([k.s.minds.Nia.tasks,k.s.minds.Nia.doing]),/"pot":/);assert.ok(Math.abs(k.stirred-36)<.5)
})
test('a handshake in the middle of his own cooking does not cost him the pot',async()=>{
  const k=kitchen();k.soup.must=false;k.soup.from=null;delete k.soup.sourceKind
  await k.run(stirring(10),'stirring')
  enqueue(k.s,'Nia',[{op:'greet',to:'Leo',kind:'handshake',seconds:30}])
  await k.run(s=>s.minds.Leo.aside,'the handshake');assert.deepEqual([k.s.pot??null,k.pot.parts],[null,['potato','water']])
  await k.run(()=>k.soup.status==='done','the soup');cookedOnce(k)
})

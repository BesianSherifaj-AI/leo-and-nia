// A word a resident is told to forget also leaves the remembered sequence that the running task already took up.
// Engine, store and prompt text are real; only the choices are scripted.
import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {mindBridge} from './lab/mind-bridge.mjs'

const pause=()=>new Promise(r=>setImmediate(r)),sleep=ms=>new Promise(r=>setTimeout(r,ms))
const wait={do:'wait',seconds:4},start=activity=>({do:'start',activity})
const soup={put:['potato','water'],seconds:36,then:'eat it'}
const lamp='new assembly tester hand; frame f .23 .015 .086 0 .092 0; frame grip .03 .146 .034 0 .012 0; mount f grip; add b battery on f top; add sw switch on f top -.085 0; add lp lamp on f top .084 0 size .054 .05 .054; power b sw lp; wire sw.out lp.in; test; save; build'
const trip=[{do:'go',to:'table'},{do:'go',to:'bench'}]
const print=[{do:'operate',what:'printer',op:'print',name:'oak plank',count:4},{do:'wait',seconds:16},{do:'operate',what:'printer',op:'take'}]
// order, what the store knows for it, the steps of the first turn, a word it says, the turns that could show it
const courses={
  cooking:{order:'cook potato soup.',steps:[wait,start('cook'),soup],plan:[wait,start('cook')],word:'potato',turn:'cook'},
  workshop:{order:'build a lamp.',steps:[wait,start('computer'),{sheet:lamp}],plan:[wait,start('computer')],word:'battery',turn:'code'},
  body:{order:'go to the table and then go to the bench.',steps:trip,plan:trip.slice(0,1),word:'bench',turn:'act'},
  printer:{order:'print four oak planks.',machine:'printer',steps:print,plan:print.slice(0,2),word:'oak',turn:'act'},
}
const known=({order,steps,machine='body'})=>({type:'skill',machine,intent:order,steps,result:'It worked with a teaspoon',at:1})
const world=()=>{const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false};s.pantry.potato=6;s.time=50;return s}
const evidence=turns=>{
  const run=spawnSync('py',['-3.11','-X','utf8',new URL('./lab/evidence.py',import.meta.url).pathname.replace(/^\/([A-Za-z]:)/,'$1')],{input:JSON.stringify(turns),encoding:'utf8',maxBuffer:1<<26})
  assert.equal(run.status,0,run.stderr);return JSON.parse(run.stdout)
}
const shows=/This worked (?:for you )?before/
function mk(s,mind,seen,course,atOnce){
  return createLife(s,{mind,brain:async(kind,c)=>{
    seen.push({kind,c:structuredClone(c)})
    if(kind==='hear'){
      const word=/forget everything about (\w+)/.exec(c.text)?.[1]
      if(word&&!atOnce)return {kind:'chat',reply:'Forgotten.',forget:word}
      return {kind:'order',steps:structuredClone(course.plan),finished:!['body','printer'].includes(course.name),...(word?{forget:word}:{})}
    }
    if(kind==='act'){
      const left=course.turn==='act'&&course.steps.slice(course.plan.length)
      return left&&!(c.done||[]).some(l=>/bench|Took/.test(l))?{steps:structuredClone(left),then:'finished'}:{steps:[],then:'finished'}
    }
    if(kind==='cook')return {...soup,dish:'my soup'}
    if(kind==='code')return {program:'',say:'',think:'',do:'leave'}
    return {mode:'pass'}
  },ready:()=>true,model:()=>({room:48000,slots:4,ready:true,sees:false,provider:'local'}),demo:()=>false,engaged:()=>false,changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
}
// Leo takes up what worked before. Before the turn that could show it he is told to forget a word.
async function run(name,{word,both,reload,stuck,atOnce}={}){
  const course={name,...courses[name]},b=mindBridge(),seen=[]
  if(atOnce)course.order+=' And forget everything about '+word+'.'  // The same whole sentence worked before.
  let s=world(),fail=false
  const mind=(op,data)=>fail&&op==='event'?Promise.reject(Error('no answer')):b.mind(op,data)
  try{
    const who=both?['Leo','Nia']:['Leo']
    for(const n of who)await b.mind('event',{owner:s.minds[n].residentId,rows:[known(course)]})
    let life=mk(s,mind,seen,course,atOnce)
    const step=async()=>{tick(s,.05);life.step(.05);await pause()}
    const row=n=>s.minds[n].tasks.at(-1)
    for(const n of who)life.hear(n,'Room',n+', '+course.order,n)
    let attached
    if(!atOnce){
      for(let i=0;i<3000&&!who.every(n=>row(n)?.reuse);i++)await step()
      for(const n of who)assert.ok(row(n)?.reuse,n+' took up the remembered sequence')
      attached=structuredClone(row('Leo').reuse)
      fail=!!stuck
      if(word){
        const from=seen.length
        life.hear('Leo','Room','Leo, forget everything about '+word+'.','Leo')
        for(let i=0;i<3000&&!s.minds.Leo.forgetRevision;i++)await step()
        assert.ok(s.minds.Leo.forgetRevision,'he was told in time')
        assert.ok(!seen.slice(from).some(q=>q.c.name==='Leo'&&q.kind===course.turn),'before the turn in question')
      }
    }else for(let i=0;i<3000&&!s.minds.Leo.forgetRevision;i++)await step()
    await pause()
    const now=Object.fromEntries(who.map(n=>[n,structuredClone(row(n)?.reuse)]))
    if(reload){
      for(let i=0;i<400&&s.minds.Leo.mindPending?.length&&!stuck;i++)await sleep(10)
      s=JSON.parse(JSON.stringify(s));await b.reopen();life=mk(s,mind,seen,course,atOnce)
    }
    const turns=()=>seen.filter(q=>q.c.name==='Leo'&&q.kind===course.turn)
    for(let i=0;i<8000&&!turns().length;i++)await step()
    assert.ok(turns().length,'the turn came')
    return {attached,now,after:row('Leo').reuse,read:evidence(turns()).join('\n')}
  }finally{await b.close()}
}

for(const name of ['cooking','workshop']){
  test(name+': a forgotten word takes the remembered sequence out of the work in hand',async()=>{
    for(const more of [{},{reload:true},{stuck:true},{stuck:true,reload:true}]){
      const r=await run(name,{word:courses[name].word,...more}),label=JSON.stringify(more)
      assert.doesNotMatch(r.read,shows,label)
      assert.equal(r.now.Leo,undefined,label);assert.equal(r.after,undefined,label)
    }
  })
  test(name+': another word, or one too short to forget by, leaves it',async()=>{
    for(const word of ['lighthouse','it'])assert.match((await run(name,{word,reload:true})).read,shows,word)
  })
  test(name+': an order that also says to forget does not take the sequence up again',async()=>{
    const r=await run(name,{word:courses[name].word,atOnce:true})
    assert.equal(r.now.Leo,undefined);assert.doesNotMatch(r.read,shows)
    assert.match((await run(name,{word:'me',atOnce:true})).read,shows,'too short to forget by')
  })
  test(name+': a word only its result says counts as it does in the store',async()=>{
    assert.doesNotMatch((await run(name,{word:'teaspoon'})).read,shows)
  })
}
for(const name of ['body','printer']){
  test(name+': no later turn shows the forgotten sequence',async()=>{
    for(const more of [{},{stuck:true}])assert.doesNotMatch((await run(name,{word:courses[name].word,...more})).read,shows)
  })
  test(name+': the task does not keep the forgotten sequence in the save',async()=>{
    const r=await run(name,{word:courses[name].word})
    assert.ok(JSON.stringify(r.attached).includes(courses[name].word));assert.equal(r.now.Leo,undefined)
    assert.ok((await run(name,{word:'lighthouse'})).now.Leo)
  })
}
test('the other resident keeps what they took up for the same order',async()=>{
  const r=await run('body',{word:'bench',both:true})
  assert.equal(r.now.Leo,undefined);assert.deepEqual(r.now.Nia.steps,trip)
})

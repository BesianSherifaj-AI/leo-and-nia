import test from 'node:test'
import assert from 'node:assert/strict'
import {statusLabel,isMessage} from '../web/lang.js'
import {createWorld,tick,upgrade} from '../web/engine.js'
import {createLife,goalFor} from '../web/life.js'
import {god} from '../web/god.js'
import {uv} from '../web/board.js'
import {box} from '../web/strokes.js'
import {mind,rig} from './life-rig.js'

const names=['Leo','Nia'],order='Look at the apple on the Big board and reproduce it together beside the sample.'
const replies=answers=>mind({
  quick:{way:'think'},
  asked:{answer:'yes, now',say:''},
  hear:c=>({kind:'order',task:'Apple',finished:true,reply:'',steps:[{do:'start',activity:'draw',idea:'an apple',together:c.name==='Leo'?'Nia':'Leo'}]}),
  stroke:c=>({strokes:[{d:'line 55 50 95 50',part:c.name,color:'blue'}],then:'finished',title:'Two apples'}),...answers
})
const lifeOf=(s,brain)=>createLife(s,{brain,ready:()=>true,demo:()=>false,engaged:()=>false,changed(){},picture:()=>null,eyes:()=>null,random:()=>.3,monotonic:()=>s.time})

for(const [speed,reload,refusal,spoken] of [[1,false,false],[10,false,false],[10,true,false],[1,false,true],[1,false,false,true]])
test('one shared owner picture at '+speed+'x'+(reload?' with a save mid-stroke':refusal?' with Nia declining':spoken?' using spoken Room chat':''),async()=>{
  let s=createWorld()
  s.settings.speed=speed;s.settings.auto=false
  for(const m of Object.values(s.minds))m.initiative=false
  const model=replies(refusal?{asked:c=>({answer:c.name==='Nia'?'no':'yes, now',say:''})}:{})
  let life=lifeOf(s,model.brain),reloaded=false
  Object.assign(s.people.Leo,{x:-.8,z:-3.34,held:'pen'})
  Object.assign(s.people.Nia,{x:.8,z:-3.34,held:'pen2'})
  const host=god(s,life)
  host.board('ink','wall',[[.46,.5],[.54,.5],[.54,.63],[.46,.63],[.46,.5]],{color:'#ff0000',width:.012,opacity:1,layer:'main'})
  host.board('keep','wall','Sample')
  const sample=JSON.stringify(s.lines)
  host.chat('Room',order,'everyone',true,false,spoken?{spoken:true,manner:'order'}:'order')
  for(let frame=0;frame<60*75/speed;frame++){
    for(let j=0;j<speed;j++){
      tick(s,1/60)
      assert.equal(JSON.stringify(s.lines.slice(0,4)),sample)
      for(const l of s.lines.slice(4)){
        const m=l[7]
        const [x,y,u,v]=box(m.shape),[left,top]=uv(m,[x,y]),[right,bottom]=uv(m,[u,v])
        assert.ok(right<.454||left>.546||bottom<.488||top>.642,'resident ink stays clear of the reference')
      }
    }
    life.step(1/60);await null
    if(reload&&!reloaded&&s.lines.some(l=>l[7]?.trace)){
      s=upgrade(JSON.parse(JSON.stringify(s)));life=lifeOf(s,model.brain);reloaded=true
    }
    if(s.album.length>1)assert.equal(s.lines.slice(4).filter(l=>!l[7].trace).length,refusal?1:2)
  }
  assert.equal(reloaded,reload)
  assert.deepEqual(model.asked.filter(([k])=>k==='asked').map(([,c])=>c.name).sort(),names)
  for(const n of names){
    assert.equal(s.minds[n].tasks.length,1)
    assert.equal(s.minds[n].tasks[0].sourceKind,'owner')
    assert.equal(s.minds[n].tasks[0].status,n==='Nia'&&refusal?'failed':'done')
  }
  assert.deepEqual(s.lines.slice(4).map(l=>[l[7].by,l[7].side]).sort(),refusal?[['Leo','']]:[['Leo','left'],['Nia','right']])
  assert.deepEqual(s.album.map(a=>[a.title,a.lines.length]),[['Sample',4],['Two apples',refusal?1:2]])
})

test('three residents take turns on one sheet, with one album copy',async()=>{
  const s=createWorld()
  s.settings.auto=false
  const model=replies()
  const life=lifeOf(s,model.brain),host=god(s,life)
  host.add({name:'Ola'})
  for(const m of Object.values(s.minds))m.initiative=false
  Object.assign(s.people.Leo,{x:-.8,z:-3.34,held:'pen'})
  Object.assign(s.people.Nia,{x:.8,z:-3.34,held:'pen2'})
  Object.assign(s.people.Ola,{x:-1.8,z:-2,held:'pen3'})
  host.board('ink','wall',[[.49,.5],[.51,.58]],{color:'#ff0000',width:.01})
  host.chat('Room',order,'everyone',true,false,'order')
  for(let t=0;t<60*120&&s.album.length===0;t++){tick(s,1/60);life.step(1/60);await null}
  assert.deepEqual(model.asked.filter(([k])=>k==='asked').map(([,c])=>c.name).sort(),['Leo','Nia','Ola'])
  assert.deepEqual(s.album.map(p=>p.lines.map(l=>[l[7].by,l[7].side]).sort()),[[['Leo','left'],['Nia','right'],['Ola','left']]])
  const boxes=s.album[0].lines.filter(l=>l[7].side==='left').map(l=>{
    const [x,y,u,v]=box(l[7].shape)
    return [...uv(l[7],[x,y]),...uv(l[7],[u,v])]
  })
  const [[l,t,r,b],[x,y,u,v]]=boxes
  assert.ok(r<x||u<l||b<y||v<t,'the second contributor on the left does not cover the first')
})

for(const mode of ['pause','later'])test('nine '+mode+' replies cannot defer a nested owner drawing',async()=>{
  let decisions=0
  const model=replies({stroke:()=>++decisions<=9?{mode,seconds:1800}:{strokes:[{d:'line 54 50 81 50'}],then:'finished',title:'Apple'}})
  const {s,life,run}=rig({brain:model.brain})
  s.settings.auto=false;s.people.Nia.away=true
  Object.assign(s.people.Leo,{x:-.2,z:-3.34,held:'pen'})
  const row=life.order('Leo',{text:'Draw an apple',steps:[{do:'start',activity:'draw',idea:'an apple'}],fin:true})
  await run(25,()=>{
    assert.notEqual(row.status,'paused')
    assert.ok(!s.minds.Leo.doing?.revisit||s.minds.Leo.doing.revisit.due<=s.time)
  })
  assert.equal(decisions,10)
  assert.equal(row.status,'done')
  assert.equal(s.album[0]?.title,'Apple')
})

test('a resident can still put their voluntary drawing aside',async()=>{
  const model=replies({stroke:{mode:'pause'}})
  const {s,life,run}=rig({brain:model.brain})
  s.settings.auto=false;s.people.Nia.away=true
  Object.assign(s.people.Leo,{x:-.2,z:-3.34,held:'pen'})
  const row=life.order('Leo',{text:'An apple',from:'Leo',sourceKind:'resident',sourceName:'Leo',soft:true,goal:goalFor('draw','an apple')})
  await run(4)
  assert.equal(row.status,'paused')
})

// The order reaches both, the pens lie on the tray. What Nia does before the drawing decides.
async function shared({steps,seconds,speed=1,at,each}){
  const s=createWorld();s.settings.speed=speed;s.settings.auto=false
  for(const m of Object.values(s.minds))m.initiative=false
  const drawing=n=>({do:'start',activity:'draw',idea:'an apple',together:n==='Leo'?'Nia':'Leo'})
  const model=replies({hear:c=>({kind:'order',task:'Apple',finished:true,reply:'',steps:c.name==='Nia'&&steps?steps(drawing('Nia')):[drawing(c.name)]})})
  const life=lifeOf(s,model.brain),host=god(s,life)
  if(at)at(s)
  host.board('ink','wall',[[.46,.5],[.54,.5],[.54,.63],[.46,.63],[.46,.5]],{color:'#ff0000',width:.012})
  host.board('keep','wall','Sample')
  const sample=JSON.stringify(s.lines),seen=[]
  host.chat('Room',order,'everyone',true,false,'order')
  for(let f=0;f<60*seconds/speed;f++){
    for(let j=0;j<speed;j++)tick(s,1/60)
    life.step(1/60);await null
    const label=life.label('Leo');if(label!==seen.at(-1)?.[1])seen.push([s.time,label])
    each?.(s,life)
  }
  assert.equal(JSON.stringify(s.lines.slice(0,4)),sample)
  return {s,model,seen,status:n=>s.minds[n].tasks[0]?.status,marks:s.lines.slice(4).map(l=>[l[7].by,l[7].side]).sort()}
}

test('whoever agreed starts after a bounded wait, and the late partner joins on the other side',async()=>{
  for(const [seconds,speed] of [[40,1],[15,10]]){
    const {s,seen,status,marks}=await shared({seconds:110,speed,steps:draw=>[{do:'go',to:'piano'},{do:'wait',seconds},draw]})
    const from=seen.findIndex(([,l])=>l==='Waiting for Nia');assert.ok(from>=0,JSON.stringify(seen))
    assert.ok(seen[from+1][0]-seen[from][0]<21,'waited '+(seen[from+1][0]-seen[from][0]))
    assert.deepEqual([status('Leo'),status('Nia')],['done','done'])
    assert.deepEqual(marks.map(([n])=>n),names);assert.notEqual(marks[0][1],marks[1][1])
    assert.deepEqual(s.album.map(g=>[g.title,g.by,g.lines.length]),[['Sample','You',4],['Two apples','Leo & Nia',2]])
  }
})

test('a partner who never comes to the board holds nobody up',async()=>{
  const {status,marks,s}=await shared({seconds:60,steps:()=>[{do:'go',to:'piano'},{do:'wait',seconds:600}]})
  assert.equal(status('Leo'),'done');assert.equal(marks.length,1)
  assert.deepEqual(s.album.map(g=>[g.title,g.by]),[['Sample','You'],['Two apples','Leo']])
})

test('the sides follow where they stand, not their names',async()=>{
  const {status,marks}=await shared({seconds:60,at(s){
    Object.assign(s.people.Leo,{x:.8,z:-3.34,held:'pen'});Object.assign(s.people.Nia,{x:-.8,z:-3.34,held:'pen2'})
  }})
  assert.deepEqual(marks,[['Leo','right'],['Nia','left']]);assert.deepEqual([status('Leo'),status('Nia')],['done','done'])
})

test('with both pens on the tray both orders of one picture end done',async()=>{
  const {status}=await shared({seconds:60})
  assert.deepEqual([status('Leo'),status('Nia')],['done','done'])
})

test('the shared picture is a question of the host, and no answer is written to the partner',async()=>{
  const logs=[]
  const {model}=await shared({seconds:20,each:s=>{for(const n of names)for(let a=s.minds[n].doing;a;a=a.under)logs.push(...a.log||[])}})
  const asked=model.asked.filter(([k])=>k==='asked').map(([,c])=>c)
  assert.deepEqual(asked.map(c=>c.from),['Your host','Your host'])
  assert.match(asked.find(c=>c.name==='Leo').text,/^Your host asked you and Nia for one shared picture\. Will you take part\? The order: “/)
  assert.ok(!logs.some(l=>/answered:/.test(l)))
})

test('the panels name in the language of the owner whom somebody waits for',()=>{
  assert.equal(isMessage(statusLabel('Waiting for Nia')),true);assert.equal(String(statusLabel('Waiting for Nia')),'Waiting for Nia')
  for(const label of ['Waiting for the board','Drawing',undefined])assert.equal(statusLabel(label),label)
})

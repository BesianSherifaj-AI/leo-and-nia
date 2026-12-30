import test from 'node:test'
import assert from 'node:assert/strict'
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

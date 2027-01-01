// The activity rows of knowledge.sql: the first step of each one starts the real activity and brings it to its result.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {DatabaseSync} from 'node:sqlite'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {begins} from '../web/agent.js'

const db=new DatabaseSync(':memory:')
db.exec(fs.readFileSync(new URL('../knowledge.sql',import.meta.url),'utf8'))
const all=(sql,...v)=>db.prepare(sql).all(...v)
const topic=id=>all('select * from topic where id=?',id)[0]
const steps=id=>all('select step,feedback from procedure where subject=? order by position',id)
const ability=(s,op)=>s.skills.Leo[op]?.ok||0

// Leo gets one order with the first step of a row, as the form of his turn completes it. `say` answers his turns inside
// the activity and Nia joins what she is asked to. Returns the world and every line that came back.
async function play(id,{more={},say={},nia={},prepare}={}){
  const s=createWorld();s.settings={...s.settings,auto:false,manner:'order',voice:false}
  prepare?.(s)
  const step={...JSON.parse(steps(id)[0].step),...more},log=[],kinds=new Set(),asked=[]
  const add=line=>{if(line&&!log.includes(line))log.push(line)}
  const life=createLife(s,{brain:async(kind,c)=>{
    if(c.name==='Nia'){const r=nia[kind];return (typeof r==='function'?r(c):r)||{mode:'pass'}}
    asked.push(kind);c.done?.forEach(add)
    if(kind==='hear')return {kind:'order',steps:[step],finished:false}
    if(kind==='act')return {steps:[],then:'finished'}
    const r=say[kind];return (typeof r==='function'?r(c,s):r)||{mode:'pass'}
  },ready:()=>true,model:()=>({room:48000,slots:4,ready:true,sees:false}),demo:()=>false,engaged:()=>false,
    changed(){},eyes:()=>null,picture:()=>null,speak(){},random:()=>.4})
  life.hear('Leo','Room','Leo, please do this.','Leo')
  for(let i=0,quiet=0;i<16000&&quiet<60;i++){
    tick(s,.05);life.step(.05);await new Promise(setImmediate)
    for(let a=s.minds.Leo.doing;a;a=a.under){kinds.add(a.kind);a.log?.forEach(add)}
    quiet=i>40&&!s.minds.Leo.doing&&!s.minds.Leo.pair?quiet+1:0
  }
  assert.ok(kinds.has(begins[step.activity]),id+' started '+step.activity+': '+[...kinds]+'\n'+log.join('\n'))
  const want=steps(id)[0].feedback
  assert.ok(log.some(line=>line.includes(want)&&line.includes(': finished')),id+': '+want+' in\n'+log.join('\n')+'\nasked '+asked)
  return {s,log,asked}
}
// After a first answer the work is finished.
const once=(first,last)=>{let n=0;return ()=>n++?last:first}
const wall={part:'wall',color:'red',from:[2,0,2],to:[4,2,2]}
const busyNia=s=>{s.minds.Nia.doing={kind:'rest',at:s.time,fails:0,step:0,mine:true,turn:0,looks:0,log:[]}}

const cases={
  'drawing activity':[{more:{target:'whiteboard'},say:{stroke:{title:'House',strokes:[{part:'wall',d:'line 20 20 70 70'}],then:'finished'}}},({s})=>assert.equal(s.gallery.at(-1).title,'House')],
  'rug building':[{say:{blocks:once({blocks:[wall],then:'keep going'},{blocks:[],then:'finished',title:'Wall'})}},({s})=>assert.equal(s.world.at(-1).name,'Wall')],
  'outside building':[{say:{site:{see:'',remove:[],press:[],shapes:[],program:'',title:'Hut',then:'finished',place:[{part:'wall',kind:'stone',from:[0,0,0],to:[1,1,0],facing:'south',data:0,hollow:false}]}}},
    ({s})=>{assert.ok(s.grid.makes.some(m=>m.name==='Hut'&&m.done));assert.ok(Object.keys(s.grid.cells).length>=4)}],
  'inventing a gadget':[{say:{invent:{name:'Lamp',what:'a lamp',size:'hand',does:['light'],speed:1,tone:3,parts:['body','head','foot'].map((name,i)=>({name,shape:'box',at:[5,2+i*2,5],size:[2,2,2],tilt:[0,0,0],color:'#d84b3c',moves:'still',axis:'x',glow:false}))}}},
    ({s})=>assert.ok(s.things.some(t=>t.name==='Lamp'&&t.by==='Leo'))],
  'football game':[{say:{play:{move:{do:'shoot',power:40,lift:5},then:'finished'}}},({s})=>assert.ok(ability(s,'kick')>=1)],
  'making music':[{say:{phrase:{bpm:90,notes:['C4 1'],then:'finished',title:'One'}}},({s})=>assert.equal(s.tune.title,'One')],
  'dance activity':[{say:{moves:once({see:'',moves:[{name:'Lift',keys:[{t:.6,values:{leftElbow:32}}]}],then:'keep going'},{see:'',moves:[{cmd:'keep',name:'Lift',replace:false}],then:'finished'})}},
    ({s})=>assert.deepEqual(s.moves.map(m=>[m.by,m.name]),[['Leo','Lift']])],
  'shooting hoops':[{say:{shot:{power:50,arc:55,aim:0,then:'finished'}}},({s})=>assert.equal(ability(s,'shoot'),1)],
  'tic-tac-toe':[{say:{move:c=>({cell:c.free[0]})},nia:{asked:{answer:'yes',say:''},move:c=>({cell:c.free.at(-1)})}},({s})=>assert.ok(s.game.cells.filter(Boolean).length>=5)],
  'using the telescope':[{say:{sky:once({look:'own direction',az:120,alt:30,fov:8,then:'look'},{then:'leave'})}},({s})=>assert.ok(ability(s,'scope')>=1)],
  'talking face to face':[{say:{line:{say:'Hello Nia.',then:'finished'}},nia:{asked:{answer:'yes',say:''},line:{say:'Hello.',then:'finished'}}},({asked})=>assert.ok(asked.includes('line'))],
  'sleep activity':[{more:{minutes:1}},({s})=>{assert.equal(ability(s,'nap'),1);assert.ok(!s.people.Leo.asleep)}],
  'gallery visit':[{say:{step:c=>({next:c.options[0]}),look:{gesture:'none',stay:false}},prepare:s=>{s.gallery.push({id:1,title:'Boat',by:'Nia',at:0,lines:[],slot:0})}},({asked})=>assert.ok(asked.includes('look'))],
  'room lights':[{say:{step:{next:'party'}}},({s})=>assert.equal(s.sky.lights,'party')],
  'outdoor walk':[{say:{step:{next:'pitch'},look:{gesture:'none',stay:false}}},({s})=>assert.ok(Math.hypot(s.people.Leo.x,s.people.Leo.z)>7)],
  'resting awake':[{more:{minutes:1}},({s})=>{assert.equal(ability(s,'nap'),0);assert.ok(s.time>60)}],
  'watching somebody':[{say:{step:{next:'Nia'},look:{gesture:'none',stay:false}},prepare:busyNia},({asked})=>assert.ok(asked.includes('look'))],
}
for(const [id,[how,check]] of Object.entries(cases))test(id+': the first step starts the activity and the promised line comes back',async()=>{
  assert.equal(steps(id)[0].step,topic(id).example)
  check(await play(id,how))
})

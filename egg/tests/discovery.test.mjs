import test from 'node:test'
import assert from 'node:assert/strict'
import {createDiscovery} from '../web/discovery.js'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {stations,lots} from '../web/places.js'

const blank=(extra={})=>({time:60,minds:{Leo:{},Nia:{}},people:{Leo:{},Nia:{},You:{}},world:[],gallery:[],events:[],...extra})
const build=(extra={})=>({id:1,lot:0,name:'Arch',by:'Leo & Nia',at:51,cells:[[0,0,0,'#ff0000']],...extra})
const drawing=(extra={})=>({id:2,slot:1,title:'Leaf',by:'Nia',at:53,lines:[[0,0,.2,.4,'#aabbcc',.01]],...extra})
const hit=(id,at=id)=>({id,at,who:'Leo',kind:'fun',text:'high-fived Nia'})
const game=(extra={})=>({pair:['Leo','Nia'],over:55,cells:['Leo','Leo','Leo','Nia','Nia','','','',''],...extra})
const kinds=d=>d.together().flatMap(p=>p.entries.map(e=>e.kind))
const advance=(s,who,actions)=>{
  enqueue(s,who,actions)
  for(let i=0;i<240;i++){
    tick(s,.1)
    if(!s.people[who].queue.length&&!s.people[who].action)return
  }
  assert.fail('Engine did not finish '+actions[0].op)
}

test('engine observations begin at shipment, a returned high five, a final mark and a real gallery frame',()=>{
  const s=createWorld(),d=createDiscovery()
  // Only the fields used from worker.broadcast and publicLife leave this fixture.
  const observe=()=>d.update(blank({time:s.time,world:s.world,gallery:s.gallery,events:s.events.slice(-24),game:s.game}))
  const cells=Array.from({length:8},(_,i)=>[i,0,4,'#aabbcc'])
  advance(s,'Leo',[{op:'blueprint',text:'Arch',cells}])
  advance(s,'Nia',[{op:'lay'}])
  advance(s,'Leo',[{op:'lay'}])
  assert.equal(observe(),false)
  advance(s,'Leo',[{op:'ship'}])
  assert.equal(observe(),true)
  assert.deepEqual(d.creations()[0].by,['Leo','Nia'])
  assert.match(d.creations()[0].detail,/8 blocks/)
  Object.assign(s.people.Leo,{x:-.56,z:0})
  Object.assign(s.people.Nia,{x:.56,z:0})
  advance(s,'Leo',[{op:'highfive',target:'Nia'}])
  assert.equal(observe(),false)
  enqueue(s,'Nia',[{op:'highfive',target:'Leo'}])
  advance(s,'Leo',[{op:'highfive',target:'Nia'}])
  assert.equal(observe(),true)
  for(const [i,n] of ['Leo','Nia'].entries())Object.assign(s.people[n],stations.game[i])
  for(const [i,amount] of [1,4,2,5,3].entries()){
    advance(s,i%2?'Nia':'Leo',[{op:'mark',amount}])
    assert.equal(observe(),i===4)
  }
  s.lines=drawing().lines
  s.boardTitle={title:'Leaf',by:'Nia & Leo'}
  advance(s,'Nia',[{op:'approach',target:'board'},{op:'hang'}])
  assert.equal(observe(),true)
  for(let i=0;i<15;i++)tick(s,1)
  assert.equal(s.game.over,null)
  assert.equal(observe(),false)
  assert.deepEqual(kinds(d),['gallery','game','fun','world'])
  assert.deepEqual(d.creations().map(e=>e.title),['Leaf','Arch'])
})

test('only current, explicitly credited work enters the collection. Rehanging, edits and removal update it',()=>{
  const d=createDiscovery(),a=drawing({lines:[[0,1,.1,.7,'#112233',.02],[0,0,1,1,'#AaBbCc',.01],
    [0,0,.1,.2,'#aabbcc',.03],[0,0,1,1,'#ffffff',.058],[0,0,1,1,'#000000',.01,'eraser']]})
  const s=blank({world:[build(),build()],gallery:[a,a]})
  const copy=structuredClone(s)
  assert.equal(d.update(s),true)
  assert.deepEqual(s,copy)
  assert.equal(d.update(copy),false)
  const cards=d.creations()
  assert.equal(cards.length,2)
  assert.deepEqual(cards[0].colors,['#aabbcc','#112233'])
  assert.match(cards[0].detail,/Gallery frame 2 · 3 ink segments · 2 colors/)
  cards[0].by.length=0
  assert.deepEqual(d.creations()[0].by,['Nia'])
  s.gallery=[drawing({slot:2})]
  assert.equal(d.update(s),true)
  assert.match(d.creations()[0].detail,/frame 3/)
  s.world=[];s.gallery=[]
  assert.equal(d.update(s),true)
  assert.deepEqual(d.creations(),[])
  assert.deepEqual(d.together(),[])
})

test('no attribution from requests, an invitation, being nearby, a draft, invalid credits, missing geometry or private material',()=>{
  const d=createDiscovery()
  const s=blank({requests:[{who:'Nia'}],plot:{by:'Leo',helpers:['Leo','Nia'],done:2},
    world:[build({by:'Leo & Leo'}),build({by:'Nia & You'}),build({by:'Leo & Viewer'}),build({secret:true}),
      build({at:67}),build({cells:[]}),build({cells:[[0,0,0,'red']]}),build({lot:lots.length}),build({id:0})],
    gallery:[drawing({private:true}),drawing({by:null}),drawing({lines:[[0,0,1,1,'#ffffff',.058]]}),drawing({slot:-1})],
    events:[{...hit(1),kind:'say'},{...hit(2),who:'Nia'},{...hit(3),text:'high-fived Nia later'},
      {...hit(4),private:true},{...hit(5),who:'You'},hit(6,99)],
    game:game({over:null})})
  assert.equal(d.update(s),false)
  assert.deepEqual(d.creations(),[])
  assert.deepEqual(d.together(),[])
  for(const g of [game({cells:['Leo','Nia','','','','','','','']}),game({pair:['Leo','You']}),
    game({last:{by:'Nia',cell:4,at:55}}),game({cells:['Leo','Leo','Leo','Nia','Nia','Nia','','','']}),
    game({cells:['Leo','Leo','Leo','Leo','Nia','','','','']}),game({over:90}),game({private:true})]){
    assert.equal(d.update(blank({game:g})),false)
  }
  assert.equal(d.update(blank({game:game({cells:['Leo','Nia','Leo','Leo','Nia','Nia','Nia','Leo','Leo']})})),true)
  assert.deepEqual(kinds(d),['game'])
})

test('no private reads, no raw event prose, hidden authors or alternate text fields in the result',()=>{
  const d=createDiscovery(),s=blank({gallery:[drawing({title:'',ask:'HIDDEN',idea:'HIDDEN',text:'HIDDEN'})],
    world:[build({ask:'HIDDEN',log:['HIDDEN']})],events:[hit(1),{...hit(2),kind:'note',text:'HIDDEN'}]})
  const forbidden=()=>{throw Error('Private field read')}
  for(const key of ['h','caption','notes2','chat','requests','thoughts','album','screen','work'])Object.defineProperty(s,key,{get:forbidden})
  Object.defineProperty(s.minds,'Leo',{enumerable:true,get:forbidden})
  assert.equal(d.update(s),true)
  assert.doesNotMatch(JSON.stringify([d.together(),d.creations()]),/HIDDEN|high-fived|thought|score|friend/i)
  assert.equal(d.creations()[0].title,'Gallery frame 2')
  assert.equal(d.update({...blank(),minds:{Leo:{}},events:[hit(1)]}),true)
  assert.deepEqual(kinds(d),[])
})

test('three credits give three unordered pairs with full context, never a second copy on replay',()=>{
  const d=createDiscovery(),minds={Leo:{},Nia:{},'Éla D':{}}
  const s=blank({people:minds,minds,world:[build({by:'Nia & Éla D & Leo'})]})
  assert.equal(d.update(s),true)
  assert.equal(d.update(structuredClone(s)),false)
  assert.deepEqual(d.together().map(g=>g.pair),[['Leo','Nia'],['Leo','Éla D'],['Nia','Éla D']])
  assert.match(d.together()[0].entries[0].detail,/with Éla D/)
})

test('a reused resident name does not inherit an earlier high five and an empty worker reset clears old encounters',()=>{
  const d=createDiscovery(),s=blank({events:[hit(1)]})
  assert.equal(d.update(s),true)
  assert.equal(d.update({...s,minds:{Leo:{}}}),true)
  assert.equal(d.update(s),false)
  assert.deepEqual(d.together(),[])
  assert.equal(d.update({...s,events:[hit(1),hit(2)]}),true)
  assert.deepEqual(kinds(d),['fun'])
  assert.equal(d.update(blank({time:70})),true)
  assert.deepEqual(d.together(),[])
})

test('independent switches skip disabled inputs and retain no state after clear or rewind',()=>{
  const off=createDiscovery({together:false,creations:false})
  assert.equal(off.update(new Proxy({},{get(){throw Error('Disabled')}})),false)
  const onlyWork=createDiscovery({together:false}),onlyPairs=createDiscovery({creations:false})
  const s=blank({world:[build()],gallery:[drawing()],game:game(),events:[hit(13)]})
  onlyWork.update({...s,get events(){throw Error('Disabled')},get game(){throw Error('Disabled')}})
  assert.deepEqual(onlyWork.together(),[])
  assert.equal(onlyWork.creations().length,2)
  onlyPairs.update(s)
  assert.deepEqual(kinds(onlyPairs),['game','world','fun'])
  assert.deepEqual(onlyPairs.creations(),[])
  assert.equal(onlyPairs.update(blank({time:61,events:[hit(1)]})),true)
  assert.deepEqual(kinds(onlyPairs),['fun'])
  assert.equal(onlyPairs.update(blank({time:0})),true)
  assert.deepEqual(kinds(onlyPairs),[])
  onlyWork.clear()
  assert.deepEqual(onlyWork.creations(),[])
  assert.equal(onlyWork.update(s),true)
})

test('a long public stream has bounded pair and activity windows, newest first',()=>{
  const d=createDiscovery(),names=Array.from({length:18},(_,i)=>'Resident '+i)
  const minds=Object.fromEntries(names.map(n=>[n,{}]))
  for(let i=1;i<=200;i++){
    const e={...hit(i),who:names[0],text:'high-fived '+names[i%17+1]}
    d.update(blank({time:i,minds,people:minds,events:[e]}))
  }
  assert.equal(d.together().length,12)
  assert.equal(d.together()[0].entries[0].at,200)
  assert.ok(d.together().every(g=>g.entries.every(e=>e.at>152)))
  for(let i=201;i<=250;i++)d.update(blank({time:i,events:[hit(i)]}))
  assert.equal(d.together().length,1)
  assert.deepEqual(d.together()[0].entries.map(e=>e.at),[250,249,248,247,246,245,244,243])
})

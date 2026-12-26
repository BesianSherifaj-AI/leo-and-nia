import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick,upgrade} from '../web/engine.js'
import {B,kinds,buildings,cell,place,solidAt,floorAt,press,put} from '../web/grid.js'
import {powerStep} from '../web/power.js'
import {bindTypes,saveBlock,checkBlock,resolveBlock} from '../web/blockkit.js'
import {placeByHand,selectPart,undoTurn,transformPart,handTime,printCell} from '../web/buildturn.js'
import {blockCommand,prepareTurn,siteKit} from '../web/blockcommands.js'
import {runProgram} from '../web/chips.js'
import {outline,printGeometry} from '../web/printslice.js'
import {printerStep} from '../web/printer.js'
import {saveAsset} from '../web/shelf.js'
const x=-30,z=-60,q={x,z,w:12,d:12,log:[]}
const act=(s,t)=>{for(let i=0;i<Math.round(t*10);i++){s.time+=.1;powerStep(s,.1)}}
const block=(s,id,i=0)=>assert.equal(place(s,x+i,0,z,id),'')
test('touch describes a surface, leaves a gate open after its light fades and can restart a custom chip',()=>{
  const s=createWorld()
  const gate=saveBlock(s,'Nia',{name:'Fir',form:'gate',soft:true,warm:true,smell:'pine',rules:['when touched: glow 1 s']})
  block(s,gate.id)
  assert.match(press(s,x,0,z),/soft, warm, smells of pine, hardness 1\/10, open, glow 1 s/)
  act(s,1.2)
  assert.equal(cell(s,x,0,z)[8],0);assert.equal(cell(s,x,0,z)[2],1)
  const chip=saveBlock(s,'Leo',{name:'Sparrow',chip:'def tick():\n    write("right", 15)'})
  block(s,chip.id,1);const q=s.grid.code[[x+1,0,z]];q.restart=false
  assert.match(press(s,x+1,0,z),/restarting Sparrow/);assert.equal(q.restart,true)
})
test('a blocked outdoor replacement leaves both the old cell and the paid stock intact',()=>{
  const s=createWorld(),job={by:'Leo',i:5},p=s.people.Leo
  const d=saveBlock(s,'Leo',{name:'Stone cast',weight:31,hardness:9})
  block(s,'oak');p.bag={[d.id]:1}
  Object.assign(p,{x:(x+.5)*B,y:0,z:(z+.5)*B})
  const row=[x,0,z,d.id]
  assert.match(printCell(s,job,row),/standing/);assert.equal(p.bag[d.id],1)
  assert.equal(cell(s,x,0,z)[0],'oak');p.x+=2
  assert.equal(printCell(s,job,row),'');assert.equal(p.bag[d.id],0)
  assert.ok(handTime(s,row,1)>.22);assert.ok(handTime(s,[x,0,z,''],1)>.22)
})
test('near names and old IDs agree across Python, hand, family list and site',()=>{
  const s=createWorld()
  assert.ok(buildings.filter(k=>kinds[k].form==='cube').length>=70)
  for(const [name,k] of [['oak planks','oak plank'],['Corner_stairs','corner stair'],['glass panes','pane'],['plank','plank']])assert.equal(resolveBlock(s,name),k)
  assert.equal(resolveBlock(s,'toString'),null)
  const plan=runProgram(s,'Leo','place("oak planks",0,0,0)')
  assert.equal(plan.design.cells.get('0,0,0')[3],'oak plank');assert.match(plan.out,/Used oak plank/)
  block(s,'oak planks');assert.match(siteKit(s,'Nia',q).kit,/South \/ east/)
  assert.match(blockCommand(s,'Leo',{op:'list',family:'wood'}),/walnut plank/)
})
test('surfaces are checked drawing data and the original versions survive edits and reload',()=>{
  const s=createWorld()
  s.gallery.push({id:77,title:'Ink',lines:[[0,0,1,1,'#ff0000',.01]]})
  const d={name:'Comet',form:'slab',material:'brass',faces:{up:{svg:'<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="8" fill="#004455"/></svg>'},east:{drawing:'Ink'},north:{grid:['RB','BR'],colors:{R:'red',B:'blue'}}}}
  const old=saveBlock(s,'Leo',d);block(s,'Comet');s.gallery[0].lines.length=0
  const latest=saveBlock(s,'Leo',{name:'Comet',material:'oak'})
  assert.throws(()=>saveBlock(s,'Nia',{name:'Comet'}),/belongs/)
  for(const bad of [{name:'oak planks'},{name:'a',weight:Infinity},{name:'b',chip:'def ('},{name:'d',svg:'<script/>'},{name:'g',grid:['AA','A']},{name:'z',rules:['when stepped on: fly']},{name:'k',form:'carved',voxels:'0'.repeat(512)}])assert.throws(()=>checkBlock(s,bad))
  const t=upgrade(JSON.parse(JSON.stringify(s)));bindTypes(t)
  assert.equal(cell(t,x,0,z)[0],old.id);assert.equal(resolveBlock(t,'comet'),latest.id);assert.equal(resolveBlock(t,'comet v1'),old.id)
  assert.equal(resolveBlock(createWorld(),old.id),null)
  assert.equal(kinds[old.id].faces.up.paths[0].r,8);assert.equal(kinds[old.id].faces.east.lines.length,1)
  assert.equal(kinds[old.id].faces.north.colors.B,'#2f74c9')
})
test('partial and cut blocks use their actual occupied height; a saved solid samples in its own frame',()=>{
  const s=createWorld(),X=(x+.5)*B,Z=(z+.5)*B
  block(s,'slab');assert.equal(floorAt(s,X,Z,0),.25);assert.equal(solidAt(s,X,.3,Z),false)
  const a=saveBlock(s,'Nia',{name:'Lattice',form:'carved',voxels:'1'.repeat(64)+'0'.repeat(384)+'1'.repeat(64)})
  block(s,a.id,2);assert.equal(solidAt(s,X+1,.25,Z),false);assert.equal(solidAt(s,X+1,.48,Z),true)
  const obj=saveAsset(s,'Nia',{name:'Sphere',kind:'solid',data:{root:'a',nodes:[{id:'a',op:'ball',size:[1,1,1]}]}})
  const cast=checkBlock(s,{name:'Orb',ref:obj.ref})
  assert.match(cast.voxels,/1/);assert.equal(cast.voxels[0],'0')
})
test('step, power, touch, timeout and chip outputs are independent',()=>{
  const s=createWorld()
  const d=saveBlock(s,'Nia',{name:'Mica',glow:'gold',rules:['when stepped on: glow 2 s','when powered: note 7','when touched: noise']})
  block(s,d.id);block(s,'lever',1)
  Object.assign(s.people.Leo,{x:(x+.5)*B,z:(z+.5)*B,y:B})
  act(s,.2);assert.equal(cell(s,x,0,z)[2],1)
  act(s,2.5);assert.equal(cell(s,x,0,z)[2],0)
  press(s,x+1,0,z);act(s,.3);assert.equal(s.grid.shots.filter(a=>a.kind==='note').length,1)
  press(s,x,0,z);assert.equal(s.grid.shots.at(-1).kind,'dig')
  const chip=saveBlock(s,'Leo',{name:'Relay',chip:'def tick():\n    write("right", 15)'})
  block(s,chip.id,4);block(s,'lamp',5);act(s,.6);assert.equal(cell(s,x+5,0,z)[2],1)
})
test('one author can undo a paid turn but cannot overwrite another edit or spend a block twice',()=>{
  const s=createWorld(),p=s.people.Leo,d=saveBlock(s,'Leo',{name:'Copper moss'})
  block(s,'stone')
  const row=[x,0,z,d.id],a={force:true,turn:'a'}
  assert.match(placeByHand(s,'Leo',a,row),/Print/);assert.equal(cell(s,x,0,z)[0],'stone')
  p.bag={[d.id]:1};assert.equal(placeByHand(s,'Leo',a,row),'');assert.equal(p.bag[d.id],0)
  assert.throws(()=>undoTurn(s,'Nia'),/No block/)
  undoTurn(s,'Leo');assert.equal(p.bag[d.id],1);assert.equal(cell(s,x,0,z)[0],'stone')
  placeByHand(s,'Leo',{force:true,turn:'b'},row);put(s,x,0,z,['brick',0,0,0]);assert.throws(()=>undoTurn(s,'Leo'),/changed/)
})
test('marked parts copy, move, turn, mirror, reject overlap and undo as a unit',()=>{
  const s=createWorld()
  block(s,'stair');block(s,'stone',1)
  selectPart(s,'Leo',q,{name:'Step',from:[0,0,0],to:[1,0,0]})
  const edit=(op,to)=>transformPart(s,'Leo',q,{name:'Step',op,to})
  assert.throws(()=>edit('copy',[1,0,0]),/already/);assert.equal(cell(s,x+2,0,z),undefined)
  edit('copy',[4,0,0]);edit('move',[1,0,0]);edit('turn');assert.equal(cell(s,x+1,0,z)[1],1)
  edit('mirror');assert.equal(cell(s,x+1,0,z)[1],3);undoTurn(s,'Leo');assert.equal(cell(s,x+1,0,z)[1],1)
})
test('a site command reaches a hand at the real tray, then the saved block goes into the wall',()=>{
  const s=createWorld(),p=s.people.Leo,jobs=[],site={...q,log:[]}
  const cmd=v=>prepareTurn(s,'Leo',site,{program:JSON.stringify(v),place:[]},jobs)
  cmd({op:'design',name:'Sunstone',material:'limestone',rules:['when touched: glow 2 s']})
  cmd({op:'print',name:'Sunstone'});printerStep(s,60);cmd({op:'take'})
  const id=resolveBlock(s,'Sunstone')
  Object.assign(p,{x:x*B,z:(z+2)*B,y:0})
  function run(ops){
    enqueue(s,'Leo',ops)
    for(let i=0;i<100&&(p.queue.length||p.action);i++)tick(s,1)
  }
  run(jobs[0].ops)
  assert.equal(p.bag?.[id],1,JSON.stringify([p.touch,site.log,p.action?.op]))
  run([{op:'blocks',list:[[x,0,z,'Sunstone']]}])
  assert.equal(cell(s,x,0,z)?.[0],id,p.touch);assert.equal(p.bag[id],0)
  press(s,x,0,z);assert.equal(cell(s,x,0,z)[2],1)
})
test('a horizontal printed section seals both arch legs and leaves a pipe hollow',()=>{
  for(const block of ['arch','pipe']){
    const g=printGeometry({block,span:.5,count:1}),surface=outline(g,.12).cap()
    assert.ok(surface,block)
    const p=surface.attributes.position
    for(let i=0;i<p.count;i+=3){
      const a=p.getX(i),b=p.getX(i+1),c=p.getX(i+2),z=p.getZ(i)+p.getZ(i+1)+p.getZ(i+2)
      assert.ok(block==='pipe'?Math.hypot(a+b+c,z)/3>.047:Math.abs(a+b+c)/3>.14,block)
    }
    g.dispose();surface.dispose()
  }
})

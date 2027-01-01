// The host's commands: talking to many residents, moving in and out, and changing the world.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,housing,upgrade} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {god} from '../web/god.js'
import {gadgets,machines} from '../web/kits.js'
import {cell,index} from '../web/grid.js'
import {picture} from '../web/own.js'
import {whereIs} from '../web/open.js'

function rig(answer,on=true){
  const s=createWorld();s.people.You.away=true;for(const m of Object.values(s.minds))m.initiative=false
  const seen=[]
  const life=createLife(s,{brain:async(kind,c)=>{seen.push([kind,c]);return answer?.(kind,c)??{kind:'talk',reply:'Hello.',steps:[],finished:true,remember:'',when:'now',task:'',say:'',gesture:'none'}},ready:()=>on,demo:()=>!on,engaged:()=>false,changed(){},speak(){}})
  const host=god(s,life)
  const run=async(t,until=()=>false)=>{for(let i=0;i<t*20&&!until();i++){tick(s,.05);life.step();await null;await null}}
  return {s,life,host,run,seen}
}
test('a line reaches exactly the residents it is meant for',async()=>{
  const {s,host,run,seen}=rig(),heard=()=>seen.filter(r=>r[0]==='hear').at(-1)[1];host.add({name:'Mira'});host.add({name:'Leonard'})
  assert.deepEqual(host.named('Leo and Nia, please dance'),['Leo','Nia'])
  assert.deepEqual(host.named('Leo, give Nia the ball'),['Leo'])
  assert.deepEqual(host.named('come here, Mira'),['Mira'])
  assert.deepEqual(host.named('What do you think about Mira?'),[])
  assert.deepEqual(host.named('Leonard hello'),['Leonard'])
  assert.equal(host.named('everyone sit down').length,4)
  host.chat('Room','Mira, how are you?','anyone',true);await run(1)
  assert.deepEqual(seen.filter(r=>r[0]==='hear').map(r=>r[1].name),['Mira'])
  // The next line without a name goes on with the same resident.
  host.chat('Room','And what will you do today?','anyone',true);await run(1);assert.equal(heard().name,'Mira')
  host.chat('Room','Tell me a joke','Nia',true);await run(1);assert.equal(heard().name,'Nia')
  host.chat('Leo','just between us','',true);await run(1);assert.equal(heard().name,'Leo');assert.equal(heard().private,true)
  seen.length=0;host.chat('Room','How are you all?','everyone',true);await run(1);assert.equal(seen.filter(r=>r[0]==='hear').length,4)
  assert.ok(s.chat.filter(c=>c.from==='You').length>=5)
})
test('typed and spoken owner rows reach resident prompts without the display clock',async()=>{
  const {s,host,run,seen}=rig()
  s.chat.push({id:'saved-owner',channel:'Leo',from:'You',text:'earlier hello',clock:'09:00:00'})
  upgrade(s)
  for(const [name,manner] of [['Leo','ask'],['Nia',{spoken:true,manner:'ask'}]]){
    host.chat(name,'hello there',name,true,false,manner)
    await run(1)
    host.chat(name,'how are you?',name,true,false,'ask')
    await run(1)
    const prompt=seen.find(([kind,c])=>kind==='hear'&&c.name===name&&c.text==='how are you?')?.[1]
    assert.ok(prompt,name+' got the follow-up prompt')
    assert.deepEqual(prompt.history.filter(line=>line.includes('Host:')),name==='Leo'?['Host: earlier hello','Host: hello there']:['Host: hello there'])
  }
  assert.equal(s.chat[0].displayClock,'09:00:00')
})
test('stop is obeyed at once by the ones it is said to, in every state',async()=>{
  const {s,host,run}=rig((kind,c)=>kind==='hear'?{
    kind:'order',task:c.text,reply:'',finished:true,when:'now',
    steps:c.name==='Leo'?[{do:'follow',who:'You',seconds:0}]:[{do:'circle',around:'lamp',times:9}]
  }:undefined)
  host.chat('Room','Leo, follow me','',true);host.chat('Room','Nia, walk around the lamp 9 times','',true);await run(4)
  assert.ok(s.people.Nia.action)
  host.chat('Room','Leo stop','',true);await run(.2);assert.equal(s.people.Leo.action,null);assert.ok(s.people.Nia.action)
  host.chat('Room','stop!','',true);await run(.2);assert.equal(s.people.Nia.action,null);assert.equal(s.minds.Nia.doing,null)
  assert.ok(!s.minds.Nia.tasks.some(t=>['waiting','paused','active'].includes(t.status)))
})
test('residents move in, change, get a new name and move out',async()=>{
  const {s,host,run}=rig();host.add({count:20});assert.equal(Object.keys(s.minds).length,22)
  assert.equal(new Set(Object.keys(s.people)).size,23)
  host.edit('Nia',{look:{shirt:'#112233',style:'cap'},persona:'You are a pirate.',voice:{pitch:4},mood:{energy:12},guidance:'Be kind.'})
  assert.equal(s.cast.Nia.look.shirt,'#112233');assert.equal(s.cast.Nia.look.skin,'#dea18c');assert.equal(s.minds.Nia.mood.energy,12)
  s.gallery.push({id:1,slot:0,title:'x',by:'Nia',lines:[[0,0,1,1,'#000000',.01]]})
  host.rename('Nia','Nora');assert.ok(s.minds.Nora&&!s.minds.Nia&&s.people.Nora&&!s.people.Nia);assert.equal(s.gallery[0].by,'Nora');assert.equal(s.cast.Nora.look.shirt,'#112233')
  await run(1);for(const n of Object.keys(s.minds).slice(1))host.drop(n)
  assert.equal(Object.keys(s.minds).length,1);assert.throws(()=>host.drop(Object.keys(s.minds)[0]),/Somebody/);await run(1)
  assert.throws(()=>host.add({name:'<b>x</b>'}),/letter/);assert.throws(()=>host.add({name:'room'}),/in use/)
})
test('the host can put anybody and anything anywhere',async()=>{
  const {s,host,run}=rig()
  host.teleport('Leo','pond');await run(1);assert.ok(Math.hypot(s.people.Leo.x-17,s.people.Leo.z-8)<7)
  host.teleport('Leo',{x:0,z:1});await run(1);assert.ok(Math.hypot(s.people.Leo.x,s.people.Leo.z-1)<1)
  host.give('Leo','apple');await run(.3);assert.equal(s.people.Leo.held,'apple')
  for(const k of Object.keys(gadgets))host.thing('spawn',k,{x:-14,z:9})
  await run(2);assert.equal(s.things.length,Object.keys(gadgets).length)
  assert.throws(()=>host.thing('spawn','car',{x:0,z:0}),/outside/)
  const car=s.things.find(t=>t.name==='Little Car');host.thing('move',car.id,{x:20,z:-20});assert.equal(car.x,20)
  host.give('Leo',s.things.find(t=>t.name==='Foam Blaster').id);await run(.2);assert.match(s.people.Leo.held,/^t/)
  host.thing('drop',s.people.Leo.held);assert.equal(s.people.Leo.held,null)
  host.item('ball','home');await run(1)
})
test('blocks: one, many, a machine, and all gone again',async()=>{
  const {s,host,run}=rig()
  host.block('place',[-40,0,10],'lever',0);host.block('place',[-39,0,10],'lamp');host.block('press',[-40,0,10]);await run(1);assert.equal(cell(s,-39,0,10)[2],1)
  assert.throws(()=>host.block('place',[0,0,0],'red'),/Egg/)
  assert.equal(host.block('fill',[-50,0,0],[-46,2,4],'red'),75);assert.equal(host.block('fill',[-49,1,1],[-47,1,3],'air'),9)
  for(const k of Object.keys(machines))assert.ok(host.stamp(k,{x:-14,z:-14}).id)
  await run(3);const n=index(s).map.size;assert.ok(n>300)
  host.block('make',s.grid.makes.at(-1).id);assert.ok(index(s).map.size<n)
  host.block('clear');await run(1);assert.equal(index(s).map.size,0)
})
test('boards, album, notebook, sky and settings follow the host',async()=>{
  const {s,host}=rig()
  host.board('ink','garden',[[.1,.1],[.5,.5],[.9,.1]],{color:'#d84b3c',width:.02});assert.equal(s.boards.garden.lines.length,2)
  host.board('wipe','garden');assert.equal(s.boards.garden.lines.length,0)
  for(let i=0;i<8;i++)s.album.push({id:100+i,title:'p'+i,by:'Leo',lines:[]})
  for(let i=0;i<8;i++)host.album('hang',100+i)
  assert.equal(s.gallery.length,6);assert.equal(new Set(s.gallery.map(g=>g.slot)).size,6);host.album('unhang',107);assert.equal(s.gallery.length,5);host.album('drop',106);assert.equal(s.album.length,7)
  host.book('Leo','add',0,'The host likes blue.');host.book('Leo','edit',0,'The host likes red.');assert.equal(s.minds.Leo.book[0].text,'The host likes red.');host.book('Leo','drop',0);assert.equal(s.minds.Leo.book.length,0)
  host.sky({weather:'snow',lights:'party',hour:23,rate:3});assert.equal(s.sky.weather+s.sky.lights+s.sky.hour+s.sky.rate,'snowparty233')
  host.set('speed',400);assert.equal(s.settings.speed,10);assert.throws(()=>host.set('__proto__',1),/Unknown/)
})
test('without a model plain orders still work',async()=>{
  const {s,host,run}=rig(null,false)
  host.chat('Room','Nia, go to the piano','',false);await run(14)
  assert.ok(Math.hypot(s.people.Nia.x+5.45,s.people.Nia.z-.9)<1.6,JSON.stringify([s.people.Nia.x,s.people.Nia.z,s.minds.Nia.error]))
})
test('the host can take building back, plant a flag and send people by a click',async()=>{
  const {s,host,run}=rig(),cells=()=>Object.keys(s.grid.cells).length
  host.block('place',[40,0,0],'red');host.block('fill',[41,0,0],[45,1,2],'wood');assert.equal(cells(),31)
  host.block('dig',[40,0,0]);assert.equal(cells(),30);host.block('undo');assert.equal(cells(),31);assert.equal(s.grid.cells['40,0,0'][0],'red')
  host.block('undo');assert.equal(cells(),1);host.block('clear');host.block('undo');assert.equal(cells(),1)
  host.block('undo');assert.equal(cells(),0);assert.throws(()=>host.block('undo'),/nothing/)
  host.flag({x:18,z:-3});assert.equal(whereIs(s,'Leo','flag').x,18)
  host.walk('Leo',{x:2,z:3});await run(25)
  assert.ok(Math.hypot(s.people.Leo.x-2,s.people.Leo.z-3)<1.2,JSON.stringify([s.people.Leo.x,s.people.Leo.z]))
})
test('an unfinished plan of their own is offered again when they choose freely',async()=>{
  const {s,run,seen}=rig(kind=>kind==='choose'?{do:'nothing',idea:'',say:'',minutes:5}:undefined)
  s.minds.Leo.initiative=true;s.minds.Leo.tasks.push({id:9001,text:'building “a stone bridge”',status:'paused',from:null,at:0,goal:{kind:'build',idea:'a stone bridge',data:{}}})
  await run(12,()=>seen.some(r=>r[0]==='choose'&&r[1].name==='Leo'))
  const choice=seen.find(r=>r[0]==='choose'&&r[1].name==='Leo');assert.ok(choice,'Leo was asked what to do next');assert.match(JSON.stringify(choice[1]),/stone bridge/)
})

test('one spoken private message that calls anybody besides its resident is refused; a marked leg of Private to everyone is not',async()=>{
  const {host,run,seen}=rig();host.add({name:'Leonard'})
  const heard=()=>seen.filter(r=>r[0]==='hear').map(r=>r[1].name)
  const say=(box,text,more={})=>host.chat(box,text,box,true,false,{spoken:true,ref:1,...more})
  // The owner and somebody else are called in one private box: nobody gets it, as the client decides.
  for(const [box,text,who] of [['Leo','Nia is waiting. Leo, Leonard, come.',['Leo','Leonard']],['Leo','Nia is waiting. Leo, Nia, come here.',['Leo','Nia']],
    ['Nia','Leo is waiting. Leo, Nia, come here.',['Leo','Nia']],['Leo','Leo, Nia, come here.',['Leo','Nia']]]){
    const r=say(box,text);assert.equal(r.did,'refused',text);assert.deepEqual([...r.who].sort(),who,text)
  }
  await run(1);assert.deepEqual(heard(),[])
  // "Leonard," is not Leo.
  assert.equal(say('Leo','Nia is waiting. Leonard, come.').did,'refused');await run(1);assert.deepEqual(heard(),[])
  // The chosen one alone still gets his words.
  assert.deepEqual(say('Leo','Leo, come here.').who,['Leo']);assert.equal(say('Leo','Nia is waiting. Leo, go to her.').did,'sent')
  // Private to everyone: each leg is marked by the client and may call several, or open with another name.
  for(const n of ['Leo','Nia'])assert.equal(say(n,'Leo, Nia, come here.',{group:true}).did,'sent',n)
  for(const n of ['Leo','Nia'])assert.equal(say(n,'Nia raised her hand. Look at her.',{group:true}).did,'sent',n)
  // A marked leg must still call its own resident.
  assert.equal(say('Leo','Nia, Leonard, come here.',{group:true}).did,'refused')
  // A Stop is never lost: the refused compound still halts those it names, a pure Stop stops.
  const c=say('Leo','Leo, Nia, stop. Sit down.');assert.ok(c.did==='refused'?c.stopped.includes('Leo'):c.did==='sent'||c.did==='stopped',JSON.stringify(c))
  assert.equal(say('Leo','Stop.').did,'stopped')
})

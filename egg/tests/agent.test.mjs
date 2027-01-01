// Orders, the task list, asking each other and free action. The minds are played by the test.
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,tick,housing} from '../web/engine.js'
import {createLife} from '../web/life.js'
import {addResident} from '../web/cast.js'
import {quick} from '../web/orders.js'
import {movement,compile,surroundings,spread,siteView,siteFor,whereText} from '../web/agent.js'
import {cell,B} from '../web/grid.js'
import {spawnThing} from '../web/kits.js'

test('a resident can choose the cube and lift it with both hands',()=>{
  const s=createWorld()
  assert.ok(surroundings(s,'Leo').small.includes('cube'))
  assert.deepEqual(compile(s,'Leo',{do:'take',what:'cube'}).ops,[
    {op:'approach',target:'cube'},{op:'take',target:'cube'}
  ])
})

const quiet={gesture:'none',say:'',stay:true,then:'keep going'}
function rig(answers={},{seed=3,host=true}={}){
  let q=seed*7919;const random=()=>((q=(Math.imul(q,1664525)+1013904223)>>>0)/4294967296)
  const s=createWorld(),spoken=[],calls=[];s.rng=seed;s.people.You.away=!host
  s.settings={auto:false}
  for(const m of Object.values(s.minds))m.initiative=true
  const brain=async(kind,c)=>{
    calls.push([kind,c]);const a=answers[kind];if(a)return typeof a==='function'?a(c,calls.filter(r=>r[0]===kind&&r[1].name===c.name).length):a
    if(kind==='remark')return {say:'Fine.',gesture:'none'}
    if(kind==='act')return {think:'done',steps:[],then:'finished'}
    if(kind==='asked')return {answer:'yes, now',say:''}
    if(kind==='memo')return {keep:''}
    throw Error('no answer for '+kind)
  }
  const life=createLife(s,{brain,ready:()=>true,demo:()=>false,picture:()=>null,eyes:()=>null,engaged:()=>false,changed(){},speak:r=>spoken.push(r),random})
  const run=async(seconds,each)=>{for(let t=0;t<seconds;t+=.05){tick(s,.05);life.step();await null;if(each?.())return t}return seconds}
  return {s,life,run,spoken,calls}
}
const order=(steps,task='do it',more={})=>({kind:'order',reply:'Okay.',task,when:'now',steps,finished:true,remember:'',...more})

test('an order is carried out, measured and closed',async()=>{
  const {s,life,run}=rig({hear:order([{do:'circle',around:'table',times:2},{do:'point',at:'piano',seconds:2}],'walk around the table twice and point at the piano')})
  life.hear('Leo','Room','umrundet zweimal den Tisch und zeig aufs Klavier','Leo')
  const t=await run(120,()=>s.minds.Leo.tasks[0]?.status==='done')
  assert.ok(t<60,JSON.stringify(s.minds.Leo.tasks)+t)
  assert.match(s.minds.Leo.practice.find(r=>r.op==='circle').result,/around table 2/)
  assert.match(s.minds.Leo.practice.find(r=>r.op==='point').result,/piano/)
})
test('words at the start of a plan are spoken once, also when a drawing follows',async()=>{
  const draw={see:'empty',strokes:[{part:'line',name:'red',color:'#d84b3c',brush:4,tool:'marker',hand:'line',points:[[10,10],[60,80]]}],then:'finished',title:'Cat'}
  for(const step of [.05,.5]){
    const {s,life}=rig({stroke:()=>draw,hear:order([{do:'say',text:'Fine. Drawing.'},{do:'start',activity:'draw',idea:'a cat',together:'alone'}],'draw a cat',{reply:'Starting now.'})})
    life.hear('Nia','Room','draw a cat','Nia')
    for(let t=0;t<40;t+=step){for(let k=0;k<step/.05;k++)tick(s,.05);life.step();await null}
    assert.deepEqual(s.chat.filter(c=>c.from==='Nia'&&c.text==='Fine. Drawing.').length,1,'step '+step)
    const lines=s.chat.filter(c=>c.from==='Nia').map(c=>c.text)
    assert.deepEqual(lines.slice(0,2),['Starting now.','Fine. Drawing.'],'planned words stay before the started activity')
  }
})
test('the eye-facing clock includes seconds',()=>{
  const {s}=rig()
  assert.match(whereText(s,'Leo'),/It is .*\b\d\d:\d\d:\d\d o’clock/)
})
test('a look-only order without reply words remains open for a real answer',async()=>{
  // Only when the host asked for words. A plain “look at the piano” is done by looking.
  for(const [text,fin] of [['what stands on the piano?',false],['look at the piano',true]]){
    const {s,life}=rig({hear:order([{do:'look',at:'piano'}],text,{reply:''})})
    life.hear('Leo','Room',text,'Leo')
    for(let i=0;i<5;i++)await Promise.resolve()
    assert.equal(s.minds.Leo.doing?.fin,fin,text)
  }
})
test('private completion history names the private task',async()=>{
  const {s,life,run}=rig()
  life.order('Leo',{text:'close the secret journal',steps:[{do:'jump',times:1}],fin:true,secret:true})
  await run(20)
  assert.ok(s.minds.Leo.story.some(row=>/private task.*own steps/.test(row)),s.minds.Leo.story)
})
test('a pen in the hand goes back by itself when they go to the piano, other things stay their decision',async()=>{
  const phrase=()=>({notes:[[60,0,1,80]],bpm:90,title:'Calm',then:'finished',say:''}),play={do:'start',activity:'music',idea:'calm',together:'alone'}
  const pen=rig({phrase,hear:order([play],'go play piano',{reply:''})})
  pen.s.people.Leo.held='pen';pen.life.hear('Leo','Room','go play piano','Leo')
  await pen.run(60,()=>pen.calls.some(c=>c[0]==='phrase'))
  assert.equal(pen.s.people.Leo.held,null);assert.ok(pen.calls.some(c=>c[0]==='phrase'),JSON.stringify(pen.s.minds.Leo.tasks))
  const seen=[],apple=rig({phrase,hear:order([play],'go play piano',{reply:''}),act:(c,times)=>{seen.push(JSON.stringify(c));return times===1?{steps:[{do:'drop'},play],then:'finished'}:{steps:[],then:'finished'}}})
  apple.s.people.Leo.held='apple';apple.life.hear('Leo','Room','go play piano','Leo')
  await apple.run(60,()=>apple.calls.some(c=>c[0]==='phrase'))
  assert.match(seen[0]||'',/hand is occupied: apple/)
  assert.ok(apple.calls.some(c=>c[0]==='phrase'),JSON.stringify(apple.s.minds.Leo.tasks))
})
test('two failed attempts are counted and the resident can stop without losing the apple',async()=>{
  const play={do:'start',activity:'music',idea:'calm',together:'alone'}
  const {s,life,run,calls}=rig({hear:order([play],'go play piano',{reply:''}),act:(c,i)=>i===1?{steps:[play],then:'finished'}:{steps:[],then:'cannot',think:c.done.at(-1)}})
  s.people.Leo.held='apple';life.hear('Leo','Room','go play piano','Leo')
  await run(60,()=>s.minds.Leo.tasks[0]?.status==='failed')
  const [row]=s.minds.Leo.tasks
  assert.equal(row.status,'failed');assert.match(row.result,/hand is occupied: apple/)
  const decisions=calls.filter(c=>c[0]==='act')
  assert.equal(decisions.length,2);assert.match(decisions[1][1].done.at(-1),/tried 2 times/);assert.equal(s.people.Leo.held,'apple')
})
test('everyday sentences are understood without a model',()=>{
  const {s}=rig(),ask=t=>quick(s,'Leo',t)?.steps
  assert.deepEqual(ask('Leo, walk around the table three times'),[{do:'circle',around:'table',times:3,run:false}])
  assert.deepEqual(ask('follow me please'),[{do:'follow',who:'You',seconds:0}])
  assert.deepEqual(ask('rotate around the piano twice and then point at Nia'),[{do:'circle',around:'piano',times:2,run:false},{do:'point',at:'Nia',seconds:3}])
  assert.deepEqual(ask('shake hands with Nia'),[{do:'greet',who:'Nia',how:'handshake'}])
  assert.deepEqual(ask('give me the apple'),[{do:'take',what:'apple'},{do:'give',who:'You'}])
  assert.deepEqual(ask('jump 3 times, then wave at me').map(t=>t.do),['jump','body'])
  assert.deepEqual(ask('go to the pond'),[{do:'go',to:'pond',run:false}])
  for(const t of ['what are you doing?','build a house','go to the moon','do not follow me','tell me a story','draw a cat and give it to Nia','walk like a robot'])assert.equal(ask(t),undefined,t)
})
test('a newer order interrupts long work, and the work goes on afterwards',async()=>{
  let n=0
  const {s,life,run}=rig({stroke:()=>({see:'',strokes:[{part:'line '+(++n),name:'red',color:'#d84b3c',brush:4,tool:'marker',hand:'line',points:[[5+n*6,10],[5+n*6,80]]}],then:n>7?'finished':'keep going',title:'Bars',say:''}),
    hear:c=>/draw/.test(c.text)?order([{do:'start',activity:'draw',idea:'bars',together:'alone'}],'draw bars'):order([{do:'jump',times:2}],'jump twice')})
  life.hear('Leo','Room','please draw some bars for us','Leo')
  await run(100,()=>s.lines.length>2);assert.equal(s.minds.Leo.doing.kind,'draw');assert.equal(s.minds.Leo.doing.under.kind,'task')
  life.hear('Leo','Room','quickly hop a couple of times','Leo');await run(1)
  assert.deepEqual(s.minds.Leo.tasks.filter(r=>r.must).map(r=>r.status),['active','paused'])
  await run(200,()=>s.minds.Leo.tasks.every(r=>r.status==='done'))
  assert.deepEqual(s.minds.Leo.tasks.map(r=>r.status),['done','done'],JSON.stringify(s.minds.Leo.tasks))
  assert.equal(s.gallery.at(-1)?.title,'Bars');assert.equal(s.skills.Leo.draw.ok,n)
})
test('stop means stop, and nothing comes back by itself',async()=>{
  const {s,life,run}=rig({hear:order([{do:'follow',who:'You',seconds:0}],'follow me')})
  life.hear('Nia','Room','stay close behind me all the time','Nia');await run(3)
  assert.equal(s.people.Nia.action?.op,'follow')
  life.stop('Nia');await run(20)
  assert.ok(!s.people.Nia.action&&!s.minds.Nia.doing);assert.equal(s.minds.Nia.tasks[0].status,'stopped')
})
test('"after that" waits its turn',async()=>{
  const {s,life,run}=rig({hear:c=>/then/.test(c.text)?order([{do:'jump',times:1}],'jump',{when:'after'}):order([{do:'go',to:'pond',run:false}],'go to the pond')})
  life.hear('Leo','Room','off to the water with you','Leo');await run(3)
  life.hear('Leo','Room','then a hop','Leo');await run(2)
  assert.equal(s.minds.Leo.doing.idea,'go to the pond')
  await run(90,()=>s.minds.Leo.tasks.every(r=>r.status==='done'))
  const ops=s.minds.Leo.practice.map(r=>r.op);assert.ok(ops.indexOf('go')<ops.indexOf('jump')&&ops.includes('jump'),ops.join())
})
test('residents may refuse each other, but a handshake the host wants happens',async()=>{
  for(const [answer,ok] of [['no',false],['yes, now',true]]){
    const {s,life,run}=rig({asked:{answer,say:''}});s.settings.auto=false
    s.minds.Leo.asks=[];life.order('Leo',{text:'x',steps:[{do:'greet',who:'Nia',how:'handshake'}],fin:true})
    s.minds.Leo.doing.must=ok
    await run(40,()=>s.minds.Leo.practice.some(r=>r.op==='greet'))
    assert.equal(s.minds.Leo.practice.find(r=>r.op==='greet')?.ok,ok,answer)
  }
})
test('the next decision sees the shared contact while its order is still active',async()=>{
  const text="Leo, put your hand on Nia's shoulder."
  const {s,life,run,calls}=rig({hear:order([{do:'greet',who:'Nia',how:'shoulder touch'}],text,{reply:'',finished:false})})
  life.hear('Leo','Room',text,'Leo')
  await run(40,()=>s.minds.Leo.tasks[0]?.status==='done')
  const turns=calls.filter(([kind,c])=>kind==='act'&&c.name==='Leo')
  assert.equal(turns.length,1)
  const c=turns[0][1]
  assert.equal(c.stepSucceeded,true)
  assert.equal(c.done.at(-1),'- offer Nia a shoulder touch: Shared a shoulder touch with Nia')
  assert.equal(c.orderRows[0].status,'active')
  assert.equal(s.minds.Leo.tasks[0].status,'done')
})
test('a wish from another resident is a choice, and orders of the host go first',async()=>{
  const {s,life,run,calls}=rig({asked:c=>({answer:c.orderActive?'yes, after this':'yes, now',say:'Sure.'}),act:(c,i)=>i>1?{think:'',steps:[],then:'finished'}:{think:'',steps:[{do:'jump',times:1}],then:'keep going'}})
  life.order('Nia',{text:'walk to the pond',steps:[{do:'go',to:'pond'}],fin:true})
  s.minds.Nia.asks.push({from:'Leo',text:'come and jump with me',at:s.time})
  await run(3)
  const peer=calls.find(r=>r[0]==='asked')[1]
  assert.equal(peer.orderActive,true)
  assert.equal(peer.must,false,'a peer does not inherit the host’s authority')
  assert.deepEqual(s.minds.Nia.tasks.map(r=>[r.from,r.status]),[['You','active'],['Leo','waiting']])
  await run(90,()=>s.minds.Nia.tasks.every(r=>r.status==='done'))
  assert.ok(s.minds.Nia.tasks.every(r=>r.status==='done'),JSON.stringify(s.minds.Nia.tasks))
})
test('two draw together, one on each half',async()=>{
  const n={Leo:0,Nia:0}
  const {s,life,run}=rig({stroke:c=>({see:'',strokes:[{part:'p'+(++n[c.name]),name:'blue',color:'#2f74c9',brush:12,tool:'chalk',hand:'line',points:[[10,10*n[c.name]],[90,10*n[c.name]]]}],then:n[c.name]>3?'finished':'keep going',title:'Us',say:''})})
  life.order('Leo',{text:'draw together',steps:[{do:'start',activity:'draw',idea:'two hills',together:'Nia'}],fin:true})
  await run(170,()=>s.gallery.length)
  const lines=s.gallery[0]?.lines||[]
  assert.ok(lines.length>=8,lines.length+JSON.stringify(s.minds.Leo.tasks)+JSON.stringify(s.minds.Nia.tasks))
  assert.ok(lines.some(l=>l[2]<.48)&&lines.some(l=>l[0]>.52)&&lines.every(l=>l[6]==='chalk'))
  assert.equal(s.gallery[0].by,'Leo & Nia');assert.equal(s.album.length,1)
})
test('they build outside with their own blocks, switch it on and give it a name',async()=>{
  const {s,life,run,calls}=rig({site:(c,i)=>i===1?{see:'',remove:[],press:[],then:'keep going',title:'',say:'',place:[{part:'hut',kind:'brick',from:[2,0,2],to:[7,4,7],facing:'south',data:0,hollow:true},{part:'lever',kind:'lever',from:[9,0,3],to:[9,0,3],facing:'north',data:0,hollow:false},{part:'wire',kind:'wire',from:[10,0,3],to:[12,0,3],facing:'north',data:0,hollow:false},{part:'lamp',kind:'lamp',from:[13,0,3],to:[13,0,3],facing:'north',data:0,hollow:false}]}
    :i===2?{see:'',remove:[{from:[4,0,7],to:[5,3,7]}],place:[],press:[9,0,3],then:'keep going',title:'',say:''}:{see:'',remove:[],place:[],press:[],then:'finished',title:'Lamp hut',say:''}})
  life.order('Leo',{text:'build a hut',steps:[{do:'start',activity:'outside build',idea:'a hut with a lamp',together:'alone'}],fin:true})
  const t=await run(400,()=>s.minds.Leo.tasks[0].status==='done'),m=s.grid.makes[0]
  assert.equal(m?.name,'Lamp hut',JSON.stringify(m?.log)+JSON.stringify(s.minds.Leo.tasks))
  assert.equal(cell(s,m.x+13,0,m.z+3)[2],1);assert.equal(cell(s,m.x+4,1,m.z+7),undefined);assert.ok(cell(s,m.x+2,4,m.z+2))
  assert.match(calls.filter(r=>r[0]==='site')[2][1].power,/lamp \[13,0,3\] on/)
  assert.match(siteView(s,m),/Each row runs from x 2/);assert.ok(t<300,t)
})
test('a plan that starts in the air or walls the builder in still becomes a whole building',async()=>{
  const at=(part,kind,from,to,hollow=false)=>({part,kind,from,to,facing:'south',data:0,hollow})
  const none={see:'',remove:[],press:[],title:'',say:''}
  const {s,life,run}=rig({site:(c,i)=>c.name==='Leo'
    // A lighthouse whose lowest layer was planned one block too high.
    ?i===1?{...none,then:'finished',title:'Lighthouse',place:[...[1,2,3,4,5,6].map(y=>at('tower','cream',[12,y,12],[17,y,17])),at('light','battery',[14,7,14],[14,7,14]),at('light','lamp',[14,8,14],[14,8,14])]}:{...none,then:'finished',title:'Lighthouse',place:[]}
    // Floor, solid ring by ring walls around the place where the builder stands, and a roof.
    :i===1?{...none,then:'finished',title:'Red Roof',place:[at('floor','wood',[1,0,1],[9,0,8]),at('walls','brick',[1,1,1],[9,4,8],true),at('roof','red',[1,5,1],[9,5,8])]}:{...none,then:'finished',title:'Red Roof',place:[]}})
  life.order('Leo',{text:'build a lighthouse',steps:[{do:'start',activity:'outside build',idea:'a lighthouse',together:'alone'}],fin:true})
  life.order('Nia',{text:'build a house',steps:[{do:'start',activity:'outside build',idea:'a house',together:'alone'}],fin:true})
  const t=await run(300,()=>['Leo','Nia'].every(n=>s.minds[n].tasks[0].status==='done'))
  const count=name=>{const m=s.grid.makes.find(m=>m.name===name);assert.ok(m,name+' is missing '+JSON.stringify(s.grid.makes.map(m=>[m.name,m.log])));return [m,Object.keys(s.grid.cells).filter(k=>{const [x,,z]=k.split(',').map(Number);return x>=m.x&&x<m.x+m.w&&z>=m.z&&z<m.z+m.d}).length]}
  const [tower,a]=count('Lighthouse'),[house,b]=count('Red Roof')
  assert.equal(a,6*36+2,JSON.stringify(tower.log));assert.ok(cell(s,tower.x+12,0,tower.z+12));assert.equal(cell(s,tower.x+14,7,tower.z+14)[2],1)
  assert.equal(b,72+4*30+72,JSON.stringify(house.log))
  assert.ok(t<200,'took '+t)
})
test('a building is not called finished while parts of it failed',async()=>{
  const at=(kind,from,to)=>({part:kind,kind,from,to,facing:'south',data:0,hollow:false}),none={see:'',remove:[],press:[],title:'Bits',say:'',then:'finished'}
  const {s,life,run,calls}=rig({site:(c,i)=>({...none,place:i===1?[at('stone',[3,0,3],[5,0,5]),at('plate',[3,1,3],[6,1,3])]:i===2?[at('stone',[6,0,3],[6,0,3]),at('plate',[6,1,3],[6,1,3])]:[]})})
  life.order('Leo',{text:'build bits',steps:[{do:'start',activity:'outside build',idea:'bits',together:'alone'}],fin:true})
  await run(200,()=>s.minds.Leo.tasks[0].status==='done')
  const m=s.grid.makes[0],looks=calls.filter(r=>r[0]==='site')
  assert.equal(s.minds.Leo.tasks[0].status,'done');assert.equal(looks.length,2,JSON.stringify(m.log))
  assert.match(looks[1][1].done.join(),/3 of 4 blocks.*needs a block under it.*not finished yet/);assert.equal(cell(s,m.x+6,1,m.z+3)?.[0],'plate')
})
test('a wire never swallows a lamp, and a lamp on a clock blinks',async()=>{
  const at=(part,kind,from,to,data=0)=>({part,kind,from,to,facing:'south',data,hollow:false})
  const {s,life,run}=rig({site:(c,i)=>({see:'',remove:[],press:[],title:'Beacon',say:'',then:'finished',place:i===1?[at('tower','brick',[5,0,5],[5,3,5]),at('clock','clock',[5,4,5],[5,4,5],8),at('lamp','lamp',[5,5,5],[5,5,5]),at('wire','wire',[5,0,5],[5,5,5])]:[]})})
  life.order('Leo',{text:'build a beacon',steps:[{do:'start',activity:'outside build',idea:'a beacon',together:'alone'}],fin:true})
  await run(120,()=>s.minds.Leo.tasks[0].status==='done')
  const m=s.grid.makes[0],lamp=()=>cell(s,m.x+5,5,m.z+5);assert.equal(lamp()?.[0],'lamp',JSON.stringify(m.log));for(let y=0;y<4;y++)assert.equal(cell(s,m.x+5,y,m.z+5)?.[0],'brick')
  const seen=new Set();for(let i=0;i<120;i++){tick(s,1/30);seen.add(lamp()[2])}assert.equal(seen.size,2)
})
test('a lamp without power is noticed, and they repair it themselves',async()=>{
  const at=(part,kind,at,data=0)=>({part,kind,from:at,to:at,facing:'south',data,hollow:false})
  const {s,life,run,calls}=rig({site:(c,i)=>({see:'',remove:[],press:[],title:'Lantern',say:'',then:'finished',place:i===1?[at('post','brick',[5,0,5]),at('lamp','lamp',[5,1,5]),at('lamp','lamp',[9,0,5]),at('wire','wire',[10,0,5]),at('lever','lever',[11,0,5])]:i===2?[at('battery','battery',[4,1,5])]:[]})})
  life.order('Leo',{text:'build a lantern',steps:[{do:'start',activity:'outside build',idea:'a lantern',together:'alone'}],fin:true})
  await run(120,()=>s.minds.Leo.tasks[0].status==='done')
  const looks=calls.filter(r=>r[0]==='site'),m=s.grid.makes[0]
  assert.equal(looks.length,2,JSON.stringify(m.log));assert.match(looks[1][1].power,/Without any power source: lamp \[5,1,5\]\./)
  assert.match(looks[1][1].done.join(),/can never work/);for(let i=0;i<30;i++)tick(s,1/30);assert.equal(cell(s,m.x+5,1,m.z+5)[2],1)
})
test('buildings leave the flag free, and going somewhere in a car means driving there',()=>{
  const {s}=rig();for(const f of [{x:-14,z:4},{x:14,z:-16},{x:-24,z:20}]){
    s.flag=f;const q=siteFor(s,f),inX=f.x/B>q.x-2&&f.x/B<q.x+q.w+2,inZ=f.z/B>q.z-2&&f.z/B<q.z+q.d+2
    assert.ok(!(inX&&inZ),JSON.stringify([f,q]));assert.ok(Math.hypot((q.x+q.w/2)*B-f.x,(q.z+q.d/2)*B-f.z)<17,JSON.stringify([f,q]))
  }
  spawnThing(s,{name:'Zip',what:'a car',size:'ride',does:['drive'],speed:5,tone:3,parts:[{name:'body',shape:'box',at:[5,4,5],size:[4,2,8],tilt:[0,0,0],color:'#2f74c9',moves:'still',axis:'x',glow:false}]},{x:0,z:16,y:0},0)
  assert.deepEqual(compile(s,'Leo',{do:'go',to:'pond'}).ops.map(o=>o.op),['go'])
  s.people.Leo.ride=s.things[0].id;assert.deepEqual(compile(s,'Leo',{do:'go',to:'pond'}).ops.map(o=>o.op),['drive'])
  assert.deepEqual(compile(s,'Leo',{do:'go',to:'piano'}).ops.map(o=>o.op),['off','go'])
})
test('residents know what their things are, not only their names',()=>{
  const {s}=rig();spawnThing(s,{name:'Blue Comet',what:'a blue race car',size:'ride',does:['drive'],speed:5,tone:3,parts:[{name:'body',shape:'box',at:[5,4,5],size:[4,2,8],tilt:[0,0,0],color:'#2f74c9',moves:'still',axis:'x',glow:false}]},{x:0,z:14,y:0},0);s.things[0].by='Nia'
  assert.match(surroundings(s,'Nia').things[0],/^Blue Comet = a blue race car, yours, can drive, \d/);assert.match(surroundings(s,'Leo').things[0],/made by Nia/);assert.ok(surroundings(s,'Leo').rides.includes('Blue Comet'))
})
test('an invented gadget is made, picked up and used on somebody',async()=>{
  const part=(name,shape,at,size)=>({name,shape,at,size,tilt:[0,0,0],color:'#d84b3c',moves:'still',axis:'x',glow:false})
  const {s,life,run}=rig({invent:{name:'Popper',what:'pops',size:'hand',does:['foam'],speed:5,tone:4,parts:[part('body','box',[5,5,5],[2,2,8]),part('grip','box',[5,3,7],[1,3,1]),part('tip','tube',[5,5,1],[1,2,1])]}})
  life.order('Leo',{text:'make a toy and use it',steps:[{do:'start',activity:'invent',idea:'a foam popper',together:'alone'},{do:'use',what:'Popper',at:'Nia'}],fin:true})
  await run(120,()=>s.minds.Leo.tasks[0].status==='done')
  assert.equal(s.minds.Leo.tasks[0].status,'done',JSON.stringify(s.minds.Leo));assert.equal(s.things[0].name,'Popper');assert.equal(s.things[0].used,1);assert.equal(s.people.Leo.held,'t1')
})
test('football is played by decisions, in two teams',async()=>{
  const {s,life,run}=rig({play:(c,i)=>({move:c.name==='Leo'?{do:'shoot',power:70,lift:4}:{do:'defend',seconds:4},say:'',then:i>7?'finished':'keep playing'})})
  for(const n of ['Leo','Nia'])life.order(n,{text:'football',steps:[{do:'start',activity:'football',idea:'',together:'alone'}],fin:true})
  await run(260,()=>['Leo','Nia'].every(n=>s.minds[n].tasks[0].status==='done'))
  assert.notEqual(s.soccer.teams.Leo,s.soccer.teams.Nia);assert.ok(s.skills.Leo.kick?.ok>=3,JSON.stringify(s.skills.Leo));assert.ok(s.skills.Nia.guard?.ok>=2)
})
test('a gift changes hands',async()=>{
  const {s,life,run}=rig()
  life.order('Leo',{text:'bring Nia the apple',steps:[{do:'take',what:'apple'},{do:'give',who:'Nia'}],fin:true})
  await run(70,()=>s.minds.Leo.tasks[0].status==='done')
  assert.equal(s.people.Nia.held,'apple',JSON.stringify(s.minds.Leo.practice.slice(-4)))
})
test('a full notebook is rewritten by its owner',async()=>{
  const {s,life,run}=rig({condense:{entries:['Leo likes blue.']}})
  for(let i=0;i<30;i++)life.remember('Leo','line '+i+' '+'x'.repeat(100))
  await run(2);assert.deepEqual(s.minds.Leo.book.map(r=>r.text),['Leo likes blue.'])
})
test('ten residents live together, and one can leave',async()=>{
  const {s,life,run}=rig({choose:(c,i)=>({do:'own steps',idea:'walk to the pond',say:'',with:null,minutes:0,thought:'Water is nice, thought '+i,feeling:'calm',goal:'see the pond'}),act:(c,i)=>({think:'',steps:[{do:'go',to:i%2?'pond':'campfire',run:true}],then:'finished'})})
  s.settings.auto=true
  for(const n of ['Mira','Ben','Zoé','Ana','Kai','Lu','Tom','Eva'])life.welcome(addResident(s,n,{},housing(s)))
  await run(60)
  assert.ok(Object.keys(s.minds).filter(n=>s.minds[n].practice.some(r=>r.op==='go'&&r.ok)).length>=8,JSON.stringify(Object.keys(s.minds).map(n=>[n,s.minds[n].error,s.minds[n].practice.at(-1)?.result])))
})
test('poses become joints, and unknown wishes never break a body',()=>{
  const f=movement([{right_arm:'wave',left_arm:'on hip',fingers:'open',head:'nod',lean:'forward',legs:'crouch',tenths:12},{right_arm:'up',left_arm:'up',fingers:'peace',head:'up',lean:'none',legs:'jump',tenths:5}])
  assert.ok(f.length===5&&f.every(t=>t.time>=.15)&&f[4].jump&&f[4].joints.rightRing===90)
  const s=createWorld()
  for(const step of [{do:'take',what:'moon'},{do:'use',what:'x',at:'y'},{do:'fly'},{do:'ride',what:'z'},{do:'start',activity:'swim'}])assert.ok(compile(s,'Leo',step).bad,JSON.stringify(step))
  assert.ok(surroundings(s,'Leo').near.length>5);assert.equal(spread({x:0,z:0,w:24,d:24},{from:[0,0,0],to:[9,3,9],kind:'brick',hollow:true}).length,144)
})

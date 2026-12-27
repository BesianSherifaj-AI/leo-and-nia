import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {marksOn} from '../web/board.js'
import {unmade,computerReceipt} from '../web/workFeedback.js'
import {call,initPhones} from '../web/messages.js'
import {createLife} from '../web/life.js'
import {machineFacts} from '../web/machineFacts.js'
import {partSpec} from '../web/circuits.js'
import {vehicleTool} from '../web/vehicle.js'
import {openApp} from '../web/deskedit.js'
import {checkMarks,leftOut,inked} from '../web/checkMarks.js'
import {runDevices} from '../web/circuits.js'

const mark=(part,id)=>[.1,.1,.2,.2,'#24323d',.003,'ink',{part,id,side:'',shape:[[[1,1],[2,2]]]}]

test('a look at a sheet names the marks that are there, never a plan',()=>{
  assert.equal(marksOn([]),'nothing')
  assert.equal(marksOn([mark('head',1)]),'head')
  assert.equal(marksOn([mark('eye',1),mark('eye',2),mark('nose',3)]),'eye ×2, nose')
  assert.match(marksOn(Array.from({length:20},(_,i)=>mark('p'+i,i))),/6 more$/)
})
test('examining the board and the gallery reports what is drawn on them',()=>{
  const s=createWorld(),p=s.people.Leo
  for(const [to,at,want,lines] of [['big board',[0,-2.9],/Drawn on it now: head\./,[mark('head',1)]],['gallery',[-2.75,-3.05],/“Nia” by Leo, drawn on it: head/,[]],
    ['big board',[0,-2.9],/It is empty\. The newest finished picture, “Nia” by Leo, hangs in the gallery\. Drawn on it: head/,[]]]){
    s.lines=lines;s.gallery=[{id:1,slot:0,title:'Nia',by:'Leo',lines:[mark('head',1)]}]
    Object.assign(p,{x:at[0],z:at[1]})
    delete s.minds.Leo.result
    enqueue(s,'Leo',[{op:'examine',to,name:to}])
    for(let i=0;i<1200&&(p.action||p.queue.length);i++)tick(s,.05)
    const all=JSON.stringify(s.minds.Leo.result||'')
    assert.match(all,want,to)
  }
})
test('every kind of work has its plain fact for a turn without work',()=>{
  for(const kind of ['stroke','phrase','blocks','site','moves','code','invent','act'])assert.ok(unmade[kind]?.length>10,kind)
  assert.ok(Object.values(unmade).every(t=>!/\b(must|should|try|draw a)\b/i.test(t)),'facts only, no advice on what to make')
})
test('a second call tells who is still ringing, and who already answered',()=>{
  const s=createWorld();initPhones(s)
  for(const n of ['Leo','Nia']){const d=s.phones[n];d.battery=80;d.pocket=n}
  assert.equal(call(s,'You','call',['Nia']).ok,true)
  const ringing=call(s,'You','call',['Nia'])
  assert.equal(ringing.ok,false);assert.match(ringing.text,/Still ringing Nia/);assert.match(ringing.text,/no answer yet/)
  assert.match(call(s,'Nia','call',['You']).text||'',/You is calling you|powered phone/)
  s.calls[0].live.push('Nia');s.calls[0].ringing=[]
  assert.match(call(s,'You','call',['Nia']).text,/Already connected with Nia/)
})
test('a turn with only a note about a picture comes back with the fact that nothing was drawn',async()=>{
  const s=createWorld(),calls=[]
  s.settings={auto:false,manner:'ask',wishes:'always'}
  const life=createLife(s,{brain:async(kind,c)=>{
      calls.push([kind,c])
      if(kind!=='stroke')return {mode:'pass'}
      return calls.filter(q=>q[0]==='stroke').length===1?{mode:'attend',text:'',seconds:0,say:'',edits:[{note:'Eyes, nose, mouth and hair'}]}:{mode:'pause',text:'',edits:[]}
    },ready:()=>true,demo:()=>false,eyes:()=>'room-image',picture:()=>'paper-image',model:()=>({ready:true,room:48000,sees:true}),
    random:()=>.4,engaged:()=>false,changed(){},speak:()=>({timeline:{seconds:1,words:[0]}}),playCues(){}})
  life.order('Leo',{text:'Paint a face',steps:[{do:'start',activity:'draw',idea:'a face',together:'alone'}],fin:true})
  for(let i=0;i<2400&&calls.filter(q=>q[0]==='stroke').length<2;i++){tick(s,.05);life.step();await null;await null}
  const strokes=calls.filter(q=>q[0]==='stroke')
  assert.equal(strokes.length,2)
  assert.match(strokes[1][1].feedback,/Only your private words were saved/);assert.match(strokes[1][1].feedback,/Nothing was drawn/)
  assert.equal(s.lines.length,0)
})
test('a machine tells its battery, generator, wheel and motor in measured words',()=>{
  const J=partSpec({id:'b',kind:'battery'}).ratings.J
  const parts=[{id:'b',kind:'battery'},{id:'g',kind:'generator'},{id:'w',kind:'windWheel'},{id:'m',kind:'motor'},{id:'f',kind:'frame'}]
  const run=machineFacts(parts,{b:{chargingA:.03},g:{radSec:52,plus:6,watts:.2},w:{radSec:52,windMps:3},m:{radSec:4}},{b:J*.62})
  assert.deepEqual(run,['b battery 62% full, charging with 0.03 A','g generator turning, 6 V, 0.2 W made','w wind wheel turning, wind 3 m/s','m motor running'])
  assert.deepEqual(machineFacts(parts.slice(0,2),{b:{chargingA:0},g:{}},{b:J}),['b battery full, takes no more charge','g generator stands still'])
  assert.equal(machineFacts([parts[0]],{b:{amps:.5}},{b:J/2})[0],'b battery 50% full, giving 0.5 A')
  assert.match(machineFacts([parts[0]],{},{b:0})[0],/empty, no current flows/)
})
test('examining an own wind generator, in the hand or on the floor, shows if it is charging',()=>{
  const s=createWorld(),p=s.people.Leo
  s.things.push({v:2,name:'windgen',what:'',size:'table',id:'t1',by:'Leo',at:0,on:false,done:4,big:0,x:.6,y:0,z:0,yaw:0,parts:[
    {id:'f',kind:'frame',at:[0,0,0],size:[.2,.025,.28],rot:[0,0,0]},{id:'w',kind:'windWheel',at:[0,0,-.255],size:[.04,.23,.23],rot:[0,0,0]},
    {id:'g',kind:'generator',at:[.06,0,-.255],size:[.08,.06,.06],rot:[0,0,0]},{id:'b',kind:'battery',at:[0,-.3,.15],size:[.09,.04,.05],rot:[0,0,0]}],
    links:[{a:'f.mount',b:'w.mount'},{a:'w.shaft',b:'g.shaft'},{a:'b.plus',b:'g.plus'},{a:'b.minus',b:'g.minus'}],does:[]})
  s.items.t1={x:.6,y:.1,z:0,vx:0,vy:0,vz:0};Object.assign(p,{x:0,z:0})
  for(let i=0;i<20;i++)runDevices(s,.1)
  for(const held of [null,'t1']){
    p.held=held;delete s.minds.Leo.result
    enqueue(s,'Leo',[{op:'examine',to:'t1',name:'windgen'}])
    for(let i=0;i<1400&&(p.action||p.queue.length);i++)tick(s,.05)
    const r=s.minds.Leo.result
    assert.equal(r.ok,true,(held?'held: ':'floor: ')+r.result)
    assert.match(r.result,/Right now: .*wind wheel/);assert.match(r.result,/battery (full|\d+% full)/)
  }
})
test('a person at the tray leaves room beside them, or feels that they stand in the way',()=>{
  for(const [x,z,free] of [[0,-3.5,true],[0,-3.1,true],[-.6,-3.3,false]]){
    const s=createWorld(),p=s.people.Leo,q=s.people.Nia
    Object.assign(p,{x:0,z:0});Object.assign(q,{x,z})
    enqueue(s,'Leo',[{op:'approach',target:'pen'},{op:'take',target:'pen'}])
    for(let i=0;i<2400&&(p.action||p.queue.length);i++)tick(s,.05)
    const r=s.minds.Leo.result,felt=JSON.stringify(q.sense?.felt||[])
    if(free){assert.equal(r.ok,true,r.result);assert.equal(p.held,'pen');assert.doesNotMatch(felt,/get past you/)}
    else{assert.match(r.result,/^Blocked by Nia/);assert.match(felt,/Leo wanted to get past you/)}
    assert.deepEqual([q.x,q.z],[x,z],'nobody is pushed or walked aside')
  }
})
test('a vehicle without room names what is there, its size and ground that is really free',()=>{
  const s=createWorld(),no=vehicleTool(s,'Leo',{kind:'electric',x:0,z:0})
  assert.equal(no.ok,false);assert.match(no.text,/^No room at 0\.0, 0\.0 m, the Egg is there\. This vehicle covers [\d.]+ by [\d.]+ m\./)
  const [,x,z]=no.text.match(/Free ground of that size: (-?[\d.]+), (-?[\d.]+) m\.$/)
  assert.equal(s.things.length,0,'nothing is placed for them')
  assert.equal(vehicleTool(s,'Leo',{kind:'electric',x:+x,z:+z}).ok,true)
  assert.match(vehicleTool(s,'Leo',{kind:'boat',x:0,z:0}).text,/needs water.*nearest pond is centred at/)
})
test('an empty files window says that nothing was saved or built',()=>{
  const s=createWorld();openApp(s,'Leo','files')
  assert.equal(s.desk.summary,'No files yet. No machine or gadget has been built yet either.')
  s.files={plan:{text:'x'}};openApp(s,'Leo','files');assert.match(s.desk.summary,/plan/)
})
test('invisible strokes are named together, and a filled shape is never called empty',()=>{
  const row={strokes:[{d:'circle 40 50 9',color:'none',fill:'peachpuff',part:'face'},{d:'M1 1L3 4',color:'none',part:'nose'},{d:'circle 149 10 8'},{d:'M5 5L9 9',color:'none'}]}
  checkMarks(row,'Leo')
  assert.deepEqual(row.strokes.map(t=>t.part),['face'])
  assert.match(leftOut(row.skipped),/^strokes 2 \(nose\), 4: Color none without a fill leaves nothing to see\. \/ stroke 3: .*Outside the sheet/)
  assert.equal(inked(row.strokes[0]),'ink peachpuff fill, no outline')
  assert.equal(inked({color:'navy',tool:'chalk'}),'chalk navy line')
  assert.equal(inked({color:'black',fill:'white'}),'ink black line, white fill')
  assert.equal(inked({}),'ink dark line')
})
test('changing windows in turn is counted, and an empty workshop says that nothing exists yet',()=>{
  const s=createWorld();openApp(s,'Leo','workshop')
  assert.equal(s.desk.summary,'No design saved yet. No device or machine exists yet.')
  s.things.push({id:'t1',name:'fan',parts:[],does:[],x:0,y:0,z:0});openApp(s,'Leo','workshop')
  assert.match(s.desk.summary,/Built: fan \(t1\)\./)
  const a={turn:0,log:[]},turn=(op,text)=>{a.turn++;a.lastCommand=op;a.log.push(text);computerReceipt(a);return a.log.at(-1)}
  assert.equal(turn('open app','Opened files.'),'Opened files.')
  assert.equal(turn('open app','Opened workshop.'),'Opened workshop.')
  assert.equal(turn('open app','Opened files.'),'Opened files. You have only changed windows 3 times in a row (files, workshop, files). Nothing was run, measured or built in that time.')
  assert.equal(turn('run','It ran.\n5'),'It ran.\n5')
  assert.equal(turn('open app','Opened workshop.'),'Opened workshop.','work in between starts a new count')
})
test('a part that was left out is named once at the end, and again in the result if it stays away',async()=>{
  for(const repaired of [false,true]){
    const s=createWorld(),done=[];let k=0
    s.settings={auto:false,manner:'ask',wishes:'always'}
    const mark=(part,color)=>({d:'M40 40L60 40',part,color}),base={then:'finished',say:'',note:''}
    const answers=[{...base,strokes:[mark('head','none'),mark('tail','black')]},{...base,strokes:[]},{...base,strokes:repaired?[mark('head','black')]:[]}]
    const life=createLife(s,{brain:async(kind,c)=>{
        if(kind==='act'){done.push(c);return {mode:'pause',text:'',edits:[]}}
        if(kind!=='stroke')return {mode:'pass'}
        done.push(c);return structuredClone(answers[k++]||{mode:'pause',text:'',edits:[]})
      },ready:()=>true,demo:()=>false,eyes:()=>'room-image',picture:()=>'paper-image',model:()=>({ready:true,room:48000,sees:true}),
      random:()=>.4,engaged:()=>false,changed(){},speak:()=>({timeline:{seconds:1,words:[0]}}),playCues(){}})
    life.order('Leo',{text:'Draw a cat',steps:[{do:'start',activity:'draw',idea:'a cat',together:'alone'}],fin:false})
    for(let i=0;i<6000&&!done.some(c=>/finished/.test(JSON.stringify(c.done||'')));i++){tick(s,.05);life.step();await null;await null}
    assert.equal(k,3,'left out, then told once, then his own decision')
    const said=done.map(c=>(c.done||[]).at(-1)||'')
    assert.match(said[1],/^did not work|Left out stroke 1 \(head\): Color none/)
    assert.match(said[2],/^Not on the sheet: head\. It was left out earlier and not drawn since\./)
    assert.match(said.at(-1),repaired?/finished\. Drawn on it: tail, head\.$/:/finished\. Drawn on it: tail\. Not on it: head\.$/)
  }
})

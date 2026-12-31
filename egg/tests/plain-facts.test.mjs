import {partHelp,workshopHelp} from '../web/workshopHelp.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {buildResult,placeByHand} from '../web/buildturn.js'
import {marksOn} from '../web/board.js'
import {unmade,computerReceipt} from '../web/workFeedback.js'
import {call,initPhones} from '../web/messages.js'
import {createLife} from '../web/life.js'
import {written,geometry} from '../web/strokes.js'
import {bareProgram,runProgram} from '../web/chips.js'
import {musicCommand} from '../web/band.js'
import {sheet,lines,isSheet} from '../web/sheet.js'
import {editRefused,sheetRequest,apply as workApply,context,untouched} from '../web/workshop.js'
import {checkBlock} from '../web/blockkit.js'
import {parseABC} from '../web/notes.js'
import {compilePlan} from '../web/planSketch.js'
import {machineFacts} from '../web/machineFacts.js'
import {makerInput,controlReading} from '../web/makerInput.js'
import {put,press,cell} from '../web/grid.js'
import {siteReading,settle,powerText} from '../web/agent.js'
import {begin,next,finishDoing,targetsByActivity} from '../web/agenda.js'
import {partSpec,parts as machineParts,checkAssembly} from '../web/circuits.js'
import {ready} from '../web/mechanics.js'
import {vehicleTool,startRoads} from '../web/vehicle.js'
import {openApp} from '../web/deskedit.js'
import {checkMarks,leftOut,inked} from '../web/checkMarks.js'
import {runDevices,setControl} from '../web/circuits.js'
import {compile} from '../web/agent.js'
import {recipeLine} from '../web/substances.js'
import {printerCommand} from '../web/printer.js'
import {runComputer} from '../web/deskprogram.js'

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
for(const full of [false,true])test(full?'a full note book reports a dropped picture note':'a saved picture note reports that nothing was drawn',async()=>{
  const s=createWorld(),calls=[]
  if(full)s.minds.Leo.working=['First','Second','Third','Fourth']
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
  if(full){assert.match(strokes[1][1].feedback,/All four private slots are full/);assert.doesNotMatch(strokes[1][1].feedback,/were saved/)}
  else{assert.match(strokes[1][1].feedback,/Only your private words were saved/);assert.match(strokes[1][1].feedback,/Nothing was drawn/)}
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
    // One person never covers the whole tray. The cube stands in the free half.
    if(!free)Object.assign(s.items.cube,{x:-.1,z:-3.35})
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

// Leo's own turns at the computer, answered by a fixed list of commands.
async function session(commands,task='Make a game',adjust,pick){
  const s=createWorld(),seen=[]
  s.settings={auto:false,manner:'order'}
  const life=createLife(s,{brain:async(kind,c)=>{
      if(kind!=='code')return {mode:'pass'}
      seen.push(structuredClone(c))
      const r={program:'',say:'',think:'',...structuredClone(commands[seen.length-1]||{do:'leave'})};adjust?.(r,s);return r
    },ready:()=>true,demo:()=>false,eyes:()=>null,picture:()=>null,model:()=>({ready:true,room:48000,sees:false}),
    random:()=>.4,engaged:()=>false,changed(){},speak(){}})
  life.order('Leo',{text:task,steps:[{do:'start',activity:'computer',idea:task}],fin:false})
  for(let i=0;i<6000&&seen.length<=commands.length;i++){tick(s,.05);life.step();await null;await null}
  return seen.slice(1).map(pick||(c=>[c.app,c.done.at(-1),c.done,c.computer?.seated,s]))
}
test('a program that runs, stops or answers a key says so, and never both',async()=>{
  const game='screen.size(320,180)\ndef frame(dt):\n    screen.clear("navy")\n    screen.circle(80 if key("left") else 160,90,8,"gold")'
  const got=await session([{do:'open app',name:'games',program:'help'},{do:'run',program:game},{do:'key',name:'left'},{do:'edit lines',name:'2 and 3',program:'def frame(dt):\n    screen.clear("navy")'},{do:'run',program:'def frame(dt):\n    x=nothere'}])
  assert.deepEqual(got.map(q=>q[0]),['games','games','games','code','code'])
  assert.match(got[0][1],/^Opened games\. .*Saved: none/ )
  assert.match(got[1][1],/^It is running, \d+ frames so far without an error\. It reads the key left\./)
  assert.match(got[2][1],/^Pressed left\. The picture changed [12] times in the \d+ frames since\. The program reads left\./)
  assert.match(got[3][1],/^Nothing changed\. Line 2 and 3 of the program already reads exactly like this\./)
  assert.match(got[4][1],/^The program started and stopped after 0 frames\. line 2: NameError/)
  assert.doesNotMatch(got[4][1],/It ran/)
})
test('a refused machine sheet leaves the workshop open and names the pins that exist',async()=>{
  const got=await session([{do:'open app',name:'workshop'},{do:'workshop',workshop:{rev:0,ops:[{op:'sheet',text:'new assembly car; add f frame 0 0.06 0; add m motor on f top; add w wheel on f left; fit m.shaft w.a; test'}]}}],'Build a car')
  assert.deepEqual(got.map(q=>q[0]),['workshop','workshop'])
  assert.match(got[1][1],/w is a wheel and has no pin a\. Its pins: mount, shaft, through\. Shaft pins of w: w\.shaft, w\.through\./)
  assert.throws(()=>sheet(['add f frame','add m motor on f top','add w wheel on f left','fit m.mount w.shaft']),/m\.mount is a mount pin, fit joins shaft pins\. Shaft pin of m: m\.shaft\./)
})
test('marks written as SVG tags or with named numbers are drawn, everything else stays as written',()=>{
  assert.deepEqual(written({d:'path d="M5 5 Q55 18 75 14" color="#8B7355" fill="none" layer="details" opacity="0.4"',part:'hair'}),{d:'M5 5 Q55 18 75 14',part:'hair',color:'#8B7355',fill:'none',layer:'details',opacity:.4})
  assert.equal(written({d:'ellipse cx 75 cy 33 rx 18 ry 16'}).d,'ellipse 75 33 18 16')
  assert.deepEqual(written({d:'<circle cx="62" cy="42" r="3" fill="red"/>',fill:'blue'}),{d:'circle 62 42 3',fill:'blue'})
  assert.equal(written({d:'<rect x="1" y="2" width="30" height="20"/>'}).d,'rect 1 2 30 20')
  assert.equal(written({group:[{d:'path d="M1 1L2 2"'}]}).group[0].d,'M1 1L2 2')
  for(const d of ['M5 5L9 9','ellipse 75 48 28 36','text 10 10 5 x=5 is it','undo','look','line 1 2 3 4','path M1 1L2 2','ellipse cx 75 cy 33'])assert.deepEqual(written({d}),{d})
  const row={strokes:[{d:'path d="M5 5 L55 18"',part:'hair'},{d:'ellipse a b c d',part:'eye'}]}
  checkMarks(row,'Leo')
  assert.equal(row.strokes.length,1)
  assert.match(row.skipped[0],/^stroke 2 \(eye\): “a” is not a number\. d holds only the shape/)
})
test('every voice may write its header again, a real change in the middle is still refused',()=>{
  const head='Q:1/4=96\nM:4/4\nL:1/4\nV:1 instrument=piano\nK:C\nE G A G|\n'
  const got=parseABC(head+'V:2 instrument=marimba\nK:C\nM:4/4\nL:1/4\nC D E F|')
  assert.deepEqual(got.voices.map(v=>v.instrument),['piano','marimba'])
  // Its own key counts for this voice only: F becomes F sharp.
  const own=parseABC(head+'V:2 instrument=marimba\nK:G\nC D E F|')
  assert.deepEqual(own.notes.filter(n=>n[4]==='marimba').map(n=>n[1]),[60,62,64,66])
  assert.deepEqual(own.notes.filter(n=>n[4]==='piano').map(n=>n[1]),[64,67,69,67])
  assert.throws(()=>parseABC(head+'K:G\nE G A G|'),/Place K: before the music/)
  assert.throws(()=>parseABC(head+'V:2 instrument=marimba\nQ:1/4=120\nE G A G|'),/Place Q: before the music/)
})
test('a refused house line gives its measured size and the tools that exist',()=>{
  assert.throws(()=>compilePlan('wall 0 0 6 0 2.8 .2; floor 1 1 6 5 0 .15'),/Line 2 · Use positive dimensions\. floor came out 6 wide, 5 deep, 0 high\./)
  assert.throws(()=>compilePlan('wall 0 0 6 0 2.8 .2; material brick'),/Unknown tool “material”\. A material is the last word of a piece.*Tools: room tower wall/)
})
test('a circle with two radii and an unquoted path are drawn, a wrong count is named',()=>{
  assert.equal(written({d:'circle cx=75 cy=55 rx=20 ry=17'}).d,'ellipse 75 55 20 17')
  assert.equal(written({d:'path d=M97 82C120 82 120 55 110 45'}).d,'M97 82C120 82 120 55 110 45')
  const line=geometry('circle 75 48 28 33')[0]
  assert.ok(Math.abs(Math.max(...line.map(p=>p[0]))-103)<.01&&Math.abs(Math.max(...line.map(p=>p[1]))-81)<.01)
  assert.throws(()=>geometry('ellipse 75 48 28'),/ellipse takes 4 numbers, cx cy rx ry\. This one has 3: 75 48 28\./)
  assert.throws(()=>geometry('blob 1 2'),/This begins with “blob”/)
})
test('a program loses the quote and brace of its envelope, nothing else',()=>{
  assert.equal(bareProgram("fill('brick', 1, 2, 3)'}"),"fill('brick', 1, 2, 3)")
  assert.equal(bareProgram('x=1\nfill("a", hollow=False)"}\n'),'x=1\nfill("a", hollow=False)')
  for(const p of ["d={'a':'b'}","print({'a':'x'})","x={'k':1,\n 'm':'n'}","print(1)","s='}'"])assert.equal(bareProgram(p),p)
  const s=createWorld(),r=runProgram(s,'Leo',"fill('brick',0,1,0,1,1,1)'}")
  assert.equal(r.error||'','');assert.ok(r.design.cells.size>=4)
})
test('a connection waits for a part added further down, and an occupied pin names those still free',()=>{
  assert.equal(sheet(['add f frame','add p pump on f top','power bat p','add bat battery on f left']).filter(q=>q.op==='connect'&&q.a.startsWith('bat.')).length,2)
  assert.throws(()=>sheet(['add f frame','move bat 0 0 0','cut bat f']),/Line 3/)
  assert.throws(()=>sheet(['add f frame','add a axle on f top','add w wheel on a front']),/a\.mount already connected to f\.mount, by line 2 \(add a axle on f top\)\..*Still free on a: .*\(shaft\)/)
})
test('a song that was never saved is not a failed save',()=>{
  const s=createWorld()
  musicCommand(s,'Leo',{action:'write',abc:'M:4/4\nL:1/4\nK:C\nV:1 instrument=piano\nC D E F|'})
  assert.throws(()=>musicCommand(s,'Leo',{action:'open',title:'Guessing Game'}),/No saved song titled “Guessing Game”\. open with a title opens a saved song\. Saved: none\. Your open draft is “Untitled”, not saved\. Action save with a title stores it\./)
})
test('a wheel can be put on the end of an axle in the line that adds it',()=>{
  const ops=sheet(['new assembly cart','add f frame','add a axle on f bottom','add w wheel on a.b','add v wheel fit a.a'])
  const links=ops.filter(q=>q.op==='connect').map(q=>q.a+' '+q.b)
  assert.ok(links.includes('a.b w.shaft')&&links.includes('a.a v.shaft'),links.join(', '))
  const [w,v]=['w','v'].map(id=>ops.find(q=>q.id===id).at)
  assert.ok(Math.hypot(...w.map((x,i)=>x-v[i]))>.03)
  assert.throws(()=>sheet(['add f frame','add a axle on f bottom','add b battery on a.b']),/A battery has no shaft pin to put on a\.b\. Its pins:/)
  assert.throws(()=>sheet(['add f frame','add m motor on f top glue']),/Unknown add option glue\. After the kind come: on PART FACE/)
  assert.equal(written({d:'path d M75 45 L75 49'}).d,'M75 45 L75 49')
})
test('line numbers mean the refused sheet while the workshop is open',()=>{
  const s=createWorld();s.people.Leo.x=-5.22;s.people.Leo.z=-1.15
  const sent=editRefused(s,'Leo','2','add f frame')
  assert.equal(sent,null)
  const bad=workApply(s,'Leo',{rev:0,ops:[{op:'sheet',text:'new assembly cart; add f frame; power f; test'}]})
  assert.equal(bad.ok,false,bad.text)
  assert.match(editRefused(s,'Leo','x','').error,/refused sheet with lines 1 to 4/)
  const next=editRefused(s,'Leo','lines 3 to 3','add b battery on f top; add m motor on f left; power b m')
  assert.equal(next.workshop.ops[0].text,'new assembly cart; add f frame; add b battery on f top; add m motor on f left; power b m; test')
  const good=workApply(s,'Leo',next.workshop)
  assert.equal(good.ok,true,good.text)
})
test('a machine tells what its lamp, switch and water do right now',()=>{
  const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15})
  let r=workApply(s,'Leo',{rev:0,ops:[{op:'sheet',text:'new assembly lamp; add f frame; add b battery on f top 0 0; add s switch on f top 0.15 0; add l lamp on f top 0 0.15; power b l s; wire s.out l.in; test'}]})
  assert.equal(r.ok,true,r.text)
  r=workApply(s,'Leo',{rev:r.rev,ops:[{op:'sheet',text:'save; build'}]})
  const t=r.job.thing;t.id='t1';t.done=t.parts.length;s.things.push(t)
  runDevices(s,.2)
  assert.match(context(s,'Leo').summary,/Measured now on t1: .*s switch at 0, l lamp dark, it has power and its input is 0\./)
  s.work.devices.t1.controls.s=1
  runDevices(s,.3)
  assert.match(context(s,'Leo').summary,/s switch at 1, l lamp lit at 100%\./)
  assert.equal(machineFacts([{id:'t',kind:'tank'},{id:'p',kind:'pump'}],{t:{litres:.4},p:{powered:true,flowLps:0}}).join(', '),'t tank holds 0.4 litres, p pump has power but moves no water')
})
test('a refused sheet survives a lone test, and its lines can be deleted in usual words',()=>{
  const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15})
  const go=text=>workApply(s,'Leo',{rev:0,ops:[{op:'sheet',text}]})
  assert.equal(go('new assembly wet; add t tank 0 .1 0; add p pump .2 0 0; wire t.outlet p.plus; test').ok,false)
  const lone=go('test')
  assert.equal(lone.ok,false)
  assert.match(lone.text,/refused sheet of 5 lines is still there, not applied\. Its fault: /)
  assert.deepEqual(lines('revise; 4 remove 4; revise; 5 delete line 5',['a','b','c','d','e']),['a','b','c'])
  assert.deepEqual(lines('revise; 2 remove x',['a','b']),['a','remove x'])
})
test('out and outlet name the same single pin',()=>{
  const ops=sheet(['new assembly wet','add t tank 0 .1 0','add p pump .2 0 0','wire t.out p.inlet'])
  const link=ops.find(q=>q.op==='connect')
  assert.deepEqual([link.a,link.b].map(x=>x.split('.')[1]),['outlet','inlet'])
})
test('building commands understand the usual spellings and refuse the rest in words',()=>{
  const s=createWorld()
  const run=p=>runProgram(s,'Leo',p)
  assert.equal(run('place("stone", 1,0,1, 3,0,1)').design.cells.size,3)
  assert.equal(run('fill("stone",1,0,1,3,0,1)\nremove(2,0,1)').design.cells.size,2)
  assert.equal(run('fill("stone",1,0,1,3,0,1)\nremove(1,0,1,2,0,1)').design.cells.size,1)
  assert.match(run('place("stone",19,4,22,22,22)').error,/place takes one block: kind, x, y, z\. A box of blocks: fill/)
})
test('a machine sheet is read wherever it arrives, and nothing else is taken for one',()=>{
  const text='new assembly lamp; add f frame; add b battery on f top; add l lamp on f top; add s switch on f front; power b l s; wire s.out l.in; test'
  assert.ok(isSheet(text)&&isSheet('revise; 5 add s switch on f front 0 0.04')&&isSheet('power b l s; test'))
  for(const python of ['print(2+3)','add = 3','new = 1','power = 3','def add(a,b): return a+b','import math','{"op":"design"}','add(1,2)','# add a wheel'])assert.ok(!isSheet(python),python)
  const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15})
  assert.match(sheetRequest(s,'Leo',text,'save it').workshop.ops[0].text,/test; save$/)
  assert.match(sheetRequest(s,'Leo',text+'; build it','build it').workshop.ops[0].text,/build it$/)
  const r=workApply(s,'Leo',sheetRequest(s,'Leo',text,'save it').workshop)
  assert.equal(r.ok,true,r.text)
  assert.match(r.text,/Saved a1 “lamp” by Leo/)
})
test('two wheels on one motor: the answer names the parts that can carry both',()=>{
  const car=['new assembly vehicle','add f frame','add m motor 0 0.08 0','add w wheel 0 0 0.08','add v wheel 0 0 -0.08','fit m.shaft w.shaft']
  assert.equal(sheet([...car,'fit w.shaft v.shaft']).at(-1).a,'w.through')
})
test('water words find the water pins, and a face takes two numbers',()=>{
  const wet=['new assembly wet','add t tank 0 .1 0','add p pump .2 0 0','add v valve .1 0 .1']
  const links=rows=>sheet([...wet,...rows]).filter(q=>q.op==='connect').map(q=>q.a+' '+q.b)
  assert.deepEqual(links(['wire t.out p.in','wire v.in p.out']),['t.outlet p.inlet','v.inlet p.outlet'])
  assert.equal(sheet([...wet,'add b battery on t top','wire b.plus p.in']).at(-1).b,'p.in')
  assert.throws(()=>sheet(['add f frame','add l lamp on f top 0.08']),/on f top takes two numbers, across and along that face in metres\. This has 1\./)
  // X Y Z from the middle of the face means the same place, and a height above it is named.
  const at=(row,said=[])=>[sheet(['add f frame',row],null,{},said).find(q=>q.id==='l').at.map(v=>+v.toFixed(4)).join(),said.join()]
  assert.deepEqual(at('add l lamp on f top 0.05 0 0.02'),at('add l lamp on f top 0.05 0.02'))
  assert.equal(at('add l lamp on f right 0 0.01 0.03')[0],at('add l lamp on f right 0.01 0.03')[0])
  assert.match(at('add l lamp on f top 0.05 0.2 0.02')[1],/l touches f top, y 0\.2 was left out\. Two numbers belong there, x and z\./)
})
test('a water machine in plain words: sizes are named, a stopped test gives its reason first, the third sheet runs',()=>{
  const parts='add tank tank 0 0.5 0; add pump pump 0 0 0.3; add valve valve 0 0 0.6; add sprinkler sprinkler 0 0.5 0.6; add battery battery 0.3 0.3 -0.3; '
  const flow='wire tank.out pump.in; wire pump.out valve.in; wire valve.out sprinkler.in; '
  const ask=text=>{const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15});return workApply(s,'Leo',{rev:0,ops:[{op:'sheet',text}]})}
  assert.match(ask('new assembly wet; '+parts+'test').text,/^Size big, because the parts span 0\.96 m/)
  assert.match(ask('new assembly wet table; '+parts+'test').text,/exceeds table 0\.62 m on Z\. The size follows the name in new assembly: hand 0\.34 m, table 0\.62 m, big 1\.5 m/)
  const open=ask('new assembly wet big; '+parts+'add chip chip 0.3 0.3 0; add tap tap 0.2 0.3 0.6; power battery pump valve chip; '+flow+'test; build').text
  assert.match(open,/before test\.\ntap needs fluid[^]*Optional, these stop nothing:[^]*optional/)
  const done=ask('new assembly wet big; '+parts+'add s switch 0.3 0.3 0; power battery pump valve s; '+flow+'wire s.out valve.in; wire s.out pump.in; test; save')
  assert.equal(done.ok,true,done.text)
})
test('a roof is a shape, and a name with a version is told why',()=>{
  const s=createWorld()
  assert.match(runProgram(s,'Leo','fill("roof",1,0,1,3,0,3)').error,/there is no block called roof\. roof is a shape: shape\("roof", x,y,z, w,h,d\)/)
  assert.ok(!runProgram(s,'Leo','shape("roof", 20,4,20, 8,3,8)').error)
  assert.throws(()=>checkBlock(s,{name:'cottage floor v2',form:'slab',material:'stone'}),/save the name “cottage floor v2” with a version in it\. Versions count by themselves/)
})
test('a close look at an own lamp says how it is switched, and using it does that',()=>{
  const s=createWorld(),p=s.people.Leo
  s.things.push({id:'t1',name:'desk light',what:'',size:'hand',by:'Leo',does:['light'],speed:5,tone:10,parts:[{name:'bulb',shape:'bulb',at:[0,0,0],size:[1,1,1],tilt:[0,0,0],color:'#f0b62e',moves:'still',axis:'y',glow:true}]})
  s.items.t1={x:p.x,y:.9,z:p.z};p.held='t1'
  const run=step=>{const j=compile(s,'Leo',step);assert.ok(j.ops.length,JSON.stringify(j));enqueue(s,'Leo',j.ops);for(let i=0;i<900&&(p.action||p.queue.length);i++)tick(s,.05);return JSON.stringify(s.minds.Leo.result||'')}
  assert.match(run({do:'examine',what:'desk light'}),/It is off now, use desk light at nothing switches it on/)
  assert.match(run({do:'use',what:'desk light',at:'desk light'}),/desk light is on/)
  assert.match(run({do:'examine',what:'desk light'}),/It is on now, use desk light at nothing switches it off/)
})
test('a sheet with test, save and build in the middle or twice is read as one design',()=>{
  const ops=t=>sheet(lines(t),null,{},[]).map(q=>q.op)
  const lamp='new assembly lamp; add f frame; add b battery on f top; add sw lever on f top 0.1 0; add l lamp on f top -0.1 0; power b l sw; wire sw.out l.in; '
  const plain=ops(lamp+'test; save; build')
  assert.deepEqual(ops(lamp+'test; save; build; test; save; build'),plain)
  assert.deepEqual(ops('new assembly lamp; add f frame; build; add b battery on f top').slice(-4),['add','connect','save','build'])
  const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15})
  const r=workApply(s,'Leo',{rev:0,ops:[{op:'sheet',text:lamp+'build; test; save; build'}]})
  assert.equal(r.ok,true,r.text);assert.ok(r.job);assert.match(r.text,/ran once/)
})
test('a wheel put on an end of an axle sits on its shaft, and a wheel without a shaft is named',()=>{
  const joined=t=>sheet(lines(t),null,{},[]).filter(q=>q.op==='connect').map(q=>q.a+' '+q.b)
  const base='new assembly car; add fr frame; add a axle on fr bottom 0.05 0; '
  assert.deepEqual(joined(base+'add w1 wheel on a a; add w2 wheel on a right').slice(-2),['a.a w1.shaft','a.b w2.shaft'])
  assert.deepEqual(joined(base+'add w1 wheel on fr left 0 0').slice(-1),['fr.mount w1.mount'])
  const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15})
  const r=workApply(s,'Leo',{rev:0,ops:[{op:'sheet',text:'new assembly car; add fr frame; add b battery on fr top; add m motor on fr bottom; add w1 wheel on fr left 0 0; power b m; wire b.plus m.in; test; save; build'}]})
  assert.equal(r.ok,true,r.text);assert.ok(r.job);assert.match(r.text,/w1 is on no shaft\. It rolls freely, no motor turns it/)
})
test('set with a lever and a number moves it, also with test behind it',()=>{
  const s=createWorld(),p=s.people.Leo
  Object.assign(p,{x:-5.22,z:-1.15})
  s.things.push({id:'t1',v:2,name:'cart',what:'',size:'hand',by:'Leo',done:2,parts:[{id:'fr',kind:'frame',at:[0,0,0],rot:[0,0,0]},{id:'l',kind:'lever',at:[0,.1,0],rot:[0,0,0]}],links:[]})
  s.items.t1={x:p.x,y:.9,z:p.z};p.held='t1'
  for(const text of ['set l 1','set l 1; test','set l 1\ntest'])
    assert.deepEqual(makerInput(s,'Leo',{do:'workshop',workshop:{rev:0,ops:[{op:'sheet',text}]}}).action,{op:'control',thing:'t1',part:'l',value:1},text)
  assert.throws(()=>sheet(lines('set l 1'),null,{},[]),/set ID KEY NUMBER[^]*set t1\.l 1, with the number of that machine/)
})
test('remove takes the material first like fill, and only that material goes',()=>{
  const s=createWorld()
  const r=runProgram(s,'Leo','fill("stone",2,0,2,6,3,2)\nfill("pane",4,1,2,4,1,2)\nremove("stone",3,0,2,4,3,2)')
  assert.ok(r.ok,r.error)
  const left=[...r.design.cells.values()].map(c=>c.join())
  assert.equal(left.length,3*4+1);assert.ok(r.design.cells.has('4,1,2'))
  assert.match(runProgram(s,'Leo','remove("brick",3,0,2)').out,/no .*brick.* stands in that box/)
})
test('a resident opens an own building again by its name, and only an own one',()=>{
  const s=createWorld(),m=s.minds.Leo
  s.grid.makes.push({id:1,name:'Tiny stone house, outside',by:'Leo',at:0,x:-24,z:52,w:40,d:40,open:false,done:true,log:[],turn:18},{id:2,name:'Nia tower',by:'Nia',at:0,x:20,z:52,w:40,d:40,open:false,done:true,log:[],turn:3})
  assert.deepEqual(targetsByActivity(s,'Leo').site,['1 · Tiny stone house outside','new ground'])
  begin(s,'Leo',{kind:'site',mine:true,idea:'cut the door',data:{pick:'1 · Tiny stone house outside'}})
  Object.assign(m.doing,{here:true})
  for(let i=0;i<4;i++)next(s,'Leo')
  assert.equal(m.doing.make,1);assert.equal(s.grid.makes.length,2)
  assert.ok(s.grid.makes[0].open);assert.ok(!s.grid.makes[0].done)
  assert.equal(next(s,'Leo').need,'site','the turns of the first session do not end this one')
  assert.ok(!s.grid.makes[1].open)
})
test('a look over the edge keeps the building, and names of wood and stone are understood',()=>{
  const s=createWorld(),site={id:9,x:-24,z:52,w:40,d:40}
  const r=runProgram(s,'Leo','fill("stone",2,0,2,9,4,9,hollow=True)\nplace("oak door",5,0,9)\nshape("gable",5.5,5,5.5,9,3,9,color="slate",material="stone")\nshape("roof",20,5,5,9,3,9,material="brick")\nsee(0,0,0,60,50,60)\nsee(1,2)',{site})
  assert.ok(r.ok,r.error);assert.match(r.out,/Used door for oak door/);assert.match(r.out,/slate read as gray|slate read as black/)
  assert.match(r.out,/x 0\.\.39 right/);assert.match(r.out,/No view\. see\(\) or see/)
  assert.equal(r.design.forms[1].color,'red')
  assert.match(runProgram(s,'Leo','shape("pane",3,2,0,2,2,1)').error,/pane is a block: fill\("pane"/)
})
test('a building program can take shapes away, and clear names those it leaves',()=>{
  const s=createWorld(),site={id:9,x:-24,z:52,w:40,d:40}
  const tube=(id,x)=>({id,shape:'tube',x:(site.x+x)*.5,y:.5,z:(site.z+10)*.5,w:1,h:1,d:1,turn:0,tilt:0,roll:0,color:'gray',mat:'metal',by:'Leo',make:9})
  s.forms=[tube('f1',4),tube('f2',8),{...tube('f3',12),make:2}]
  const kept=runProgram(s,'Leo','clear(0,0,0,20,3,20)',{site})
  assert.match(kept.out,/clear takes blocks\. Shapes still standing there: f1 tube, f2 tube\. unshape\("f1"\)/)
  const r=runProgram(s,'Leo','for i in range(5): unshape(i+1)\nsee(0,0,0,20,3,20)',{site})
  assert.ok(r.ok,r.error);assert.deepEqual(r.design.unforms,['f1','f2']);assert.match(r.out,/no shape f3 on this site/)
  // Only the tube of the other site is left in the view.
  assert.match(r.out,/Cells: # metal 8\n/)
})
test('a gate of eight blocks opens as one, a closed one still counts as the way in, and nobody is locked in without a word',()=>{
  const s=createWorld(),q={id:1,x:-24,z:52,w:40,d:40,log:[]},p=s.people.Leo;s.people.Nia.away=true
  const box=(k,x1,y1,z1,x2,y2,z2,hollow)=>{for(let y=y1;y<=y2;y++)for(let x=x1;x<=x2;x++)for(let z=z1;z<=z2;z++)if(!hollow||x===x1||x===x2||z===z1||z===z2)put(s,q.x+x,y,q.z+z,k&&[k,0,0])}
  box('stone',12,0,26,21,6,33,true);box('stone',12,7,26,21,7,33);box('gate',16,0,33,17,3,33)
  assert.match(siteReading(s,q),/1 opening to walk through: 2 wide, 4 tall, south side\. Door closed, it opens by hand/)
  Object.assign(p,{x:(q.x+17)*.5,z:(q.z+30)*.5,y:0})
  const go=()=>{enqueue(s,'Leo',[{op:'go',to:{x:(q.x+17)*.5,z:(q.z+44)*.5},near:1}]);for(let i=0;i<900&&(p.action||p.queue.length);i++)tick(s,.05);return s.minds.Leo.result}
  assert.match(go().result,/No way on foot to there\. A closed gate is \d\.\d m from you, use gate opens it/)
  assert.equal(press(s,q.x+16,0,q.z+33),'The gate is open.')
  for(let y=0;y<4;y++)for(const x of [16,17])assert.equal(cell(s,q.x+x,y,q.z+33)[2],1)
  assert.match(siteReading(s,q),/Door open/)
  assert.equal(go().ok,true)
  assert.equal(press(s,q.x+17,2,q.z+33),'The gate is closed.')
  assert.equal(cell(s,q.x+16,0,q.z+33)[2],0)
})
test('one answer names every mistake of a sheet, and lines may stand in any order',()=>{
  const why=t=>{try{sheet(lines(t),null,{},[]);return ''}catch(e){return e.message}}
  const said=why('new assembly x; add f frame; add q lampp on f top; add l lamp on f tp; wire q.in l.in; power l f; add b battery on f left 0 0; wat 3')
  assert.match(said,/^Line 3 \(add q lampp on f top\): Unknown kind[^]*\nAlso line 4 \(add l lamp on f tp\): on f needs one of its faces: left, right, bottom, top, front, back\. This has tp[^]*\nAlso line 8 \(wat 3\): Unknown command wat$/)
  assert.ok(!/line 5|line 6/.test(said),'what follows from another mistake is not told as its own')
  const links=t=>sheet(lines(t),null,{},[]).filter(q=>q.op==='connect').map(q=>q.a+' '+q.b).sort()
  const a='add f frame; add b battery on f top; add l lamp on f top 0.1 0; ',b='power b l; wire b.plus l.in'
  assert.deepEqual(links('new assembly x; '+b+'; '+a),links('new assembly x; '+a+b))
  assert.throws(()=>sheet(lines('new assembly x; add f frame; power b f'),null,{},[]),/No part b\./)
})
test('water parts join opening to opening, in the words Leo used',()=>{
  const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15})
  const r=workApply(s,'Leo',{rev:0,ops:[{op:'sheet',text:'new assembly sprinkler big; add f1 frame; add t tank on f1 back 0 0; add pump1 pump on f1 bottom 0 0; add pipe1 pipe on f1 top 0 0; add valve1 valve on pipe1 outlet 0 0; add spr sprinkler on valve1.outlet; wire t.outlet pump1.inlet; fit pump1.outlet pipe1.inlet; fit pipe1.outlet valve1.inlet; power bat1 pump1 valve1; add bat1 battery on f1 left 0 0; wire bat1.out pump1.in valve1.in; test; save; build'}]})
  assert.equal(r.ok,true,r.text);assert.ok(r.job)
  assert.match(r.text,/spr sits at valve1\.outlet, joined to it and fastened to f1/)
  const has=(a,b)=>r.job.thing.links.some(l=>l.a===a&&l.b===b||l.a===b&&l.b===a)
  for(const [a,b] of [['pump1.outlet','pipe1.inlet'],['pipe1.outlet','valve1.inlet'],['valve1.outlet','spr.inlet'],['bat1.plus','pump1.in']])assert.ok(has(a,b),a+' '+b)
})
test('the shaft of an axle is its free end, and on a full axle the next wheel sits behind the last',()=>{
  const base='new assembly vehicle; add f frame; add m motor on f bottom; '
  const joined=t=>sheet(lines(base+t),null,{},[]).filter(q=>q.op==='connect').map(q=>q.a+' '+q.b)
  assert.deepEqual(joined('add a axle on m shaft; add w1 wheel on a shaft').slice(-2),['m.shaft a.a','a.b w1.shaft'])
  assert.deepEqual(joined('add a axle on m.shaft right; add w1 wheel on a.shaft').slice(-2),['m.shaft a.a','a.b w1.shaft'])
  assert.deepEqual(joined('add a axle on m shaft; add w1 wheel on a shaft; add w2 wheel on a shaft').slice(-1),['w1.through w2.shaft'])
})
test('a doorway that is open up to the roof is a way in, and a note after // is a comment',()=>{
  const s=createWorld(),q={id:1,x:-24,z:52,w:40,d:40,log:[]}
  const r=runProgram(s,'Leo','fill("stone",18,0,17,22,0,23) // floor of the house\nfill("stone",18,1,17,22,5,23,hollow=True)\nfill("stone",18,6,17,22,6,22)\nclear(19,1,23,20,6,23) // the way in',{site:q})
  assert.ok(r.ok,r.error)
  for(const [x,y,z,k] of r.design.cells.values())put(s,q.x+x,y,q.z+z,[k,0,0])
  assert.match(siteReading(s,q),/1 opening to walk through: 2 wide, open above, south side\. No door block in it/)
  assert.match(runProgram(s,'Leo','print(7 // 2)').out,/^3/)
  assert.match(runProgram(s,'Leo','x = = 3 // two words').error,/line 1/)
})
test('a walk to a building ends at its doorway, and a wall in the way tells where the doorway is',()=>{
  const s=createWorld(),q={id:1,name:'stone hut',by:'Leo',x:-24,z:52,w:40,d:40,log:[]}
  s.time=1;s.grid.makes.push(q)
  const r=runProgram(s,'Leo','fill("stone",16,0,14,23,5,23,hollow=True)\nfill("stone",16,6,14,23,6,23)\nclear(17,0,14,18,3,14)',{site:q})
  assert.ok(r.ok,r.error)
  for(const [x,y,z,k] of r.design.cells.values())put(s,q.x+x,y,q.z+z,[k,0,0])
  assert.match(siteReading(s,q),/1 opening to walk through: 2 wide, 4 tall, north side/)
  const p=s.people.Leo,go=op=>{enqueue(s,'Leo',[op]);for(let i=0;i<4000&&(p.action||p.queue.length);i++)tick(s,.05)}
  // South of the hut, in front of a wall without an opening, eyes to the north.
  Object.assign(p,{x:(q.x+20)*.5,y:0,z:(q.z+27)*.5,yaw:0,seated:null})
  go({op:'walk',amount:4})
  assert.ok(p.z>(q.z+24)*.5,'the wall holds')
  assert.match(p.touch+JSON.stringify(s.minds.Leo),/The way in on the north side is \d\.\d m ahead of you and \d\.\d m to the left\./)
  go({op:'go',to:'stone hut'})
  assert.ok(Math.abs(p.x-(q.x+18)*.5)<.3&&p.z<(q.z+14)*.5,'in front of the opening '+[p.x,p.z])
  assert.match(JSON.stringify(s.minds.Leo),/Arrived at stone hut, in front of its way in on the north side\. Inside is straight ahead/)
  go({op:'walk',amount:3})
  assert.ok(p.z>(q.z+15)*.5,'walked in '+p.z)
})
test('a building program can press a button after its blocks stand',()=>{
  const s=createWorld(),q={id:1,x:-24,z:52,w:40,d:40,log:[]}
  assert.deepEqual(runProgram(s,'Leo','place("lever",3,0,4)\npress(3,0,4)',{site:q}).design.presses,[[3,0,4]])
  assert.match(runProgram(s,'Leo','press(3,0,44)',{site:q}).error,/z must be from 0 to 39/)
})
test('a block that did not go up is named with its reason, in the numbers of the building ground',()=>{
  const s=createWorld(),q={id:3,name:'',by:'Leo',x:-24,z:52,w:40,d:40,log:[]};s.grid.makes.push(q)
  const a={make:3,here:true,kind:'site',must:true,log:[],jobs:[]},list=[[q.x+3,0,q.z+5,'stone'],[q.x+4,0,q.z+5,'stone'],[q.x+5,0,q.z+5,'stone']]
  put(s,q.x+3,0,q.z+5,['stone',0,0])
  const batch=()=>{a.job={text:'floor',ops:[{op:'blocks',list}]};settle(a,{ok:true,result:'Placed or removed 1 of 3 blocks (1 stone). At '+[q.x+4,0,q.z+5]+' Nia is standing there. At '+[q.x+5,0,q.z+5]+' Nia is standing there.'},s)}
  batch()
  assert.match(a.log[0],/At \[4,0,5\] Nia is standing there\. At \[5,0,5\] Nia/)
  assert.match(a.log[1],/Not placed: stone \[4,0,5\] \(Nia is standing there\), stone \[5,0,5\]\./)
  put(s,q.x+4,0,q.z+5,['stone',0,0]);put(s,q.x+5,0,q.z+5,['stone',0,0]);a.log=[];batch()
  assert.doesNotMatch(a.log.join(' '),/Not placed/)
})
test('a building program reads the list of the answer form and line breaks written as two signs',()=>{
  const s=createWorld(),site={id:1,x:-24,z:52,w:40,d:40,log:[]},cells=src=>{const r=runProgram(s,'Leo',src,{site});assert.ok(r.ok,r.error);return r.design.cells.size}
  assert.equal(cells('place([{"part":"jamb","kind":"oak plank","from":[19,1,14],"to":[19,4,14]},{"kind":"stone","from":[1,0,1]}])'),5)
  assert.equal(cells('fill("stone",1,0,1,3,0,3)\nclear(1,0,1,1,0,1)\\nplace("gate",1,0,1)\\nplace("gate",2,0,1)'),9)
  assert.match(runProgram(s,'Leo','place([1,2])',{site}).error,/place takes one block: place\("stone", x, y, z\)/)
  assert.match(runProgram(s,'Leo','print("a\\nb")',{site}).out,/a\nb/)
})
test('a view from the south shows a doorway as an opening, not as the wall behind it',()=>{
  const s=createWorld(),site={id:1,x:-24,z:52,w:40,d:40,log:[]}
  const out=runProgram(s,'Leo','fill("stone",14,0,28,25,8,37,hollow=True)\nclear(19,1,37,20,4,37)\nsee(14,0,28,25,8,37)\nsee(14,0,37,25,8,37)',{site}).out
  assert.match(out,/: open in front, the next block stands up to 9 cells behind/)
  assert.match(out,/y4\.\.1 #####::#####/)
  assert.match(out,/y4\.\.1 #####\.\.#####/)
  // A step or a gable is no opening.
  assert.doesNotMatch(runProgram(s,'Leo','fill("stone",2,0,2,9,3,2)\nfill("stone",2,0,3,5,1,9)\nsee(0,0,0,12,5,12)',{site}).out,/open in front/)
})
test('the words of the answer form work inside a program, and a gate made of planks is a gate',()=>{
  const s=createWorld(),site={id:1,x:-24,z:52,w:40,d:40,log:[]},r=src=>runProgram(s,'Leo',src,{site}),kinds=q=>[...q.design.cells.values()].map(c=>c[3])
  assert.deepEqual(kinds(r('place(kind="stone", from=[1,2,1], to=[2,2,1])\nfill("stone",from=[1,0,1],to=[1,0,1])')),['stone','stone','stone'])
  const gate=r('place({"part":"gate","kind":"oak plank","from":[1,0,1],"to":[1,1,1]})')
  assert.deepEqual(kinds(gate),['gate','gate']);assert.match(gate.out,/Used gate for part gate\. kind is the name of the block/)
  assert.deepEqual(kinds(r('place({"part":"door frame","kind":"oak plank","from":[1,0,1]})')),kinds(r('place("oak plank",1,0,1)')))
  assert.deepEqual(kinds(r('place({"part":"door","kind":"glass","from":[1,0,1]})')),['glass'])
})
test('a building without working parts says so',()=>{
  const s=createWorld(),q={id:1,x:-24,z:52,w:40,d:40,log:[]}
  assert.equal(powerText(s,q),'')
  put(s,q.x+3,0,q.z+3,['steel',0,0])
  assert.equal(powerText(s,q),'Working parts: none, no lever, motor or lamp.')
  put(s,q.x+4,0,q.z+3,['lever',0,0])
  assert.match(powerText(s,q),/^Working parts right now: lever/)
})
test('a second visit within one task opens the building of that task, new ground is a choice',()=>{
  const s=createWorld(),m=s.minds.Leo,task={kind:'request',at:7,log:[]}
  const visit=(under,data)=>{begin(s,'Leo',{kind:'site',mine:true,idea:'reopen the door gap',data});Object.assign(m.doing,{here:true,under});for(let i=0;i<4;i++)next(s,'Leo');const id=m.doing.make;m.doing=null;return id}
  assert.equal(visit(task),1)
  const q=s.grid.makes[0];Object.assign(q,{name:'cottage',open:false,done:true});put(s,q.x+3,0,q.z+3,['stone',0,0])
  assert.equal(visit(task),1);assert.match(q.log.join(' '),/Opened again\. It is your building for this task\. Target new ground starts another one/)
  Object.assign(q,{open:false,done:true})
  assert.equal(visit(task,{pick:'new ground'}),2)
  assert.equal(visit({...task,at:90}),3,'another task gets its own ground')
})
test('an empty building ground lets its builder go, the task stays open',()=>{
  const s=createWorld(),m=s.minds.Leo,task={kind:'request',mine:true,at:7,log:[],jobs:[]}
  begin(s,'Leo',{kind:'site',mine:true,idea:'a small vehicle'});Object.assign(m.doing,{here:true,under:task,must:true})
  for(let i=0;i<4;i++)next(s,'Leo')
  assert.equal(s.grid.makes.length,1)
  m.doing.then='finished'
  const r=next(s,'Leo');assert.match(r.fail,/left the ground empty, nothing was built there\. The task is still open/)
  m.doing.why=r.fail;finishDoing(s,'Leo',false)
  assert.equal(m.doing,task);assert.ok(!task.failure);assert.equal(s.grid.makes.length,0)
  assert.deepEqual(task.log,['- You left the ground empty, nothing was built there. The task is still open.'])
})
test('a machine without a named size takes the size of its parts, a named size stays',()=>{
  const told=[],size=t=>{told.length=0;return sheet(lines(t),null,{},told).find(q=>q.op==='new').size},row='; add tank tank 0 0.5 0; add pump pump 0 0 0; add pipe1 pipe 0.3 0 0; add sprinkler sprinkler 0.6 0 0; add valve valve 0.15 0 0'
  assert.equal(size('new assembly sprinkler'+row),'big');assert.match(told.join(' '),/Size big, because the parts span 0\.68 m/)
  assert.equal(size('new assembly sprinkler table'+row),'table');assert.equal(told.length,0)
  assert.equal(size('new assembly lamp; add f frame; add b battery on f top'),'table')
})
test('fit joins openings for water that are called out and in',()=>{
  const joined=sheet(lines('new assembly s; add tank tank 0 0.5 0; add pump pump 0 0 0; add v valve 0.15 0 0; fit tank.out pump.in; fit pump.out v.in'),null,{},[]).filter(q=>q.op==='connect').map(q=>q.a+' '+q.b)
  assert.deepEqual(joined,['tank.outlet pump.inlet','pump.outlet v.inlet'])
})
test('a taken shaft end gives way to the next free one of the same shaft, and a full shaft says what holds it',()=>{
  const told=[],start='new assembly v; add f frame; add m motor on f bottom 0 0; ',joined=text=>{told.length=0;return sheet(lines(start+text),null,{},told).filter(q=>q.op==='connect').map(q=>[q.a,q.b].sort().join(' '))}
  assert.deepEqual(joined('add a axle on m shaft; add wL wheel on a left; add wR wheel on a right').slice(1),['a.a m.shaft','a.b wL.shaft','wL.through wR.shaft'])
  assert.match(told.join(' '),/wL sits on the other side of a \(a\.b\)\. wR sits behind wL on the shaft of a \(wL\.through\)/)
  // The wheel came first, so the motor takes the other end of the axle.
  assert.ok(joined('add a axle 0 .2 0; add w wheel on a a; fit m.shaft a.a').includes('a.b m.shaft'))
  // Parts that already turn together need no second joint.
  assert.equal(joined('add a axle 0 .2 0; add w wheel on a a; fit a.b w.through; fit m.shaft a.a; fit m.shaft a.b').length,3)
  assert.match(told.join(' '),/a and w already turn on one shaft/)
  assert.throws(()=>joined('add a axle on m shaft; add n motor on a b; add w wheel on a'),/one connection per shaft end\. Shaft ends of a: a\.a holds m\.shaft, a\.b holds n\.shaft\. No other part here has a free shaft pin/)
})
test('fitting a wheel to a motor brings the axle and the other wheel along',()=>{
  const start='new assembly v; add f frame; add m motor on f bottom 0 0; ',end='; fit m.shaft wL.through; '
  const ask=t=>{const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15});return workApply(s,'Leo',{rev:0,ops:[{op:'sheet',text:t}]})}
  const works='add b battery on f top; add l lever on f top 0.06 0; power b m l; wire l.out m.in; test'
  const loose=ask(start+'add a axle; add wL wheel on a left 0 0; add wR wheel on a right 0 0'+end+works)
  assert.equal(loose.ok,true,loose.text)
  // An axle and a motor that were both given their place: the wheels stay on their axle, the motor comes, and that is said.
  const both=ask(start.replace('bottom 0 0','bottom 0 -0.05')+'add a axle on f bottom 0.05 0; add wL wheel on a left; add wR wheel on a right'+end+works)
  assert.equal(both.ok,true,both.text);assert.match(both.text,/m left its place 0 -0\.\d+ -0\.05 for [-\d. ]+, onto wL\.through\. wL already turns with a, wR and stays\./)
})
test('a line number behind the end continues the sheet',()=>{
  assert.deepEqual(lines('revise; 9 test; 10 save',['new assembly v','add f frame']),['new assembly v','add f frame','test','save'])
  assert.throws(()=>lines('revise; 0 test',['new assembly v']),/Unknown line 0/)
})
test('two commands on one line and a call without brackets are named',()=>{
  const s=createWorld(),why=t=>runProgram(s,'Leo',t).error
  assert.match(why('place("stone",1,0,1) place("stone",2,0,1)'),/line 1: SyntaxError: invalid syntax at 'place'\. A new command needs its own line, or ; before it/)
  assert.match(why('x = 1\nsee 10 0 15 28 2 25'),/line 2: SyntaxError: invalid syntax at '10'\. A function is called with round brackets and commas: see\(10, 0, 15, 28, 2, 25\)/)
  assert.doesNotMatch(why('x = 1 = = 2')+why('see 1 x'),/\n/)
})
test('placed water blocks are told to stand still, removed ones and stone are not',()=>{
  const told=a=>buildResult({count:2,ok:2,...a})
  assert.match(told({placed:{water:2},wet:true}),/Water blocks stay where they are put, they do not flow\. Pipes, pumps, valves and sprinklers that carry water are parts of the workshop on the computer/)
  assert.doesNotMatch(told({placed:{water:2}}),/flow/)
  const s=createWorld(),m={x:-24,z:52},put=kind=>{const a={count:1,ok:0},why=placeByHand(s,'Leo',a,[m.x+3,0,m.z+3,kind]);assert.equal(why,'');return a}
  assert.equal(put('stone').wet,undefined)
  put(null);assert.equal(put('water').wet,true)
})
test('a wheel on an axle takes the free end, and a face can be named with its edge',()=>{
  const start='new assembly v; add f frame; add m motor on f bottom; add a axle on m shaft; ',told=[]
  const ops=t=>{told.length=0;return sheet(lines(start+t),null,{},told)},joined=t=>ops(t).filter(q=>q.op==='connect').map(q=>q.a+' '+q.b)
  for(const t of ['add w wheel on a','add w wheel on a [0 0 0]','add w wheel on a 0.06 0 0']){
    assert.ok(joined(t).some(q=>/^(a\.b w\.shaft|w\.shaft a\.b)$/.test(q)),t);assert.match(told.join(' '),/w sits on a\.b, the first free end of a/)
  }
  assert.ok(joined('add w wheel on a; add w2 wheel on a').some(q=>/w\.through/.test(q)));assert.match(told.join(' '),/w2 sits behind w on the shaft of a/)
  assert.throws(()=>ops('add l lamp on f'),/on f needs one of its faces: left, right, bottom, top, front, back\./)
  const at=t=>ops(t).find(q=>q.op==='add'&&q.id==='l').at,[x]=at('add l lamp on f top left'),[y]=at('add l lamp on f top right')
  // The frame is 0.2 m wide and the lamp 0.04 m.
  assert.ok(Math.abs(x+.08)<1e-6&&Math.abs(y-.08)<1e-6,x+' '+y)
  assert.ok(at('add l lamp on f top left back').every(Boolean))
})
test('a part named before its block, and the answer form inside a program, are read',()=>{
  const s=createWorld(),site={id:1,x:-24,z:52,w:40,d:40,log:[]},r=src=>runProgram(s,'Leo',src,{site}),kinds=q=>[...q.design.cells.values()].map(c=>c[3])
  const two=r("fill('floor','oak plank', 1,0,1, 2,0,1)\nplace('wall','stone',4,0,1)\nfill('window','pane',6,0,1,6,0,1)")
  assert.deepEqual(kinds(two),['oak plank','oak plank','stone','pane'],two.error)
  assert.match(two.out,/Two names: floor was read as the part, oak plank as its block/)
  const form=r("place({part:'steel',from:[1,0,1],to:[2,0,1]}); place({part:'water',from:[4,0,1],to:[4,0,1]})")
  assert.deepEqual(kinds(form),['steel','steel','water'],form.error)
  assert.match(r('fill("stone",1,0,"oak plank",2,0,1)').error,/z must be a number, not "oak plank"/)
  assert.match(r('fill("stone",1,0)').error,/z must be a number, nothing stands there/)
})
test('a valve without a wire is closed by hand, and the sprinkler stops',()=>{
  const s=createWorld(),p=s.people.Leo;Object.assign(p,{x:-5.22,z:-1.15})
  const text='new assembly rain ride; add tank tank 0 1.2 0; add pump pump 0 0.5 0; add valve valve 0 0.2 0; add spr sprinkler 0 -0.1 0; add bat battery 0.35 0.5 0; wire tank.outlet pump.inlet; wire pump.outlet valve.inlet; wire valve.outlet spr.inlet; power bat pump valve; test; save; build'
  const r=workApply(s,'Leo',{rev:0,ops:[{op:'sheet',text}]});assert.ok(r.job,r.text)
  const t={...r.job.thing,id:'t1',x:p.x+1,y:0,z:p.z+1,yaw:0,by:'Leo',done:r.job.thing.parts.length};s.things.push(t)
  const facts=()=>{for(let i=0;i<12;i++)tick(s,.05);return machineFacts(t.parts,s.work.devices.t1.signals).join(', ')}
  assert.match(facts(),/valve valve open, 0\.028 litres a second flow through, spr sprinkler gives 0\.028 litres/)
  assert.match(untouched(t),/valve has a handle of its own, now at 1 \(0 closed, 1 open\)\. To move it: \{"sheet":"set t1\.valve 0"\} at the desk$/)
  const j=compile(s,'Leo',{do:'control',thing:'t1',part:'valve',value:0});assert.ok(j.ops.length,JSON.stringify(j))
  enqueue(s,'Leo',j.ops);for(let i=0;i<900&&(p.action||p.queue.length);i++)tick(s,.05)
  assert.ok(s.minds.Leo.result.ok,JSON.stringify(s.minds.Leo.result))
  assert.match(facts(),/valve valve closed, spr sprinkler gives no water/)
  assert.equal(setControl(s,'t1','valve',-1).ok,false);assert.equal(setControl(s,'t1','spr',1).ok,false)
  // Wired to a lever, it follows the lever.
  t.links.push({a:'lev.out',b:'valve.in'});assert.match(setControl(s,'t1','valve',1).text||setControl(s,'t1','valve',1).message,/follows its wire/)
})
test('moving a lever inside a design is left out with a word, and a part names its own settings',()=>{
  const told=[],ops=t=>{told.length=0;return sheet(lines(t),null,{},told)},start='new assembly v; add f frame; add le lever on f top; '
  assert.ok(ops(start+'set le 1; save').some(q=>q.op==='save'));assert.match(told.join(' '),/set le 1 was left out: le is moved on the built machine, there it starts at 0/)
  assert.ok(!ops(start+'set le position 1').some(q=>q.op==='set'))
  assert.deepEqual(ops('new assembly v; add v valve; set v .5').filter(q=>q.op==='set').map(q=>[q.key,q.value]),[['open',.5]])
  assert.throws(()=>ops('new assembly v; add t tank; set t 1'),/t is a tank\. In a design it is set t KEY NUMBER, and its keys are kg, fill\./)
})
test('two wheels on one motor stand behind each other, and a bare motor runs free',()=>{
  const told=[],start='new assembly v; add f frame; add m motor on f bottom; ',links=t=>{told.length=0;return sheet(lines(start+t),null,{},told).filter(q=>q.op==='connect').map(q=>q.a+' '+q.b)}
  for(const t of ['add w wheel on m.shaft; add x wheel on m.shaft','add w wheel; add x wheel; fit m.shaft w.shaft; fit m.shaft x.shaft']){
    assert.ok(links(t).some(q=>/^(w\.through x\.shaft|x\.shaft w\.through)$/.test(q)),t+' '+links(t));assert.match(told.join(' '),/x sits behind w on the shaft of m \(w\.through\)/)
  }
  assert.ok(links('add a axle on m shaft; add w wheel on a left').some(q=>/a\.b/.test(q)))
  assert.match(machineFacts([{id:'m',kind:'motor'}],{m:{powered:true,radSec:20,bare:true}})[0],/m motor running, nothing sits on its shaft/)
  const s=createWorld(),p=s.people.Leo;Object.assign(p,{x:-5.22,z:-1.15})
  const r=workApply(s,'Leo',{rev:0,ops:[{op:'sheet',text:start+'add b battery on f top; add l lever on f top left; power b m l; wire l.out m.in; test; save; build'}]});assert.ok(r.job,r.text)
  const t={...r.job.thing,id:'t1',x:p.x,y:0,z:p.z,yaw:0,by:'Leo',done:r.job.thing.parts.length};s.things.push(t)
  setControl(s,'t1','l',1);for(let i=0;i<12;i++)tick(s,.05)
  const q=s.work.devices.t1.signals.m;assert.equal(q.radSec,20);assert.ok(q.amps<.2)
})
test('the reading says whether the wheels have a floor, and the garage says what is missing',()=>{
  const s=createWorld(),p=s.people.Leo;Object.assign(p,{x:-5.22,z:-1.15})
  const r=workApply(s,'Leo',{rev:0,ops:[{op:'sheet',text:'new assembly cart; add f frame; add m motor on f bottom; add w wheel on m.shaft; add x wheel on m.shaft; add b battery on f top; add l lever on f top left; power b m l; wire l.out m.in; test; save; build'}]});assert.ok(r.job,r.text)
  s.things.push({...r.job.thing,id:'t1',x:p.x,y:0,z:p.z,yaw:0,by:'Leo',done:r.job.thing.parts.length})
  s.items.t1={x:p.x+.3,y:.9,z:p.z,vx:0,vy:0,vz:0};p.held='t1'
  for(let i=0;i<4;i++)tick(s,.05)
  assert.match(controlReading(s,'t1'),/it is in Leo's hand, so its wheels touch no floor/)
  p.held=null;Object.assign(s.items.t1,{vx:.3,vz:.4});assert.match(controlReading(s,'t1'),/it moves at 0\.50 metres a second/)
  const car=vehicleTool(s,'Leo',{kind:'custom',body:'cart',assembly:'t1',bodyKg:12,x:0,z:12})
  assert.equal(car.ok,false);assert.match(car.text,/No saved solid “cart”\. Saved solids: none\. t1 itself is a small machine and needs no garage/)
  assert.match(vehicleTool(s,'Leo',{kind:'custom',body:'shell',assembly:'van',bodyKg:12,x:0,z:12}).text,/No saved assembly “van”\. Saved assemblies: cart\./)
})
test('a lever without battery wires is fed by the motor it steers, and by nothing else',()=>{
  const start='new assembly v; add f frame; add m motor on f bottom; add b battery on f top; add l lever on f top left; '
  const make=t=>{const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15});return {s,r:workApply(s,'Leo',{rev:0,ops:[{op:'sheet',text:start+t+'; test; save; build'}]})}}
  const {s,r}=make('power b m; wire l.out m.in');assert.ok(r.job,r.text)
  s.things.push({...r.job.thing,id:'t1',x:-5,y:0,z:-1,yaw:0,by:'Leo',done:r.job.thing.parts.length})
  const run=()=>{for(let i=0;i<8;i++)tick(s,.05);return s.work.devices.t1.signals}
  assert.equal(run().l.powered,true);assert.equal(run().m.radSec,0);setControl(s,'t1','l',1);assert.equal(run().m.radSec,20);assert.ok(run().b.amps>run().m.amps)
  // Not wired to anything, or half wired, it still says what is missing.
  assert.match(make('power b m').r.text,/l\.plus open supply/);assert.match(make('power b m; wire l.out m.in; wire b.plus l.plus').r.text,/l\.minus open return/)
  assert.match(make('wire l.out m.in').r.text,/m\.plus open supply/)
})
test('closing a valve is understood at the desk, on the test stand and with a steady battery wire',()=>{
  const s=createWorld(),p=s.people.Leo;Object.assign(p,{x:-5.22,z:-1.15})
  const desk=text=>workApply(s,'Leo',{rev:s.work?.drafts?.Leo?.rev||0,ops:[{op:'sheet',text}]})
  const r=desk('new assembly rain; add f frame; add t tank on f top; add p pump on f front; add v valve on f front; add n sprinkler on f top; add b battery on f back; fit t.outlet p.inlet; fit p.outlet v.inlet; fit v.outlet n.inlet; power b p v; wire b.plus v.in; test; save; build');assert.ok(r.job,r.text)
  const bench=desk('stand v.open 1 v.in 0');assert.ok(bench.ok,bench.text)
  const [open,shut]=bench.text.split(/(?=Stand 1 s)/).filter(q=>/Stand 1 s/.test(q)).map(q=>Number(/^n .*flowLps=([\d.]+)/m.exec(q)[1]));assert.ok(open>.02);assert.equal(shut,0)
  assert.match(desk('stand t.in 1').text,/t is a tank and has no handle\. Moved by hand here: v\./)
  s.things.push({...r.job.thing,id:'t1',x:p.x,y:0,z:p.z,yaw:0,by:'Leo',done:r.job.thing.parts.length});s.items.t1={x:p.x,y:.9,z:p.z,vx:0,vy:0,vz:0};p.held='t1'
  for(const text of ['set v.open 0; test','v.open 0','set v 0','set v open 0','set t1.v 0'])
    assert.deepEqual(makerInput(s,'Leo',{do:'workshop',workshop:{rev:s.work.drafts.Leo.rev,ops:[{op:'sheet',text}]}})?.action,{op:'control',thing:'t1',part:'v',value:0},text)
  const flow=()=>{for(let i=0;i<8;i++)tick(s,.05);return s.work.devices.t1.signals.n.flowLps}
  assert.ok(flow()>.02);setControl(s,'t1','v',0);assert.equal(flow(),0)
})
test('help in the workshop lists every part and explains one, a loose lever is called loose',()=>{
  const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15})
  const all=openApp(s,'Leo','workshop','help')
  for(const kind of Object.keys(machineParts)){assert.ok(all.includes(' '+kind),kind);assert.doesNotMatch(partHelp(kind),/undefined|NaN/)}
  for(const t of ['ops','list kinds','help devices','?'])assert.equal(openApp(s,'Leo','workshop',t),all,t)
  assert.match(openApp(s,'Leo','workshop','help sprinkler'),/^sprinkler ·.*0\.028 litres a second.*inlet \(water in\)\. Needs no power/)
  assert.match(openApp(s,'Leo','workshop','help valve'),/Has a hand handle, 0 closed, 1 open\. It is moved on the built machine: \{"sheet":"set MACHINE\.ID NUMBER"\} here.*Settings: set ID open NUMBER/)
  assert.match(openApp(s,'Leo','workshop','help rocket'),/^No part is called rocket\./)
  const thing=links=>({id:'t1',parts:[{id:'m',kind:'motor'},{id:'l',kind:'lever'}],links})
  assert.match(untouched(thing([])),/l is wired to no other part, so moving it does nothing yet\..*wire l\.out m\.in; test; save; build/)
  assert.match(untouched(thing([{a:'l.out',b:'m.in'}])),/l is still at 0 until moved/)
})
test('a part takes its wires along, the same hose twice is one hose, and + adds before the test',()=>{
  const told=[],ops=t=>{told.length=0;return sheet(lines(t),null,{},told)},start='new assembly v; add t tank; add p pump; add b battery; '
  assert.equal(ops(start+'wire t.out p.in; fit t.out p.in; fit t.outlet p.inlet').filter(q=>q.op==='connect').length,1)
  const gone=ops(start+'power b p; wire t.out p.in; remove p; test')
  assert.deepEqual(gone.slice(-5).map(q=>q.op),['disconnect','disconnect','disconnect','remove','test']);assert.match(told.join(' '),/Removed p with its connections b\.plus to p\.plus, b\.minus to p\.minus, t\.outlet to p\.inlet/)
  assert.deepEqual(lines('revise; + add b battery; + power b m; + stand',['new assembly v','add m motor','test','save','build']),['new assembly v','add m motor','add b battery','power b m','stand','test','save','build'])
  assert.deepEqual(lines('revise; + test',['new assembly v']),['new assembly v','test'])
  const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15})
  assert.deepEqual(makerInput(s,'Leo',{do:'workshop',workshop:{rev:0,ops:[{op:'sheet',text:'help sprinkler'}]}}),{request:{do:'open app',name:'workshop',program:'help sprinkler'}})
  const r=workApply(s,'Leo',{rev:0,ops:[{op:'sheet',text:start+'power b p; wire t.out p.in; remove p; save'}]});assert.ok(r.ok,r.text)
  assert.deepEqual([s.work.drafts.Leo.data.parts.length,s.work.drafts.Leo.data.links.length],[2,0])
})
test('line numbers mean the sheet as shown, also next to lines added with +',()=>{
  const old=['new assembly v','add t tank','add p pump','fit t.outlet p.inlet','test','save','build']
  assert.deepEqual(lines('revise; + add b battery; + power b p; 5 test',old),['new assembly v','add t tank','add p pump','fit t.outlet p.inlet','add b battery','power b p','test','save','build'])
  assert.deepEqual(lines('revise; + stand; 4; 3 add q pump',old),['new assembly v','add t tank','add q pump','stand','test','save','build'])
  assert.throws(()=>sheet(lines('new assembly v; add t tank; add b battery; wire b.plus t.outlet'),null,{},[]),/Line 4 .*b\.plus \(power out\) cannot connect to t\.outlet \(water out\)\. Water openings only join water openings/)
})
test('several helps come at once, and a machine in the hand tells its short lever command, which works',()=>{
  const s=createWorld(),p=s.people.Leo;Object.assign(p,{x:-5.22,z:-1.15})
  for(const t of ['help lever; help motor; help battery','help lever\nhelp motor']){
    const r=makerInput(s,'Leo',{do:'workshop',workshop:{rev:0,ops:[{op:'sheet',text:t}]}});assert.equal(r.request.name,'workshop')
    assert.match(openApp(s,'Leo','workshop',r.request.program),/^lever ·[^]*\nmotor ·/)
  }
  assert.equal(workshopHelp('help lever; add l lever'),undefined)
  const t={id:'t1',v:2,name:'cart',what:'',size:'hand',by:'Leo',done:3,parts:[{id:'fr',kind:'frame',at:[0,0,0],rot:[0,0,0]},{id:'l',kind:'lever',at:[0,.1,0],rot:[0,0,0]},{id:'m',kind:'motor',at:[0,-.1,0],rot:[0,0,0]}],links:[{a:'l.out',b:'m.in'}]}
  s.things.push(t);s.items.t1={x:p.x,y:.9,z:p.z};p.held='t1'
  const told=untouched(t),short=/To try it: \{"sheet":"(set \S+ \S+)"\} at the desk$/.exec(told)?.[1];assert.equal(short,'set t1.l 1')
  assert.deepEqual(makerInput(s,'Leo',{do:'workshop',workshop:{rev:0,ops:[{op:'sheet',text:short}]}}).action,{op:'control',thing:'t1',part:'l',value:1})
})
test('clearing what is empty already is told with its place, a full box is not',()=>{
  const s=createWorld(),site={id:9,x:-24,z:52,w:40,d:40}
  put(s,site.x+4,0,site.z+4,['stone',0,0,'Leo'])
  assert.match(runProgram(s,'Leo','remove(19,0,22,20,0,22)',{site}).out,/Already empty, no block stands at x 19\.\.20, y 0, z 22\./)
  assert.doesNotMatch(runProgram(s,'Leo','clear(3,0,3,5,2,5)',{site}).out,/Already empty/)
  assert.equal(runProgram(s,'Leo','for i in range(9): clear(20+i,0,22)',{site}).out.match(/Already empty/g).length,3)
})
test('a built machine keeps what the check noticed, and standing up is not the test stand',async()=>{
  const text='new assembly wet; add t tank 0 0.5 0; add v valve 0 0.2 0; add s sprinkler 0 -0.1 0; add p pipe on t bottom; fit p.out v.in; fit v.out s.in; add b battery 0.3 0.5 0; power b v; test; save; build'
  const got=await session([{do:'open app',name:'workshop'},{do:'stand up'},{do:'workshop',workshop:{rev:0,ops:[{op:'sheet',text}]}}],'Build a sprinkler')
  assert.deepEqual([got[0][3],got[1][3]],[true,false])
  assert.match(got[2][2].join('\n'),/Noted while building wet: .*Nothing feeds water into p\.inlet\. Example: fit t\.outlet p\.inlet/)
  assert.doesNotMatch(got[2][2].join('\n'),/\(optional\)/)
  assert.match(got[2][1],/Made “wet”/)
})
test('parts stack on each other without a frame, a turning part keeps its one bearing',()=>{
  const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15})
  const made=workApply(s,'Leo',{rev:0,ops:[{op:'sheet',text:'new assembly s; add b battery 0 0 0; add p pump on b top; add v valve on p top; add s sprinkler on v top; add t tank on b front; fit t.outlet p.inlet; fit p.outlet v.inlet; fit v.outlet s.inlet; power b p v s; wire b.plus p.in v.in; test'}]})
  assert.equal(made.ok,true,made.text);assert.match(made.text,/s is a sprinkler and needs no power, it was left out/)
  assert.throws(()=>sheet(['add f frame','add g frame 0 0.3 0','add a axle on f top','mount g a']),/a\.mount already connected to f\.mount/)
})
test('a line written over is named when its part is missed, + lines go before stand',()=>{
  const old=['new assembly v','add t tank','add p pump','fit t.outlet p.inlet','stand','test']
  assert.throws(()=>sheet(lines('revise; 2 add b battery',old),null,{},[]),/No part t\. Line 2 was “add t tank” until your revise wrote “add b battery” there\./)
  assert.deepEqual(lines('revise; + add b battery',old),['new assembly v','add t tank','add p pump','fit t.outlet p.inlet','add b battery','stand','test'])
})
test('a wheel that a shaft moved comes along again, a gap says where it lies, pairs of wires are read',()=>{
  const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15})
  const ask=t=>workApply(s,'Leo',{rev:s.work?.drafts?.Leo?.rev||0,ops:[{op:'sheet',text:t}]})
  const car='new assembly v; add f frame size 0.5 0.06 0.24; add w1 wheel on f bottom -0.18 0 0; add w2 wheel on f bottom 0.18 0 0; add m motor on f top 0 0 0; add l lever on f top 0.12 0 0.08; add b battery on f top -0.12 0 0; '
  assert.equal(ask(car+'fit w1.shaft w2.shaft; fit m.shaft w1.shaft; power b m l; wire l.out m.in; test').ok,true)
  const two=ask(car+'add m2 motor on f top 0 0 0.08; fit m.shaft w1.shaft; fit m2.shaft w2.shaft; power b m m2 l; wire l.out m.in l.out m2.in; test')
  assert.equal(two.ok,true,two.text)
  assert.match(ask('new assembly v; add m motor 0 0 0; add w wheel 0.3 0 0; connect m.shaft w.shaft; test').text,/on one line, so an axle 0\.27 m long would reach/)
  assert.match(ask('new assembly v; add m motor 0 0 0; add w wheel 0 0.2 0; connect m.shaft w.shaft; test').text,/side by side, 0\.2 m apart, and one shaft is one straight line/)
})
test('whoever builds a roof steps out from under it, and says so when there is no way out',()=>{
  const house=door=>{
    const s=createWorld(),p=s.people.Leo,x0=-10,z0=56
    for(let x=0;x<10;x++)for(let z=0;z<8;z++)for(let y=0;y<4;y++)if(y===0||x===0||z===0||x===9||z===7)if(!(door&&z===7&&(x===4||x===5)&&y>0))put(s,x0+x,y,z0+z,['stone',0,0,'Leo'])
    Object.assign(p,{x:(x0+4.5)*.5,z:(z0+4)*.5,y:.5})
    enqueue(s,'Leo',[{op:'forms',list:[{shape:'roof',x:(x0+5)*.5,y:2.9,z:(z0+4)*.5,w:6,h:1.8,d:5,turn:0,tilt:0,roll:0,color:'tan',mat:'wood'}]}])
    for(let i=0;i<4000&&(p.action||p.queue.length);i++)tick(s,.05)
    return s
  }
  const open=house(true);assert.equal(open.forms.length,1,JSON.stringify(open.people.Leo.last||open.log?.at(-1)))
  const shut=house(false);assert.equal(shut.forms.length,0)
})
test('a free axle comes to wheels that a motor holds, and a face is read in more spellings',()=>{
  const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15})
  const ask=t=>workApply(s,'Leo',{rev:s.work?.drafts?.Leo?.rev||0,ops:[{op:'sheet',text:t}]})
  const cart=ask('new assembly cart; add f frame; add m motor on f bottom; add w wheel on f bottom; add w2 wheel on f bottom; add l lever on f top; add b battery on f top; fit m.shaft w.shaft; fit m.shaft w2.shaft; power b m l; wire l.out m.in; add a axle on f bottom; mount f a; fit a.shaft w.shaft; fit a.shaft w2.shaft; test')
  assert.equal(cart.ok,true,cart.text)
  const wet=ask('new assembly v; add f frame 0 0 0; add v valve 0 0.15 0 on f front; add p pipe on f.back; fit p.out v.in; test')
  assert.doesNotMatch(wet.text,/Unknown add option|No part/)
  assert.match(ask('new assembly v; add m motor; add w wheel on m.up; test').text,/m is a motor and has no up\. Its shaft: m\.shaft\./)
  assert.match(partHelp('sprinkler'),/Joined by lines: fit OTHER\.outlet ID\.inlet/)
})
test('the view from the south says which side is nearest',()=>{
  const s=createWorld(),site={id:9,x:-24,z:52,w:40,d:40};put(s,site.x+4,0,site.z+4,['stone',0,0,'Leo'])
  assert.match(runProgram(s,'Leo','see(3,0,1,6,2,12)',{site}).out,/z 12 \(south, nearest\) to 1 \(north\)/)
})
test('a lever line written like a sheet moves the real lever, also on a machine that stands on the floor',async()=>{
  const car=name=>'new assembly '+name+'; add f frame; add b battery on f top; add m motor on f bottom; add w wheel on m.shaft; add lv lever on f top 0.05 0; power b m; wire lv.out m.in; test; save; build'
  const go=text=>({do:'workshop',workshop:{rev:0,ops:[{op:'sheet',text}]}})
  const steps=[{do:'open app',name:'workshop'},go(car('one')),go('set lv 1; test; save; build'),go(car('two')),go('set t2.lv 1')]
  const got=await session(steps,'Build a car and drive it',(r,s)=>{if(r.workshop)r.workshop.rev=s.work?.drafts?.Leo?.rev||0})
  const s=got.at(-1)[4],at=id=>s.work.devices[id]?.controls?.lv
  assert.equal(s.things.length,2,got.map(g=>g[1]).join('\n'))
  assert.match(got[2][1],/Measured t1:.*lv lever at 1/)
  assert.equal(at('t1'),1);assert.equal(at('t2'),1,got.at(-1)[1])
  assert.match(got[4][1],/Measured t2:.*lv lever at 1/)
})
test('a material is mixed at the workshop desk, in JSON or in plain words',async()=>{
  const go=text=>({do:'workshop',workshop:{rev:0,ops:[{op:'sheet',text}]}})
  const got=await session([{do:'open app',name:'workshop'},go('help material'),go('material save sunmetal base copper treat alloy other tin amount .12'),go('material {"action":"sample","base":"sunmetal"}'),go('material save dream base cloud')],'Mix a material',(r,s)=>{if(r.workshop)r.workshop.rev=s.work?.drafts?.Leo?.rev||0})
  const s=got.at(-1)[4],own=Object.values(s.materials||{})
  assert.match(got[0][1],/help material mixes a material/);assert.match(got[1][1],/A material of your own is one line here: material save NAME base/)
  assert.equal(own.length,1,got.map(g=>g[1]).join('\n'));assert.equal(own[0].by,'Leo');assert.match(own[0].process,/88% copper, bronze/);assert.match(got[4][1],/Unknown base material\. The recipe \{"action":"list"\} names them all/)
  assert.equal(s.materialSample?.by,'Leo');assert.match(got[2][1],/sunmetal/i)
  assert.deepEqual(recipeLine('material save "deep sea" base glass color #113355 rough .2'),{action:'save',name:'deep sea',base:'glass',color:'#113355',rough:.2})
  assert.match(recipeLine('material save x shine 3').error,/"shine" is no field/);assert.equal(recipeLine('materials are nice'),undefined)
})
test('radio parts, a pin set by hand and a sheet word in Python get an answer that fits',()=>{
  const radio='new assembly radio; add f frame; add b battery on f top; add tx transmitter on f top 0.05 0; add rx receiver on f bottom; add m motor on f bottom 0.06 0; power b tx rx m; '
  assert.throws(()=>sheet(lines(radio+'wire tx.out rx.in')),/sends what arrives at its in by radio, to every receiver on the same channel, so no wire joins the two/)
  assert.throws(()=>sheet(lines(radio+'wire rx.out m.in; set m.in 1')),/m\.in is a pin and gets its value from a wire/)
  assert.match(runComputer(createWorld(),'Leo','print(stand("v",1))').error,/stand is a line of a workshop sheet, not of Python/)
})
test('an axle with both wheels on it comes to the motor as one piece, or the motor comes to it',()=>{
  const build=(motor,axle,join='fit m.shaft a.a')=>{
    const notes=[],ops=sheet(lines('new assembly car; add f frame; add m motor on f bottom'+motor+'; add a axle on f bottom'+axle+'; add w1 wheel on a left; add w2 wheel on a right; add b battery on f top; '+join+'; power b m; wire b.plus m.in'),null,{},notes)
    const parts=ops.filter(o=>o.op==='add').map(({op,...p})=>({...p})),links=ops.filter(o=>o.op==='connect').map(({a,b})=>({a,b}))
    for(const o of ops)if(o.op==='move')parts.find(p=>p.id===o.id).at=o.at
    return {at:id=>parts.find(p=>p.id===id).at,check:()=>checkAssembly({size:'hand',parts,links},{}),notes:notes.join(' ')}
  }
  assert.match(build('','').notes,/w1, a, w2 move to m\.shaft as one piece\./)
  const apart=c=>c.at('w2')[0]-c.at('w1')[0]
  for(const join of ['fit m.shaft a.a','fit a.b m.shaft']){const c=build('','',join);c.check();assert.ok(Math.abs(apart(c)-.06)<.002,join+' '+apart(c))}
  // The axle has a chosen place, so the motor comes along.
  const held=build('',' 0.02 0.08');held.check();assert.deepEqual(held.at('a').map(v=>+v.toFixed(3)),[.02,-.019,.08]);assert.ok(Math.abs(held.at('m')[2]-.08)<.001);assert.match(held.notes,/m moves to w1\.through\./)
  // Both places were chosen. The later line counts, no wheel is torn off its axle, and nothing moves behind the builder's back.
  const chosen=build(' 0 -0.05',' 0.02 0.08');chosen.check();assert.deepEqual(chosen.at('a').map(v=>+v.toFixed(3)),[.02,-.019,.08])
  assert.match(chosen.notes,/m left its place 0 -0\.\d+ -0\.05 for [-\d. ]+, onto w1\.through\. w1 already turns with a, w2 and stays\./);assert.ok(Math.abs(apart(chosen)-.06)<.002)
})
test('a seated person looks and points, and what lies in the own hand is looked at with the head',()=>{
  const act=(s,ops)=>{enqueue(s,'Leo',ops);const p=s.people.Leo;for(let i=0;i<900&&(p.action||p.queue.length);i++)tick(s,.05);return s.minds.Leo.result}
  const s=createWorld();act(s,[{op:'station',target:'computer'},{op:'sit',target:'computer'}]);assert.equal(s.people.Leo.seated,'computer')
  for(const [op,said] of [[{op:'face',to:'Nia',seconds:1},/Looked at Nia/],[{op:'point',to:'Nia',seconds:1},/Pointed at Nia/]]){const r=act(s,[op]);assert.ok(r.ok,r.result);assert.match(r.result,said);assert.equal(s.people.Leo.seated,'computer')}
  const w=createWorld(),list=sheet(lines('new assembly shower; add t tank; add p sprinkler on t top; fit t.outlet p.inlet'))
  const parts=list.filter(o=>o.op==='add').map(({op,...p})=>p),links=list.filter(o=>o.op==='connect').map(({a,b})=>({a,b}))
  w.things=[{v:2,id:'t1',name:'shower',what:'',size:'hand',parts,links,does:[],by:'Leo',at:0,on:false,done:parts.length,big:0,x:0,y:0,z:0,yaw:0,speedMps:0}];w.thingRev=1
  w.items.t1={x:0,y:0,z:0,vx:0,vy:0,vz:0};w.people.Leo.held='t1'
  const yaw=w.people.Leo.yaw,r=act(w,[{op:'face',to:'t1',seconds:1}])
  assert.ok(r.ok,r.result);assert.match(r.result,/Looked at shower in my right hand\..*sprinkler gives 0\.028 litres a second/);assert.equal(w.people.Leo.yaw,yaw)
})
test('a finished machine is measured at once, and the workshop hears print("help motor")',async()=>{
  const got=await session([{do:'open app',name:'workshop'},{do:'run',program:"print('help motor')"},{do:'workshop',workshop:{rev:0,ops:[{op:'sheet',text:'new assembly shower; add t tank; add p sprinkler on t top; fit t.outlet p.inlet; test; save; build'}]}}],'Build a small shower')
  assert.match(got[1][1],/motor · 6 x 5 x 5 cm/);assert.match(got[2][1],/Measured t1: .*sprinkler gives 0\.028 litres a second/)
  assert.ok(workshopHelp('help valve; help sprinkler; help tank; help pump; help waterPiston; help electricPiston; help waterWheel'))
})
test('a print is found by its name and says when it is ready',()=>{
  const s=createWorld(),grid=s.grid;s.work={v:1,rev:0,next:1,drafts:{},devices:{},shelf:{}}
  const one=printerCommand(s,'Leo',{op:'print',name:'stone',count:1}),two=printerCommand(s,'Leo',{op:'print',name:'stone',count:1})
  assert.match(one,/^Queued #1 .*It prints by itself, then lies on the tray until it is collected\./);assert.match(two,/^This is one more copy, #1 of the same print waits already\. Queued #2 .*by itself after 1 other/)
  assert.equal(grid.fabricator.queue.length,2)
})
test('help for a part reaches the workshop from every window',async()=>{
  const ways=['help motor',"print(help('motor'))","help('motor')",'print("help motor")'].map(program=>({do:'run',program}))
  const got=await session([{do:'open app',name:'workshop'},...ways,{do:'run',program:'help material'},{do:'open app',name:'code',program:'help material'},{do:'run',program:"print('help is here')"}],'Read about parts')
  for(const g of got.slice(1,5))assert.match(g[1],/motor · 6 x 5 x 5 cm/)
  assert.match(got[5][1],/A material of your own is one line here/);assert.match(got[6][1],/A material of your own is one line here/)
  assert.match(got[7][1],/It ran\. It only printed your own words\. Nothing was measured, moved or built by it\.\nhelp is here/)
})
test('a car drives around thin trunks, reverses to line up and stops where wheels end',()=>{
  const go=(x,z)=>{
    const s=createWorld();s.open=true;startRoads(s);s.people.Nia.away=true;Object.assign(s.people.Leo,{x:.5,z:-28,y:0})
    const run=ops=>{enqueue(s,'Leo',ops);const p=s.people.Leo;for(let i=0;i<4000&&(p.action||p.queue.length);i++)tick(s,.05);return s.minds.Leo.result}
    run([{op:'garage',kind:'pickup',x:6,z:-28}]);const car=s.things.at(-1);assert.match(run([{op:'ride',id:car.id}]).result,/seat of/)
    const from=s.time,r=run([{op:'drive',to:{x,z},kmh:15,style:'careful',command:'route'}]);return {...r,car,took:s.time-from,left:Math.hypot(car.x-x,car.z-z)}
  }
  // A trunk stands beside the straight way to the first, the second lies inside the turning circle.
  const far=go(30,-20);assert.ok(far.ok&&far.left<.4,far.result);const near=go(6,-30);assert.ok(near.ok&&near.left<.8&&near.took<20,near.result)
  // No wheels go into the Egg. The car ends beside it and tells how far it is on foot.
  const egg=go(0,1);assert.ok(egg.ok,egg.result);assert.match(egg.result,/Drove as near to that spot as wheels get\. [\d.]+ m are left on foot/);assert.ok(egg.left<11)
  assert.ok(Math.max(far.car.damage||0,near.car.damage||0)<.05)
})
test('a hook hangs on the rope of a winch in every spelling, and goes where the winch goes',()=>{
  const told=[],start='new assembly lift; add f frame; add m motor on f top; add w winch on f front; add b battery on f left; '
  const ops=t=>{told.length=0;return sheet(lines(start+t),null,{},told)},joined=t=>ops(t).filter(q=>q.op==='connect').map(q=>[q.a,q.b].sort().join(' '))
  for(const t of ['add h hook on w rod','add h hook on w.rod','add h hook on w','add h hook on w bottom','add h hook on f bottom; fit w.rod h','add h hook on f bottom; fit h.mount w.rod',
    'add h hook on f top; wire w.shaft h.mount','add h hook on w rod; fit w.shaft h.a','add h hook on f top; mount w h'])
    assert.ok(joined(t).includes('h.mount w.rod'),t)
  assert.ok(joined('add l lamp on w rod').includes('l.mount w.rod'));assert.throws(()=>ops('add l lamp on w bottom'),/w\.mount already connected/)
  // The fit moves the winch. The hook keeps its distance to it.
  const at={};for(const q of ops('add h hook on w rod; fit m.shaft w.shaft'))if(q.at)at[q.id]=q.at
  assert.ok(Math.hypot(...at.h.map((v,k)=>v-at.w[k]))<.08,JSON.stringify(at))
  assert.deepEqual(joined('power b.plus m.in').filter(t=>/^b/.test(t)),joined('power b m').filter(t=>/^b/.test(t)));assert.ok(!told.length)
  ops('power b.out m.in');assert.match(told.join(' '),/power b m joins plus and minus of each, the pins were left out/)
  const help=workshopHelp('help winch; help hook');assert.match(help,/rod \(moving end\)/);assert.match(help,/add ID hook on WINCH rod/)
})
test('the desk remembers what was typed there and what came back',async()=>{
  const got=await session([{do:'open app',name:'workshop'},{do:'run',program:'help motor'},{do:'run',program:'help motor'},{do:'run',program:"print('hello')"}],'Read about parts',null,c=>c.typed)
  assert.deepEqual(got[0],['open app workshop']);assert.match(got[1][0],/^open app workshop → Opened workshop/);assert.equal(got[1][1],'run help motor')
  assert.equal(got[2].at(-1),'run help motor (2 times)');assert.equal(got[2].length,2)
  assert.match(got[3][1],/^run help motor \(2 times\) → motor · 6 x 5 x 5 cm/);assert.equal(got[3][2],"run print('hello')")
})
test('a sheet that was built can be revised, whole or by line',()=>{
  const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,y:0,z:-1.15})
  const send=text=>workApply(s,'Leo',{rev:s.work.drafts.Leo?.rev||0,ops:[{op:'sheet',text}]}),kinds=r=>r.job.thing.parts.map(p=>p.id+'='+p.kind).join(' ')
  assert.match(send('revise; 3 add x lamp').text,/no earlier sheet to revise\. A sheet begins with new assembly NAME/)
  const rows=['new assembly car','add f frame','add m motor on f bottom','add a axle on f bottom','add w wheel on a.a','add b battery on f top','add l lever on f top','power b m l','wire l.out m.in','fit m.shaft a.b','test','save','build']
  const all='f=frame m=motor a=axle w=wheel b=battery l=lever',first=send(rows.join('; '));assert.equal(kinds(first),all)
  assert.match(context(s,'Leo').summary,/Your last accepted sheet\.[^\n]*revise[^\n]*\n1 new assembly car\n2 add f frame/)
  // One line, a line more, and every line anew with or without its number and name.
  assert.equal(kinds(send('revise; 7 add l slider on f top')),all.replace('lever','slider'))
  assert.equal(kinds(send('revise; + add h hook on f front')),all.replace('lever','slider')+' h=hook')
  const body=rows.slice(1);assert.equal(kinds(send('revise; '+body.join('; '))),all);assert.equal(kinds(send('revise; '+body.map((t,k)=>k+1+' '+t).join('; '))),all)
  assert.equal(kinds(send('revise; '+rows.map((t,k)=>k+1+' '+t).join('; '))),all)
  // Lines sent to the open design belong to the sheet as well.
  assert.equal(kinds(send('add h hook on f front; save; build')),all+' h=hook');assert.match(context(s,'Leo').summary,/\n11 add h hook on f front\n12 save\n13 build/)
  const next=editRefused(s,'Leo','7','add l slider on f top');assert.equal(kinds(workApply(s,'Leo',next.workshop)),all.replace('lever','slider')+' h=hook')
  // A refused sheet comes first, and nobody else sees either of them.
  assert.ok(!send('revise; 3 add m motr on f bottom').ok);assert.match(context(s,'Leo').summary,/Rejected sheet, nothing applied/);assert.doesNotMatch(context(s,'Leo').summary,/last accepted sheet/)
  assert.doesNotMatch(context(s,'Nia').summary,/add f frame/)
})
test('a taken name of a material names the way out, and a handle inside Python is really moved',async()=>{
  const got=await session([{do:'open app',name:'workshop'},{do:'run',program:'material save bronze base copper treat alloy other tin amount .12'},{do:'run',program:'material save bellmetal base copper treat alloy other tin amount .18'}],'Mix a metal')
  assert.match(got[1][1],/The Egg already has a material called bronze\. Save yours under another name of your own, the rest of the line can stay\.$/);assert.match(got[2][1],/Saved bellmetal\.[^]*82% copper/)
  const sheetText='new assembly shower; add t tank; add v valve on t top; add p sprinkler on v top; add b battery on t left; fit t.outlet v.inlet; fit v.outlet p.inlet; power b v; test; save; build'
  const run=await session([{do:'open app',name:'workshop'},{do:'run',program:sheetText},{do:'run',program:'print("closed")\nset t1.v 0\nframe(1.0)\nprint(value("t1","flow"))'},{do:'run',program:'open app workshop help winch'}],'Build a shower')
  assert.match(run[2][1],/^“set t1\.v 0” is a line for the workshop, not Python, so the real handle was moved\. The other lines of the program did not run\.[^]*Measured t1: [^]*v valve closed[^]*p sprinkler[^,]* gives no water/)
  assert.match(run[3][1],/^winch · /)
})
test('at the desk a built car is put down, driven and revised in the words that come first',async()=>{
  const car='new assembly car; add f frame; add m motor on f bottom; add a axle on f bottom; add w1 wheel on a.a; add w2 wheel on a.b; add b battery on f top; add l lever on f top; power b m; wire l.out m.in; fit m.shaft a.a; test; save; build'
  const run=(...ways)=>session([{do:'open app',name:'workshop'},{do:'run',program:car},...ways],'Build a car')
  // The physics engine loads in the background, and a motor turns only with it.
  await ready((await run())[1][4])
  for(const way of [{do:'run',program:'stand t1.l 1'},{do:'run',program:'stand t1 l 1'},{do:'edit lines',name:'1',program:'set t1 l 1'},{do:'run',program:'control thing t1, part l, value 1'}]){
    const got=await run(way);assert.match(got[2][1],/Measured t1: [^]*m motor running[^]*l lever at 1/,JSON.stringify(way))
  }
  for(const words of ['drop','drop t1','put down the car on the floor']){
    const got=await run({do:'run',program:words},{do:'run',program:'set t1.l 1'}),p=got[2][4].people.Leo
    assert.match(got[1][1],/At the desk \{"sheet":"drop"\} puts it down/);assert.match(got[2][1],/Measured t1: [^]*it stands still/,words);assert.ok(!p.held&&!p.heldLeft)
    // Set down on its wheels it drives, and the reading tells how far.
    assert.match(got[3][1],/Measured t1: [^]*it rolled [\d.]+ metres/);assert.doesNotMatch(got[3][1],/upside down|on its side|none of its wheels/)
  }
  // His own step "drop" sets it down the same way. Nothing falls from the hand.
  const own=(await run())[1][4],car1=own.things[0];let low=9,fall=0
  Object.assign(own.people.Leo,{action:null,queue:[]});enqueue(own,'Leo',[{op:'stand'},...compile(own,'Leo',{do:'drop'}).ops])
  for(let i=0;i<200;i++){tick(own,.05);const b=own.items[car1.id];low=Math.min(low,b.y);fall=Math.min(fall,b.vy||0)}
  assert.ok(low<.12&&fall>-1.2,low+' '+fall);assert.ok(!own.people.Leo.held&&!own.people.Leo.heldLeft)
  const next=await run({do:'edit lines',name:'8',program:'add l slider on f top'});assert.match(next[2][1],/Made “car” \(t2\)/)
  assert.ok(next[2][4].things.at(-1).parts.some(p=>p.kind==='slider'))
})
test('the workshop window tells which lever nobody has moved yet, until somebody does',async()=>{
  const car='new assembly car; add f frame; add m motor on f bottom; add a axle on f bottom; add w wheel on a.a; add b battery on f top; add l lever on f top; power b m; wire l.out m.in; fit m.shaft a.b; test; save; build'
  const got=await session([{do:'open app',name:'workshop'},{do:'run',program:car},{do:'open app',name:'workshop'},{do:'run',program:'print(2+3)'},{do:'open app',name:'workshop',program:'{"sheet":"set t1.l 1"}'},{do:'open app',name:'workshop'}],'Build a car')
  assert.match(got[2][1],/Built: car \(t1\)\. l is still at 0 until moved\. To try it: \{"sheet":"set t1\.l 1"\} at the desk\. Use a workshop sheet/)
  assert.equal(got[3][1].trim(),'It ran.\n5');assert.match(got[4][1],/Measured t1: [^]*l lever at 1/);assert.match(got[5][1],/Built: car \(t1\)\. Use a workshop sheet/)
})
test('a 3D draft says that it is unsaved, and the saved one how it becomes real',async t=>{
  // The page builds shapes in a worker of its own. Here the same kernel answers in its place.
  const lib=await (await import('../web/vendor/manifold/manifold.js')).default();lib.setup()
  const {buildModel}=await import('../web/modellerKernel.js'),was=globalThis.Worker
  t.after(()=>{if(was)globalThis.Worker=was;else delete globalThis.Worker})
  globalThis.Worker=class{postMessage(d){let data;try{data={model:buildModel(lib,d)}}catch(e){data={error:e.message}}this.onmessage({data})}terminate(){}}
  const got=await session([{do:'open app',name:'model'},{do:'model build',name:'brick',program:'box(3,2,1)'},{do:'model inspect'},{do:'model inspect'},{do:'model save',name:'brick'},{do:'model inspect'},{do:'model build',name:'brick',program:'box(3,2,1)'},{do:'model build',name:'brick',program:'box(3,2,2)'}],'Make a brick')
  const unsaved=/Not saved yet\. \{"do":"model save","name":"NAME"\} keeps it, then \{"do":"model print","name":"NAME"\} makes the real thing\./
  assert.match(got[1][1],unsaved);assert.match(got[2][1],unsaved);assert.match(got[3][1],/Same result 2 times, nothing has changed in between\./)
  assert.match(got[4][1],/^Saved [^]*\{"do":"model print","name":"brick"\} makes the real thing\./);assert.doesNotMatch(got[5][1],/Not saved yet/)
  assert.doesNotMatch(got[6][1],/Not saved yet/);assert.match(got[7][1],unsaved)
})
test('several lever lines in one go each move the real handle and are each read',async()=>{
  const car='new assembly car; add f frame; add m motor on f bottom; add a axle on f bottom; add w wheel on a.a; add b battery on f top; add l lever on f top; power b m; wire l.out m.in; fit m.shaft a.b; test; save; build'
  const got=await session([{do:'open app',name:'workshop'},{do:'run',program:car},{do:'open app',name:'workshop',program:'{"sheet":"set t1.l 1; test; set t1.l 0; test"}'},{do:'run',program:'print(2+3)'}],'Build a car')
  assert.match(got[2][1],/“set t1\.l 1”: [^]*l lever at 1[^]*“set t1\.l 0”: [^]*l lever at 0/);assert.equal(got[2][2].filter(q=>/lever at 1/.test(q)).length,1)
  assert.equal(got[2][4].work.devices.t1.controls.l,0);assert.equal(got[3][1].trim(),'It ran.\n5')
})
test('a part added twice in the same words is there once, another kind under its name is refused',()=>{
  const notices=[],ops=sheet(lines('new assembly a; add f frame; add b battery on f top; add b battery; test'),undefined,{},notices),add=(ops.ops||ops).filter(q=>q.op==='add'&&q.id==='b')
  assert.equal(add.length,1);assert.match(notices.join(' '),/b is there already, the second “add b battery” was left out/)
  assert.throws(()=>sheet(lines('new assembly a; add f frame; add b battery on f top; add b lamp; test')),/Part b already exists/)
})
test('a car whose parts were all given a place, or none at all, is joined and built',()=>{
  const end='; power b m; wire lv.out m.in; fit a1.a w1.shaft; fit a1.b w2.shaft; ',head='new assembly vehicle; add fr frame; ',all='; mount fr m b w1 w2 a1 lv'
  const places=wide=>'add m motor 0 0.08 0; add b battery 0 0.08 -0.12; add w1 wheel -'+wide+' 0.06 0; add w2 wheel '+wide+' 0.06 0; add a1 axle 0 0.06 0; add lv lever 0 0.13 -0.12'
  for(const text of [head+'add m motor; add b battery; add w1 wheel; add w2 wheel; add a1 axle; add lv lever'+all+end+'fit m.shaft a1.b',head+places(.1)+all+end+'fit m.shaft a1.a',head+places(.06)+all+end+'fit m.shaft a1.b',head+places(.06)+all+'; fit m.shaft a1.a'+end]){
    const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15})
    const r=workApply(s,'Leo',{rev:0,ops:[{op:'sheet',text:text+'; test; save; build'}]});assert.equal(r.ok,true,r.text);assert.ok(r.job,text)
  }
})
test('a part written again in a revise takes its new place, a used one keeps its line',()=>{
  const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15})
  const run=text=>workApply(s,'Leo',{rev:s.work?.drafts?.Leo?.rev||0,ops:[{op:'sheet',text}]}),at=(r,id)=>r.job.thing.parts.find(p=>p.id===id).at.map(v=>+v.toFixed(2))
  assert.ok(run('new assembly wireless; add bat1 battery; add tx1 transmitter; add rx1 receiver; add mot1 motor; power bat1 tx1 rx1 mot1; wire bat1.plus tx1.in; wire rx1.out mot1.in; test; save; build').job)
  const whole=run('revise; add tx1 transmitter 0 0 0; add rx1 receiver 0 0 -0.3; add mot1 motor on rx1 top; power bat1 tx1 rx1 mot1; wire bat1.plus tx1.in; wire rx1.out mot1.in; test; save; build')
  assert.ok(whole.job,whole.text);assert.match(whole.text,/Kept from the earlier sheet, because it is still used: add bat1 battery\./)
  const moved=run('revise; + add mot1 motor 0 0 -0.2; test; save; build')
  assert.ok(moved.job,moved.text);assert.deepEqual(at(moved,'mot1'),[0,0,-.2]);assert.match(moved.text,/“add mot1 motor 0 0 -0\.2” took the place of “add mot1 motor on rx1 top”/)
  const far=run('revise; 9 add rx1 receiver 0 0 -0.25 channel 9; test; save; build')
  assert.ok(far.job,far.text);assert.equal(far.job.thing.parts.find(p=>p.id==='rx1').params.channel,9)
  // The remembered sheet names test, save and build once each, however many rounds it saw.
  const sheetNow=context(s,'Leo').summary;for(const end of ['test','save','build'])assert.equal(sheetNow.match(new RegExp('^\\d+ '+end+'$','gm'))?.length,1,sheetNow)
  // Another kind under the same name is no update.
  assert.match(run('revise; + add rx1 lamp; test').text,/Part rx1 already exists/)
})
test('a taken pin names the line that took it, and asking for the list shows the sheet and builds nothing',()=>{
  const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15})
  const run=text=>workApply(s,'Leo',{rev:s.work?.drafts?.Leo?.rev||0,ops:[{op:'sheet',text}]})
  assert.match(run('new assembly car; add f frame; add m motor on f bottom; add b battery on f top; add l lever on f top; power b m l; wire b.out m.in; wire l.out m.in; test').text,/m\.in already connected to b\.plus, by line 7 \(wire b\.out m\.in\)\. Only ONE connection/)
  assert.ok(run('new assembly car; add f frame; add m motor on f bottom; add b battery on f top; add l lever on f top; power b m l; wire l.out m.in; test; save; build').job)
  for(const text of ['revise; 11 ops list; 12 test','revise; list','revise; + show sheet']){const r=run(text);assert.equal(r.ok,true,r.text);assert.ok(!r.job,text);assert.match(r.text,/The sheet now: 1 new assembly car ; 2 add f frame ; [^]*7 wire l\.out m\.in/)}
  assert.ok(run('revise; 7 wire l.out m.in; list; build').job)
})
test('a doorway that a raised floor makes too low is named with what is left above it',()=>{
  const s=createWorld(),q={id:1,x:-24,z:52,w:40,d:40,log:[]}
  const box=(k,x1,y1,z1,x2,y2,z2,hollow)=>{for(let y=y1;y<=y2;y++)for(let x=x1;x<=x2;x++)for(let z=z1;z<=z2;z++)if(!hollow||x===x1||x===x2||z===z1||z===z2)put(s,q.x+x,y,q.z+z,k&&[k,0,0])}
  box('stone',12,0,20,26,5,28,true);box('stone',12,6,20,26,6,28);box('gate',19,0,28,20,3,28)
  assert.match(siteReading(s,q),/1 opening to walk through: 2 wide, 4 tall, south side/);assert.doesNotMatch(siteReading(s,q),/Too low/)
  box('oak plank',13,0,21,25,0,27)
  assert.match(siteReading(s,q),/0 openings to walk through, 8 door blocks\. Too low to walk through: 2 wide, south side, at x 19\.\.20, z 28\. 3 free cells above the floor inside, which has blocks at y 0, a person needs 4\./)
})
test('a receiver has no lever, and the answer says where one comes from',()=>{
  const start='new assembly r; add f frame; add r1 receiver on f top; add m motor on f bottom; '
  for(const row of ['set r1.lever 1','set 1 r1.lever 1','set r.r1.lever 1'])
    assert.throws(()=>sheet(lines(start+row),null,{},[]),/r1 is a receiver and has nothing called lever\. A lever is a part of its own: add NAME lever on f top ; wire NAME\.out PART\.in\. Settings of r1: [^]*set r1 channel NUMBER/,row)
})
test('taking a part out and adding it again changes the earlier sheet and keeps the rest',()=>{
  const s=createWorld();Object.assign(s.people.Leo,{x:-5.22,z:-1.15})
  const run=text=>workApply(s,'Leo',{rev:s.work?.drafts?.Leo?.rev||0,ops:[{op:'sheet',text}]})
  assert.ok(run('new assembly vehicle; add f frame; add m motor on f bottom 0 0; add w1 wheel on f left -0.1 0 0.12; add w2 wheel on f right 0.1 0 0.12; add b battery on f top 0 0 0; add l lever on f top 0.06 0 0.08; power b m; wire l.out m.in; test; save; build').job)
  const r=run('revise; remove w1; remove w2; add w1 wheel on f left 0 0.06 -0.1; add w2 wheel on f right 0 0.06 0.1; test; save; build')
  assert.ok(r.job,r.text);assert.deepEqual(r.job.thing.parts.map(p=>p.id).sort(),['b','f','l','m','w1','w2'])
})
test('opening the workshop inside a sheet opens it and leaves the last sheet alone',()=>{
  const s=createWorld()
  const ask=text=>makerInput(s,'Leo',{do:'workshop',workshop:{rev:0,ops:[{op:'sheet',text}]}})
  for(const text of ['open app workshop','open workshop;'])assert.deepEqual(ask(text).request,{do:'open app',name:'workshop'})
  assert.match(makerInput(s,'Leo',{do:'run',program:'sheet help gear; help winch'})?.request?.program||'',/^help gear/)
})
test('both ends of a radio tell their channel and value, and a still motor tells what its in gets',()=>{
  const facts=machineFacts([{id:'tx',kind:'transmitter'},{id:'rx',kind:'receiver'},{id:'m',kind:'motor'}],{tx:{powered:true,in:1,channel:2},rx:{powered:true,out:0,channel:1},m:{powered:true,in:0,radSec:0}})
  assert.deepEqual(facts,['tx transmitter sends 1 on channel 2','rx receiver gives 0 at its out from channel 1','m motor has power but stands still, its in gets 0'])
  assert.deepEqual(machineFacts([{id:'m',kind:'motor'}],{m:{powered:true,in:1,radSec:0}}),['m motor has power but stands still'])
  // Asking for the sheet needs no revise in front, and builds nothing.
  const rows=lines('ops list',['new assembly car','add f frame','test','save','build'])
  assert.ok(rows.look);assert.match(rows.told[0],/^The sheet now: 1 new assembly car ; 2 add f frame/)
})

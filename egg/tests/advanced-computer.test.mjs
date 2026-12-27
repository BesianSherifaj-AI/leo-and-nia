import test from 'node:test'
import assert from 'node:assert/strict'
import {openApp,hostDesk,deskAction,startTyping} from '../web/deskedit.js'
import {apps} from '../web/desktop.js'
import {menu} from '../web/deskshell.js'
import {profile} from '../web/deskstate.js'
import {stepProgram,runComputer,deskInput,programInfo,saveFile} from '../web/deskprogram.js'
import {connectComputer} from '../web/deskdevices.js'
import {typingKey} from '../web/deskkeys.js'
import {createWorld,upgrade} from '../web/engine.js'
import {god} from '../web/god.js'
const world=()=>({time:2,files:{},people:{Nia:{},Leo:{},You:{}},grid:{radio:{}},sky:{sync:false,hour:14,rate:0}})
const pc=s=>(app,body='',by='Nia')=>openApp(s,by,app,body)
test('all launchable windows have renderers and an empty state',()=>{
  assert.deepEqual(apps().map(a=>a.id).sort(),Object.keys(menu).sort())
  const s=createWorld()
  for(const id of Object.keys(menu)){pc(s)(id);assert.equal(s.desk.app,id)}
  assert.throws(()=>pc(s)('__proto__'),/Unknown/)
})
test('documents, search, directory moves, clipboard, user handoff and JSON reload',()=>{
  const s=world(),app=pc(s)
  app('files','mkdir Designs');app('files','cd Designs');app('text','write # Hinge\nOak & glass');app('text','save Roof')
  app('text','copy');app('notes','/paste');assert.match(s.desk.doc.text,/Hinge/)
  app('files','pin folder');app('files','up');app('files','move Designs | Projects')
  assert.deepEqual(s.desk.doc.favorites,['Projects'])
  app('files','search glass')
  assert.equal(s.desk.doc.items[0].path,'Projects/Roof')
  assert.throws(()=>app('files','move Projects | Projects/Loop'),/outside/)
  assert.throws(()=>app('files','mkdir ../elsewhere'))
  assert.throws(()=>app('files','open /Projects/Roof','Leo'),/Folder/)
  app('files','share /Projects/Roof | Leo')
  const back=JSON.parse(JSON.stringify(s));pc(back)('files','open Roof','Leo')
  assert.equal(back.desk.doc.text,'# Hinge\nOak & glass')
  assert.equal(back.desk.app,'text')
  assert.ok(back.desk.ui.notices[0].includes('Nia'))
  assert.equal(profile(back,'Leo').clip,'')
  assert.ok(!JSON.stringify(back.desk.ui).includes('Projects/Roof'))
})
test('studio uses the public command path and cannot overwrite a handoff',()=>{
  const s=createWorld(),host=god(s,{}),give={kind:'handoff',name:'Memo.txt',text:'North roof',to:'Leo'}
  assert.match(host.program('app',give,'files').text,/Handed/)
  assert.equal(host.program('app',give,'files').bad,true)
  assert.equal(hostDesk(s,'app',{...give,name:'../outside'},'files').bad,true)
  pc(s)('files','open Memo.txt','Leo');assert.equal(s.desk.doc.text,give.text)
  assert.equal(host.program('app',{...give,name:'Roof.py',text:'print(45)'},'files').bad,undefined)
  assert.equal(s.files['Roof.py'].text,'print(45)');assert.equal(s.monitor,undefined)
})
test('settings, shutdown, no idle scripts, notices and power metering',()=>{
  const s=world(),app=pc(s)
  app('settings','theme Ocean');app('settings','side Alerts');app('calendar','2s inspect roof')
  s.time+=3;stepProgram(s,3);assert.match(s.desk.notice,/inspect roof/)
  const wh=s.pc.wh;assert.ok(wh>0)
  app('home','shutdown');stepProgram(s,10);assert.equal(s.pc.wh,wh);assert.ok(s.desk.ui.off)
  assert.equal(runComputer(s,'Leo','print(7)').ok,false)
  assert.throws(()=>app('text','write blocked'),/off/)
  app('home','power on');app('settings','','Leo');assert.equal(s.desk.ui.theme,'Forest')
  app('settings');assert.equal(s.desk.ui.theme,'Ocean');assert.equal(s.desk.ui.side,'Alerts')
})
test('window layouts are per app and per account, reminders cross midnight once',()=>{
  const s=world(),app=pc(s)
  app('text','/position 302 75');app('text','/maximize')
  app('files');assert.equal(s.desk.ui.max,undefined);assert.equal(s.desk.ui.position,undefined)
  app('text','','Leo');assert.equal(s.desk.ui.position,undefined)
  app('text');assert.deepEqual(s.desk.ui.position,[302,75]);assert.equal(s.desk.ui.max,true)
  s.sky.hour=23.99;app('calendar','00:01 New day')
  s.sky.hour=.04;s.time++;stepProgram(s,1)
  assert.match(s.desk.notice,/New day/)
  s.time++;stepProgram(s,1);assert.equal(profile(s,'Nia').notices.length,1)
})
test('old saves retain shared scripts, pictures and notes through upgrade',()=>{
  const original=createWorld()
  saveFile(original,'Message','print(17)','Leo')
  original.gallery=[{title:'Arch',lines:[[0,0,1,1,'#432100',.01]]}]
  original.notes2=[{by:'Nia',text:'North beam'}]
  delete original.pc
  const s=upgrade(JSON.parse(JSON.stringify(original)))
  assert.match(hostDesk(s,'open','','Message').text,/Opened/)
  assert.equal(s.screen.program,'print(17)')
  pc(s)('pictures','show Arch');assert.equal(s.desk.doc.show,'Arch')
  assert.deepEqual(s.gallery,original.gallery)
  pc(s)('notes');assert.deepEqual(s.notes2,original.notes2)
})
test('live snapshots filter private feeds and publish changed readings',()=>{
  const s=world(),app=pc(s)
  const feed={public:true,title:'Hill',at:1,src:'data:image/jpeg;base64,AA=='}
  s.cameras=[feed,{...feed,public:false,title:'Private'},{...feed,src:'file://not-allowed'}]
  app('camera');assert.equal(s.desk.doc.feeds.length,1)
  const rev=s.desk.rev
  stepProgram(s,.05);assert.equal(s.desk.rev,rev)
  feed.at++;s.time+=.6;stepProgram(s,.05);assert.equal(s.desk.doc.feeds[0].at,2)
  app('monitor');s.grid.radio.light=5;s.time++;stepProgram(s,.05)
  assert.match(s.desk.summary,/light = 5/)
  app('messages');s.messages=[{from:'Leo',to:['Nia'],text:'Glass'}]
  s.time++;stepProgram(s,.05);assert.match(s.desk.summary,/Glass/)
  app('map');assert.ok(s.desk.doc.points.length)
})
test('tables recalculate, report cycles, query records and convert units',()=>{
  const app=pc(world())
  app('table','A1 5');app('table','A2 =A1*4');assert.match(app('table','B1 =SUM(A1:A2)'),/25/)
  assert.match(app('table','A1 =B1'),/#CYCLE/)
  assert.throws(()=>app('table','Q1 4'))
  app('table','H50 0');app('table','page 0');assert.equal(app('table','focus h50'),'H50 · 0')
  assert.throws(()=>app('table','page 5'),/0–4/)
  app('database','write Name | Size');app('database','add pipe | 12');app('database','add cap | 3')
  assert.match(app('database','sort Size'),/cap[\s\S]*pipe/)
  assert.doesNotMatch(app('database','find cap'),/pipe/)
  assert.throws(()=>app('database','add extra'),/fields/)
  assert.equal(app('calculator','0 C to F'),'32 F')
  assert.equal(app('calculator','3 km to m'),'3000 m')
  assert.throws(()=>app('calculator','1 kg to s'))
})
test('small Python step resumes once, has useful errors, install pins a revision',()=>{
  const s=world(),app=pc(s)
  app('code','write a=2\nb=3\nprint(a+b)');app('code','step')
  assert.equal(s.monitor.vars.a,'2');assert.equal(s.monitor.vars.b,undefined)
  for(let i=0;i<20&&s.monitor.status!=='Finished';i++)app('code','step')
  assert.equal(s.monitor.out,'5')
  app('code','save Sum');app('code','install Sum');app('code','share Sum | Leo')
  saveFile(s,'Sum','print(8)','Nia')
  assert.equal(app('code','launch Sum'),'5')
  app('code','accept Sum','Leo');assert.equal(app('code','launch Sum','Leo'),'5')
  app('code','update Sum');assert.equal(app('code','launch Sum'),'8')
  app('code','write print(1/0)');assert.throws(()=>app('code','run'),/line 1:[\s\S]*Hint/)
})
test('machine adapter, documents, buttons and radio are real, bounded capabilities',()=>{
  const s=world()
  const source='pc.window("Level",320,200)\npc.write("Log","oak")\nprint(pc.read("Log"))\npc.radio("power",4)\ndef frame(dt):\n    pc.clear()\n    if pc.button(10,20,85,35,"Stop"):\n        print("hit")'
  assert.equal(runComputer(s,'Nia',source).out,'oak')
  assert.equal(s.grid.radio.power,4)
  deskInput(s,{type:'pointer',x:15,y:22,down:true});stepProgram(s,.05);stepProgram(s,.05)
  assert.equal(s.monitor.out,'oak\nhit',s.monitor.error)
  assert.match(runComputer(s,'Nia','pc.message("Leo","Hi")').error,/not connected/)
  connectComputer({send:(s,by,to,text)=>{s.messages=[{from:by,to,text}]},control:(s,by,id)=>({ok:false,text:by+' cannot reach '+id})})
  assert.ok(runComputer(s,'Nia','pc.message("Leo","Hello")').ok)
  assert.deepEqual(s.messages[0].to,['Leo'])
  assert.match(runComputer(s,'Nia','pc.control("t1","dial",1)').error,/Nia cannot reach t1/)
  assert.match(runComputer(s,'Nia','pc.radio("__proto__",1)').error,/channel/)
  connectComputer({send:null,control:null})
})
test('slides leave the board ink intact and a maze moves only from key input',()=>{
  const s=world(),app=pc(s)
  s.lines=[[0,0,.1,.1,'#123456',.005]]
  const old=JSON.stringify(s.lines)
  app('slides','write Roof\nFirst\n---\nWindow');app('slides','present');app('slides','next')
  assert.equal(s.desk.ui.slide.text,'Window');app('slides','stop')
  assert.equal(s.desk.ui.slide,undefined);assert.equal(JSON.stringify(s.lines),old)
  app('maker','write S.G');app('maker','play')
  const advance=()=>{for(let i=0;i<10;i++){s.time+=.04;stepProgram(s,.04)}}
  advance();assert.equal(s.monitor.error,'');assert.equal(s.monitor.vars.x,'0')
  deskInput(s,{type:'key',key:'ArrowRight',down:true});advance()
  assert.equal(s.monitor.vars.x,'2');assert.equal(s.monitor.ops.at(-1)[3],'Goal!')
})
test('resident input uses the real typing path, reports results and leaves errors in the active app',()=>{
  const s=world(),a={},r={do:'open app',name:'text',program:'write oak'},say=()=>assert.fail('must not replace the window')
  pc(s)('files')
  assert.ok(startTyping(s,'Nia',a,r)>.32);s.time+=.03;assert.equal(typingKey(s).key,'w')
  deskAction(s,'Nia',a,r,say);assert.match(programInfo(s),/oak/)
  deskAction(s,'Nia',a,{...r,program:'open nowhere'},say)
  assert.match(a.told,/No such/);assert.equal(s.desk.app,'text')
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {menu} from '../web/deskshell.js'
import {openApp} from '../web/deskapps.js'
import {profile} from '../web/deskstate.js'
import {apply,sheetRequest} from '../web/workshop.js'
import {stations} from '../web/places.js'

const fresh=()=>({time:1,people:{Nia:{...stations.computer[0]},Leo:{x:0,z:0}},files:{}})
function refuses(s,app,input,pattern){
  const before=structuredClone(s)
  assert.throws(()=>openApp(s,'Nia',app,input),pattern,app+' '+input)
  assert.deepEqual(s,before,app+' '+input+' changed state')
}

test('all desktop windows describe the current view and commands on open, help and unknown input',()=>{
  const facts={
    home:/Windows:.*Apps:.*open app/,files:/Programs: none.*mkdir/,settings:/Forest.*theme/,
    text:/blank.*write/,table:/A1.*focus/,notes:/0 notes.*\/show/,diary:/blank.*entry/,wiki:/pond.*read/,
    slides:/Slide 1.*present/,database:/Fields: none.*sort/,maker:/blank.*play/,calendar:/Reminders: none.*cancel/,
    code:/Saved: none.*install/,games:/Saved: none.*saved game/,terminal:/Programs: none.*cat/,
    calculator:/No calculation.*Expression/,messages:/Nia, Leo.*send/,model:/Untitled.*model build/,
    camera:/Pictures: none.*show/,pictures:/Pictures: none.*show/,paint:/0 strokes.*brush/,blocks:/Block:.*library/,
    music:/Saved: none.*playback/,workshop:/No design.*workshop/,map:/Leo.*find/,monitor:/42 W.*Machines: none/,
    sky:/No weather.*view/,printer:/No pending jobs.*Queue/
  }
  assert.deepEqual(Object.keys(facts).sort(),Object.keys(menu).sort())
  for(const [app,pattern] of Object.entries(facts)){
    const s=fresh()
    for(const input of ['','help','/help','?']){
      const result=openApp(s,'Nia',app,input)
      assert.match(result,pattern,app)
      // The workshop's help lists every part.
      assert.ok(result.length<(app==='workshop'&&input?2600:450),app)
      assert.equal(s.desk.app,app)
    }
    refuses(s,app,app==='notes'?'/nonesuch':'nonesuch',pattern)
  }
})

test('Games lists only saved screen programs and opens exactly the requested source without running it',()=>{
  const s=fresh()
  refuses(s,'games','open',/open takes the name of a saved game.*Saved: none/)
  s.files={'First game':{text:'screen.clear()'},Memo:{text:'print(1)'},Last:{text:'def frame(dt):\n    pass'}}
  for(const input of ['open','open Memo','open /missing','/open unknown']){
    refuses(s,'games',input,e=>/Saved: First game, Last/.test(e.message)&&!/path|Memo/.test(e.message))
  }
  assert.match(openApp(s,'Nia','games','open Last'),/Opened code.*Not run.*Last/)
  assert.equal(s.screen.program,s.files.Last.text)
  assert.equal(s.monitor,undefined)
  assert.match(openApp(s,'Nia','games','help'),/First game, Last/)
  assert.equal(s.monitor,undefined)
})

test('a refused sheet stays private, numbered and editable through a window change',()=>{
  const s=fresh()
  const r=sheetRequest(s,'Nia','new assembly cart; add w wheel 0 0.5 0; fit w.a w.b')
  const result=apply(s,'Nia',r.workshop)
  assert.equal(result.ok,false)
  openApp(s,'Nia','files')
  const msg=openApp(s,'Nia','workshop')
  assert.match(msg,/Refused sheet.*no pin a[\s\S]*1 new assembly cart\n2 add w wheel.*\n3 fit w.a w.b/)
  assert.doesNotMatch(JSON.stringify(s.desk),/fit w.a/)
  assert.doesNotMatch(openApp(s,'Leo','workshop'),/fit w.a|Refused sheet/)
  assert.match(openApp(s,'Nia','workshop','help'),/3 fit w.a/)
  assert.deepEqual(s.work.shelf,{})
})

test('invalid command arguments cannot erase documents, operate windows, run programs or create entries',()=>{
  const s=fresh(),app=(name,input)=>openApp(s,'Nia',name,input)
  app('text','write North wall');app('text','save Plan');app('files','mkdir Parts')
  app('notes','First note');app('diary','entry Sunset');app('calendar','15m Check roof')
  app('code','write print(4)');app('code','save Total');app('maker','write S.G')
  const bad={
    text:['write','append','new now','open','copy Plan','paste Plan','line zero'],
    notes:['/show','/show -1','/new now','/copy file','/open garbage','/save |'],
    diary:['entry','nonesuch','page nope','new now'],slides:['show','present now','stop now','next extra','back extra'],
    table:['focus','A1','page -1','page 5'],database:['find','sort','add','add oak | 5'],
    files:['cd','up now','mkdir','open','share Plan','share Plan | Leo | Nia','move Plan | X | Y','copy','paste','search','recent Plan','view banana','page no','delete'],
    settings:['theme','side other','quiet','pin missing','shutdown extra'],
    home:['open','search','close now','minimize now','maximize now','restore now','position 1','power blah'],
    code:['write','step file','install','launch','update','accept','uninstall','share Total | Leo | Nia','list now','run missing'],
    maker:['play now'],calendar:['cancel','cancel 0','25:70 Flood','15m'],map:['find','find nowhere'],wiki:['read','read nowhere'],
    messages:['send','send Leo'],pictures:['show','show missing'],camera:['show'],calculator:['5 km to kg'],
    terminal:['cat','cat nope','open','run','echo','ls now','pwd now','files now','radio now','machines now','time now','whoami now','clear now']
  }
  for(const [name,inputs] of Object.entries(bad))for(const input of inputs)refuses(s,name,input,/\S/)
  assert.equal(profile(s,'Nia').events.length,1)
  assert.equal(s.monitor,undefined)
})

test('current account, saved names, pictures, radio and reminders appear in actionable replies',()=>{
  const s=fresh(),app=(name,input)=>openApp(s,'Nia',name,input)
  app('text','write North wall');app('text','save Plan')
  assert.match(app('text'),/Plan.*North wall.*Saved: Plan/)
  assert.doesNotMatch(openApp(s,'Leo','text'),/North wall|Plan/)
  refuses(s,'text','open Nothing',/No such.*Plan/)
  app('calendar','5m Tea');refuses(s,'calendar','cancel 2',/1 5m Tea/)
  s.gallery=[{title:'Glass'}];refuses(s,'camera','show no',/Pictures: Glass/)
  s.grid={radio:{door:1}};assert.match(app('monitor'),/door = 1/)
  s.grid.radio.door=0;refuses(s,'monitor','other',/door = 0/)
  app('notes','/write help');assert.match(app('notes'),/help/)
})

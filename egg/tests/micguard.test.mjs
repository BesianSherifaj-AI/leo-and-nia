import test from 'node:test'
import assert from 'node:assert/strict'
import {judge,likeness,leftOver,openWords} from '../web/micguard.js'
const base={from:1100,to:2700,now:2700,names:['Leo','Nia'],things:['pen'],said:'Nia, look at this.',near:'Nia, look at this.',voices:[[1000,2600]],talking:true}
test('text matching normalizes words and finds close stretches',()=>{
  assert.equal(likeness('Nia look at this','Nia, look at this.'),1)
  assert.equal(likeness('1 meter color','one metre colour'),1)
  assert.deepEqual(leftOver('I would put my hands up now','I will put my hands up now'),['i','would'])
})
test('overlapping resident speech is never sent in PATH',()=>{
  assert.notEqual(judge({...base,text:'Nia, look at this'}).do,'send')
})
test('echo removal, overlap and matching choose careful actions',()=>{
  assert.equal(judge({...base,text:'Move forward',from:3000,to:3300,removed:true,voices:[[1000,2600]]}).do,'send')
  assert.equal(judge({...base,text:'Move forward',from:3000,to:3300,removed:false,voices:[[1000,2600]]}).do,'show')
  assert.equal(judge({...base,text:'I would put my hands up now',said:'I will put my hands up now',near:'I will put my hands up now'}).do,'drop')
})
test('Stop, names, things, clear overlap, late speech and address rules',()=>{
  assert.equal(judge({...base,text:'Stop.',said:'I like the garden'}).do,'send')
  assert.notEqual(judge({...base,text:'Stop.',said:'Stop it, Leo, that tickles',near:'Stop it, Leo, that tickles'}).do,'send')
  assert.equal(judge({...base,text:'Nia, stop',clear:true,voices:[]}).do,'send')
  assert.equal(judge({...base,text:'move forward',clear:true,voices:[[1000,2600]]}).do,'send')
  assert.equal(judge({...base,text:'Nia, Nia',voices:[],clear:true}).do,'show')
  assert.equal(judge({...base,text:'Nia.',voices:[],clear:true}).do,'join')
  assert.equal(judge({...base,text:'pen',voices:[],clear:true}).do,'show')
  assert.equal(judge({...base,text:'and pencil',voices:[],clear:true}).do,'show')
  assert.equal(judge({...base,text:'Turn left a little',said:'Turn left a little and you will see it',near:'',voices:[],clear:false}).do,'show')
  assert.equal(judge({...base,text:'Nia, stop',now:9000,to:1000,clear:true}).do,'send')
  assert.equal(judge({...base,text:'move forward',now:9000,to:1000,clear:true}).do,'show')
  assert.equal(judge({...base,text:'move forward',voices:[],clear:true,talking:false}).do,'show')
  assert.equal(judge({...base,text:'Nia, move forward',voices:[],clear:true,talking:false}).do,'send')
})
test('Stop goes through a line that only shares a small word with it, not through a line that says stop itself',()=>{
  const near='I found a small shell beside the water and I want to keep it on the shelf in my room.'
  assert.equal(judge({...base,text:'Stop it, stop it!',voices:[[0,9000]],said:near,near}).do,'send')
  const own='Stop it, Leo, that tickles!'
  assert.notEqual(judge({...base,text:'Stop it',voices:[[0,9000]],said:own,near:own}).do,'send')
})
test('a name written as belonging to somebody is a name alone',()=>{
  assert.equal(judge({...base,text:"Leo's",voices:[],said:'',near:''}).do,'join')
})
test('the line says plainly that a paused game does not listen',()=>{
  assert.deepEqual(openWords({state:'paused',ms:600}).map(String),['The game is paused, so nobody is listening.'])
  assert.equal(String(openWords({state:'on',talking:false})[0]),'Listening. Say a name first, then just talk.')
})
test('the same few words again and again are no order',()=>{
  const quiet={...base,voices:[],said:'',near:''}
  assert.equal(judge({...quiet,text:'Nia, orange, black, blue, orange, blue, blue, black, orange, orange,'}).do,'show')
  assert.equal(judge({...quiet,text:'Nia, come here, come here, come here!'}).do,'send')
})
test('a hopeless sentence is shown, a hopeless Stop still stops',()=>{
  const quiet={...base,voices:[],said:'',near:'',poor:true}
  assert.equal(judge({...quiet,text:'They are mad'}).do,'show')
  assert.equal(judge({...quiet,text:'Stop it'}).do,'send')
})
test('pulling out the headphones: his "own" words that a resident is just saying turn the careful rules on',()=>{
  const r=judge({...base,text:'I will walk over to the piano',near:'Sure, I will walk over to the piano and play something.',clear:true})
  assert.deepEqual([r.do,r.echo],['show',true])
})
test('short answers and a misheard stop stay visible beside a similar resident line',()=>{
  const line='Shall I sit down on the chair?'
  for(const [text,near] of [['Sit down.',line],['Hands up','Should I put my hands up?'],['Leo, stop!','Leo, stop it, that tickles!'],['Move forward a little.','Do you want me to move forward a little?']]){
    const r=judge({...base,text,said:near,near,lines:['I like the garden.',near],voices:[[1000,2600]],clear:false})
    assert.equal(r.do,'show');assert.equal(r.like,true)
  }
  assert.equal(judge({...base,text:line,said:line,near:line,lines:[line],voices:[[1000,2600]]}).do,'drop')
  const short=judge({...base,text:'Al right',near:'All right.',lines:['All right.'],voices:[[1000,2600]],clear:true})
  assert.deepEqual([short.do,short.echo],['show',false])
})
test('a different sentence over a resident line has the overlap reason without like',()=>{
  const line='Nia, look at this.'
  const r=judge({...base,text:'Leo, take two steps back and wave at me.',near:line,lines:[line],voices:[[1000,2600]],clear:false})
  assert.equal(r.do,'show')
  assert.equal(String(r.why),'You spoke while a resident was speaking.')
  assert.equal(r.like,undefined)
})
test('likeness follows difflib and stays quick on long speech',()=>{
  // SequenceMatcher(None,'they are mad','they are glad',False).ratio()
  assert.ok(Math.abs(likeness('they are mad','they are glad')-.88)<1e-9)
  const words='the wind is getting stronger so I will close the window before the rain comes in and then we cook something warm tonight'.split(' ')
  const said=Array.from({length:100},(_,i)=>words[(i*7)%words.length]).join(' '),text=Array.from({length:50},(_,i)=>words[(i*5)%words.length]).join(' ')
  likeness(text,said);const start=performance.now();for(let i=0;i<5;i++)likeness(text,said)
  assert.ok((performance.now()-start)/5<120)
})

test('A trailing explicit Stop cannot adopt the group mentioned inside a condition',()=>{
  const a=judge({names:base.names,text:'Stop when everyone claps. Stop!'})
  assert.equal(a.stop,true)
  assert.deepEqual(a.named,[])
})

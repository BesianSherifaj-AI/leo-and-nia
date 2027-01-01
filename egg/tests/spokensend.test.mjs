import test from 'node:test'
import assert from 'node:assert/strict'
import {createSpokenSend} from '../web/spokensend.js'

function setup(over={}){
  const page={to:'Nia',secret:false,busy:false,now:true,live:true,names:['Leo','Nia'],...over},sent=[],rows=[]
  const row=kind=>(...a)=>{rows.push([kind,...a])}
  const room={get live(){return page.live},get s(){return {minds:Object.fromEntries(page.names.map(n=>[n,{}]))}},send(...a){sent.push(a);return true}}
  const route=()=>JSON.stringify([1,1,'order',page.to||'',page.secret])
  const send=createSpokenSend({room:()=>room,line:{hold:row('hold'),refused:row('refused'),words:row('words')},route,target:()=>({to:page.to,secret:page.secret}),busy:()=>page.busy,sayNow:()=>page.now})
  const again=()=>{const last=rows.at(-1);send(last[1],{...last[3],retry:true})}
  return {page,sent,rows,route,send,again,went:()=>sent.map(a=>[a[1],a[2],a[3]])}
}

test('words keep the recipient and the private mark of the moment he spoke',()=>{
  const a=setup({secret:true}),mark=a.route();a.page.secret=false;a.page.to='Leo'
  a.send('sit down',{mark});assert.equal(a.sent.length,0);assert.deepEqual([a.rows[0][3].to,a.rows[0][3].secret],['Nia',true])
  a.again();assert.deepEqual(a.went(),[['Nia','sit down','Nia']])
  const b=setup(),open=b.route();b.page.secret=true;b.send('sit down',{mark:open});b.again();assert.deepEqual(b.went(),[['Nia','sit down','Nia']])
  const c=setup({to:undefined}),none=c.route();c.page.to='Leo';c.page.secret=true;c.send('sit down',{mark:none});c.again();assert.deepEqual(c.went(),[['Leo','sit down','Leo']])
})

test('a Stop always goes out, also when the private recipient has left',()=>{
  const a=setup({busy:true,now:false});a.send('Stop, stop!',{mark:'older'});assert.deepEqual(a.went(),[['Room','Stop, stop!','Nia']])
  const b=setup({secret:true,to:'Mia'});b.send('sit down');assert.equal(b.sent.length,0);assert.match(b.rows[0][2],/Choose a resident/)
  b.send('Stop!');assert.deepEqual(b.went(),[['Leo','Stop!','Leo'],['Nia','Stop!','Nia']])
})

test('private to everyone gives each one an own private message, or only those he names',()=>{
  const a=setup({secret:true,to:'everyone'});a.send('sit down');assert.deepEqual(a.went(),[['Leo','sit down','Leo'],['Nia','sit down','Nia']]);assert.notEqual(a.sent[0][4].ref,a.sent[1][4].ref)
  const b=setup({secret:true,to:'everyone'});b.send('Leo, sit down');assert.deepEqual(b.went(),[['Leo','Leo, sit down','Leo']])
})

test('Private to Leo sends nothing when the words are a genuine question to Nia, and still sends a description of her',()=>{
  for(const text of ['Nia can I tell you a secret?','Nia can I tell you a secret','Nia may I ask you something','Nia did he hurt you','Nia is Leo here?','Nia, can I tell you a secret?',
    'Nia is it safe to tell you my secret?','Nia is there anything I can do for you?','Nia is everyone ready?','Nia is it raining?']){
    const a=setup({secret:true,to:'Leo'});a.send(text)
    // Nothing went to the wire, and the one row shown is the refusal with its own fields.
    assert.equal(a.sent.length,0,text)
    assert.equal(a.rows.length,1,text)
    const [kind,words,notice]=a.rows[0]
    assert.deepEqual([kind,words],['refused',text])
    assert.equal(notice.english,'Not sent. Private is set to {to}, but you said {names}.',text)
    assert.deepEqual(notice.values,{to:'Leo',names:'Nia'},text)
  }
  // A description of Nia, also as a question about her, is one private send to Leo and nothing else.
  for(const text of ['Nia raised her hand. Look at her.','Nia can go first.','Nia is waiting. Go to her.','Nia has the ball?','Nia is my friend, right?',
    'Nia has Leo s ball?','Nia has Leo on the phone?','Nia has Leo with her?','Nia had Leo waiting?','Nia did Leo a favor?','Nia is waiting. Leo, Nia has the ball?']){
    const a=setup({secret:true,to:'Leo'});a.send(text)
    assert.deepEqual(a.went(),[['Leo',text,'Leo']],text)
    assert.ok(!a.rows.some(row=>row[0]==='refused'||row[0]==='hold'),text)
  }
  const own=setup({secret:true,to:'Nia'});own.send('Nia can I tell you a secret?')
  assert.deepEqual(own.went(),[['Nia','Nia can I tell you a secret?','Nia']])
  assert.ok(!own.rows.some(row=>row[0]==='refused'||row[0]==='hold'))
})

test('a private Stop with an order for somebody else goes to the world, which halts him; without a Stop nothing goes',()=>{
  const a=setup({secret:true});a.send('Leo, sit down');assert.equal(a.sent.length,0);assert.equal(a.rows[0][0],'refused')
  a.send('Leo, stop, sit down');assert.deepEqual(a.went(),[['Nia','Leo, stop, sit down','Nia']])
})

test('words of the open microphone wait when the recipient changed meanwhile, and doubtful ones are shown with the one he meant',()=>{
  const a=setup(),mark=a.route();a.page.to='Leo'
  a.send('come here',{live:true,mark});assert.equal(a.sent.length,0);assert.match(a.rows[0][2],/has changed/);a.again();assert.deepEqual(a.went(),[['Room','come here','Nia']])
  const b=setup();b.send('come here',{live:true,mark:b.route(),show:'You spoke while a resident was speaking.'})
  assert.equal(b.sent.length,0);assert.equal(b.rows[0][2],'You spoke while a resident was speaking.');assert.equal(b.rows[0][3].fade,45000)
  b.again();assert.deepEqual(b.went(),[['Room','come here','Nia']])
})

test('a doubtful Stop from the echo check waits for Send and an old private row cannot follow a reused name',()=>{
  const a=setup({secret:true})
  a.send('Stop',{live:true,show:'Possible echo.'})
  assert.equal(a.sent.length,0)
  assert.equal(a.rows[0][0],'hold')
  const mark=JSON.stringify([1,1,'order','Nia',true,'old-owner',5])
  a.send('sit down',{mark})
  a.again()
  assert.equal(a.sent.length,0)
  assert.match(a.rows.at(-1)[2],/recipient left/)
})

test('a private Stop reaches its original recipient even when the next sentence addresses someone else',()=>{
  const r=setup({secret:true})
  r.send('Nia, stop! Leo, jump.')
  assert.deepEqual(r.went(),[['Nia','Nia, stop! Leo, jump.','Nia']])
})

test('an uncertain conflicting address is refused before the wire, including after a held retry',()=>{
  for(const secret of [true,false]){
    const a=setup({to:'Leo',secret})
    a.send('Nia Forward',{unsure:true,live:true})
    assert.deepEqual(a.sent,[])
    assert.equal(a.rows.at(-1)[0],'refused')
    assert.match(String(a.rows.at(-1)[2]),secret?/Private is set to Leo/:/Check the recipient/)
    a.send('Nia, farewell.',{unsure:true,show:'Press Send.'})
    a.again()
    assert.equal(a.rows.at(-1)[0],'refused')
    assert.deepEqual(a.sent,[])
    a.send('Nia, stop, sit down.',{unsure:true})
    assert.deepEqual(a.went(),[[secret?'Leo':'Room','Nia, stop, sit down.','Leo']])
  }
  const b=setup({to:'Leo'})
  b.send('Nia, wave.'); b.send('Move forward.',{unsure:true})
  assert.deepEqual(b.went(),[['Room','Nia, wave.','Leo'],['Room','Move forward.','Leo']])
  assert.equal(b.sent[1][4].unsure,true)
})

test('A conditional sentence cannot follow an immediate Stop to a changed private group',()=>{
  const a=setup({secret:true,to:'everyone',busy:true}),mark=a.route()
  a.page.names.push('Rin')
  a.send('Nia, stop if Leo opens my private letter. Actually stop now.',{mark})
  assert.deepEqual(a.went(),[['Nia','Nia, stop','Nia']])
})

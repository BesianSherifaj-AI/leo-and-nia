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
  const a=setup({secret:true,to:'everyone'});a.send('sit down');assert.deepEqual(a.went(),[['Leo','sit down','Leo'],['Nia','sit down','Nia']]);assert.notEqual(a.sent[0][4].ref,a.sent[1][4].ref);assert.ok(a.sent.every(row=>row[4].group===true))
  {const one=setup({secret:true,to:'Leo'});one.send('Leo, sit down');assert.equal(one.sent[0][4].group,undefined)}
  const b=setup({secret:true,to:'everyone'});b.send('Leo, sit down');assert.deepEqual(b.went(),[['Leo','Leo, sit down','Leo']])
})

test('Private to Leo sends nothing when the words are a question to Nia or begin with her name and call nobody',()=>{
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
  // Words that begin with Nia's name and call nobody, questions the words do not decide and plain descriptions
  // alike, are not sent: one notice that says so and asks to check the recipient, and nothing on the wire.
  for(const text of ['Nia is the lamp on?','Nia is the lamp on','Nia is my hand cold?','Nia is my hand cold','Nia has Leo eaten?','Nia has Leo eaten',
    'Nia did Leo hurt you?','Nia did Leo hurt you','Nia raised her hand. Look at her.','Nia can go first.','Nia is waiting. Go to her.','Nia has the ball?',
    'Nia has Leo s ball?','Nia has Leo on the phone?','Nia did Leo a favor?','Nia is waiting. Go to her, Leo.']){
    const a=setup({secret:true,to:'Leo'});a.send(text)
    assert.equal(a.sent.length,0,text)
    assert.equal(a.rows.length,1,text)
    const [kind,words,notice]=a.rows[0]
    assert.deepEqual([kind,words],['refused',text])
    assert.equal(notice.english,'Not sent. Check the recipient of the next order.',text)
    assert.equal(String(notice),'Not sent. Check the recipient of the next order.',text)
    // With Leo called by name it is one private send to Leo and nothing else. One exception is older than this
    // guard and is kept: "Leo, Nia is the lamp on?" and "Leo, Nia has the ball?" are read as said to both, so the
    // notice names both and nothing is sent.
    for(const said of ['Leo, '+text,text.replace(/[.?]?$/,'. ')+'Leo, answer me.']){
      const b=setup({secret:true,to:'Leo'});b.send(said)
      if(/^Leo, Nia (?:is|has) the .*\?$/.test(said)){
        assert.equal(b.sent.length,0,said)
        assert.deepEqual([b.rows.length,b.rows[0][0],b.rows[0][2].english,b.rows[0][2].values],[1,'refused','Not sent. Private is set to {to}, but you said {names}.',{to:'Leo',names:'Leo, Nia'}],said)
        continue
      }
      assert.deepEqual(b.went(),[['Leo',said,'Leo']],said)
      assert.ok(!b.rows.some(row=>row[0]==='refused'||row[0]==='hold'),said)
    }
    // The same words in Nia's own box go to Nia.
    const own=setup({secret:true,to:'Nia'});own.send(text)
    // Except where they call Leo by name at the end (owner's decision of 1 January 2027): refused, naming Leo.
    if(/, Leo\.$/.test(text)){
      assert.equal(own.sent.length,0,text)
      assert.deepEqual([own.rows.length,own.rows[0][0],own.rows[0][2].values],[1,'refused',{to:'Nia',names:'Leo'}],text)
      continue
    }
    assert.deepEqual(own.went(),[['Nia',text,'Nia']],text)
  }
  // Nia's box, with Leo's name in front: the mirror case, and a later call to Nia sends it to Nia alone.
  for(const text of ['Leo is the lamp on?','Leo is waiting. Go to him.']){
    const a=setup({secret:true,to:'Nia'});a.send(text)
    assert.equal(a.sent.length,0,text)
    assert.deepEqual([a.rows.length,a.rows[0][0],a.rows[0][2].english],[1,'refused','Not sent. Check the recipient of the next order.'],text)
    const said=text.replace(/[.?]?$/,'. ')+'Nia, answer me.',b=setup({secret:true,to:'Nia'});b.send(said)
    assert.deepEqual(b.went(),[['Nia',said,'Nia']],said)
    const away=text.replace(/[.?]?$/,'. ')+'Leo, answer me.',c=setup({secret:true,to:'Nia'});c.send(away)
    assert.equal(c.sent.length,0,away)
    assert.equal(c.rows[0][2].english,'Not sent. Private is set to {to}, but you said {names}.',away)
  }
  // Controls: a mere mention and no name at all are sent.
  for(const text of ['Go to Nia.','Tell me about Nia.','Is the lamp on?']){
    const a=setup({secret:true,to:'Leo'});a.send(text)
    assert.deepEqual(a.went(),[['Leo',text,'Leo']],text)
  }
  const own=setup({secret:true,to:'Nia'});own.send('Nia can I tell you a secret?')
  assert.deepEqual(own.went(),[['Nia','Nia can I tell you a secret?','Nia']])
  assert.ok(!own.rows.some(row=>row[0]==='refused'||row[0]==='hold'))
})

test('characterization: Private to everyone is not guarded, each of those chosen gets the words in private',()=>{
  // The host chose everybody, so nobody unintended hears it. Recorded as it behaves, unchanged by the private guard.
  for(const [text,who] of [['Nia is the lamp on?',['Leo','Nia']],['Nia raised her hand. Look at her.',['Leo','Nia']],
    ['Nia can I tell you a secret?',['Nia']],['Nia is waiting. Leo, go to her.',['Leo']],['Everyone, come here.',['Leo','Nia']]]){
    const a=setup({secret:true,to:'everyone'});a.send(text)
    assert.deepEqual(a.went(),who.map(n=>[n,text,n]),text)
    assert.ok(!a.rows.some(row=>row[0]==='refused'||row[0]==='hold'),text)
  }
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

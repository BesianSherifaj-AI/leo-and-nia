import test from 'node:test'
import assert from 'node:assert/strict'
import {createWorld,enqueue,tick} from '../web/engine.js'
import {marksOn} from '../web/board.js'
import {unmade} from '../web/workFeedback.js'
import {call,initPhones} from '../web/messages.js'
import {createLife} from '../web/life.js'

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

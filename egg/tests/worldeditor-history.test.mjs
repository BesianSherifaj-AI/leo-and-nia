import test from 'node:test'
import assert from 'node:assert/strict'
import {placeCommand} from '../web/plans.js'
const command=(s,c)=>placeCommand(s,'You',{editor:'one',...c})
const state=()=>({people:{Leo:{away:true},Nia:{away:true}},forms:[{id:'f1',shape:'box',x:15,y:1,z:15,w:3,h:2,d:1,by:'Leo'},{id:'f2',shape:'box',x:25,y:1,z:25,w:2,h:2,d:2,by:'Nia'}],things:[]})
const draft=(before,after,label='wall')=>({op:'draft',editor:'one',before:{source:before},after:{source:after},label})
test('draft walls undo twice and redo once',()=>{
  const s=state(),a='wall 0 0 1 0 2 .16 oak',b=a+'\nwall 1 0 2 0 2 .16 oak'
  assert.ok(command(s,draft('',a)).ok);assert.ok(command(s,draft(a,b)).ok)
  let r=command(s,{op:'undo'});assert.equal(r.text,'Removed the draft wall');assert.equal(r.draft.source,a)
  r=command(s,{op:'undo'});assert.equal(r.draft.source,'')
  r=command(s,{op:'redo'});assert.equal(r.draft.source,a)
  assert.equal(s.forms.length,2)
})
test('world and draft edits share their actual order and preserve unrelated objects',()=>{
  const s=state()
  assert.ok(command(s,{op:'move',id:'f1',at:{x:16}}).ok)
  assert.ok(command(s,draft('','wall 0 0 1 0 2 .16 oak')).ok)
  assert.equal(command(s,{op:'undo'}).draft.source,'');assert.equal(s.forms[0].x,16)
  assert.match(command(s,{op:'undo'}).text,/^Undid: /);assert.equal(s.forms[0].x,15)
  assert.equal(s.forms[1].x,25)
  assert.ok(command(s,{op:'redo'}).ok);assert.ok(command(s,{op:'redo'}).draft)
})
test('empty history is a clear result',()=>{
  assert.equal(command(state(),{op:'undo'}).text,'Nothing to undo')
})

test('typing, opening and remove last are independent draft changes and a new edit clears redo',()=>{
  const s=state(),before={source:'first',name:'Old',x:'0'},typed={...before,source:'first\nbox'},opened={source:'wall 0 0 2 0 2 .16 oak',name:'Saved',x:'4'},removed={...opened,source:''}
  for(const [a,b,label] of [[before,typed,'text'],[typed,opened,'plan'],[opened,removed,'removal']])assert.ok(command(s,{op:'draft',editor:'one',before:a,after:b,label}).ok)
  assert.deepEqual(command(s,{op:'undo'}).draft,opened)
  assert.deepEqual(command(s,{op:'undo'}).draft,typed)
  assert.deepEqual(command(s,{op:'redo'}).draft,opened)
  assert.ok(command(s,{op:'draft',editor:'one',before:opened,after:{...opened,name:'New'},label:'change'}).ok)
  assert.equal(command(s,{op:'redo'}).text,'Nothing to redo')
})
test('a failed world undo retains its real reason and history',()=>{
  const s=state()
  assert.ok(command(s,{op:'move',id:'f1',at:{x:16}}).ok)
  s.forms[0].x=17
  const r=command(s,{op:'undo'})
  assert.equal(r.ok,false);assert.match(r.text,/changed since that edit/);assert.equal(s.forms[1].x,25)
  s.forms[0].x=16
  assert.match(command(s,{op:'undo'}).text,/^Undid: move f1/)
})

test('a world edit made after a draft is undone first; failed edits do not enter history',()=>{
  const s=state(),wall='wall 0 0 1 0 2 .16 oak'
  assert.ok(command(s,draft('',wall)).ok)
  assert.equal(command(s,{op:'move',id:'missing',at:{x:16}}).ok,false)
  assert.ok(command(s,{op:'move',id:'f1',at:{x:16}}).ok)
  assert.match(command(s,{op:'undo'}).text,/^Undid: move f1/)
  assert.equal(s.forms[0].x,15)
  assert.equal(command(s,{op:'undo'}).draft.source,'')
})
test('F5 consecutive keystrokes merge by field and edit session',()=>{
  const s=state(),fields={source:'',x:'0',z:'0'},a={...fields,source:'w'},b={...a,source:'wall'}
  const c={...b,x:'1'},d={...c,x:'12'},e={...d,z:'1'},f={...e,z:'13'},g={...f,z:'14'}
  for(const [before,after,field,edit] of [[fields,a,'source',1],[a,b,'source',1],[b,c,'x',2],[c,d,'x',2],[d,e,'z',3],[e,f,'z',3],[f,g,'z',4]])
    assert.ok(command(s,{op:'draft',label:field==='source'?'text':'change',before,after,field,edit}).ok)
  for(const expected of [f,d,b,fields])assert.deepEqual(command(s,{op:'undo'}).draft,expected)
  assert.equal(command(s,{op:'undo'}).ok,false)
  for(const expected of [b,d,f,g])assert.deepEqual(command(s,{op:'redo'}).draft,expected)
})
test('F5 only the newest 200 history entries can be undone',()=>{
  const s=state()
  assert.ok(command(s,{op:'move',id:'f1',at:{x:16}}).ok)
  for(let i=0;i<202;i++)assert.ok(command(s,draft(String(i),String(i+1))).ok)
  for(let i=201;i>=2;i--)assert.equal(command(s,{op:'undo'}).draft.source,String(i))
  assert.equal(command(s,{op:'undo'}).text,'Nothing to undo')
})
test('F5 the cap drops the oldest draft even when it belongs to another editor’s redo',()=>{
  const s=state(),record=(before,after)=>command(s,{...draft(before,after),editor:'two'})
  for(let i=0;i<200;i++)assert.ok(record(String(i),String(i+1)).ok)
  for(let i=199;i>=0;i--)assert.equal(command(s,{op:'undo',editor:'two'}).draft.source,String(i))
  assert.ok(command(s,draft('','new wall')).ok)
  for(let i=2;i<=200;i++)assert.equal(command(s,{op:'redo',editor:'two'}).draft.source,String(i))
  assert.equal(command(s,{op:'redo',editor:'two'}).text,'Nothing to redo')
})

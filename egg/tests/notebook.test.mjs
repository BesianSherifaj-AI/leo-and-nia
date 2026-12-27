// A notebook belongs to one resident. Search only what that resident wrote.
import test from 'node:test'
import assert from 'node:assert/strict'
import {recallNotes} from '../web/mind.js'
import {scene} from '../web/agent.js'
import {attention} from '../web/attention.js'
import {createWorld,tick} from '../web/engine.js'
import {createLife} from '../web/life.js'

const entries=Object.freeze([
  'Monday. I left the brass bell in the field.',
  'Tuesday. I returned the brass bell to the library.',
  'Wednesday. I want to paint the south wall.',
  'I measured my desk.',
  'I heard a shower outside.',
  'I planted rosemary by the door.',
  'I sat down.'
])
const priv=Object.freeze({private:true,text:'Where is the brass bell?',book:entries})

test('an older recollection and its correction stay in order alongside current notes',()=>{
  const result=recallNotes(priv,48000)
  assert.deepEqual(result,[entries[0],entries[1],entries[5],entries[6]])
  assert.equal(entries.length,7)
  assert.deepEqual(Object.keys(priv),['private','text','book'])
})

test('only private, sufficiently large contexts search beyond the usual window',()=>{
  for(const c of [{...priv,private:false},{...priv,private:undefined},{...priv,text:''},{...priv,text:'Gingerbread?'},{...priv,book:entries.slice(0,4)}]){
    assert.strictEqual(recallNotes(c,48000),c.book)
  }
  assert.strictEqual(recallNotes(priv,4096),entries)
  assert.strictEqual(recallNotes({private:true},48000),undefined)
})

test('one resident’s scene cannot search the other resident’s private words',()=>{
  const s=createWorld(),before=structuredClone(s.minds.Nia.working)
  s.minds.Leo.book=entries.map((text,at)=>({text,at}))
  s.minds.Nia.book=[{text:'The brass bell is a private surprise for Leo.',at:0}]
  const c={...scene(s,'Leo',attention(s,'Leo')),text:priv.text,private:true}
  assert.deepEqual(c.book,entries)
  assert.ok(!recallNotes(c,48000).join(' ').includes('surprise'))
  assert.deepEqual(s.minds.Nia.working,before)
  assert.equal(s.minds.Leo.book.length,7)
})

test('search is Unicode-aware and can use a previous failure or an ongoing goal',()=>{
  const book=['Das Räderwerk steckt fest.',...entries]
  for(const context of [{feedback:'RÄDERWERK'},{goal:'Ra\u0308derwerk'}]){
    const result=recallNotes({book,private:true,...context},48000)
    assert.equal(result.length,4)
    assert.equal(result[0],book[0])
  }
})

test('provably stale location and holding notes are hidden without changing the notebook',()=>{
  const book=['You hold the red apple in your right hand.','You are standing outside by the old oak.','I built a blue bridge.']
  const result=recallNotes({book,where:'You are standing inside the Egg. It is Monday. Your hands are empty.'},48000)
  assert.deepEqual(result,['I built a blue bridge.'])
  assert.deepEqual(book,['You hold the red apple in your right hand.','You are standing outside by the old oak.','I built a blue bridge.'])
})

test('both private request paths use the selected notes without a caption or a public transcript',async()=>{
  const s=createWorld(),seen=[],clips=[]
  s.settings={auto:false,manner:'ask'}
  s.minds.Leo.book=entries.map((text,at)=>({text,at}))
  const life=createLife(s,{ready:()=>true,demo:()=>false,engaged:()=>false,changed(){},
    model:()=>({ready:true,sees:false,room:48000}),speak:row=>clips.push(row),
    brain:async(kind,c)=>{
      seen.push({kind,c})
      return c.private?{mode:'pass',say:'The library.'}:{mode:'pass',say:''}
    }})
  for(const [kind,channel] of [['converse','Leo'],['hear','Leo'],['converse','Room']]){
    life[kind]('Leo',channel,priv.text)
    for(let k=0;k<10;k++){tick(s,.05);life.step();await null;await null}
  }
  assert.deepEqual(seen.map(t=>t.kind),['reply','hear','reply'])
  for(const {c} of seen.slice(0,2))assert.deepEqual(c.book,recallNotes(priv,48000))
  assert.deepEqual(seen[2].c.book.slice(-4),entries.slice(-4))
  assert.deepEqual(s.chat.map(t=>t.channel),['Leo','Leo'])
  assert.ok(!clips.length&&!s.caption)
  assert.equal(s.minds.Leo.book.length,7)
})

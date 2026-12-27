import test from 'node:test'
import assert from 'node:assert/strict'
import {createLiveMic,reduceLiveMic,isEchoMatch} from '../web/livemic.js'

const route={recipient:'Nia',private:false}

function enabled(delayMs=3000,initialRoute=route){
  const state=createLiveMic({delayMs,route:initialRoute})
  return reduceLiveMic(state,{type:'enable'}).state
}

function start(state,now=0,activeRoute=route){
  return reduceLiveMic(state,{type:'speech-start',now,route:activeRoute})
}

function finish(state,segment,text,options={}){
  return reduceLiveMic(state,{
    type:'final',segment,text,route:options.route??route,now:options.now??0,
    endedAt:options.endedAt,composer:options.composer??'',maxLength:options.maxLength,
    selectionStart:options.selectionStart,selectionEnd:options.selectionEnd,
    selectionDirection:options.selectionDirection,captions:options.captions
  })
}

test('confirmed speech is required and partial text is only a preview',()=>{
  let state=enabled()
  const ignored=reduceLiveMic(state,{type:'partial',segment:{id:1,generation:0},text:'noise'})
  assert.equal(ignored.ignored,true)
  assert.equal(ignored.preview,'')
  const opened=start(state)
  state=opened.state
  const partial=reduceLiveMic(state,{type:'partial',segment:opened.segment,text:'hello ther'})
  assert.equal(partial.preview,'hello ther')
  assert.equal(partial.previewPartial,true)
  assert.equal(partial.state.segments[0].done,false)
  assert.equal(state.segments[0].partial,'')
})

test('final words append to the current composer and preserve the cursor and selection',()=>{
  const opened=start(enabled())
  const final=finish(opened.state,opened.segment,'hello world',{
    composer:'typed words',endedAt:1000,now:1100,selectionStart:2,selectionEnd:7,selectionDirection:'backward'
  })
  assert.equal(final.value,'typed words hello world')
  assert.equal(final.selectionStart,2)
  assert.equal(final.selectionEnd,7)
  assert.equal(final.selectionDirection,'backward')
  assert.equal(final.changed,true)
  assert.equal(final.state.pending.deadline,4000)
  assert.equal(final.preview,'')
})

test('typing and edits during recognition remain intact when the final arrives',()=>{
  const opened=start(enabled())
  const edited='I changed the middle while speaking'
  const final=finish(opened.state,opened.segment,'keep this',{
    composer:edited,endedAt:500,selectionStart:4,selectionEnd:10
  })
  assert.equal(final.value,'I changed the middle while speaking keep this')
  assert.equal(final.selectionStart,4)
  assert.equal(final.selectionEnd,10)
})

test('recipient and private-route changes invalidate the acoustic segment and countdown',()=>{
  let state=enabled()
  const opened=start(state)
  state=opened.state
  const pending=finish(state,opened.segment,'send to Nia',{composer:'',endedAt:10}).state
  assert.ok(pending.pending)
  const changed=reduceLiveMic(pending,{type:'route-change',route:{recipient:'Leo',private:false}})
  assert.equal(changed.invalidated,true)
  assert.equal(changed.state.pending,null)
  assert.equal(changed.state.segments.length,0)
  const stale=finish(changed.state,opened.segment,'wrong recipient',{composer:''})
  assert.equal(stale.ignored,true)
  assert.equal(stale.value,undefined)

  const newSpeech=start(changed.state,20,{recipient:'Leo',private:false})
  const privateChange=reduceLiveMic(newSpeech.state,{type:'route-change',route:{recipient:'Leo',private:true}})
  assert.equal(privateChange.invalidated,true)
  assert.equal(privateChange.state.segments.length,0)
})

test('back-to-back speech preserves order and gates send until slow recognition settles',()=>{
  let state=enabled()
  const first=start(state,0)
  const second=start(first.state,450)
  const fastSecond=finish(second.state,second.segment,'Second sentence',{
    composer:'typed',endedAt:1200,now:2000
  })
  assert.equal(fastSecond.value,'typed')
  assert.equal(fastSecond.preview,'Second sentence')
  assert.equal(fastSecond.state.pending,null)
  const slowFirst=finish(fastSecond.state,first.segment,'First sentence',{
    composer:'typed after both started',endedAt:800,now:2300,
    selectionStart:5,selectionEnd:5
  })
  assert.equal(slowFirst.value,'typed after both started First sentence Second sentence')
  assert.equal(slowFirst.selectionStart,5)
  assert.equal(slowFirst.selectionEnd,5)
  assert.equal(slowFirst.state.segments.length,0)
  assert.equal(slowFirst.state.pending.deadline,4200)
  const early=reduceLiveMic(slowFirst.state,{type:'settle',now:4199,focused:false,route})
  assert.equal(early.send,false)
  assert.equal(early.remainingMs,1)
  const due=reduceLiveMic(early.state,{type:'settle',now:4200,focused:false,route})
  assert.equal(due.send,true)
  const again=reduceLiveMic(due.state,{type:'settle',now:9000,focused:false,route})
  assert.equal(again.send,false)
})

test('a later echo or empty recognizer result does not erase a real pending countdown',()=>{
  let state=enabled()
  const first=start(state)
  const real=finish(first.state,first.segment,'user words',{composer:'',endedAt:100})
  assert.equal(real.value,'user words')
  const echoSegment=start(real.state,200)
  const echo=finish(echoSegment.state,echoSegment.segment,'resident words',{
    composer:'user words',endedAt:400,captions:'Resident words'
  })
  assert.equal(echo.droppedEcho,true)
  assert.equal(echo.value,'user words')
  assert.equal(echo.state.pending.deadline,3100)
  assert.equal(echo.state.segments.length,0)
})

test('caption matching drops resident speech with punctuation and case changes',()=>{
  assert.equal(isEchoMatch('Hello, Nia!',"hello nia"),true)
  assert.equal(isEchoMatch('a short phrase','Resident said a short phrase just now'),true)
  assert.equal(isEchoMatch('I want to interrupt','resident is speaking'),false)
  assert.equal(isEchoMatch('你好朋友','大家好，今天我说你好朋友。'),true)
  assert.equal(isEchoMatch('मीरा','यह मेरा है'),false)
  const opened=start(enabled())
  const partial=reduceLiveMic(opened.state,{
    type:'partial',segment:opened.segment,text:'Hello, Nia!',captions:'hello nia'
  })
  assert.equal(partial.droppedEcho,true)
  assert.equal(partial.preview,'')
})

test('a focused composer at expiry keeps the text and cancels automatic send',()=>{
  const opened=start(enabled())
  const final=finish(opened.state,opened.segment,'keep draft',{composer:'',endedAt:100})
  const due=reduceLiveMic(final.state,{type:'settle',now:3100,focused:true,route})
  assert.equal(due.send,false)
  assert.equal(due.reason,'focused')
  assert.equal(due.state.pending,null)
  assert.equal(reduceLiveMic(due.state,{type:'settle',now:5000,focused:false,route}).send,false)
})

test('a recognizer result slower than the silence window can settle immediately when unfocused',()=>{
  const opened=start(enabled())
  const final=finish(opened.state,opened.segment,'late result',{composer:'',endedAt:100,now:5000})
  const settled=reduceLiveMic(final.state,{type:'settle',now:5000,focused:false,route})
  assert.equal(settled.send,true)
})

test('composer limits preserve typed text and flag incomplete speech without arming send',()=>{
  const opened=start(enabled())
  const final=finish(opened.state,opened.segment,'words that do not fit',{
    composer:'typed',maxLength:13,endedAt:100
  })
  assert.equal(final.value,'typed words t')
  assert.equal(final.full,true)
  assert.equal(final.state.pending,null)
  assert.equal(reduceLiveMic(final.state,{type:'settle',now:5000,focused:false,route}).send,false)
  const zeroRoom=finish(opened.state,opened.segment,'x',{composer:'typed',maxLength:5})
  assert.equal(zeroRoom.value,'typed')
  assert.equal(zeroRoom.full,true)
})

test('never and bounded delay settings behave predictably',()=>{
  assert.equal(createLiveMic({delayMs:'never'}).delayMs,null)
  assert.equal(createLiveMic({delayMs:100}).delayMs,1000)
  assert.equal(createLiveMic({delayMs:20000}).delayMs,10000)
  const opened=start(enabled('never'))
  const final=finish(opened.state,opened.segment,'no auto send',{composer:'',endedAt:0})
  assert.equal(final.state.pending,null)
  assert.equal(reduceLiveMic(final.state,{type:'settle',now:50000,focused:false,route}).send,false)
})

test('Escape, explicit send, hide, disconnect and restart clear all pending work',()=>{
  for(const type of ['escape','explicit-send','hidden','disconnect','restart']){
    const opened=start(enabled())
    const final=finish(opened.state,opened.segment,'draft',{composer:'',endedAt:0})
    const stopped=reduceLiveMic(final.state,{type,route})
    assert.equal(stopped.state.pending,null,type)
    assert.equal(stopped.state.segments.length,0,type)
    assert.equal(stopped.state.generation,final.state.generation+1,type)
    assert.equal(reduceLiveMic(stopped.state,{type:'settle',now:9000,focused:false,route}).send,false,type)
  }
})

test('hidden state invalidates slow results and a disabled switch rejects speech',()=>{
  const opened=start(enabled())
  const hidden=reduceLiveMic(opened.state,{type:'hidden',route})
  const late=finish(hidden.state,opened.segment,'hidden result',{composer:''})
  assert.equal(late.ignored,true)
  const disabled=reduceLiveMic(hidden.state,{type:'disable'})
  assert.equal(start(disabled.state).reason,'disabled')
})

test('the delayed-recognition queue has a hard bound',()=>{
  let state=enabled()
  for(let i=0;i<32;i++)state=start(state,i).state
  const overflow=start(state,33)
  assert.equal(overflow.ignored,true)
  assert.equal(overflow.reason,'segment-queue-full')
  assert.equal(overflow.state.segments.length,32)
})

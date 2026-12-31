// Reuse only the in-memory document and connection setup of gui-mind.
// Its test cases are never registered. The real app and its handlers run.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {connect} from '../web/remote.js?relay'

const setup=new URL('./gui-mind.test.mjs?document',import.meta.url)
const source=readFileSync(setup,'utf8')
const end=source.indexOf("\ntest('")
assert.ok(end>0)
const hook=registerHooks({load(url,context,next){
  if(url!==setup.href)return next(url,context)
  return {format:'module',shortCircuit:true,source:source.slice(0,end)+
    '\nexport {app,room,$,sent,callbacks,tick,submit,mic,api,tab}'}
}})
const {app,room,$,sent,callbacks,tick,submit,mic,api,tab}=await import(setup.href)
hook.deregister()

async function local(){
  room.h.settings.manner='order'
  room.api=api
  if(!app.status()?.ready)await app.switchMind({provider:'local',id:'local-ticket'})
  await tick()
  assert.equal(app.status().provider,'local')
  $('say').value=''
  app.draft('Nia')
  assert.equal($('private').checked,true)
}

test('Stop everyone wins over a Send still waiting for the Mind status check',async()=>{
  await local()
  room.h.settings.manner='ask'
  const check=Promise.withResolvers(),before=sent.length
  const draft=$('say').value='Will you go to the telescope?'
  room.api=path=>{assert.equal(path,'status');return check.promise}
  const sending=submit()
  assert.equal($('send').getAttribute('aria-busy'),'true')
  $('toolbarStop').click()
  assert.deepEqual(sent.slice(before),[['stop','everyone']])
  check.resolve(app.status())
  await sending
  room.api=api
  assert.deepEqual({sent:sent.slice(before),draft:$('say').value},{sent:[['stop','everyone']],draft},
    'A private request goes to Nia after Stop everyone and disappears from the draft box.')
})

// Check the complete wire sequence. Opening and listening both reserve the
// speaker. Writing releases it, and the final off must not renew it.
const openingToWriting=[['speaking',true],['speaking',false]]
const listeningToWriting=[['speaking',true],...openingToWriting]
function finishPrivate(words,mark){
  const existing=new Set($('spoken').querySelectorAll('section'))
  mic.done(words,{},mark)
  mic.state('off')
  // Several cases dictate the same words. An older Send button cannot
  // establish that this recording survived and kept its private recipient.
  const added=[...$('spoken').querySelectorAll('section')].filter(row=>!existing.has(row))
  assert.equal(added.length,1)
  const [row]=added
  assert.equal(row.querySelector('.spoken-text').textContent,words)
  assert.match(row.querySelector('.spoken-detail').textContent,/Nia.*private/)
  assert.ok(row.querySelectorAll('button').some(b=>b.dataset.enLabel==='Send'))
}

test('typing during transcription keeps the new private draft for review',async()=>{
  await local()
  const before=sent.length
  app.prefs.sayNow=true
  const mark=mic.mark()
  mic.state('opening');mic.state('on');mic.state('writing')
  const draft=$('say').value='Still editing this private instruction'
  $('say').dispatch('input',{})
  finishPrivate('Walk forward.',mark)
  assert.deepEqual(sent.slice(before),listeningToWriting)
  assert.deepEqual([$('say').value,$('to').value,$('private').checked],[draft,'Nia',true])
})

test('Save now waits for confirmation before claiming the world was saved',async t=>{
  tab('settings').click()
  const buttons=new Map([...$('panel').querySelectorAll('button')].map(b=>[b.textContent,b]))
  const attempt=t.mock.method(room,'send',()=>false)
  $('toast').textContent=''
  buttons.get('Save now').click()
  assert.deepEqual(attempt.mock.calls.at(-1).arguments,['save'])
  assert.notEqual($('toast').textContent,'Saved.',
    'Settings reports Saved even when the save command never left the studio.')
})

test('a failed Save and close gives the host the controls back',async t=>{
  let socket
  t.mock.method(globalThis,'setInterval',()=>1)
  t.mock.method(globalThis,'clearInterval',()=>{})
  t.mock.method(globalThis,'fetch',async path=>{
    assert.equal(path,'/api/connect')
    return {json:async()=>({role:'host',url:'fixture'})}
  })
  const old=globalThis.WebSocket
  globalThis.WebSocket=class{
    constructor(){socket=this}
    close(){}
  }
  const link=connect('',{...callbacks,ready:undefined,studio:undefined,feed:'D'})
  t.after(()=>{link.dispose();globalThis.WebSocket=old})
  await tick()
  socket.onmessage({data:JSON.stringify({full:true,engineId:'fixture',snap:{time:0}})})
  assert.ok(link.live&&$('cover').classList.contains('off'))
  $('quit').click()
  assert.deepEqual(sent.at(-1),['quit'])
  assert.match($('coverText').textContent,/Saving/)
  // worker.doors.quit keeps the room open and sends a host-only error.
  socket.onmessage({data:JSON.stringify({error:'Could not write the save.'})})
  socket.onmessage({data:JSON.stringify({error:'The save failed, so the room stays open.'})})
  socket.onmessage({data:JSON.stringify({host:{saved:'Save failed'}})})
  await tick()
  assert.ok($('cover').classList.contains('off'),
    'Save and close failed. The full-screen Saving message still covers Stop, the draft and the retry controls.')
})

test('the save warning stays outside the panels through other notices and clears on success',()=>{
  const saveError='This world cannot be saved right now. The disk is full.'
  callbacks.change('host',{saved:'Save failed',saveError})
  callbacks.note('A different notice')
  callbacks.change('host',{load:{open:0}})
  const warning=$('saveWarning')
  assert.ok(warning&&!warning.hidden&&warning.parentElement===document.body)
  assert.equal(warning.textContent,saveError)
  callbacks.change('host',{saved:'Saved',saveError:''})
  assert.ok(warning.hidden)
})

test('Settings keeps the save failure detail until confirmed',async()=>{
  tab('chat').click()
  tab('settings').click()
  Object.assign(room.h,{saveError:'This world cannot be saved right now. Keep the studio open. Disk is full.',saved:'Save failed'})
  callbacks.change('host',room.h)
  await tick()
  assert.match($('panel').textContent,/Disk is full/)
  Object.assign(room.h,{saveError:'',saved:'Saved'})
  callbacks.change('host',room.h)
  await tick()
  assert.doesNotMatch($('panel').textContent,/Disk is full/)
})

test('individual Stop holds delayed speech and Ask for review',async()=>{
  await local()
  app.select('Nia')
  await tick()
  const stop=new Map([...$('panel').querySelectorAll('button')].map(b=>[b.textContent,b])).get('Stop')
  const before=sent.length
  room.h.settings.manner='ask'
  const check=Promise.withResolvers()
  $('say').value='Will you move?'
  room.api=()=>check.promise
  const pending=submit()
  stop.click()
  check.resolve(app.status())
  await pending
  room.api=api
  assert.equal($('say').value,'Will you move?')
  room.h.settings.manner='order'
  $('say').value=''
  app.prefs.sayNow=true
  const mark=mic.mark()
  mic.state('opening');mic.state('writing')
  stop.click()
  finishPrivate('Walk forward.',mark)
  assert.equal($('say').value,'')
  assert.deepEqual(sent.slice(before),[['stop','Nia'],...openingToWriting,['stop','Nia']])
})

test('the warning has its own grid row and localized messages',()=>{
  const css=readFileSync(new URL('../web/studio.css',import.meta.url),'utf8')
  assert.match(css,/#saveWarning\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/)
  assert.doesNotMatch(css,/#saveWarning\s*\{[^}]*position:\s*(?:fixed|absolute)/)
  const en=JSON.parse(readFileSync(new URL('../web/lang/en.json',import.meta.url)))
  for(const key of ['Loaded','The save failed, so the room stays open.','This world cannot be saved right now. Keep the studio open. {reason}'])
    assert.equal(en[key],key)
})

test('Phone keeps a separate save alert through unrelated notices',async t=>{
  const url=new URL('../web/phonepage.js?alert',import.meta.url).href
  const stubs={
    './phonepanel.js':'export const mountPhone=()=>({notice(){},update(){}}),sendPhone=()=>false',
    './remote.js':'export const connect=(key,c)=>{globalThis.phoneEvents=c;return {}}'
  }
  const hooks=registerHooks({resolve(name,ctx,next){
    const stub=ctx.parentURL===url&&stubs[name]
    return stub?{url:'data:text/javascript,'+encodeURIComponent(stub),shortCircuit:true}:next(name,ctx)
  }})
  const hash=location.hash
  t.after(()=>{hooks.deregister();location.hash=hash;delete globalThis.phoneEvents})
  location.hash='#fixture'
  const html=readFileSync(new URL('../web/phone.html',import.meta.url),'utf8')
  for(const [,tag,id] of html.matchAll(/<(\w+)[^>]* id="([^"]+)"/g)){
    const node=document.createElement(tag);node.id=id;document.body.append(node)
  }
  await import(url)
  phoneEvents.change('host',{saveError:'This world cannot be saved right now. Keep the studio open. Disk is full.'})
  phoneEvents.note('Mail')
  phoneEvents.change('host',{load:{}})
  const alert=$('phoneSaveWarning')
  assert.ok(alert&&!alert.hidden)
  assert.match(alert.textContent,/Disk is full/)
  phoneEvents.change('host',{saveError:''})
  assert.ok(alert.hidden)
  // A separate phone receives only fixed save states from the P feed.
  phoneEvents.change('host',{saved:'Save failed'})
  assert.equal(alert.hidden,false)
  assert.match(alert.textContent,/Save failed/)
  assert.doesNotMatch(alert.textContent,/Disk is full/)
  phoneEvents.change('host',{saved:'Saving…'})
  assert.equal(alert.hidden,false)
  phoneEvents.change('host',{saved:'Saved'})
  assert.ok(alert.hidden)
})

test('a spoken draft cannot overtake a newer quick command',async()=>{
  await local()
  tab('chat').click()
  await tick()
  $('say').value='Ready.'
  await submit()
  const before=sent.length
  app.prefs.sayNow=true
  const mark=mic.mark()
  mic.state('opening');mic.state('writing')
  $('panel').querySelector('[data-command="Stop"]').click()
  finishPrivate('Walk to the door.',mark)
  // The dedicated Stop is immediate and needs no model decision.
  assert.deepEqual(sent.slice(before),[...openingToWriting,['stop','Nia']])
  assert.equal($('say').value,'')
})

test('a Stop in the other window holds unfinished dictation for review',async()=>{
  await local()
  $('say').value='Ready.'
  await submit()
  const before=sent.length
  app.prefs.sayNow=true
  const mark=mic.mark()
  mic.state('opening');mic.state('on');mic.state('writing')
  room.h.stops={Nia:7}
  callbacks.change('host',room.h)
  await tick()
  finishPrivate('Walk to the door.',mark)
  assert.deepEqual(sent.slice(before),listeningToWriting)
  assert.equal($('say').value,'')
})

test('the studio attaches Ask and Order to the actual chat packet',async()=>{
  await local()
  for(const mode of ['ask','order']){
    room.h.settings.manner=mode
    $('say').value='Walk forward.'
    await submit()
    assert.deepEqual(sent.at(-1).slice(0,5),['chat','Nia','Walk forward.','Nia',mode])
  }
})

test('Do this now carries the displayed age and cancels a pending private recording',async()=>{
  await local()
  $('say').value='Ready.'
  await submit()
  room.h.minds.Nia.tasks=[{id:'j5',given:12,from:'You',text:'Garden',status:'waiting',must:true}]
  app.select('Nia')
  await tick()
  const before=sent.length
  app.prefs.sayNow=true
  const mark=mic.mark()
  mic.state('opening');mic.state('writing')
  const button=[...$('panel').querySelectorAll('button')].find(b=>b.title==='Do this now')
  button.click()
  finishPrivate('Walk to the door.',mark)
  assert.deepEqual(sent.slice(before),[...openingToWriting,['task','Nia','now','j5',12]])
  assert.equal($('say').value,'')
})

test('a delayed private Ask stays in the box after a change of recipient and Stop',async()=>{
  await local()
  room.h.settings.manner='ask'
  const check=Promise.withResolvers(),before=sent.length
  const text=$('say').value='Would you check the courtyard?'
  room.api=path=>{assert.equal(path,'status');return check.promise}
  try{
    const pending=submit()
    assert.equal($('send').getAttribute('aria-busy'),'true')
    $('to').value='Leo';$('to').onchange()
    $('toolbarStop').click()
    check.resolve(app.status())
    await pending
    assert.deepEqual(sent.slice(before),[['stop','everyone']])
    assert.deepEqual([$('say').value,$('to').value,$('private').checked],[text,'Leo',true])
  }finally{room.api=api}
})

test('a menu gives the keyboard back to the button that opened it',async()=>{
  $('door').getBoundingClientRect=()=>({left:0,bottom:0});$('door').isConnected=true;globalThis.innerHeight??=800
  $('door').focus();$('door').click()
  const items=[...$('menu').querySelectorAll('button')]
  assert.ok(items.length);items[0].focus()
  assert.equal(document.activeElement,items[0])
  items[0].click()
  assert.equal($('menu').hidden,true)
  assert.equal(document.activeElement,$('door'))
})

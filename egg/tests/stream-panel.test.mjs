// The Stream panel in every language: its status lines, its answers to a test message and the
// names of the on-air screens and themes come from the dictionary, not from English in the code.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {publicView} from '../web/public-view.js'
import {screens,themes} from '../web/studiowire.js'

const web=new URL('../web/',import.meta.url)
const read=file=>readFileSync(new URL(file,web),'utf8')
const english=JSON.parse(read('lang/en.json'))
const cap=word=>word[0].toUpperCase()+word.slice(1)
const panel=()=>{
  const source=read('panels.js'),from=source.indexOf('make.stream=c=>{'),to=source.indexOf('// ---------- Everything else')
  assert.ok(from>0&&to>from)
  return source.slice(from,to)
}

test('the on-air screens and themes have their names in the dictionary of every language',()=>{
  const names=[...screens,...themes].map(cap)
  for(const file of readdirSync(new URL('lang/',web)).filter(name=>name.endsWith('.json'))){
    const words=JSON.parse(read('lang/'+file))
    for(const name of names){
      assert.equal(typeof words[name],'string',file+': '+name)
      // German says “Live” for a live broadcast: the same word, read by hand.
      if(file!=='en.json'&&!(file==='de.json'&&name==='Live'))assert.notEqual(words[name],name,file+': '+name+' is still English')
    }
  }
  // The button on the top bar names the screen that is on air with the same word.
  assert.match(read('app.js'),/screen:msg\(cap\(program\)\)/)
})

test('no sentence of the Stream panel is written in English past the dictionary',()=>{
  // What is left after the dictionary calls are taken out must not read like a sentence.
  const words=String.raw`'(?:[^'\\]|\\.)*'`
  const rest=panel().replace(new RegExp(String.raw`msg\(\s*(?:\{one:${words},other:${words}\}|${words})`,'g'),'msg(')
  const found=[...rest.matchAll(/'((?:[^'\\]|\\.)*)'/g)].map(match=>match[1]).filter(value=>/[A-Za-z]{3,} [a-z]{2,}/.test(value))
  // The name a test message is sent under goes to the server and is not shown as a label.
  assert.deepEqual(found,['Test viewer '])
})

test('the thoughts switch says what it does: thoughts stay in Director and never reach viewers',()=>{
  const body=panel(),live=read('live.js')
  assert.ok(!body.includes('Show their thoughts'))
  assert.match(body,/msg\('Show longer thoughts in Director'\),\(\)=>!!S\(\)\.thoughts/)
  assert.match(body,/msg\('The stream never shows thoughts, because they can touch on private talks'\)/)
  assert.doesNotMatch(live,/\.thought\b/)
  const secret='Orchid778',doing={kind:'draw',title:secret,thought:secret,ask:secret}
  assert.deepEqual(publicView('A',{snap:{minds:{Leo:{thought:secret,doing}}}}).snap.minds.Leo,{doing:{kind:'draw'}})
})

test('the lines of the Stream panel are in the English dictionary, the window count with one and many',()=>{
  const body=panel()
  for(const key of ['No stream window is connected yet.','Read only. No password or login is used.','Connecting to {channel}…','Lost the connection. Trying again…',
    'Reading {channel}. Chatting in the last 10 minutes: {active}. Requests: {requests}. Blocked: {blocked}.','Too soon after the last one from the same viewer.',
    'The filter stopped that message.','Vote counted.','Added to the requests.','That is not a command, so nothing happens.']){
    assert.equal(typeof english[key],'string',key)
    assert.ok(body.includes("msg('"+key+"'"),'the panel uses: '+key)
  }
  assert.deepEqual(english['{count} stream windows are connected.'],{one:'{count} stream window is connected.',other:'{count} stream windows are connected.'})
  assert.match(body,/msg\(on\?'Disconnect':'Connect'\)/)
  assert.equal(typeof english.Connect,'string');assert.equal(typeof english.Disconnect,'string')
})

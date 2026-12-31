import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {test} from 'node:test'
import {barCrowded,fitBar,fitFrom,fitSteps} from '../web/topfit.js'

const web=new URL('../web/',import.meta.url)
const read=name=>readFile(new URL(name,web),'utf8')
const codes='en sq de it es fr pt nl pl ro el tr ru uk ar hi id vi zh-Hans ja ko'.split(' ')

// A bar whose words need `words` pixels in a window of `room`; every step frees the pixels of `saves`.
// What does not fit moves its last part to a second line, 40 px lower.
function bar(words,room,saves){
  const on=new Set()
  const need=()=>words-fitSteps.reduce((sum,name,i)=>sum+(on.has('fit-'+name)?saves[i]:0),0)
  const part=low=>({offsetHeight:32,get offsetTop(){return low()?46:6}})
  return {on,classList:{toggle:(name,state)=>state?on.add(name):on.delete(name)},clientWidth:room,get scrollWidth(){return this.clientWidth},
    children:[part(()=>false),{offsetHeight:0,offsetTop:0},{offsetHeight:20,offsetTop:12},part(function(){return need()>this.room}.bind({get room(){return room}}))],resize:width=>{room=width}}
}
const fit=b=>fitBar(b,()=>barCrowded(b))

test('the top bar gives up words one step at a time and only as many as it must',()=>{
  const saves=[80,70,50,40,120,90,60,45]
  const wide=bar(1300,1366,saves)
  assert.equal(fit(wide),0)
  assert.equal(wide.on.size,0)
  const tight=bar(1500,1366,saves)
  assert.equal(fit(tight),2)
  assert.deepEqual([...tight.on],['fit-pace','fit-door'])
  const narrow=bar(1500,1280,saves)
  assert.equal(fit(narrow),4)
  assert.deepEqual([...narrow.on],['fit-pace','fit-door','fit-phone','fit-keys'])
  // A wider window gives the words back.
  narrow.resize(1600)
  assert.equal(fit(narrow),0)
  assert.equal(narrow.on.size,0)
  // Nothing helps: the bar takes its second line and keeps every word.
  const hopeless=bar(5000,1100,saves)
  assert.equal(fit(hopeless),0)
  assert.equal(hopeless.on.size,0)
})

test('a bar that cannot wrap is crowded when it is wider than the window',()=>{
  const part={offsetHeight:32,offsetTop:6}
  assert.equal(barCrowded({children:[part,part],scrollWidth:1366,clientWidth:1366}),false)
  assert.equal(barCrowded({children:[part,part],scrollWidth:1500,clientWidth:1366}),true)
  assert.equal(barCrowded({children:[],scrollWidth:0,clientWidth:0}),false)
})

test('every step has its rule, keeps the button and leaves narrower windows alone',async()=>{
  const [css,app,phone]=await Promise.all(['studio.css','app.js','phonepanel.js'].map(read))
  const rules=css.slice(css.indexOf('body #top.fit-pace'),css.indexOf('#panel form.try'))
  for(const name of fitSteps)assert.match(rules,new RegExp('#top\\.fit-'+name+' '),name)
  // Only the Ctrl K hint and the product name are taken away. Words of buttons are hidden, not removed.
  assert.deepEqual([...rules.matchAll(/([^{}]+)\{display:none\}/g)].map(([,selector])=>selector.trim()),['body #top.fit-keys #find kbd,body #top.fit-brand #brand'])
  assert.match(rules,/#output:not\(\[data-linked=true\]\) span/)
  assert.match(app,/watchBar\(\$\('top'\)\)/)
  assert.match(phone,/'bare phone-open'/)
  assert.match(phone,/open\.append\(localize\(el\('span'\),msg\('Phone'\)\)\)/)
  assert.equal(fitFrom,1091)
})

test('the test field of the Stream panel holds two words and its explanation stands above it',async()=>{
  const panels=await read('panels.js'),css=await read('studio.css')
  assert.match(panels,/const test=h\('input',\{placeholder:msg\('Test message'\)/)
  assert.match(panels,/tryHint=note\(msg\('Try a viewer message, like !draw a fox'\)\)/)
  assert.match(panels,/queue,tryHint,trying\)/)
  assert.match(css,/#panel form\.try>input\{min-width:min\(100%,13\.5em\)\}/)
  // Counted roughly: the field is at least 13.5 em wide at 12.5 px, less its padding.
  const glyph=char=>/\p{Mark}/u.test(char)?0:/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(char)?13:/\s/u.test(char)?3.5:/[ilI.,’'ıİ]/u.test(char)?3.5:7.5
  for(const code of codes){
    const data=JSON.parse(await read(`lang/${code}.json`)),text=data['Test message']
    const width=[...text].reduce((sum,char)=>sum+glyph(char),0)
    assert.ok(width<=148,`${code}: “${text}” needs about ${Math.round(width)} px`)
    assert.ok(data['Try a viewer message, like !draw a fox'].includes('!draw a fox'),code)
  }
})

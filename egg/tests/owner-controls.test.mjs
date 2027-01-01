// What the owner sets in the Studio and the Director has to hold, and the controls have to show the truth.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile,readdir} from 'node:fs/promises'
import {loadStudio} from './fixtures/hud-studio.mjs'
import {publicView} from '../web/public-view.js'
import {createWorld} from '../web/engine.js'
import {god,skySettings} from '../web/god.js'
import {createPanels} from '../web/panels.js'
import {controls} from '../web/ui.js'
import {stepWeather} from '../web/world/weather-cycle.js'
import {sheet} from '../web/apps/table.js'
import {languages,setLanguage} from '../web/lang.js'
import {makeDocument} from './screen-dom.mjs'

test('a saved layout, the finished tour and the open section survive the next visit',async()=>{
  const first=await loadStudio({toured:false})
  assert.match(first.$('guide').textContent,/Meet the residents/)
  first.app.prefs.subpages={world:'Land'}
  first.$('guide').querySelector('[data-en-label=Skip]').click()
  first.$('layouts').click()
  const form=first.root.querySelector('.studio-box').querySelector('form')
  form.querySelector('input').value='Mine'
  form.onsubmit({preventDefault(){}})
  const next=await loadStudio({toured:false,...first.stored()})
  assert.equal(next.$('guide').textContent,'','the tour does not start again')
  assert.deepEqual(next.app.prefs.layouts?.map(l=>l.name),['Mine'])
  assert.equal(next.app.prefs.subpages?.world,'Land')
  next.$('layouts').click()
  assert.equal(next.root.querySelector('.saved-layouts').querySelector('button').textContent,'Mine')
  // Only the fields of a layout are kept, never anything else.
  assert.deepEqual(publicView('preferences',{layouts:[{name:'Mine',panel:'chat',crew:true,side:false,view:'Orbit',follow:null,draft:'PRIVATE'}],toured:'PRIVATE',subpages:{world:{text:'PRIVATE'}}}),
    {layouts:[{name:'Mine',panel:'chat',crew:true,side:false,view:'Orbit',follow:null}],subpages:{}})
})

// The World panel of the Studio and the Director over the real world, with the real rule for the sky.
async function worldPanel(t){
  const before=Object.getOwnPropertyDescriptor(globalThis,'document')
  t.after(()=>{if(before)Object.defineProperty(globalThis,'document',before);else delete globalThis.document})
  Object.defineProperty(globalThis,'document',{configurable:true,writable:true,value:makeDocument('<body></body>')})
  const s=createWorld(),updates=[],noop=()=>{}
  s.time=10
  const host=god(s,{act:noop,resume:noop,tell:noop,task:noop,speaking:noop,pause:noop,step:noop,hasOrders:()=>false,cancel:noop,clearEyes:noop})
  const room={s,h:{settings:{}},send:(kind,a)=>{if(kind==='sky')host.sky(a)}}
  document.body.append(...createPanels({room}).make.world({...controls(updates),onOpen:noop,onClose:noop}))
  const refresh=()=>{for(const run of updates)run()}
  const group=name=>document.querySelectorAll('.group').find(g=>g.children[0]?.getAttribute('data-en-label')===name)
  refresh()
  return {s,refresh,group,now:()=>{const {weather,stay}=skySettings(s.sky,s.time);return {weather,stay}}}
}

test('“Keep it until I change it” shows what the sky really does and changes it',async t=>{
  const {s,refresh,group,now}=await worldPanel(t)
  const keep=group('Weather').querySelector('input'),chip=i=>group('Weather').querySelectorAll('button')[i]
  const shows=why=>{refresh();assert.equal(keep.checked,now().stay,why)}
  const set=on=>{keep.checked=on;keep.onchange();delete keep.touched}
  s.sky.weather='rain';s.sky.until=s.time+240
  shows('rain of a viewer lasts four minutes')
  set(true)
  assert.deepEqual(now(),{weather:'rain',stay:true},'switched on, this rain stays')
  set(false)
  assert.deepEqual(now(),{weather:'rain',stay:false});shows('switched off')
  s.time=s.sky.until+1;stepWeather(s)
  assert.equal(now().weather,'clear');shows('the timed weather is over')
  chip(2).click()
  assert.deepEqual(now(),{weather:'snow',stay:false},'his choice off holds for the next weather')
  set(true);chip(1).click()
  assert.deepEqual(now(),{weather:'rain',stay:true});shows('kept rain')
})

test('weather he picks without touching the switch still stays',async t=>{
  const {refresh,group,now}=await worldPanel(t)
  group('Weather').querySelectorAll('button')[1].click();refresh()
  assert.deepEqual(now(),{weather:'rain',stay:true})
  assert.equal(group('Weather').querySelector('input').checked,true)
})

test('the Tables app skips blanks and words in a range and reads a percent sign',()=>{
  const first=(...rows)=>sheet(rows.map(r=>r.join('\t')).join('\n')).grid[0].at(-1)
  assert.equal(first(['10','=AVG(A1:A3)'],[''],['20']),15)
  assert.equal(first(['5','=MIN(A1:A2)'],['']),5)
  assert.equal(first(['-5','=MAX(A1:A2)'],['']),-5)
  assert.equal(first(['Price','=SUM(A1:A3)'],['10'],['2.5']),12.5)
  assert.equal(first(['# name','=SUM(A1:A2)'],['10']),10)
  assert.equal(first(['','=SUM(A1:A2)'],['']),0)
  assert.equal(first(['','=AVG(A1:A2)'],['']),'#DIV','nothing to average')
  // A broken formula inside the range is still shown, and a single word in a sum is still an error.
  assert.equal(first(['=1/0','=SUM(A1:A2)'],['1']),'#ERROR')
  assert.equal(first(['word','=A1+1']),'#VALUE')
  for(const [formula,value] of [['=50%',.5],['=200*12.5%',25],['=100/50%',200],['=A1%',.1],['=A1*(1+20%)',12],['=SUM(A1:A1)%+1',1.1],['=-50%',-.5],
    ['=10%3',1],['=A1%4',2],['=7 % A1',7]])
    assert.equal(first(['10',formula]),value,formula)
})

test('no translation has a question mark where a letter belongs',async()=>{
  const dir=new URL('../web/lang/',import.meta.url),lost=[],marks=v=>v.split('?').length
  // A real question in Dutch for words that are none in English.
  const questions=new Set(['nl.json What to show'])
  for(const file of await readdir(dir))for(const [key,value] of Object.entries(JSON.parse(await readFile(new URL(file,dir),'utf8'))))
    for(const words of typeof value==='string'?[value]:Object.values(value))
      if(marks(words)>marks(key)&&!questions.has(file+' '+key)||/\p{L}\?\p{L}/u.test(words))lost.push(`${file} ${key}: ${words}`)
  assert.deepEqual(lost,[])
})

test('the weather and light buttons speak the chosen language',async t=>{
  const fetch=globalThis.fetch,dir=new URL('../web/lang/',import.meta.url)
  t.after(async()=>{await setLanguage('en',{save:false});globalThis.fetch=fetch})
  globalThis.fetch=async url=>({ok:true,json:async()=>JSON.parse(await readFile(url,'utf8'))})
  const {group,refresh}=await worldPanel(t),words=name=>group(name).querySelectorAll('button').map(b=>b.textContent)
  assert.deepEqual([...words('Weather'),...words('Lights in the Egg')],['Clear sky','Rain','Snow','Fireflies','Aurora','Day','Cozy','Party','Ocean','Sunset','Stars'])
  assert.equal(await setLanguage('de',{save:false}),true);refresh()
  assert.deepEqual(words('Weather'),['Klarer Himmel','Regen','Schnee','Glühwürmchen','Polarlicht'])
  assert.deepEqual(words('Lights in the Egg'),['Tag','Gemütlich','Feier','Ozean','Sonnenuntergang','Sterne'])
  for(const file of await readdir(dir)){
    const data=JSON.parse(await readFile(new URL(file,dir),'utf8'))
    for(const key of ['Clear sky','Rain','Snow','Fireflies','Aurora','Cozy','Party','Stars'])assert.ok(file==='en.json'||data[key]&&data[key]!==key,file+' '+key)
  }
})

test('every language of the Studio can be chosen as the language he speaks',async t=>{
  const before=Object.getOwnPropertyDescriptor(globalThis,'document')
  t.after(()=>{if(before)Object.defineProperty(globalThis,'document',before);else delete globalThis.document})
  Object.defineProperty(globalThis,'document',{configurable:true,writable:true,value:makeDocument('<body></body>')})
  const app={room:{s:{},h:{settings:{}},send(){},live:false},prefs:{quality:'mid',tags:true},keep(){},quality(){},openGraphics(){},openVoices(){},hudNames:()=>false}
  document.body.append(...createPanels(app).make.settings(controls([])))
  const offered=document.querySelectorAll('select').map(n=>n.children.map(o=>o.value)).find(all=>all.includes('sq')&&all.includes(''))
  assert.deepEqual(languages.map(l=>l.code==='zh-Hans'?'zh':l.code).filter(code=>!offered.includes(code)),[])
  const select=document.querySelectorAll('select').find(n=>['','nl'].every(code=>n.children.some(o=>o.value===code)))
  select.value='nl';select.onchange()
  assert.equal(app.room.speech,'nl')
})

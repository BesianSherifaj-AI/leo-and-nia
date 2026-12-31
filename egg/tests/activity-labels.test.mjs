import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {test} from 'node:test'
import {activityKeys,activityLabels,activityText,drawingText} from '../web/activitylabels.js'
import {isMessage,setLanguage,t} from '../web/lang.js'
import {catalog,drawingStatus} from '../web/agenda.js'

const web=new URL('../web/',import.meta.url)
const read=name=>readFile(new URL(name,web),'utf8')
const codes='sq de it es fr pt nl pl ro el tr ru uk ar hi id vi zh-Hans ja ko'.split(' ')
const keyOf=label=>activityKeys[label]||label

test('every fixed activity name of the simulation is a known label',async()=>{
  const life=await read('life.js')
  const names=new Set(Object.values(catalog).map(entry=>entry.label))
  // The states between activities, as life.label writes them.
  const state=life.match(/\n    label\(n\)\{.*\n/)[0]
  for(const [,name] of state.matchAll(/'([A-Z][^']*)'/g))names.add(name)
  // The choices of a chat vote.
  const pool=life.match(/const pool=(\[\[.*?\]\])\n/)[1]
  for(const [,name] of pool.matchAll(/,'([^']+)'\]/g))names.add(name)
  // What life.label takes from drawingStatus while somebody draws. A wait for a person is a sentence of its own.
  const agenda=await read('agenda.js'),drawing=agenda.match(/export function drawingStatus[\s\S]*?\n\}/)[0]
  assert.match(state,/drawingStatus\(s,n,a\)/)
  for(const [,name] of drawing.matchAll(/'([A-Z][a-z]+ [^']*[a-z])'/g))names.add(name)
  for(const [,name] of agenda.matchAll(/drawPhase='([A-Z][^']*[a-z])'/g))names.add(name)
  assert.equal(drawingStatus({people:{Leo:{}}},'Leo',{finished:true}),'Finishing the drawing')
  assert.ok(names.size>50)
  assert.deepEqual([...names].filter(name=>!activityLabels.includes(name)),[])
  for(const name of ['Drawing','Play the piano','Listening to you','Free','Tic-tac-toe match'])assert.ok(names.has(name),name)
})

test('every activity label has its own words in all 21 languages',async()=>{
  const english=JSON.parse(await read('lang/en.json'))
  for(const label of [...activityLabels,'{activity} for {request}'])assert.ok(Object.hasOwn(english,keyOf(label)),label)
  for(const code of codes){
    const data=JSON.parse(await read(`lang/${code}.json`))
    for(const label of activityLabels){
      const value=data[keyOf(label)]
      assert.ok(typeof value==='string'&&value.trim(),`${code}: ${label}`)
      assert.ok(!/[()]/.test(value),`${code}: ${label} carries the note of its key`)
    }
    const used=new Map()
    for(const label of activityLabels.slice(0,39)){
      const value=data[keyOf(label)]
      assert.ok(!used.has(value),`${code}: ${label} and ${used.get(value)} read the same`)
      used.set(value,label)
    }
    assert.match(data['{activity} for {request}'],/\{activity\}/)
    assert.match(data['{activity} for {request}'],/\{request\}/)
  }
})

test('a label is shown in the chosen language and free text is left alone',async()=>{
  const originalFetch=globalThis.fetch
  globalThis.fetch=async url=>({ok:true,json:async()=>JSON.parse(await readFile(url,'utf8'))})
  try{
    assert.equal(String(activityText('Drawing')),'Drawing')
    assert.equal(String(activityText('Building')),'Building')
    assert.equal(String(activityText('Following')),'Following')
    assert.equal(activityText('paint the fence blue'),'paint the fence blue')
    assert.equal(activityText(undefined),undefined)
    const drawing=activityText('Drawing'),building=activityText('Building'),piano=activityText('Play the piano')
    assert.ok(isMessage(drawing)&&isMessage(building))
    assert.equal(await setLanguage('de',{save:false}),true)
    assert.equal(String(drawing),'Zeichnen')
    assert.equal(String(building),'Bauen')
    assert.equal(String(drawingText('Drawing')),'Zeichnen')
    assert.equal(String(drawingText('Waiting for the board')),'Wartet auf die Tafel')
    assert.equal(String(drawingText('Waiting for Nia')),'Warte auf Nia')
    assert.equal(String(piano),'Klavier spielen')
    assert.equal(String(activityText('Following')),'Folgt jemandem')
    assert.equal(t('{activity} for {request}',{activity:activityText('Question'),request:'mira'}),'Frage für mira')
    assert.equal(await setLanguage('sq',{save:false}),true)
    assert.equal(String(drawing),'Duke vizatuar')
    assert.notEqual(String(activityText('Following')),t('Following'))
    await setLanguage('en',{save:false})
    assert.equal(String(building),'Building')
  }finally{globalThis.fetch=originalFetch}
})

test('the screens that show an activity pass it through the dictionary',async()=>{
  const [app,live,panels,control]=await Promise.all(['app.js','live.js','panels.js','control-app.js'].map(read))
  assert.match(app,/activityText\(m\.label\)/);assert.match(app,/drawingText\(m\.label\)/)
  assert.match(control,/activityText\(mindState\.label\)/);assert.match(control,/drawingText\(mindState\.label\)/)
  assert.match(live,/activityText\(m\.label\)/)
  assert.match(live,/activityText\(o\.label\)/)
  assert.match(live,/activityText\(r\.label\)/)
  assert.match(panels,/h\('option',\{value:k\},activityText\(v\.label\)\)/)
  assert.match(panels,/activityText\(catalog\[r\.kind\]\?\.label\|\|'Question'\)/)
  for(const source of [live,panels])assert.doesNotMatch(source,/' for '\+r\.user/)
})

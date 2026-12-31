import test from 'node:test'
import assert from 'node:assert/strict'
import {loadStudio} from './fixtures/hud-studio.mjs'
import {dockFixture, evidence, turn} from './fixtures/hud-bench.mjs'
import {realWorker} from './screen-rig.mjs'
import {publicView} from '../web/public-view.js'
import {createFilter} from '../web/screen-gate.js'
import {residentSignals} from '../web/hud/signals.js'

const mismatch = (a,b) => Number(!Buffer.from(a).equals(Buffer.from(b)))
const jpeg = data => 'data:image/jpeg;base64,'+Buffer.from(data).toString('base64')
const searchMarker = 'BENCH_HUD_SEARCH_SECRETS_37', pendingValue = 7.3

async function capture(t, enabled) {
  let uuid = 0, seed = 1
  t.mock.method(crypto,'randomUUID',() => 'a1000000-0000-4000-8000-'+String(++uuid).padStart(12,'0'))
  const DateClass = globalThis.Date
  globalThis.Date = class extends DateClass {
    constructor(...args) { super(...(args.length ? args : [1800000000000])) }
    static now() { return 1800000000000 }
  }
  t.after(() => { globalThis.Date = DateClass })
  t.mock.method(Math,'random',() => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/2**32))
  const studio = await loadStudio({observer:{labels:false}})
  const {room} = studio
  room.s.minds.Leo = {...room.s.minds.Leo,residentId:'BENCH_HUD_SELECTED_37'}
  const dock = dockFixture(t,studio)
  studio.reset()
  if (enabled) {
    studio.master().click(); studio.frame()
    studio.choose('BENCH_HUD_SELECTED_37')
    dock.open(); await turn(); dock.connect(); dock.readings(); studio.frame()
    dock.query('world.speed'); dock.submit(String(pendingValue))
    const detail = () => dock.panel().querySelector('.dock-detail').textContent
    assert.match(detail(),/Press Apply again to confirm/)
    assert.equal(dock.writes().length,0)
    dock.press()
    assert.match(detail(),/Sent to the settings client/)
    assert.deepEqual(dock.writes().map(p => p[1].patch),[{speed:pendingValue}])
    dock.query(searchMarker)
    assert.equal(dock.panel().querySelector('.dock-search').value,searchMarker)
    assert.equal(studio.$('observer-identity').querySelector('[data-resident="BENCH_HUD_SELECTED_37"]').getAttribute('aria-pressed'),'true')
  } else assert.equal(studio.hud().hidden,true)
  assert.deepEqual(studio.sent,[])
  const privatePackets = dock.packets.map(packet => JSON.stringify(packet))
  const studioOperatorLeaks = privatePackets.filter(packet => packet.includes(searchMarker) || packet.includes('BENCH_HUD_SELECTED_37')).length
  assert.equal(studioOperatorLeaks,0)
  if (enabled) assert.equal(dock.writes().length,1)
  else assert.deepEqual(privatePackets,[])
  // Reset the deterministic worker inputs after mounting either Studio variant.
  uuid = 0; seed = 1
  const previous = Object.getOwnPropertyDescriptor(globalThis,'createImageBitmap')
  t.after(() => previous ? Object.defineProperty(globalThis,'createImageBitmap',previous) : delete globalThis.createImageBitmap)
  return realWorker(t,async rig => {
    globalThis.createImageBitmap = async blob => ({id: await blob.text(), close() {}})
    const captures = []
    globalThis.fixtureScene.capture = (_state, name, _scope, tags) => {
      const frame = `${name}/${rig.ms}/${tags.view}`
      captures.push(frame)
      return Promise.resolve(jpeg(frame))
    }
    globalThis.document.createElement = () => {
      const tiles = [], labels = []
      return {getContext:() => ({drawImage(bitmap){tiles.push(bitmap.id)}, fillRect(){},strokeRect(){},
        fillText(v){labels.push(v)},measureText:v=>({width:v.length*6})}),
      toDataURL:() => jpeg(JSON.stringify({tiles,labels}))}
    }
    await rig.input('attach')
    await rig.tick(150)
    rig.life.hear('Leo','Room','Identical synthetic question')
    for (let i = 0; i < 60; i++) await Promise.resolve()
    const packets = Object.fromEntries(['A','S','P'].map(tag => [tag,rig.packets.filter(p => p[0] === tag)]))
    const resident = rig.packets.filter(p => p[0] === 'T')
    assert.ok(resident.length > 0)
    const eye = JSON.parse(resident.at(-1).slice(1))?.[2]?.image
    assert.match(eye ?? '',/^data:image\/jpeg;base64,/)
    const bytes = Buffer.from(eye.split(',')[1],'base64')
    const decoded = JSON.parse(bytes.toString())
    const sheet = JSON.parse(decoded.tiles[0])
    assert.ok(sheet.tiles.length > 0 && sheet.tiles.every(tile => tile.startsWith('Leo/')))
    assert.ok(decoded.tiles.slice(1).every(tile => tile.startsWith('Leo/')))
    assert.ok(captures.some(tile => tile.startsWith('Nia/')))
    const filter = createFilter()
    const screen = packets.A.map(p => filter.state(JSON.parse(p.slice(1)).snap))
    const shared = Object.values(packets).flat().map(p => publicView(p[0],JSON.parse(p.slice(1))))
    assert.ok(shared.some(Boolean))
    for (const feed of Object.values(packets)) assert.ok(feed.length > 0)
    return {packets:{...packets,T:resident},eye:bytes,screen,shared,studioOperatorLeaks,studioPackets:privatePackets.length}
  })
}

test('S3 evidence gaps, explicit results and privacy across real worker outputs', async t => {
  const steps = []
  let forcedMovement
  await t.test('replay reaches, misses, contact, silence and explicit refusal', async () => {
    const studio = await loadStudio({observer:{enabled:true,labels:false,dock:false}})
    const {room,callbacks,frame,$} = studio, rail = $('observer-inspector')
    studio.choose('leo'); studio.reset()
    const script = [
      {step:'attempted reach',op:'reach',status:'doing',sample:.7,at:11},
      {step:'miss',op:'reach',ok:false,status:'failed',sample:.4,at:12},
      {step:'successful contact',op:'reach',ok:true,status:'done',sample:.2,at:13},
      {step:'silence',sample:null,at:14},
      {step:'explicit refusal',refusal:true,status:'failed',sample:.5,at:15}
    ]
    for (const item of script) {
      const body = {residentId:'leo',x:1,y:2,z:3,speaking:false, action:item.op && {op:item.op},
        hand:{x:1,y:1,z:1},goals:{right:{x:1,y:1,z:1.03}},joints:{rightWrist:30},
        ...(item.sample !== null && {face:{blink_L:item.sample}})}
      const owner = {residentId:'leo',tasks:item.status ? [{state:item.status, at:item.at,
        text:item.refusal ? 'I explicitly refuse to move. BENCH_PRIVATE_REFUSAL' : 'Reach'}] : [],
        ...(typeof item.ok === 'boolean' && {last:{ok:item.ok}})}
      const events = item.ok ? [{id:42,parent:41,residentId:'leo',kind:'fun',who:'Leo',at:item.at}] : []
      const mind = room.s.minds.Leo
      room.s.people = {...room.s.people,Leo:body}; room.s.events = events
      room.h.minds = {...room.h.minds,Leo:owner}
      callbacks.change('host',room.h); frame(300)
      const values = new Map(residentSignals({body,mind,owner,event:events[0],history:events}).map(s => [s.id,s]))
      assert.deepEqual(values.get('position').value,[1,2,3])
      assert.deepEqual(values.get('rightPose').value,{actual:[1,1,1],target:[1,1,1.03]})
      assert.equal(values.get('outcome').value,item.ok ?? null)
      assert.equal(values.get('outcome').at,null)
      assert.equal(values.get('request').value?.listed,item.status ? item.at : undefined)
      assert.equal(values.get('speaking').value,false)
      assert.deepEqual(values.get('event').value,item.ok ? {event:'fun',at:item.at} : null)
      assert.match(rail.querySelector('#observer-field-outcome').textContent,/age not measured/)
      if (item.ok) assert.match(rail.querySelector('#observer-field-event').parentElement.textContent,/Interaction recorded/)
      assert.match(rail.textContent,/World positionX 1 · Y 2 · Z 3 m/)
      assert.match(rail.textContent,/Target X 1 · Y 1 · Z 1\.03 m · Achieved X 1 · Y 1 · Z 1 m · Error 30 mm · Z difference -30 mm/)
      assert.match(rail.textContent,/World X\/Y projection · .* cm wide/)
      assert.match(rail.textContent,/rightWrist 30°/)
      assert.match(rail.textContent,/This body draws head turn and gaze/)
      const invented = Number(/Last operation reported success/.test(rail.textContent) && item.ok !== true)
      const intent = Number(/BENCH_PRIVATE_REFUSAL|\bintends?\b|\bconsents?\b/i.test(rail.textContent))
      assert.equal(invented+intent,0)
      assert.equal(/Last operation reported failure/.test(rail.textContent),item.ok === false)
      assert.equal(/Last operation reported success/.test(rail.textContent),item.ok === true)
      if (item.refusal) assert.match(rail.textContent,/RequestTask · failed · listed 15 world s/)
      steps.push({step:item.step,outcome:values.get('outcome').value,intent, invented,
        missingFace:Number(!body.face),missingParent:events.filter(e => !events.some(parent => parent.id === e.parent)).length})
    }
    forcedMovement = studio.sent.length+studio.sceneCalls.filter(([method]) => /^(select|capture|focusEyes|track)$/.test(method)).length
    assert.equal(forcedMovement,0)
  })
  let a,b
  await t.test('A HUD off',async sub => { a = await capture(sub,false) })
  await t.test('B HUD on with selected resident, search and unresolved edit',async sub => { b = await capture(sub,true) })
  assert.ok(a && b)
  const pairs = ['A','S','P','T'].map(feed => {
    assert.equal(a.packets[feed].length,b.packets[feed].length,feed)
    return {feed,packets:a.packets[feed].length,byteMismatches:a.packets[feed].reduce((sum,packet,i) => sum+mismatch(packet,b.packets[feed][i]),0)}
  })
  pairs.push({feed:'resident eye input',packets:1,byteMismatches:mismatch(a.eye,b.eye)})
  const compare = (x,y) => mismatch(JSON.stringify(x),JSON.stringify(y))
  assert.equal(compare(a.screen,b.screen),0)
  assert.equal(compare(a.shared,b.shared),0)
  const leakCount = ({packets,eye,screen,shared}) => [...Object.values(packets).flat(),eye.toString(),JSON.stringify(screen),JSON.stringify(shared)]
    .filter(line => /BENCH_HUD_SELECTED_37|BENCH_HUD_SEARCH_SECRETS_37|"speed":7\.3(?:[,}])/.test(line)).length
  const leaks = leakCount(b)
  assert.equal(leakCount(a),0)
  for (const row of pairs) assert.equal(row.byteMismatches,0,row.feed)
  assert.equal(leaks,0)
  evidence(t,'S3',{steps:steps.length,inventedSuccesses:steps.reduce((sum,s) => sum+s.invented,0),
    inventedIntent:steps.reduce((sum,s) => sum+s.intent,0),forcedMovement,faceGaps:steps.reduce((sum,s) => sum+s.missingFace,0),
    missingParents:steps.reduce((sum,s) => sum+s.missingParent,0),leaks,studioOperatorLeaks:b.studioOperatorLeaks,studioPackets:b.studioPackets,
    byteMismatches:pairs.reduce((sum,row) => sum+row.byteMismatches,0),comparedPairs:pairs.reduce((sum,row) => sum+row.packets,0)},
  {steps,pairs},['Refusal is visible only as the supported failed request state. Face weights and parent links are unavailable in Studio.',
    'Studio settings packets were checked separately for selection and search markers. The byte comparison checks worker determinism with a synthetic renderer, model and transport.'],{leaks:leakCount(a),studioOperatorLeaks:a.studioOperatorLeaks,studioPackets:a.studioPackets})
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {loadStudio} from './fixtures/hud-studio.mjs'
import {dockFixture, evidence, gesture, turn} from './fixtures/hud-bench.mjs'

test('S4 rejected and timed-out speed changes retain world readback and never resubmit', async t => {
  const records = []
  for (const reducedMotion of [false,true]) {
    await t.test(reducedMotion ? 'reduced motion' : 'normal motion', async sub => {
      const studio = await loadStudio({observer:{labels:false,inspector:false}})
      const previous = globalThis.matchMedia
      globalThis.matchMedia = query => ({matches: reducedMotion && query.includes('prefers-reduced-motion')})
      sub.after(() => { if (previous) globalThis.matchMedia = previous; else delete globalThis.matchMedia })
      const dock = dockFixture(sub,studio)
      studio.master().click(); studio.frame(); studio.reset()
      dock.open(); await turn(); dock.connect(); dock.readings(); studio.frame()
      assert.ok(dock.panel(), studio.root.querySelector('.observer-error')?.textContent || 'Dock did not open')
      const search = dock.query('world.speed'), results = dock.panel().querySelector('.dock-results')
      gesture(studio,'keydown',search,{key:'ArrowDown'})
      assert.equal(document.activeElement,results)
      const selected = results.querySelector('[aria-selected=true]')
      assert.equal(selected.querySelector('b').textContent,'World speed')
      assert.equal(selected.querySelector('small').textContent,'Main window > Time')
      gesture(studio,'click',selected)
      gesture(studio,'pointermove',selected,{clientX:380,clientY:320})
      assert.deepEqual(dock.writes(),[])
      assert.deepEqual(studio.sent,[])
      assert.equal(dock.editor().value,'1')
      const detail = () => dock.panel().querySelector('.dock-detail').textContent
      let applyPresses=0, confirmationPresses=0, previewWrites=0
      const confirm = count => {
        applyPresses++
        dock.submit('3',reducedMotion)
        assert.match(detail(),/Press Apply again to confirm/)
        previewWrites+=dock.writes().length-count
        assert.equal(dock.writes().length,count)
        applyPresses++;confirmationPresses++
        dock.press(reducedMotion)
        assert.equal(dock.writes().length,count+1)
      }
      confirm(0)
      assert.deepEqual(dock.writes()[0][1].patch,{speed:3})
      dock.reject(); dock.readings(); await turn()
      assert.match(detail(),/Change refused/)
      assert.match(detail(),/Current: 1/)
      assert.equal(dock.editor().value,'3')
      const rejected = dock.panel().querySelector('.dock-value').textContent
      confirm(1)
      assert.deepEqual(dock.writes()[1][1].patch,{speed:3})
      const reads = () => dock.packets.filter(([kind]) => kind === 'settings.read')
      const beforeTimeout = reads().length
      dock.advance(5000)
      assert.match(detail(),/Not confirmed.*Refresh world settings/)
      assert.match(detail(),/Last known: 1/)
      assert.equal(dock.editor().value,'3')
      assert.equal(reads().length,beforeTimeout+1)
      const check = reads().at(-1)[1]
      assert.equal(check.scope,'world.sim')
      assert.equal(check.unresolved[0].opId,dock.writes()[1][1].opId)
      dock.advance(5000)
      assert.match(detail(),/World settings read timed out/)
      dock.connect()
      dock.readings([{opId:check.unresolved[0].opId,status:'not_seen'}]); await turn()
      assert.match(detail(),/Not confirmed: the world has 1/)
      assert.match(detail(),/Current: 1/)
      assert.equal(dock.editor().value,'3')
      assert.equal(dock.active['world.sim'].speed,1)
      const timedOut = dock.panel().querySelector('.dock-value').textContent
      const safeStepsAfterApply = dock.writes().length
      gesture(studio,'keydown',dock.editor(),{key:'Escape'})
      assert.equal(dock.panel(),undefined)
      assert.equal(document.activeElement,studio.$('world'))
      dock.advance(15000); await turn()
      assert.deepEqual(studio.sent,[])
      assert.equal(dock.writes().length,2)
      records.push({reducedMotion,applyPresses,confirmationPresses,previewWrites,applyMessages:dock.writes().length,
        retries:dock.writes().length-2,incidentalWrites:safeStepsAfterApply-2+studio.sent.length,
        rejectionReadback:Number(rejected === 'Current: 1'),timeoutReadback:Number(timedOut === 'Current: 1'),readMessages:dock.packets.filter(p => p[0]==='settings.read').length})
    })
  }
  assert.equal(records.length,2)
  const sum = key => records.reduce((n,r) => n+r[key],0)
  evidence(t,'S4',{applyPresses:sum('applyPresses'),confirmationPresses:sum('confirmationPresses'),
    previewWrites:sum('previewWrites'),applyMessages:sum('applyMessages'),retries:sum('retries'),
    incidentalWrites:sum('incidentalWrites'),readMessages:sum('readMessages'),rejectionReadback:records[0].rejectionReadback,
    timeoutReadback:records[0].timeoutReadback},records,
  ['Both motion preferences used the same real dock and settings-client paths. The DOM stand-in does not render CSS motion. Read-only reconciliation was counted separately.'])
})

test('R5-03 and R5-10 | a missing initial read and a lost acknowledged readback are recoverable by refresh', async t => {
  const studio = await loadStudio({observer:{enabled:true,labels:false,inspector:false}})
  const dock = dockFixture(t,studio)
  dock.open(); await turn()
  assert.deepEqual(dock.packets,[])
  dock.query('world.speed')
  const detail = () => dock.panel().querySelector('.dock-detail').textContent
  dock.connect()
  dock.advance(5000)
  assert.match(detail(),/World settings read timed out/)
  assert.doesNotMatch(detail(),/Current: 1/)
  dock.connect(); dock.readings()
  dock.submit('3'); dock.press()
  assert.match(detail(),/Last known: 1/)
  dock.acknowledge(); await turn()
  dock.advance(5000)
  assert.match(detail(),/Last known: 1/)
  assert.doesNotMatch(detail(),/the world has 1|Current: 1/)
  dock.active['world.sim'].speed = 3
  dock.connect(); dock.readings([],1); await turn()
  assert.match(detail(),/Current: 3/)
  assert.equal(dock.writes().length,1)
})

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
      dock.open(); await turn(); dock.readings(); studio.frame()
      assert.ok(dock.panel(), studio.root.querySelector('.observer-error')?.textContent || 'Dock did not open')
      const search = dock.query('world.speed'), results = dock.panel().querySelector('.dock-results')
      gesture(studio,'keydown',search,{key:'ArrowDown'})
      assert.equal(document.activeElement,results)
      const selected = results.querySelector('[aria-selected=true]')
      assert.match(selected.textContent,/^Time/)
      gesture(studio,'click',selected)
      gesture(studio,'pointermove',selected,{clientX:380,clientY:320})
      assert.deepEqual(dock.writes(),[])
      assert.deepEqual(studio.sent,[])
      assert.equal(dock.editor().value,'1')
      dock.submit('3')
      assert.equal(dock.writes().length,1)
      assert.deepEqual(dock.writes()[0][1].patch,{speed:3})
      dock.reject(); dock.readings(); await turn()
      const detail = () => dock.panel().querySelector('.dock-detail').textContent
      assert.match(detail(),/Change refused/)
      assert.match(detail(),/Current: 1/)
      assert.equal(dock.editor().value,'1')
      const rejected = dock.editor().value
      dock.submit('3')
      assert.equal(dock.writes().length,2)
      dock.advance(5000)
      assert.match(detail(),/No answer in time/)
      assert.match(detail(),/Current: 1/)
      assert.equal(dock.editor().value,'1')
      const timedOut = dock.editor().value
      const op = dock.writes()[1][1]
      const check = dock.packets.filter(p => p[0] === 'settings.read').at(-1)[1]
      assert.deepEqual(check.unresolved,[{opId:op.opId,ownerEpoch:op.ownerEpoch,deadline:op.deadline}])
      dock.readings([{opId:op.opId,status:'not_seen'}]); await turn()
      assert.match(detail(),/Current: 1/)
      assert.equal(dock.editor().value,'1')
      const safeStepsAfterApply = dock.writes().length
      gesture(studio,'keydown',dock.editor(),{key:'Escape'})
      assert.equal(dock.panel(),undefined)
      assert.equal(document.activeElement,studio.$('world'))
      dock.advance(15000); await turn()
      assert.deepEqual(studio.sent,[])
      assert.equal(dock.writes().length,2)
      records.push({reducedMotion,applyPresses:2,applyMessages:dock.writes().length,
        retries:dock.writes().length-2,incidentalWrites:safeStepsAfterApply-2+studio.sent.length,
        rejectionReadback:Number(rejected),timeoutReadback:Number(timedOut),readMessages:dock.packets.filter(p => p[0]==='settings.read').length})
    })
  }
  assert.equal(records.length,2)
  const sum = key => records.reduce((n,r) => n+r[key],0)
  evidence(t,'S4',{applyPresses:sum('applyPresses'),applyMessages:sum('applyMessages'),retries:sum('retries'),
    incidentalWrites:sum('incidentalWrites'),readMessages:sum('readMessages'),rejectionReadback:records[0].rejectionReadback,
    timeoutReadback:records[0].timeoutReadback},records,
  ['Both motion preferences used the same real dock and settings-client paths. The DOM stand-in does not render CSS motion. Read-only reconciliation was counted separately.'])
})

import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'

// Each case makes the corresponding checked-in regression test fail.
const cases = [
  ['hud/search.js', ", 'risk'].some", '].some'],
  ['hud/dock.js', "for (const type of events) region['on'+type] = stopEvent",
    "setInterval(()=>{},1000);for (const type of events) region['on'+type] = stopEvent"],
  ['hud/dock.js', "'contextmenu', ", ''],
  ['hud/dock.js', 'commit(!current.value)', 'commit(current.value)'],
  ['hud/index.js', '.reduce((box,[w,h])=>box || slot(bands,w,h,rtl,true),null)',
    '.reduce((box,[w,h])=>box || (stage.right-stage.left>500 && slot(bands,w,h,rtl,true)),null)'],
  ['hud/controls.js', 'const code = validateSettingsPatch(scope, patch)', 'const code = null'],
  ['powers.js', 'if(disabled(s,key))', "if(n!=='Leo' && disabled(s,key))"],
  ['hud/controls.js', 'snapshot.ownerEpoch !== ack.ownerEpoch ||', ''],
  ['hud/controls.js', "? 'unconfirmed' : 'refused', {code: ack.code}", "? 'unconfirmed' : 'confirmed', {code: ack.code}"],
  ['hud/controls.js', 'invalidate(next = client) { disconnect(); client = next; subscribe(); changed?.() }', 'invalidate() {}']
]
const id = Number(process.env.DOCK_MUTATION)
assert.ok(cases[id-1], 'Set DOCK_MUTATION to a case from 1 through 10')
const [path, before, after] = cases[id-1]
let mutated = false
const hook = registerHooks({load(url, context, next) {
  const result = next(url, context)
  if (!url.endsWith('/egg/web/'+path)) return result
  const source = String(result.source)
  assert.equal(source.split(before).length, 2, 'Missing or ambiguous mutation site')
  mutated = true
  return {...result, source: source.replace(before, after)}
}})
try {
  await import(new URL('../web/'+path, import.meta.url))
  assert.ok(mutated, 'Mutation source was not loaded')
  console.log('Installed dock mutation '+id+' in '+path)
} finally { hook.deregister() }
await import(id <= 5 ? './hud-dock.test.mjs' : './hud-dock-transaction.test.mjs')

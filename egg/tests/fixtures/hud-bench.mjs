import assert from 'node:assert/strict'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {createSettingsClient} from '../../web/settings-client.js'

const catalogue = new URL('../../web/hud/catalog.json', import.meta.url)
const output = new URL('../../../docs/hud/bench/offline/', import.meta.url)
export const turn = () => new Promise(setImmediate)

export function evidence(t, scenario, metrics, samples, notes = [], baseline = {}) {
  const result = {scenario, evidence: 'measured offline, synthetic fixture', metrics, baseline, samples, notes}
  t.diagnostic(JSON.stringify(result))
  if (process.env.HUD_BENCH_WRITE === '1') {
    mkdirSync(output, {recursive: true})
    writeFileSync(new URL(scenario.toLowerCase()+'.json',output), JSON.stringify(result,null,2)+'\n')
  }
}

export function gesture(studio, type, target, extra = {}) {
  const event = {target, stopped: false, defaultPrevented: false,
    stopPropagation() { this.stopped = true }, preventDefault() { this.defaultPrevented = true }, ...extra}
  for (let node = target; node && !event.stopped; node = node.parentElement) node['on'+type]?.(event)
  if (!event.stopped) for (const listen of studio.listeners[type] || []) listen(event)
  return event
}

export function dockFixture(t, studio) {
  const saved = Object.fromEntries(['fetch','setTimeout','clearTimeout','setInterval','clearInterval'].map(name => [name,globalThis[name]]))
  const timers = new Map(), packets = [], ownerEpoch = 'bench-owner', active = {'world.sim': {speed: 1, paused: false},
    'world.sky': {hour: 4, rate: 0, weather: 'rain'}, 'world.settings': {}}
  let seq = 0, now = 0, id = 0, readOffset = 0
  globalThis.fetch = async url => {
    assert.equal(String(url), catalogue.href)
    return {ok: true, json: async () => JSON.parse(readFileSync(catalogue,'utf8'))}
  }
  globalThis.setTimeout = (fn, ms) => { timers.set(++id,{fn, at: now+ms}); return id }
  globalThis.clearTimeout = timer => timers.delete(timer)
  globalThis.setInterval = (fn, ms) => { timers.set(++id,{fn, at: now+ms, repeat:ms}); return id }
  globalThis.clearInterval = globalThis.clearTimeout
  const client = createSettingsClient(packet => { packets.push(packet); return true }, () => studio.room.live)
  client.attach(ownerEpoch)
  studio.room.settings = client.api
  t.after(() => { client.dispose(); Object.assign(globalThis,saved) })

  function readings(ops = [], revision = 0) {
    const pending = packets.slice(readOffset)
    readOffset = packets.length
    for (const [type,req] of pending) if (type === 'settings.read') {
      client.receive(type,{readId:req.readId, scope:req.scope, ownerEpoch, revision,
        sampleSeq:++seq, ownerTick:40+seq, deadline:999999, active:active[req.scope], ops})
    }
  }
  function advance(duration) {
    now += duration
    for (const [key,timer] of [...timers]) if (timer.at <= now && timers.has(key)) {
      if (timer.repeat) timer.at = now+timer.repeat
      else timers.delete(key)
      timer.fn()
    }
  }
  function open() { studio.$('observer-dock').querySelector('.dock-handle').click() }
  const panel = () => studio.$('observer-dock-panel')
  function connect() { panel().querySelector('[data-dock-refresh]').click() }
  function query(value) {
    const search = panel().querySelector('.dock-search')
    search.value = value
    gesture(studio,'input',search)
    return search
  }
  const editor = () => panel().querySelector('.dock-editor').querySelector('input')
  const writes = () => packets.filter(([type]) => type === 'settings.apply')
  function press(keyboard = true) {
    if (keyboard) gesture(studio,'keydown',editor(),{key:'Enter',code:'Enter'})
    else {
      const apply = panel().querySelector('.dock-editor').querySelector('.dock-apply')
      assert.ok(apply, 'Apply button is present')
      apply.click()
    }
  }
  function submit(value, keyboard = true) {
    const field = editor()
    field.value = value
    gesture(studio,'input',field)
    press(keyboard)
  }
  function reject() {
    const req = writes().at(-1)[1]
    client.receive('settings.ack',{ok:false,code:'stale_revision',opId:req.opId, scope:req.scope, ownerEpoch, revisionAfter:0})
  }
  function acknowledge() {
    const req = writes().at(-1)[1]
    client.receive('settings.ack',{ok:true,opId:req.opId,scope:req.scope,ownerEpoch,
      revisionAfter:1,appliedTick:40+seq+1,effective:req.patch})
  }
  return {open,connect,panel,query,editor,submit,press,writes,readings,advance,reject,acknowledge,packets,active}
}

import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, writeFileSync} from 'node:fs'
import {checkerProbes} from './hud-dock-checker-probes.mjs'
import {probeAdapters} from './hud-dock-adapters.test.mjs'
import {readOnlyReason} from '../web/hud/dock.js'
import {worker} from './fixtures/astra-worker.mjs'
import {socketFixture} from './fixtures/socket-fixture.mjs'
import {connect} from '../web/remote.js'
import {createSettingsClient} from '../web/settings-client.js'
import {spend} from '../web/powers.js'
import {controlProblem, createDockControls, dockPatch, settingsAddress, settingValue} from '../web/hud/controls.js'
import {indexCatalogue} from '../web/hud/search.js'

const sim = 'world.sim'
const wall = '2026-12-21T12:00:00Z'
process.env.TZ = 'UTC'
const RealDate = Date
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [wall])) }
  static now() { return RealDate.parse(wall) }
}
let transactions, effects
const catalogue = indexCatalogue(JSON.parse(readFileSync(new URL('../web/hud/catalog.json', import.meta.url))))
const options = catalogue.filter(row => row.group === 'options' && row.route.startsWith('settings.apply:'))
const option = id => options.find(row => row.id === id)
const id = () => crypto.randomUUID()
const replies = r => r.packets.filter(packet => packet.startsWith('X')).map(packet => JSON.parse(packet.slice(1)))

async function fixture(t, run, {stepProbe = false} = {}) {
  const r = await worker(t, {stepProbe})
  const s = await r.boot()
  await r.send('attach')
  await r.tick()
  const location = Object.getOwnPropertyDescriptor(globalThis, 'location')
  Object.defineProperty(globalThis, 'location', {configurable: true, value: {pathname: '/'}})
  t.after(() => location ? Object.defineProperty(globalThis, 'location', location) : delete globalThis.location)
  const epoch = r.packets.filter(packet => packet.startsWith('A'))
    .map(packet => JSON.parse(packet.slice(1))).find(packet => packet.full).engineId
  await socketFixture(async f => {
    const a = connect('synthetic', {studio: new Promise(() => {})})
    const b = connect('synthetic', {feed: 'D'})
    await f.turn()
    const routes = new Map(), sessions = new Map()
    function attach(line) {
      const route = {route: id(), offset: 1}
      routes.set(line, route)
      line.open()
      assert.equal(line.sent[0], 'D:synthetic')
      f.full(line, s.time, epoch)
      return line
    }
    const [left, right] = f.sockets.map(attach)
    const routed = packet => packet[0].startsWith('settings.')
    const commands = line => line.sent.slice(1).map(JSON.parse).filter(routed)
    async function forward(line, {drop = false} = {}) {
      const route = routes.get(line)
      const pending = line.sent.slice(route.offset).map(JSON.parse).filter(packet => routed(packet) || packet[0] === 'setting')
      route.offset = line.sent.length
      if (drop) return pending
      for (const [kind, ...args] of pending) {
        if (kind === 'setting') {
          await r.send(kind, ...args)
          continue
        }
        const [{resumeToken, ...request}] = args
        if (!route.stamp) {
          const token = sessions.has(resumeToken) ? resumeToken : id()
          if (!sessions.has(token)) sessions.set(token, id())
          route.stamp = sessions.get(token)
          line.packet({'settings.session': {resumeToken: token}})
        }
        await r.send(kind, request, route.route, 'D', route.stamp)
      }
      return pending
    }
    let offset = replies(r).length
    async function receive(keep = () => true) {
      const all = replies(r).slice(offset)
      offset += all.length
      for (const [token, packet] of all) {
        const line = [...routes].find(([, route]) => route.route === token)?.[0]
        if (line?.readyState === 1 && keep(packet)) line.packet(packet)
      }
      await f.turn()
      return all.map(([, packet]) => packet)
    }
    async function read(line = left) {
      await forward(line)
      return receive()
    }
    async function cycle(line = left) {
      await forward(line)
      await r.tick()
      await receive()
      await read(line)
    }
    const changes = []
    let dock
    const current = row => settingValue(settingsAddress(row), dock.snapshot(row)?.active)
    async function open() {
      dock = createDockControls(a.settings, {connected: () => a.live, changed: row => {
        if (row) changes.push(dock.status(option(row)).phase)
      }})
      await read()
      return dock
    }
    async function commit(row, value) {
      const pending = dock.apply(row, value)
      assert.equal(dock.status(row).phase, 'sent', row.id)
      await cycle()
      const ack = await pending
      assert.equal(ack.code, 'applied', row.id)
      assert.ok(Number.isSafeInteger(ack.appliedTick), row.id)
      assert.equal(dock.status(row).phase, 'confirmed', row.id)
      assert.equal(dock.status(row).value, value, row.id)
      assert.equal(current(row), value, row.id)
      assert.ok(dock.snapshot(row).ownerTick >= ack.appliedTick, row.id)
      return ack
    }
    try { await run({r, s, a, b, f, attach, left, right, forward, receive, commands, read, cycle, open, commit, current, changes}) }
    finally { dock?.close(); a.dispose(); b.dispose() }
  })
}

test('only a committed settings edit reaches the host recorder at the acknowledged tick', t => fixture(t, async ({r,open,commit}) => {
  await open()
  const ack = await commit(option('world.speed'),3)
  await r.send('setting','speed',3)
  await r.flushRecorder()
  const settings = r.blackbox.filter(row => row.operation === 'settings.apply')
  assert.deepEqual(settings.map(row => row.field),[{scope:sim,keys:['speed'],tick:ack.appliedTick}])
}))

function different(row, old) {
  if (row.id === 'sky.hour') return 12
  if (row.id === 'sky.rate') return 1
  if (row.id === 'sky.weather') return 'snow'
  if (row.type === 'toggle') return !old
  if (row.type === 'choice') return row.choices.find(value => value !== old)
  if (row.type === 'text') return old === 'Dock proof' ? 'Offline proof' : 'Dock proof'
  return old === row.min ? row.max : row.min
}

test('every writable catalogue option is applied and restored through the dock', t => fixture(t, async ({r, open, commit, current}) => {
  await r.send('pause', true)
  await r.send('sky', {hour: 4, rate: 0, weather: 'rain', stay: true})
  await r.send('setting', 'goal', {label: 'Proof baseline', mode: 'manual', now: 1, target: 10})
  const dock = await open()
  const results = [], excluded = []
  for (const row of options) {
    const problem = controlProblem(row, dock.snapshot(row))
    if (problem) {
      assert.equal(problem, 'group', row.id)
      excluded.push(row.id)
      continue
    }
    const old = current(row), next = different(row, old)
    assert.notEqual(next, old, row.id)
    const ack = await commit(row, next)
    const readback = current(row)
    const restore = await commit(row, old)
    results.push([row.id, old, next, ack.appliedTick, readback, current(row), restore.appliedTick])
  }
  if (current(option('sky.hour')) !== 4) await commit(option('sky.hour'), 4)
  assert.equal(options.length, 50)
  assert.equal(results.length, 47)
  assert.deepEqual(excluded, ['settings.goal', 'settings.motion', 'settings.powers'])
  transactions = results
}))

test('the engine measures speed, solar altitude and the live jump energy rule', t => fixture(t, async ({r, s, open, commit}) => {
  await r.send('sky', {hour: 4, rate: 0})
  await open()
  const speed = option('world.speed'), hour = option('sky.hour'), jump = option('settings.powers.jump')
  const measure = async () => {
    const before = [r.now(), s.time, r.engineTicks()]
    for (let i = 0; i < 20; i++) await r.tick()
    return [(s.time-before[1])/((r.now()-before[0])/1000), r.engineTicks()-before[2]]
  }
  const [slow, slowTicks] = await measure()
  await commit(speed, 3)
  const [fast, fastTicks] = await measure()
  assert.ok(Math.abs(slow-1) < 1e-7 && Math.abs(fast-3) < 1e-7)
  assert.deepEqual([slowTicks, fastTicks], [40, 80])
  await commit(speed, 1)
  const height = s.sky.sun.alt
  await commit(hour, 12)
  const noon = s.sky.sun.alt
  assert.ok(noon > height+10, `solar altitude ${height} to ${noon}`)
  await commit(hour, 4)
  const restoredHeight = s.sky.sun.alt
  assert.ok(Math.abs(restoredHeight-height) < 1)
  assert.equal(jump.apply, 'live')
  const probe = name => {
    const resident = {mood: {energy: 82}}
    const outcome = spend({settings: s.settings, people: {[name]: {}}, minds: {[name]: resident}}, name, 'jump')
    return [outcome.ok, resident.mood.energy]
  }
  const actors = ['Leo', 'You']
  const enabled = actors.map(probe)
  await commit(jump, false)
  const disabled = actors.map(probe)
  await commit(jump, true)
  const restored = actors.map(probe)
  assert.deepEqual([enabled, disabled, restored], [[[true, 81], [true, 81]], [[false, 82], [false, 82]], [[true, 81], [true, 81]]])
  await commit(option('world.paused'), true)
  const pausedAt = s.time
  await r.tick()
  const pausedDelta = s.time-pausedAt
  assert.equal(pausedDelta, 0)
  await commit(option('world.paused'), false)
  await r.tick()
  assert.ok(s.time > pausedAt)
  effects = {slow, fast, slowTicks, fastTicks, height, noon, restoredHeight,
    place: s.place, actors, enabled, disabled, restored, pausedDelta, resumeDelta: s.time-pausedAt}
  t.diagnostic(`Speed ${slow.toFixed(2)} to ${fast.toFixed(2)} over 20 boundaries; ${slowTicks} to ${fastTicks} engine substeps.`)
}, {stepProbe: true}))

test('a second press while unanswered cannot queue a write and only fresh readback confirms', t => fixture(t, async w => {
  const {r, open, current, forward, receive, read, left, changes, commands} = w
  const dock = await open(), row = option('world.speed')
  const first = dock.apply(row, 2)
  assert.equal((await dock.apply(row, 3)).ok, false)
  await forward(left)
  await r.tick()
  await receive()
  assert.equal((await first).code, 'applied')
  assert.equal(current(row), 1)
  assert.equal(dock.status(row).phase, 'acknowledged')
  await read()
  assert.equal(current(row), 2)
  assert.equal(dock.status(row).phase, 'confirmed')
  assert.equal(commands(left).filter(command => command[0] === 'settings.apply').length, 1)
  assert.deepEqual(changes, ['sent', 'acknowledged', 'confirmed'])
}))

test('a receipt cannot be confirmed by counters from a different owner epoch', async () => {
  const row = option('world.speed')
  let publish, reply
  const client = {
    onChange(scope, listen) {
      if (scope !== sim) return
      publish = listen
      publish({ownerEpoch: 'before', revision: 0, sampleSeq: 0, ownerTick: 1, active: {speed: 1}})
    },
    apply() { return new Promise(resolve => { reply = resolve }) }
  }
  const dock = createDockControls(client, {schedule: () => 0, cancel: () => {}})
  const pending = dock.apply(row, 3)
  reply({ok: true, code: 'applied', ownerEpoch: 'before', revisionAfter: 1, appliedTick: 2, effective: {speed: 3}})
  await pending
  const packet = {revision: 1, sampleSeq: 1, ownerTick: 2, active: {speed: 3}}
  publish({...packet, ownerEpoch: 'replacement'})
  assert.equal(dock.status(row).phase, 'acknowledged')
  publish({...packet, ownerEpoch: 'before'})
  assert.equal(dock.status(row).phase, 'confirmed')
  dock.close()
})

test('validation, owner refusal and timeout produce zero unintended writes', t => fixture(t, async w => {
  const {r, f, left, forward, read, cycle, open, current, commands} = w
  const dock = await open(), row = option('world.speed')
  const count = () => commands(left).filter(command => command[0] === 'settings.apply').length
  assert.equal((await dock.apply(row, Infinity)).code, 'invalid_value')
  assert.equal(count(), 0)
  // The engine validator rejects the payload type independently of the UI.
  const jump = option('settings.powers.jump')
  assert.deepEqual(dockPatch(jump, 'off', dock.snapshot(jump)), {code: 'invalid_value'})
  assert.equal((await dock.apply(jump, 'off')).code, 'invalid_value')
  assert.equal(dock.status(jump).phase, 'refused')
  assert.equal(count(), 0)
  const rejected = dock.apply(row, 3)
  await r.send('setting', 'speed', 2)
  await cycle()
  assert.equal((await rejected).code, 'stale_revision')
  assert.equal(dock.status(row).phase, 'refused')
  assert.equal(dock.status(row).code, 'stale_revision')
  assert.equal(current(row), 2)
  const lost = dock.apply(row, 4)
  assert.equal((await dock.apply(row, 6)).ok, false)
  await forward(left, {drop: true})
  for (let n = 0; n < 2; n++) f.fire(5000)
  assert.equal((await lost).code, 'outcome_unknown')
  assert.equal(dock.status(row).phase, 'unconfirmed')
  await read()
  assert.equal(current(row), 2)
  assert.equal(count(), 2)
}))

test('Director edits follow the Studio feed; reconnect and close only reconcile by reading', t => fixture(t, async w => {
  const {a, b, f, r, left, right, attach, open, current, read, cycle, forward, receive, commands} = w
  const dock = await open(), row = option('world.speed')
  const host = async () => {
    await r.tick(400)
    const packet = r.packets.filter(packet => packet.startsWith('D'))
      .map(packet => JSON.parse(packet.slice(1))).filter(packet => packet.host?.settings).at(-1)
    left.packet(packet)
    dock.observe(a)
  }
  await host()
  assert.equal(commands(left).length, 3)
  assert.ok(![...f.timers.values()].some(timer => timer.ms === 1000))
  const samples = []
  const stop = b.settings.onChange(sim, value => samples.push(value))
  await read(right)
  const change = b.settings.apply(sim, {speed: 2}, {expectedRevision: samples.at(-1).revision})
  await cycle(right)
  assert.equal((await change).code, 'applied')
  await host()
  assert.equal(current(row), 2)
  assert.equal(commands(left).length, 3)

  // A new opening must mark the cached value as stale before its fresh read.
  dock.invalidate()
  assert.equal(dock.snapshot(row).fresh, false)
  await read()
  assert.equal(dock.snapshot(row).fresh, true)
  const pending = dock.apply(row, 5)
  await forward(left)
  await r.tick()
  await receive(packet => !packet['settings.ack'])
  left.close()
  dock.invalidate()
  assert.equal(dock.snapshot(row).fresh, false)
  assert.equal(dock.status(row).phase, 'unconfirmed')
  const replacement = attach(await f.retry())
  dock.invalidate()
  await read(replacement)
  assert.equal((await pending).code, 'outcome_unknown')
  assert.equal(dock.status(row).phase, 'unconfirmed')
  assert.equal(current(row), 5)
  assert.deepEqual(commands(replacement).map(command => command[0]), Array(3).fill('settings.read'))
  stop()
  dock.close()
  replacement.close()
  assert.deepEqual(commands(attach(await f.retry())), [])
}))

test('a thrown send and an interrupted opening never replay a write', async () => {
  await socketFixture(async f => {
    const packets = []
    const client = createSettingsClient(packet => {
      packets.push(packet)
      if (packet[0] === 'settings.apply') throw new Error('Transport failed after send')
      return true
    }, () => true)
    client.attach('owner')
    let updates = 0
    const session = client.api.openDock(() => updates++)
    const first = packets.find(([_, request]) => request.scope === sim)[1]
    client.receive('settings.read', {...first, ownerEpoch: 'owner', revision: 0, ownerTick: 10, sampleSeq: 1, deadline: 120000, active: {speed: 1}})
    assert.equal((await session.apply(sim, {speed: 7}, {expectedRevision: 0})).code, 'outcome_unknown')
    const checking = packets.at(-1)[1]
    assert.notEqual(checking.readId, first.readId)
    session.close()
    client.attach('owner')
    client.receive('settings.read', {...checking, ownerEpoch: 'owner', revision: 1, active: {speed: 7}})
    assert.equal(updates, 1)
    const reopening = client.api.openDock(() => updates++)
    const unresolved = packets.slice(-3).find(([_, request]) => request.scope === sim)[1]
    assert.equal(unresolved.unresolved[0].opId,checking.unresolved[0].opId)
    const response = {ownerEpoch:'owner',revision:1,ownerTick:11,sampleSeq:2,deadline:120000,active:{speed:7}}
    client.receive('settings.read',{...unresolved,...response,ops:[]})
    assert.equal(updates,1)
    reopening.refresh(sim)
    const retry = packets.at(-1)[1]
    assert.notEqual(retry.readId,unresolved.readId)
    client.receive('settings.read',{...retry,...response,ops:[{opId:retry.unresolved[0].opId,status:'terminal',
      ack:{revisionAfter:1,ownerTick:11}}]})
    assert.equal(updates,2)
    assert.equal(packets.filter(([kind]) => kind === 'settings.apply').length, 1)
    assert.equal((await reopening.apply(sim,{speed:3},{expectedRevision:1})).code,'outcome_unknown')
    const recovery=packets.at(-1)[1], opId=recovery.unresolved[0].opId
    client.receive('settings.read',{...recovery,...response,sampleSeq:3,ops:[{opId,status:'outcome_unknown'}]})
    assert.equal(updates,2)
    reopening.refresh(sim)
    client.receive('settings.read',{...packets.at(-1)[1],...response,sampleSeq:4,ops:[{opId,status:'outcome_unknown',leaseExpired:true}]})
    assert.equal(updates,3)
    assert.equal(packets.filter(([kind]) => kind === 'settings.apply').length,2)
    reopening.close()
    assert.equal(f.timers.size, 0)
    client.dispose()
  })
})

test('the owner supports literal text, hour bounds and the full numeric settings range', t => fixture(t, async ({open, commit}) => {
  const dock = await open()
  for (const value of ['unknown', 'null', '']) await commit(option('settings.title'), value)
  assert.equal((await dock.apply(option('sky.hour'), 24)).code, 'invalid_value')
  await commit(option('settings.poll'), 60)
  await commit(option('settings.motion.width'), 512)
}))

test('running sky readback confirms the commanded hour as the clock advances', t => fixture(t, async ({r, open, cycle, current}) => {
  await r.send('sky', {hour: 4, rate: 1, sync: false})
  await r.send('pause', false)
  const dock = await open(), row = option('sky.hour')
  const pending = dock.apply(row, 12)
  await cycle()
  const ack = await pending
  assert.equal(ack.code, 'applied')
  assert.equal(ack.effective.hour, 12)
  assert.equal(dock.status(row).phase, 'confirmed')
  assert.equal(dock.status(row).advanced, true)
  assert.ok(current(row) > 12 && current(row) < 12.1)
}))

test('the regenerated proof matches the offline run and records the adapter probes',
  {skip: !!process.env.DOCK_MUTATION}, async () => {
  assert.ok(transactions && effects)
  const windowRows = await probeAdapters()
  const written = new Set([...transactions.map(([key]) => key), ...windowRows.map(row => row.id)])
  const readOnly = catalogue.filter(row => row.group === 'options' && !written.has(row.id))
  const commands = catalogue.filter(row => row.group === 'commands')
  assert.equal(Object.keys(checkerProbes).length, transactions.length)
  const verdicts = transactions.map(([key]) => checkerProbes[key][0])
  const counts = Object.fromEntries(['yes', 'partly', 'no'].map(verdict => [verdict, verdicts.filter(value => value === verdict).length]))
  const cell = value => String(value).replaceAll('|', '\\|').replaceAll('\n', ' ')
  const format = value => value === undefined ? '—' : '`' + cell(JSON.stringify(value)) + '`'
  const tableRow = cells => '| ' + cells.join(' | ') + ' |'
  const e = effects
  const fixed = value => value.toFixed(2)
  const proof = [
    '# Searchable control dock offline proof', '',
    `${transactions.length} world options applied and restored with ${transactions.length*2} matching authoritative readbacks. ${windowRows.length} Studio adapters changed and restored their original control state, including ${windowRows.filter(row => row.active !== undefined).length} staged option. ${readOnly.length} option records are read-only. ${commands.filter(row => row.place).length} of ${commands.length} commands have a mapped Studio control.`, '',
    '| Option | Old | New | Applied tick | Readback | Restored readback | Restore tick | Risk class |',
    '| --- | --- | --- | ---: | --- | --- | ---: | --- |',
    ...transactions.map(([key, ...values]) => tableRow([format(key), ...values.map(format), option(key).risk])), '',
    'The three composite records `settings.goal`, `settings.motion` and `settings.powers` link to editable members in the world table.', '',
    '## Engine measurements from this run', '',
    `The worker fixture holds the wall clock at ${wall}. The solar probe uses latitude ${e.place.lat}° and longitude ${e.place.lon}°. The transaction table runs while paused, with manual goal progress and non-clear weather for the duration control. PC-clock sync temporarily changes the manual hour, which is restored separately.`, '',
    '| Setting | Probe | Observed |',
    '| --- | --- | --- |',
    tableRow(['world.speed', 'Engine substeps and elapsed world time, 20 worker boundaries at each speed',
      `${fixed(e.slow)} → ${fixed(e.fast)} simulated seconds per real second, ${e.slowTicks} → ${e.fastTicks} substeps`]),
    tableRow(['world.paused', 'Advance one boundary while paused, then resume',
      `${fixed(e.pausedDelta)} → ${fixed(e.resumeDelta)} simulated seconds`]),
    tableRow(['sky.hour', 'Solar elevation at 04:00, 12:00 and restored 04:00',
      `${fixed(e.height)}° → ${fixed(e.noon)}° → ${fixed(e.restoredHeight)}°`]),
    tableRow(['settings.powers.jump', 'Jump energy gate for ' + e.actors.join(' and '),
      `Each actor: allowed at ${e.enabled[0][1]} energy → refused at ${e.disabled[0][1]} → allowed at ${e.restored[0][1]} after restoration.`]), '',
    '## Historical behavioral evidence', '',
    `The imported REVIEW-3 notes and subsequent carry, running and approval retests recorded ${counts.yes} yes, ${counts.partly} partly and ${counts.no} no. This table preserves their conclusions; the exact tested revision is unavailable in the imported notes. The proof test does not repeat these historical observations.`, '',
    '| Option | Historical verdict and probe |', '| --- | --- |',
    ...transactions.map(([key]) => tableRow([format(key), checkerProbes[key][0] + ' — ' + cell(checkerProbes[key][1])])), '',
    '## Studio adapter probes', '',
    'Studio setters ran against the offline Studio fixture. Device boundaries used stand-ins and the Studio sent zero world commands. Studio changes have no engine tick. The staged row includes the active value from scene startup.', '',
    '| Option | Old | New | Studio readback | Active while staged | Restored readback | Risk class | Offline Studio probe |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...windowRows.map(row => tableRow([format(row.id), format(row.actual), format(row.next), format(row.readback),
      format(row.active), format(row.restored), row.risk, row.probe])), '',
    '## Read-only options', '',
    '| Option | Scope | Reason |', '| --- | --- | --- |',
    ...readOnly.map(row => tableRow([format(row.id), cell(row.scope), cell(readOnlyReason(row) ?? row.note ?? row.effect)])), ''
  ].join('\n')
  const path = new URL('../../docs/hud/DOCK-PROOF.md', import.meta.url)
  if (process.env.DOCK_WRITE_PROOF === '1') writeFileSync(path, proof)
  else assert.equal(readFileSync(path, 'utf8').replaceAll('\r\n', '\n'), proof)
})

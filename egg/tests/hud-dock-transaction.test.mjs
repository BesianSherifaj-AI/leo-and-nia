import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, writeFileSync} from 'node:fs'
import {worker} from './fixtures/astra-worker.mjs'
import {socketFixture} from './fixtures/socket-fixture.mjs'
import {connect} from '../web/remote.js'
import {spend} from '../web/powers.js'
import {controlProblem, createDockControls, settingsAddress, settingValue} from '../web/hud/controls.js'
import {indexCatalogue} from '../web/hud/search.js'

const sim = 'world.sim'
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
  const format = value => '\`' + JSON.stringify(value) + '\`'
  const proof = [
    '# Searchable Control Dock offline proof', '',
    '47 of 50 catalogue entries routed to settings.apply have individual controls. Each row records an acknowledged change and an acknowledged restoration, with both values confirmed by subsequent authoritative reads. Ticks are worker boundary numbers in the isolated fixture.', '',
    '| Option | Old | New | Applied tick | Read back | Restored readback | Restore tick |',
    '| --- | --- | --- | ---: | --- | --- | ---: |',
    ...results.map(([key, ...values]) => '| \`' + key + '\` | ' + values.map(format).join(' | ') + ' |'), '',
    '## Entries without a standalone apply and restore', '',
    '- `settings.goal` is a group of four typed settings. The table measures each setting independently.',
    '- `settings.motion` is a group of five typed settings. The table measures each setting independently.',
    '- `settings.powers` is a group of nine typed settings. The table measures each setting independently.', '',
    '## Method', '',
    'The fixture uses the dock controller, the private Studio and Director transports, the worker, and the engine settings owners. It pauses the simulation for the table, selects manual goal progress and uses rain to make the duration flag meaningful. It also restores the linked manual hour after the PC-clock test. Weather duration is relative to simulated time, so the test verifies the selected duration mode.', '',
    'The Python relay tests independently cover authenticating and routing the private settings packets.', '',
    '## Measured engine effects', '',
    '| Setting | Probe | Result |',
    '| --- | --- | --- |',
    '| `world.speed` | Count actual engine substeps and time advancement across 20 worker boundaries at each speed | 1.00 → 3.00 simulated seconds per real second. 40 → 80 substeps in 0.40 seconds. |',
    '| `sky.hour` | Compare the engine’s solar altitude at 04:00 and 12:00, then restore 04:00 | Noon must be more than 10° higher and restored altitude within 1° of the first reading. The test prints the actual altitudes for its run date and place. |',
    '| `settings.powers.jump` | Run the real jump energy gate using the authoritative settings | Allowed, 82 → 81 energy. Disabled, rejected at 82 energy. Restored, allowed again and costs 1 energy. |', '',
    'The proof measures engine behavior in an offline fixture. It does not measure rendered frames or live click-to-effect timing.', ''
  ].join('\n')
  const path = new URL('../../docs/hud/DOCK-PROOF.md', import.meta.url)
  if (process.env.DOCK_WRITE_PROOF === '1') writeFileSync(path, proof)
  else assert.equal(readFileSync(path, 'utf8'), proof)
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
  assert.ok(Math.abs(s.sky.sun.alt-height) < 1)
  assert.equal(jump.apply, 'live')
  const probe = () => {
    const resident = {mood: {energy: 82}}
    const outcome = spend({settings: s.settings, people: {Probe: {}}, minds: {Probe: resident}}, 'Probe', 'jump')
    return [outcome.ok, resident.mood.energy]
  }
  assert.deepEqual(probe(), [true, 81])
  await commit(jump, false)
  assert.deepEqual(probe(), [false, 82])
  await commit(jump, true)
  assert.deepEqual(probe(), [true, 81])
  t.diagnostic(`Speed ${slow.toFixed(2)} to ${fast.toFixed(2)} simulated seconds/real second, ${slowTicks} to ${fastTicks} engine substeps over 0.4 seconds. Solar altitude ${height.toFixed(2)}° to ${noon.toFixed(2)}°. Jump cost 1, then blocked with 0 debit, then cost 1.`)
}, {stepProbe: true}))

test('a receipt is gated by a fresh read; two quick changes finish with the latest intent', t => fixture(t, async w => {
  const {r, open, current, forward, receive, read, left, changes} = w
  const dock = await open(), row = option('world.speed')
  const first = dock.apply(row, 2)
  const last = dock.apply(row, 3)
  await forward(left)
  await r.tick()
  await receive()
  assert.equal((await first).code, 'applied')
  assert.equal(current(row), 1)
  assert.equal(dock.status(row).phase, 'sent')
  await read()
  await forward(left)
  await r.tick()
  await receive()
  assert.equal((await last).code, 'applied')
  assert.equal(dock.status(row).phase, 'acknowledged')
  assert.equal(current(row), 2)
  await read()
  assert.equal(current(row), 3)
  assert.equal(dock.status(row).value, 3)
  assert.deepEqual(changes, ['sent', 'sent', 'acknowledged', 'confirmed'])
}))

test('invalid drafts, owner refusals and missing answers return to the authoritative value', t => fixture(t, async w => {
  const {r, f, left, forward, read, cycle, open, current, commands} = w
  const dock = await open(), row = option('world.speed')
  const count = () => commands(left).filter(command => command[0] === 'settings.apply').length
  assert.equal((await dock.apply(row, Infinity)).code, 'invalid_value')
  assert.equal(count(), 0)
  const rejected = dock.apply(row, 3)
  await r.send('setting', 'speed', 2)
  await cycle()
  assert.equal((await rejected).code, 'stale_revision')
  assert.equal(dock.status(row).code, 'stale_revision')
  assert.equal(current(row), 2)
  const lost = dock.apply(row, 4)
  await forward(left, {drop: true})
  f.fire(5000)
  assert.equal(dock.status(row).phase, 'timeout')
  assert.equal(current(row), 2)
  f.fire(5000)
  await read()
  assert.equal((await lost).code, 'not_seen')
  assert.equal(current(row), 2)
  assert.equal(count(), 2)
}))

test('Director and Studio see each other; reconnect reconciles without resending; closed dock stays idle', t => fixture(t, async w => {
  const {a, b, f, r, left, right, attach, open, current, read, cycle, commit, forward, receive, commands} = w
  const dock = await open(), row = option('world.speed')
  const samples = []
  const stop = b.settings.onChange(sim, value => samples.push(value))
  const polls = [...f.timers.values()].filter(timer => timer.ms === 1000)
  const poll = () => { for (const {fn} of polls) fn() }
  await read(right)
  const change = b.settings.apply(sim, {speed: 2}, {expectedRevision: samples.at(-1).revision})
  await cycle(right)
  assert.equal((await change).code, 'applied')
  poll()
  await read()
  await read(right)
  assert.equal(current(row), 2)
  await commit(row, 3)
  poll()
  await read()
  await read(right)
  assert.equal(samples.at(-1).active.speed, 3)
  await r.tick(400)
  const host = r.packets.filter(packet => packet.startsWith('D'))
    .map(packet => JSON.parse(packet.slice(1))).filter(packet => packet.host?.settings).at(-1)
  left.packet(host)
  right.packet(host)
  assert.equal(a.h.settings.speed, 3)
  assert.equal(b.h.settings.speed, 3)
  assert.equal(a.send('setting', 'speed', 4), true)
  await forward(left)
  poll()
  await read()
  await read(right)
  assert.equal(current(row), 4)
  const pending = dock.apply(row, 5)
  await forward(left)
  await r.tick()
  await receive(packet => !packet['settings.ack'])
  left.close()
  dock.invalidate()
  const replacement = attach(await f.retry())
  await read(replacement)
  assert.equal((await pending).code, 'applied')
  assert.equal(dock.status(row).value, 5)
  assert.equal(current(row), 5)
  assert.ok(commands(replacement).every(command => command[0] === 'settings.read'))
  stop()
  dock.close()
  replacement.close()
  assert.deepEqual(commands(attach(await f.retry())), [])
}))

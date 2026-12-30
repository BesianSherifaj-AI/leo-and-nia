import {button, h, text} from '../ui.js'
import {msg} from '../lang.js'
import {ageSince, modelPending, staleMs} from './signals.js'

const traceMs = 2000, traceTop = 50, maxSamples = 240
const short = n => Math.round(n*10)/10
const missing = () => msg('not measured')

export function createDiagnostics(region, redraw, renderer, owned = action => action) {
  const rate = h('small')
  let open = false, active = false, narrow = false, next = -Infinity, lastDraw = null, lastPicture = null
  const samples = []
  const toggle = button(msg('Diagnostics'), owned(() => {
    open = !open
    visibility()
    redraw()
  }), 'observer-diagnostics-handle', {'aria-expanded': 'false', 'aria-controls': 'observer-diagnostics-readings',
    'aria-label': msg('Diagnostics'), title: msg('Diagnostics')})
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  const svg = document.createElementNS(path.namespaceURI || 'http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 200 30')
  svg.setAttribute('preserveAspectRatio', 'none')
  svg.setAttribute('aria-hidden', 'true')
  svg.append(path)
  const summary = h('p')
  const rows = h('dl')
  const readings = h('div.observer-telemetry', {id: 'observer-diagnostics-readings', tabindex: '0',
    'aria-label': msg('Diagnostics readings')}, summary, svg, rows)
  region.append(h('div.observer-diagnostics-bar', null, toggle, rate), readings)

  const traceSource = msg('app.js frame(now) after scene.render')
  const rowsById = new Map()
  function row(id, label, value, source, age) {
    let field = rowsById.get(id)
    if (!field) {
      field = h('dd')
      rows.append(h('div', null, h('dt', null, msg(label)), field))
      rowsById.set(id, field)
    }
    text(field, msg('{value} · {age} · {source}', {value: value ?? missing(), age, source}))
  }

  const ageText = age => age === null ? msg('age not measured') :
    msg(age >= staleMs ? 'stale · seen {age} s ago' : 'seen {age} s ago', {age: Math.floor(age/100)/10})

  function visibility() {
    if (!!readings.hidden === open) readings.hidden = !open
    if (toggle.getAttribute('aria-expanded') !== String(open)) toggle.setAttribute('aria-expanded', String(open))
  }

  function close(restoreFocus = true) {
    if (!open) return false
    const hadFocus = readings.contains(document.activeElement)
    open = false
    visibility()
    if (restoreFocus && hadFocus) toggle.focus()
    redraw()
    return true
  }

  function breakTrace() {
    lastDraw = null
    samples.length = 0
  }

  function reset() {
    breakTrace()
    lastPicture = null
  }

  function compact(on) {
    if (narrow === on) return
    narrow = on
    rate.hidden = on
    text(toggle, msg(on ? 'D' : 'Diagnostics'))
  }

  function enable(on) {
    if (active === on) return
    active = on
    if (!on) reset()
  }

  function draw(now, drawn, idle, state, speed, observed, rosterAge, link) {
    if (!active) return
    // Deliberate idle and hidden windows break the trace. A single repaint
    // after intentional rest is not one interval at a low frame rate.
    if (drawn) lastPicture = now
    if (idle) breakTrace()
    else if (drawn) {
      if (lastDraw !== null && now > lastDraw) samples.push([now, now-lastDraw])
      lastDraw = now
      if (samples.length > maxSamples) samples.shift()
    }
    while (samples.length && samples[0][0] < now-traceMs) samples.shift()
    if (now < next) return
    next = now + 100

    const count = samples.length, total = samples.reduce((sum, [,ms]) => sum+ms, 0)
    const fps = count ? short(1000*count/total) : null
    const rateValue = fps === null ? missing() : msg('{fps} draws/s', {fps})
    const end = samples.at(-1)?.[0], traceAge = ageText(ageSince(now, end))
    text(rate, msg('{value} · {age} · {source}', {value: rateValue, age: traceAge, source: traceSource}))
    if (!open) return

    const {packetAt, ownerAt, mindAt} = observed
    const seen = msg('sampled this update')
    const readingsAge = ageText(ageSince(now, packetAt))
    row('rate', 'Viewer draw rate', rateValue, traceSource, traceAge)
    if (count) {
      const last = samples.at(-1)[1], peak = Math.max(...samples.map(([,ms]) => ms))
      text(summary, msg('Frame intervals over up to 2 s · last {last} ms · peak {peak} ms · chart range 0–50 ms · {source}',
        {last: short(last), peak: short(peak), source: traceSource}))
    } else text(summary, msg('Frame intervals · not measured · {source}', {source: traceSource}))
    const d = samples.map(([at, ms], i) =>
      (i ? 'L' : 'M')+short((1-(end-at)/traceMs)*198+1)+' '+short(29-28*Math.min(1,ms/traceTop))).join(' ') +
      (count === 1 ? 'h1' : '')
    if (path.getAttribute('d') !== d) path.setAttribute('d', d)

    const info = renderer()
    const numeric = (id, label, n, source, age = seen, unit = '') => row(id, label,
      Number.isFinite(n) ? msg(unit ? '{value} {unit}' : '{value}', {value: n, unit: msg(unit)}) : null, source, age)
    row('quality', 'Picture quality tier', typeof info?.quality === 'string' ? msg(info.quality) : null, 'scene.picture.info().quality', seen)
    numeric('pictures', 'Pictures drawn', info?.pictures, 'scene.picture.info().pictures')
    for (const [key, label] of [['calls', 'Scene pass draw calls'], ['triangles', 'Scene pass triangles'],
      ['points', 'Scene pass points'], ['lines', 'Scene pass lines']]) {
      numeric(key, label, info?.render?.[key], 'scene.picture.info().render.'+key, ageText(ageSince(now, lastPicture)))
    }
    for (const [key, label] of [['textures', 'Allocated textures'], ['geometries', 'Allocated geometries']]) {
      numeric(key, label, info?.memory?.[key], 'scene.picture.info().memory.'+key)
    }
    const packetAge = ageSince(now, Math.max(packetAt ?? -Infinity, mindAt ?? -Infinity))
    row('packet', 'Newest state packet seen by Studio', packetAge === null ? null : msg('{age} s since first seen', {
      age: Math.floor(packetAge/100)/10
    }), msg('room.s.people snapshot in frame / room.s.minds on Director packet'), ageText(packetAge))
    row('link', 'Studio link', typeof link === 'boolean' ? msg(link ? 'Live' : 'Offline') : null, 'room.live', seen)
    numeric('clock', 'World clock', state?.time, 'room.s.time', readingsAge, 'world s')
    numeric('speed', 'World speed', speed, 'room.h.worldSpeed', ageText(ageSince(now, ownerAt)), '×')
    row('paused', 'Paused', typeof state?.paused === 'boolean' ? msg(state.paused ? 'Yes' : 'No') : null, 'room.s.paused', readingsAge)

    const roster = state?.minds && Object.entries(state.minds)
    const reporting = roster?.filter(([name]) => Object.hasOwn(state.people || {}, name))
    const busy = roster?.filter(([,mind]) => modelPending(mind) === true).map(([name]) => name)
    const known = roster?.filter(([,mind]) => modelPending(mind) !== null).length
    const pending = roster && known ? msg(known < roster.length ? '{names} · some statuses not measured' : '{names}', {
      names: busy.length ? busy.join(', ') : msg('None reported')
    }) : null
    row('requests', 'Model requests pending', pending, 'room.s.minds[n].thinking', ageText(ageSince(now, mindAt)))
    row('reporting', 'Residents reporting / total', roster ? msg('{reporting} / {total}', {
      reporting: reporting.length, total: roster.length
    }) : null, 'room.s.people ∩ room.s.minds / room.s.minds', ageText(rosterAge))
  }

  visibility()
  return {draw, compact, enable, close, reset, get expanded() { return open }}
}

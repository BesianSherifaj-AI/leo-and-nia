import {button, h, text} from '../ui.js'
import {msg} from '../lang.js'
import {residentSignals, staleMs} from './signals.js'

const ageLabel = age => age === null ? msg('age not measured') :
  msg(age >= staleMs ? 'stale · seen {age} s ago' : 'seen {age} s ago', {age: Math.floor(age/100)/10})
const triple = (v, unit) => msg('X {x} · Y {y} · Z {z} {unit}', {x: v[0], y: v[1], z: v[2], unit: msg(unit)})
const missing = () => msg('not measured')

function signalValue(signal) {
  const {value, unit, id} = signal
  if (value === null) return missing()
  if (id === 'request') {
    const status = msg(value.order ? 'Order · {status}' : 'Task · {status}', {status: msg(value.status)})
    return Number.isFinite(value.worldAt) ? msg('{status} · listed at {time} world s', {status, time: value.worldAt}) : status
  }
  if (id === 'event') return Number.isFinite(value.worldAt) ?
    msg('{event} · {time} world s', {event: msg(value.label), time: value.worldAt}) : msg(value.label)
  if (id === 'outcome') return msg(value ? 'Last operation reported success' : 'Last operation reported failure')
  if (id.endsWith('Held') && value === false) return msg('Nothing held')
  if (typeof value === 'boolean') return msg(value ? 'Yes' : 'No')
  if (typeof value === 'number') return msg('{value} / 100', {value})
  if (typeof value === 'string') return msg(value)
  if (Array.isArray(value)) return triple(value, unit)
  if (value.target) return msg('Target {target} · Achieved {actual}', {
    target: triple(value.target, unit), actual: triple(value.actual, unit)
  })
  return msg('{angles}', {angles: Object.entries(value).map(([joint, angle]) =>
    msg('{joint} {angle}°', {joint: msg(joint), angle})).join(' · ')})
}

function entry(signal, meter = false) {
  const {label, source, age, kind, value} = signal
  return h('li', null, h('b', null, msg(label)), h('span', null, signalValue(signal)),
    meter && Number.isFinite(value) && value >= 0 && value <= 100 &&
      h('meter', {min: 0, max: 100, value, 'aria-hidden': 'true'}),
    h('small', null, msg(kind === 'not-measured' ? '{source}' : '{kind} · {age} · {source}', {kind: msg(kind), age: ageLabel(age), source})))
}

function poseChart(chart) {
  const make = tag => document.createElementNS('http://www.w3.org/2000/svg', tag)
  const svg = make('svg'), achieved = make('path'), targets = make('path')
  svg.setAttribute('viewBox', '0 0 176 72')
  svg.setAttribute('aria-hidden', 'true')
  achieved.setAttribute('class', 'observer-pose-achieved')
  targets.setAttribute('class', 'observer-pose-targets')
  svg.append(achieved, targets)
  chart.append(svg)
  function path(node, d) { if (node.getAttribute('d') !== d) node.setAttribute('d', d) }
  return signals => {
    const points = signals.filter(({id}) => id.endsWith('Pose'))
    if (chart.hidden !== !points.length) chart.hidden = !points.length
    if (!points.length) return
    const actual = new Map(points.map(({id, value}) => [id, value.actual ?? value]))
    const all = [...actual.values(), ...points.flatMap(({value}) => value.target ? [value.target] : [])]
    const left = Math.min(...all.map(p => p[0])), right = Math.max(...all.map(p => p[0]))
    const low = Math.min(...all.map(p => p[1])), high = Math.max(...all.map(p => p[1]))
    const scale = Math.min(160/(right-left || 1), 56/(high-low || 1))
    const xy = ([x,y]) => [Math.round(88+(x-(left+right)/2)*scale), Math.round(36-(y-(low+high)/2)*scale)]
    let limbs = '', goals = ''
    for (const side of ['left','right']) {
      for (const [start, end] of [['Elbow',''], ['Knee','Foot']]) {
        const a = actual.get(side+start+'Pose'), b = actual.get(side+end+'Pose')
        if (a && b) limbs += `M${xy(a)}L${xy(b)}`
      }
    }
    for (const {id, value} of points) {
      const [x,y] = xy(actual.get(id))
      limbs += `M${x-2},${y}a2,2 0 1,0 4,0a2,2 0 1,0 -4,0`
      if (value.target) {
        const [tx,ty] = xy(value.target)
        goals += `M${x},${y}L${tx},${ty}m-3,0l3,-3 3,3 -3,3z`
      }
    }
    path(achieved, limbs)
    path(targets, goals)
  }
}

export function createInspector(region, redraw, owned = action => action) {
  const header = h('b.observer-telemetry-title')
  const info = h('small.observer-evidence')
  const groups = [h('ul'), h('ul'), h('ul'), h('ul')]
  const pose = h('div.observer-pose', {hidden: true}, h('small', null,
    msg('World X/Y projection · circles achieved · diamonds targets · exact world coordinates below')))
  const updatePose = poseChart(pose)
  const frozenNote = h('p.observer-evidence', null, msg('Display frozen. The world continues.'))
  const empty = h('p', null, msg('Select a resident to inspect.'))
  let selected, selectedName, frozen = false, narrow = false, open = false, next = -Infinity
  const toggle = button(msg('I'), owned(() => {
    open = !open
    visibility()
    redraw()
  }), 'observer-rail-handle', {'aria-controls': 'observer-inspector-readings', 'aria-expanded': 'false',
    'aria-label': msg('Inspector'), title: msg('Inspector')})
  const freeze = button(msg('Freeze display'), owned(() => {
    frozen = !frozen
    freeze.setAttribute('aria-pressed', String(frozen))
    frozenNote.hidden = !frozen
    text(freeze, msg(frozen ? 'Resume display' : 'Freeze display'))
    redraw()
  }), '', {'aria-pressed': 'false'})
  const readout = h('div', null, frozenNote,
    h('section', null, h('h3', null, msg('Model eye frame')),
      h('p', null, msg('Studio does not receive the eye frame sent to the model.'))),
    h('section', null, h('h3', null, msg('Latest events')), groups[0]),
    h('section', null, h('h3', null, msg('Current activity')), groups[1]),
    h('section', null, h('h3', null, msg('Body and hands')), pose, groups[2]),
    h('section', null, h('h3', null, msg('Face')), h('p', null, msg('Applied face rig channels are not measured in Studio.'))),
    h('section', null, h('h3', null, msg('Energy and mood')), groups[3]))
  const scroll = h('div.observer-telemetry', {id: 'observer-inspector-readings', tabindex: '0',
    'aria-label': msg('Inspector readings')}, header, info, freeze, empty, readout)
  region.append(toggle, scroll)
  let keys = []

  function visibility() {
    if (!!toggle.hidden !== !narrow) toggle.hidden = !narrow
    const expanded = String(narrow && open)
    if (toggle.getAttribute('aria-expanded') !== expanded) toggle.setAttribute('aria-expanded', expanded)
    const hidden = narrow && !open
    if (!!scroll.hidden !== hidden) scroll.hidden = hidden
  }

  function close(restoreFocus = true) {
    if (!open) return false
    const hadFocus = scroll.contains(document.activeElement)
    open = false
    visibility()
    if (restoreFocus && hadFocus) toggle.focus()
    redraw()
    return true
  }

  function layout(compact, allowOpen = true) {
    narrow = compact
    if (!narrow || !allowOpen) open = false
    visibility()
  }

  function select(id, name) {
    if (selected !== id || selectedName !== name) text(header, msg(id ? '{name}' : 'Inspector', {name}))
    selectedName = name
    if (selected === id) return
    selected = id
    frozen = false
    if (freeze.getAttribute('aria-pressed') !== 'false') freeze.setAttribute('aria-pressed', 'false')
    text(freeze, msg('Freeze display'))
    frozenNote.hidden = true
    freeze.hidden = readout.hidden = info.hidden = !id
    empty.hidden = !!id
    text(info, msg('age not measured'))
    for (const group of groups) if (group.firstChild) group.replaceChildren()
    updatePose([])
    keys = []
  }

  function draw(now, resident, clock, offline) {
    if (!selected || frozen || scroll.hidden || now < next) return
    next = now + 250
    const signals = residentSignals(resident, {...clock, now})
    const age = signals.find(row => row.id === 'position').age
    const evidence = resident.body ? msg('observed body snapshot') : msg('body not measured')
    text(info, msg(offline ? '{kind} · {age} · offline' : '{kind} · {age}', {kind: evidence, age: ageLabel(age)}))
    const buckets = [
      signals.filter(({id}) => ['request', 'motion', 'outcome', 'event', 'recent'].includes(id)),
      signals.filter(({id}) => ['activity', 'doing', 'now', 'next', 'pending', 'speaking'].includes(id)),
      signals.filter(({id}) => id === 'position' || id === 'joints' || id.endsWith('Held') || id.endsWith('Pose')),
      signals.filter(({unit}) => unit === '0–100')
    ]
    buckets.forEach((list, i) => {
      const key = JSON.stringify(list.map(row => [row.id, row.source, row.kind, row.value, String(ageLabel(row.age))]))
      if (keys[i] === key) return
      keys[i] = key
      groups[i].replaceChildren(...list.map(row => entry(row, i === 3)))
      if (i === 2) updatePose(list)
    })
  }

  select(null)
  visibility()
  return {layout, select, draw, close, due: now => !frozen && !scroll.hidden && now >= next,
    get expanded() { return narrow && open }}
}

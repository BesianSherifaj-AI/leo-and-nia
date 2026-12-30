import {button, h, text} from '../ui.js'
import {msg} from '../lang.js'
import {ageSince, eventLabel, residentSignals} from './signals.js'
import {attribute, disclosures, changeClock, missing, seenLabel, short, textField, unmeasuredAge} from './readings.js'

const triple = ([x,y,z]) => msg('X {x} · Y {y} · Z {z} m', {x,y,z})

function signalValue({value, type, kind, id, object, side}) {
  if (kind === 'invalid') return msg('invalid reading')
  if (kind === 'unmatched') return msg('identity not matched')
  if (value === null) return missing()
  switch (type) {
    case 'task': {
      const status = value.status
      const task = value.order ? msg('Order · {status}',{status}) : msg('Task · {status}',{status})
      return value.listed === null ? task : msg('{task} · listed {time} world s',{task,time:value.listed})
    }
    case 'event': return value.at === null ? eventLabel(value.event) :
      msg('{time} world s · {event}',{time:value.at,event:eventLabel(value.event)})
    case 'outcome': return value ? msg('Last operation reported success') : msg('Last operation reported failure')
    case 'held': return value === false ? msg('Nothing held') : msg('{item}', {item:value})
    case 'boolean': return value ? msg('Yes') : msg('No')
    case 'score': return msg('{value} / 100', {value})
    case 'code': {
      const operation = msg('{operation}',{operation:value})
      if (id !== 'motion' || !(object || side)) return operation
      const hand = side === 'left' ? msg('left') : side === 'right' ? msg('right') : null
      return msg('{operation} · {detail}',{operation,detail:[object,hand].filter(Boolean).join(' · ')})
    }
    case 'point': return triple(value)
    case 'pose': return value.target ? msg('Target {target} · Achieved {actual}', {
      target:triple(value.target), actual:triple(value.actual)
    }) : triple(value.actual)
    case 'joints': return msg('{angles}', {angles:value.map(([joint,angle]) =>
      String(msg('{joint} {angle}°', {joint,angle}))).join(' · ')})
    default: return msg('invalid reading')
  }
}

function production({id,type,value,at: activityAt}, now) {
  const at = value?.at, listed = value?.listed
  if (id === 'doing' && Number.isFinite(activityAt)) {
    const elapsed = ageSince(now,activityAt)
    return elapsed === null ? msg('activity clock started at {time} world s', {time:activityAt}) :
      msg('activity clock started {age} world s ago · at {time} world s', {age:short(elapsed),time:activityAt})
  }
  if (type === 'event' && Number.isFinite(at)) {
    const elapsed = ageSince(now, at)
    return elapsed === null ? msg('produced at {time} world s', {time:at}) :
      msg('produced {age} world s ago · at {time} world s', {age:short(elapsed),time:at})
  }
  if (type === 'task' && Number.isFinite(listed)) {
    const elapsed = ageSince(now, listed)
    return elapsed === null ? msg('listed at {time} world s · {unknown}', {time:listed,unknown:unmeasuredAge()}) :
      msg('listed {age} world s ago · at {time} world s · {unknown}', {age:short(elapsed),time:listed,unknown:unmeasuredAge()})
  }
  return unmeasuredAge()
}

function makeRow(group, id, withMeter, disclose) {
  const label = h('b'), value = h('span.observer-value',{dir:'auto'})
  const meter = withMeter && h('meter', {min:0,max:100,'aria-hidden':'true'})
  const disclosure = disclose('observer-field',id)
  const node = h('li', null, label, value, meter, disclosure.badge, disclosure.detail)
  node.style.setProperty('--order',Math.min(4,group.children.length))
  group.append(node)
  return {node,meter,label:textField(label),value:textField(value),...disclosure}
}

function verdict({kind,id,type}) {
  if (kind !== 'observed') return kind
  if (id === 'pending') return 'derived'
  if (type === 'task' || type === 'outcome' || ['recent','doing'].includes(id)) return 'declared'
  return 'observed'
}

function poseChart(chart) {
  const make = tag => document.createElementNS('http://www.w3.org/2000/svg', tag)
  const svg = make('svg'), achieved = make('path'), targets = make('path')
  svg.setAttribute('viewBox', '0 0 176 72')
  svg.setAttribute('aria-hidden', 'true')
  achieved.setAttribute('class', 'observer-pose-achieved')
  targets.setAttribute('class', 'observer-pose-targets')
  const leftChain = make('path')
  leftChain.setAttribute('class','observer-pose-left')
  svg.append(achieved, targets, leftChain)
  chart.append(svg)
  function path(node, d) { if (node.getAttribute('d') !== d) node.setAttribute('d', d) }
  return signals => {
    const points = signals.filter(({type,value}) => type === 'pose' && value)
    if (chart.hidden !== !points.length) chart.hidden = !points.length
    if (!points.length) { path(achieved, ''); path(targets, ''); path(leftChain,''); return }
    const actual = new Map(points.map(({id, value}) => [id, value.actual ?? value]))
    const all = [...actual.values(), ...points.flatMap(({value}) => value.target ? [value.target] : [])]
    const left = Math.min(...all.map(p => p[0])), right = Math.max(...all.map(p => p[0]))
    const low = Math.min(...all.map(p => p[1])), high = Math.max(...all.map(p => p[1]))
    const scale = Math.min(160/(right-left || 1), 56/(high-low || 1))
    const xy = ([x,y]) => [Math.round(88+(x-(left+right)/2)*scale), Math.round(36-(y-(low+high)/2)*scale)]
    let limbs = '', goals = '', leftLinks = ''
    for (const side of ['left','right']) {
      for (const [start, end] of [['Elbow',''], ['Knee','Foot']]) {
        const a = actual.get(side+start+'Pose'), b = actual.get(side+end+'Pose')
        if (!a || !b) continue
        const segment = `M${xy(a)}L${xy(b)}`
        if (side === 'left') leftLinks += segment
        else limbs += segment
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
    path(leftChain,leftLinks)
  }
}

export function createInspector(region, redraw, owned = action => action, disclose = disclosures(owned)) {
  const header = h('b.observer-telemetry-title')
  const info = h('small.observer-evidence')
  const link = h('small.observer-evidence')
  const updateInfo = textField(info), updateLink = textField(link)
  const groups = [h('ul.observer-events'),h('ul'),h('ul'),h('ul'),h('ul.observer-history')]
  const fields = new Map(), changes = changeClock()
  const pose = h('div.observer-pose', {hidden: true}, h('small', null,
    msg('World X/Y projection · metres · circles achieved · diamonds targets · dashed left, solid right')))
  const updatePose = poseChart(pose)
  const frozenNote = h('p.observer-evidence', null, msg('Display readings are frozen.'))
  const empty = h('p', null, msg('Select a resident to inspect.'))
  let selected, selectedName, frozen = false, ready = false, narrow = false, open = false, next = -Infinity
  let lastPose
  const toggle = button(msg('I'), owned(() => {
    if (open) return close()
    open = true
    visibility()
    redraw()
  }), 'observer-rail-handle', {'aria-controls': 'observer-inspector-readings', 'aria-expanded': 'false',
    'aria-label': msg('Inspector'), title: msg('Inspector')})
  const freeze = button(msg('Freeze display'), owned(() => {
    if (!ready) return
    setFrozen(!frozen)
    if (!frozen) next = -Infinity
    redraw()
  }), '', {'aria-pressed': 'false'})
  const readout = h('div.observer-spine', null, frozenNote,
    h('section.observer-eye', null, h('h3', null, msg('Eye')),
      h('p', null, msg('Studio does not receive the eye frame sent to the model.'))),
    h('section', null, h('h3', null, msg('Events')), groups[4], groups[0],
      h('h4', null, msg('Current activity')), groups[1]),
    h('section', null, h('h3', null, msg('Body')), pose,
      h('h4', null, msg('Face')), h('p', null, msg('Detailed Leo and Nia have no lid, brow, jaw or lip channels.')),
      groups[2], h('h4', null, msg('Energy and mood')), groups[3]))
  const scroll = h('div.observer-telemetry', {id: 'observer-inspector-readings', tabindex: '0',
    'aria-label': msg('Inspector readings')}, header, link, info, freeze, empty, readout)
  region.append(toggle, scroll)

  function setFrozen(on) {
    frozen = on
    if (freeze.getAttribute('aria-pressed') !== String(on)) freeze.setAttribute('aria-pressed', String(on))
    frozenNote.hidden = !on
    text(freeze, on ? msg('Resume display') : msg('Freeze display'))
  }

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

  function reset() {
    changes.clear()
    ready = false
    freeze.disabled = true
    next = -Infinity
    setFrozen(false)
    readout.hidden = true
    info.hidden = true
    updateInfo(msg(''))
    for (const {label,value,evidence,meter,close} of fields.values()) {
      close()
      label(msg(''))
      value(msg(''))
      evidence(msg(''))
      if (meter) { meter.hidden = true; meter.removeAttribute('value') }
    }
    updatePose([])
    lastPose = null
  }

  function select(id, name) {
    if (selected === id && selectedName === name) return
    selected = id
    selectedName = name
    scroll.scrollTop = 0
    reset()
    text(header, id ? msg('{name}', {name}) : msg('Inspector'))
    freeze.hidden = !id
    empty.hidden = !!id
  }

  function draw(now, resident, worldTime) {
    if (!selected || scroll.hidden || now < next) return
    next = now + 250
    const signals = residentSignals(resident)
    const ages = signals.map(({id,kind,value,source,at,object,side}) => changes.seen(id,[kind,value,source,at,object,side],now))
    if (frozen) return
    freeze.disabled = !signals.some(({kind,id,value}) => kind === 'observed' &&
      (!['speaking','leftHeld','rightHeld'].includes(id) || value !== false))
    ready = !freeze.disabled
    if (readout.hidden) readout.hidden = false
    if (info.hidden) info.hidden = false
    const bodyEvidence = resident.body ? msg('observed body snapshot') :
      resident.scope.body === false ? msg('Body identity not matched') : msg('body not measured')
    updateInfo(msg('{kind} · {age}', {kind:bodyEvidence,age:seenLabel(ages[0])}))
    for (const [i,signal] of signals.entries()) {
      const {id,label,type,value,kind,source} = signal
      const group = type === 'event' ? 4 : ['request','motion','outcome'].includes(id) ? 0 :
        ['doing','pending','speaking','recent'].includes(id) ? 1 : type === 'score' ? 3 : 2
      if (!fields.has(id)) fields.set(id,makeRow(groups[group],id,type === 'score',disclose))
      const field = fields.get(id)
      const hidden = (type === 'pose' || type === 'event' && id !== 'event') && kind === 'not-measured'
      if (hidden) field.close()
      if (!!field.node.hidden !== hidden) field.node.hidden = hidden
      field.label(label)
      try {
        field.value(signalValue(signal))
        field.mark(verdict(signal),ages[i])
        const result = type === 'outcome' && typeof value === 'boolean' ? (value ? 'ok' : 'fault') :
          type === 'task' && value && !['done','said','failed','stopped'].includes(value.status) ? 'open' : ''
        attribute(field.node,'data-result',result)
        field.evidence(msg('{production} · {seen} · {source}', {
          production:production(signal,worldTime), seen:seenLabel(ages[i]), source
        }))
      } catch {
        field.mark('invalid')
        field.value(msg('invalid reading'))
        field.evidence(msg('{source}', {source}))
        if (field.meter && !field.meter.hidden) field.meter.hidden = true
        continue
      }
      if (field.meter) {
        if (!!field.meter.hidden !== (kind !== 'observed')) field.meter.hidden = kind !== 'observed'
        if (kind === 'observed' && field.meter.getAttribute('value') !== String(value)) field.meter.setAttribute('value',value)
      }
    }
    const poseKey = JSON.stringify(signals.filter(({type}) => type === 'pose').map(({value}) => value))
    if (lastPose !== poseKey) { updatePose(signals); lastPose = poseKey }
  }

  select(null)
  visibility()
  return {handle:toggle, layout, select, draw, close, reset, due: now => !scroll.hidden && now >= next,
    link(live) { updateLink(live === true ? msg('Live') : live === false ? msg('Offline') : missing()) },
    get frozen() { return frozen },
    get expanded() { return narrow && open }}
}

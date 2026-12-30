import {button, h} from '../ui.js'
import {msg} from '../lang.js'
import {ageSince, invalid, processing, record, usableBody, residentId} from './signals.js'
import {attribute, disclosures, changeClock, missing, readingValue, seenLabel, short, textField, unmeasuredAge} from './readings.js'

const traceMs = 2000, traceTop = 50, maxSamples = 240
const nonnegative = n => Number.isFinite(n) && n >= 0
const counter = n => Number.isSafeInteger(n) && n >= 0
const checked = (value, valid) => value === undefined ? null : valid(value) ? value : invalid
const qualityLabels = {low:() => msg('low'),medium:() => msg('medium'),high:() => msg('high'),cinema:() => msg('cinema')}

export function createDiagnostics(region, redraw, renderer, owned = action => action, disclose = disclosures(owned)) {
  const rate = h('small.observer-rate')
  const lamp = h('small.observer-lamp'), coverage = h('small'), interval = h('small'), tick = h('small')
  const updateLamp = textField(lamp), updateCoverage = textField(coverage)
  const updateInterval = textField(interval), updateTick = textField(tick)
  const updateRate = textField(rate)
  let open = false, active = false, narrow = false, next = -Infinity, lastDraw = null
  const samples = [], changes = changeClock()
  const toggle = button(msg('Diagnostics'), owned(() => {
    if (open) return close()
    open = true
    visibility()
    redraw()
  }), 'observer-diagnostics-handle', {'aria-expanded': 'false', 'aria-controls': 'observer-diagnostics-readings',
    'aria-label': msg('Diagnostics'), title: msg('Diagnostics')})
  toggle.replaceChildren()
  const updateToggle = textField(toggle)
  updateToggle(msg('Diagnostics'))
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  const svg = document.createElementNS(path.namespaceURI || 'http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 200 30')
  svg.setAttribute('preserveAspectRatio', 'none')
  svg.setAttribute('aria-hidden', 'true')
  svg.append(path)
  const summary = h('p')
  const updateSummary = textField(summary)
  const rows = h('dl')
  const readings = h('div.observer-telemetry', {id: 'observer-diagnostics-readings', tabindex: '0',
    'aria-label': msg('Diagnostics readings')}, summary, rows)
  const arc = document.createElementNS(svg.namespaceURI || 'http://www.w3.org/2000/svg','svg')
  arc.setAttribute('viewBox','0 0 32 16')
  arc.setAttribute('aria-hidden','true')
  const track = path => {
    const n = document.createElementNS(svg.namespaceURI || 'http://www.w3.org/2000/svg','path')
    n.setAttribute('d',path)
    n.setAttribute('pathLength','100')
    arc.append(n)
    return n
  }
  track('M2,14A14,12 0 0,1 30,14')
  const progress = track('M2,14A14,12 0 0,1 30,14')
  const strip = h('div.observer-trace',null,rate,svg,interval,lamp,h('span.observer-coverage',null,arc,coverage),tick)
  const bar = h('div.observer-diagnostics-bar', null, toggle, strip)
  region.append(bar, readings)

  const traceSource = 'app.js frame(now) after scene.render'
  const fields = new Map()
  const identity = n => n
  function row(id, label, read, source, now, format = identity, produced = unmeasuredAge, showSeen = true) {
    let field = fields.get(id)
    if (!field) {
      const value = h('span.observer-value',{dir:'auto'}), disclosure = disclose('observer-diagnostic',id)
      rows.append(h('div', null, h('dt', null, label), h('dd', null, value, disclosure.badge, disclosure.detail)))
      field = {value:textField(value),...disclosure}
      fields.set(id,field)
    }
    try {
      const value = read()
      field.value(readingValue(value === invalid || value === null ? value : format(value)))
      const elapsed = showSeen ? changes.seen(id,value === invalid ? 'invalid' : value,now) : null
      const age = showSeen ? seenLabel(elapsed) : null
      field.mark(value === invalid ? 'invalid' : value === null ? 'not-measured' :
        ['rate','packet','reporting','processing'].includes(id) ? 'derived' : 'observed',elapsed)
      field.evidence(age ? msg(' · {produced} · {seen} · {source}', {produced:produced(),seen:age,source}) :
        msg(' · {source}', {source}))
    } catch {
      field.mark('invalid')
      field.value(msg('invalid reading'))
      field.evidence(msg(' · {source}', {source}))
    }
  }

  function trace() {
    const parent = open ? readings : bar
    if (strip.parentElement !== parent) {
      if (open) readings.prepend(strip)
      else bar.append(strip)
    }
    strip.hidden = narrow && !open
  }

  function visibility() {
    trace()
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
    changes.clear()
    next = -Infinity
    updateRate(missing())
    updateCoverage(missing())
    attribute(arc,'data-measured',false)
    updateInterval(missing())
    updateTick(missing())
    updateSummary(msg('Frame intervals · not measured'))
    path.setAttribute('d','')
    for (const [id,field] of fields) if (id !== 'link') {
      field.close()
      field.mark('not-measured')
      field.value(missing())
      field.evidence(msg(''))
    }
  }

  function compact(on) {
    if (narrow === on) return
    narrow = on
    trace()
    updateToggle(on ? msg('D') : msg('Diagnostics'))
  }

  function enable(on) {
    if (active === on) return
    active = on
    if (!on) reset()
  }

  function link(live) {
    attribute(lamp,'data-link',live === true ? 'live' : live === false ? 'offline' : 'unknown')
    updateLamp(live === true ? msg('Live') : live === false ? msg('Offline') : missing())
    if (open) row('link',msg('Studio link'),() => checked(live, n => typeof n === 'boolean'),
      'room.live',null,n => n ? msg('Live') : msg('Offline'),unmeasuredAge,false)
  }

  function draw(now, drawn, idle, state, evidence, live) {
    if (!active) return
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
    const draws = n => msg('{fps} draws/s', {fps:n})
    const end = samples.at(-1)?.[0], age = ageSince(now,end)
    const produced = () => age === null ? unmeasuredAge() : msg('produced {age} s ago', {age:short(age/1000)})
    try {
      updateRate(fps === null ? msg('Pictures/s · not measured') : msg('{fps} pictures/s',{fps}))
      updateInterval(count ? msg('Last {ms} ms',{ms:short(samples.at(-1)[1])}) : msg('Interval · not measured'))
      const detail = String(msg('{age} · {source}',{age:produced(),source:traceSource}))
      if (rate.getAttribute('title') !== detail) rate.setAttribute('title',detail)
    }
    catch { updateRate(msg('invalid reading')) }
    const roster = evidence.minds(state)
    const entries = roster && Object.entries(roster).filter(([,mind]) => residentId(mind))
    const ownBodies = record(state?.people) && entries?.map(([name,mind]) => {
      const id = residentId(mind), body = evidence.body(state,name,id)
      return [id,usableBody(body) ? [body.x,body.y,body.z] : null]
    })
    const reporting = !entries || state?.people === undefined ? null :
      !record(state.people) || entries.length !== Object.keys(roster).length ? invalid :
        {reporting:ownBodies.filter(([,usable]) => usable).length,total:entries.length}
    const measured = reporting?.total > 0
    attribute(arc,'data-measured',measured)
    if (measured) attribute(progress,'stroke-dasharray',100*reporting.reporting/reporting.total+' 100')
    updateCoverage(reporting === null ? msg('Residents · not measured') : reporting === invalid ?
      msg('Residents · invalid') : msg('{reporting} / {total} reporting',reporting))
    // No settings read or subscription. The regular feed can omit this counter.
    const worldTick = checked(state?.ownerTick,counter)
    updateTick(worldTick === null ? msg('Tick · not measured') :
      worldTick === invalid ? msg('Tick · invalid') : msg('Tick {value}',{value:worldTick}))
    try {
      if (count) {
        const last = samples.at(-1)[1], peak = Math.max(...samples.map(([,ms]) => ms))
        updateSummary(msg('Frame intervals over up to 2 s · last {last} ms · peak {peak} ms · chart range 0–50 ms · {age}',
          {last:short(last),peak:short(peak),age:produced()}))
      } else updateSummary(msg('Frame intervals · not measured'))
    } catch { updateSummary(msg('invalid reading')) }
    const d = samples.map(([at,ms],i) =>
      (i ? 'L' : 'M')+short((1-(now-at)/traceMs)*198+1)+' '+short(29-28*Math.min(1,ms/traceTop))).join(' ') +
      (count === 1 ? 'h1' : '')
    if (path.getAttribute('d') !== d) path.setAttribute('d',d)

    link(live)
    if (!open) return
    const time = checked(state?.time,nonnegative), paused = checked(state?.paused,n => typeof n === 'boolean')
    const statuses = entries?.map(([name,mind]) => [name,processing(mind)])
    row('rate',msg('Viewer draw rate'),() => fps,traceSource,now,draws,produced)
    const info = renderer()
    const numeric = (id,label,read,source) => row(id,label,() => checked(read(),counter),source,now,
      n => msg('{value}', {value:n}))
    row('quality',msg('Picture quality tier'),() => checked(info?.quality,n => typeof n === 'string' && Object.hasOwn(qualityLabels,n)),
      'scene.picture.info().quality',now,n => qualityLabels[n]())
    numeric('pictures',msg('Pictures drawn'),() => info?.pictures,'scene.picture.info().pictures')
    for (const [key,label] of [['calls',msg('Scene pass draw calls')],['triangles',msg('Scene pass triangles')],
      ['points',msg('Scene pass points')],['lines',msg('Scene pass lines')]]) {
      numeric(key,label,() => info?.render?.[key],'scene.picture.info().render.'+key)
    }
    for (const [key,label] of [['textures',msg('Allocated textures')],['geometries',msg('Allocated geometries')]]) {
      numeric(key,label,() => info?.memory?.[key],'scene.picture.info().memory.'+key)
    }

    const change = changes.seen('state',[typeof time === 'number' ? time : null,typeof paused === 'boolean' ? paused : null,
      statuses,ownBodies,evidence.speed],now)
    row('packet',msg('Last state change seen by Studio'),() => change,
      msg('viewer comparison of world clock, pause, processing, resident positions and speed'),now,seenLabel,unmeasuredAge,false)
    row('clock',msg('World clock'),() => time,'room.s.time',now,n => msg('{value} world s',{value:n}))
    row('speed',msg('World speed'),() => checked(evidence.speed,n => Number.isFinite(n) && n >= .05 && n <= 40),
      'room.h.worldSpeed',now,n => msg('{value} ×',{value:n}))
    row('paused',msg('Paused'),() => paused,'room.s.paused',now,n => n ? msg('Yes') : msg('No'))
    row('processing',msg('Resident processing'),() => {
      if (statuses?.some(([,status]) => status === invalid)) return invalid
      const known = statuses?.filter(([,status]) => status !== null)
      return known?.length ? {busy:known.filter(([,busy]) => busy).map(([name]) => name),partial:known.length < statuses.length} : null
    },'room.s.minds[n].thinking',now,({busy,partial}) => {
      const names = busy.length ? busy.join(', ') : msg('None reported')
      return partial ? msg('{names} · some statuses not measured',{names}) : msg('{names}',{names})
    })
    row('reporting',msg('Residents reporting / total'),() => reporting,
      msg('attributed room.s.people[n] / resident IDs in room.s.minds'),now,n => msg('{reporting} / {total}',n))
    row('tick',msg('Last world tick'),() => worldTick,'room.s.ownerTick',now,
      n => msg('{value}',{value:n}))
  }

  visibility()
  return {handle:toggle, draw, bar, compact, enable, close, reset, link,
    get expanded() { return open }, get contracted() { return narrow || open }}
}

import {button, h, text} from '../ui.js'
import {msg} from '../lang.js'
import {labelDetail, placeLabels, projectHead} from './spatial.js'
import {createInspector} from './inspector.js'
import {createDiagnostics} from './diagnostics.js'
import {ageSince, staleMs} from './signals.js'
import {createDock} from './dock.js' // dock

const layers = {labels: 'Labels', inspector: 'Inspector', dock: 'Operator dock', diagnostics: 'Diagnostics'}
const defaults = {enabled: false, labels: true, inspector: true, dock: true, diagnostics: false}
const rayBudgetMs = 34

function bounds(node, origin) {
  const {left, top, width, height} = node
  return {left: left-origin.left, top: top-origin.top, right: left-origin.left+width,
    bottom: top-origin.top+height, width, height}
}

function position(node, left, top, width, height) {
  pixel(node, 'left', left)
  pixel(node, 'top', top)
  if (width !== undefined) pixel(node, 'width', width)
  if (height !== undefined) pixel(node, 'height', height)
}

function pixel(node, key, value) {
  const px = value+'px'
  if (node.style[key] !== px) node.style[key] = px
}

function hide(node, hidden) {
  if (!!node.hidden !== hidden) node.hidden = hidden
}

const storageKey = 'egg.observer'
const retryLimit = 3

function readSettings(storage) {
  const settings = {...defaults}
  try {
    const current = storage.getItem(storageKey)
    const saved = current === null ? JSON.parse(storage.getItem('egg'))?.observer : JSON.parse(current)
    for (const key of Object.keys(settings)) if (typeof saved?.[key] === 'boolean') settings[key] = saved[key]
    if (current === null && saved && typeof saved === 'object') storage.setItem(storageKey, JSON.stringify(settings))
  } catch {}
  return settings
}

export function observerError(before, error) {
  let line = before.parentElement.querySelector('.observer-error')
  if (!line) {
    line = h('div.observer-error', {role: 'status'})
    before.before(line)
  }
  const reason = String(error?.message || error || msg('Unknown error')).split(/\r?\n/, 1)[0].slice(0, 120)
  text(line, msg('The observer stopped: {reason}', {reason}))
  line.hidden = false
  return line
}

const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

export function createObserver({root, canvas, before, controls, storage, redraw, state, picture,
  connection, renderer, setFrame, dockWindow}) { // dock
  const settings = readSettings(storage)
  const residents = new Map()
  let ui, master, errorLine, telemetry, pending, lastSight
  let selected = null, clean = false, active = false, mounted = false, generation = 0
  let failed = false, session, link, layoutDirty = true
  let measuring = false, since = null, timings // bench

  function measure(on) { // bench
    if (on && !measuring) {
      timings = [0, 1].map(() => ({ms: new Float64Array(600), count: 0, next: 0}))
      since = performance.now()
    }
    measuring = !!on
  }

  function timed(ring, run, ...args) { // bench
    const start = performance.now()
    try { return run(...args) }
    finally {
      ring.ms[ring.next] = performance.now()-start
      ring.next = (ring.next+1)%ring.ms.length
      ring.count = Math.min(ring.count+1, ring.ms.length)
    }
  }

  function samples() { // bench
    const copy = ring => ring ? Array.from({length: ring.count}, (_, i) =>
      ring.ms[(ring.next+ring.ms.length-ring.count+i)%ring.ms.length]) : []
    return {frame: copy(timings?.[0]), draw: copy(timings?.[1]), since}
  }

  function frameHook(now, drawn, idle, covered, elapsed) { // bench
    if (measuring) return timed(timings[0], frame, now, drawn, idle, covered, elapsed)
    return frame(now, drawn, idle, covered, elapsed)
  }

  function drawHook(record) { // bench
    if (measuring) return timed(timings[1], record)
    return record()
  }

  function reflow() { layoutDirty = true; redraw() }
  function stop(error) {
    if (failed || !mounted) return
    failed = true
    active = false
    ui?.dock.enable(false) // dock
    pending = null
    setFrame(null, null)
    root.hidden = true
    try {
      master?.setAttribute('aria-pressed', 'false')
      errorLine = observerError(before, error)
    } catch {}
  }
  function guard(run, ...args) {
    try { return run(...args) }
    catch (error) { stop(error) }
  }
  function owned(action) {
    const owner = generation
    return (...args) => {
      if (mounted && generation === owner && active) return guard(action, ...args)
    }
  }
  const keepFocus = e => { if (mounted) e.preventDefault() }

  function mount() {
    const options = h('div.observer-options', {id: 'observer-options', role: 'group', 'aria-label': msg('HUD layers')})
    options.hidden = true
    const optionsButton = button(msg('Layers'), owned(() => showOptions(optionsButton.getAttribute('aria-expanded') !== 'true')), '', {
      'aria-controls': 'observer-options', 'aria-expanded': 'false'
    })
    const roster = h('div.observer-roster', {role: 'group', 'aria-label': msg('Select resident')})
    const identity = h('div.observer-identity', {id: 'observer-identity'}, roster, optionsButton)
    const edge = button(msg('HUD'), owned(() => {
      ui.open = !ui.open
      if (!ui.open) showOptions(false)
      reflow()
    }), 'observer-edge', {'aria-label': msg('Observer controls'), 'aria-controls': identity.id, 'aria-expanded': 'false'})
    const switches = {}, regions = {}
    for (const [key, label] of Object.entries(layers)) {
      const region = regions[key] = h('section.observer-'+key, {id: 'observer-'+key, 'aria-label': msg(label)})
      switches[key] = button(msg(label), owned(() => set(key, !settings[key])), '', {'aria-controls': region.id})
      options.append(switches[key])
    }
    const inspector = createInspector(regions.inspector, () => {
      if (inspector.expanded) diagnostics.close(false)
      reflow()
    }, owned)
    const diagnostics = createDiagnostics(regions.diagnostics, () => {
      if (diagnostics.expanded) inspector.close(false)
      reflow()
    }, renderer, owned)
    const dock = createDock(regions.dock, {canvas, connection, storage, windowState: dockWindow, reflow, owned, failed: stop}) // dock
    root.append(regions.labels, identity, edge, regions.inspector, regions.dock, regions.diagnostics, options)
    ui = {identity, edge, roster, options, optionsButton, switches, regions, inspector, diagnostics, dock, rosterKey: null} // dock
  }

  function showOptions(on) {
    ui.options.hidden = !on
    ui.optionsButton.setAttribute('aria-expanded', String(on))
    reflow()
  }

  function set(key, value) {
    settings[key] = value
    try { storage.setItem(storageKey, JSON.stringify(settings)) } catch {}
    refreshVisibility()
  }

  function refreshVisibility() {
    active = settings.enabled && !clean && !failed && mounted
    setFrame(active ? owned(frameHook) : null, active && settings.labels ? owned(drawHook) : null) // bench
    master.setAttribute('aria-pressed', String(settings.enabled && !failed))
    root.hidden = !active
    if (active && !ui) mount()
    ui?.dock.enable(active && settings.dock) // dock
    if (active) {
      for (const key of Object.keys(layers)) {
        ui.switches[key].setAttribute('aria-pressed', String(settings[key]))
        ui.regions[key].hidden = !settings[key]
      }
      sync(state())
      if (!settings.labels) for (const row of residents.values()) delete row.detail
    } else {
      telemetry = null
      if (ui) {
        showOptions(false)
        ui.open = false
      }
    }
    if (!active || !settings.diagnostics) ui?.diagnostics.enable(false)
    if (!active || !settings.labels) {
      pending = null
      clearLabels()
    }
    if (ui) reflow()
  }

  function sync(s = state()) {
    if (!mounted || failed || !active && selected === null) return
    const nextLink = connection()?.connection
    if (session !== s?.session || link !== nextLink) selected = null
    session = s?.session
    link = nextLink
    if (!active) {
      const name = residents.get(selected)?.name
      const mind = s?.minds?.[name], body = s?.people?.[name]
      if (!mind || !body || body.away || (mind.residentId || name) !== selected) selected = null
      return
    }
    const present = new Set()
    let changed = false
    for (const [name, mind] of Object.entries(s?.minds || {})) {
      const body = s.people?.[name]
      if (!body || body.away || !mind) continue
      const id = mind.residentId || name
      present.add(id)
      const activity = typeof mind.label === 'string' ? mind.label : ''
      const speaking = body.speaking === true, pending = !!mind.thinking
      const row = residents.get(id) || {}
      if (row.name !== name || row.activity !== activity || row.speaking !== speaking || row.pending !== pending) {
        changed = true
        Object.assign(row, {name, activity, speaking, pending})
        residents.set(id, row)
      }
    }
    for (const [id, row] of residents) if (!present.has(id)) {
      row.beacon?.remove()
      residents.delete(id)
      changed = true
    }
    if (!present.has(selected)) selected = null
    const names = [[null, null], ...[...present].map(id => [id, residents.get(id).name])]
    const rosterKey = JSON.stringify(names)
    if (ui.rosterKey !== rosterKey) {
      ui.buttons = new Map(names.map(([id, name]) => [id, button(
        name ? msg('{name}', {name}) : msg('Nobody'), owned(() => choose(id)), '',
        {'data-resident': id ?? '', title: name ? msg('{name}', {name}) : msg('Nobody')})]))
      ui.roster.replaceChildren(...ui.buttons.values())
      ui.rosterKey = rosterKey
      layoutDirty = true
    }
    updateSelection()
    if (changed) redraw()
  }

  function updateSelection() {
    for (const [id, control] of ui.buttons) {
      const pressed = String(id === selected)
      if (control.getAttribute('aria-pressed') !== pressed) control.setAttribute('aria-pressed', pressed)
    }
    if (settings.inspector) ui.inspector.select(selected, residents.get(selected)?.name)
  }

  function choose(id) {
    if (!active || id !== null && !residents.has(id)) return false
    selected = id
    updateSelection()
    redraw()
    return true
  }

  function follow(name) {
    if (!active) return
    sync()
    const id = [...residents].find(([, row]) => row.name === name)?.[0] ?? null
    choose(id)
  }

  function escape(fromHud = false) {
    if (fromHud) canvas.focus()
    if (!active) return fromHud
    if (ui.optionsButton.getAttribute('aria-expanded') === 'true') { showOptions(false); return true }
    if (ui.open) { ui.open = false; reflow(); return true }
    if (ui.inspector.close(false) || ui.diagnostics.close(false)) return true
    return selected !== null && choose(null) || fromHud
  }

  function layout(viewport, origin) {
    layoutDirty = false
    const rtl = document.documentElement.dir === 'rtl'
    const gap = 4, edge = 5, {left, right, top, bottom, width, height} = viewport
    const stage = {left: left+edge, right: right-edge, top: top+edge, bottom: bottom-edge}
    const middle = {left: left+width*.175, right: right-width*.175, top: top+height*.175, bottom: bottom-height*.175}
    const bands = [{...stage, bottom: middle.top}, {...stage, top: middle.bottom}]
    const sides = [{...stage, right: middle.left}, {...stage, left: middle.right}]
    if (rtl) sides.reverse()
    const exclusions = controls().flatMap(node => {
      if (!node || node.hidden || node.id === 'caption' && !node.classList.contains('on')) return []
      const style = globalThis.getComputedStyle?.(node)
      if (style?.visibility === 'hidden' || style?.display === 'none' || style?.opacity === '0') return []
      const box = bounds(node.getBoundingClientRect(), origin)
      return box.width && box.height && intersects(box, viewport) ? [box] : []
    })

    function slot(zones, w, h, end = rtl, foot = false, stretch = false) {
      for (const zone of zones) {
        const xs = [zone.left, zone.right-w, ...exclusions.flatMap(b=>[b.left-w-gap, b.right+gap])]
        const ys = [zone.top, zone.bottom-h, ...exclusions.flatMap(b=>[b.top-h-gap, b.bottom+gap])]
        xs.sort((a,b)=>end ? b-a : a-b)
        ys.sort((a,b)=>foot ? b-a : a-b)
        for (const y of ys) for (const x of xs) {
          const box = {left:x, top:y, right:x+w, bottom:y+h}
          if (x<zone.left || y<zone.top || box.right>zone.right || box.bottom>zone.bottom ||
              exclusions.some(other=>intersects(other,box))) continue
          if (stretch) box.bottom = Math.min(zone.bottom,...exclusions.filter(b=>
            b.left<box.right && b.right>box.left && b.top>=box.bottom).map(b=>b.top-gap))
          return box
        }
      }
      return null
    }
    const place = (node, box) => {
      hide(node, !box)
      if (!box) return
      position(node, box.left, box.top, box.right-box.left, box.bottom-box.top)
      exclusions.push(box)
    }

    const identityWidth = Math.max(252, Math.min(420, 100 + ui.buttons.size*60))
    const inline = slot(bands,identityWidth,34)
    const edgeBox = inline ? null : slot([...sides,...bands],30,26)
    place(ui.edge,edgeBox)
    const panelWidth = Math.min(232, Math.floor(middle.left-stage.left))
    let identity = inline
    if (!identity && ui.open && edgeBox) {
      identity = slot(bands,Math.min(identityWidth, stage.right-stage.left),34) ||
        slot(sides,panelWidth,58,rtl,false,true)
      if (!identity) ui.open = false
    }
    ui.identity.classList.toggle('compact',Boolean(identity && !inline && identity.right-identity.left < 200))
    ui.edge.setAttribute('aria-expanded',String(Boolean(edgeBox && identity)))
    place(ui.identity,identity)
    if (ui.optionsButton.getAttribute('aria-expanded') === 'true') {
      const optionBox = identity && (slot(bands,Math.min(identityWidth,252),62,rtl,false,true) ||
        slot(sides,panelWidth,56,rtl,false,true))
      place(ui.options,optionBox)
    }
    if (settings.dock) { // dock
      let dockBox // dock
      if (ui.dock.open) { // dock
        const height = Math.min(116,Math.floor(middle.top-stage.top)) // dock
        dockBox = panelWidth >= 125 && slot(sides,panelWidth,190,rtl,false,true) || // dock
          height >= 64 && slot(bands,Math.min(660,stage.right-stage.left),height,rtl,true) // dock
        if (!dockBox) ui.dock.close(false,true) // dock
      } // dock
      place(ui.regions.dock, dockBox || slot([bands[1],...sides,bands[0]],106,26,rtl,true)) // dock
    } // dock

    if (settings.inspector) {
      const narrow = panelWidth < 148
      const full = slot([...sides].reverse(),panelWidth,80,!rtl,false,true)
      ui.inspector.layout(narrow,Boolean(full))
      place(ui.regions.inspector, narrow && !ui.inspector.expanded ?
        slot([...sides].reverse(),26,26,!rtl) : full)
    }
    if (settings.diagnostics) {
      const open = ui.diagnostics.expanded
      const wide = (open || panelWidth >= 148) &&
        slot(bands,open ? Math.min(850,stage.right-stage.left) : 252,open ? 76 : 24,rtl,false,open)
      const compact = !open && !wide
      ui.diagnostics.compact(compact)
      place(ui.regions.diagnostics,wide || slot(sides,open ? panelWidth : 26,open ? 76 : 24,rtl,false,open))
    }
    return exclusions
  }

  function clearLabels() {
    lastSight = null
    for (const row of residents.values()) if (row.beacon) hide(row.beacon,true)
  }

  function draw(observed, viewport, exclusions) {
    const tags = [], anchors = []
    for (const [id, row] of residents) {
      const {name, activity, speaking, pending} = row
      const head = name !== observed.eye && observed.head(name)
      const point = head && projectHead(head, observed.view, observed.projection, viewport)
      if (point) anchors.push({id, ...point})
      if (!point || observed.blocked(name, point)) {
        if (row.beacon) hide(row.beacon,true)
        continue
      }
      row.detail = labelDetail(point.headPx, row.detail)
      if (!row.beacon) {
        row.lead = h('i.observer-leader')
        row.nameNode = h('b')
        row.stateNode = h('small')
        row.beacon = h('div.observer-beacon', {'aria-hidden': 'true'}, row.lead,
          h('div.observer-tag', null, h('i.observer-mark'), row.nameNode, row.stateNode))
        ui.regions.labels.append(row.beacon)
      }
      const stateWord = row.detail === 'state' ? (speaking ? 'Speaking' : activity) : ''
      if (row.stateWord !== stateWord) {
        text(row.stateNode, stateWord ? msg(stateWord) : '')
        row.stateWord = stateWord
      }
      text(row.nameNode, msg('{name}', {name}))
      row.nameNode.hidden = row.detail === 'tick'
      row.stateNode.hidden = !stateWord
      row.beacon.classList.toggle('chosen', id === selected)
      row.beacon.classList.toggle('tick', row.detail === 'tick')
      row.beacon.classList.toggle('pending', pending)
      row.beacon.hidden = false
      tags.push({id, ...point})
    }
    const measured = tags.map(tag => {
      const node = residents.get(tag.id).beacon
      return {...tag, width: node.offsetWidth, height: node.offsetHeight}
    })
    const placements = placeLabels(measured, selected, viewport, exclusions, anchors)
    const placed = new Set(placements.map(({id}) => id))
    for (const {id} of tags) if (!placed.has(id)) residents.get(id).beacon.hidden = true
    for (const {id, left, top, right, bottom, x, y} of placements) {
      const {beacon, lead} = residents.get(id)
      const dx = x - (left+right)/2, dy = y - bottom
      beacon.style.transform = `translate3d(${left}px,${top}px,0)`
      lead.style.width = Math.hypot(dx, dy)+'px'
      lead.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`
    }
  }

  // The connection exposes raw snapshots but keeps its packet receive clock
  // private. Track the first frame where a new snapshot reference is visible.
  function observe(s, room) {
    if (telemetry?.session !== s?.session || telemetry?.connection !== room?.connection || !telemetry) {
      telemetry = {session: s?.session, connection: room?.connection, people: s?.people, minds: s?.minds}
      ui.diagnostics.reset()
    }
    return telemetry
  }

  function host(data, now) {
    sync(state())
    if (!active || (!settings.inspector && !settings.diagnostics) || !data?.minds) return
    const room = connection(), s = state(), seen = observe(s, room)
    seen.owner = data.minds
    seen.ownerAt = now
    // The Director packet pairs its private roster with these owner rows.
    seen.ownerIds = s?.minds
    if (s?.minds) { seen.minds = s.minds; seen.mindAt = now }
  }

  function sample(now, drawn, idle) {
    const diagnostics = settings.diagnostics && !ui.regions.diagnostics.hidden
    const inspector = settings.inspector && selected !== null
    if (!diagnostics && !inspector) {
      if (settings.diagnostics) ui.diagnostics.enable(false)
      return
    }
    const room = connection(), s = state(), seen = observe(s, room)
    if (s?.people !== seen.people) { seen.people = s?.people; seen.packetAt = s?.people ? now : null }
    if (s?.minds !== seen.minds) { seen.minds = s?.minds; seen.mindAt = s?.minds ? now : null }
    if (diagnostics) {
      ui.diagnostics.enable(true)
      const rosterAge = ageSince(now, Math.min(seen.packetAt ?? NaN, seen.mindAt ?? NaN))
      ui.diagnostics.draw(now, drawn, idle, s, room?.h?.worldSpeed, seen, rosterAge, room?.live)
    } else if (settings.diagnostics) ui.diagnostics.enable(false)
    if (inspector && !ui.regions.inspector.hidden && ui.inspector.due(now)) {
      const name = residents.get(selected)?.name
      const mind = s?.minds?.[name], ownerMind = seen.ownerIds?.[name]
      const owner = ownerMind && mind && (mind.residentId || name) === (ownerMind.residentId || name) ? seen.owner?.[name] : null
      const events = Array.isArray(s?.events) ? s.events.filter(e => e?.who === name) : null
      ui.inspector.draw(now, {body: s?.people?.[name], mind, owner, events}, {
        bodyAt: seen.packetAt, mindAt: seen.mindAt, ownerAt: seen.ownerAt
      }, room?.live === false)
    }
  }

  function frame(now, drawn, idle, covered, elapsed) {
    if (!drawn && lastSight?.current && !lastSight.current()) clearLabels()
    let laidOut = false
    if (settings.labels && (drawn || pending || covered)) {
      if (drawn || covered) pending = drawn && !covered ? {tries: 0} : null
      if (pending) {
        const observed = picture()
        if (!observed) pending = null
        else if (Math.max(elapsed, performance.now()-now) <= rayBudgetMs || idle && ++pending.tries >= retryLimit) {
          const origin = root.getBoundingClientRect()
          const viewport = bounds(observed.viewport, origin)
          draw(observed, viewport, layout(viewport, origin))
          lastSight = observed
          laidOut = true
          pending = null
        } else if (!idle) pending = null
      }
      if (!laidOut) clearLabels()
    }
    if (!laidOut && (layoutDirty || drawn)) {
      const origin = root.getBoundingClientRect()
      layout(bounds(canvas.getBoundingClientRect(), origin), origin)
    }
    if (settings.inspector || settings.diagnostics) sample(now, drawn, idle || covered)
  }

  function toggle() {
    if (!mounted) return false
    if (failed) {
      failed = false
      if (errorLine) errorLine.hidden = true
      set('enabled', true)
    } else set('enabled', !settings.enabled)
    return true
  }

  function resume() {
    if (mounted) return
    mounted = true
    const owner = ++generation
    master = button(msg('HUD'), () => { if (generation === owner) guard(toggle) }, 'observer-master', {
      'aria-controls': 'observer', 'aria-keyshortcuts': 'Y', title: msg('Toggle observer HUD (Y)')
    })
    master.onpointerdown = e => { if (generation === owner) keepFocus(e) }
    root.onpointerdown = master.onpointerdown
    before.before(master)
    refreshVisibility()
  }

  function dispose() {
    ui?.dock.enable(false) // dock
    mounted = active = false
    generation++
    setFrame(null, null)
    root.hidden = true
    root.onpointerdown = null
    root.replaceChildren()
    master?.remove()
    errorLine?.remove()
    errorLine = master = ui = telemetry = pending = lastSight = null
    residents.clear()
    selected = null
    failed = false
  }

  guard(resume)
  return {sync, follow, escape, toggle, stop, host,
    measure, samples, version: 'observer-bench-1', // bench
    dockSync() { if (active && ui.dock.open) ui.dock.sync() }, // dock
    ownsDock: node => active && settings.dock && ui.regions.dock.contains(node), // dock
    owns: node => mounted && (node === master || active && root.contains(node)),
    clean(on) { if (mounted) { clean = on; refreshVisibility() } },
    interrupt() { if (active && settings.diagnostics) ui.diagnostics.reset() },
    resume, dispose}
}

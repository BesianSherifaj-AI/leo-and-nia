import {button, h, text} from '../ui.js'
import {msg} from '../lang.js'
import {labelDetail, placeLabels, projectHead} from './spatial.js'
import {createInspector} from './inspector.js'
import {createDiagnostics} from './diagnostics.js'
import {ageSince, staleMs} from './signals.js'

const layers = {labels: 'Labels', inspector: 'Inspector', dock: 'Operator dock', diagnostics: 'Diagnostics'}
const defaults = {enabled: false, labels: true, inspector: true, dock: true, diagnostics: false}
const rayBudgetMs = 34

function bounds(node, origin) {
  const {left, top, width, height} = node.getBoundingClientRect()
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

export function createObserver({root, canvas, before, topControls, cameraControls, dockControls, sideControls = () => [],
  prefs, save, redraw, state, picture, connection = () => null, renderer = () => null, setTelemetry = () => {}}) {
  const settings = {...defaults}
  for (const key of Object.keys(settings)) if (typeof prefs?.[key] === 'boolean') settings[key] = prefs[key]
  const residents = new Map()
  let ui, selected = null, clean = false, suspended = false, telemetry, layoutDirty = true, telemetryFailed = false
  function reflow() { layoutDirty = true; redraw() }
  function guard(run, ...args) {
    if (telemetryFailed) return
    try { return run(...args) }
    catch {
      telemetryFailed = true
      setTelemetry(null)
      telemetry = null
      if (ui) for (const key of ['inspector', 'diagnostics']) hide(ui.regions[key], true)
      console.warn('Studio HUD telemetry suspended after an update failed.')
    }
  }
  const telemetryCallbacks = {
    frame: (...args) => guard(sample, ...args), host: (...args) => guard(host, ...args),
    owns: node => guard(() => ui && (ui.regions.inspector.contains(node) || ui.regions.diagnostics.contains(node))),
    close: node => guard(() => (ui.regions.inspector.contains(node) ? ui.inspector : ui.diagnostics).close()),
    interrupt: () => guard(() => { if (settings.diagnostics) ui.diagnostics.reset() })
  }

  const master = button(msg('HUD'), () => toggle(), 'observer-master', {
    'aria-controls': 'observer', 'aria-keyshortcuts': 'Y', title: msg('Toggle observer HUD (Y)')
  })

  function mount() {
    const options = h('div.observer-options', {id: 'observer-options', role: 'group', 'aria-label': msg('HUD layers')})
    options.hidden = true
    const optionsButton = button(msg('Layers'), () => showOptions(options.hidden), '', {
      'aria-controls': 'observer-options', 'aria-expanded': 'false'
    })
    const roster = h('select', {'aria-label': msg('Select resident')})
    roster.onchange = () => choose(roster.value || null)
    const identity = h('div.observer-identity', null, roster, optionsButton)
    const switches = {}, regions = {}
    for (const [key, label] of Object.entries(layers)) {
      const region = regions[key] = h('section.observer-'+key, {id: 'observer-'+key, 'aria-label': msg(label)})
      switches[key] = button(msg(label), () => set(key, !settings[key]), '', {'aria-controls': region.id})
      options.append(switches[key])
    }
    root.append(regions.labels, identity, regions.inspector, regions.dock, regions.diagnostics, options)
    for (const region of [regions.inspector, regions.diagnostics]) {
      region.onpointerdown = e => {
        const focused = document.activeElement
        if (focused?.tagName === 'CANVAS' && focused !== canvas) e.preventDefault()
      }
    }
    const inspector = createInspector(regions.inspector, () => {
      if (inspector.expanded) diagnostics.close(false)
      reflow()
    })
    const diagnostics = createDiagnostics(regions.diagnostics, () => {
      if (diagnostics.expanded) inspector.close(false)
      reflow()
    }, renderer)
    ui = {identity, roster, options, optionsButton, switches, regions, inspector, diagnostics, rosterKey: null}
  }

  function showOptions(on, restoreFocus = false) {
    ui.options.hidden = !on
    ui.optionsButton.setAttribute('aria-expanded', String(on))
    if (restoreFocus) ui.optionsButton.focus()
    reflow()
  }

  function set(key, value) {
    settings[key] = value
    save({...settings})
    refreshVisibility()
  }

  function refreshVisibility() {
    const active = settings.enabled && !clean && !suspended
    master.setAttribute('aria-pressed', String(settings.enabled))
    root.hidden = !active
    if (active && !ui) mount()
    if (active) {
      for (const key of Object.keys(layers)) {
        ui.switches[key].setAttribute('aria-pressed', String(settings[key]))
        ui.regions[key].hidden = !settings[key] || telemetryFailed && (key === 'inspector' || key === 'diagnostics')
      }
      sync()
    }
    if (!active || !settings.inspector && !settings.diagnostics) telemetry = null
    setTelemetry(active && !telemetryFailed && (settings.inspector || settings.diagnostics) ? telemetryCallbacks : null)
    if (!active || !settings.diagnostics) ui?.diagnostics.enable(false)
    if (ui && (!active || !settings.labels)) {
      for (const row of residents.values()) {
        if (row.beacon) row.beacon.hidden = true
        delete row.occluded
        delete row.detail
      }
    }
    if (!active && ui && !ui.options.hidden) showOptions(false)
    if (ui) reflow()
  }

  function sync(s = state(), repaint = true) {
    if (root.hidden) return
    const names = []
    const present = new Set()
    let changed = false
    for (const [name, mind] of Object.entries(s?.minds || {})) {
      const body = s.people?.[name]
      if (!body || body.away) continue
      const id = mind.residentId || name
      present.add(id)
      names.push([id, name])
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
    if (!residents.has(selected) && selected !== null) {
      selected = null
    }
    if (settings.inspector && !telemetryFailed) guard(ui.inspector.select, selected, residents.get(selected)?.name)
    const rosterKey = JSON.stringify(names)
    if (ui.rosterKey !== rosterKey) {
      ui.roster.replaceChildren(h('option', {value: ''}, msg('Select resident')),
        ...names.map(([id, name]) => h('option', {value: id}, name)))
      ui.rosterKey = rosterKey
    }
    if (ui.roster.value !== (selected || '')) ui.roster.value = selected || ''
    if (changed && repaint) redraw()
  }

  function choose(id) {
    if (root.hidden || id !== null && !residents.has(id)) return false
    selected = id
    if (ui.roster.value !== (id || '')) ui.roster.value = id || ''
    if (settings.inspector && !telemetryFailed) guard(ui.inspector.select, id, residents.get(id)?.name)
    redraw()
    return true
  }

  function pick(name) {
    if (root.hidden) return false
    sync()
    for (const [id, row] of residents) if (row.name === name) return choose(id)
    return false
  }

  function escape() {
    if (root.hidden) return false
    if (!ui.options.hidden) {
      showOptions(false, true)
      return true
    }
    if (!telemetryFailed && ((settings.inspector && ui.inspector.close()) || (settings.diagnostics && ui.diagnostics.close()))) return true
    return selected !== null && choose(null)
  }

  function layout(viewport, origin) {
    layoutDirty = false
    const edge = 16, gap = 6, identityHeight = 32, diagnosticsHeight = 24, stripHeight = 44
    const visibleBox = node => {
      if (!node || node.hidden) return null
      if (node.id === 'caption' && !node.classList.contains('on') &&
          (!node.textContent || !Number(node.ownerDocument?.defaultView?.getComputedStyle(node).opacity))) return null
      const box = bounds(node, origin)
      return box.width > 0 && box.height > 0 && box.bottom > viewport.top && box.top < viewport.bottom ? box : null
    }
    const top = visibleBox(topControls), camera = visibleBox(cameraControls)
    const dock = dockControls.map(visibleBox).filter(Boolean)
    const available = Math.max(0, viewport.width - edge*2)
    const left = viewport.left + edge, right = viewport.right - edge
    let identityTop = Math.max(viewport.top + edge, top ? top.bottom + gap : 0)
    let identityWidth = Math.min(252, available)
    if (camera && camera.top < identityTop + identityHeight + gap && camera.bottom > identityTop &&
        camera.right > left && camera.left < left+identityWidth) {
      const beside = camera.left-left-gap
      if (beside >= 160) identityWidth = Math.min(beside, identityWidth)
      else identityTop = camera.bottom + gap
    }
    const topBand = viewport.top + viewport.height*.175
    const bottomBand = viewport.bottom - viewport.height*.175
    const dockEdge = Math.min(viewport.bottom, ...dock
      .filter(box => box.bottom > bottomBand).map(box => box.top-gap))
    const fitsStrip = available > 0 && dockEdge - stripHeight >= bottomBand
    const optionsTop = identityTop + identityHeight + gap
    const optionsBox = ui.options.hidden ? null : bounds(ui.options, origin)
    hide(ui.identity, !identityWidth || identityTop + identityHeight > dockEdge)
    position(ui.identity, left, identityTop, identityWidth)
    position(ui.options, left, optionsTop, identityWidth)
    pixel(ui.options, 'maxHeight', Math.max(0, dockEdge-optionsTop-gap))
    const exclusions = [top, camera, ...dock].filter(Boolean)
    const identityBox = ui.identity.hidden ? null : {left, top: identityTop, right: left+identityWidth, bottom: optionsTop-gap}
    if (identityBox) exclusions.push(identityBox)
    if (optionsBox) exclusions.push(optionsBox)
    function place(key, x, y, width, height) {
      const region = ui.regions[key]
      hide(region, !settings[key] || !width || !height)
      if (region.hidden) return
      position(region, x, y, width, height)
      exclusions.push({left: x, top: y, right: x+width, bottom: y+height})
    }
    place('dock', left, dockEdge-stripHeight, available, fitsStrip ? stripHeight : 0)
    if (!telemetryFailed && (settings.inspector || settings.diagnostics)) guard(() => {
      const obstacles = [...sideControls().map(visibleBox), camera, identityBox, optionsBox].filter(Boolean)
        .sort((a, b) => a.top-b.top)
      const below = (x, w, y, h = Infinity) => obstacles.reduce((top, box) =>
        box.left < x+w && x < box.right && box.bottom > top && box.top < top+h ? box.bottom+gap : top, y)
      const rtl = document.documentElement.dir === 'rtl'
      const allowance = Math.max(0, Math.floor(viewport.width*.175 - edge))
      const narrow = allowance < 148
      const bottom = dockEdge - (settings.dock && fitsStrip ? stripHeight + gap : 0)
      if (settings.inspector) {
        const end = w => rtl ? left : right-w
        const top = Math.max(identityTop, camera?.bottom + gap || 0)
        const fullWidth = Math.min(232, narrow ? available : allowance)
        ui.inspector.layout(narrow, bottom-below(end(fullWidth), fullWidth, top) >= 80)
        const collapsed = narrow && !ui.inspector.expanded
        const width = collapsed ? Math.min(24, allowance) : fullWidth
        const y = below(end(width), width, top, collapsed ? 24 : Infinity)
        place('inspector', end(width), y, width, collapsed ? (bottom-y >= 24 ? 24 : 0) : Math.max(0, bottom-y))
      }
      if (settings.diagnostics) {
        const start = w => rtl ? right-w : left
        const open = ui.diagnostics.expanded
        const wide = Math.min(open && !narrow ? 850 : 252, available)
        const top = Math.max(optionsTop, optionsBox ? optionsBox.bottom+gap : optionsTop)
        const bandY = below(start(wide), wide, top, open ? Math.max(0, topBand-top) : diagnosticsHeight)
        // Collapse to the inline start edge where the top band is too short.
        const edgeHandle = narrow || bandY+(open ? 76 : diagnosticsHeight) > topBand
        const width = edgeHandle ? (open ? Math.min(wide, narrow ? available : allowance) : Math.min(24, available)) : wide
        const y = edgeHandle ? below(start(width), width, top, open ? Infinity : diagnosticsHeight) : bandY
        const height = open ? Math.max(0, Math.min(edgeHandle ? bottom : topBand, bottom)-y) :
          (y+diagnosticsHeight <= bottom ? diagnosticsHeight : 0)
        ui.diagnostics.compact(edgeHandle && !open)
        place('diagnostics', start(width), y, width, height)
      }
    })
    return exclusions
  }

  function draw(frameMs) {
    sync(state(), false)
    const origin = root.getBoundingClientRect(), viewport = bounds(canvas, origin)
    const exclusions = layout(viewport, origin)
    if (!settings.labels) return
    const observed = picture()
    if (!observed) return
    const tags = []
    for (const [id, row] of residents) {
      const {name, activity, speaking, pending} = row
      const head = name !== observed.eye && observed.head(name)
      const point = head && projectHead(head, observed.view, observed.projection, viewport)
      if (!point) delete row.occluded
      if (point && frameMs <= rayBudgetMs) row.occluded = observed.blocked(name, point)
      if (!point || row.occluded !== false) {
        if (row.beacon) row.beacon.hidden = true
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
      text(row.nameNode, name)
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
    const placements = placeLabels(measured, selected, viewport, exclusions)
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
    if ((!settings.inspector && !settings.diagnostics) || !data?.minds) return
    const room = connection(), s = state(), seen = observe(s, room)
    seen.owner = data.minds
    seen.ownerAt = now
    // The Director packet pairs its private roster with these owner rows.
    seen.ownerIds = s?.minds
    if (s?.minds) { seen.minds = s.minds; seen.mindAt = now }
  }

  function sample(now, drawn, idle) {
    if (layoutDirty) {
      const origin = root.getBoundingClientRect()
      layout(bounds(canvas, origin), origin)
    }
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

  function toggle() { set('enabled', !settings.enabled) }

  function resume() {
    suspended = false
    before.before(master)
    refreshVisibility()
  }

  function dispose() {
    suspended = true
    root.hidden = true
    root.replaceChildren()
    master.remove()
    residents.clear()
    selected = null
    telemetry = null
    setTelemetry(null)
    ui = null
  }

  resume()
  return {get active() { return !root.hidden }, draw, sync, pick, escape, toggle,
    owns: node => node === master || root.contains(node),
    clean(on) { clean = on; if (settings.enabled) refreshVisibility() }, resume, dispose}
}

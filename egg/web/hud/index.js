import {button, h, text} from '../ui.js'
import {msg} from '../lang.js'
import {labelDetail, placeLabels, projectHead} from './spatial.js'

const layers = {labels: 'Labels', inspector: 'Inspector', dock: 'Operator dock', diagnostics: 'Diagnostics'}
const defaults = {enabled: false, labels: true, inspector: true, dock: true, diagnostics: false}
const rayBudgetMs = 34

function bounds(node, origin) {
  const {left, top, width, height} = node.getBoundingClientRect()
  return {left: left-origin.left, top: top-origin.top, right: left-origin.left+width,
    bottom: top-origin.top+height, width, height}
}

function position(node, left, top, width, height) {
  node.style.left = left+'px'
  node.style.top = top+'px'
  if (width !== undefined) node.style.width = width+'px'
  if (height !== undefined) node.style.height = height+'px'
}

export function createObserver({root, canvas, before, topControls, cameraControls, dockControls, prefs, save, redraw, state, picture}) {
  const settings = {...defaults}
  for (const key of Object.keys(settings)) if (typeof prefs?.[key] === 'boolean') settings[key] = prefs[key]
  const residents = new Map()
  let ui, selected = null, clean = false, suspended = false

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
    ui = {identity, roster, options, optionsButton, switches, regions, rosterKey: null}
  }

  function showOptions(on, restoreFocus = false) {
    ui.options.hidden = !on
    ui.optionsButton.setAttribute('aria-expanded', String(on))
    if (restoreFocus) ui.optionsButton.focus()
    redraw()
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
        ui.regions[key].hidden = !settings[key]
      }
      sync()
    }
    if (ui && (!active || !settings.labels)) {
      for (const row of residents.values()) {
        if (row.beacon) row.beacon.hidden = true
        delete row.occluded
        delete row.detail
      }
    }
    if (!active && ui && !ui.options.hidden) showOptions(false)
    if (ui) redraw()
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
    if (!residents.has(selected)) selected = null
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
    ui.roster.value = id || ''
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
    return selected !== null && choose(null)
  }

  function layout(viewport, origin) {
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
    const left = viewport.left + edge
    let identityTop = Math.max(viewport.top + edge, top ? top.bottom + gap : 0)
    let identityWidth = Math.min(252, available)
    if (camera && camera.top < identityTop + identityHeight + gap && camera.bottom > identityTop && camera.right > left) {
      const beside = camera.left - left - gap
      if (beside >= 160) identityWidth = Math.min(beside, identityWidth)
      else identityTop = camera.bottom + gap
    }
    const topBand = viewport.top + viewport.height*.175
    const bottomBand = viewport.bottom - viewport.height*.175
    const dockEdge = Math.min(viewport.bottom, ...dock
      .filter(box => box.bottom > bottomBand).map(box => box.top-gap))
    const fitsStrip = available > 0 && dockEdge - stripHeight >= bottomBand
    const diagnosticsTop = identityTop + identityHeight + gap
    const fitsDiagnostics = available > 0 && diagnosticsTop + diagnosticsHeight <= topBand
    const railAllowance = Math.max(0, Math.floor(viewport.width*.175 - edge))
    const railWidth = railAllowance >= 232 ? 232 : Math.min(24, railAllowance)
    const railTop = Math.max(identityTop, camera?.bottom + gap || 0)
    const railHeight = Math.max(0, dockEdge - (settings.dock && fitsStrip ? stripHeight + gap : 0) - railTop)

    ui.identity.hidden = !identityWidth || identityTop + identityHeight > dockEdge
    position(ui.identity, left, identityTop, identityWidth)
    position(ui.options, left, diagnosticsTop, identityWidth)
    ui.options.style.maxHeight = Math.max(0, dockEdge-diagnosticsTop-gap)+'px'
    const exclusions = [top, camera, ...dock].filter(Boolean)
    if (!ui.identity.hidden) exclusions.push({left, top: identityTop, right: left+identityWidth, bottom: diagnosticsTop-gap})
    if (!ui.options.hidden) exclusions.push(bounds(ui.options, origin))
    for (const [key, x, y, width, height] of [
      ['diagnostics', left, diagnosticsTop, identityWidth, fitsDiagnostics ? diagnosticsHeight : 0],
      ['dock', left, dockEdge-stripHeight, available, fitsStrip ? stripHeight : 0],
      ['inspector', viewport.right-edge-railWidth, railTop, railWidth, railHeight]
    ]) {
      const region = ui.regions[key]
      region.hidden = !settings[key] || !width || !height
      if (region.hidden) continue
      position(region, x, y, width, height)
      exclusions.push({left: x, top: y, right: x+width, bottom: y+height})
    }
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
    ui = null
  }

  resume()
  return {get active() { return !root.hidden }, draw, sync, pick, escape, toggle,
    owns: node => node === master || root.contains(node),
    clean(on) { clean = on; if (settings.enabled) refreshVisibility() }, resume, dispose}
}

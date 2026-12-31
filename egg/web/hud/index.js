import {button, h, text} from '../ui.js'
import {msg} from '../lang.js'
import {labelDetail, placeLabels, projectHead, protect, tagSize} from './spatial.js' // look
import {instruments, panelSlots, sheetSlot} from './instruments.js' // look
import {disclosures} from './readings.js' // look
import {createInspector} from './inspector.js'
import {createDiagnostics} from './diagnostics.js'
import {createEvidence} from './evidence.js'
import {pendingRequest, record, residentId} from './signals.js' // look
import {createDock} from './dock.js' // dock

const layers = {labels: msg('Labels'), inspector: msg('Inspector'), dock: msg('Operator dock'), diagnostics: msg('Diagnostics')} // look
const defaults = {enabled: false, labels: true, inspector: true, dock: true, diagnostics: false}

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
const stageGrip = node => node.parentElement?.matches('.stage-grips')
function gripShift(node) {
  const match = /^translate\((-?\d+)px,\s*(-?\d+)px\)$/.exec(node.style.transform ?? '')
  return match ? [Number(match[1]),Number(match[2])] : [0,0]
}

export function createObserver({root, canvas, before, controls, controlRoots = [], storage, redraw, state, picture,
  connection, renderer, setFrame, dockWindow, dockStudio, dockRelease}) { // dock
  const settings = readSettings(storage)
  const residents = new Map()
  let evidence = createEvidence()
  let ui, master, errorLine, lastSight, cachedLayout, sizes, mutations
  let watched = new Set(), diagnosticHeight = 24, live, received
  let selected = null, clean = false, active = false, mounted = false, generation = 0
  let failed = false, layoutDirty = true, gripsMoved = false
  const labelWork = {placements:0, raycasts:0} // bench
  let measuring = false, since = null, timings, work // bench

  function measure(on) { // bench
    if (on && !measuring) {
      timings = [0, 1].map(() => ({ms: new Float64Array(600), count: 0, next: 0, total: 0}))
      work = {placements:0, pictures:0, headItemVisits:0, candidateMaps:0, candidateVisits:0, meshCandidates:0,
        raycasts:0, alphaMisses:0, alphaCanvases:0, styleWrites:0}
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
      ring.total++
      ring.count = Math.min(ring.count+1, ring.ms.length)
    }
  }

  function samples() { // bench
    const copy = ring => ring ? Array.from({length: ring.count}, (_, i) =>
      ring.ms[(ring.next+ring.ms.length-ring.count+i)%ring.ms.length]) : []
    return {frame: copy(timings?.[0]), draw: copy(timings?.[1]), frameTotal: timings?.[0].total ?? 0, drawTotal: timings?.[1].total ?? 0, since}
  }

  function frameHook(now, drawn, idle, covered, elapsed) { // bench
    if (measuring) return timed(timings[0], frame, now, drawn, idle, covered, elapsed)
    return frame(now, drawn, idle, covered, elapsed)
  }

  function drawHook(record) { // bench
    if (!settings.labels) return // bench: keeps the shell's own guard
    if (measuring) return timed(timings[1], record, work, labelWork)
    return record(null, labelWork)
  }

  function reflow() { layoutDirty = true; clearLabels(); redraw() }
  function unwatch() {
    sizes?.disconnect()
    mutations?.disconnect()
    if (sizes) window.removeEventListener('resize', reflow)
    sizes = mutations = cachedLayout = null
    watched.clear()
    diagnosticHeight = 24
  }
  function watch() {
    sizes = new ResizeObserver(entries => guard(() => {
      if (!active) return
      for (const {target,contentRect,borderBoxSize} of entries) if (target === ui.diagnostics.bar && // look
          !ui.diagnostics.contracted && contentRect?.height > 0) {
        diagnosticHeight = Math.max(24,Math.ceil(borderBoxSize?.[0]?.blockSize ?? contentRect.height)) // look
      }
      reflow()
    }))
    window.addEventListener('resize', reflow)
    if (globalThis.MutationObserver) {
      mutations = new MutationObserver(entries => guard(() => {
        if (!active) return
        for (const {target,type,attributeName,oldValue,addedNodes,removedNodes} of entries) {
          if (type === 'childList') {
            if ([...addedNodes,...removedNodes].some(node =>
              node.nodeType === 1 && node !== root && !root.contains(node))) reflow()
          } else if (target.getAttribute(attributeName) !== oldValue) {
            if (attributeName === 'style' && watched.has(target) && stageGrip(target)) {
              gripsMoved = true
              clearLabels()
              redraw()
            } else if (watched.has(target) || target === document.documentElement) reflow()
          }
        }
      }))
      const options = {childList:true,attributes:true,attributeOldValue:true,attributeFilter:['class','style','hidden','dir']}
      for (const node of controlRoots) mutations.observe(node,options)
      mutations.observe(document.documentElement,{attributes:true,attributeOldValue:true,attributeFilter:['dir']})
    }
    reflow()
  }
  function stop(error) {
    if (failed || !mounted) return
    failed = true
    active = false
    ui?.dock.enable(false) // dock
    unwatch()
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
    const identity = h('div.observer-identity', {id: 'observer-identity'}, roster) // look
    const edge = button(msg('HUD'), owned(() => {
      if (!ui.open) fold() // look
      ui.open = !ui.open
      if (!ui.open) showOptions(false)
      reflow()
    }), 'observer-edge', {'aria-label': msg('Observer controls'), 'aria-controls': identity.id, 'aria-expanded': 'false'})
    const switches = {}, regions = {}
    for (const [key, label] of Object.entries(layers)) {
      const region = regions[key] = h('section.observer-'+key, {id: 'observer-'+key, 'aria-label': label}) // look
      switches[key] = button(label, owned(() => set(key, !settings[key])), '', {'aria-controls': region.id}) // look
      options.append(switches[key])
    }
    const status = instruments(options,owned), disclose = disclosures(owned) // look
    identity.append(status.clock,optionsButton) // look
    const inspector = createInspector(regions.inspector, () => {
      if (inspector.expanded) {
        fold('inspector') // look
        if (regions.dock.classList.contains('dock-workspace') && !regions.dock.classList.contains('dock-band')) dock.close(false)
      }
      reflow()
    }, owned, disclose) // look
    const diagnostics = createDiagnostics(regions.diagnostics, () => {
      if (diagnostics.expanded) fold('diagnostics') // look
      reflow()
    }, renderer, owned, disclose) // look
    const dock = createDock(regions.dock, {canvas, connection, storage, windowState: () => ({...dockWindow?.(), observer: settings}), studio: dockStudio, release: dockRelease, reflow, owned, failed: stop}) // dock
    root.append(regions.labels, identity, edge, regions.inspector, regions.dock, regions.diagnostics, options)
    ui = {status, identity, edge, roster, options, optionsButton, switches, regions, inspector, diagnostics, dock, rosterKey: null} // look
  } // look
  function fold(except) { // look
    if (except === 'layers') ui.layersFrom = document.activeElement // look
    else if (except !== 'dock') ui.returnTo = document.activeElement // look
    if (!ui.narrow) return // look
    if (except !== 'inspector') ui.inspector.close(false) // look
    if (except !== 'diagnostics') ui.diagnostics.close(false) // look
    if (except !== 'dock') ui.dock.close(false) // look
    if (except !== 'layers' && (ui.open || !ui.options.hidden)) { ui.open = false; showOptions(false) } // look
  }

  function showOptions(on) {
    if (on) fold('layers') // look
    ui.options.hidden = !on
    if (on && document.activeElement === ui.optionsButton) ui.switches.labels.focus() // look
    ui.optionsButton.setAttribute('aria-expanded', String(on))
    reflow()
  }

  function set(key, value) {
    settings[key] = value
    try { storage.setItem(storageKey, JSON.stringify(settings)) } catch {}
    refreshVisibility()
  }

  function refreshVisibility() {
    const wasActive = active
    active = settings.enabled && !clean && !failed && mounted
    setFrame(active ? owned(frameHook) : null, active && settings.labels ? owned(drawHook) : null) // bench
    master.setAttribute('aria-pressed', String(settings.enabled && !failed))
    root.hidden = !active
    if (active && !ui) mount()
    ui?.dock.enable(active && settings.dock) // dock
    if (active) {
      if (!wasActive) {
        ui.status.receive(received) // look
        ui.inspector.reset()
        ui.diagnostics.reset()
        watch()
      }
      for (const key of Object.keys(layers)) {
        ui.switches[key].setAttribute('aria-pressed', String(settings[key]))
        ui.regions[key].hidden = !settings[key]
      }
      sync(state())
      if (!settings.labels) for (const row of residents.values()) delete row.detail
    } else {
      if (wasActive) {
        unwatch()
        evidence.suspend()
        selected = null
      }
      if (ui) {
        ui.inspector.reset()
        showOptions(false)
        ui.open = false
      }
    }
    if (!active || !settings.diagnostics) ui?.diagnostics.enable(false)
    if (!active || !settings.labels) {
      clearLabels()
    }
    if (ui) reflow()
  }

  function link(s = state(), force = false, packet = false) {
    if (!mounted || failed) return
    const room = connection()
    if (evidence.boundary(room,s,packet)) {
      received = undefined
      selected = null
      for (const row of residents.values()) row.beacon?.remove()
      residents.clear()
      if (ui) {
        ui.status.receive(undefined) // look
        ui.rosterKey = null
        ui.roster.replaceChildren()
        layoutDirty = true
      }
      ui?.inspector.select(null)
      ui?.inspector.reset()
      ui?.diagnostics.reset()
    }
    if (active && (force || live !== room?.live)) {
      live = room?.live
      if (settings.inspector) ui.inspector.link(room?.live)
      if (settings.diagnostics) ui.diagnostics.link(room?.live)
    }
  }

  function snapshot(s) {
    if (!mounted || failed) return
    link(s,false,true)
    received = performance.now()
    if (!active) return
    evidence.snapshot(s)
    ui.status.receive(received) // look
    sync(s)
  }

  function host(data) {
    if (!active) return
    const s = state()
    link(s)
    evidence.host(s,data)
    sync(s)
  }

  function sync(s = state()) {
    if (!mounted || failed) return
    link(s,true)
    if (!active) return
    const minds = evidence.minds(s)
    const present = new Set()
    let changed = false
    for (const [name, mind] of Object.entries(minds || {})) {
      const body = s.people?.[name]
      const id = residentId(mind)
      if (!record(body) || !id) continue
      present.add(id)
      const previous = residents.get(id)
      const observed = evidence.body(s,name,id)
      const away = observed?.away === true, asleep = observed?.asleep === true
      const speaking = observed?.speaking === true // look
      const pending = settings.labels && pendingRequest(evidence.matchedOwner(connection(),name,id)) // look
      const row = previous || {}
      if (row.name !== name || row.speaking !== speaking || row.pending !== pending || row.away !== away || row.asleep !== asleep) { // look
        changed = true
        Object.assign(row, {name, speaking, pending, away, asleep}) // look
        residents.set(id, row)
      }
    }
    for (const [id, row] of residents) if (!present.has(id)) {
      row.beacon?.remove()
      residents.delete(id)
      changed = true
    }
    if (!present.has(selected)) selected = null
    const names = [[null, null], ...[...present].map(id => [id, residents.get(id).name, residents.get(id).away])]
    const rosterKey = JSON.stringify(names)
    if (ui.rosterKey !== rosterKey) {
      ui.buttons = new Map(names.map(([id, name, away]) => {
        const label = away ? msg('{name} · away',{name}) : name ? msg('{name}',{name}) : msg('Nobody')
        return [id, button(label,owned(() => choose(id)),'',{'data-resident':id ?? '',title:label})]
      }))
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
    if (fromHud) { // look
      const control = ui?.optionsButton.getAttribute('aria-expanded') === 'true' ? ui.optionsButton : // look
        ui?.open ? ui.edge : ui?.inspector.expanded ? ui.inspector.handle : ui?.diagnostics.expanded ? ui.diagnostics.handle : null // look
      if (control && control === (control === ui.optionsButton ? ui.layersFrom : ui.returnTo)) { // look
        if (control === ui.optionsButton) hide(ui.identity,false) // look
        control.focus() // look
      } // look
      else canvas.focus() // look
    } // look
    if (!active) return fromHud
    if (ui.optionsButton.getAttribute('aria-expanded') === 'true') { showOptions(false); return true }
    if (ui.open) { ui.open = false; reflow(); return true }
    if (ui.inspector.close(false) || ui.diagnostics.close(false)) return true
    return selected !== null && choose(null) || fromHud
  }

  function measureLayout(viewport, origin) {
    layoutDirty = false
    const candidates = [...new Set(controls().filter(Boolean))]
    const nodes = new Set([...controlRoots,root,canvas,ui.diagnostics.bar,...candidates])
    for (const node of watched) if (!nodes.has(node)) sizes.unobserve(node)
    for (const node of nodes) if (!watched.has(node)) {
      sizes.observe(node)
      if (node !== root && node !== canvas && node !== ui.diagnostics.bar && !controlRoots.includes(node)) {
        mutations?.observe(node,{attributes:true,attributeOldValue:true,attributeFilter:['style','hidden','class','open']})
      }
    }
    watched = nodes
    return candidates.flatMap(node => {
      if (node.hidden || node.matches('dialog') && !node.open || node.id === 'caption' && !node.classList.contains('on')) return []
      const style = globalThis.getComputedStyle?.(node)
      const fixed = node.id === 'newScreen' || node.matches('.layout-edge') // look
      if (style?.display === 'none' || !fixed && (style?.visibility === 'hidden' || style?.opacity === '0')) return [] // look
      const box = bounds(node.getBoundingClientRect(), origin)
      if (!box.width || !box.height) return []
      if (stageGrip(node)) return [{node,box,shift:gripShift(node)}]
      return intersects(box, viewport) ? [{box}] : []
    })
  }

  function layout(viewport, rtl, measured) {
    gripsMoved = false
    const gap = 4, edge = 5, {left, right, top, bottom, width, height} = viewport
    const stage = {left: left+edge, right: right-edge, top: top+edge, bottom: bottom-edge}
    const middle = {left: left+width*.175, right: right-width*.175, top: top+height*.175, bottom: bottom-height*.175}
    const bands = [{...stage, bottom: middle.top}, {...stage, top: middle.bottom}]
    const sides = [{...stage, right: middle.left}, {...stage, left: middle.right}]
    if (rtl) sides.reverse()
    const exclusions = measured.flatMap(({node,box,shift}) => {
      if (!node) return [box]
      // Stage grips move by translation within their measured boxes.
      const [x,y] = gripShift(node), dx = x-shift[0], dy = y-shift[1]
      const moved = {left:box.left+dx,right:box.right+dx,top:box.top+dy,bottom:box.bottom+dy}
      return intersects(moved,viewport) ? [moved] : []
    })

    function slot(zones, w, h, end = rtl, foot = false, stretch = false) {
      let tallest = null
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
          if (stretch !== 'tallest') return box
          box.bottom = Math.max(box.bottom,y+h)
          if (!tallest || box.bottom-y > tallest.bottom-tallest.top) tallest = box
        }
      }
      return tallest
    }
    const place = (node, box) => {
      hide(node, !box)
      if (!box) return
      position(node, box.left, box.top, box.right-box.left, box.bottom-box.top)
      exclusions.push(box)
    }

    const identityWidth = Math.max(328, Math.min(448, 208 + ui.buttons.size*60)) // look
    ui.narrow = width < 700 || height <= 405 // look
    if (ui.narrow && ui.dock.open && (ui.open || ui.inspector.expanded || ui.diagnostics.expanded || !ui.options.hidden)) fold('dock') // look
    const inline = !ui.narrow && slot(bands,identityWidth,32) // look
    const edgeBox = inline ? null : slot([...sides,...bands,stage],30,26)
    place(ui.edge,edgeBox)
    const panelWidth = Math.min(232, Math.floor(middle.left-stage.left))
    let identity = inline
    if (!identity && ui.open && edgeBox) {
      identity = sheetSlot(slot,stage,bands,sides,panelWidth,rtl) || // look
        slot(sides,panelWidth,74,rtl,false,true) || slot(bands,Math.min(288,width-10),44,rtl,false,true) ||
        sheetSlot(slot,stage,bands,sides,panelWidth,rtl,true)
    }
    ui.identity.classList.toggle('compact',Boolean(identity && !inline)) // look
    ui.edge.setAttribute('aria-expanded',String(Boolean(edgeBox && identity)))
    place(ui.identity,identity)
    if (ui.optionsButton.getAttribute('aria-expanded') === 'true') {
      if (ui.narrow && identity) { exclusions.pop(); hide(ui.identity,true) } // look
      const optionBox = ui.narrow && identity || sheetSlot(slot,stage,bands,sides,panelWidth,rtl,true) // look
      place(ui.options,optionBox)
      if (optionBox) {
        ui.options.style.maxHeight = ui.options.style.height
        ui.options.style.height = 'auto'
      }
    }
    let dockSide, inspectorWidth = panelWidth
    const middleDock = settings.dock && ui.dock.open && width >= 700 && width < 1000 && height >= 560
    const bandDock = settings.dock && ui.dock.open && !middleDock && (width < 1000 || height < 560)
    ui.regions.dock.classList.toggle('dock-workspace',Boolean(middleDock || bandDock))
    ui.regions.dock.classList.toggle('dock-band',Boolean(bandDock))
    if (settings.dock) { // dock
      let wideDock
      if (ui.dock.open && (middleDock || width >= 1000 && !bandDock)) {
        const edgeWidth = 404
        const wideSides = [{...stage,right:stage.left+edgeWidth}, {...stage,left:stage.right-edgeWidth}]
        if (rtl) wideSides.reverse()
        const dockHeight = box => box ? box.bottom-box.top : 0
        const wanted = middleDock ? 480 : 520
        wideDock = slot([wideSides[1]],364,88,!rtl,false,'tallest')
        dockSide = 1
        if (dockHeight(wideDock) < wanted) {
          const start = slot([wideSides[0]],364,88,rtl,false,'tallest')
          if (dockHeight(start) > dockHeight(wideDock)) { wideDock = start; dockSide = 0 }
        }
        if (middleDock && dockHeight(wideDock) < wanted) for (const side of [1,0]) {
          const inset = slot([wideSides[side]],340,88,side === 1 ? !rtl : rtl,false,'tallest')
          if (dockHeight(inset) > dockHeight(wideDock)) { wideDock = inset; dockSide = side }
        }
        if (wideDock && !middleDock) {
          const oppositeSpace = (dockSide === 1) !== rtl ? wideDock.left-stage.left : stage.right-wideDock.right
          inspectorWidth = Math.min(panelWidth,Math.max(168,Math.floor(oppositeSpace-width/2)))
        } else if (!wideDock) dockSide = undefined
      }
      let dockBox = wideDock
      let overlay = stage
      if (bandDock) {
        // Below 534px the percentage cap leaves less than 240px.
        const limit = Math.floor(height*.45)
        overlay = {...stage,top:Math.max(stage.top,stage.bottom-limit)}
        for (const h of new Set([limit,Math.min(limit,240)])) {
          for (const w of [660,420,300,232,176]) {
            dockBox = slot([stage],Math.min(w,width-10),h,rtl,true)
            if (dockBox) break
          }
          if (dockBox) break
        }
      } else {
        dockBox ||= panelWidth >= 200 && slot(sides,panelWidth,190,rtl,false,true) || // dock
          [116,88,64].flatMap(h=>[660,420,300,232,176].map(w=>[w,h])) // dock
            .reduce((box,[w,h])=>box || slot(bands,w,h,rtl,true),null) // dock
        if (!dockBox && panelWidth >= 200) dockBox = sheetSlot(slot,stage,bands,sides,panelWidth,rtl)
        if (height >= 420) dockBox ||= slot([stage],Math.min(420,width-10),88,rtl,true,true) // look
      }
      ui.dock.fit(Boolean(dockBox)) // dock
      place(ui.regions.dock, ui.dock.open ? dockBox || overlay : slot([bands[1],...sides,bands[0]],106,26,rtl,true) ||
        slot([...sides,...bands],54,26,rtl,true) || slot([stage],54,26,rtl,true)) // dock
      if (ui.dock.open && !dockBox) { // dock
        for (const control of [ui.edge,ui.identity,ui.options,ui.regions.inspector,ui.regions.diagnostics]) hide(control,true)
        return exclusions
      }
    } // dock

    panelSlots({ui,settings,slot,place,stage,bands,sides,panelWidth,inspectorWidth,rtl,narrow:ui.narrow,diagnosticHeight,dockSide,middleDock}) // look
    return exclusions
  }

  function clearLabels() {
    lastSight = null
    for (const row of residents.values()) if (row.beacon) hide(row.beacon,true)
  }

  function draw(observed, viewport, exclusions) {
    const tags = [], anchors = []
    for (const [id, row] of residents) {
      const {name} = row // look
      const head = !row.away && name !== observed.eye && observed.head(name)
      const point = head && projectHead(head, observed.view, observed.projection, viewport)
      protect(anchors,point,evidence.body(state(),name,id),observed,viewport) // look
      if (!point || observed.blocked(name, point)) {
        if (row.beacon) hide(row.beacon,true)
        continue
      }
      row.detail = labelDetail(point.headPx, row.detail)
      tags.push({id, ...point, ...tagSize(row,ui.regions.labels,id === selected,ui.status.stale)}) // look
    }
    const placements = placeLabels(tags,selected,viewport,exclusions,anchors) // look
    if (placements.length) { labelWork.placements++; if (measuring) work.placements++ }
    const placed = new Set(placements.map(({id}) => id))
    for (const {id} of tags) if (!placed.has(id)) hide(residents.get(id).beacon,true)
    for (const {id, left, top, right, bottom, x, y} of placements) {
      const {beacon, lead} = residents.get(id)
      hide(beacon,false) // look
      const dx = x - (left+right)/2, dy = y - bottom
      const styles = [[beacon,'transform',`translate3d(${left}px,${top}px,0)`],
        [lead,'width',Math.hypot(dx,dy)+'px'],[lead,'transform',`rotate(${Math.atan2(dy,dx)}rad)`]]
      for (const [node,key,value] of styles) if (node.style[key] !== value) {
        node.style[key] = value
        if (measuring) work.styleWrites++
      }
    }
  }

  function sample(now, drawn, idle) {
    const diagnostics = settings.diagnostics && !ui.regions.diagnostics.hidden
    const inspector = settings.inspector && selected !== null
    if (!diagnostics && !inspector) {
      if (settings.diagnostics) ui.diagnostics.enable(false)
      return
    }
    const room = connection(), s = state()
    if (diagnostics) {
      ui.diagnostics.enable(true)
      ui.diagnostics.draw(now,drawn,idle,room?.live && room.role === 'host' ? s : null,evidence,room?.live)
    } else if (settings.diagnostics) ui.diagnostics.enable(false)
    if (inspector && !ui.regions.inspector.hidden && ui.inspector.due(now)) {
      const resident = evidence.resident(s,room,residents.get(selected)?.name,selected)
      if (resident) ui.inspector.draw(now,resident,s.time,s)
    }
  }

  function geometry(pictureRect) {
    const rtl = document.documentElement.dir === 'rtl'
    const changed = pictureRect && ['left','top','width','height'].some(key => pictureRect[key] !== cachedLayout?.pictureRect?.[key])
    if (!cachedLayout || layoutDirty || changed || cachedLayout.rtl !== rtl) {
      if (lastSight) clearLabels()
      const origin = root.getBoundingClientRect()
      const viewport = bounds(pictureRect ?? canvas.getBoundingClientRect(),origin)
      const measured = measureLayout(viewport,origin)
      cachedLayout = {viewport,rtl,pictureRect,measured,exclusions:layout(viewport,rtl,measured)}
    } else if (gripsMoved) cachedLayout.exclusions = layout(cachedLayout.viewport,rtl,cachedLayout.measured)
    return cachedLayout
  }

  function frame(now, drawn, idle, covered) {
    link()
    ui.status.sample(now,connection(),settings.inspector && ui.inspector.frozen) // look
    if (settings.inspector) ui.inspector.feed(ui.status)
    if (!drawn && lastSight?.current && !lastSight.current()) clearLabels()
    const observed = settings.labels && drawn && !covered && picture()
    if (observed) {
      const {viewport,exclusions} = geometry(observed.viewport)
      draw(observed,viewport,exclusions)
      lastSight = observed
    } else {
      if (drawn || covered) clearLabels()
      geometry()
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
    root.onpointerdown = e => {
      if (generation === owner && (e.target?.closest?.('button') ||
          document.activeElement?.tagName === 'CANVAS' && document.activeElement !== canvas)) keepFocus(e)
    }
    before.before(master)
    refreshVisibility()
  }

  function dispose() {
    ui?.dock.enable(false) // dock
    mounted = active = false
    generation++
    unwatch()
    setFrame(null, null)
    root.hidden = true
    root.onpointerdown = null
    root.replaceChildren()
    master?.remove()
    errorLine?.remove()
    errorLine = master = ui = lastSight = null
    received = undefined
    evidence = createEvidence()
    residents.clear()
    selected = null
    failed = false
  }

  function saveBenchPreferences() { // bench
    const saved = {...settings}, raw = storage.getItem(storageKey), resident = selected
    return () => {
      Object.assign(settings, saved)
      if (raw === null) storage.removeItem(storageKey)
      else storage.setItem(storageKey, raw)
      refreshVisibility()
      if (resident && active) choose(resident)
    }
  }

  guard(resume)
  return {sync, snapshot, link, follow, escape, toggle, stop, host,
    measure, samples, cost: () => work ? {...work} : null, labelWork: () => ({...labelWork}), saveBenchPreferences, version: 'observer-bench-2', // bench
    enabled: () => mounted && settings.enabled && !failed,
    dockSync(snapshotOnly) { if (active && ui.dock.open) ui.dock.sync(snapshotOnly) }, // dock
    dockPage() { if (active && ui.dock.open) ui.dock.pageChanged() }, // dock
    ownsDock: node => active && settings.dock && ui.regions.dock.contains(node), // dock
    owns: node => mounted && (node === master || active && root.contains(node)),
    clean(on) { if (mounted) { clean = on; refreshVisibility() } },
    interrupt() { if (active && settings.diagnostics) ui.diagnostics.reset() },
    resume, dispose}
}

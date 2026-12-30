import {button, h, text} from '../ui.js'
import {msg} from '../lang.js'
import {controlProblem, createDockControls, settingsAddress} from './controls.js'
import {createValueReader} from './dock-values.js'
import {dockStyle} from './dock-style.js'
import {indexCatalogue, isKnown, resultRowHeight, resultWindow, sameValue, searchCatalogue} from './search.js'

const catalogue = new URL('./catalog.json', import.meta.url)
const data = value => msg('{value}', {value})
const known = value => isKnown(value) ? data(value) : msg('Unknown')

function scopeName(scope) {
  return ({
    world: msg('World'), window: msg('This window'), resident: msg('Resident'),
    stream: msg('Stream'), stage: msg('Stage'), device: msg('Device')
  })[scope] ?? msg('Unknown')
}

function timingName(timing) {
  return ({
    live: msg('Live'), 'next tick': msg('Next tick'), restart: msg('Restart'),
    reload: msg('Reload'), 'read-only': msg('Read only')
  })[timing] ?? msg('Unknown')
}

function riskName(risk) {
  return ({
    none: msg('None'), reversible: msg('Reversible'), consequential: msg('Consequential'),
    destructive: msg('Destructive')
  })[risk] ?? msg('Unknown')
}

function valueName(value) {
  if (!isKnown(value)) return msg('Unknown')
  if (typeof value === 'boolean') return value ? msg('On') : msg('Off')
  if (value === '') return msg('Empty')
  return data(typeof value === 'object' ? JSON.stringify(value) : value)
}

function provenance(readback) {
  switch (readback.source) {
    case 'world': return msg('Read back from the world at tick {tick}', {tick: readback.tick})
    case 'studio': return msg('Latest Studio world snapshot')
    case 'saved': return msg('This window’s saved value')
    case 'configured': return msg('This window’s configured value')
    case 'window': return msg('This window’s current value')
    default: return msg('Cannot be read here')
  }
}

function problemText(code) {
  switch (code) {
    case 'group': return msg('Search for this group’s individual settings to edit them.')
    case 'unknown_limits': return msg('The control’s type or limits are incomplete.')
    case 'clear_weather': return msg('Choose non-clear weather before changing its duration.')
    case 'manual_goal': return msg('Set Goal mode to Manual before changing manual progress.')
    default: return ''
  }
}

function receiptText(status) {
  switch (status?.phase) {
    case 'sent': return msg('Sent to the settings client. Waiting for the world.')
    case 'acknowledged': return status.tick == null ? msg('Acknowledged. Waiting for readback.')
      : msg('Applied at tick {tick}. Waiting for readback.', {tick: status.tick})
    case 'confirmed':
      if (status.updated) return msg('The world value changed again. Showing the latest readback.')
      if (status.tick == null) return msg('Already set. Confirmed by world readback.')
      return status.normalized ? msg('Applied at tick {tick}. The world adjusted the value.', {tick: status.tick})
        : msg('Applied at tick {tick}. Confirmed by world readback.', {tick: status.tick})
    case 'timeout': return msg('No answer in time. Showing the last world readback while the connection checks the outcome.')
    case 'refused': return msg('Change refused · {reason}', {reason: failureReason(status.code)})
    default: return ''
  }
}

function failureReason(code) {
  return ({
    invalid_value: msg('Invalid value'), unknown_key: msg('Unknown setting'),
    forbidden: msg('Owner access required'), stale_revision: msg('The world changed first'),
    wrong_epoch: msg('The world session changed'), dependency_conflict: msg('A linked setting conflicts'),
    unsafe_batch: msg('The owner could not apply these changes together'), unavailable: msg('The owner is unavailable'),
    expired: msg('The request expired'), busy: msg('The owner is busy'),
    id_conflict: msg('The request ID conflicts'), no_effect: msg('The owner reports no effect'),
    not_seen: msg('The owner did not receive the change'), outcome_unknown: msg('The outcome could not be recovered'),
    world_changed: msg('The world session changed before sending'), superseded: msg('A newer edit replaced this one')
  })[code] ?? known(code)
}

function changeLocation(row) {
  if (row.route.startsWith('page:') || row.route.startsWith('command:')) {
    return [
      h('p', null, msg('Change it in: {path}', {path: known(row.menu_path)})),
      h('p', null, msg('Not connected to this dock yet'))
    ]
  }
  if (row.id === 'settings.wishes') return h('p', null, msg('No behavior-changing owner route was found.'))
  if (row.scope === 'resident') return h('p', null, msg('This resident option has no owner settings route.'))
  return h('p', null, msg('The catalogue has no write route for this option.'))
}

function optionDetails(row) {
  const range = isKnown(row.min) || isKnown(row.max)
    ? msg('{min} to {max}', {min: known(row.min), max: known(row.max)}) : msg('Unknown')
  return [
    h('p.dock-meta', null, msg('Menu path: {path}', {path: known(row.menu_path)})),
    h('p.dock-meta', null, msg('Unit: {unit} · Range: {range} · Step: {step}', {unit: known(row.unit), range, step: known(row.step)})),
    h('p.dock-meta', null, msg('Default: {value} · Apply: {timing}', {value: valueName(row.default), timing: timingName(row.apply)}))
  ]
}

function editorFor(row, submit, owned) {
  const reset = isKnown(row.default) && button(msg('Reset to default'), owned(() => commit(row.default)))
  let input, main, draft = false, value
  const label = msg('New value for {label}', {label: row.label})
  if (row.type === 'toggle') {
    main = button(msg('Off'), owned(() => commit(!value.next)), '', {role: 'switch', 'aria-label': label})
  } else if (row.type === 'choice') {
    input = h('select', {'aria-label': label}, h('option', {value: '', disabled: true}, msg('Select a choice')),
      row.choices.map((choice, index) => h('option', {value: String(index)}, valueName(choice))))
  } else {
    const number = row.type === 'number'
    input = h('input', {type: number ? 'number' : 'text', 'aria-label': label,
      min: number ? row.min : undefined, max: number ? row.max : undefined,
      step: number ? isKnown(row.step) ? row.step : 'any' : undefined,
      maxLength: number ? undefined : row.max})
  }
  if (input) {
    input.oninput = () => { draft = true }
    input.onchange = input.oninput
    main = button(msg('Apply'), owned(() => {
      if (row.type === 'choice' && input.value === '') return
      commit(row.type === 'choice' ? row.choices[Number(input.value)] :
        row.type === 'number' ? input.value === '' ? NaN : Number(input.value) : input.value)
    }))
    input.onkeydown = owned(event => {
      if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); main.click() }
    })
  }
  function commit(next) {
    draft = false
    submit(next)
  }
  const node = h('div.dock-editor', null, input, main, reset)
  return {node, update(active, status, disabled, discard) {
    const pending = ['sent', 'acknowledged'].includes(status?.phase)
    value = {next: pending ? status.requested : active}
    main.disabled = disabled
    if (input) {
      input.disabled = disabled
      if (disabled || discard) draft = false
      if (!draft) {
        const index = row.type === 'choice' ? row.choices.indexOf(active) : -1
        const next = row.type === 'choice' ? index < 0 ? '' : String(index) : isKnown(active) ? String(active) : ''
        if (input.value !== next) input.value = next
      }
    } else {
      main.setAttribute('aria-checked', String(active === true))
      text(main, isKnown(active) ? valueName(active) : msg('Waiting for readback'))
    }
    if (reset) reset.disabled = disabled || !pending && sameValue(active, row.default)
  }}
}

const events = ['pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'pointerover', 'pointerout',
  'mousedown', 'mouseup', 'mousemove', 'click', 'dblclick', 'contextmenu', 'wheel',
  'touchstart', 'touchmove', 'touchend', 'touchcancel', 'input', 'change', 'keypress', 'keyup']
const stopEvent = event => event.stopPropagation()

export function createDock(region, {canvas, connection, storage, windowState, reflow, owned, failed}) {
  let panel, records, enabled = false
  const handle = button(msg('Control dock'), owned(open), 'dock-handle', {
    'aria-expanded': 'false', 'aria-controls': 'observer-dock-panel'
  })
  for (const type of events) region['on'+type] = stopEvent
  region.onkeydown = owned(event => {
    stopEvent(event)
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault()
      close()
      canvas.focus()
    }
  })
  region.append(handle)

  function link() {
    const room = connection()
    return room?.live ? [room, room.connection, room.s?.session] : null
  }

  function sync() {
    if (!panel) return
    const next = link()
    if (!sameValue(next?.slice(1), panel.link?.slice(1)) || next?.[0] !== panel.link?.[0]) {
      panel.link = next
      panel.controls?.invalidate()
      panel.refresh?.()
    }
  }

  async function load(context) {
    try {
      if (!records) {
        const response = await fetch(catalogue, {signal: context.abort.signal})
        if (panel !== context) return
        if (!response.ok) throw Error('catalogue')
        const entries = await response.json()
        if (panel !== context) return
        records = indexCatalogue(entries)
      }
      if (panel === context) setup(context, records)
    } catch (error) {
      if (panel !== context) return
      if (records) { failed(error); return }
      text(context.notice, msg('Could not load the settings catalogue. Close and reopen the dock to try again.'))
    }
  }

  function open() {
    if (!enabled || panel) return
    const abort = new AbortController()
    const search = h('input.dock-search', {type: 'search', placeholder: msg('Search options and commands'),
      'aria-label': msg('Search options and commands'), autocomplete: 'off'})
    const done = button(msg('Close'), owned(() => { close(); handle.focus() }), '', {'aria-label': msg('Close control dock')})
    const notice = h('p.dock-status', {role: 'status'}, msg('Loading the settings catalogue…'))
    const root = h('div.dock-panel', {id: 'observer-dock-panel'}, h('div.dock-toolbar', null, search, done), notice)
    const context = {abort, root, search, notice, link: link()}
    panel = context
    handle.hidden = true
    handle.setAttribute('aria-expanded', 'true')
    region.classList.toggle('is-open', true)
    region.append(h('style', {textContent: dockStyle}), root)
    search.focus({preventScroll: true})
    reflow()
    if (panel === context) void load(context)
  }

  function close(requestLayout = true, restoreFocus = false) {
    if (!panel) return false
    const context = panel
    panel = null
    context.abort.abort()
    context.controls?.close()
    context.resize?.disconnect()
    if (restoreFocus && context.root.contains(document.activeElement)) canvas.focus({preventScroll: true})
    region.replaceChildren(handle)
    handle.hidden = false
    handle.setAttribute('aria-expanded', 'false')
    region.classList.toggle('is-open', false)
    if (requestLayout) reflow()
    return true
  }

  function setup(context, index) {
    const {root, search, notice} = context
    const rows = h('div.dock-rows'), spacer = h('div', {'aria-hidden': 'true'})
    const list = h('div.dock-results', {role: 'listbox', tabindex: '0', 'aria-label': msg('Search results')}, spacer, rows)
    const detail = h('div.dock-detail', {tabindex: '0', role: 'region', 'aria-label': msg('Selected result details')})
    const count = h('span', {role: 'status'})
    const filters = {}
    const changedOnly = h('input', {type: 'checkbox', onchange: owned(() => filter(true))})
    const pick = (key, label, convert) => {
      const values = [...new Set(index.map(row => row[key]).filter(isKnown))].sort()
      const input = h('select', {'aria-label': label, onchange: owned(() => filter(true))},
        h('option', {value: ''}, label), values.map(value => h('option', {value}, convert(value))))
      filters[key] = input
      return input
    }
    const fields = h('div.dock-filter-fields', null,
      pick('category', msg('Category'), data), pick('scope', msg('Where it lives'), scopeName),
      pick('apply', msg('Apply timing'), timingName), pick('risk', msg('Risk'), riskName),
      h('label.dock-changed', null, changedOnly, msg('Changed from default')))
    const options = h('details.dock-filters', null, h('summary', null, msg('Filters'), ' · ', count), fields)
    notice.remove()
    root.append(options, h('div.dock-body', null, list, detail))
    let view = [], selected = null, shown, start = -1, end = -1, drawnView
    const idAt = position => 'dock-result-'+position
    const state = () => !!context.link && connection()?.live && connection()?.role === 'host'
    const controls = createDockControls(connection()?.settings, {connected: state, changed: owned(changed)})
    const values = createValueReader(controls, connection, windowState, storage)
    context.controls = controls
    context.refresh = changed

    function changed(id) {
      if (!context.controls || panel !== context) return
      values.refresh()
      if (changedOnly.checked) filter(false)
      else drawDetail(id === selected)
    }

    function drawList() {
      const range = resultWindow(view.length, list.scrollTop, list.clientHeight)
      const active = view.findIndex(row => row.id === selected)
      if (drawnView !== view || range.first !== start || range.end !== end) {
        start = range.first; end = range.end; drawnView = view
        rows.style.top = start*resultRowHeight+'px'
        rows.replaceChildren(...view.slice(start, end).map((row, offset) => {
          const position = start+offset
          return h('div.dock-result', {id: idAt(position), role: 'option',
            'aria-posinset': position+1, 'aria-setsize': view.length, 'aria-selected': String(row.id === selected),
            onclick: owned(() => { list.focus({preventScroll: true}); select(position) })},
          h('b', null, known(row.label)), h('small', null, row.group === 'commands'
            ? msg('Command · {risk}', {risk: riskName(row.risk)})
            : msg('{category} · {scope}', {category: known(row.category), scope: scopeName(row.scope)})))
        }))
      }
      if (active >= start && active < end) list.setAttribute('aria-activedescendant', idAt(active))
      else list.removeAttribute('aria-activedescendant')
      for (const child of rows.children) child.setAttribute('aria-selected', String(child.id === idAt(active)))
    }

    function drawDetail(discard = false) {
      const row = view.find(candidate => candidate.id === selected)
      if (!row) {
        shown = null
        detail.replaceChildren(h('p', null, msg('No matching results')))
        return
      }
      const address = settingsAddress(row)
      if (shown?.row !== row) {
        detail.scrollTop = 0
        const info = h('p.dock-value'), source = h('p.dock-meta'), problem = h('p.dock-meta')
        const guidance = h('p.dock-meta')
        const status = h('p.dock-status', {role: 'status'})
        const writable = address && !['group', 'unknown_limits'].includes(controlProblem(row))
        const editor = writable && editorFor(row, next => {
          void controls.apply(row, next).then(owned(result => {
            if (shown?.row !== row) return
            drawDetail(true)
            if (!result.ok && ['invalid_value', 'unavailable'].includes(result.code) &&
                controls.status(row)?.phase !== 'refused') text(status, msg('Change refused · {reason}', {reason: failureReason(result.code)}))
          }), failed)
          drawDetail(true)
        }, owned)
        detail.replaceChildren(h('h3', null, known(row.label)), h('p.dock-meta', null,
          msg('{category} · {scope} · Risk: {risk}', {category: known(row.category), scope: scopeName(row.scope), risk: riskName(row.risk)})),
        ...(row.group === 'commands' ? [
          h('p', null, msg('Owner command. Execution is unavailable in this dock.')),
          h('p.dock-meta', null, msg('Menu path: {path}', {path: known(row.menu_path)}))
        ] : [info, source, ...optionDetails(row)]),
        editor && editor.node, status, problem, guidance,
        h('p', null, msg('Effect: {effect}', {effect: known(row.effect)})),
        ...(row.group === 'options' && !address ? [changeLocation(row)].flat() : []))
        shown = {row, info, source, editor, status, problem, guidance}
      }
      if (row.group === 'commands') return
      const reading = values.read(row)
      text(shown.info, msg('Current: {value}', {value: valueName(reading.value)}))
      text(shown.source, provenance(reading))
      if (!address) return
      const state = controls.status(row), snapshot = controls.snapshot(row), problem = controlProblem(row, snapshot)
      const ready = controls.isConnected() && snapshot && isKnown(reading.value)
      const weatherPeer = row.id === 'sky.stay' ? 'sky.weather' : row.id === 'sky.weather' ? 'sky.stay' : ''
      const peer = weatherPeer && controls.status({id: weatherPeer})
      const linkedPending = peer && ['sent', 'acknowledged', 'timeout'].includes(peer.phase)
      text(shown.status, receiptText(state))
      text(shown.problem, problem ? problemText(problem) : !ready ? msg('Waiting for an authoritative world readback.')
        : linkedPending ? msg('Waiting for the linked weather change.') : '')
      text(shown.guidance, ['sky.hour', 'sky.rate'].includes(row.id) ? msg('Changing this switches off PC clock sync.')
        : row.id === 'sky.weather' ? msg('Uses the current weather duration. Clearing the weather clears its duration.') : '')
      shown.editor?.update(reading.value, state, !ready || !!problem || !!linkedPending || state?.phase === 'timeout', discard)
    }

    function select(position, scroll = true) {
      const row = view[position]
      if (!row) return
      values.refresh()
      selected = row.id
      const top = position*resultRowHeight, bottom = top+resultRowHeight
      if (scroll && top < list.scrollTop) list.scrollTop = top
      else if (scroll && bottom > list.scrollTop+list.clientHeight) list.scrollTop = bottom-list.clientHeight
      drawList()
      drawDetail()
    }

    function filter(reset) {
      const selection = Object.fromEntries(Object.entries(filters).map(([key, field]) => [key, field.value]))
      const next = searchCatalogue(index, search.value, {...selection, changed: changedOnly.checked}, row => values.read(row).value)
      if (reset || next.length !== view.length || next.some((row, position) => row !== view[position])) {
        view = next
        if (reset) list.scrollTop = 0
        spacer.style.height = view.length*resultRowHeight+'px'
        text(count, msg('{count} results', {count: view.length}))
      }
      if (reset || !view.some(row => row.id === selected)) selected = view[0]?.id
      drawList()
      drawDetail()
    }

    search.oninput = owned(() => { values.refresh(); filter(true) })
    search.onkeydown = owned(event => {
      if ((event.key === 'ArrowDown' || event.key === 'Enter') && !event.isComposing) {
        event.preventDefault()
        list.focus()
      }
    })
    list.onscroll = owned(drawList)
    list.onkeydown = owned(event => {
      const position = view.findIndex(row => row.id === selected)
      const page = Math.max(1, Math.floor(list.clientHeight/resultRowHeight))
      const next = {ArrowUp: position-1, ArrowDown: position+1, Home: 0, End: view.length-1,
        PageUp: position-page, PageDown: position+page}[event.key]
      if (!Number.isInteger(next)) return
      event.preventDefault()
      select(Math.min(view.length-1, Math.max(0, next)))
    })
    context.resize = new ResizeObserver(owned(drawList))
    context.resize.observe(list)
    values.refresh()
    filter(true)
  }

  return {get open() { return !!panel }, close, sync, enable(on) {
    enabled = on
    if (!on) close(false)
  }}
}

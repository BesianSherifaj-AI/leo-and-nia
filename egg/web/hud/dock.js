import {button, h, text} from '../ui.js'
import {getLanguage, localize, msg} from '../lang.js'
import {adapterReason, createPageAdapters} from './adapters.js'
import {showCommand} from './dock-places.js'
import {clockFieldValue, controlProblem, createDockControls, settingsAddress} from './controls.js'
import {createValueReader} from './dock-values.js'
import {dockStyle} from './dock-style.js'
import {indexCatalogue, isKnown, localizePath, resultRowHeight, resultWindow, sameValue, searchWithCorrection} from './search.js'

const catalogue = new URL('./catalog.json', import.meta.url)
const data = value => msg('{value}', {value})
const known = value => isKnown(value) ? data(value) : msg('Unknown')
const description = value => typeof value === 'string' ? msg(value) : known(value)
const menuPath = value => value ? data(localizePath(value, part => String(msg(part)))) : msg('Unknown')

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
    none: msg('None'), view: msg('View'), reversible: msg('Reversible'), consequential: msg('Consequential'),
    destructive: msg('Destructive')
  })[risk] ?? msg('Unknown')
}

function valueName(value) {
  if (!isKnown(value)) return msg('Unknown')
  if (typeof value === 'boolean') return value ? msg('On') : msg('Off')
  if (value === '') return msg('Empty')
  if (['unknown', 'null', 'undefined', 'NaN'].includes(value)) return data(JSON.stringify(value))
  if (typeof value === 'object') return msg(Array.isArray(value) ? '{count} items' : 'Grouped settings', {count: value.length})
  return data(value)
}

function provenance(readback) {
  switch (readback.source) {
    case 'world': return msg('Read back from the world at tick {tick}', {tick: readback.tick})
    case 'studio': return msg('Latest Studio world snapshot')
    case 'stale': return msg('Last known value')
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

function receiptText(status, value, fresh) {
  switch (status?.phase) {
    case 'sent': return msg('Sent to the settings client. Waiting for the world.')
    case 'acknowledged': return msg('Acknowledged. Waiting for readback.')
    case 'confirmed':
      if (status.tick == null) return msg('Already set. Confirmed by world readback.')
      if (status.advanced) return msg('Applied at tick {tick}. Read back as the clock advanced.', {tick: status.tick})
      return status.normalized ? msg('Applied at tick {tick}. The world adjusted the value.', {tick: status.tick})
        : msg('Applied at tick {tick}. Confirmed by world readback.', {tick: status.tick})
    case 'unconfirmed': return fresh ? msg('Not confirmed: the world has {value}', {value: valueName(value)})
      : msg('Not confirmed. Refresh world settings to check.')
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

export function readOnlyReason(row) {
  if (row.id.startsWith('observer.')) return 'Use the HUD button and its Layers controls.'
  if (row.scope === 'window' || row.scope === 'device' || row.id === 'mind.pinned') return adapterReason(row)
  if (row.id === 'settings.wishes' || row.id === 'world.scenery') return 'No behavior-changing owner route was found.'
  if (row.scope === 'resident') return 'This resident option has no owner settings route.'
  if (settingsAddress(row)) return controlProblem(row) === 'group' ?
    'Search for this group’s individual settings to edit them.' : 'The control’s type or limits are incomplete.'
  if (row.route.startsWith('command:')) return 'Use the original control. It operates through a game command.'
  return 'The catalogue has no write route for this option.'
}

function optionDetails(row) {
  const range = isKnown(row.min) && isKnown(row.max)
    ? msg(row.max_exclusive ? '{min} to less than {max}' : '{min} to {max}', {min: row.min, max: row.max}) : msg('Unknown')
  return [
    h('p.dock-meta', null, msg('Menu path: {path}', {path: menuPath(row.menu_path)})),
    ...(row.type === 'number' ? [h('p.dock-meta', null, msg('Unit: {unit} · Range: {range} · Step: {step}', {unit: description(row.unit), range, step: known(row.step)}))] : []),
    h('p.dock-meta', null, msg('Default: {value} · Apply: {timing}', {value: valueName(row.default), timing: timingName(row.apply)}))
  ]
}

function editorFor(row, submit, owned) {
  const reset = isKnown(row.default) && button(msg('Set to default'), owned(() => commit(row.default, 'default')))
  let input, main, draft, armed, current, disabled, pending
  const notice = h('p.dock-arm', {role: 'status'})
  const label = msg('New value for {label}', {label: row.display})
  if (row.type === 'toggle') {
    main = button(msg('Off'), owned(() => commit(!current.value)), '', {role: 'switch', 'aria-label': label})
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
    input.oninput = owned(() => { draft = {...(draft ?? current)}; armed = null; announce() })
    input.onchange = owned(() => { if (!draft) input.oninput() })
    main = button(msg('Apply'), owned(() => {
      if (row.type === 'choice' && input.value === '') return
      commit(row.type === 'choice' ? row.choices[Number(input.value)] :
        row.type === 'number' ? input.value === '' ? NaN : Number(input.value) : input.value)
    }), 'dock-apply', {'data-dock-apply': ''})
    input.onkeydown = owned(event => {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault()
        if (!event.repeat) main.click()
      }
    })
  }
  const conflict = () => draft && !sameValue(draft, current)
  function announce() {
    const changed = conflict() ? String(msg('The world changed to {value} meanwhile.', {value: valueName(current.value)})) : ''
    const confirmation = armed ? String(msg('{scope}: {before} → {after}. {impact} Press {action} again to confirm.', {
      scope: scopeName(row.scope), before: valueName(current.value), after: valueName(armed.next),
      impact: row.impact ? msg(row.impact) : '', action: msg(armed.action === 'default' ? 'Set to default' : row.type === 'toggle' ? 'the switch' : 'Apply')
    })) : ''
    text(notice, [changed, confirmation].filter(Boolean).join(' '))
    notice.hidden = !changed && !confirmation
  }
  function commit(next, action = 'apply') {
    if (disabled || pending) return
    if (row.type === 'number' && (!Number.isFinite(next) || next < row.min || next > row.max || row.max_exclusive && next === row.max)) {
      text(notice, msg('Enter a value within the stated range.'))
      notice.hidden = false
      return
    }
    if ((row.risk === 'consequential' || conflict()) &&
        !(armed?.action === action && sameValue(armed.basis, current) && sameValue(armed.next, next))) {
      armed = {action, basis: current, next}
      announce()
      return
    }
    armed = null
    const submitted = draft
    submit(next, () => { if (draft === submitted) draft = null })
  }
  const node = h('div.dock-edit', null, h('div.dock-editor', null, ...[input, main, reset].filter(Boolean)), notice)
  return {node, disarm() { armed = null; announce() }, update(basis, blocked, waiting) {
    if (!sameValue(basis, current)) armed = null
    current = basis
    const active = basis.value
    disabled = blocked
    pending = waiting
    main.disabled = blocked || waiting
    if (input) {
      input.disabled = !isKnown(active)
      if (!draft) {
        const index = row.type === 'choice' ? row.choices.indexOf(active) : -1
        if (row.type === 'choice') text(input.children[0], index < 0 && isKnown(active) ? valueName(active) : msg('Select a choice'))
        const next = row.type === 'choice' ? index < 0 ? '' : String(index) : isKnown(active) ? String(active) : ''
        if (input.value !== next) input.value = next
      }
    } else {
      main.setAttribute('aria-checked', String(active === true))
      text(main, isKnown(active) ? valueName(active) : msg('Waiting for readback'))
    }
    if (reset) reset.disabled = blocked || waiting || sameValue(active, row.default)
    announce()
  }}
}

const events = ['pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'pointerover', 'pointerout',
  'mousedown', 'mouseup', 'mousemove', 'click', 'dblclick', 'contextmenu', 'wheel',
  'touchstart', 'touchmove', 'touchend', 'touchcancel', 'input', 'change', 'keypress']
const stopEvent = event => event.stopPropagation()

export function createDock(region, {canvas, connection, storage, windowState, studio, release, reflow, owned, failed}) {
  let panel, records, enabled = false, fits = true
  const remembered = new Map(), receipts = new Map(), graphicsRecovery = {}
  const handle = button(msg('Control dock'), owned(open), 'dock-handle', {
    'aria-expanded': 'false', 'aria-controls': 'observer-dock-panel'
  })
  Object.assign(handle.style, {width: '100%', height: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap'})
  const keydown = owned(event => {
    if (event.target?.tagName === 'BUTTON' && ['KeyT','KeyV'].includes(event.code)) return
    stopEvent(event)
    if (event.repeat && event.target?.tagName === 'BUTTON' && ['Enter', ' '].includes(event.key)) event.preventDefault()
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

  function sync(snapshotOnly = false) {
    if (!panel) return
    const next = link()
    if (!snapshotOnly && (!sameValue(next?.slice(1), panel.link?.slice(1)) || next?.[0] !== panel.link?.[0])) {
      panel.link = next
      panel.disarm?.()
      panel.controls?.invalidate(next?.[0]?.settings)
    }
    panel.controls?.observe(connection())
    if (!snapshotOnly) panel.refresh?.()
  }

  function pageChanged() {
    const context = panel
    if (!context || context.pagePending) return
    context.pagePending = true
    queueMicrotask(owned(() => {
      context.pagePending = false
      if (panel === context) context.refresh?.()
    }))
  }

  async function load(context) {
    try {
      if (!records) {
        const response = await fetch(catalogue, {signal: context.abort.signal})
        if (panel !== context) return
        if (!response.ok) throw Error('catalogue')
        const entries = await response.json()
        if (panel !== context) return
        records = entries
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
    const done = button(msg('Close'), owned(() => { close(); canvas.focus({preventScroll: true}) }), '', {'aria-label': msg('Close control dock')})
    const notice = h('p.dock-status', {role: 'status'}, msg('Loading the settings catalogue…'))
    const root = h('div.dock-panel', {id: 'observer-dock-panel'}, h('div.dock-toolbar', null, search, done), notice)
    const focusSearch = document.activeElement === handle
    const context = {abort, root, search, notice, link: link()}
    panel = context
    for (const type of events) region['on'+type] = stopEvent
    region.onkeydown = keydown
    region.onfocusin = owned(event => { if (!region.contains(event.relatedTarget)) release?.() })
    handle.hidden = true
    handle.setAttribute('aria-expanded', 'true')
    region.classList.toggle('is-open', true)
    region.append(h('style', {textContent: dockStyle}), root)
    if (focusSearch) { release?.(); search.focus({preventScroll: true}) }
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
    context.language?.disconnect()
    for (const type of events) region['on'+type] = null
    region.onkeydown = region.onfocusin = null
    if (restoreFocus && context.root.contains(document.activeElement)) canvas.focus({preventScroll: true})
    region.replaceChildren(handle)
    handle.hidden = false
    handle.setAttribute('aria-expanded', 'false')
    region.classList.toggle('is-open', false)
    if (requestLayout) reflow()
    return true
  }

  function setup(context, entries) {
    let language = getLanguage()
    const catalogueIndex = () => language === 'en' ? indexCatalogue(entries) : indexCatalogue(entries, key => String(msg(key)))
    let index = catalogueIndex()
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
      pick('category', msg('Category'), description), pick('scope', msg('Where it lives'), scopeName),
      pick('apply', msg('Apply timing'), timingName), pick('risk', msg('Risk'), riskName),
      h('label.dock-changed', null, changedOnly, msg('Changed from default')))
    const options = h('details.dock-filters', null, h('summary', null, msg('Filters'), ' · ', count), fields)
    notice.remove()
    let view = [], selected = null, shown, start = -1, end = -1, drawnView
    const idAt = position => 'dock-result-'+position
    const state = () => !!context.link && connection()?.live && connection()?.role === 'host'
    const controls = createDockControls(connection()?.settings, {connected: state, changed: owned(changed), remembered, rows: receipts, manual: true})
    const refresh = button(msg('Connect or refresh world settings'), owned(() => controls.refresh()), '', {'data-dock-refresh': ''})
    root.append(options, refresh, h('div.dock-body', null, list, detail))
    const page = studio?.(), adapters = createPageAdapters(page, graphicsRecovery)
    const values = createValueReader(controls, connection, windowState, storage, adapters)
    context.controls = controls
    context.refresh = changed
    context.disarm = () => shown?.editor?.disarm()
    controls.observe(connection())

    function changed(id) {
      if (!context.controls || panel !== context) return
      values.refresh()
      const next = getLanguage()
      if (next !== language) {
        language = next
        index = catalogueIndex()
        filter(false)
      } else if (changedOnly.checked) filter(false)
      else drawDetail()
    }

    function drawList() {
      const range = resultWindow(view.length, list.scrollTop, list.clientHeight)
      const active = view.findIndex(row => row.id === selected)
      if (drawnView !== view || range.first !== start || range.end !== end) {
        start = range.first; end = range.end; drawnView = view
        rows.style.top = start*resultRowHeight+'px'
        rows.replaceChildren(...view.slice(start, end).map((row, offset) => {
          const position = start+offset
          // The list is narrow: a name that is cut off shows in full on hover.
          return h('div.dock-result', {id: idAt(position), role: 'option', title: row.display,
            'aria-posinset': position+1, 'aria-setsize': view.length, 'aria-selected': String(row.id === selected),
            onclick: owned(() => { list.focus({preventScroll: true}); select(position) })},
          h('b', null, row.display), h('small', null, row.display !== row.label ? row.label : menuPath(row.menu_path)))
        }))
      }
      if (active >= start && active < end) list.setAttribute('aria-activedescendant', idAt(active))
      else list.removeAttribute('aria-activedescendant')
      for (const child of rows.children) child.setAttribute('aria-selected', String(child.id === idAt(active)))
    }

    function drawDetail() {
      const row = view.find(candidate => candidate.id === selected)
      if (!row) {
        shown = null
        detail.replaceChildren(h('p', null, msg('No matching results')))
        return
      }
      const address = settingsAddress(row)
      const adapter = adapters.has(row)
      if (shown?.row !== row) {
        detail.scrollTop = 0
        const info = h('p.dock-value'), source = h('p.dock-meta'), problem = h('p.dock-meta')
        const guidance = h('p.dock-meta')
        const status = h('p.dock-status', {role: 'status'})
        const writable = adapter || address && !['group', 'unknown_limits'].includes(controlProblem(row))
        const editor = writable && editorFor(row, (next, settleDraft) => {
          shown.submitted = settleDraft
          if (adapter) shown.local = 'pending'
          void (adapter ? adapters.write(row, next) : controls.apply(row, next)).then(owned(result => {
            if (shown?.row !== row) return
            if (adapter) shown.local = result.ok ? 'confirmed' : result.code
            changed()
            if (!result.ok && ['invalid_value', 'unavailable'].includes(result.code) &&
                controls.status(row)?.phase !== 'refused') text(status, msg('Change refused · {reason}', {reason: failureReason(result.code)}))
          }), failed)
          drawDetail()
        }, owned)
        const restore = adapter && button(msg('Restore previous picture settings'), owned(() => {
          shown.local = adapters.restore(row) ? 'confirmed' : 'no_effect'
          changed()
        }), '', {'data-dock-restore-graphics': ''})
        if (restore) restore.hidden = true
        detail.replaceChildren(h('h3', null, row.display), ...(editor ? [info, editor.node, status] : []),
          ...(row.display !== row.label ? [h('p.dock-meta', null, row.label)] : []), h('p.dock-meta', null,
          msg('{category} · {scope} · Risk: {risk}', {category: description(row.category), scope: scopeName(row.scope), risk: riskName(row.risk)})),
        ...(row.group === 'commands' ? [
          h('p', null, msg(row.impact ?? ({none: 'Opens or shows information.', view: 'Changes what you see.', reversible: 'Changes a setting you can set back.', destructive: 'Can discard or remove existing state.'})[row.risk] ?? 'Can change the running world or its state.')),
          h('p.dock-meta', null, msg('Menu path: {path}', {path: menuPath(row.menu_path)})),
          ...(row.place ? [button(msg('Show me'), owned(() => text(status, showCommand(row.place, page) ? '' : msg('Could not locate that control in the Studio.'))), 'dock-show')]
            : [h('p', null, msg('This command has no mapped Studio control.'))])
        ] : [...(editor ? [] : [info]), source, ...optionDetails(row)]),
        ...(restore ? [restore] : []), ...(editor ? [] : [status]), problem, guidance,
        h('p', null, msg('Effect: {effect}', {effect: description(row.effect)})),
        ...(row.note ? [h('p.dock-meta', null, msg(row.note))] : []),
        ...(row.group === 'options' && !address && !adapter ? [h('p', null, msg(readOnlyReason(row)))] : []))
        shown = {row, info, source, editor, status, problem, guidance, restore}
      }
      if (row.group === 'commands') return
      const reading = values.read(row)
      const visible = row.id === 'sky.hour' ? clockFieldValue(reading.value) : reading.value
      text(shown.info, msg(reading.source === 'stale' ? 'Last known: {value}' : 'Current: {value}', {value: valueName(visible)}))
      text(shown.source, provenance(reading))
      if (adapter) {
        if (reading.staged) text(shown.info, msg('Staged: {next} · Active: {value} · Takes effect after reload', {
          next: valueName(reading.value), value: valueName(reading.active)
        }))
        if (reading.overridden) {
          text(shown.info, msg('Saved: {saved} \u00b7 Shown: {active}', {saved: valueName(reading.value), active: valueName(reading.active)}))
          text(shown.guidance, msg('Turn off the HUD Labels layer to show the saved name tag setting.'))
        } else text(shown.guidance, '')
        shown.restore.hidden = !adapters.canRestore(row)
        const phase = shown.local
        text(shown.status, phase === 'confirmed' ? msg('Confirmed by Studio readback.') : phase === 'pending' || !phase ? '' : failureReason(phase))
        if (phase === 'confirmed') { shown.submitted?.(); shown.submitted = null }
        shown.editor?.update({value: reading.value}, !isKnown(reading.value), phase === 'pending')
        return
      }
      if (!address) return
      const state = controls.status(row), snapshot = controls.snapshot(row), problem = controlProblem(row, snapshot)
      const ready = controls.isConnected() && snapshot?.fresh && isKnown(reading.value)
      const pending = controls.pending(row)
      shown.status.setAttribute('data-phase', state?.phase ?? '')
      text(shown.status, receiptText(state, reading.value, reading.source === 'world'))
      const read = controls.readStatus(row)
      text(shown.problem, problem ? problemText(problem) : read === 'timeout' ? msg('World settings read timed out. Use refresh to try again.')
        : read === 'unavailable' ? msg('World settings could not be verified. Use refresh to try again.')
        : !controls.isConnected() ? msg('Connect to read world settings.')
        : !ready ? msg('Waiting for an authoritative world readback.')
        : pending && !state ? msg('Waiting for another change in this subsystem.') : '')
      text(shown.guidance, ['sky.hour', 'sky.rate'].includes(row.id) ? msg('Changing this switches off PC clock sync.')
        : row.id === 'sky.weather' ? msg('Changing weather restarts its timer. Clearing the weather clears its duration.') : '')
      if (isKnown(reading.effective)) text(shown.info, msg('Current: {value} · Building count: {count}', {value: valueName(reading.value), count: reading.effective}))
      if (state?.phase === 'confirmed') { shown.submitted?.(); shown.submitted = null }
      shown.editor?.update({value: visible, epoch: snapshot?.ownerEpoch, revision: snapshot?.revision},
        !ready || !!problem, pending)
    }

    function select(position, scroll = true) {
      const row = view[position]
      if (!row) return
      values.refresh()
      if (selected !== row.id) shown?.editor?.disarm()
      selected = row.id
      const top = position*resultRowHeight, bottom = top+resultRowHeight
      if (scroll && top < list.scrollTop) list.scrollTop = top
      else if (scroll && bottom > list.scrollTop+list.clientHeight) list.scrollTop = bottom-list.clientHeight
      drawList()
      drawDetail()
    }

    function filter(reset) {
      const selection = Object.fromEntries(Object.entries(filters).map(([key, field]) => [key, field.value]))
      const {hits: next, correction} = searchWithCorrection(index, search.value, {...selection, changed: changedOnly.checked}, row => values.read(row).value)
      if (reset || next.length !== view.length || next.some((row, position) => row !== view[position])) {
        view = next
        if (reset) list.scrollTop = 0
        spacer.style.height = view.length*resultRowHeight+'px'
        text(count, correction ? msg('Showing results for {query}', {query: correction}) :
          msg({one: '{count} result', other: '{count} results'}, {count: view.length}))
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
    if (globalThis.MutationObserver) {
      context.language = new MutationObserver(owned(() => { if (language !== getLanguage()) changed() }))
      context.language.observe(document.documentElement, {attributes: true, attributeFilter: ['lang']})
    }
    values.refresh()
    filter(true)
  }

  return {get open() { return !!panel }, close, sync, pageChanged, fit(openable) {
    if (fits === openable) return
    fits = openable
    region.classList.toggle('dock-compact', !fits)
    localize(handle,fits ? msg('') : msg('Opens the catalogue over the stage in compact Studio.'),'title')
    localize(handle,fits ? msg('Control dock') : msg('Control dock (covers the stage)'),'aria-label')
  }, enable(on) {
    enabled = on
    if (!on) close(false)
  }}
}

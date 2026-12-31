(function () {
  'use strict'
  function rendererOf(picture) {
    const gl = picture.gl.getContext()
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : null
  }
  const worldScope = 'world.sim'
  const readSpeed = room => room.settings?.read(worldScope)
  function acknowledgedPaceClick(room, clickPace, value, revision) {
    const send = room.send
    let requested = false
    room.send = (type,key,proposed) => {
      if (type !== 'setting' || key !== 'speed' || proposed !== value || requested) throw Error('Unexpected pace button action')
      requested = true
    }
    try { clickPace() }
    finally { room.send = send }
    if (!requested) throw Error('Pace button did not request the selected speed')
    return room.settings.apply(worldScope,{speed:value},{expectedRevision:revision})
  }
  async function finishSpeed(room, start, uncertain) {
    let sample = await readSpeed(room)
    if (sample?.ownerEpoch !== start.ownerEpoch || !Number.isFinite(sample?.active?.speed)) return {verified:false}
    const speed = sample.active.speed
    if (uncertain) return {verified:false,speed,uncertain:true}
    if (speed === start.active.speed) return {verified:true,speed}
    const ack = await room.settings.apply(worldScope,{speed:start.active.speed},{expectedRevision:sample.revision})
    sample = await readSpeed(room)
    return {verified:ack?.ok === true && sample?.ownerEpoch === start.ownerEpoch && sample.revision >= ack.revisionAfter && sample.ownerTick >= ack.appliedTick &&
      sample.active?.speed === start.active.speed,speed:sample?.active?.speed}
  }
  const layers = ['labels', 'inspector', 'dock', 'diagnostics']
  const boxSelector = ':scope > :is(#observer-identity,#observer-inspector,#observer-dock,#observer-diagnostics,#observer-options,.observer-edge)'
  const $ = selector => document.querySelector(selector)
  const all = (selector, root = document) => Array.from(root.querySelectorAll(selector))
  const clock = () => performance.now()
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
  const pressed = node => node?.getAttribute('aria-pressed') === 'true'
  const expanded = node => node?.getAttribute('aria-expanded') === 'true'
  const nameOf = node => node.getAttribute('aria-label') || node.textContent.trim() || node.title || node.id || node.getAttribute('placeholder') || node.tagName
  const heap = () => performance.memory?.usedJSHeapSize ?? null
  const rect = node => node.getBoundingClientRect()
  const visible = node => !!node?.getClientRects && !node.closest('[hidden]') && !!node.getClientRects().length &&
    getComputedStyle(node).visibility === 'visible' && getComputedStyle(node).opacity !== '0'
  const percentiles = values => ({p50: percentile(values, .5), p95: percentile(values, .95)})

  function percentile(values, fraction) {
    const sorted = values.filter(Number.isFinite).slice().sort((a, b) => a-b)
    if (!sorted.length) return null
    const index = Math.max(0, Math.min(1, fraction))*(sorted.length-1), left = Math.floor(index)
    return sorted[left]+(sorted[Math.ceil(index)]-sorted[left])*(index-left)
  }

  function project(point, view, projection, viewport) {
    const mul = (m, v) => [0, 1, 2, 3].map(i => m[i]*v[0]+m[i+4]*v[1]+m[i+8]*v[2]+m[i+12]*v[3])
    const camera = mul(view, [...point, 1]), [x, y, z, w] = mul(projection, camera)
    if (!camera.every(Number.isFinite) || ![x, y, z, w].every(Number.isFinite) || !w) return null
    const ndc = [x/w, y/w, z/w]
    return {x: viewport.left+(ndc[0]+1)*viewport.width/2, y: viewport.top+(1-ndc[1])*viewport.height/2,
      w, behind: camera[2] >= 0 || w < 0, outside: ndc.some(v => Math.abs(v)>1)}
  }

  function intersect(a, b) {
    return {left: Math.max(a.left, b.left), top: Math.max(a.top, b.top),
      right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom)}
  }
  function area(rectangle) {
    return Math.max(0, rectangle.right-rectangle.left)*Math.max(0, rectangle.bottom-rectangle.top)
  }
  function overlap(a, b) { return area(intersect(a, b)) }
  function unionArea(boxes) {
    const xs = [...new Set(boxes.flatMap(b => [b.left, b.right]))].sort((a,b) => a-b)
    let total = 0
    for (let i = 1; i < xs.length; i++) {
      const bands = boxes.filter(b => b.left < xs[i] && b.right > xs[i-1]).sort((a,b) => a.top-b.top)
      let h = 0, bottom = -Infinity
      for (const b of bands) {
        h += Math.max(0, b.bottom-Math.max(bottom, b.top))
        bottom = Math.max(bottom, b.bottom)
      }
      total += h*(xs[i]-xs[i-1])
    }
    return total
  }

  function contrast(a, b) {
    const luminance = rgb => rgb.slice(0, 3).reduce((sum, channel, i) => {
      const s = channel/255
      return sum+[.2126,.7152,.0722][i]*(s <= .04045 ? s/12.92 : ((s+.055)/1.055)**2.4)
    }, 0)
    const x = luminance(a), y = luminance(b)
    return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)
  }
  function rgba(value) {
    const parts = /^rgba?\(([^)]+)\)$/.exec(value)?.[1].split(/[, /]+/).map(Number)
    return parts?.length >= 3 && parts.every(Number.isFinite) ? [...parts.slice(0,3), parts[3] ?? 1] : null
  }
  function over(a, b) {
    const alpha = a[3]+b[3]*(1-a[3])
    return [...a.slice(0,3).map((v,i) => alpha ? (v*a[3]+b[i]*b[3]*(1-a[3]))/alpha : 0), alpha]
  }

  async function until(read, reason, limit = 8000) {
    const end = clock()+limit
    do { const value = read(); if (value) return value; await sleep(25) } while (clock()<end)
    throw Error(reason)
  }
  function click(node) {
    if (!visible(node) || node.disabled) throw Error('Control unavailable: '+(node ? nameOf(node) : 'missing element'))
    const box = rect(node), event = {bubbles:true,cancelable:true,composed:true,pointerType:'mouse',isPrimary:true,
      clientX:(box.left+box.right)/2,clientY:(box.top+box.bottom)/2}
    const hit = document.elementFromPoint(event.clientX,event.clientY)
    if (!hit || !node.contains(hit)) throw Error('Control centre is obstructed: '+nameOf(node))
    if (node.dispatchEvent(new PointerEvent('pointerdown',{...event,buttons:1}))) node.focus({preventScroll:true})
    node.dispatchEvent(new PointerEvent('pointerup',event))
    node.click()
  }
  function key(node, value, code = value) {
    const event = {key:value,code,bubbles:true,cancelable:true}
    node.dispatchEvent(new KeyboardEvent('keydown',event))
    const target = document.activeElement ?? node
    target.dispatchEvent(new KeyboardEvent('keyup',event))
  }
  function input(node, value) {
    node.value = value
    node.dispatchEvent(new Event('input', {bubbles: true, composed: true}))
  }
  const master = () => $('.observer-master')
  const edge = () => $('.observer-edge')
  const picker = () => $('[aria-controls="observer-options"]')
  const toggle = layer => $('#observer-options [aria-controls="observer-'+layer+'"]')
  const handle = layer => $('#observer-'+layer+' [aria-controls="observer-'+layer+'-readings"]')

  async function options(on, act = click, press = key) {
    if (on && !visible(picker()) && visible(edge())) {
      act(edge())
      await until(() => visible(picker()), 'HUD layer picker does not fit this viewport', 1500)
    }
    if (expanded(picker()) === on) return
    if (!on && !visible(picker())) press($('#observer-options').querySelector('button'), 'Escape')
    else act(picker())
    await until(() => on ? visible($('#observer-options')) : !visible($('#observer-options')), 'HUD layer menu does not fit this viewport', 1500)
  }
  async function setLayers(desired) {
    if (!layers.some(layer => pressed(toggle(layer)) !== desired.includes(layer))) return
    await options(true)
    try { for (const layer of layers) if (pressed(toggle(layer)) !== desired.includes(layer)) click(toggle(layer)) }
    finally { await options(false) }
  }
  async function select(name, act = click) {
    const id = name ? window.egg.room.s.minds[name]?.residentId : ''
    const buttonFor = () => all('#observer-identity [data-resident]').find(button => button.dataset.resident === id)
    if (!visible(buttonFor()) && visible(edge()) && !expanded(edge())) act(edge())
    const button = await until(() => visible(buttonFor()) && buttonFor(), 'HUD roster unavailable', 1500)
    act(button)
    if (!pressed(button)) throw Error('Roster selection not confirmed: '+name)
  }

  async function prepare(scenario, variant) {
    await until(() => window.egg?.room.live && master() && !window.egg.scene.picture?.loading &&
      Object.keys(window.egg.room.s.minds || {}).length, 'Studio did not finish loading')
    if (pressed(master()) !== (variant === 'B')) click(master())
    if (variant === 'A') return
    const desired = {S1: ['labels'], S4: layers.filter(x => x !== 'diagnostics'), S5: ['labels'], S6: ['labels', 'inspector']}
    await setLayers(desired[scenario])
    if (scenario === 'S6') {
      await select('Leo')
      if (visible(handle('inspector')) && !expanded(handle('inspector'))) click(handle('inspector'))
      await sleep(300)
    }
  }

  function hudBoxes(root) {
    return all(boxSelector, root).filter(visible).map(node => ({name: node.getAttribute('aria-label') || node.id || nameOf(node), box: rect(node)}))
  }

  function heads(scene, picture, residents) {
    const result = {}
    for (const name of residents) {
      const avatar = scene.people[name], m = avatar?.head?.matrixWorld.elements
      if (!m || !avatar.root.visible || name === picture.eye) continue
      // Lifelike meshes are separate from the proxy and their bones are private to bodies.js.
      const fitted = avatar.root.userData.skipPose || !avatar.head.layers.isEnabled(0)
      const rig = fitted ? picture.head(name) : null
      if (fitted && !rig) continue
      const head = rig || {x: m[12], y: m[13]+.17*avatar.size, z: m[14], size: .25*avatar.size}
      const p = project([head.x, head.y, head.z], picture.view, picture.projection, picture.viewport)
      if (!p) continue
      const half = Math.abs(picture.projection[5]*head.size*picture.viewport.height/(4*p.w))
      result[name] = {...p, fitted, box: {left: p.x-half, right: p.x+half, top: p.y-half, bottom: p.y+half}}
    }
    return result
  }

  function cameraSample(scene, picture, root, residents) {
    const projected = heads(scene, picture, residents), errors = [], fittedErrors = []
    const v = picture.viewport
    const occluded = new Set(Object.entries(projected).filter(([name,p]) => !p.behind && !p.outside &&
      picture.projection[15] === 0 && picture.blocked(name, {nx: 2*(p.x-v.left)/v.width-1,
        ny: 1-2*(p.y-v.top)/v.height, depth: p.w})).map(([name]) => name))
    let wrong = 0, outside = 0, unknown = 0, blocked = 0, malformed = 0
    for (const label of all('.observer-beacon', root).filter(visible)) {
      const name = label.querySelector('b')?.textContent, expected = projected[name]
      if (name === picture.eye || expected?.behind || expected?.outside) { outside++; continue }
      if (!expected) { unknown++; continue }
      const line = label.querySelector('.observer-leader'), box = rect(label)
      const width = parseFloat(line?.style.width), angle = parseFloat(line?.style.transform.match(/rotate\(([-+\d.e]+)rad\)/)?.[1])
      if (![width, angle].every(Number.isFinite)) { malformed++; continue }
      // CSS positions the leader origin at the label's bottom centre.
      const x = (box.left+box.right)/2+width*Math.cos(angle), y = box.bottom+width*Math.sin(angle)
      const distance = p => Math.hypot(x-p.x, y-p.y), error = distance(expected)
      ;(expected.fitted ? fittedErrors : errors).push(error)
      if (Object.entries(projected).some(([other,p]) => other !== name && !p.outside && !p.behind && distance(p)+1e-6 < error)) wrong++
      if (occluded.has(name)) blocked++
    }
    const {left, top, width, height} = picture.viewport
    const middle = {left: left+.175*width, right: left+.825*width, top: top+.175*height, bottom: top+.825*height}
    const covered = unionArea(hudBoxes(root).map(({box}) => intersect(box, middle)).filter(area))
    const [a, b] = residents.map(name => projected[name])
    const headsOverlap = a && b && !a.behind && !b.behind && !a.outside && !b.outside ? overlap(a.box,b.box) : null
    return {errors, fittedErrors, wrong, outside, unknown, blocked, malformed, covered, percent: area(middle) ? 100*covered/area(middle) : null,
      headsOverlap, blockedHeads:occluded.size, eye: picture.eye}
  }

  function readable(root, scene, picture, residents) {
    const clipped = [], belowScroll = [], palette = [], boxes = hudBoxes(root), fonts = []
    for (const label of all('.observer-beacon',root).filter(visible)) boxes.push({
      name:'Label · '+(label.querySelector('b')?.textContent || 'unidentified resident'),box:rect(label)})
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node; (node = walker.nextNode());) {
      const el = node.parentElement, text = node.data.trim()
      if (!text || !visible(el) || el.closest('style,script,option')) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      const glyphs = Array.from(range.getClientRects()).filter(area)
      if (!glyphs.length) continue
      const why = new Set(), style = getComputedStyle(el)
      let bg = [0,0,0,0], own = null, known = true, inScrollView = true
      for (let parent = el; parent; parent = parent.parentElement) {
        const css = getComputedStyle(parent), r = rect(parent), color = rgba(css.backgroundColor)
        if (!own && color?.[3] > 0) own = color
        if (bg[3] < 1) {
          if (css.backgroundImage !== 'none' || !color || Number(css.opacity) !== 1) known = false
          else bg = over(bg, color)
        }
        const clipX = /^(hidden|clip|auto|scroll)$/.test(css.overflowX), clipY = /^(hidden|clip|auto|scroll)$/.test(css.overflowY)
        const xmin = r.left+parent.clientLeft, ymin = r.top+parent.clientTop
        const xmax = xmin+parent.clientWidth, ymax = ymin+parent.clientHeight
        if (/^(auto|scroll)$/.test(css.overflowY) && glyphs.every(g => g.bottom <= ymin || g.top >= ymax)) inScrollView = false
        if (clipX && (parent === el && el.scrollWidth > el.clientWidth || glyphs.some(g => g.left < xmin-1 || g.right > xmax+1))) why.add('horizontal overflow')
        if (clipY && glyphs.some(g => g.top < ymin-1 || g.bottom > ymax+1)) why.add('vertical overflow')
        if (parent === root) { if (bg[3] < 1) known = false; break }
      }
      if (!inScrollView) { belowScroll.push(text); continue }
      if (why.size) clipped.push({text, reasons: [...why]})
      fonts.push(parseFloat(style.fontSize))
      const color = rgba(style.color)
      palette.push({text, color: style.color, boxBackground: style.backgroundColor,
        boxColor: own, boxRatio: own && color ? contrast(over(color,[...own.slice(0,3),1]),own) : null,
        ratio: known && color && bg[3] >= 1 ? contrast(over(color,bg),bg) : null})
    }
    const projected = picture ? heads(scene, picture, residents) : null
    const headOverlap = projected && residents.map(resident => {
      const p = projected[resident]
      return {resident, area: p && !p.outside && !p.behind ? unionArea(boxes.map(({box}) => intersect(box,p.box)).filter(area)) : null,
        boxes: p && !p.outside && !p.behind ? boxes.map(({name,box}) => ({name, area: overlap(box,p.box)})).filter(item => item.area) : null}
    })
    const controls = all('button,select,input').filter(node => !root.contains(node) && visible(node))
    const collisions = boxes.flatMap(({name,box}) => controls.flatMap(control => {
      const px2 = overlap(box, rect(control))
      return px2 ? [{hud: name, studio: nameOf(control), px2}] : []
    }))
    const known = palette.filter(row => row.ratio !== null).sort((a,b) => a.ratio-b.ratio)
    const boxRatios = palette.filter(row => row.boxRatio !== null).sort((a,b) => a.boxRatio-b.boxRatio)
    return {clipped, belowScroll, minFont: fonts.length ? Math.min(...fonts) : null, palette, worstFive: known.slice(0,5),
      worstFiveBoxColors: boxRatios.slice(0,5), headOverlap, collisions}
  }

  function countByType(list) {
    const counts = Object.create(null)
    for (const type of list) counts[type] = (counts[type] || 0)+1
    return {...counts}
  }

  async function controls(variant, room, messages, calls, speedState) {
    const tasks = [], worldSpeed = () => room.h?.settings?.speed
    let steps = 0, focusLosses = 0, expectedFocus = null, changes = null
    const focus = event => {
      if (event.target === expectedFocus && !visible(event.relatedTarget)) focusLosses++
    }
    const act = node => { click(node); steps++ }
    const press = (node, value, code) => { key(node,value,code); steps++ }
    async function task(id, run) {
      const start = clock(), sent = messages.length, sentCalls = calls.length
      steps = focusLosses = 0
      changes = null
      let result = null, error = null
      try { result = await run() }
      catch (e) { error = e.message }
      tasks.push({id, ms: clock()-start, steps, focusLosses, result: changes ?? result, error,
        messages: countByType(messages.slice(sent)), roomSend: countByType(calls.slice(sentCalls))})
    }
    async function speed(route) {
      if (speedState.uncertain || (await readSpeed(room))?.active?.speed !== 1 || room.s.paused) throw Error('Speed task requires an unpaused isolated world at speed 1')
      changes = []
      if (route === 'dock') {
        if (!pressed(toggle('dock'))) {
          await options(true, act, press); act(toggle('dock')); await options(false, act, press)
        }
        $('.dock-handle').focus(); act($('.dock-handle'))
        const search = await until(() => visible($('.dock-search')) && $('.dock-results') && $('.dock-search'), 'Dock catalogue unavailable')
        expectedFocus = search
        act(await until(() => $('[data-dock-refresh]'), 'World settings connection control unavailable'))
        search.focus()
        if (document.activeElement !== search) focusLosses++
        input(search, 'world.speed'); steps++
        press(search, 'ArrowDown')
        expectedFocus = $('.dock-results')
        if (document.activeElement !== expectedFocus) focusLosses++
        await until(() => $('.dock-editor input[type=number]'), 'world.speed result unavailable (English labels required)')
      }
      for (const value of [3,1]) {
        const from = messages.length
        let previewWrites = null, confirmationPresses = 0, ack = null, confirmedSpeed = null
        try { if (route === 'dock') {
          const editor = await until(() => {
            const node = $('.dock-editor input[type=number]')
            return visible(node) && !node.disabled && node
          }, 'Speed editor unavailable')
          editor.focus(); expectedFocus = editor
          if (document.activeElement !== editor) focusLosses++
          const status = () => $('.dock-detail .dock-status')
          const before = status()?.getAttribute('data-phase')
          input(editor, String(value)); steps++
          const active = worldSpeed()
          press(editor, 'Enter')
          const prompt = $('.dock-detail .dock-arm')
          previewWrites = messages.slice(from).filter(type => type === 'settings.apply' || type === 'setting').length
          if (!visible(prompt) || !prompt.textContent.includes('Press Apply again to confirm.') ||
              previewWrites || worldSpeed() !== active) throw Error('Speed preview did not wait for separate confirmation')
          speedState.uncertain = true
          press(editor, 'Enter')
          confirmationPresses++
          await until(() => status()?.getAttribute('data-phase') === 'confirmed' && (before !== 'confirmed' || Number(editor.value) === value) &&
            Number(editor.value) === value && worldSpeed() === value, 'Dock confirmation/readback unavailable (English labels required)', 7500)
        } else {
          const before = await readSpeed(room)
          if (before?.ownerEpoch !== speedState.start.ownerEpoch || before.active?.paused !== false) throw Error('Top-bar speed basis unavailable')
          speedState.uncertain = true
          ack = await acknowledgedPaceClick(room, () => act($('#pace button[value="'+value+'"]')), value, before.revision)
          if (!ack?.ok) throw Error('Top-bar speed write was not acknowledged')
          await until(() => worldSpeed() === value && pressed($('#pace button[value="'+value+'"]')), 'Top-bar world readback unavailable')
        }
        const readback = await readSpeed(room)
        if (readback?.ownerEpoch !== speedState.start.ownerEpoch || readback?.active?.speed !== value ||
          (ack && (readback.revision < ack.revisionAfter || readback.ownerTick < ack.appliedTick))) throw Error('Authoritative speed readback unavailable')
        confirmedSpeed = readback.active.speed
        speedState.uncertain = false
        } finally { changes.push({requested:value, readback:confirmedSpeed, previewWrites, confirmationPresses,
          messages:countByType(messages.slice(from))}) }
      }
      expectedFocus = null
      if (route === 'dock') press($('.dock-editor input'), 'Escape')
      return changes
    }
    document.addEventListener('focusout', focus)
    try {
      if (variant === 'B') {
        await task('a.roster', async () => { for (const name of ['Leo','Nia',null]) await select(name, act); return true })
        await task('b.layers', async () => {
          await options(true, act)
          for (const layer of layers) {
            if (pressed(toggle(layer))) act(toggle(layer))
            act(toggle(layer)); if (!pressed(toggle(layer))) throw Error('Layer did not open: '+layer)
            act(toggle(layer)); if (pressed(toggle(layer))) throw Error('Layer did not close: '+layer)
          }
          await options(false, act, press)
          return true
        })
        await task('c.hide', async () => {
          press(document.activeElement, 'y', 'KeyY'); if (pressed(master()) || visible($('#observer'))) throw Error('Y did not hide HUD')
          press(document.activeElement, 'y', 'KeyY'); if (!pressed(master()) || !visible($('#observer'))) throw Error('Y did not restore HUD')
          return true
        })
      }
      await task('d.speed', () => speed(variant === 'B' ? 'dock' : 'top bar'))
      if (variant === 'B') await task('e.topBar', () => speed('top bar'))
    } finally {
      expectedFocus = null
      document.removeEventListener('focusout', focus)
      if (visible($('.dock-search'))) key($('.dock-search'), 'Escape')
    }
    return tasks
  }

  function summedSamples(samples, notes) {
    const intervals = samples.draws.flatMap((at,i) => i && samples.draws[i-1][1] === at[1] ? [at[0]-samples.draws[i-1][0]] : [])
    const span = intervals.reduce((sum, value) => sum+value,0), p = percentiles(intervals)
    if (!span) notes.push('Draw rates and interval statistics need two draws with positive span in a visible segment.')
    samples.intervals = intervals
    return {drawsPerSecond: span > 0 ? 1000*intervals.length/span : null,
      frameP50Ms: p.p50, frameP95Ms: p.p95, longestMs: intervals.length ? Math.max(...intervals) : null,
      droppedFrames: p.p50 === null ? null : intervals.filter(n => n > 2*p.p50).length,
      drawCount: samples.draws.length, hiddenSegments: samples.hiddenSegments}
  }

  async function loadSchedule(start, duration, variant, samples) {
    const marks = [[5000,'diagnostics'], [10000,'inspector'], [20000,'close'], [25000,'both']]
    for (const [at, action] of marks) {
      if (at >= duration) break
      await sleep(Math.max(0, start+at-clock()))
      const record = {at, dispatchedMs: clock()-start, action, error: null}
      samples.panelSchedule.push(record)
      if (variant === 'A') continue
      try {
        const desired = {diagnostics:['diagnostics'], inspector:['diagnostics','inspector'], close:[], both:['diagnostics','inspector']}[action]
        await setLayers(['labels',...desired])
        await sleep(100)
        record.opened = {}
        for (const layer of desired) {
          // At ten seconds the desktop inspector joins the diagnostics already open.
          if (layer === 'inspector') await select('Leo')
          const control = handle(layer)
          if (visible(control) && !expanded(control)) click(control)
          record.opened[layer] = await until(() => visible($('#observer-'+layer+'-readings')) &&
            {at:clock()-start}, 'Requested '+layer+' readings did not fit', 1000)
        }
        record.panels = Object.fromEntries(['diagnostics','inspector'].map(layer => [layer, {
          enabled: pressed(toggle(layer)), visible: visible($('#observer-'+layer)),
          readingsVisible: visible($('#observer-'+layer+'-readings'))}]))
        if (desired.length === 2 && desired.some(layer => !record.panels[layer].readingsVisible)) {
          const viewport = rect($('#observer'))
          if (viewport.width > 860 && viewport.height > 405) record.error = 'Requested readings could not stay open together'
          else record.limit = 'Compact layout displays one readings sheet at a time'
        }
      } catch (error) { record.error = error.message }
      record.completedMs = clock()-start
    }
  }

  let running = false
  async function run({scenario, variant, warmup = 10000, window: duration = 30000, run: runId = 1, condition = 'desktop', pair = runId, phase = ['S1','S5'].includes(scenario) ? 'timing' : 'evidence',
    build = null, dataset = null, disposable = false} = {}) {
    if (running) throw Error('Benchmark already running')
    if (!['S1','S4','S5','S6'].includes(scenario) || !['A','B'].includes(variant) ||
        !['timing','evidence'].includes(phase) || (phase === 'timing' && !['S1','S5'].includes(scenario)) ||
        ![warmup,duration].every(v => Number.isFinite(v) && v >= 0)) throw Error('Invalid benchmark options (windows are in ms)')
    running = true
    const started = new Date().toISOString(), notes = [], metrics = {}, samples = {draws: [], raf: [], hiddenSegments: 0}
    const page = {width: innerWidth, height: innerHeight, dpr: devicePixelRatio}
    const instrumented = phase === 'evidence', speedState = {start:null,uncertain:false}
    let cleanup = [], measuring = false, cameraActive = false, speedRoom
    try {
      await until(() => window.egg?.room.live && master() && !window.egg.scene.picture?.loading, 'Studio did not finish loading')
      const {room, scene, observer} = window.egg, root = $('#observer')
      if (scenario === 'S4') {
        if (!disposable || room.h.model?.ready !== false || room.h.model?.demo !== true) throw Error('Speed task requires an explicitly disposable demo world')
        speedRoom = room
        const start = await readSpeed(room)
        if (start?.active?.speed !== 1 || start.active.paused !== false) throw Error('Expected authoritative speed 1 and an unpaused world')
        speedState.start = start
        samples.speedBefore = {speed:start.active.speed,revision:start.revision}
      }
      cleanup.push(observer.saveBenchPreferences())
      await prepare(scenario, variant)
      const residents = Object.keys(room.s.minds).filter(name => room.s.people[name] && !room.s.people[name].away).sort()
      const stateCard = () => ({
        hour: room.s.sky?.hour ?? null, weather: room.s.sky?.weather ?? null, lights: room.s.sky?.lights ?? null,
        speed: room.h.settings?.speed ?? null, paused: room.s.paused ?? null,
        residents: residents.map(name => {
          const p = room.s.people[name]
          return {name, x: p?.x ?? null, y: p?.y ?? null, z: p?.z ?? null}
        })})
      Object.assign(page, {agentCount: residents.length, residents, quality: scene.picture.info().quality ?? null,
        frameCap: window.egg.picturePacing ?? null, renderer:rendererOf(scene.picture), runtime: navigator.userAgent,
        dataset, stateStart: stateCard(),
        camera: {mode: window.egg.app.view, heading: scene.heading, distance: scene.far},
        machine: null, driver: null, os: navigator.userAgentData?.platform ?? navigator.platform ?? null,
        initialSurfaces: variant === 'A' ? [] : layers.filter(layer => pressed(toggle(layer)))})
      for (const [key,value] of Object.entries(page)) if (value === null) notes.push(`Page ${key} unavailable from Studio.`)
      if (!build) notes.push('Executable revision unavailable. Supply the build ID from the isolated launcher.')
      notes.push(instrumented ? 'Instrumented evidence run.' : 'Timing run records successful draw timestamps and visibility segments only.')
      const render = scene.render, send = room.send, raf = window.requestAnimationFrame, messages = [], calls = [], cameras = []
      const pictureScenario = scenario === 'S1' || scenario === 'S6'
      let segment = 0, needsSample = false, eye = null, sampleError, cap = -Infinity
      let middle = null, heading = 0, elapsed = 0, speedTaskResult = null
      let start = null
      function visibility() { segment++; if (document.hidden && measuring) samples.hiddenSegments++ }
      document.addEventListener('visibilitychange',visibility)
      cleanup.push(() => document.removeEventListener('visibilitychange',visibility))
      if (pictureScenario) {
        const orbit = $('#cams button[value="Orbit"]')
        if (!pressed(orbit)) throw Error('Use a fresh Studio page in Orbit for the camera/readability benchmark')
        cleanup.push(scene.saveObserverCamera())
        scene.resetCamera()
        cameraActive = scenario === 'S1'
        notes.push('Orbit camera standardized for the probe and restored afterward.'+(cameraActive ? ' The eye phase uses the scene’s full picture and sends no peek packet.' : ''))
        if (!cameraActive) page.camera = {mode:'default Orbit'}
      }
      scene.render = function (state, chosen, dt, onFoot, observe) {
        // The fifth argument records a beauty-pass ticket for projection in both variants.
        const result = render.call(this, state, eye || chosen, dt, onFoot,
          instrumented && pictureScenario && !observe ? record => record() : observe)
        if (result && measuring && !document.hidden) {
          const at = clock()
          if (at <= cap) { samples.draws.push([at, segment]); needsSample = instrumented }
        }
        return result
      }
      cleanup.push(() => { scene.render = render })
      if (scenario === 'S4') room.send = function (type, ...args) {
        if (measuring) calls.push(type)
        return send.call(this,type,...args)
      }
      cleanup.push(() => { room.send = send })
      if (scenario === 'S4') {
        const wire = WebSocket.prototype.send
        WebSocket.prototype.send = function (packet) {
          const result = wire.call(this,packet)
          if (typeof packet === 'string' && measuring) {
            try { const decoded = JSON.parse(packet); if (Array.isArray(decoded) && typeof decoded[0] === 'string') messages.push(decoded[0]) } catch {}
          }
          return result
        }
        cleanup.push(() => { WebSocket.prototype.send = wire })
      }
      if (instrumented && scenario === 'S1') window.requestAnimationFrame = function (callback) {
        return raf.call(this, function (time) {
          try { return callback.call(this, time) }
          finally {
            if (measuring && !document.hidden && time <= cap) {
              if (samples.raf.at(-1) !== time) samples.raf.push(time)
              if (needsSample && scenario === 'S1') {
                needsSample = false
                const began = clock()
                try {
                  const picture = scene.observerPicture()
                  cameras.push(picture ? {at:time-start,...cameraSample(scene,picture,root,residents)} : null)
                } catch (error) { sampleError ??= error.message; cameras.push(null) }
                finally { (samples.cameraSamplerMs ??= []).push(clock()-began) }
              }
            }
          }
        })
      }
      cleanup.push(() => { window.requestAnimationFrame = raf })

      if (cameraActive) {
        const [a,b] = residents.map(name => room.s.people[name])
        if ([a?.x,a?.z,b?.x,b?.z].every(Number.isFinite)) middle = {x: (a.x+b.x)/2, z: (a.z+b.z)/2,
          yaw: Math.atan2(b.x-a.x,b.z-a.z)*180/Math.PI}
        if (!middle) throw Error('Camera path requires two resident positions from the initial state')
        scene.lookAt(middle.x,middle.z,8)
        heading = scene.heading*180/Math.PI
        page.camera = {midpoint: middle, startHeading: heading, zoom: '8 m to 0.85 m', eye: residents[0]}
      }
      await sleep(warmup)
      page.stateMeasuredStart = stateCard()
      samples.heapStart = heap()
      if (instrumented && observer && scenario === 'S5') {
        observer.measure(true)
        cleanup.push(() => observer.measure(false))
      }
      const labelStart = observer?.labelWork?.()
      start = clock()
      measuring = true
      if (scenario === 'S4') speedTaskResult = await controls(variant,room,messages,calls,speedState)
      else if (scenario === 'S6') samples.readability = readable(root,scene,scene.observerPicture(),residents)
      else if (scenario === 'S5') {
        cap = start+duration
        samples.panelSchedule = []
        await Promise.all([sleep(duration).then(() => { if (instrumented) observer?.measure(false) }),loadSchedule(start,duration,variant,samples)])
      } else {
        cap = start+duration
        let phase = '', delta = 0, pathError
        await new Promise(resolve => {
          let next = null
          const finish = () => { if (next !== null) window.cancelAnimationFrame(next); clearTimeout(deadline); resolve() }
          const deadline = setTimeout(finish,duration)
          function advance(now) {
            try {
            elapsed = Math.max(0, now-start)
            if (elapsed >= duration) { finish(); return }
            if (scenario === 'S1') {
              if (elapsed < 10000) {
                const angle = 90*elapsed/10000
                scene.adjustCamera(angle-delta); delta = angle
              } else if (elapsed < 20000) {
                const p = (elapsed-10000)/10000
                const aim = ((middle.yaw-heading+90)%360+360)%360-180
                const angle = 90+aim*Math.min(1,4*p)
                scene.adjustCamera(angle-delta); delta = angle
                scene.lookAt(middle.x,middle.z,8*(.85/8)**p)
              } else if (phase !== 'eye') {
                phase = 'eye'
                if ($('#cams button[value="eyes"]')) eye = residents[0]
                else notes.push('Eye phase unavailable: Studio has no eye-camera control.')
              }
            }
            next = window.requestAnimationFrame(advance)
            } catch (error) { pathError = error; finish() }
          }
          try { next = window.requestAnimationFrame(advance) }
          catch (error) { pathError = error; finish() }
        })
        if (pathError) throw pathError
      }
      measuring = false
      const labelEnd = observer?.labelWork?.()
      if (labelStart && labelEnd) {
        samples.labelWork = Object.fromEntries(Object.keys(labelEnd).map(key => [key,labelEnd[key]-labelStart[key]]))
        if (variant === 'B' && ['S1','S5'].includes(scenario) && !samples.labelWork.placements)
          notes.push('Label workload unavailable: no viewer pictures placed labels.')
      }
      samples.heapEnd = heap()
      page.stateEnd = stateCard()
      if (scenario === 'S1' || scenario === 'S5') Object.assign(metrics,summedSamples(samples,notes))
      if (instrumented && scenario === 'S1') {
        const valid = cameras.filter(Boolean), errors = valid.flatMap(s => s.errors), fitted = valid.flatMap(s => s.fittedErrors)
        const count = key => valid.length && variant === 'B' ? valid.reduce((sum,row) => sum+row[key],0) : null
        const max = values => values.length ? values.reduce((a,b) => Math.max(a,b)) : null
        Object.assign(samples,{camera: cameras})
        Object.assign(metrics,{anchorMaxPx: max(errors), anchorP50Px: percentile(errors,.5), anchorP95Px: percentile(errors,.95),
          fittedAnchorMaxPx: max(fitted), fittedAnchorP50Px: percentile(fitted,.5), fittedAnchorP95Px: percentile(fitted,.95),
          wrongLocks: count('wrong'), offPictureLabels: count('outside'),
          wallLabels: count('blocked'), unknownAnchors: count('unknown'), malformedLeaders: count('malformed'),
          centralCoveredPx2: max(valid.map(s => s.covered)), centralCoveredPercent: max(valid.map(s => s.percent).filter(Number.isFinite)),
          headOverlapFrames: valid.length ? valid.filter(s => s.at >= 10000 && s.at < 20000 && s.headsOverlap > 0).length : null,
          wallTestFrames: valid.length ? valid.filter(s => s.blockedHeads > 0).length : null,
          eyeFrames: valid.length ? valid.filter(s => s.eye).length : null, cameraFramesUnavailable: samples.draws.length-valid.length})
        if (!errors.length) notes.push(variant === 'A' ? 'Anchor metrics unavailable: HUD was off.' : 'Independent anchor metrics unavailable: no labels on measurable proxy heads.')
        if (!fitted.length) notes.push('Fitted-head projection unavailable: no measurable fitted-rig labels.')
        if (fitted.length) notes.push('Fitted-head projection uses the renderer’s head position and an independent matrix calculation. Proxy-head positions come from scene.people.')
        if (!valid.length) notes.push('Camera geometry unavailable: no current matrices in observed draws.')
        if (metrics.headOverlapFrames === 0) notes.push('No overlapping heads observed during the zoom phase; use an aligned replay for this gate.')
        if (metrics.wallTestFrames === 0) notes.push('No blocked head observed; use a replay with a wall on the camera path for this gate.')
        if (sampleError) notes.push('Camera sampling error: '+sampleError)
      }
      if (instrumented && scenario === 'S5') {
        samples.hud = observer?.samples() ?? null
        samples.hudCost = observer?.cost?.() ?? null
        samples.observerNodes = root.querySelectorAll('*').length
        const complete = key => samples.hud?.[key]?.length === samples.hud?.[key+'Total'] ? samples.hud[key] ?? [] : []
        const frame = percentiles(complete('frame')), draw = percentiles(complete('draw'))
        Object.assign(metrics,{hudFrameP50Ms: frame.p50, hudFrameP95Ms: frame.p95, hudDrawP50Ms: draw.p50, hudDrawP95Ms: draw.p95,
          observerNodes: samples.observerNodes, retainedListeners: null, heapStartBytes: samples.heapStart, heapEndBytes: samples.heapEnd})
        metrics.panelScheduleErrors = samples.panelSchedule.filter(row => row.error).length
        if (metrics.panelScheduleErrors) notes.push('One or more scheduled layer actions failed. See panelSchedule for timing and errors.')
        if (samples.panelSchedule.some(row => row.limit)) notes.push('Compact load samples have individually opened readings. Simultaneous readings were unavailable.')
        if (frame.p95 === null || draw.p95 === null) notes.push('HUD hook times unavailable for hooks that did not run. The hidden HUD has no frame hooks.')
        if (samples.heapStart === null || samples.heapEnd === null) notes.push('JavaScript heap unavailable: Chromium memory counters were not exposed.')
        notes.push('Retained listeners unavailable: page APIs cannot enumerate listeners. Hook times use complete histories of up to 600 calls per hook. A truncated history has no percentile.')
      }
      if (scenario === 'S4') {
        samples.tasks = speedTaskResult
        for (const task of speedTaskResult) {
          const id = task.id.split('.')[0], writes = (task.messages['settings.apply'] || 0)+(task.messages.setting || 0)
          const zero = ['a','b','c'].includes(id), wireCount = Object.values(task.messages).reduce((sum,n) => sum+n,0)
          Object.assign(metrics,{[id+'TaskMs']: task.ms, [id+'Steps']: task.steps,[id+'FocusLosses']: task.focusLosses,
            [id+'Messages']: wireCount, [id+'Writes']: writes, [id+'InputFailures']: Number(!!task.error),
            [id+'UnexpectedWrites']: zero ? wireCount : Math.max(0, writes-2),
            [id+'WriteCountErrors']: zero ? null : (2-(task.result?.length ?? 0))+(task.result?.filter(change =>
              ((change.messages['settings.apply'] || 0)+(change.messages.setting || 0)) !== 1).length ?? 0),
            [id+'ConfirmedChanges']: Array.isArray(task.result) ? task.result.filter(change => change.readback === change.requested).length : null})
          if (task.id === 'd.speed' && variant === 'B') {
            metrics.dPreviewWrites = task.result?.reduce((sum,change) => sum+(change.previewWrites ?? 0),0) ?? null
            metrics.dConfirmationPresses = task.result?.reduce((sum,change) => sum+change.confirmationPresses,0) ?? null
          }
          if (task.error) notes.push(`${task.id}: ${task.error}. No benchmark retry. Current speed ${room.h.settings?.speed ?? 'unavailable'}.`)
          if (!zero && task.result?.some(change => ((change.messages['settings.apply'] || 0)+(change.messages.setting || 0)) !== 1)) notes.push(`${task.id}: setting write count differed from one per change.`)
        }
        if (variant === 'A') notes.push('Tasks a–c are HUD-only. Task d is the Studio speed route in A and the dock in B. Task e reruns the Studio route with the HUD enabled.')
      }
      if (scenario === 'S6') {
        const still = samples.readability
        Object.assign(metrics,{clippedTexts: still.clipped.length, smallestFontPx: still.minFont, worstContrast: still.worstFive[0]?.ratio ?? null,
          worstBoxColorContrast: still.worstFiveBoxColors[0]?.boxRatio ?? null,
          unknownContrasts: still.palette.filter(row => row.ratio === null).length, studioOverlaps: still.collisions.length,
          maxHeadOverlapPx2: still.headOverlap?.some(r => r.area !== null) ? Math.max(...still.headOverlap.map(r => r.area ?? 0)) : null,
          correctAnswers: null, answerTimeMs: null})
        notes.push('Effective contrast is measured only for determinate CSS composites. The separate box-color ratio treats the nearest CSS background as opaque. World pixels, gradients and unresolved translucent backing are unavailable. Text fully out of a scroll viewport is listed separately.')
        if (still.minFont === null || !still.worstFive.length) notes.push('Font/contrast readings unavailable where there is no visible or measurable HUD text.')
        if (!still.headOverlap?.some(r => r.area !== null)) notes.push('Head overlap unavailable: no resident head box could be projected in this picture.')
        notes.push('Answer accuracy and time unavailable: no evaluator responses were collected.')
      }
    } catch (error) { notes.push('Run incomplete: '+error.message); samples.incomplete = true }
    finally {
      measuring = false
      for (const restore of cleanup.reverse()) {
        try { restore() } catch (error) { notes.push('Restore error: '+error.message) }
      }
      if (speedState.start) {
        try { samples.speedAfter = await finishSpeed(speedRoom,speedState.start,speedState.uncertain) }
        catch (error) { notes.push('Speed reconciliation failed: '+error.message) }
        if (!samples.speedAfter?.verified) {
          samples.incomplete = true
          notes.push('Final speed could not be verified as restored. Discard this disposable world. No uncertain write was repeated.')
        }
      }
      running = false
    }
    return {scenario, variant, run: runId, pair, condition, phase, duration, warmup, build, page, started, ended: new Date().toISOString(), metrics, samples, notes}
  }

  window.hudBench = {run, prepare, helpers: {percentile, project, overlap, contrast, unionArea, readable, finishSpeed, acknowledgedPaceClick}}
})()

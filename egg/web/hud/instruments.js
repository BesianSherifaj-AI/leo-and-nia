import {button,h} from '../ui.js'
import {msg} from '../lang.js'
import {attribute,textField} from './readings.js'

export function instruments(options,owned) {
  const clock = h('span.observer-clock',{tabindex:'0'})
  const update = textField(clock)
  const legend = h('div.observer-legend',{id:'observer-legend'},
    h('p',null,msg('Brackets select a resident. A tick marks a distant head. A line joins each label to its resident.')),
    h('p',null,msg('Solid dot · Speaking. Broken ring · Request pending. Amber ring · Stale Studio feed.')),
    h('p',null,msg('Open end · unresolved request. Badge seconds measure time since Studio saw a change. Open a badge for its source.')),
    h('p',null,msg('Round lamp · live link. Square · offline. Hollow · not measured.')))
  legend.hidden = true
  const key = button(msg('Legend'),owned(() => {
    legend.hidden = !legend.hidden
    attribute(key,'aria-expanded',!legend.hidden)
  }),'',{'aria-controls':legend.id,'aria-expanded':'false'})
  options.append(key,legend)
  let received, stale, last, value
  return {clock,
    receive(now) { received = now },
    get stale() { return stale },
    get value() { return value },
    sample(now,room,frozen) {
      const live = room?.live, paused = room?.s?.paused === true
      const demo = live && room.h?.model?.demo === true && !room.h.model.ready
      const noMind = live && (room.s?.engine?.ready ?? room.h?.model?.ready) === false
      // Even a paused worker publishes every 1.5 s. Use receipt time only.
      stale = live && now-received >= 2500 ? Math.floor((now-received)/1000) : 0
      const signature = [document.documentElement.lang,live,Number.isFinite(received),paused,demo,noMind,frozen,stale].join('/')
      if (signature === last) return
      last = signature
      const source = live === false ? msg('Offline') : live !== true ? msg('Link not measured') :
        !Number.isFinite(received) ? msg('No packet seen yet') : demo ? msg('Demo') : msg('Live')
      const status = [source]
      if (noMind) status.push(msg('No mind connected'))
      if (paused) status.push(msg('World paused'))
      if (frozen) status.push(msg('Display frozen'))
      if (stale) status.push(msg('Stale since {age} s',{age:stale}))
      value = msg('{state}',{state:status.join(' · ')})
      update(value)
      attribute(clock,'title',value)
      attribute(clock,'data-state',stale || paused || frozen || live && !Number.isFinite(received) ? 'wait' : live ? 'live' : 'offline')
    }}
}

// Work in picture coordinates, including a letterboxed or inset camera.
export function panelSlots({ui,settings,slot,place,stage,bands,sides,panelWidth,inspectorWidth,rtl,narrow,diagnosticHeight,dockSide,middleDock}) {
  const right = [...sides].reverse()
  const handle = (end,openable) => {
    const zones = end ? [...right,...bands] : [...sides,...bands]
    return openable ? slot(zones,26,26,end ? !rtl : rtl) || slot([stage],26,26,end ? !rtl : rtl) :
      slot([...zones,stage],104,26,end ? !rtl : rtl)
  }
  if (settings.inspector && middleDock) {
    ui.inspector.close(false)
    ui.inspector.layout(true)
    place(ui.regions.inspector,handle(dockSide !== 1,true))
  } else if (settings.inspector) {
    const inspectEnd = dockSide !== 1
    const zones = dockSide === undefined ? right : [sides[1-dockSide]]
    const end = inspectEnd ? !rtl : rtl
    const rail = () => {
      const full = slot(zones,inspectorWidth,80,end,false,true)
      if (!full || full.bottom-full.top >= 360) return full
      // Keep the spine running beside the panel grip if the marginal
      // loss of width buys a useful stretch of uninterrupted height.
      for (let w=inspectorWidth-8;w>=168;w-=8) {
        const inset = slot(zones,w,full.bottom-full.top+121,end,false,true)
        if (inset && inset.bottom-inset.top > full.bottom-full.top+120) return inset
      }
      return full
    }
    const regular = !narrow && rail()
    const sheet = !regular && (dockSide === undefined ? sheetSlot(slot,stage,bands,right,panelWidth,!rtl,true) :
      slot(zones,inspectorWidth,178,end,false,true))
    ui.inspector.layout(!regular,Boolean(regular || sheet))
    place(ui.regions.inspector,regular || ui.inspector.expanded && sheet || (dockSide === undefined ?
      handle(true,Boolean(sheet)) : slot(zones,sheet ? 26 : 104,26,end)))
  }
  if (settings.diagnostics) {
    const bar = !narrow && slot(bands,252,diagnosticHeight,rtl)
    const sheet = sheetSlot(slot,stage,bands,sides,panelWidth,rtl,true)
    if (!sheet) ui.diagnostics.close(false)
    const wide = ui.diagnostics.expanded ? sheet : bar
    ui.diagnostics.compact(!wide || narrow,Boolean(sheet))
    place(ui.regions.diagnostics,wide || handle(false,Boolean(sheet)))
  }
}

export function sheetSlot(slot,stage,bands,sides,w,end,allowMiddle = false) {
  const width = stage.right-stage.left
  if (w >= 112) {
    const rail = slot(sides,w,178,end,false,true)
    if (rail) return rail
  }
  const height = Math.floor(bands[0].bottom-stage.top)
  for (const minimum of [90,80]) {
    if (height < minimum) continue
    for (const size of [450,288,204]) {
      const sheet = slot(bands,Math.min(size,width),minimum,end,false,true)
      if (sheet) return sheet
    }
  }
  if (allowMiddle) for (const size of [450,288,204,152]) {
    const sheet = slot([stage],Math.min(size,width),80,end,false,true)
    if (sheet) return sheet
  }
  return null
}

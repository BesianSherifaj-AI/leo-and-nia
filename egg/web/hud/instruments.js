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
  let received, stale, last
  return {clock,
    receive(now) { received = now },
    get stale() { return stale },
    sample(now,room,frozen) {
      const live = room?.live, paused = room?.s?.paused === true
      const demo = live && room.h?.model?.demo === true && !room.h.model.ready
      // Even a paused worker publishes every 1.5 s. Use receipt time only.
      stale = live && now-received >= 2500 ? Math.floor((now-received)/1000) : 0
      const signature = [live,Number.isFinite(received),paused,demo,frozen,stale].join('/')
      if (signature === last) return
      last = signature
      const source = live === false ? msg('Offline') : demo ? msg('Demo') :
        live === true && Number.isFinite(received) ? msg('Live') : msg('Link not measured')
      const status = [source]
      if (paused) status.push(msg('World paused'))
      if (frozen) status.push(msg('Display frozen'))
      if (stale) status.push(msg('Stale since {age} s',{age:stale}))
      const value = msg('{state}',{state:status.join(' · ')})
      update(value)
      attribute(clock,'title',value)
      attribute(clock,'data-state',stale || paused || frozen || live && !Number.isFinite(received) ? 'wait' : live ? 'live' : 'offline')
    }}
}

// Work in picture coordinates, including a letterboxed or inset camera.
export function panelSlots({ui,settings,slot,place,stage,bands,sides,panelWidth,rtl,narrow,diagnosticHeight}) {
  const right = [...sides].reverse()
  const handle = end => slot(end ? [...right,...bands] : [...sides,...bands],26,26,end ? !rtl : rtl)
  if (settings.inspector) {
    const rail = () => {
      const full = slot(right,panelWidth,80,!rtl,false,true)
      if (!full || full.bottom-full.top >= 360) return full
      // Keep the spine running beside the panel grip if the marginal
      // loss of width buys a useful stretch of uninterrupted height.
      for (let w=panelWidth-8;w>=168;w-=8) {
        const inset = slot(right,w,full.bottom-full.top+121,!rtl,false,true)
        if (inset && inset.bottom-inset.top > full.bottom-full.top+120) return inset
      }
      return full
    }
    const box = narrow ? ui.inspector.expanded && sheetSlot(slot,stage,bands,right,panelWidth,!rtl) : rail()
    ui.inspector.layout(narrow,Boolean(box))
    place(ui.regions.inspector,box || narrow && handle(true))
  }
  if (settings.diagnostics) {
    const open = ui.diagnostics.expanded
    const wide = open ? sheetSlot(slot,stage,bands,sides,panelWidth,rtl) :
      !narrow && slot(bands,252,diagnosticHeight,rtl)
    if (!wide && open) ui.diagnostics.close()
    ui.diagnostics.compact(!wide || narrow)
    place(ui.regions.diagnostics,wide || handle(false))
  }
}

export function sheetSlot(slot,stage,bands,sides,w,end) {
  const width = stage.right-stage.left
  if (w >= 150) {
    const rail = slot(sides,w,178,end,false,true)
    if (rail) return rail
  }
  const height = Math.floor(bands[0].bottom-stage.top)
  for (const minimum of [90,74,56]) {
    if (height < minimum) continue
    for (const size of [450,288,204]) {
      const sheet = slot(bands,Math.min(size,width),minimum,end,false,true)
      if (sheet) return sheet
    }
  }
  return w >= 96 && slot(sides,w,104,end,false,true)
}

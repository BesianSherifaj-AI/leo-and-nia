import {button,h} from '../ui.js'
import {localize, msg} from '../lang.js'
import {ageSince, invalid, unmatched} from './signals.js'

export function textField(parent) {
  const node = document.createTextNode('')
  parent.append(node)
  return value => { if (node.data !== String(value)) localize(node, value) }
}

export const missing = () => msg('not measured')
export const unmeasuredAge = () => msg('age not measured')
export const short = n => Math.round(n*10)/10
export const seenLabel = age => age === null ? msg('seen age not measured') :
  msg('seen {age} s ago', {age: Math.floor(age/100)/10})
export const readingValue = value => value === invalid ? msg('invalid reading') :
  value === unmatched ? msg('identity not matched') : value ?? missing()

export function changeClock() {
  const tracked = new Map()
  return {
    clear: () => tracked.clear(),
    seen(key, value, now) {
      const signature = JSON.stringify(value)
      const previous = tracked.get(key)
      if (!previous || previous.signature !== signature) {
        tracked.set(key,{signature, at: previous ? now : null})
      }
      return ageSince(now,tracked.get(key).at)
    }
  }
}

export function attribute(node,key,value) {
  if (node.getAttribute(key) !== String(value)) node.setAttribute(key,String(value))
}

export function badgeWord(kind) {
  switch (kind) {
    case 'observed': return msg('observed')
    case 'declared': return msg('declared')
    case 'derived': return msg('derived')
    case 'invalid': return msg('invalid')
    default: return missing()
  }
}

// One disclosure at a time, shared by the rail and strip. Keep the text nodes
// alive through samples so focus and the reader's scroll position survive.
export function disclosures(owned) {
  let active
  return (prefix,id) => {
    const detail = h('small.observer-source',{id:prefix+'-'+id})
    detail.hidden = true
    const badge = button('',owned(() => {
      const show = detail.hidden
      active?.()
      if (!show) return
      detail.hidden = false
      attribute(badge,'aria-expanded',true)
      active = close
    }),'observer-badge',{'aria-controls':detail.id,'aria-expanded':'false',title:msg('Source and timing')})
    badge.replaceChildren()
    const word = textField(badge), evidence = textField(detail)
    function close() {
      if (!detail.hidden) detail.hidden = true
      attribute(badge,'aria-expanded',false)
      if (active === close) active = null
    }
    return {badge,detail,evidence,close,mark(kind,age,stale) {
      const old = stale && ['observed','declared','derived'].includes(kind)
      attribute(badge,'data-kind',old ? 'stale' : kind)
      if (old) { word(msg('Stale · {age} s',{age:stale})); return }
      const label = badgeWord(kind)
      word(Number.isFinite(age) ? msg('{label} · {seconds} s',{label,seconds:Math.floor(age/100)/10}) : label)
    }}
  }
}

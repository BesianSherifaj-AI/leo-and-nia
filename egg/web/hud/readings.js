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

import {msg} from '../lang.js'
import {uncover} from '../subpages.js'

const rings = new WeakMap()

export function showCommand(place, studio) {
  const panel = place.page ? studio?.show?.(place.page) : document
  const root = place.shadow ? panel?.querySelector('.editor-host > div')?.shadowRoot : panel
  if (!root) return false
  const labels = place.label ? [place.label, String(msg(place.label))] : []
  const matches = place.id ? [root.getElementById?.(place.id) ?? root.querySelector('#'+place.id)].filter(Boolean)
    : place.control ? Array.from(root.querySelectorAll('[data-dock-control]')).filter(node => node.getAttribute('data-dock-control') === place.control)
    : Array.from(
    root.querySelectorAll('button, select, input, label, [role=button]')).filter(node => {
      if (node.closest?.('.subpages')) return false
      return [node.getAttribute('data-en-label'), node.getAttribute('aria-label'),
        node.getAttribute('title'), node.textContent?.trim()].some(label => labels.includes(label))
    })
  if (matches.length !== 1 || matches[0].closest?.('[hidden]')) return false
  const node = matches[0]
  uncover(node)
  for (let group = node.closest?.('details'); group; group = group.parentElement?.closest('details')) group.open = true
  rings.get(node)?.()
  const outline = node.style.outline, offset = node.style.outlineOffset
  node.style.outline = '2px solid var(--hud-signal, #6accc6)'
  node.style.outlineOffset = '2px'
  node.scrollIntoView?.({block: 'nearest', inline: 'nearest'})
  const restore = () => {
    clearTimeout(timer)
    node.style.outline = outline
    node.style.outlineOffset = offset
    rings.delete(node)
  }
  const timer = setTimeout(restore, 2000)
  rings.set(node, restore)
  return true
}

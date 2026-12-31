import {h} from '../ui.js'
import {msg} from '../lang.js'
import {attribute,textField} from './readings.js'

// Three's column-major matrices and CSS pixels. The picture may be inset
// inside a larger overlay, so its origin is part of the projection.
export function projectHead(head, view, projection, picture) {
  const {x, y, z, size} = head
  const vx = view[0]*x + view[4]*y + view[8]*z + view[12]
  const vy = view[1]*x + view[5]*y + view[9]*z + view[13]
  const vz = view[2]*x + view[6]*y + view[10]*z + view[14]
  const w = projection[3]*vx + projection[7]*vy + projection[11]*vz + projection[15]
  if (vz >= 0 || w <= 0 || picture.width <= 0 || picture.height <= 0) return null
  const nx = (projection[0]*vx + projection[4]*vy + projection[8]*vz + projection[12])/w
  const ny = (projection[1]*vx + projection[5]*vy + projection[9]*vz + projection[13])/w
  const nz = (projection[2]*vx + projection[6]*vy + projection[10]*vz + projection[14])/w
  const px = picture.left + (nx + 1)*picture.width/2
  const py = picture.top + (1 - ny)*picture.height/2
  const headPx = Math.abs(projection[5])*size*picture.height/(2*w)
  if (![vz, w, nx, ny, nz, px, py, headPx].every(Number.isFinite) || headPx <= 0 ||
      Math.abs(nx) > 1 || Math.abs(ny) > 1 || Math.abs(nz) > 1) return null
  return {x: px, y: py, nx, ny, depth: -vz, headPx}
}

export function labelDetail(px, previous = 'tick') {
  if (!Number.isFinite(px) || px < 20) return 'tick'
  if (px > 60 || previous === 'state' && px >= 52) return 'state'
  if (px > 26 || previous !== 'tick') return 'name'
  return 'tick'
}

const moves = [[0, 0], [-24, -14], [24, -14], [-40, 0], [40, 0], [0, -30]]
const overlaps = (a, b) => a.left < b.right + 3 && a.right > b.left - 3 &&
  a.top < b.bottom + 3 && a.bottom > b.top - 3

const contains = (box, x, y) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom
const orient = (a, b, c) => (b.x-a.x)*(c.y-a.y) - (b.y-a.y)*(c.x-a.x)
function crosses(a, b, c, d) {
  return Math.max(a.x,b.x) >= Math.min(c.x,d.x) && Math.max(c.x,d.x) >= Math.min(a.x,b.x) &&
    Math.max(a.y,b.y) >= Math.min(c.y,d.y) && Math.max(c.y,d.y) >= Math.min(a.y,b.y) &&
    orient(a,b,c)*orient(a,b,d) <= 0 && orient(c,d,a)*orient(c,d,b) <= 0
}
const start = box => ({x:(box.left+box.right)/2,y:box.bottom})
function leaderHits(from, to, box) {
  if (contains(box,from.x,from.y) || contains(box,to.x,to.y)) return true
  const a = {x:box.left,y:box.top}, b = {x:box.right,y:box.top}
  const c = {x:box.right,y:box.bottom}, d = {x:box.left,y:box.bottom}
  return crosses(from,to,a,b) || crosses(from,to,b,c) || crosses(from,to,c,d) || crosses(from,to,d,a)
}

export function placeLabels(tags, selected, picture, exclusions = [], anchors = tags) {
  const ordered = [...tags.filter(tag => tag.id === selected), ...tags.filter(tag => tag.id !== selected)]
  const occupied = [...exclusions]
  const placed = []
  for (const tag of ordered) {
    for (const [dx, dy] of moves) {
      const left = tag.x + dx - tag.width/2
      const bottom = tag.y + dy - 6
      const box = {left, right: left + tag.width, top: bottom - tag.height, bottom}
      if (box.left < picture.left || box.right > picture.left + picture.width ||
          box.top < picture.top || box.bottom > picture.top + picture.height ||
          occupied.some(other => overlaps(box, other) || leaderHits(start(box), tag, other)) ||
          anchors.some(other => other.id !== tag.id && (other.bounds ?
            overlaps(box,other.bounds) || leaderHits(start(box),tag,other.bounds) : contains(box,other.x,other.y))) ||
          placed.some(other => leaderHits(start(other), other, box) || crosses(start(box),tag,start(other),other))) continue
      occupied.push(box)
      placed.push({...box, id: tag.id, x: tag.x, y: tag.y})
      break
    }
  }
  return placed
}

// The supplied anchor is just above the face. Protect nearby anatomy even
// for residents which lose the label collision contest.
export function protect(anchors,point,body,observed,viewport) {
  const reserve = ({x,y,headPx},r) => {
    const pad = Math.max(5,headPx*r)
    anchors.push({x,y,bounds:{left:x-pad,right:x+pad,top:y-pad,bottom:y+pad}})
  }
  if (point) {
    const {x,y,headPx} = point, pad = Math.max(5,headPx*.65)
    anchors.push({bounds:{left:x-pad,right:x+pad,top:y+1,bottom:y+2*pad}})
  }
  if (!body) return
  for (const p of [body.hand,body.left,body.goals?.right,body.goals?.left,body.action?.point,body.action?.to,body.action?.target]) {
    if (!p) continue
    const hand = projectHead({x:p.x,y:p.y,z:p.z,size:.24},observed.view,observed.projection,viewport)
    if (hand) reserve(hand,1.2)
  }
}

function beacon(row,layer) {
  row.lead = h('i.observer-leader')
  row.nameNode = h('b',{dir:'auto'})
  row.stateNode = h('small')
  row.tag = h('div.observer-tag',null,row.nameNode,row.stateNode)
  row.beacon = h('div.observer-beacon',{'aria-hidden':'true'},row.lead,row.tag)
  row.setName = textField(row.nameNode)
  row.setState = textField(row.stateNode)
  layer.append(row.beacon)
}

export function tagSize(row,layer,chosen,stale) {
  if (!row.beacon) beacon(row,layer)
  const {name,detail,speaking,pending,asleep} = row
  const state = detail === 'tick' ? '' : stale ? 'stale' : asleep ? 'asleep' : detail !== 'state' ? '' : speaking ? 'speaking' : pending ? 'pending' : ''
  const signature = [document.documentElement.lang,name,detail,chosen,state,state === 'stale' ? String(stale).length : 0].join('/')
  if (state === 'stale' && row.age !== stale) row.setState(msg('Stale · {age} s',{age:stale}))
  row.age = state === 'stale' ? stale : null
  if (row.signature !== signature) {
    row.signature = signature
    row.setName(msg('{name}',{name}))
    row.nameNode.hidden = detail === 'tick'
    if (state !== 'stale') row.setState(state === 'speaking' ?
      msg('Speaking') : state === 'asleep' ? msg('Asleep') : state === 'pending' ? msg('Request pending') : msg(''))
    row.stateNode.hidden = !state
    attribute(row.tag,'data-mark',state)
    row.beacon.classList.toggle('chosen',chosen)
    row.beacon.classList.toggle('tick',detail === 'tick')
    row.beacon.hidden = false
    row.width = row.beacon.offsetWidth
    row.height = row.beacon.offsetHeight
  }
  return {width:row.width,height:row.height}
}

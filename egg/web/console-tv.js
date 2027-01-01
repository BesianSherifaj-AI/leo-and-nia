import {displayAPI} from './pixels.js'
import {frame, status} from './world/console-link.js'

const width = 256, height = 128
const off = {w: width, h: height, bg: '#080d12', ops: [], visual: 'console-tv/off'}
const noSignal = {w: width, h: height, bg: '#101e35', ops: [], visual: 'console-tv/["no-signal",null,[]]'}
const signalDisplay = displayAPI(noSignal)
signalDisplay.rect([75, 54, 106, 22, '#203551'], {})
signalDisplay.text([79, 58, 'NO SIGNAL', '#b6cdee', 18], {})

// Derived pictures belong to this runtime, never to the saved link.
const pictures = new WeakMap()
const wireFrames = new WeakMap([[off, {visual: off.visual}], [noSignal, {visual: noSignal.visual}]])
const sprites = {
  '#': {
    rows: ['11111', '22212', '11111', '21222', '11111'],
    colors: {'1': '#83a9bf', '2': '#4a687d'}
  },
  '*': {
    rows: ['..1..', '.121.', '12221', '.121.', '..1..'],
    colors: {'1': '#bf752f', '2': '#ffcc73'}
  },
  '+': {
    rows: ['1.1.1', '.121.', '12221', '.121.', '1.1.1'],
    colors: {'1': '#5ac498', '2': '#c9ffda'}
  },
  '@': {
    rows: ['.111.', '12221', '12121', '.111.', '11.11'],
    colors: {'1': '#a1eff9', '2': '#18a7bf'}
  }
}

// Recheck the live signal before reusing a display list.
export function consoleTVFrame(link, tvId) {
  if (!link || link.ready === false || link.devices.tv !== tvId) return off
  const {tv, video} = status(link)
  if (!tv) return off
  if (!video || link.tvInput !== 'video') return noSignal

  const {x, y, lit} = link.kit.game
  const cached = pictures.get(link)
  if (cached && cached.x === x && cached.y === y &&
      cached.lit.length === lit.length && lit.every((id, i) => cached.lit[i] === id)) return cached.screen

  const screen = buildPicture(frame(link, tvId))
  pictures.set(link, {x, y, lit: [...lit], screen})
  wireFrames.set(screen, {visual: screen.visual})
  return screen
}

export function consoleTVWireFrame(frame) {
  return wireFrames.get(frame)
}

// A packet is self-contained. The visual revision carries the five rows,
// score and mode, so a viewer can draw it without any earlier packets.
export function restoreConsoleTVFrame(visual) {
  if (visual === off.visual) return off
  if (visual === noSignal.visual) return noSignal
  const prefix = 'console-tv/'
  if (typeof visual !== 'string' || visual.length > 80 || !visual.startsWith(prefix)) return null
  let state
  try {
    state = JSON.parse(visual.slice(prefix.length))
  } catch {
    return null
  }
  if (!Array.isArray(state) || state.length !== 3) return null
  const [mode, score, rows] = state
  if (!Number.isInteger(score) || score < 0 || score > 3 || mode !== (score === 3 ? 'won' : 'play') ||
      !Array.isArray(rows) || rows.length !== 5 ||
      rows.some(row => typeof row !== 'string' || row.length !== 5 || !/^[.#*+@]+$/.test(row))) return null
  const cells = rows.join('')
  const lit = cells.split('+').length - 1
  if (cells.split('@').length !== 2 || lit > score || lit < score - 1) return null
  return buildPicture({mode, score, rows})
}

// The workshop's screen mesh draws this display list into its own CanvasTexture.
function buildPicture({mode, rows, score}) {
  const screen = {
    w: width, h: height, bg: '#101c2a', ops: [],
    visual: 'console-tv/' + JSON.stringify([mode, score, rows])
  }
  const {rect, sprite, text} = displayAPI(screen)
  const columns = Math.max(...rows.map(row => row.length))
  const size = Math.floor(110 / Math.max(rows.length, columns))
  const left = 12 + Math.floor((110 - columns * size) / 2)
  const top = Math.floor((height - rows.length * size) / 2)
  const scale = Math.floor((size - 4) / 5)
  const inset = Math.floor((size - scale * 5) / 2)
  for (const [row, line] of rows.entries()) {
    for (const [column, cell] of Array.from(line).entries()) {
      const x = left + column * size, y = top + row * size
      rect([x, y, size - 1, size - 1, '#1d3447'], {})
      if (Object.hasOwn(sprites, cell)) sprite([x + inset, y + inset, sprites[cell], scale], {})
    }
  }
  rect([135, 9, 1, 110, '#344c60'], {})
  text([149, 37, 'BEACONS', '#a2bcd1', 15], {})
  text([149, 55, String(score), '#ffd084', 28], {})
  if (mode === 'won') text([149, 91, 'COMPLETE', '#c9ffda', 15], {})
  return screen
}

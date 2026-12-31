// Adjust only the viewer's drawing buffer. DOM text and the hidden eyes page
// keep their own resolution and quality.
export function createPixelController({ floor = .62, down = .82, recover = .04, targetMs = 1000 / 60 } = {}) {
  let scale = 1, average = 0, over = 0, quietSince = null, lastChange = -Infinity
  const tickMs = 1000 / 60
  const cadenceSlack = targetMs >= tickMs
    ? Math.max(0, Math.ceil(targetMs / tickMs - 1e-3) * tickMs - targetMs) : 0
  return {
    get scale() { return scale },
    reset() { scale = 1; average = over = 0; quietSince = null; lastChange = -Infinity },
    observe(frameMs, now) {
      if (!Number.isFinite(frameMs) || frameMs <= 0 || frameMs > 500 || !Number.isFinite(now)) return false
      // A 60 Hz display quantizes a 45 FPS schedule into alternating 1 and
      // 2 tick gaps. Remove only that unavoidable extra tick fraction.
      const measured = Math.max(targetMs, frameMs - cadenceSlack)
      average = average ? average * .85 + measured * .15 : measured
      over = average > targetMs * 1.18 ? over + 1 : Math.max(0, over - 1)
      if (over >= 8 && now - lastChange > 1200 && scale > floor) {
        scale = Math.max(floor, Math.round(scale * down * 100) / 100)
        over = 0; quietSince = null; lastChange = now
        return true
      }
      // A stream paced at its requested FPS naturally measures near targetMs.
      // Requiring <72% made recovery impossible while the cap was active.
      if (average < targetMs * 1.12) {
        if (quietSince === null) quietSince = now
        if (now - quietSince >= 5000 && now - lastChange > 1200 && scale < 1) {
          scale = Math.min(1, Math.round((scale + recover) * 100) / 100)
          quietSince = now; lastChange = now
          return true
        }
      } else quietSince = null
      return false
    }
  }
}

const buffers = new WeakMap()
export function viewerBuffer({ picture, viewportSize }, baseRatio, basePixels, scale) {
  let last = buffers.get(picture)
  if (!last) buffers.set(picture, last = { requestedScale: 1 })
  const { width, height } = viewportSize
  const dpr = window.devicePixelRatio || 1
  scale ??= last.requestedScale
  last.requestedScale = scale
  if (!width || !height) return false
  if (width === last.width && height === last.height && dpr === last.dpr &&
      baseRatio === last.baseRatio && basePixels === last.basePixels && scale === last.scale) return false
  const canvas = picture.gl.domElement
  const oldWidth = canvas.width, oldHeight = canvas.height
  const cappedRatio = Math.min(baseRatio, dpr,
    Math.sqrt(basePixels / Math.max(1, width * height)))
  picture.resize(width, height, cappedRatio * scale)
  Object.assign(last, { width, height, dpr, baseRatio, basePixels, scale })
  return canvas.width !== oldWidth || canvas.height !== oldHeight
}

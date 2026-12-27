// Bounded resident memory and archive handoff. The world remains the source of current facts.
export const STORY_ROWS = 160
export const ARCHIVE_BATCH = 80
const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim()
const terms = value => new Set((clean(value).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter(x => x.length < 48))
function similarity(a, b) {
  const x = terms(a), y = terms(b)
  if (!x.size || !y.size) return 0
  let same = 0
  for (const word of x) if (y.has(word)) same++
  return same / (x.size + y.size - same)
}
function rowText(row) { return String(row || '').replace(/^\d{1,2}:\d{2} /, '').replace(/ \(x\d+, last \d{1,2}:\d{2}\)$/, '') }
function repeatCount(row) { return +(row.match(/ \(x(\d+), last \d{1,2}:\d{2}\)$/)?.[1] || 1) }

export function upgradeMind(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return {}
  if (m.memoryVersion === 1) return m
  if (!Array.isArray(m.story)) m.story = []
  if (!Array.isArray(m.rowTimes)) m.rowTimes = Array(m.story.length).fill(null)
  if (m.rowTimes.length < m.story.length) m.rowTimes = [...Array(m.story.length - m.rowTimes.length).fill(null), ...m.rowTimes]
  if (m.rowTimes.length > m.story.length) m.rowTimes = m.story.length ? m.rowTimes.slice(-m.story.length) : []
  if (!Array.isArray(m.rowFirstTimes)) m.rowFirstTimes = [...m.rowTimes]
  if (m.rowFirstTimes.length < m.story.length) m.rowFirstTimes = [...Array(m.story.length - m.rowFirstTimes.length).fill(null), ...m.rowFirstTimes]
  if (m.rowFirstTimes.length > m.story.length) m.rowFirstTimes = m.story.length ? m.rowFirstTimes.slice(-m.story.length) : []
  if (!Array.isArray(m.archivePending)) m.archivePending = []
  if (!Array.isArray(m.today)) m.today = []
  if (!Array.isArray(m.long)) m.long = []
  if (!Array.isArray(m.repeatFacts)) m.repeatFacts = []
  m.archivePending = m.archivePending.map(row => typeof row === 'string' ? {text:row,at:null} : row).filter(row => row && typeof row.text === 'string')
  m.todayDay ??= ''
  m.reviewDay ??= ''
  if (!Number.isFinite(m.reviewAt) || m.reviewAt <= 0) m.reviewAt = Date.now()
  m.reviewPending ??= false
  m.memoryVersion = 1
  return m
}

export function queueArchive(m, rows) {
  if (!Array.isArray(rows) || !rows.length) return
  m.archivePending ??= []
  for (const row of rows) {
    const text = String(typeof row === 'object' ? row.text || '' : row || '').slice(0, 620)
    if (text) m.archivePending.push({text, at: Number.isFinite(row?.at) ? row.at : null})
  }
}

export function storyRow(m, line, at, day, nowLabel) {
  upgradeMind(m)
  line = clean(line).slice(0, 620)
  if (!line) return false
  for (let i = m.story.length - 1; i >= 0; i--) {
    const then = m.rowTimes[i]
    if (Number.isFinite(then) && at - then > 540) break
    if (then == null || at - then < 0 || at - then > 540) continue
    const old = rowText(m.story[i])
    if (similarity(old, line) < .86) continue
    const count = repeatCount(m.story[i]) + 1
    m.story[i] = m.story[i].replace(/ \(x\d+, last \d{1,2}:\d{2}\)$/, '') + ` (x${count}, last ${nowLabel})`
    m.rowTimes[i] = at
    if (count >= 3) {
      const key = old.toLowerCase()
      const first = m.rowFirstTimes[i] ?? then
      m.repeatFacts = [{key, firstAt:first, text: `You said almost the same thing ${count} times in ${Math.max(1, Math.ceil((at - first) / 60))} minutes.`, at}]
    }
    return false
  }
  if (m.day !== day) {
    m.day = day
    m.story.push('— ' + day + ' —')
    m.rowTimes.push(at)
    m.rowFirstTimes.push(at)
  }
  m.story.push(nowLabel + ' ' + line)
  m.rowTimes.push(at)
  m.rowFirstTimes.push(at)
  if (m.todayDay !== day) { m.today = []; m.todayDay = day }
  m.today.push(nowLabel + ' ' + line)
  if (m.today.length > 24) m.today.splice(0, m.today.length - 24)
  if (m.story.length > STORY_ROWS) {
    const count = m.story.length - STORY_ROWS
    const old = m.story.splice(0, count), times = m.rowTimes.splice(0, count)
    m.rowFirstTimes.splice(0, count)
    m.archivePending.push(...old.map((text, i) => ({text, at: times[i]})).filter(q => !/^— .+ —$/.test(q.text)))
  }
  m.storyRev = (m.storyRev || 0) + 1
  return true
}

export function archiveBatch(m) {
  return (Array.isArray(m.archivePending) ? m.archivePending : []).slice(0, ARCHIVE_BATCH)
}
export function archiveAck(m, count) {
  if (Number.isInteger(count) && count > 0) m.archivePending.splice(0, Math.min(count, m.archivePending.length))
}

export function reviewDue(m, day, now = Date.now(), asleep = false) {
  upgradeMind(m)
  if (m.reviewPending || !m.today.length) return false
  if (asleep ? m.reviewDay === day : now - m.reviewAt < 90 * 60 * 1000) return false
  m.reviewPending = true
  m.reviewPendingDay = day
  return true
}
export function finishReview(m, day, answer, now = Date.now()) {
  upgradeMind(m)
  const lines = value => Array.isArray(value) ? value.map(q => clean(q).slice(0, 220)).filter(Boolean).slice(0, 12) : []
  const keep = lines(answer?.keep), change = lines(answer?.change)
  m.today = [...keep].slice(-24)
  for (const text of change) {
    const key = [...terms(text)][0]
    const index = key ? m.long.findIndex(row => terms(row.text).has(key)) : -1
    const row = {text, at: Math.round(now / 1000)}
    if (index >= 0) m.long[index] = row
    else m.long.push(row)
  }
  m.long = m.long.slice(-40)
  m.reviewDay = day
  m.reviewAt = now
  m.reviewPending = false
  delete m.reviewPendingDay
}
export function failReview(m) { m.reviewPending = false; delete m.reviewPendingDay }
export function forgetMemory(m, word) {
  upgradeMind(m)
  const query = terms(word)
  if (!query.size) return 0
  const matches = value => {
    const have = terms(value)
    return [...query].every(term => have.has(term))
  }
  const before = m.story.length + m.today.length + m.long.length + (m.past ? 1 : 0)
  const kept = m.story.map((text, index) => ({text, at: m.rowTimes[index], firstAt:m.rowFirstTimes[index]})).filter(row => !matches(rowText(row.text)))
  m.story = kept.map(row => row.text)
  m.rowTimes = kept.map(row => row.at)
  m.rowFirstTimes = kept.map(row => row.firstAt)
  m.today = m.today.filter(text => !matches(text))
  m.long = m.long.filter(row => !matches(row.text))
  if (m.past && matches(m.past)) m.past = ''
  m.repeatFacts = m.repeatFacts.filter(row => !matches(row.text))
  m.archiveRecall = (m.archiveRecall || []).filter(row => !matches(row.text))
  m.storyRev = (m.storyRev || 0) + 1
  return before - (m.story.length + m.today.length + m.long.length + (m.past ? 1 : 0))
}

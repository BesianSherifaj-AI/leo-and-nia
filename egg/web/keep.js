// Bounded resident memory and archive handoff. The world remains the source of current facts.
export const STORY_ROWS = 160
export const ARCHIVE_BATCH = 80
export const ARCHIVE_PENDING = 160
const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim()
const terms = value => new Set((clean(value).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []).filter(x => x.length < 48))
const termCache = new Map()
function cachedTerms(value) {
  const key = rowText(value).toLowerCase()
  if (termCache.has(key)) { const found = termCache.get(key); termCache.delete(key); termCache.set(key, found); return found }
  const found = terms(key)
  termCache.set(key, found)
  if (termCache.size > 512) termCache.delete(termCache.keys().next().value)
  return found
}
function similarity(a, b) {
  const x = cachedTerms(a), y = cachedTerms(b)
  if (!x.size || !y.size) return 0
  let same = 0
  for (const word of x) if (y.has(word)) same++
  return same / (x.size + y.size - same)
}
const repeatTail = /(?: \(x\d+, last \d{1,2}:\d{2}(?::\d{2})?\))+$/
export function rowText(row) { return String(row || '').replace(/^\d{1,2}:\d{2}(?::\d{2})?\s+/, '').replace(repeatTail, '') }
function repeatCount(row) {
  const tail = repeatTail.exec(row)?.[0] || ''
  return [...tail.matchAll(/\(x(\d+),/g)].reduce((count, match) => count + Math.max(0, Number(match[1]) - 1), 1)
}

export function upgradeMind(m) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return {}
  if (m.memoryVersion === 3) return m
  const legacyMemory = m.memoryVersion === 1 || m.memoryVersion === 2
  const unversionedMemory = m.memoryVersion == null
  if (!Array.isArray(m.story)) m.story = []
  if (!Array.isArray(m.rowTimes)) m.rowTimes = Array(m.story.length).fill(null)
  if (m.rowTimes.length < m.story.length) m.rowTimes = [...Array(m.story.length - m.rowTimes.length).fill(null), ...m.rowTimes]
  if (m.rowTimes.length > m.story.length) m.rowTimes = m.story.length ? m.rowTimes.slice(-m.story.length) : []
  if (!Array.isArray(m.rowFirstTimes)) m.rowFirstTimes = [...m.rowTimes]
  if (m.rowFirstTimes.length < m.story.length) m.rowFirstTimes = [...Array(m.story.length - m.rowFirstTimes.length).fill(null), ...m.rowFirstTimes]
  if (m.rowFirstTimes.length > m.story.length) m.rowFirstTimes = m.story.length ? m.rowFirstTimes.slice(-m.story.length) : []
  if (!Array.isArray(m.rowPrivate)) m.rowPrivate = m.story.map(row => /^\d{1,2}:\d{2}(?::\d{2})? (?:Your host told only you, private|You answered your host, private):/.test(String(row)))
  if (m.rowPrivate.length < m.story.length) m.rowPrivate = [...Array(m.story.length - m.rowPrivate.length).fill(false), ...m.rowPrivate]
  if (m.rowPrivate.length > m.story.length) m.rowPrivate = m.story.length ? m.rowPrivate.slice(-m.story.length) : []
  if (legacyMemory && m.rowPrivate.some(Boolean)) m.privateHistoryUncertain = true
  if (!Array.isArray(m.archivePending)) m.archivePending = []
  if (!Array.isArray(m.today)) m.today = []
  if (!Array.isArray(m.long)) m.long = []
  if (!Array.isArray(m.repeatFacts)) m.repeatFacts = []
  if (!Array.isArray(m.book)) m.book = []
  if (unversionedMemory && (m.past || m.long.length || m.pages)) m.privateHistoryUncertain = true
  // An older save kept its whole life in one list. The open rows stay known: the newest of its last day as today, the rest as earlier life.
  if (unversionedMemory && m.story.length && !m.today.length) {
    const rows = m.story.map((row, i) => ({text:clean(row), secret:!!m.rowPrivate[i]})), open = q => q.text && !q.secret
    const day = rows.findLastIndex(q => /^— .+ —$/.test(q.text)) + 1, today = rows.slice(day).filter(open), kept = today.slice(-24)
    m.today = kept.map(q => q.text)
    m.todayDay = m.day ?? rows[day - 1]?.text.slice(2, -2) ?? ''
    m.past = [m.past, ...rows.slice(0, day).filter(open).map(q => q.text), ...today.slice(0, today.length - kept.length).map(q => q.text)].filter(Boolean).join(' ').slice(-4600)
  }
  if (!m.pages || typeof m.pages !== 'object' || Array.isArray(m.pages)) m.pages = {self:'', people:[], places:[], skills:[]}
  m.pages.self = clean(m.pages.self).slice(0, 800)
  for (const key of ['people','places','skills']) m.pages[key] = Array.isArray(m.pages[key]) ? m.pages[key].map(q => clean(q).slice(0, 220)).filter(Boolean).slice(-12) : []
  if (legacyMemory && (m.past || m.long.length || m.pages.self || m.pages.people.length || m.pages.places.length || m.pages.skills.length)) m.privateHistoryUncertain = true
  m.archivePending = m.archivePending.map(row => typeof row === 'string' ? {text:row,at:null} : row).filter(row => row && typeof row.text === 'string')
  if (m.archivePending.some(row => /^\d{1,2}:\d{2}(?::\d{2})? (?:Your host told only you, private|You answered your host, private):/.test(row.text))) m.privateHistoryUncertain = true
  const privateTexts = new Set(m.story.filter((row, i) => m.rowPrivate[i]).map(rowText))
  if (privateTexts.size) m.today = m.today.filter(row => !privateTexts.has(rowText(row)))
  m.todayDay ??= ''
  m.reviewDay ??= ''
  if (!Number.isFinite(m.reviewAt) || m.reviewAt <= 0) m.reviewAt = Date.now()
  m.reviewPending ??= false
  if (legacyMemory) m.reviewPending = false
  m.reviewAttemptDay ??= ''
  m.memoryVersion = 3
  return m
}

export function queueArchive(m, rows) {
  if (!Array.isArray(rows) || !rows.length) return true
  m.archivePending ??= []
  const pending = []
  for (const row of rows) {
    const text = String(typeof row === 'object' ? row.text || '' : row || '').slice(0, 620)
    if (text && !/^— .+ —$/.test(text)) pending.push({text, at: Number.isFinite(row?.at) ? row.at : null, private:row?.private === true})
  }
  if (!pending.length) return true
  if (m.archivePending.length + pending.length > ARCHIVE_PENDING) { m.memoryBackpressure = true; return false }
  m.archivePending.push(...pending)
  if (m.archivePending.length < ARCHIVE_PENDING) m.memoryBackpressure = false
  return true
}

export function storyRow(m, line, at, day, nowLabel, privateRow = false) {
  upgradeMind(m)
  line = clean(line).slice(0, 620)
  if (!line) return false
  for (let i = m.story.length - 1; i >= 0; i--) {
    const then = m.rowTimes[i]
    if (then == null || at - then < 0 || at - then > 540) continue
    if (!!m.rowPrivate[i] !== !!privateRow) continue
    const old = rowText(m.story[i])
    if (similarity(old, line) < .86) continue
    const count = repeatCount(m.story[i]) + 1
    m.story[i] = m.story[i].replace(repeatTail, '') + ` (x${count}, last ${nowLabel})`
    m.rowTimes[i] = at
    if (count >= 3) {
      const key = old.toLowerCase()
      const first = m.rowFirstTimes[i] ?? then
      m.repeatFacts = [{key, firstAt:first, text: `You said almost the same thing ${count} times in ${Math.max(1, Math.ceil((at - first) / 60))} minutes.`, at, private:!!privateRow}]
    }
    return false
  }
  const extra = (m.day !== day ? 1 : 0) + 1
  const evict = Math.max(0, m.story.length + extra - STORY_ROWS)
  const mustArchive = m.story.slice(0, evict).filter(text => !/^— .+ —$/.test(text)).length
  if (mustArchive && m.archivePending.length + mustArchive > ARCHIVE_PENDING) { m.memoryBackpressure = true; return false }
  if (m.day !== day) {
    m.day = day
    m.story.push('— ' + day + ' —')
    m.rowTimes.push(at)
    m.rowFirstTimes.push(at)
    m.rowPrivate.push(false)
  }
  m.story.push(nowLabel + ' ' + line)
  m.rowTimes.push(at)
  m.rowFirstTimes.push(at)
  m.rowPrivate.push(!!privateRow)
  if (!privateRow) {
    if (m.todayDay !== day) {
      // A day that was never looked back on is not lost at midnight.
      if (m.today.length && m.todayDay && m.reviewDay !== m.todayDay && !m.privateHistoryUncertain) m.past = [m.past, '— ' + m.todayDay + ' —', ...m.today].filter(Boolean).join(' ').slice(-4600)
      m.today = []; m.todayDay = day
    }
    m.today.push(nowLabel + ' ' + line)
    if (m.today.length > 24) m.today.splice(0, m.today.length - 24)
  }
  if (m.story.length > STORY_ROWS) {
    const count = m.story.length - STORY_ROWS
    const old = m.story.splice(0, count), times = m.rowTimes.splice(0, count), privates = m.rowPrivate.splice(0, count)
    m.rowFirstTimes.splice(0, count)
    queueArchive(m,old.map((text, i) => ({text, at: times[i], private:privates[i]})))
  }
  m.storyRev = (m.storyRev || 0) + 1
  return true
}

export function archiveBatch(m) {
  return (Array.isArray(m.archivePending) ? m.archivePending : []).slice(0, ARCHIVE_BATCH)
}
export function archiveAck(m, count) {
  // The rows themselves, when some of them may have been forgotten while the archive wrote them.
  if (Array.isArray(count)) m.archivePending = m.archivePending.filter(row => !count.includes(row))
  if (Number.isInteger(count) && count > 0) m.archivePending.splice(0, Math.min(count, m.archivePending.length))
  if (m.archivePending.length < ARCHIVE_PENDING) m.memoryBackpressure = false
}

export function reviewDue(m, day, now = Date.now(), asleep = false) {
  upgradeMind(m)
  if (m.reviewPending || m.reviewDay === day || m.reviewAttemptDay === day && !(m.reviewRetryAt <= now) || !m.today.length) return false
  if (!asleep && now - m.reviewAt < 90 * 60 * 1000) return false
  m.reviewPending = true
  m.reviewPendingDay = day
  m.reviewAttemptDay = day
  delete m.reviewRetryAt
  return true
}
export function finishReview(m, day, answer, now = Date.now()) {
  upgradeMind(m)
  const lines = value => Array.isArray(value) ? value.map(q => clean(q).slice(0, 220)).filter(Boolean).slice(0, 12) : []
  const keep = lines(answer?.keep), change = lines(answer?.change)
  const release = new Set(lines(answer?.letGo).map(rowText))
  const retained = new Set(keep.map(rowText))
  const archived = m.today.filter(text => !retained.has(rowText(text)) && !release.has(rowText(text)))
    .map(text => ({text, at: m.rowTimes?.[m.story.findLastIndex((row,i) => !m.rowPrivate?.[i] && rowText(row) === rowText(text))] ?? null}))
  const stored = queueArchive(m, archived)
  if (stored) m.today = keep.filter(text => !release.has(rowText(text)))
  const pages = answer?.pages || {}
  if (typeof pages.self === 'string' && clean(pages.self)) m.pages.self = clean(pages.self).slice(0, 800)
  for (const key of ['people','places','skills']) {
    const add = lines(pages[key])
    if (add.length) m.pages[key] = [...new Set([...(m.pages[key] || []), ...add])].slice(-12)
  }
  for (const text of change) {
    const informative = value => clean(value).replace(/\b(?:the|and|with|for|from|that|this|you|your|was|were|have|has|had)\b/gi, '')
    const index = m.long.findIndex(row => row.text === text || similarity(informative(row.text), informative(text)) >= .5)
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
export function failReview(m, now = Date.now()) {
  m.reviewPending = false; m.reviewAt = now; m.reviewRetryAt = now + 5 * 60 * 1000; delete m.reviewPendingDay
}
export function forgetMemory(m, word) {
  upgradeMind(m)
  const query = terms(word)
  if (!query.size) return 0
  const matches = value => {
    const have = terms(value)
    return [...query].every(term => have.has(term))
  }
  const waiting = m.archivePending.length
  const before = m.story.length + m.today.length + m.long.length + m.book.length + (m.past ? 1 : 0) + (m.pages.self ? 1 : 0)
  const kept = m.story.map((text, index) => ({text, at: m.rowTimes[index], firstAt:m.rowFirstTimes[index], private:m.rowPrivate[index]})).filter(row => !matches(rowText(row.text)))
  m.story = kept.map(row => row.text)
  m.rowTimes = kept.map(row => row.at)
  m.rowFirstTimes = kept.map(row => row.firstAt)
  m.rowPrivate = kept.map(row => row.private)
  m.today = m.today.filter(text => !matches(text))
  m.long = m.long.filter(row => !matches(row.text))
  m.book = m.book.filter(row => !matches(row.text))
  for (const key of ['people','places','skills']) m.pages[key] = m.pages[key].filter(text => !matches(text))
  if (m.pages.self && matches(m.pages.self)) m.pages.self = ''
  if (m.past) {
    const lines = m.past.split(/(?<=[.!?])\s+/).filter(line => !matches(line))
    m.past = lines.join(' ').slice(-4600)
  }
  m.repeatFacts = m.repeatFacts.filter(row => !matches(row.text))
  // A line that still waits for the archive would be written after its mark and come back.
  m.archivePending = m.archivePending.filter(row => !matches(rowText(row.text)))
  if (m.archivePending.length < ARCHIVE_PENDING) m.memoryBackpressure = false
  m.archiveRecall = (m.archiveRecall || []).filter(row => !matches(row.text))
  m.privateArchiveRecall = (m.privateArchiveRecall || []).filter(row => !matches(row.text))
  m.storyRev = (m.storyRev || 0) + 1
  return waiting - m.archivePending.length + before - (m.story.length + m.today.length + m.long.length + m.book.length + (m.past ? 1 : 0) + (m.pages.self ? 1 : 0))
}

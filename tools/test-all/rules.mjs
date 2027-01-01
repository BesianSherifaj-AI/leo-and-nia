// The rules that judge a run. This file starts nothing and writes nothing.
import fs from 'node:fs'
import path from 'node:path'
import {compare, order} from './report.mjs'

export function matches({only, suite}, resultSuite, name) {
  return (!suite.length || suite.includes(resultSuite)) && (!only.length || only.some(text => name.includes(text)))
}

export function verdict({first, second, earlier, strict, only, suite}) {
  const twice = second ? compare(first, second) : []
  const selected = earlier?.filter(result => matches({only, suite}, result.suite, result.name)) || []
  const compared = earlier ? compare(selected, first) : []
  const runs = second ? [first, second] : [first]
  return {code: exitCode({runs, changes: [...twice, ...compared], strict}), twice, compared}
}

export function raisedCounts(counts, results) {
  const next = structuredClone(counts)
  let changed = 0
  for (const result of results) {
    if (result.suite === 'static' || !['pass', 'skip'].includes(result.status)) continue
    const expected = next[result.name]
    if (!expected) {
      next[result.name] = {tests: result.tests}
      if (result.skipped.length) next[result.name].skips = Object.fromEntries(
        result.skipped.map(item => [item.name, item.reason]))
      changed++
    } else if (result.tests > expected.tests) {
      next[result.name] = {...expected, tests: result.tests}
      changed++
    }
  }
  const body = Object.entries(next).sort(([a], [b]) => order(a, b))
    .map(([name, value]) => ` ${JSON.stringify(name)}: ${JSON.stringify(value)}`)
  return {counts: next, changed, text: '{\n' + body.join(',\n') + '\n}\n'}
}

export function goneGroups(counts, listedNames, notRun) {
  const ignored = new Set(Array.isArray(notRun) ? notRun.map(item => item.file) : Object.keys(notRun))
  return Object.entries(counts).filter(([name]) => !listedNames.has(name) && !ignored.has(name))
    .map(([file, expected]) => ({suite: file.endsWith('.py') ? 'python' : 'js', file, gone: true, expected}))
}

export function goneResult(group) {
  return {suite: group.suite, name: group.file, status: 'fail', tests: 0, pass: 0, fail: 1, skip: 0,
    seconds: 0,
    failed: [{name: 'test file is gone',
      reason: `counts.json expects ${group.expected.tests} cases. If this is meant, take it out of counts.json`}],
    skipped: []}
}

export function judgeScript(logText, code, clean = text => text) {
  const lines = logText.split(/\r?\n/)
  // Plain scripts have no reporter, so their exit code and a line like pass 21 fail 2 decide the result.
  const bad = lines.find(row => /\bpass \d+,? fail [1-9]\d*\b/i.test(row) || /^\W*fail(ed)? [1-9]\d*\W*$/i.test(row))
  if (code === 0 && !bad) return {tests: 1, pass: 1, failed: [], skipped: []}
  const last = lines.findLastIndex(row => /Error|fail/i.test(row) && !/^\s+at /.test(row))
  const words = last < 0 ? [bad || `exit code ${code}`] : lines.slice(last).filter(row => row.trim()).slice(0, 2)
  const reason = clean(words.map(row => row.trim()).join(' ')).slice(0, 200)
  const lastError = lines.findLastIndex(row => /^(Uncaught )?[A-Za-z]*Error\b/.test(row))
  const text = lastError < 0 ? lines.slice(-40).join('\n') : lines.slice(lastError).join('\n')
  return {tests: 1, pass: 0, failed: [{name: 'script', reason, text}], skipped: []}
}

// Nothing but space and comments: such a script ends well without having checked anything.
export const isEmptyScript = text => !text.replace(/^\uFEFF/, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').trim()

export function judge(group, ended, answer, logText, clean = text => text) {
  const reporting = group.suite === 'python' || group.reports
  const result = reporting ? answer || {tests: 0, pass: 0, failed: [], skipped: []} :
    group.empty ? {tests: 0, pass: 0, failed: [{name: 'no tests ran', reason: ''}], skipped: []} :
      judgeScript(logText, ended.code, clean)
  if (reporting && !answer?.summary) result.failed.push({name: 'no summary', reason: `exit code ${ended.code}`})
  else if (reporting && !result.tests && !result.failed.length) result.failed.push({name: 'no tests ran', reason: ''})
  // A crash after the last test, or a rejected promise, must not hide behind passed tests.
  if (ended.timedOut) result.failed.push({name: 'timeout', reason: ''})
  else if (ended.code !== 0 && !result.failed.length) {
    result.failed.push({name: 'exit code', reason: `exit code ${ended.code}`})
  }
  return result
}

export function applyExpected(result, expected, logText) {
  const failed = result.failed
  if (expected && result.tests < expected.tests) {
    failed.push({name: 'lost tests', reason: `only ${result.tests} of ${expected.tests} cases`})
  }
  for (const item of result.skipped) {
    const reasonless = item.reason === 'no reason given' || item.reason === 'true' || item.reason === true ||
      item.reason === ''
    if (expected?.skips?.[item.name] === undefined) {
      if (expected) failed.push({name: 'new skip', reason: `${item.name}: ${item.reason}`})
    } else if (reasonless) item.reason = expected.skips[item.name]
  }
  if (expected?.closing && !failed.length && !logText.includes(expected.closing)) {
    failed.push({name: 'closing line missing', reason: expected.closing})
  }
  if (failed.length && result.tests === 1 && result.pass === 1) result.pass = 0
}

const allowed = (row, patterns) => patterns.some(pattern => {
  const escaped = pattern.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*')
  return new RegExp(`^${escaped}$`).test(row)
})

export function applyKnown(result, known, logText = '') {
  if (!known) return
  const covered = item => {
    const rows = item.rows || []
    const patterns = known.failed?.[item.name]
    return patterns && rows.length && rows.every(row => allowed(row, patterns)) &&
      (known.log || []).every(text => logText.includes(text))
  }
  if (result.status !== 'fail') {
    result.status = 'fail'
    result.known = 'stale'
    result.failed = [{name: 'stale known entry', reason: 'this file passes now: remove it from groups.json'}]
    result.fail = 1
  } else if (result.failed.every(covered)) result.known = true
  else for (const item of result.failed) if (!covered(item) && item.rows?.length && known.failed?.[item.name]) {
    const patterns = known.failed[item.name]
    const missing = item.rows.filter(row => !allowed(row, patterns)).slice(0, 3).join(' | ')
    const absent = (known.log || []).find(text => !logText.includes(text))
    item.reason = missing ? `not on the known list: ${missing}` : `not on the known list: the log lacks "${absent}"`
  }
  result.knownReason = known.reason
}

export function applySpeed(result, timing) {
  // A speed limit cannot be judged while other programs fill the processor; after all tries it is slow.
  if (!timing?.speedLimit || !isNew(result)) return
  if (!result.failed.every(item => item.reason.includes(timing.speedLimit))) return
  result.status = 'slow'
  result.slowReason = timing.reason
}

export const isNew = result => result?.status === 'fail' && result.known !== true

export function exitCode({runs, changes = [], strict = false}) {
  if (runs.some(results => results.some(result => isNew(result))) ||
    changes.some(line => !line.startsWith('speed: ')) ||
    strict && runs.some(results => results.some(result => ['fail', 'slow'].includes(result.status)))) return 1
  return runs.some(results => results.some(result => result.status === 'slow')) ? 3 : 0
}

export function rowsOf(text, sourceLine = () => '') {
  const rows = []
  let frames = false
  const truncated = text.length >= 20000
  for (const raw of text.slice(0, 20000).split(/\r?\n/)) {
    const trimmed = raw.trim()
    const frame = /^at\s+/.test(trimmed)
    if (frame) {
      frames = true
      const found = trimmed.match(/\[tree\]\/([^\s()]+):(\d+):(\d+)/)
      if (found && !found[1].startsWith('tools/test-all/')) {
        rows.push(`at ${found[1]}: ${sourceLine(found[1], Number(found[2])).trim()}`)
      }
    } else {
      if (frames) break
      let row = raw.replaceAll('\\', '/').replace(/:\d+/g, ':#').replace(/\bline \d+/g, 'line #')
        .replace(/\s+/g, ' ').trim()
      // In a printed list the last entry has no comma. Which entry is last must not matter.
      if (row.endsWith(',')) row = row.slice(0, -1)
      if (row && !/^[\^~ ]+$/.test(row)) rows.push(row)
    }
    if (rows.length === 81) {
      rows[80] = '... more rows'
      break
    }
  }
  if (truncated && rows.at(-1) !== '... more rows') rows.push('... more rows')
  return rows
}

export function looksLikeTest(name, text) {
  if (name.endsWith('.py')) return /^\s*assert\b|\bunittest\b/m.test(text)
  if (/\.(mjs|js|cjs)$/.test(name)) return /node:assert|node:test|\bassert\s*[.(]/.test(text)
  return false
}

export function walkTree(root) {
  const ignored = new Set(['data', '.git', 'node_modules', '__pycache__', '.test-all'])
  const top = new Set(['egg', 'room', 'tools', 'docs'])
  const files = []
  function visit(folder, prefix = '') {
    for (const name of fs.readdirSync(folder).sort(order)) {
      const full = path.join(folder, name)
      const info = fs.lstatSync(full)
      const relative = prefix ? `${prefix}/${name}` : name
      if (info.isSymbolicLink()) throw Error(`refused a link: ${relative}`)
      if (info.isDirectory() && ignored.has(name)) continue
      if (!prefix && !top.has(name) && !info.isFile()) continue
      if (info.isDirectory()) visit(full, relative)
      else if (info.isFile()) files.push(relative)
    }
  }
  visit(root)
  return files.sort(order)
}

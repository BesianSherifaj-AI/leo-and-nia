// Tests of the rules, with made-up results. They start nothing and write nothing:
// node --test tools/test-all/rules.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {applyExpected, applyKnown, applySpeed, exitCode, goneGroups, goneResult, isNew, judge,
  looksLikeTest, matches, raisedCounts, rowsOf, verdict, walkTree} from './rules.mjs'
import {compare, digest} from './report.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const result = (tests = 20, pass = tests, skipped = [], failed = []) => ({tests, pass, skipped, failed})

test('expected counts, skips and closing lines catch lost coverage', () => {
  const cut = result(1, 1)
  applyExpected(cut, {tests: 20}, '')
  assert.deepEqual(cut.failed[0], {name: 'lost tests', reason: 'only 1 of 20 cases'})
  const skips = result(20, 1, Array.from({length: 19}, (_, i) => ({name: `skip ${i}`, reason: 'true'})))
  applyExpected(skips, {tests: 20, skips: {'skip 0': 'fixture absent'}}, '')
  assert.equal(skips.failed.filter(item => item.name === 'new skip').length, 18)
  assert.equal(skips.skipped[0].reason, 'fixture absent')
  const closing = result(1, 1)
  applyExpected(closing, {tests: 1, closing: 'done'}, '')
  assert.deepEqual(closing.failed[0], {name: 'closing line missing', reason: 'done'})
})

test('exit codes distinguish speed from failures and strict runs', () => {
  const slow = [{name: 'x', status: 'slow'}]
  assert.equal(exitCode({runs: [slow], changes: ['speed: x']}), 3)
  assert.equal(exitCode({runs: [[], slow], strict: true}), 1)
  assert.equal(exitCode({runs: [[{name: 'gone', status: 'fail'}]]}), 1)
  assert.equal(exitCode({runs: [[]], changes: ['removed: x']}), 1)
})

test('slow results have a distinct digest', () => {
  const pass = {suite: 'js', name: 'x', status: 'pass', tests: 1, pass: 1, failed: [], skipped: []}
  const slow = {...pass, status: 'slow', pass: 0, failed: [{name: 'script'}]}
  assert.notEqual(digest([pass]), digest([slow]))
})

test('comparison reports speed, changed test counts and matching removed groups', () => {
  const base = {suite: 'js', name: 'x', status: 'pass', tests: 2, pass: 2, failed: [], skipped: []}
  const slow = {...base, status: 'slow', pass: 1, failed: [{name: 'timer'}]}
  assert.match(compare([slow], [base])[0], /^speed: /)
  assert.deepEqual(compare([slow], [{...slow}]), [])
  assert.match(compare([base], [{...base, tests: 1, pass: 1}])[0], /^changed: /)
  assert.equal(matches({only: ['x'], suite: ['js']}, 'js', 'x.test.mjs'), true)
  assert.equal(matches({only: ['x'], suite: ['python']}, 'js', 'x.test.mjs'), false)
  const earlier = [{...base, tests: 2}]
  const first = [{...base, tests: 1, pass: 1}]
  assert.equal(verdict({first, earlier, only: ['x'], suite: ['js']}).code, 1)
  const more = [...first, {...base, name: 'other'}]
  assert.deepEqual(verdict({first, earlier: more, only: ['x'], suite: ['js']}).compared, [])
})

test('verdict compares twice and returns strict speed codes', () => {
  const pass = {suite: 'js', name: 'x', status: 'pass', tests: 1, pass: 1, fail: 0, skip: 0, failed: [], skipped: []}
  const slow = {...pass, status: 'slow', pass: 0, failed: [{name: 'timer'}], fail: 1}
  assert.equal(verdict({first: [pass], second: [{...pass, tests: 2, pass: 2}]}).code, 1)
  assert.equal(verdict({first: [pass], second: [{...pass}]}).code, 0)
  assert.equal(verdict({first: [slow]}).code, 3)
  assert.equal(verdict({first: [pass], second: [slow]}).code, 3)
})

test('raised counts preserve skips, closing data and never lower counts', () => {
  const counts = {old: {tests: 5, skips: {x: 'why'}, closing: 'done'}}
  const results = [
    {suite: 'js', name: 'old', status: 'pass', tests: 3, skipped: []},
    {suite: 'js', name: 'old', status: 'pass', tests: 8, skipped: []},
    {suite: 'js', name: 'new', status: 'skip', tests: 2, skipped: [{name: 'a', reason: 'b'}]},
    {suite: 'static', name: 'link', status: 'pass', tests: 1, skipped: []}
  ]
  const raised = raisedCounts(counts, results)
  assert.equal(raised.changed, 2)
  assert.equal(counts.old.tests, 5)
  assert.deepEqual(raised.counts.old, {tests: 8, skips: {x: 'why'}, closing: 'done'})
  assert.equal(raised.counts.link, undefined)
  assert.deepEqual(JSON.parse(raised.text), raised.counts)
})

test('gone groups and results identify missing counted files', () => {
  const groups = goneGroups({old: {tests: 2}, ignored: {tests: 3}}, new Set(), {ignored: 'manual'})
  assert.deepEqual(groups.map(group => group.file), ['old'])
  const result = goneResult(groups[0])
  assert.equal(isNew(result), true)
  assert.equal(result.failed[0].name, 'test file is gone')
})

test('script judgment uses the last error and applies expected counts', () => {
  const log = 'ExpectedError here\nError: app.js:618: text one\nUncaught TypeError: last'
  const judged = judge({suite: 'js', reports: false}, {code: 1}, null, log)
  assert.match(judged.failed[0].text, /^Uncaught TypeError/)
  applyExpected(judged, {tests: 20}, log)
  assert.equal(judged.tests, 1)
  assert.ok(judged.failed.some(item => item.name === 'lost tests'))
  judged.status = 'fail'
  assert.equal(isNew(judged), true)
  const status = judge({suite: 'js', reports: true}, {code: 0}, {summary: true, tests: 1, pass: 0,
    failed: [{name: 'bad', reason: 'x'}], skipped: []}, '')
  status.status = 'fail'
  assert.equal(isNew(status), true)
})

test('known failure reports a missing log phrase', () => {
  const value = {status: 'fail', failed: [
    {name: 'bad', reason: 'x', rows: ['Error: x']},
    {name: 'bad', reason: 'no rows here', rows: []}
  ]}
  applyKnown(value, {failed: {bad: ['Error: *']}, log: ['marker']}, '')
  assert.equal(value.failed[0].reason, 'not on the known list: the log lacks "marker"')
  assert.equal(value.failed[1].reason, 'no rows here')
})

test('rows report truncation and ignore shifted line numbers', () => {
  assert.ok(rowsOf('x'.repeat(20000)).includes('... more rows'))
  const a = rowsOf('Error: app.js:618: text ...')
  const b = rowsOf('Error: app.js:700: text ...')
  assert.deepEqual(a, b)
})

test('tree walk includes runner files and excludes data folders', () => {
  const files = walkTree(root)
  assert.ok(files.includes('tools/test-all/run.mjs'))
  assert.ok(files.every(file => !file.split('/').includes('data')))
})

test('known rows require every failure row and every log phrase', () => {
  const known = {failed: {bad: ['Error: *', 'at egg/x.js: source']}, log: ['marker'], reason: 'old'}
  const make = (rows, log = 'marker') => {
    const value = {status: 'fail', failed: [{name: 'bad', reason: 'x', rows}]}
    applyKnown(value, known, log)
    return value
  }
  assert.equal(make(['Error: x', 'at egg/x.js: source']).known, true)
  assert.equal(make(['Error: x', 'at egg/x.js: changed']).known, undefined)
  assert.equal(make(['Error: x', 'at egg/x.js: source', 'extra']).known, undefined)
  assert.equal(make(['Error: x', 'at egg/x.js: source'], '').known, undefined)
  assert.equal(make(['Error: x', 'at egg/x.js: source']).failed[0].reason, 'x')
  const shifted = rowsOf('Error: x\n    at file:///[tree]/egg/x.js:900:71', () => 'source')
  assert.equal(make(shifted).known, true)
})

test('rows normalize stacks and keep Python traceback text as a row', () => {
  const js = rowsOf('Error: bad\n    at run (file:///[tree]/egg/x.js:4:9)', () => 'throw Error()')
  assert.deepEqual(js, ['Error: bad', 'at egg/x.js: throw Error()'])
  assert.deepEqual(rowsOf('AssertionError: bad\n  File "[tree]/egg/x.py", line 5, in run'),
    ['AssertionError: bad', 'File "[tree]/egg/x.py", line #, in run'])
})

test('plain Python asserts look like tests and repository data is listed', () => {
  assert.equal(looksLikeTest('egg/tests/plain.py', 'assert 1'), true)
  const groups = JSON.parse(fs.readFileSync(path.join(root, 'tools/test-all/groups.json'), 'utf8'))
  const counts = JSON.parse(fs.readFileSync(path.join(root, 'tools/test-all/counts.json'), 'utf8'))
  for (const [file, known] of Object.entries(groups.known || {})) {
    assert.ok(known.reason && !Array.isArray(known.failed) &&
      Object.values(known.failed).every(rows => Array.isArray(rows) && rows.length), file)
    assert.ok(counts[file], file)
  }
  for (const file of groups.extra || []) assert.ok(counts[file], file)
})

test('current and historical known failures do not excuse another fault in the same file', () => {
  const {known} = JSON.parse(fs.readFileSync(path.join(root, 'tools/test-all/groups.json'), 'utf8'))
  // Representative rows from the removed entries in e04ddc8.
  const language = {failed: {'scan fixed HTML and direct JavaScript UI sinks for visible English': [
    'AssertionError [ERR_ASSERTION]: index.html: Connect Mind']}}
  const roomBrain = {failed: {script: ['AssertionError:',
    'at room/tests/brain.py: assert call.call_args.args[0] == model']}}
  const liveBridge = {failed: {script: ['AssertionError: Traceback (most recent call last):',
    'File "[tree]/egg/tests/lab/test_live_bridge.py", line #, in <module>']}}
  const liveCases = {failed: {script: ['AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:',
    'false !== true']}, log: ['rest-solo {"finished":false', 'Exceeded request: Nia 65 s resting']}
  const same = rows => rows
  const verdictOf = (entry, change = same, log = (entry.log || []).join(' '), allowance = entry) => {
    const failed = Object.entries(entry.failed).map(([name, rows]) => ({name, reason: 'x', rows: change([...rows])}))
    const value = {status: 'fail', failed}
    applyKnown(value, allowance, log)
    return isNew(value)
  }
  for (const [file, entry] of Object.entries(known)) assert.equal(verdictOf(entry), false, file)
  for (const [file, entry] of Object.entries({
    'egg/tests/lang.test.mjs': language, 'room/tests/brain.py': roomBrain,
    'egg/tests/lab/test_live_bridge.py': liveBridge, 'egg/tests/lab/live_cases.test.mjs': liveCases
  })) {
    assert.equal(verdictOf(entry), false, file)
    assert.equal(verdictOf(entry, same, undefined, known[file] ?? null), true, file)
  }
  assert.equal(verdictOf(language, rows => [...rows, "+ 'app.js:#: A new text'"]), true)
  for (const entry of [roomBrain, liveBridge]) {
    assert.equal(verdictOf(entry, () => ['AssertionError: the resident ignored Stop']), true)
  }
  assert.equal(verdictOf(liveCases, same, liveCases.log.join(' ').replace('rest-solo', 'silence')), true)
})

test('only a missed limit that is on the list is called slow', () => {
  const timing = {reason: 'a limit', speedLimit: 'ms<.6'}
  const make = reason => ({status: 'fail', failed: [{name: 'script', reason}]})
  const [slow, other] = [make('assert.ok(ms<.6)'), make('assert.ok(wheels===4)')]
  for (const value of [slow, other]) applySpeed(value, timing)
  assert.deepEqual([slow.status, other.status], ['slow', 'fail'])
})

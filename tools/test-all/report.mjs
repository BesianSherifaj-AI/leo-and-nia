// Text, totals and the digest of a run.
import crypto from 'node:crypto'

export const order = (a, b) => a < b ? -1 : a > b ? 1 : 0

function word(result) {
  if (result.known === 'stale') return 'FAIL (stale known entry)'
  if (result.known) return 'FAIL (known)'
  return result.status.toUpperCase() + (result.unsteady ? ' (unsteady)' : '')
}

export function line(result) {
  const {name, tests, pass, fail, skip, seconds, status, failed} = result
  const counts = `${pass} of ${tests} passed` + (fail ? `, ${fail} failed` : '') + (skip ? `, ${skip} skipped` : '')
  const why = status === 'fail' || status === 'slow' ?
    ` | ${failed.map(item => item.name).join('; ').slice(0, 160)}` : ''
  return `${word(result)} ${name} | ${counts} | ${seconds} s${why}`
}

export function totals(results) {
  const count = test => results.filter(test).length
  const sum = key => results.reduce((value, result) => value + result[key], 0)
  const known = count(result => result.known === true)
  return {groups: results.length, pass: count(result => result.status === 'pass'), known,
    fail: count(result => result.status === 'fail') - known, skip: count(result => result.status === 'skip'),
    slow: count(result => result.status === 'slow'),
    unsteady: count(result => result.unsteady), tests: sum('tests'), testsPassed: sum('pass'), testsFailed: sum('fail'),
    testsSkipped: sum('skip')}
}

// What must be equal in two runs of the same tree. No times, messages or machine paths.
function essence({suite, name, status, known, tests, pass, failed, skipped}) {
  return JSON.stringify([suite, name, status, known || false, tests, pass, failed.map(item => item.name).sort(order),
    skipped.map(item => `${item.name}: ${item.reason}`).sort(order)])
}

export const digest = results => crypto.createHash('sha256')
  .update(results.map(essence).sort(order).join('\n')).digest('hex').slice(0, 16)

export function compare(before, after) {
  const old = new Map(before.map(result => [result.name, result]))
  const now = new Map(after.map(result => [result.name, result]))
  return [...new Set([...old.keys(), ...now.keys()])].sort(order).flatMap(name => {
    const [a, b] = [old.get(name), now.get(name)]
    if (!a) return [`added: ${line(b)}`]
    if (!b) return [`removed: ${name}`]
    if (a.status === 'slow' && b.status === 'slow') return []
    const speedStatus = a.status === 'slow' && b.status === 'pass' || a.status === 'pass' && b.status === 'slow'
    const speed = speedStatus && speedEssence(a) === speedEssence(b)
    if (essence(a) === essence(b)) return []
    return [`${speed ? 'speed' : 'changed'}: ${line(a)}\n     now: ${line(b)}`]
  })
}

function speedEssence(result) {
  return essence({...result, status: 'pass',
    pass: result.status === 'slow' ? result.pass + result.failed.length : result.pass,
    failed: result.status === 'slow' ? [] : result.failed})
}

function section(title, rows, count = rows.length) {
  return rows.length ? `\n${title} (${count})\n${rows.map(row => '  ' + row).join('\n')}` : `\n${title}: none`
}

export function reportText(summary) {
  const {results, notRun, notTests = [], unlisted, packages} = summary
  const failures = result => result.failed.map(item =>
    `${result.name}: ${item.name}${item.reason ? ': ' + item.reason : ''}`)
  const blocked = results.flatMap(({name, blocked = []}) => [...blocked.slice(0, 5).map(row => `${name}: ${row}`),
    ...blocked.length > 5 ? [`${name}: ... ${blocked.length - 5} more`] : []])
  const known = results.filter(result => result.known === true)
  const text = [
    summary.changed === null ? `commit ${summary.commit}, no git here, changes unknown` :
      `commit ${summary.commit}, ${summary.changed} changed files`,
    `node ${summary.node}, Python ${summary.python}`,
    `Python packages: ${Object.entries(packages).map(([name, version]) => `${name} ${version}`).join(', ') ||
      'not needed'}`,
    ...['static', 'js', 'python'].map(suite =>
      section(suite.toUpperCase(), results.filter(result => result.suite === suite).map(line))),
    section('NEW FAILURES', results.filter(result => result.status === 'fail' && result.known !== true)
      .flatMap(failures)),
    section('KNOWN FAILURES', known.flatMap(result => [`${result.name}: ${result.knownReason}`,
      ...failures(result).map(row => '    ' + row)]), known.length),
    section('UNSTEADY, failed first and passed when it ran again alone', results.filter(result => result.unsteady)
      .map(({name, unsteady}) => `${name}: ${unsteady.failed.map(item => item.name).join('; ')}: ${unsteady.reason}`)),
    section('SLOW, a speed limit was missed in every try', results.filter(result => result.status === 'slow')
      .map(result => `${result.name}: ${result.failed.map(item => item.name).join('; ')}: ${result.slowReason}`)),
    section('SKIPPED TESTS', results.flatMap(result => result.skipped.map(item =>
      `${result.name}: ${item.name}: ${item.reason}`))),
    section('NOT RUN', [...notRun.map(item => `${item.file}: ${item.reason}`),
      ...notTests.map(item => `${item.files.length} files that are no offline test: ${item.reason}`)]),
    section('NO EXPECTED COUNT, add them with --update-counts', results.filter(result => result.noExpectedCount)
      .map(result => result.name)),
    section('LOOKS LIKE A TEST BUT IS ON NO LIST', unlisted),
    section('BLOCKED BY THE GUARDS', blocked),
    section('SLOWEST', [...results].sort((a, b) => b.seconds - a.seconds).slice(0, 10)
      .map(result => `${result.seconds} s ${result.name}`))
  ]
  const t = totals(results)
  text.push(`\ngroups ${t.groups}: pass ${t.pass}, fail ${t.fail}, known ${t.known}, skip ${t.skip}, ` +
    `slow ${t.slow}, unsteady ${t.unsteady} | tests ${t.tests}: passed ${t.testsPassed}, ` +
    `failed ${t.testsFailed}, skipped ${t.testsSkipped} | ${summary.seconds} s`)
  text.push(`result ${summary.digest}`)
  return text.join('\n')
}

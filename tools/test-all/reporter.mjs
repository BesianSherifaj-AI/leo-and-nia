// A node:test reporter that writes the counts and the full names as JSON.
// A suite is not a test, but its name is part of the names of its tests.
export default async function* reporter(source) {
  const result = {tests: 0, pass: 0, failed: [], skipped: [], summary: false}
  const names = []
  for await (const {type, data} of source) {
    // Without this event the process ended before the last test.
    if (type === 'test:summary') result.summary = true
    if (type === 'test:start') {
      names.length = data.nesting
      names[data.nesting] = data.name
    }
    if (type !== 'test:pass' && type !== 'test:fail' || data.details.type === 'suite') continue
    const name = [...names.slice(0, data.nesting), data.name].join(' > ')
    result.tests++
    if (data.skip !== undefined) {
      const given = typeof data.skip === 'string' && data.skip !== 'true' && data.skip
      const reason = given || 'no reason given'
      result.skipped.push({name, reason})
    }
    else if (data.todo !== undefined) result.skipped.push({name, reason: 'todo'})
    else if (type === 'test:pass') result.pass++
    else {
      const {error} = data.details
      const text = String(error?.cause?.stack || error?.cause?.message || error?.stack || error?.message ||
        'failed').slice(0, 20000)
      const reason = String(error?.cause?.message || error?.message || error || 'failed')
      result.failed.push({name, reason: reason.split('\n').filter(row => row.trim())
        .slice(0, 2).join(' ').slice(0, 300), text})
    }
  }
  yield JSON.stringify(result)
}

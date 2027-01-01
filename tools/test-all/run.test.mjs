// Own test of the tool, on a tiny repository with made-up tests: node --test tools/test-all/run.test.mjs
import test, {after} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const TOOL = path.dirname(fileURLToPath(import.meta.url))
const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'test all own ')))
const repo = path.join(home, 'tiny game')
const outside = path.join(home, 'outside.txt').replaceAll('\\', '/')
after(() => fs.rmSync(home, {recursive: true, force: true, maxRetries: 10, retryDelay: 200}))

const python = findPython()
function findPython() {
  const commands = process.env.TEST_ALL_PYTHON ? [[process.env.TEST_ALL_PYTHON]] : [['py', '-3.11'], ['python3']]
  for (const [command, ...before] of commands) {
    const answer = spawnSync(command, [...before, '-c', 'import sys;print(sys.executable)'],
      {encoding: 'utf8', windowsHide: true})
    if (answer.status === 0) return answer.stdout.trim()
  }
}

function put(name, text) {
  const file = path.join(repo, name)
  fs.mkdirSync(path.dirname(file), {recursive: true})
  fs.writeFileSync(file, text)
}
const putGroups = groups => put('tools/test-all/groups.json', JSON.stringify(groups))
const putCounts = counts => put('tools/test-all/counts.json', JSON.stringify(counts, null, 1))
const git = (...args) => assert.equal(spawnSync('git', args, {cwd: repo, windowsHide: true}).status, 0)

let runs = 0
function run(...args) {
  const work = path.join(home, `work ${++runs}`)
  const {status, stdout, stderr} = spawnSync(process.execPath,
    [path.join(repo, 'tools/test-all/run.mjs'), '--work', work, ...args],
    {encoding: 'utf8', windowsHide: true, env: {...process.env, TEST_ALL_SELF: '1'}})
  const file = path.join(work, 'results.json')
  const results = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null
  const by = Object.fromEntries((results?.results || []).map(result => [path.posix.basename(result.name), result]))
  return {status, stdout, stderr, work, results, by}
}
const names = result => result.failed.map(item => item.name)

const T = "import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs'\n"
for (const name of fs.readdirSync(TOOL)) {
  if (/\.(mjs|cjs|py)$/.test(name) && name !== 'run.test.mjs') {
    put(`tools/test-all/${name}`, fs.readFileSync(path.join(TOOL, name)))
  }
}
put('egg/data/private.test.mjs', 'throw Error()')
put('egg/tests/good.test.mjs', T + "test('good',()=>{})")
put('egg/tests/bad.test.mjs', T + "test('good',()=>{});test('bad',()=>assert.equal(1,2))")
put('egg/tests/later.test.mjs', T + "test('later',{skip:'no model'},()=>{})")
put('egg/tests/tree.test.mjs', T + `import {describe} from 'node:test'
describe('suite',()=>{test('a',async t=>{await t.test('b',()=>{throw Error('x')})});test('c',{skip:true},()=>{});test('d',{todo:true},()=>{})})`)
put('egg/tests/crash.test.mjs', T + "test('good',()=>{});setTimeout(()=>{throw Error('late')},20)")
put('egg/tests/script.test.mjs', "console.log('a door may fail 3 times')")
put('egg/tests/count.test.mjs', "console.log('pass 3 fail 1')")
put('egg/tests/hang.test.mjs', T + "test('hang',()=>new Promise(()=>setInterval(()=>{},1000)))")
put('egg/tests/net.test.mjs', T + `test('own data',async()=>assert.equal(await (await fetch('data:,a')).text(),'a'))
test('net',async()=>fetch('http://127.0.0.1:1234'))`)
put('egg/tests/write.test.mjs', T + `test('own places',()=>{fs.writeFileSync('work/tmp/x','x');fs.writeFileSync(process.env.TMP+'/x','x')
  fs.copyFileSync('egg/tests/good.test.mjs','work/tmp/y')})
test('outside',()=>fs.writeFileSync('${outside}','x'))
test('copy outside',()=>fs.copyFileSync('egg/tests/good.test.mjs','${outside}'))`)
put('egg/tests/program.test.mjs', T + "import {execSync} from 'node:child_process'\n" +
  "test('program',()=>{execSync('whoami')})")
put('egg/tests/moody.test.mjs', T + `test('moody',()=>{const seen=fs.existsSync('work/seen');fs.writeFileSync('work/seen','');assert.ok(seen)})`)
put('egg/tests/thrice.test.mjs', T + `test('thrice',()=>{fs.appendFileSync('work/count','x');assert.equal(fs.readFileSync('work/count').length,3)})`)
put('egg/tests/speed.test.mjs', "import assert from 'node:assert/strict'\nconst ms=5\nassert.ok(ms<1)")
put('egg/tests/dice.test.mjs', T + "test('dice '+process.hrtime.bigint(),()=>{})")
put('egg/tests/forgotten.mjs', "import assert from 'node:assert/strict'")
put('egg/tests/gone.test.mjs', '')
put('egg/tests/py_test.py', `import socket,subprocess,sys,unittest
class A(unittest.TestCase):
  def test_good(self): pass
  def test_bad(self): self.assertEqual(1,2)
  @unittest.skip('no voice')
  def test_later(self): pass
  def test_parts(self):
    for n in (1,2):
      with self.subTest(n=n): self.assertEqual(n,0)
  def test_write(self): open('${outside}','w')
  def test_foreign(self): socket.create_connection(('127.0.0.1',1234),1)
  def test_program(self): subprocess.run(['whoami'])
  def test_own(self):
    open('work/tmp/z','w').close()
    subprocess.run([sys.executable,'-c','pass'],check=True)
    with socket.socket() as s:
      s.bind(('127.0.0.1',0)); s.listen()
      socket.create_connection(s.getsockname(),1).close()
class B(unittest.TestCase):
  @classmethod
  def setUpClass(cls): raise ValueError('x')
  def test_never(self): pass
if __name__=='__main__': unittest.main()`)
put('egg/tests/test_quiet.py', 'import unittest\nclass A(unittest.TestCase):\n  def test_a(self): pass\n')
put('egg/tests/test_plain.py', 'assert True\n')
putGroups({})
putCounts({})
git('init', '-q')
git('add', '.')
fs.rmSync(path.join(repo, 'egg/tests/gone.test.mjs'))

test('counts, names and guards of Node tests', () => {
  const {status, by, work, results, stderr} = run('--suite', 'js', '--timeout', '6', '--no-retry')
  assert.equal(status, 1, stderr)
  assert.deepEqual(['good', 'later', 'script', 'moody'].map(name => by[`${name}.test.mjs`].status),
    ['pass', 'skip', 'pass', 'fail'])
  assert.deepEqual([by['bad.test.mjs'].pass, names(by['bad.test.mjs'])], [1, ['bad']])
  const {tests, pass, skip} = by['tree.test.mjs']
  assert.deepEqual([tests, pass, skip, names(by['tree.test.mjs'])], [4, 0, 2, ['suite > a > b', 'suite > a']])
  assert.equal(by['crash.test.mjs'].status, 'fail')
  assert.deepEqual(names(by['count.test.mjs']), ['script'])
  assert.ok(names(by['hang.test.mjs']).includes('timeout'))
  for (const name of ['net', 'program']) assert.equal(by[`${name}.test.mjs`].blocked.length, 1, name)
  assert.deepEqual(names(by['net.test.mjs']), ['net'])
  assert.deepEqual(names(by['write.test.mjs']), ['outside', 'copy outside'])
  assert.equal(fs.existsSync(outside), false)
  assert.ok(!by['private.test.mjs'] && !by['gone.test.mjs'])
  assert.deepEqual(results.unlisted, ['egg/tests/forgotten.mjs'])
  assert.deepEqual(['tree', 'tmp'].filter(name => fs.existsSync(path.join(work, name))), [])
})

test('counts, names and guards of Python tests', {skip: python ? false : 'no Python found'}, () => {
  const {status, by, stderr} = run('--suite', 'python', '--python', python, '--no-retry')
  assert.equal(status, 1, stderr)
  const result = by['py_test.py']
  assert.deepEqual([result.tests, result.pass, result.skip], [8, 2, 1])
  assert.deepEqual(names(result), ['A.test_bad', 'A.test_foreign', 'A.test_parts (n=1)', 'A.test_parts (n=2)',
    'A.test_program',
    'A.test_write', 'setUpClass (B)'])
  assert.equal(result.blocked.length, 3)
  assert.equal(fs.existsSync(outside), false)
  assert.deepEqual([by['test_quiet.py'].pass, by['test_plain.py'].pass], [1, 1])
})

test('a known failure stays visible, and only the named one is known', () => {
  const only = ['--only', 'bad.test', '--no-retry']
  putGroups({known: {'egg/tests/bad.test.mjs': {failed: {bad: ['*']}, reason: 'an old rule'}}})
  const known = run(...only)
  assert.equal(known.status, 0)
  assert.match(known.stdout, /FAIL \(known\) egg\/tests\/bad\.test\.mjs/)
  assert.match(known.stdout, /an old rule/)
  assert.equal(run(...only, '--strict').status, 1)
  putGroups({known: {'egg/tests/bad.test.mjs': {failed: {bad: ['not this']}, reason: ''}}})
  assert.equal(run(...only).status, 1)
  putGroups({known: {'egg/tests/good.test.mjs': {failed: {good: ['*']}, reason: ''}}})
  const stale = run('--only', 'good.test')
  assert.equal(stale.status, 1)
  assert.match(stale.stdout, /stale known entry/)
  putGroups({known: {'egg/tests/hang.test.mjs': {failed: {hang: ['*']}, reason: ''}}})
  assert.equal(run('--only', 'hang.test', '--timeout', '2', '--no-retry').status, 1)
  putGroups({})
})

test('an empty test file, or one that only defines and never runs, is no pass', {skip: python ? false : 'no Python found'}, () => {
  const made = {'egg/tests/void.test.mjs': '', 'egg/tests/notes.test.mjs': '// later\n/* assert.ok(1) */\n',
    'egg/tests/test_void.py': '', 'egg/tests/test_uncalled.py': '"""Later."""\nimport os\ndef test_a():\n  assert False\n',
    'egg/tests/test_called.py': 'def test_a():\n  assert True\ntest_a()\n'}
  for (const [name, text] of Object.entries(made)) put(name, text)
  const {status, by, stderr} = run('--only', 'void', '--only', 'notes', '--only', '_uncalled', '--only', '_called',
    '--python', python, '--no-retry')
  for (const name of Object.keys(made)) fs.rmSync(path.join(repo, name))
  assert.equal(status, 1, stderr)
  for (const name of ['void.test.mjs', 'notes.test.mjs', 'test_void.py', 'test_uncalled.py']) {
    assert.deepEqual([by[name].status, by[name].pass, names(by[name])], ['fail', 0, ['no tests ran']], name)
  }
  assert.equal(by['test_called.py'].status, 'pass')
})

test('a test that passes only the second time is shown as unsteady', () => {
  const {status, by, stdout} = run('--only', 'moody')
  assert.equal(status, 0)
  assert.deepEqual(by['moody.test.mjs'].unsteady.failed.map(item => item.name), ['moody'])
  assert.match(stdout, /PASS \(unsteady\)/)
  assert.equal(run('--only', 'thrice').status, 1)
  putGroups({timing: {'egg/tests/thrice.test.mjs': {reason: 'waits too short'}}})
  assert.match(run('--only', 'thrice').stdout, /thrice: waits too short/)
  putGroups({})
})

test('a missed speed limit is called slow, any other failure stays a failure', () => {
  const only = ['--only', 'speed', '--only', 'script']
  putGroups({timing: {'egg/tests/speed.test.mjs': {reason: 'a limit', speedLimit: 'ms<1'}}})
  const slow = run(...only)
  assert.equal(slow.status, 3)
  assert.match(slow.stdout, /SLOW egg\/tests\/speed\.test\.mjs.*[\s\S]*slow 1/)
  assert.equal(run(...only, '--strict').status, 1)
  putGroups({timing: {'egg/tests/speed.test.mjs': {reason: 'a limit', speedLimit: 'ms<2'}}})
  assert.equal(run(...only).status, 1)
  putGroups({})
})

test('two runs are compared', () => {
  const same = run('--only', 'good.test', '--twice')
  assert.equal(same.status, 0)
  assert.match(same.stdout, /The two runs are the same/)
  const other = run('--only', 'dice', '--only', 'later', '--twice')
  assert.equal(other.status, 0, 'names of passed tests do not count')
  put('egg/tests/bad.test.mjs', T + "test('bad '+process.hrtime.bigint(),()=>assert.fail())")
  assert.equal(run('--only', 'bad.test', '--twice', '--no-retry').status, 1)
})

test('missing cases and deleted counted files are red', () => {
  put('egg/tests/lost.test.mjs', T + "test('one',()=>{})")
  putCounts({'egg/tests/lost.test.mjs': {tests: 20}, 'egg/tests/gone.test.mjs': {tests: 2}})
  const cut = run('--only', 'lost.test.mjs', '--no-retry')
  assert.equal(cut.status, 1)
  assert.deepEqual(names(cut.by['lost.test.mjs']), ['lost tests'])
  fs.rmSync(path.join(repo, 'egg/tests/lost.test.mjs'))
  const gone = run('--only', 'gone.test.mjs', '--no-retry')
  assert.equal(gone.status, 1)
  assert.match(gone.stdout, /test file is gone/)
  putCounts({})
})

test('comparison filters earlier groups and fails on a selected difference', () => {
  const both = ['--only', 'two.test', '--only', 'later.test', '--no-retry']
  put('egg/tests/two.test.mjs', T + "test('one',()=>{});test('two',()=>{})")
  const file = path.join(run(...both).work, 'results.json')
  assert.equal(run('--only', 'two.test', '--compare', file, '--no-retry').status, 0)
  put('egg/tests/two.test.mjs', T + "test('one',()=>{})")
  assert.equal(run('--only', 'two.test', '--compare', file, '--no-retry').status, 1)
  fs.rmSync(path.join(repo, 'egg/tests/two.test.mjs'))
  const deleted = run(...both, '--compare', file)
  assert.equal(deleted.status, 1)
  assert.match(deleted.stdout, /removed: egg\/tests\/two\.test\.mjs/)
})

test('a tree without .git has the same selected result digest', () => {
  const tracked = run('--only', 'good.test', '--no-retry')
  const gitFolder = path.join(repo, '.git')
  const moved = path.join(repo, '.git-hidden')
  fs.renameSync(gitFolder, moved)
  let plain
  try { plain = run('--only', 'good.test', '--no-retry') } finally { fs.renameSync(moved, gitFolder) }
  assert.equal(plain.status, 0)
  assert.equal(plain.results.digest, tracked.results.digest)
})

test('update counts records new files and makes a later cut red', () => {
  put('egg/tests/two.test.mjs', T + "test('one',()=>{});test('two',()=>{})")
  const updated = run('--only', 'two.test', '--update-counts', '--no-retry')
  assert.equal(updated.status, 0)
  const counts = JSON.parse(fs.readFileSync(path.join(repo, 'tools/test-all/counts.json'), 'utf8'))
  assert.equal(counts['egg/tests/two.test.mjs'].tests, 2)
  put('egg/tests/two.test.mjs', T + "test('one',()=>{})")
  assert.equal(run('--only', 'two.test', '--no-retry').status, 1)
  putCounts({})
})

test('plain Python asserts are unlisted unless named as no offline tests', () => {
  put('egg/tests/assertions.py', 'assert True')
  const visible = run('--only', 'good.test', '--no-retry')
  assert.ok(visible.results.unlisted.includes('egg/tests/assertions.py'))
  putGroups({notTests: [{reason: 'manual fixture', files: ['egg/tests/assertions.py']}]})
  putCounts({})
  const all = run('--only', 'good.test', '--no-retry')
  assert.ok(!all.results.unlisted.includes('egg/tests/assertions.py'))
  putGroups({})
})

test('wrong use ends with 2 and touches nothing', () => {
  assert.equal(run('--only', 'nothing like this').status, 2)
  assert.equal(run('--jobs', '7').status, 2)
  const mine = path.join(home, 'my folder')
  fs.mkdirSync(path.join(mine, 'tmp'), {recursive: true})
  assert.equal(run('--work', mine).status, 2)
  assert.ok(fs.existsSync(path.join(mine, 'tmp')))
  assert.equal(run('--work', path.join(repo, 'here')).status, 2)
  putGroups({notRun: {'egg/tests/no such file.mjs': ''}})
  assert.equal(run().status, 2)
  putGroups({})
  const list = run('--list')
  assert.equal(list.status, 0)
  assert.equal(fs.existsSync(list.work), false)
})

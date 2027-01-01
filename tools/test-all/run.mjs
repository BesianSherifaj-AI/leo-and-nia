// One command for every offline test of the game: node tools/test-all/run.mjs
// It copies the tree to a throwaway folder and runs each test file there as its own guarded process.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {spawn, spawnSync} from 'node:child_process'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {digest, line, order, reportText, totals} from './report.mjs'
import {applyExpected, applyKnown, applySpeed, goneGroups, goneResult, isEmptyScript, isNew, judge, looksLikeTest,
  matches, raisedCounts, rowsOf, verdict, walkTree} from './rules.mjs'

const TOOL = 'tools/test-all'
const SELF = `${TOOL}/run.test.mjs`
const ROOT = fs.realpathSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'))
const WINDOWS = process.platform === 'win32'
const SYSTEM = process.env.SystemRoot || 'C:\\Windows'
const MARK = '.test-all'
const PACKAGES = ['numpy', 'Pillow', 'psutil', 'websockets', 'scipy', 'torch', 'safetensors', 'onnxruntime', 'soxr',
  'aiohttp', 'playwright']
const HELP = `node tools/test-all/run.mjs [options]
  --list              print the groups and stop
  --only TEXT         only groups whose name contains TEXT (may be repeated)
  --suite NAME        static, js or python (may be repeated)
  --twice             run everything two times and fail when the results differ
  --compare FILE      compare with an earlier results.json
  --strict            known failures and slow groups also give exit code 1
  --no-retry          do not repeat a failed group alone
  --jobs N            1 to 6 groups at the same time, normally 4
  --timeout SECONDS   for one group, normally 1200
  --work DIR          empty folder for the copy and the reports, normally a new one in the temp folder
  --keep              keep the copied tree
  --update-counts     add or raise passing counts
  --python PATH       normally Python 3.11
Exit codes:
  0 no new failure (known failures stay in the list)
  1 a new failure, a lost or newly skipped test, a stale known entry or a difference
  2 the tool could not run
  3 no new failure, but a speed limit was missed in every try: not a pass, repeat it on a quiet computer.`

const slash = file => file.split(path.sep).join('/')
const quiet = (command, args) => spawnSync(command, args, {encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 26})
const git = (...args) => quiet('git', ['-C', ROOT, ...args])

function readOptions(argv) {
  const o = {only: [], suite: [], jobs: 4, timeout: 1200}
  const flags = {'--list': 'list', '--twice': 'twice', '--strict': 'strict', '--keep': 'keep', '--help': 'help',
    '--no-retry': 'noRetry', '--update-counts': 'updateCounts'}
  const values = {'--only': 'only', '--suite': 'suite', '--work': 'work', '--compare': 'compare',
    '--python': 'python', '--jobs': 'jobs', '--timeout': 'timeout'}
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i]
    if (flags[name]) {
      o[flags[name]] = true
      continue
    }
    const key = values[name]
    if (!key) throw Error(`unknown option: ${name}`)
    const value = argv[++i]
    if (value === undefined) throw Error(`missing value for ${name}`)
    if (Array.isArray(o[key])) o[key].push(value)
    else o[key] = typeof o[key] === 'number' ? Number(value) : value
  }
  if (!Number.isInteger(o.jobs) || o.jobs < 1 || o.jobs > 6) throw Error('--jobs must be 1 to 6')
  if (!(o.timeout > 0)) throw Error('--timeout must be positive')
  if (o.suite.some(name => !['static', 'js', 'python'].includes(name))) throw Error('--suite is static, js or python')
  return o
}

// Tracked and new files. Nothing from a folder named data: egg/data holds the player's saves.
function treeFiles() {
  if (!fs.existsSync(path.join(ROOT, '.git'))) return walkTree(ROOT)
  const listed = git('ls-files', '-z', '--cached', '--others', '--exclude-standard')
  if (listed.status !== 0) throw Error(`git ls-files failed: ${listed.stderr || listed.error}`)
  const names = [...new Set(listed.stdout.split('\0').filter(Boolean))]
    .filter(name => !name.split('/').includes('data'))
  return names.filter(name => {
    const info = fs.lstatSync(path.join(ROOT, name), {throwIfNoEntry: false})
    if (info?.isSymbolicLink()) throw Error(`refused a link: ${name}`)
    return info?.isFile()
  }).sort(order)
}

function findGroups(files) {
  const text = file => fs.readFileSync(path.join(ROOT, file), 'utf8')
  const config = {extra: [], notRun: {}, notTests: [], known: {}, timing: {}, slow: {},
    ...JSON.parse(text(`${TOOL}/groups.json`))}
  const countsFile = path.join(ROOT, TOOL, 'counts.json')
  if (!fs.existsSync(countsFile)) throw Error('counts.json is missing')
  const counts = JSON.parse(fs.readFileSync(countsFile, 'utf8'))
  const present = new Set(files)
  const named = [...config.extra, ...Object.keys(config.timing), ...Object.keys(config.notRun),
    ...Object.keys(config.known)]
  for (const file of named) if (!present.has(file)) throw Error(`groups.json names a missing file: ${file}`)

  const inTests = file => /^(egg|room)\/(.*\/)?tests\//.test(file)
  const isTest = file => /^(egg|room|tools)\/.*\.test\.mjs$/.test(file) ||
    inTests(file) && /\/([^/]*_test|test_[^/]*)\.py$/.test(file)
  const groups = ['link', 'syntax-js', 'compile-python', 'startup'].map(file => ({suite: 'static', file}))
  for (const file of files) {
    if (config.notRun[file] || !isTest(file) && !config.extra.includes(file)) continue
    const python = file.endsWith('.py')
    const reports = !python && /(from\s*|require\()['"]node:test['"]/.test(text(file))
    groups.push({suite: python ? 'python' : 'js', file, reports, empty: !python && isEmptyScript(text(file)),
      size: fs.statSync(path.join(ROOT, file)).size})
  }
  const listed = new Set(groups.map(group => group.file))
  groups.push(...goneGroups(counts, listed, config.notRun))
  const allListed = new Set(groups.map(group => group.file))
  const ignored = new Set([...Object.keys(config.notRun), ...config.notTests.flatMap(item => item.files)])
  const unlisted = files.filter(file => inTests(file) && !allListed.has(file) && !ignored.has(file) &&
    looksLikeTest(file, text(file)))
  const notRun = Object.entries(config.notRun).map(([file, reason]) => ({file, reason}))
  const notTests = config.notTests.map(item => ({...item, files: item.files.filter(file => present.has(file))}))
  return {groups, config, counts, notRun, notTests, unlisted}
}

function select(groups, o) {
  const chosen = groups.filter(group => matches(o, group.suite, group.file))
  if (!chosen.length) throw Error('no group matches --only and --suite')
  return chosen
}

// numpy and others live in the user's own package folder, which the clean environment would hide.
function findPython(wanted) {
  const code = `import json,site,sys
from importlib.metadata import version
found={}
for name in ${JSON.stringify(PACKAGES)}:
 try: found[name]=version(name)
 except Exception: found[name]='-'
print(json.dumps([sys.executable,site.getuserbase(),sys.version.split()[0],found]))`
  const [command, ...before] = wanted ? [wanted] : WINDOWS ? ['py', '-3.11'] : ['python3.11']
  const answer = quiet(command, [...before, '-c', code])
  if (answer.status !== 0) throw Error('Python 3.11 was not found, use --python PATH')
  const [program, userbase, version, packages] = JSON.parse(answer.stdout)
  return {program, userbase, version, packages}
}

function searchPath(python) {
  const folders = [path.dirname(process.execPath)]
  if (python) folders.push(path.dirname(python.program))
  if (WINDOWS) {
    const launcher = (process.env.PATH || '').split(';').find(dir => dir && fs.existsSync(path.join(dir, 'py.exe')))
    folders.push(...[launcher, path.join(SYSTEM, 'System32'), SYSTEM].filter(Boolean))
  } else folders.push('/usr/bin', '/bin')
  // Only the tool's own test starts Git.
  const own = (process.env.PATH || '').split(path.delimiter).filter(Boolean)
  return {usual: [...new Set(folders)].join(path.delimiter),
    self: [...new Set([...folders, ...own])].join(path.delimiter)}
}

function environment(group, temp, run) {
  const {python, tree, search} = run
  const env = {NO_COLOR: '1', TZ: 'UTC', LANG: 'C.UTF-8', PYTHONDONTWRITEBYTECODE: '1', PYTHONUTF8: '1',
    PYTHONHASHSEED: '0', OMP_NUM_THREADS: '1', OPENBLAS_NUM_THREADS: '1', MKL_NUM_THREADS: '1', UV_THREADPOOL_SIZE: '1',
    PATH: search.usual, PYTHONPATH: path.join(tree, TOOL), TEST_ALL_TMP: temp, TEST_ALL_TREE: tree,
    NODE_OPTIONS: `--require "${slash(path.join(tree, TOOL, 'guard.cjs'))}"`}
  for (const key of ['HOME', 'USERPROFILE', 'TMP', 'TEMP', 'TMPDIR', 'APPDATA', 'LOCALAPPDATA']) env[key] = temp
  if (WINDOWS) for (const key of ['SystemRoot', 'WINDIR', 'COMSPEC', 'PATHEXT']) {
    if (process.env[key]) env[key] = process.env[key]
  }
  // The asset files are not in the repository. Without this their checks are skipped.
  if (process.env.LEONIA_ASSET_DIR) env.LEONIA_ASSET_DIR = path.resolve(process.env.LEONIA_ASSET_DIR)
  if (python) env.PYTHONUSERBASE = python.userbase
  if (group.file === SELF) {
    env.TEST_ALL_SELF = '1'
    env.PATH = search.self
    if (python) env.TEST_ALL_PYTHON = python.program
  }
  return env
}

function commandOf(group, answer, run) {
  const tool = name => path.join(run.tree, TOOL, name)
  const python = ['-B', '-X', 'utf8']
  if (group.file === 'link') return [process.execPath, ['--experimental-vm-modules', tool('link.mjs')]]
  if (group.file === 'syntax-js') return [process.execPath, ['--experimental-vm-modules', tool('syntax.mjs')]]
  if (group.file === 'compile-python') return [run.python.program, [...python, tool('compile.py')]]
  if (group.file === 'startup') return [run.python.program, [...python, tool('startup.py')]]
  const file = path.join(run.tree, group.file)
  if (group.suite === 'python') return [run.python.program, [...python, tool('pyrun.py'), answer, file]]
  if (!group.reports) return [process.execPath, [file]]
  return [process.execPath, ['--test-reporter=spec', '--test-reporter-destination=stdout',
    `--test-reporter=${pathToFileURL(tool('reporter.mjs')).href}`, `--test-reporter-destination=${answer}`, file]]
}

const children = new Set()
function killTree(child) {
  if (WINDOWS) quiet(path.join(SYSTEM, 'System32', 'taskkill.exe'), ['/PID', String(child.pid), '/T', '/F'])
  else try { process.kill(-child.pid, 'SIGKILL') } catch {}
}

function runProcess([command, args], {cwd, env, log, seconds, calm}) {
  return new Promise(resolve => {
    const out = fs.openSync(log, 'w')
    const child = spawn(command, args, {cwd, env, stdio: ['ignore', out, out], windowsHide: true, detached: !WINDOWS})
    children.add(child)
    let timedOut = false
    const finish = code => {
      clearTimeout(timer)
      if (!children.delete(child)) return
      fs.closeSync(out)
      resolve({code, timedOut})
    }
    const timer = setTimeout(() => {
      timedOut = true
      killTree(child)
      setTimeout(finish, 15000, null).unref()
    }, seconds * 1000)
    // The player's own programs go first. Groups with a time limit inside run at normal priority.
    if (calm && child.pid) try { os.setPriority(child.pid, os.constants.priority.PRIORITY_BELOW_NORMAL) } catch {}
    child.on('error', error => {
      fs.appendFileSync(log, `\nError: could not start: ${error.message}\n`)
      finish(null)
    })
    child.on('close', finish)
  })
}

function readAnswer(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')) } catch { return null }
}

async function runGroup(group, run, {again = false, alone = false} = {}) {
  const temp = path.join(run.work, 'tmp', String(run.next++))
  fs.mkdirSync(temp, {recursive: true})
  const log = path.join(run.logs, `${group.suite}-${group.file.replaceAll('/', '-')}${again ? '.again' : ''}.log`)
  const answer = path.join(temp, 'result.json')
  if (group.gone) return goneResult(group)
  const clean = text => {
    for (const [folder, name] of [[run.tree, '[tree]'], [temp, '[tmp]'], [run.work, '[work]']]) {
      text = text.replaceAll(folder, name).replaceAll(slash(folder), name)
      text = text.replaceAll(pathToFileURL(folder).href, name).replaceAll(folder.replaceAll('\\', '\\\\'), name)
    }
    return text
  }
  const start = performance.now()
  const ended = await runProcess(commandOf(group, answer, run),
    {cwd: run.tree, env: environment(group, temp, run), log, seconds: run.timeout, calm: !alone})
  const logText = clean(fs.readFileSync(log, 'utf8'))
  const judged = judge(group, ended, readAnswer(answer), logText, clean)
  applyExpected(judged, run.counts[group.file], logText)
  const {tests, pass, failed, skipped} = judged
  const result = {suite: group.suite, name: group.file, status: 'pass', tests, pass, fail: failed.length,
    skip: skipped.length, seconds: Math.round((performance.now() - start) / 100) / 10,
    failed: failed.map(item => ({name: item.name, reason: clean(String(item.reason)),
      rows: rowsOf(clean(item.text || item.reason || ''), (file, number) => {
        try {
          return fs.readFileSync(path.join(run.tree, file), 'utf8').split(/\r?\n/)[number - 1] || ''
        } catch { return '' }
      })})), skipped}
  if (failed.length) result.status = 'fail'
  else if (tests && skipped.length === tests) result.status = 'skip'
  applyKnown(result, run.config.known[group.file], logText)
  const blocked = path.join(temp, 'blocked.txt')
  if (fs.existsSync(blocked)) {
    result.blocked = [...new Set(fs.readFileSync(blocked, 'utf8').split(/\r?\n/)
      .filter(Boolean).map(clean))].sort(order)
  }
  return result
}

async function runAll(groups, run) {
  const {config} = run
  const alone = groups.filter(group => config.timing[group.file])
  const queue = groups.filter(group => !config.timing[group.file]).sort((a, b) =>
    (config.slow[b.file] || 0) - (config.slow[a.file] || 0) || (b.size || 0) - (a.size || 0) || order(a.file, b.file))
  const results = new Map()
  const done = result => {
    results.set(result.name, result)
    console.log(`[${results.size}/${groups.length}] ${line(result)}`)
  }
  const worker = async () => {
    for (let group; !run.stopped && (group = queue.shift());) done(await runGroup(group, run))
  }
  await Promise.all(Array.from({length: run.jobs}, worker))
  for (const group of alone) if (!run.stopped) done(await runGroup(group, run, {alone: true}))
  // Some tests wait for the clock and fail when other programs fill the processor. They get another try, alone, and the
  // report says so. The files on the list "timing" get five, all others one.
  for (const group of run.noRetry ? [] : groups.filter(group => !group.gone)) {
    const first = results.get(group.file)
    if (!isNew(first) || first.known === 'stale') continue
    for (let left = config.timing[group.file] ? 5 : 1; left && !run.stopped && isNew(results.get(group.file)); left--) {
      const result = await runGroup(group, run, {again: true, alone: true})
      if (!isNew(result)) result.unsteady = {failed: first.failed,
        reason: config.timing[group.file]?.reason || 'reason not known'}
      console.log(`again ${line(result)}`)
      results.set(group.file, result)
    }
    applySpeed(results.get(group.file), config.timing[group.file])
  }
  return [...results.values()].sort((a, b) => order(a.suite, b.suite) || order(a.name, b.name))
}

function copyTree(files, tree) {
  for (const name of files) {
    const to = path.join(tree, name)
    fs.mkdirSync(path.dirname(to), {recursive: true})
    fs.copyFileSync(path.join(ROOT, name), to)
  }
  // Several tests make their own folder here. None may depend on another one having been first.
  fs.mkdirSync(path.join(tree, 'work', 'tmp'), {recursive: true})
}

function remove(...folders) {
  for (const folder of folders) {
    try { fs.rmSync(folder, {recursive: true, force: true, maxRetries: 10, retryDelay: 200}) }
    catch (error) { console.error(`warning: could not delete ${folder}: ${error.message}`) }
  }
}

// The folder is emptied by this tool, so it must be new, empty or made by this tool.
function workFolder(wanted) {
  if (!wanted) return fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'leo-nia-tests-')))
  const work = path.resolve(wanted)
  const inside = path.relative(ROOT, work)
  if (!inside || !path.isAbsolute(inside) && inside.split(path.sep)[0] !== '..') {
    throw Error('--work must be outside the game folder')
  }
  if (fs.existsSync(work) && fs.readdirSync(work).length && !fs.existsSync(path.join(work, MARK))) {
    throw Error(`--work must be a new or empty folder: ${work}`)
  }
  fs.mkdirSync(work, {recursive: true})
  return fs.realpathSync.native(work)
}

async function onePass(groups, files, run, number) {
  const suffix = number > 1 ? `-${number}` : ''
  Object.assign(run, {tree: path.join(run.work, 'tree'), logs: path.join(run.work, `logs${suffix}`), next: 0})
  remove(run.tree, run.logs, path.join(run.work, 'tmp'))
  fs.mkdirSync(run.logs, {recursive: true})
  copyTree(files, run.tree)
  const start = performance.now()
  const results = await runAll(groups, run)
  for (const result of results) if (result.suite !== 'static' && !run.counts[result.name]) result.noExpectedCount = true
  const summary = {...run.head, date: new Date().toISOString(), seconds: Math.round((performance.now() - start) / 1000),
    totals: totals(results), digest: digest(results), results, notRun: run.notRun, notTests: run.notTests,
    unlisted: run.unlisted}
  fs.writeFileSync(path.join(run.work, `results${suffix}.json`), JSON.stringify(summary, null, 1) + '\n')
  fs.writeFileSync(path.join(run.work, `report${suffix}.txt`), reportText(summary) + '\n')
  return summary
}

async function main() {
  const o = readOptions(process.argv.slice(2))
  if (o.help) return console.log(HELP)
  const files = treeFiles()
  const {groups: all, config, counts, notRun, notTests, unlisted} = findGroups(files)
  const groups = select(all, o)
  if (o.list) {
    for (const group of groups) console.log(`${group.suite}\t${group.file}`)
    for (const item of notRun) console.log(`not run\t${item.file}\t${item.reason}`)
    for (const item of notTests) for (const file of item.files) console.log(`not run\t${file}\t${item.reason}`)
    return
  }
  const earlier = o.compare && JSON.parse(fs.readFileSync(o.compare, 'utf8'))
  const needsPython = groups.some(group => group.suite === 'python' ||
    ['compile-python', 'startup'].includes(group.file))
  const python = needsPython || o.python ? findPython(o.python) : null
  const run = {work: workFolder(o.work), python, search: searchPath(python), config, counts, notRun, notTests, unlisted,
    jobs: o.jobs, timeout: o.timeout, noRetry: o.noRetry}
  fs.writeFileSync(path.join(run.work, MARK), 'made by tools/test-all\n')
  const hasGit = fs.existsSync(path.join(ROOT, '.git'))
  const commit = hasGit ? git('rev-parse', 'HEAD').stdout.trim() || 'unknown' :
    /^[a-f0-9]{40}$/i.test(path.basename(ROOT)) ? path.basename(ROOT) : 'unknown'
  run.head = {commit,
    changed: hasGit ? git('status', '--porcelain').stdout.split('\n').filter(Boolean).length : null,
    node: process.version, python: python?.version || 'not needed', packages: python?.packages || {}}
  const clean = () => remove(...o.keep ? [] : [path.join(run.work, 'tree'), path.join(run.work, 'tmp')])
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
    run.stopped = true
    for (const child of children) killTree(child)
    clean()
    process.exit(130)
  })
  console.log(`${groups.length} groups, reports in ${run.work}`)
  let code = 0
  try {
    const first = await onePass(groups, files, run, 1)
    let text = reportText(first)
    let second
    if (o.twice) {
      second = await onePass(groups, files, run, 2)
      const {twice} = verdict({first: first.results, second: second.results, strict: o.strict, only: o.only,
        suite: o.suite})
      text += `\n\nSECOND RUN: ${line2(second)}\n` + (twice.length ?
        `${twice.every(row => row.startsWith('speed: ')) ? 'The two runs differ only in speed.' :
          'DIFFERENT'}\n${twice.join('\n')}` :
        'The two runs are the same.')
      fs.writeFileSync(path.join(run.work, 'report.txt'), text + '\n')
    }
    if (earlier) {
      const {compared} = verdict({first: first.results, earlier: earlier.results, strict: o.strict,
        only: o.only, suite: o.suite})
      text += `\n\nCOMPARED WITH ${o.compare}\n${compared.join('\n') || 'the same'}`
    }
    code = verdict({first: first.results, second: second?.results, earlier: earlier?.results,
      strict: o.strict, only: o.only, suite: o.suite}).code
    if (o.updateCounts) {
      if (code === 1) console.log('counts.json was not written because this run has exit code 1')
      else {
        const update = raisedCounts(counts, first.results)
        if (update.changed) fs.writeFileSync(path.join(ROOT, TOOL, 'counts.json'), update.text)
        console.log(`counts.json entries changed: ${update.changed}`)
      }
    }
    console.log('\n' + text)
  } finally {
    for (const child of children) killTree(child)
    clean()
  }
  process.exitCode = code
}

const line2 = summary => `${summary.seconds} s, result ${summary.digest}`

main().catch(error => {
  console.error(`test-all: ${error.message}`)
  process.exitCode = 2
})

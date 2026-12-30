// Loaded into every Node test: no network, no writes outside the throwaway folders, no foreign programs.
const fs = require('node:fs')
const path = require('node:path')
const cp = require('node:child_process')
const {fileURLToPath} = require('node:url')
const roots = [process.env.TEST_ALL_TMP, process.env.TEST_ALL_TREE].filter(Boolean).map(value => path.resolve(value))
const tempRoot = process.env.TEST_ALL_TMP && path.resolve(process.env.TEST_ALL_TMP)
// Only the group's own temporary folder and the throwaway copy of the game may be written.
const inside = value => {
  if (typeof value === 'number' || value === require('node:os').devNull) return true
  try {
    const full = path.resolve(value instanceof URL ? fileURLToPath(value) : String(value))
    return roots.some(root => full === root || full.startsWith(root + path.sep))
  } catch { return false }
}
function blocked(kind, value) {
  const message = `test-all: blocked ${kind} ${String(value)}`
  try { fs.appendFileSync(path.join(roots[0], 'blocked.txt'), message + '\n') } catch {}
  throw Error(message)
}
const deny = () => {
  if (tempRoot) try { fs.appendFileSync(path.join(tempRoot, 'blocked.txt'), 'test-all: blocked network external request\n') } catch {}
  throw Error('test-all: network is off')
}
// data: and blob: addresses hold their own content and never leave the process.
const localFetch = globalThis.fetch
globalThis.fetch = (address, ...rest) =>
  /^(data|blob):/.test(address?.url ?? String(address)) ? localFetch(address, ...rest) : deny()
globalThis.WebSocket = class { constructor() { deny() } }
for (const name of ['net', 'http', 'https', 'http2', 'tls', 'dgram', 'dns', 'dns/promises']) {
  const mod = require('node:' + name)
  for (const key of ['connect', 'createConnection', 'get', 'request', 'createServer', 'createSocket', 'lookup', 'resolve']) {
    if (typeof mod[key] === 'function') mod[key] = deny
  }
}
require('node:net').Socket.prototype.connect = deny
require('node:net').Server.prototype.listen = deny
const writePaths = {
  rename: [0, 1], renameSync: [0, 1], link: [0, 1], linkSync: [0, 1],
  symlink: [1], symlinkSync: [1], copyFile: [1], copyFileSync: [1], cp: [1], cpSync: [1]
}
const names = ['writeFile', 'writeFileSync', 'appendFile', 'appendFileSync', 'open', 'openSync', 'createWriteStream',
  'mkdir', 'mkdirSync', 'rm', 'rmSync', 'rmdir', 'rmdirSync', 'unlink', 'unlinkSync', 'rename', 'renameSync',
  'copyFile', 'copyFileSync', 'cp', 'cpSync', 'symlink', 'symlinkSync', 'link', 'linkSync', 'chmod', 'chmodSync',
  'utimes', 'utimesSync', 'truncate', 'truncateSync', 'mkdtemp', 'mkdtempSync']
const constants = fs.constants
for (const api of [fs, fs.promises]) for (const name of names) {
  const original = api[name]
  if (typeof original !== 'function') continue
  api[name] = function (...args) {
    if (!tempRoot) return original.apply(this, args)
    if (name === 'open' || name === 'openSync') {
      const flags = args[1]
      const writes = typeof flags === 'number'
        ? Boolean(flags & (constants.O_WRONLY | constants.O_RDWR | constants.O_CREAT | constants.O_TRUNC | constants.O_APPEND))
        : /[wax+]/.test(String(flags || 'r'))
      if (!writes) return original.apply(this, args)
    }
    const indexes = writePaths[name] || [0]
    const paths = name.startsWith('mkdtemp') ? [args[0]] : indexes.map(index => args[index])
    for (const value of paths) {
      if (!inside(value)) blocked('file write', value)
    }
    return original.apply(this, args)
  }
}
function firstWord(command) {
  const value = String(command || '').trim()
  return value.startsWith('"') ? value.slice(1).split('"')[0] : value.split(/\s+/)[0]
}
for (const name of ['spawn', 'spawnSync', 'exec', 'execSync', 'execFile', 'execFileSync', 'fork']) {
  const original = cp[name]
  cp[name] = function (...args) {
    const command = name.startsWith('exec') && !name.includes('File') ? firstWord(args[0]) : String(args[0] || '')
    const base = path.basename(command).toLowerCase().replace(/\.exe$/, '')
    const argv = Array.isArray(args[1]) ? args[1].map(String) : String(args[1] || '').split(/\s+/)
    const ownNode = path.resolve(command).toLowerCase() === process.execPath.toLowerCase()
    const allowed = ownNode || ['node', 'py', 'python', 'python3', 'python3.11'].includes(base) ||
      (process.env.TEST_ALL_SELF === '1' && (base === 'taskkill' ||
        base === 'git' && argv.some(x => ['rev-parse', 'ls-files', 'status', 'init', 'add', 'commit'].includes(x))))
    if (!allowed) blocked('child process', command)
    return original.apply(this, args)
  }
  // Keeps the promise form of exec and execFile.
  Object.defineProperties(cp[name], Object.getOwnPropertyDescriptors(original))
}
require('node:module').syncBuiltinESMExports()

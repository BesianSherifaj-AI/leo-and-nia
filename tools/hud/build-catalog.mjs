import assert from 'node:assert/strict'
import {existsSync, readFileSync, readdirSync, writeFileSync} from 'node:fs'
import {dirname, join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const checkOnly = process.argv.includes('--check')
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0
const sorted = values => [...new Set(values)].sort(compare)
const unknown = 'unknown'
const failures = []
const source = new Map()
const read = path => {
  if (!source.has(path)) source.set(path, readFileSync(join(root, path), 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'))
  return source.get(path)
}
const files = (path, pattern, recursive = false) => readdirSync(join(root, path), {withFileTypes: true})
  .flatMap(entry => entry.isDirectory() && recursive ? files(path + '/' + entry.name, pattern, true)
    : entry.isFile() && pattern.test(entry.name) ? [path + '/' + entry.name] : []).sort(compare)
const jsonl = path => read(path).split('\n').flatMap((line, index) => {
  if (!line.trim()) return []
  try { return [JSON.parse(line)] } catch (error) { failures.push(path + ':' + (index + 1) + ' ' + error.message); return [] }
})
const work = (pattern) => files('docs/hud/work', pattern).flatMap(jsonl)
const fill = (row, keys) => Object.fromEntries(keys.split(' ').map(key => [key, row[key] ?? unknown]))
const optionFields = 'id label category menu_path scope type unit min max step choices default default_source owner validator readers writer message persist apply effect_probe reset undo depends_on conflicts_with permission confidence note route risk'
const commandFields = 'id label category trigger message handler arguments effect undo permission risk confidence note'
const schema = {options: optionFields, commands: commandFields, readouts: optionFields, excluded: 'id label category kind reason'}
const order = ['options', 'commands', 'readouts', 'excluded']
const scopes = new Set(['world', 'resident', 'window', 'stream', 'stage', 'device'])
const risks = new Set(['none', 'reversible', 'consequential', 'destructive'])
const applyValues = new Set(['live', 'next tick', 'restart', 'reload'])
const gov = 'egg/web/god.js'
const worker = 'egg/web/worker.js'
const runtime = 'egg/runtime.py'
const server = 'egg/server.py'
const graphics = 'egg/web/graphics.js'

function lineAt(path, offset) {
  return read(path).slice(0, offset).split('\n').length
}

// Tokenize the source shapes used by the inventory. A whole string, comment, regex,
// or template is one token, so punctuation inside it never terminates an argument.
function tokens(path, start = 0, end = read(path).length) {
  const result = []
  const pattern = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*|'(?:\\[\s\S]|[^'\\])*'|"(?:\\[\s\S]|[^"\\])*"|`(?:\\[\s\S]|[^`\\])*`|\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\n\\])+\/[dgimsuvy]*|\.\.\.|\?\.|=>|[\w$]+|[^\s]/g
  pattern.lastIndex = start
  for (let match; (match = pattern.exec(read(path))) && match.index < end;) {
    const value = match[0]
    if (value.startsWith('//') || value.startsWith('/*') || (path.endsWith('.py') && value.startsWith('#'))) continue
    // A slash following a value is division. Retokenize its apparent regex body.
    if (value.startsWith('/') && value.length > 1 && /^(?:[\w$]+|[)\]])$/.test(result.at(-1)?.value ?? '') &&
        !['return', 'case', 'throw', 'yield'].includes(result.at(-1)?.value)) {
      result.push({value: '/', at: match.index})
      pattern.lastIndex = match.index + 1
    } else result.push({value, at: match.index})
  }
  return result
}
const unquote = value => /^(['"])[\s\S]*\1$/.test(value ?? '') ? value.slice(1, -1) : null
const closeFor = {'(': ')', '{': '}', '[': ']'}
function parts(list, start) {
  const closing = closeFor[list[start]?.value]
  assert(closing, 'Expected opening bracket')
  const stack = [closing], args = [[]]
  for (let index = start + 1; index < list.length; index++) {
    const item = list[index], value = item.value
    if (value === stack.at(-1)) {
      stack.pop()
      if (!stack.length) return {args, end: index}
    } else if (closeFor[value]) stack.push(closeFor[value])
    if (value === ',' && stack.length === 1) args.push([])
    else args.at(-1).push(item)
  }
  throw Error('Unclosed source group near offset ' + list[start].at)
}
function table(path, marker) {
  const start = read(path).indexOf(marker)
  assert(start >= 0, path + ' missing ' + marker)
  const list = tokens(path, start + marker.length - 1)
  return parts(list, 0).args.filter(arg => arg.length).map(([first, second, ...rest]) => {
    if (first.value === 'async' && rest[0]?.value === '(') return {key: second.value, first, value: rest}
    const key = unquote(first.value) ?? first.value
    assert([':', '(', '='].includes(second?.value), path + ' unexpected table key ' + key)
    return {key, first, value: rest}
  })
}
const settingKeys = sorted(table(gov, 'export const settings={').map(row => row.key))
const workerKeys = sorted(table(worker, 'const doors={').map(row => row.key))

const records = work(/^[VG]\d\d[a-z]?\.jsonl$/)
const additions = work(/^A\d\d\.jsonl$/)
const firstJudge = work(/^C\d\d\.jsonl$/)
const commandAudit = new Map(work(/^audit-c\d?\.jsonl$/).map(row => [row.id, row]))
const decisions = new Map(additions.filter(row => row.reconcile).map(row => [row.id, row]))
const aliases = new Map(additions.flatMap(row => (row.merge_ids ?? []).map(id => [id, row.id])))
const canonical = id => aliases.get(id) ?? id
const exclusions = {
  'not-an-option': 'The source does not expose this as an option.',
  'fixture-only': 'Available only to a test fixture.',
  'not-found': 'The audit could not locate a matching implementation.',
  'resident-action': 'The resident selects this action through its own controller.',
  'viewer-command': 'This action belongs to the viewer or audience.',
  internal: 'This is internal implementation or transport plumbing.'
}
const groupOf = kind => kind === 'option' ? 'options' : kind === 'read-only' ? 'readouts'
  : ['command', 'owner-command'].includes(kind) ? 'commands' : 'excluded'

const defaultScopes = {server: 'device', browser: 'window', 'paired game screen': 'stage',
  'panel instance': 'window', 'saved sound': 'world', room: 'world', 'world initialization': 'world',
  'score part or performance': 'world', 'block design': 'world', 'desktop profile': 'device',
  'built device part': 'device', 'score voice': 'world', 'desktop profile and app': 'device', 'selected Linux computer': 'device'}
function timing(value) {
  if (applyValues.has(value)) return value
  if (/restart|initialization|on (open|startup)|created|on world creation/i.test(value ?? '')) return 'restart'
  if (/reload/i.test(value ?? '')) return 'reload'
  if (/next|subsequent|when .*tick/i.test(value ?? '')) return 'next tick'
  if (/\blive\b|immediately/i.test(value ?? '')) return 'live'
  return unknown
}

function refPath(path) {
  if (existsSync(join(root, path))) return path
  if (existsSync(join(root, 'egg', path))) return 'egg/' + path
  if (existsSync(join(root, 'egg/web', path))) return 'egg/web/' + path
  return path
}
const referencePattern = /(?<![\w/.-])((?:(?:[\w.-]+)\/)*[\w.-]+\.(?:js|mjs|py|json|html|css|md|cmd|ps1)):(\d+(?:[-–?]\d+)?|[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)/gi
const normalizeRefs = value => typeof value === 'string' ? value.replace(referencePattern, (_, path, symbol) =>
  refPath(path) + ':' + symbol.replace(/(?<=\d)[–?](?=\d)/, '-'))
  : Array.isArray(value) ? value.map(normalizeRefs)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, normalizeRefs(item)])) : value

function messageNames(value) {
  if (Array.isArray(value)) return typeof value[0] === 'string' ? [value[0]] : []
  if (value && typeof value === 'object') return typeof value.type === 'string' ? [value.type] : []
  if (typeof value !== 'string') return []
  const apis = [...value.matchAll(/\/api\/[\w-]+/g)].map(match => match[0])
  const prefixed = value.replace(/^.*?→\s*(Stage|Studio|Director)\s+/, '')
  const primary = /^(?:Paired (?:Control|path): |Director sends )?(?:\[\s*["']|["'])?([A-Za-z][\w.-]*)(?=["']|\s*[,(\[{]|\s|$)/.exec(prefixed)?.[1]
  return sorted([...apis, ...(primary && primary !== unknown ? [primary] : [])])
}
function riskFor(row, group, route) {
  if (row.risk) return row.risk
  if (group === 'readouts' || group === 'options' && route === 'none') return 'none'
  const effect = [row.id, row.label, row.effect].join(' ')
  if (group === 'commands' && /\b(delete|erase|reset|drop|overwrite|clear|remove|discard)\b/i.test(effect) &&
      !/undoable|reversible/i.test(String(row.undo).replace(/not undoable|irreversible/gi, '')) &&
      !/camera|release|drop (the |an? )?held|drop request|flag/i.test(effect)) return 'destructive'
  if (/^(reversible|undoable|restore (the )?previous)\b/i.test(row.undo ?? '')) return 'reversible'
  if (group === 'commands' && /\b(read|inspect|show|preview|view|list|open|copy|focus|zoom|look)\b/i.test(row.label ?? '')) return 'none'
  return 'consequential'
}
function merge(left, right) {
  const merged = {...left}
  for (const [key, value] of Object.entries(right)) {
    if (value !== null && value !== undefined && (value !== unknown || merged[key] == null)) merged[key] = value
  }
  for (const key of ['aliases', 'sources', 'storage_keys', 'message_types']) {
    merged[key] = sorted([...(left[key] ?? []), ...(right[key] ?? [])])
  }
  return merged
}
const collected = new Map()
const primaryIds = new Set()
function add(raw) {
  if (!raw.id || raw.covered_by) return
  const id = canonical(raw.id)
  const existing = collected.get(id) ?? {}
  const row = {...raw, id, aliases: sorted([...(raw.aliases ?? []), ...(raw.id !== id ? [raw.id] : []),
    ...(raw.old_id && raw.old_id !== id ? [raw.old_id] : [])])}
  // Alias records contribute evidence and fill gaps. The record for the chosen
  // ID takes precedence over labels, wire data and operations from its aliases.
  if (raw.id === id) primaryIds.add(id)
  const merged = raw.id !== id && primaryIds.has(id) ? merge(row, existing) : merge(existing, row)
  collected.set(id, merged)
}
for (const row of records) add(row)
for (const row of firstJudge) {
  const audit = commandAudit.get(row.id)
  const decision = decisions.get(row.id)
  if (!audit) failures.push('Missing second command verdict for ' + row.id)
  if (audit && audit.kind !== row.kind && !decision) failures.push('Unresolved command kind disagreement for ' + row.id)
  const kind = decision?.kind ?? audit?.kind ?? row.kind
  add({...row, kind, handler: audit?.handler ?? row.handler, permission: audit?.who_may ?? row.permission,
    undo: audit?.undo ?? row.undo, arguments: audit?.arguments ?? row.arguments,
    reason: audit?.reason, sources: row.sources ?? []})
}
for (const row of additions) add(row)
for (const [id, audit] of commandAudit) {
  const row = collected.get(canonical(id))
  if (!row) continue
  const {handler, who_may: permission, undo, arguments: args, reason} = audit
  row.command_verdicts ??= {}
  row.command_verdicts[id] = {handler, permission, undo, arguments: args, reason}
  if (row.id === id) Object.assign(row, {handler, permission, undo, arguments: args})
}

const catalog = Object.fromEntries(order.map(group => [group, []]))
const routeScope = key => key === 'speed' ? 'world.sim' : 'world.settings'
const noHudWrite = /resident('s own| choice| only| action| decides)|fixture.only|not exposed|no (owner|host|hud) (control|writer|setting)|resident authority/i
for (const row of [...collected.values()].sort((a, b) => compare(a.id, b.id))) {
  const kind = row.kind === 'command' && noHudWrite.test(String(row.permission)) ? 'resident-action' : row.kind
  const group = groupOf(kind)
  const setting = row.setting_key ?? /^settings\.([^.]+)/.exec(row.id)?.[1]
  const allowlisted = settingKeys.includes(setting)
  const messageTypes = sorted([...messageNames(row.message), ...(row.message_types ?? [])])
  const scope = scopes.has(row.scope) ? row.scope : defaultScopes[row.scope] ?? unknown
  const messageRoute = messageTypes.find(name => workerKeys.includes(name) || name.startsWith('/api/'))
  const pageOwner = row.page_owner ?? (scope === 'window' && row.owner && row.owner !== unknown
    ? row.owner.split(':')[0].split('/').at(-1).replace(/\.js$/, '') : null)
  const route = group !== 'options' ? 'none' : row.route ?? (
    setting === 'wishes' || noHudWrite.test(String(row.permission)) ? 'none'
      : allowlisted ? 'settings.apply:' + routeScope(setting)
        : row.id.startsWith('sky.') ? 'settings.apply:world.sky'
          : ['world.paused', 'world.pause'].includes(row.id) ? 'settings.apply:world.sim'
            : messageRoute ? 'command:' + messageRoute : pageOwner ? 'page:' + pageOwner : 'none')
  const effect = row.effect ?? unknown
  const aliasesForRow = sorted((row.aliases ?? []).filter(alias => alias !== row.id))
  const risk = riskFor(row, group, route)
  const common = {...row, kind, aliases: aliasesForRow, scope, effect, risk, route,
    sources: sorted([...(row.sources ?? []), ...(row.at ? [row.at] : [])]),
    message_types: messageTypes.filter(type => workerKeys.includes(type) || type.startsWith('/'))}
  if (group === 'options' || group === 'readouts') {
    common.apply = group === 'readouts' ? 'read-only' : timing(row.apply)
    if (row.apply && row.apply !== common.apply) common.apply_detail = row.apply
    if (allowlisted) common.setting_key = setting
  }
  if (group === 'commands') {
    common.handler = row.handler ?? row.owner
    common.trigger = row.trigger ?? row.menu_path
  }
  if (group === 'excluded') common.reason = row.reason ?? (kind !== row.kind ? exclusions[kind] : row.note) ?? exclusions[kind] ?? unknown
  const entry = fill(common, schema[group])
  for (const key of ['aliases', 'sources', 'effect', 'scope', 'menu_path', 'storage_keys', 'message_types',
    'setting_key', 'transaction_key', 'apply_detail', 'dynamic', 'command_verdicts']) {
    if (!Object.hasOwn(entry, key) && common[key] !== undefined && (!Array.isArray(common[key]) || common[key].length || key === 'aliases')) {
      entry[key] = common[key]
    }
  }
  if (group === 'excluded' && row.message) entry.message = row.message
  catalog[group].push(normalizeRefs(entry))
}


const entryById = new Map()
for (const group of order) {
  for (const entry of catalog[group]) {
    if (entryById.has(entry.id)) failures.push('Duplicate id ' + entry.id)
    entryById.set(entry.id, {entry, group})
    for (const field of schema[group].split(' ')) if (entry[field] === undefined) failures.push(entry.id + ' missing ' + field)
    if (group === 'excluded' && (!entry.reason || entry.reason === unknown)) failures.push(entry.id + ' missing exclusion reason')
    if (group !== 'excluded' && !risks.has(entry.risk)) failures.push(entry.id + ' invalid risk ' + entry.risk)
    if (group === 'options' && !scopes.has(entry.scope)) failures.push(entry.id + ' invalid option scope ' + entry.scope)
    if (group === 'options' && !/^(?:none|(?:page|command|settings\.apply):\S+)$/.test(entry.route)) failures.push(entry.id + ' invalid write route ' + entry.route)
    if (group === 'options' && entry.route.startsWith('command:') && !entry.message_types?.includes(entry.route.slice(8))) {
      failures.push(entry.id + ' command route does not match its message')
    }
    if (group === 'options' && entry.route.startsWith('settings.apply:')) {
      const route = entry.route.slice('settings.apply:'.length)
      const permitted = route === 'world.sky' ? ['hour', 'rate', 'sync', 'weather', 'stay', 'lights'].includes(entry.transaction_key)
        : route === 'world.sim' && entry.transaction_key === 'paused' || settingKeys.includes(entry.setting_key) && route === routeScope(entry.setting_key)
      if (!permitted) failures.push(entry.id + ' invalid settings.apply route for ' + (entry.setting_key ?? entry.transaction_key ?? unknown))
    }
  }
}
for (const row of records.filter(row => row.covered_by)) {
  if (!entryById.has(canonical(row.covered_by))) failures.push('Dangling covered_by ' + row.covered_by + ' at ' + row.at)
}

function referenceExists(path, target) {
  if (!existsSync(join(root, path))) return false
  const content = read(path)
  if (/^\d/.test(target)) {
    const first = Number(target.split('-')[0]), last = Number(target.split('-').at(-1))
    return 0 < first && first <= last && last <= content.split('\n').length - Number(content.endsWith('\n'))
  }
  return target.split('.').every(part => new RegExp('(?<![\\w$])' + part.replace(/\$/g, '\\$') + '(?![\\w$])').test(content))
}
function references(value) {
  if (typeof value === 'string') return [...value.matchAll(referencePattern)].map(([, path, target]) => path + ':' + target)
  if (Array.isArray(value)) return value.flatMap(references)
  if (value && typeof value === 'object') return Object.values(value).flatMap(references)
  return []
}

const sourcePlaces = files('docs/hud/reconcile', /^shard-\d\d\.jsonl$/).flatMap(jsonl)
const placeKey = row => [row.family, row.ordinal, row.at, row.token].join('|')
const sourceAudit = new Map(work(/^audit-[1-5]\.jsonl$/).map(row => [placeKey(row), row]))
const placesByKey = new Map(sourcePlaces.map(row => [placeKey(row), row]))
if (sourcePlaces.length !== 1637 || placesByKey.size !== sourcePlaces.length) failures.push('Expected 1,637 unique source places')
for (const key of sourceAudit.keys()) if (!placesByKey.has(key)) failures.push('Source audit has no corresponding place ' + key)
const placeBuckets = {'option': 0, 'command': 0, 'resident action': 0, 'constant': 0, 'ordinary code': 0, 'developer-only': 0}
const residentEvidence = new Set(catalog.excluded.filter(row => row.kind === 'resident-action').flatMap(row => [
  ...row.sources ?? [], ...references(row.message)
]))
for (const place of sourcePlaces) {
  const judge = sourceAudit.get(placeKey(place)) ?? place
  if (place.kind === 'plain' && judge === place) failures.push('Ordinary source place was not audited ' + placeKey(place))
  const linked = entryById.get(canonical(place.id))
  const location = normalizeRefs(place.at)
  const resident = linked?.entry.kind === 'resident-action' || residentEvidence.has(location)
    || /\bresident(?:'s|’s)? (?:computer|action|ability|decision|turn|command|program|move)/i.test(judge.reason ?? '')
  const bucket = {plain: 'ordinary code', dev: 'developer-only', constant: 'constant',
    option: 'option', 'new-option': 'option', existing: 'option', command: resident ? 'resident action' : 'command'}[judge.kind]
  if (bucket) placeBuckets[bucket]++
  else failures.push('Unrecognized source verdict ' + judge.kind + ' at ' + placeKey(place))
}

const checks = []
function coverage(name, universe, accounted) {
  const items = sorted(universe)
  const missing = items.filter(item => !accounted(item))
  checks.push({name, covered: items.length - missing.length, total: items.length, missing})
  failures.push(...missing.map(item => name + ' missing ' + item))
}

const refList = catalogEntries().flatMap(entry => references(entry).map(ref => [entry.id, ref]))
coverage('Source references', refList.map(([, ref]) => ref), ref => {
  const [path, target] = ref.split(':')
  return referenceExists(path, target)
})
const allowedOptions = new Set(catalog.options.filter(entry => entry.id === 'settings.' + entry.setting_key ||
  entry.aliases.includes('settings.' + entry.setting_key)).map(entry => entry.setting_key))
coverage('God settings allowlist', settingKeys, key => allowedOptions.has(key))

function storageInventory() {
  const discovered = new Set()
  const sites = new Map()
  const record = (key, at) => {
    discovered.add(key)
    if (!sites.has(key)) sites.set(key, new Set())
    sites.get(key).add(at)
  }
  const pages = files('egg/web', /\.(?:html|js)$/, true).filter(path => !path.includes('/vendor/'))
  for (const path of pages) {
    const content = read(path)
    if (!/\b(?:local|session)Storage\b/.test(content)) continue
    const storageAliases = ['localStorage', 'sessionStorage', ...[...content.matchAll(/\b(\w+)\s*\?\?=\s*globalThis\.localStorage/g)].map(match => match[1])]
    const aliasesPattern = storageAliases.join('|')
    const pattern = new RegExp('(?:\\b(?:box|\\$box)\\(\\s*(?:local|session)Storage\\s*,\\s*|\\b(?:' + aliasesPattern + ')(?:\\?\\.)?\\.?(?:getItem|setItem|removeItem)\\(\\s*)(["\x27][^"\x27]+["\x27]|[\\w$]+)', 'g')
    for (const match of content.matchAll(pattern)) {
      const expression = match[1], at = path + ':' + lineAt(path, match.index)
      const key = unquote(expression) ?? [...content.matchAll(new RegExp('\\b' + expression + '\\s*=\\s*([\x27"][^\x27"]+[\x27"])', 'g'))].map(m => unquote(m[1]))[0]
      record(key ?? 'unresolved:' + at + ':' + expression, at)
    }
  }
  const schemaSource = 'egg/web/public-schema.js'
  const match = /^\s*"preferences":(\{[^\n]+\}),?$/m.exec(read(schemaSource))
  assert(match, 'Missing public preferences schema')
  const prefs = JSON.parse(match[1])
  for (const key of [...Object.keys(prefs).filter(key => key !== '$'), ...prefs.$.split(' ')]) record('egg.' + key, schemaSource)
  for (const field of Object.keys(prefs.graphics)) record('egg.graphics.' + field, schemaSource)
  for (const row of table(graphics, 'const fields={')) record('egg.graphics.' + row.key, graphics)
  const control = 'egg/web/control-app.js'
  for (const [, key] of read(control).matchAll(/\b(draft|prefs|texts|place|seen):/g)) record('egg-control.' + key, control)
  const controlVolumes = literalArray(control, /const volumeKeys=(\[[^\n]+\])/)
  const controlFilter = literalArray(control, /\.filter\(\(\[k\]\)=>!(\[[^\]]+\])\.includes\(k\)\)/)
  for (const {key} of table(control, 'const defaults={')) {
    if (![...controlVolumes, ...controlFilter].includes(key)) record('egg-control.prefs.' + key, control)
  }
  return {discovered, sites}
}
const storage = storageInventory()
const storageEntries = new Set([...catalog.options, ...catalog.excluded].flatMap(entry => entry.storage_keys ?? []))
coverage('Browser storage and preference keys', storage.discovered, key => storageEntries.has(key))

const dynamic = new Map()
function dynamicSite(path, at, subject, expression) {
  const loc = path + ':' + lineAt(path, at)
  const description = loc + ' ' + subject + ' ' + expression
  const key = dynamic.has(description)
    ? description + ' (column ' + (at - read(path).lastIndexOf('\n', at - 1)) + ')'
    : description
  dynamic.set(key, {key, loc, subject, expression})
}
function sentTypes() {
  const out = new Set()
  const pageNames = /^(?:app|control-app|screen-app|panels|.*panel)\.js$/i
  for (const path of files('egg/web', pageNames)) {
    const list = tokens(path)
    const content = read(path)
    for (let index = 0; index < list.length - 2; index++) {
      const token = list[index]
      if (token.value !== 'send' || list[index + 1].value !== '(') continue
      const before = list[index - 1]?.value, receiver = list[index - 2]?.value
      if ((before === '.' || before === '?.') && !['room', 'gate'].includes(receiver)) continue
      if (before === 'function') continue
      const {args, end} = parts(list, index + 1)
      if (['=>', '{'].includes(list[end + 1]?.value)) continue
      if (!args[0].length) continue
      const first = args[0][0], last = args[0].at(-1)
      const value = unquote(first.value)
      // These panel-local helpers accept an operation, not a wire message.
      const helper = before !== '.' && before !== '?.' && ['animalpanel.js', 'stagepanel.js', 'arenaPanel.js'].some(name => path.endsWith('/' + name))
      if (value && args[0].length === 1 && !helper) out.add(value)
      else if (value && args[0].length === 1) continue
      else dynamicSite(path, first.at, 'send', content.slice(first.at, last.at + last.value.length))
      if (value === 'setting' && args[1]?.length && !unquote(args[1][0].value)) {
        const key = args[1][0], tail = args[1].at(-1)
        dynamicSite(path, key.at, 'setting key', content.slice(key.at, tail.at + tail.value.length))
      }
    }
  }
  return out
}
const pageSendTypes = sentTypes()
const ownerTypes = new Set(pageSendTypes)
const httpTables = new Map()
function pythonRoutes() {
  const routes = new Set()
  const code = read(server)
  for (const marker of ['\nAPI = {', '\nHOST_API = {']) {
    const start = code.indexOf(marker)
    assert(start >= 0, 'Missing Python route table ' + marker.trim())
    const end = code.indexOf('}', start)
    const keys = [...code.slice(start, end).matchAll(/["']([\w-]+)["']\s*:/g)].map(([, key]) => '/api/' + key)
    httpTables.set(marker.trim().split(' ')[0], sorted(keys))
    for (const key of keys) routes.add(key)
  }
  for (const [match] of code.matchAll(/['"]\/(?:api\/[\w-]+|voice\/|pc\/|made\/|push|__ln_\{who\}\.glb)['"]/g)) routes.add(match.slice(1, -1))
  for (const [, name] of code.matchAll(/\bname\s*==\s*["']([\w-]+)["']/g)) routes.add('/api/' + name)
  for (const [, kind] of read(runtime).matchAll(/\b(?:push\(|command\[0\]\s*==\s*|\[)["'](model|deliver|attach|detach|releaseControls|sentence|thought)["']/g)) routes.add(kind)
  return routes
}
for (const route of pythonRoutes()) ownerTypes.add(route)
const messageEntries = new Set([...catalog.options, ...catalog.commands, ...catalog.excluded].flatMap(entry => entry.message_types ?? []))
coverage('Owner sends and Python routes', ownerTypes, type => messageEntries.has(type))
coverage('Worker message handlers', workerKeys, type => messageEntries.has(type))

function scanComputedDispatch() {
  const patterns = [
    [gov, /\b(?:s\.settings|settings)\[([A-Za-z_$]\w*)\]/g, 'setting key'],
    [worker, /\bdoors\[([A-Za-z_$]\w*)\]/g, 'worker dispatch'],
    ['egg/web/remote.js', /(?<!function )\b(?:transmit|socket\.send)\((args|JSON\.stringify\(args\))\)/g, 'transport dispatch'],
    ['egg/web/remote.js', /\bfetch\('\/api\/'\+(path)(?=[,+])/g, 'HTTP route'],
    ['egg/web/remote.js', /\b(?:deliver|deliverWithId)\((?:crypto\.randomUUID\(\),)?(\.\.\.args)\)/g, 'receipt dispatch'],
    ['egg/web/screen-gate.js', /\broom\.send\((kind)/g, 'transport dispatch'],
    ['egg/web/screen-gate.js', /\broom\.api\((path),/g, 'HTTP route'],
    ['egg/web/app.js', /\boriginalSend\((\.\.\.args)/g, 'transport dispatch'],
    ['egg/web/app.js', /\broom\.api\((\.\.\.a)\)/g, 'HTTP route'],
    ['egg/web/control-app.js', /\bask\((type),(?!data=)/g, 'paired message'],
    ['egg/web/control-talk.js', /\br\.(?:send|deliver|deliverWithId)\((?:receipts\[channel\],)?(\.\.\.args)/g, 'spoken delivery'],
    ['egg/web/control-talk.js', /\b(?:original\.apply\(room,(args|command)|room\.deliver\((\.\.\.command))/g, 'order dispatch'],
    ['egg/web/control-talk.js', /\broom\(\)\.api\((\.\.\.args)\)/g, 'HTTP route'],
    ['egg/web/screen-link.js', /\bon\[(m\.type)\]/g, 'paired receive'],
    ['egg/web/screen-link.js', /\bchannel\.postMessage\((m|\{v:1,from:side,id,type,data\})\)/g, 'paired transport'],
    ['egg/web/worker.js', /\bsocket\.send\((audience\+[^\n;]+)\)/g, 'audience dispatch'],
    ['egg/web/stagepanel.js', /\broom\.send\('stage',\s*([\w$]+)/g, 'stage operation'],
    ['egg/web/stagepanel.js', /\bcommand\(((?:'save'|'delete')\+type|type\.toLowerCase\(\)|op),/g, 'stage operation'],
    ['egg/web/stagepanel.js', /\bcommand\('set',\{\[([a-z]+)\]/g, 'stage settings key'],
    ['egg/web/stagepanel.js', /\broom\.api\('stage',\{(op),/g, 'server stage operation'],
    ['egg/web/workshop.js', /\broom\.send\((\.\.\.args)\)/g, 'transport dispatch'],
    ['egg/web/animalpanel.js', /\broom\.send\('animals',\{(action)(?=[,}])/g, 'animal operation'],
    ['egg/web/arenaPanel.js', /\broom\.send\('arena',\{(op)(?=[,}])/g, 'arena operation'],
    ['egg/web/benchpanel.js', /\b(op:'set',id:selected\(\),key:param\.value)/g, 'workshop settings key'],
    ['egg/web/panels.js', /\b(?:p\[([\w$]+)\]\s*=|send\('resident',\s*([\w$]+))/g, 'panel key'],
    ['egg/web/panels.js', /\broom\.deliver\((\.\.\.args)/g, 'transport dispatch'],
    ['egg/web/panels.js', /\broom\.api\('limits',\{[^\n]+,\[([a-z]+)\]/g, 'limit setting key'],
    ['egg/web/graphics.js', /\bprefs\.graphics\s*=.*?\[([\w$]+)\]/g, 'graphics key'],
    ['egg/web/screen-app.js', /\bprefs\[([\w$]+)\]\s*=/g, 'preference key'],
    ['egg/web/control-app.js', /\b(?:store\.prefs|prefs)\[([\w$]+)\]\s*=/g, 'preference key'],
    [runtime, /\b(?:worker|conn)\.send\((packet)\)|audience, body = (packet\[:1\])/g, 'relay dispatch'],
    [server, /\b(API|HOST_API)\.get\(name\)|\bHOST_API\[name\]/g, 'HTTP dispatch']
  ]
  for (const [path, pattern, subject] of patterns) {
    for (const match of read(path).matchAll(pattern)) dynamicSite(path, match.index, subject, match[1] ?? match[2] ?? match[0])
  }
}
scanComputedDispatch()
const dynamicNotes = new Map(additions.flatMap(row => (row.dynamic ?? []).map(site => [site.site, site])))
// A site stays the same site when only its line moved (a merge, a new line above it): notes are matched to the
// discovered sites by file, subject and expression, in file order. A changed count is a real change and stays a failure.
const siteParts = key => {
  const match = /^(.+?):(\d+) (.*?)(?: \(column (\d+)\))?$/s.exec(key)
  return match && {group: match[1] + ' ' + match[3], line: +match[2], column: +(match[4] ?? 0)}
}
const siteName = key => { const parts = siteParts(key); return parts ? parts.group : key }
{
  const groups = new Map(), moved = new Map()
  const put = (key, side) => {
    const parts = siteParts(key)
    if (!parts) return
    if (!groups.has(parts.group)) groups.set(parts.group, {found: [], noted: []})
    groups.get(parts.group)[side].push({key, ...parts})
  }
  for (const key of dynamic.keys()) put(key, 'found')
  for (const key of dynamicNotes.keys()) put(key, 'noted')
  const inFile = (a, b) => a.line - b.line || a.column - b.column
  for (const group of groups.values()) {
    if (group.found.length !== group.noted.length) continue
    group.found.sort(inFile); group.noted.sort(inFile)
    group.noted.forEach((note, index) => { if (note.key !== group.found[index].key) moved.set(note.key, group.found[index].key) })
  }
  const aligned = [...dynamicNotes].map(([key, site]) => moved.has(key) ? [moved.get(key), {...site, site: moved.get(key)}] : [key, site])
  dynamicNotes.clear()
  for (const [key, site] of aligned) dynamicNotes.set(key, site)
}
function literalArray(path, expression) {
  const match = expression.exec(read(path))
  assert(match, 'Missing source domain ' + expression + ' at ' + path)
  return sorted([...match[1].matchAll(/['"]([\w.-]+)['"]/g)].map(([, value]) => value))
}
const windowDenied = literalArray(runtime, /command\[0\] in (\([^)\n]+\))/)
const workshop = 'egg/web/workshop.js'
const dynamicValues = {
  worker: workerKeys,
  settings: settingKeys,
  owner: workerKeys.filter(kind => !windowDenied.includes(kind)),
  stage: literalArray('egg/web/screen-gate.js', /const kinds=(\[[^\n]+\])/),
  delivery: literalArray(worker, /if\(!(\['chat','stop','phone'[^\]]+\])\.includes\(kind\)\)/),
  panelSettings: sorted([...read('egg/web/panels.js').matchAll(/\bset\('(\w+)',/g)].map(([, key]) => key)),
  panel: sorted([...read('egg/web/panels.js').matchAll(/\bsend\('(\w+)'(?:,|\))/g)].map(([, key]) => key)
    .filter(key => workerKeys.includes(key)).concat(['direct', 'task'])),
  panelHttp: sorted(files('egg/web', /\.js$/).filter(path => path !== worker)
    .flatMap(path => [...read(path).matchAll(/\b(?:(?:app\.)?room|r|c)\??\.api\('([\w-]+)'/g)].map(([, key]) => '/api/' + key))
    .concat(['/api/listen', '/api/listening', '/api/blackbox-view'])),
  controlVolumes: literalArray('egg/web/control-app.js', /const volumeKeys=(\[[^\n]+\])/),
  screenVolumes: literalArray('egg/web/screen-app.js', /const volumes=(\[[^\n]+\])/),
  paired: table('egg/web/screen-link.js', 'const dirs={').map(row => row.key).sort(compare),
  pairedRequest: literalArray('egg/web/screen-link.js', /const askTypes=(\[[^\n]+\])/),
  graphicsKeys: table(graphics, 'const fields={').map(row => row.key).concat(['auto', 'detail']).sort(compare),
  graphicsPresets: table(graphics, 'export const steps={').map(row => row.key).sort(compare),
  workshopKeys: table('egg/web/machineKit.js', 'export const settings={').map(row => row.key).sort(compare),
  workshopOps: sorted(['sheet', 'profile', ...['common', 'noActions', 'effects', 'shapeOps', 'assemblyOps', 'transform']
    .flatMap(name => literalArray(workshop, new RegExp('const ' + name + '=(\\[[^\\n]+\\])')))]),
  ...Object.fromEntries(httpTables)
}
for (const type of dynamicValues.stage) {
  if (!messageEntries.has(type)) failures.push('Stage message missing ' + type)
}
for (const key of dynamicValues.panelSettings) {
  if (!allowedOptions.has(key)) failures.push('Panel setting missing ' + key)
}
const valuesAt = site => Array.isArray(site?.values) ? site.values : dynamicValues[site?.values]
coverage('Dynamic message and setting dispatch', dynamic.keys(), key => {
  const site = dynamicNotes.get(key)
  return valuesAt(site)?.length > 0 && typeof site.reason === 'string' && site.reason.length > 0
})
for (const key of dynamicNotes.keys()) if (!dynamic.has(key)) failures.push('Stale dynamic dispatch inventory ' + key)

function catalogEntries() {
  return order.flatMap(group => catalog[group])
}
function counts(entries, key) {
  const totals = new Map()
  for (const entry of entries) {
    const value = entry[key] ?? unknown
    totals.set(value, (totals.get(value) ?? 0) + 1)
  }
  return [...totals].sort(([a], [b]) => compare(a, b)).map(([value, count]) => '- ' + value + ' — ' + count)
}
function unknownFields() {
  const fields = new Map()
  function visit(id, value, key) {
    if (value === unknown) {
      if (!fields.has(key)) fields.set(key, new Set())
      fields.get(key).add(id)
    } else if (Array.isArray(value)) {
      value.forEach(child => visit(id, child, key + '[]'))
    } else if (value && typeof value === 'object') {
      for (const [part, child] of Object.entries(value)) visit(id, child, key ? key + '.' + part : part)
    }
  }
  for (const row of catalogEntries()) visit(row.id, row, '')
  return [...fields].sort(([a], [b]) => compare(a, b)).flatMap(([field, ids]) =>
    ['### ' + field + ' (' + ids.size + ')', '', [...ids].sort(compare).map(id => '`' + id + '`').join(', '), ''])
}
function report() {
  const highRisk = catalog.commands.filter(entry => ['consequential', 'destructive'].includes(entry.risk))
  const writable = catalog.options.filter(entry => entry.route !== 'none').length
  return ['# HUD catalogue coverage', '', 'Generated by `tools/hud/build-catalog.mjs`.', '',
    ...checks.flatMap(({name, covered, total, missing}) => [
      '- **' + name + '** — covered ' + covered + ' of ' + total + '.',
      ...(missing.length ? missing.map(item => '  - Missing `' + item + '`') : ['  - Missing entries: none.'])
    ]), '',
    '## Source places', '', ...Object.entries(placeBuckets).map(([kind, count]) => '- ' + kind + ' — ' + count),
    '- Total — ' + Object.values(placeBuckets).reduce((sum, count) => sum + count, 0), '',
    '## Catalogue totals', '', ...order.map(group => '- ' + group + ' — ' + catalog[group].length),
    '- Options with a declared write route — ' + writable + ' of ' + catalog.options.length,
    '- Source coverage and listed effect probes are static evidence. Effect probes were not executed by this builder.', '',
    '## Categories', '', ...counts(catalogEntries(), 'category'), '',
    '## Routes', '', ...counts([...catalog.options, ...catalog.readouts], 'route'), '',
    '## Risk', '', ...counts([...catalog.options, ...catalog.commands, ...catalog.readouts], 'risk'), '',
    '## Consequential and destructive commands', '', ...highRisk.map(entry => '- `' + entry.id + '` — ' + entry.risk + ' — ' + entry.effect), '',
    '## Dynamic dispatch domains', '', ...[...dynamic.keys()].sort((a, b) => compare(siteName(a), siteName(b)) || compare(a, b)).flatMap(key => {
      const site = dynamicNotes.get(key) // written without the line, so the file does not go stale when a line moves
      return site ? ['- `' + siteName(key) + '` — ' + site.reason, '  - Values: ' + valuesAt(site)?.join(', ')] : []
    }), '',
    '## Unknown fields', '', ...unknownFields()].join('\n') + '\n'
}

const runtimeFields = 'id label category menu_path aliases scope type unit min max step choices default route risk apply permission effect'
const hud = Object.fromEntries(order.slice(0, 3).map(group => [group, catalog[group].map(row => fill({
  ...row, route: row.route ?? (row.message_types?.length === 1 ? 'command:' + row.message_types[0] : 'none')
}, runtimeFields))]))
const pretty = data => JSON.stringify(data, null, 2) + '\n'
const outputs = {
  'docs/hud/catalog.json': pretty(catalog),
  'docs/hud/COVERAGE.md': report(),
  'egg/web/hud/catalog.json': JSON.stringify(hud) + '\n'
}
for (const [path, output] of Object.entries(outputs)) {
  if (!checkOnly) writeFileSync(join(root, path), output)
  else if (!existsSync(join(root, path)) || readFileSync(join(root, path), 'utf8') !== output) failures.push(path + ' is out of date')
}
export const result = {checks, counts: Object.fromEntries(order.map(group => [group, catalog[group].length])),
  settingKeys, failures: sorted(failures)}
for (const check of checks) console.log(check.name + ': covered ' + check.covered + ' of ' + check.total)
if (process.argv.includes('--json')) console.log(JSON.stringify(result))
if (failures.length) {
  for (const failure of sorted(failures)) console.error(failure)
  process.exitCode = 1
}


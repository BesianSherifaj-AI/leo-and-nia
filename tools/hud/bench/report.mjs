import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {conditions} from './make-shots.mjs'

const root = new URL('../../../',import.meta.url)
const software = 'measured, software renderer on the processor'
const fixture = 'measured offline, synthetic fixture'
const hardware = "not measured: needs the owner's graphics card (his yes)"
const missing = why => 'unavailable: '+why
const cell = value => String(value).replaceAll('|','\\|').replace(/\r?\n/g,' ')
const row = fields => '| '+fields.map(cell).join(' | ')+' |'
const number = value => Number.isFinite(value) ? String(Number(value.toFixed(4))) : null
const median = values => {
  const sorted = values.slice().sort((a,b) => a-b), i = (sorted.length-1)/2
  return (sorted[Math.floor(i)]+sorted[Math.ceil(i)])/2
}

const draw = {
  drawsPerSecond:['Scene draws/s'], frameP50Ms:['Frame interval p50 (ms)'], frameP95Ms:['Frame interval p95 (ms)','p95'],
  longestMs:['Longest frame interval (ms)'], droppedFrames:['Intervals above twice median','count'],
  drawCount:['Scene draws (count)'],hiddenSegments:['Hidden-tab segments (count)','count']
}
const tasks = {a:'Roster',b:'Layers',c:'Hide and restore',d:'Speed setting',e:'Studio speed with HUD'}
const metrics = {
  S1:{...draw,anchorMaxPx:['Independent anchor max (CSS px)','anchor'],anchorP50Px:['Independent anchor p50 (CSS px)','anchor'],
    anchorP95Px:['Independent anchor p95 (CSS px)','anchor'],fittedAnchorMaxPx:['Fitted-rig anchor max (CSS px)','anchor'],
    fittedAnchorP50Px:['Fitted-rig anchor p50 (CSS px)','anchor'],fittedAnchorP95Px:['Fitted-rig anchor p95 (CSS px)','anchor'],
    wrongLocks:['Wrong resident locks (count)','provenance'],offPictureLabels:['Behind or outside labels (count)','provenance'],
    wallLabels:['Wall labels (count)','provenance'],unknownAnchors:['Unknown heads (count)','count'],malformedLeaders:['Unmeasurable leaders (count)','count'],
    centralCoveredPx2:['Peak coverage of middle 65% (CSS px²)'],centralCoveredPercent:['Peak coverage of middle 65% (%)','percent'],
    headOverlapFrames:['Zoom draws with head-box overlap (count)','path'],wallTestFrames:['Draws with a blocked head (count)','path'],
    eyeFrames:['Draws with eye camera (count)','path'],
    cameraFramesUnavailable:['Draws missing camera samples (count)','count']},
  S2:{steps:['Race steps (count)'],crossResidentFrames:['Cross-resident frames (count)','provenance'],
    falseFreshOrConsumed:['False fresh or consumed claims (count)','provenance'],worldWrites:['World writes (count)','agency']},
  S3:{steps:['Evidence steps (count)'],inventedSuccesses:['Invented successes (count)','provenance'],
    inventedIntent:['Invented intent (count)','agency'],forcedMovement:['Forced movements (count)','agency'],
    faceGaps:['Missing face samples (count)'],missingParents:['Missing event parents (count)'],
    leaks:['Operator leaks (count)','privacy'],byteMismatches:['Different public or eye byte pairs (count)','privacy'],comparedPairs:['Compared byte pairs (count)']},
  S4:{...Object.fromEntries(Object.entries(tasks).flatMap(([task,name]) => Object.entries({TaskMs:['duration (ms)'],Steps:['steps (count)'],
    FocusLosses:['focus losses (count)','input'],Messages:['world messages (count)'],Writes:['write messages (count)'],
    InputFailures:['input failures (count)','input'],UnexpectedWrites:['unintended messages (count)','agency'],
    WriteCountErrors:['changes with incorrect write count (count)','input'],ConfirmedChanges:['confirmed changes (count)','two']})
    .map(([key,[label,gate]]) => [task+key,[name+' '+label,gate]]))),
    dPreviewWrites:['Dock speed writes before confirmation (count)','input'],
    dConfirmationPresses:['Dock speed separate confirmation presses (count)','two']},
  S5:{...draw,hudFrameP50Ms:['HUD frame hook p50 (ms)'],hudFrameP95Ms:['HUD frame hook p95 (ms)','p95'],
    hudDrawP50Ms:['HUD draw hook p50 (ms)'],hudDrawP95Ms:['HUD draw hook p95 (ms)','p95'],observerNodes:['Final HUD descendant nodes (count)'],
    retainedListeners:['Retained listeners (count)'],heapStartBytes:['Starting JavaScript heap (B)'],heapEndBytes:['Ending JavaScript heap (B)'],
    panelScheduleErrors:['Scheduled actions failed (count)','input']},
  S6:{clippedTexts:['Clipped text nodes (count)','input'],smallestFontPx:['Smallest font (CSS px)'],
    worstContrast:['Worst effective text contrast (ratio)','contrast'],worstBoxColorContrast:['Worst nominal box/color contrast (ratio)'],
    unknownContrasts:['Text nodes without resolved background (count)'],studioOverlaps:['HUD and Studio control intersections (count)','input'],
    maxHeadOverlapPx2:['Largest covered head area (CSS px²)'],correctAnswers:['Evaluator correct answers (count)'],answerTimeMs:['Evaluator response time (ms)']}
}
const offlineControls = {
  applyPresses:['Apply presses (count)'],confirmationPresses:['Confirmation presses (count)'],
  previewWrites:['Writes on initial confirmation prompts (count)','input'],applyMessages:['Apply messages (count)','presses'],retries:['Retries (count)','input'],
  incidentalWrites:['Incidental writes (count)','agency'],readMessages:['Read-only messages (count)'],
  rejectionReadback:['Rejection readbacks (count)','one'],timeoutReadback:['Timeout readbacks (count)','one']
}
const browserScenarios = ['S1','S5','S4','S6']
const reject = new Set(['privacy','agency','provenance','input'])
const gates = {privacy:'Zero privacy leaks', agency:'Zero unintended commands', provenance:'Zero false claims or locks',
  input:'Zero input regressions', p95:'Investigate >10% p95 regression',anchor:'≤2 CSS px sample tolerance and investigate >10% p95 regression',
  contrast:'4.5:1 ordinary text',path:'Expected phase exercised',two:'2 confirmed changes',one:'1 verified readback',presses:'1 write per confirmed apply'}

function files(directory) {
  if (!existsSync(directory)) return []
  return readdirSync(directory,{withFileTypes:true}).sort((a,b) => a.name.localeCompare(b.name)).flatMap(entry => {
    const path = new URL(encodeURIComponent(entry.name)+(entry.isDirectory() ? '/' : ''),directory)
    return entry.isDirectory() ? files(path) : entry.isFile() && entry.name.endsWith('.json') ? [path] : []
  })
}

export function collectRuns(data) {
  if (typeof data === 'string' && /^[\s]*[\[{]/.test(data)) {
    try { return collectRuns(JSON.parse(data)) } catch { return [] }
  }
  if (!data || typeof data !== 'object') return []
  if (browserScenarios.includes(data.scenario) && /^[AB]$/.test(data.variant) && data.page && data.metrics) return [data]
  return Object.values(data).flatMap(collectRuns)
}

const signatures = {
  build:r => r.build, viewport:r => [r.page.width,r.page.height,r.page.dpr], processorRuntime:r => r.page.runtime,
  quality:r => r.page.quality, residents:r => r.page.agentCount, dataset:r => r.page.dataset,
  camera:r => r.page.camera, firstState:r => r.page.stateStart, measuredState:r => r.page.stateMeasuredStart
}
function comparability(a,b) {
  if (!a || !b) return 'paired variant missing'
  if (a.samples?.incomplete || b.samples?.incomplete) return 'incomplete run'
  const unequal = [], unknown = []
  for (const [key,get] of Object.entries(signatures)) {
    const x = get(a), y = get(b)
    if (x == null || y == null || (Array.isArray(x) && x.some(v => v == null)) || (Array.isArray(y) && y.some(v => v == null))) unknown.push(key)
    else if (JSON.stringify(x) !== JSON.stringify(y)) unequal.push(key)
  }
  return unequal.length ? 'mismatched '+unequal.join(', ') : unknown.length ? 'unverified '+unknown.join(', ') : ''
}

function verdict({a,b,kind,key,relative,offline,context,problem}) {
  if (!Number.isFinite(b)) return 'defer — missing candidate measurement'
  if (reject.has(kind) && b > 0 && (!Number.isFinite(a) || b > a)) return 'reject — '+kind+' gate failed'
  if (kind === 'anchor' && b > 2) return 'reject — anchor tolerance exceeded'
  if (kind === 'contrast' && b < 4.5) return 'reject — text contrast below 4.5:1'
  if (kind === 'path' && b === 0) return 'defer — camera phase not demonstrated'
  if ((kind === 'one' && b !== 1) || (kind === 'two' && b !== 2) || (kind === 'presses' && b !== context.confirmationPresses)) return 'reject — input gate failed'
  if (problem) return 'defer — '+problem
  if ((kind === 'p95' || kind === 'anchor' && key.includes('P95')) && relative > 10) return 'investigate — p95 regression above 10%'
  if (reject.has(kind) || ['contrast','anchor','two','one','presses','path'].includes(kind)) return 'passes this gate'
  if (!Number.isFinite(a) && !offline) return 'defer — baseline unavailable'
  return 'recorded — no adoption decision from this metric alone'
}

function reason(record,key,variant,offline) {
  if (!record) return offline ? 'offline fixture result missing' : 'lead has not supplied this software-renderer run'
  if (record.samples?.incomplete) return record.notes?.find(note => note.startsWith('Run incomplete')) ?? 'run incomplete'
  if (offline && variant === 'A') return 'fixture exercises the HUD-only behavior in B'
  if (key === 'retainedListeners') return 'browser cannot enumerate retained listeners'
  if (key.startsWith('heap')) return 'Chromium heap counter was not exposed'
  if (['correctAnswers','answerTimeMs'].includes(key)) return 'no evaluator responses collected'
  if (key === 'worstContrast') return 'no visible text with determinate effective CSS background'
  if (key === 'worstBoxColorContrast') return 'no visible text with a CSS box color'
  if (/^(hud|anchor|fitted|smallestFont|wrongLocks|wallLabels|offPictureLabels)/.test(key) && variant === 'A') return 'HUD switched off'
  if (/^[abc][A-Z]/.test(key) && variant === 'A') return 'HUD-only task'
  if (/^e[A-Z]/.test(key) && variant === 'A') return 'same Studio route already recorded in task d'
  if (/^[abc]ConfirmedChanges|^[abc]WriteCountErrors/.test(key)) return 'task does not apply a setting'
  return record.notes?.find(note => /unavailable|did not/.test(note)) ?? 'counter unavailable in this run'
}

function resultRow({scenario,tag,key,definition,ra,rb,kind:source,problem='',summary}) {
  const [label,gate] = definition, offline = source === fixture
  const a = summary?.a ?? ra?.metrics?.[key], b = summary?.b ?? rb?.metrics?.[key]
  const delta = summary?.delta ?? (Number.isFinite(a) && Number.isFinite(b) ? b-a : null)
  const relative = summary?.relative ?? (delta !== null && a > 0 ? 100*delta/a : null)
  const why = variant => source === hardware ? 'owner-approved hardware run pending' : reason(variant === 'A' ? ra : rb,key,variant,offline)
  return row([scenario+' / '+tag,'HUD off → HUD on',label,number(a) ?? missing(why('A')),number(b) ?? missing(why('B')),
    number(delta) === null ? missing('both measurements are required') : `${number(delta)}${gate === 'percent' ? ' pp' : ''}`,
    number(relative) === null ? missing(delta === null ? 'both measurements are required' : 'baseline must be positive') : number(relative)+'%',
    gates[gate] ?? 'Record',source+' · '+(source === hardware ? 'defer — owner approval and hardware run pending' :
      verdict({a,b,kind:gate,key,relative,offline,context:rb?.metrics,problem}))])
}

function groupedRuns(runs,scenario,condition) {
  const group = new Map()
  for (const run of runs.filter(r => r.scenario === scenario && (r.condition ?? 'desktop') === condition)) {
    const id = String(run.pair ?? run.run), pair = group.get(id) ?? {id,A:[],B:[]}
    pair[run.variant].push(run)
    group.set(id,pair)
  }
  if (!group.size) return [{tag:'pending',problem:'paired software-renderer run pending'}]
  return [...group.values()].flatMap(({id,A,B}) => {
    if (A.length > 1 || B.length > 1) return [...A,...B].map(run => ({[run.variant]:run,
      tag:`pair ${id}, duplicate ${run.variant} #${run.run}`,problem:'duplicate pair ID — assign a unique ID to each repeat'}))
    return [{A:A[0],B:B[0],tag:`pair ${id}, A #${A[0]?.run ?? 'pending'}, B #${B[0]?.run ?? 'pending'}`,problem:comparability(A[0],B[0])}]
  })
}

export function renderReport(template,runs,offline,issues = []) {
  const [front,rest] = template.split('| Scenario / run |')
  const header = front.split('<!-- benchmark results -->',1)[0]
    .split('The worksheet text above defines the acceptance protocol.',1)[0]
  const decision = rest.slice(rest.indexOf('**Decision rule.**'),rest.indexOf('| Option IDs |')).trim()
  const statements = ['The worksheet text above defines the acceptance protocol. The results below are evidence from this checkout.',
    'The browser run card declares the software renderer on the processor. Check the lead’s launch configuration for SwiftShader, the processor cap and the actual host. Comparisons with missing or unequal input cards are descriptive and cannot support adoption.',
    'The 200% case uses the requested CSS viewport and DPR. It represents 200% zoom geometry; the picture tool has no browser-zoom step. Each condition has its own rows. Percentage deltas use percentage points.']
  const protocol = header.trimEnd().replace('(skills/leo-nia-spatial-hud/references/review.md)','(../../.day0/brief/skill/references/review.md)')
  const lines = [protocol,'','<!-- benchmark results -->','',...statements.flatMap(s => [s,'']),
    '| Scenario / run | Option | Metric / unit | A baseline | B candidate | Delta | Relative change | Gate | Evidence / verdict |',
    '|---|---|---|---|---|---|---|---|---|']
  for (const scenario of ['S2','S3','S4']) {
    const files = offline.filter(record => record.scenario === scenario)
    for (const file of files.length ? files : [null]) for (const [key,definition] of Object.entries(scenario === 'S4' ? offlineControls : metrics[scenario])) {
      lines.push(resultRow({scenario,tag:files.length > 1 ? 'offline fixture · '+file.name : 'offline fixture',
        key,definition,ra:file && {...file,metrics:file.baseline},rb:file,kind:fixture}))
    }
  }
  for (const [condition,{label}] of Object.entries(conditions)) for (const scenario of browserScenarios) {
    const pairs = groupedRuns(runs,scenario,condition)
    for (const [key,definition] of Object.entries(metrics[scenario])) {
      for (const pair of pairs) lines.push(resultRow({scenario,tag:label+' · '+pair.tag,
        key,definition,ra:pair.A,rb:pair.B,problem:pair.problem,kind:software}))
      const paired = pairs.filter(p => !p.problem && Number.isFinite(p.A?.metrics[key]) && Number.isFinite(p.B?.metrics[key]))
      if (paired.length < 3) continue
      const a = paired.map(p => p.A.metrics[key]), b = paired.map(p => p.B.metrics[key]), delta = b.map((v,i) => v-a[i])
      const relatives = delta.flatMap((d,i) => a[i] > 0 ? 100*d/a[i] : [])
      lines.push(resultRow({scenario,tag:`${label} · median of ${paired.length} matched pairs`,key,definition,kind:software,
        summary:{a:median(a),b:median(b),delta:median(delta),relative:relatives.length ? median(relatives) : null}}))
    }
  }
  for (const scenario of browserScenarios) for (const [key,definition] of Object.entries(metrics[scenario])) lines.push(resultRow({scenario,
    tag:"owner's graphics card (needs his yes)",key,definition,kind:hardware}))

  const rejected = lines.some(line => line.includes(' · reject — ')), investigate = lines.some(line => line.includes(' · investigate — '))
  lines.push('',decision,'','| Option IDs | Adopt / defer / reject | Benefit and cost evidence | Missing dependency or rollback |',
    '|---|---|---|---|',row(['Studio spatial HUD',rejected ? 'reject' : investigate ? 'defer — investigate' : 'defer',
      runs.length ? 'See per-run gates and offline fixture results above.' : 'Offline fixture results only; browser timings and readability are pending.',
      'Use matched isolated runs, then repeat all scenarios for adoption. Roll back with the Studio HUD toggle.']))
  lines.push('','## Evidence details','','### Offline fixtures','')
  for (const file of offline) {
    lines.push(`- ${file.scenario} [${file.name}](bench/offline/${file.name}) · ${fixture}. ${(file.notes ?? []).join(' ')}`)
    if (file.scenario === 'S3') for (const pair of file.samples?.pairs ?? []) lines.push(`  - ${pair.feed} · ${pair.packets} byte pairs, ${pair.byteMismatches} mismatches.`)
  }
  lines.push('','### Browser run cards','')
  if (!runs.length) lines.push('- '+missing('no software-renderer result files supplied'))
  for (const run of runs) {
    lines.push(`- **${run.scenario} ${run.variant} #${run.run}, ${run.condition ?? 'desktop'}** · ${software} · ${run.started ?? missing('start timestamp')} to ${run.ended ?? missing('end timestamp')} · ${run.name}`,
      `  - Build ${run.build ?? missing('HUD version')}. Run card · ${JSON.stringify(run.page)}`)
    for (const note of run.notes ?? []) lines.push('  - '+note)
    const still = run.samples?.readability
    if (still) {
      for (const item of still.clipped ?? []) lines.push(`  - Clipped text · ${JSON.stringify(item.text)} · ${item.reasons.join(', ')}`)
      for (const item of still.collisions ?? []) lines.push(`  - Control overlap · ${item.hud} / ${item.studio} · ${number(item.px2)} CSS px²`)
      for (const item of still.worstFive ?? []) lines.push(`  - Effective contrast · ${JSON.stringify(item.text)} · ${number(item.ratio)}:1`)
    }
  }
  if (issues.length) lines.push('','### Unreadable or unrecognized evidence','',...issues.map(issue => '- '+issue))
  return lines.join('\n')+'\n'
}

export function writeReport(base = root) {
  const bench = new URL('docs/hud/bench/',base)
  const template = readFileSync(new URL('docs/hud/BENCHMARK.md',base),'utf8').replaceAll('\r\n','\n')
  const issues = [], read = (folder,extract) => files(new URL(folder+'/',bench)).flatMap(file => {
    const name = decodeURIComponent(file.pathname.split('/').at(-1))
    try {
      const evidence = extract(JSON.parse(readFileSync(file,'utf8')))
      if (evidence.length) return evidence.map(item => ({...item,name}))
      issues.push(`${folder}/${name} contains no recognized result.`)
    } catch (error) { issues.push(`${folder}/${name} could not be read · ${error.message}`) }
    return []
  })
  const runs = read('runs',collectRuns), offline = read('offline',record => record?.evidence === fixture ? [record] : [])
  mkdirSync(new URL('docs/hud/',base),{recursive:true})
  writeFileSync(new URL('docs/hud/BENCHMARK.md',base),renderReport(template,runs,offline,issues))
  return {runs:runs.length,offline:offline.length,issues}
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) console.log(writeReport())

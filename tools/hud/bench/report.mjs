import {existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {conditions} from './make-shots.mjs'

const root = new URL('../../../',import.meta.url)
const browser = 'browser'
const fixture = 'measured offline, synthetic fixture'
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
  labelPlacements:['Viewer pictures placing labels (count)'], labelRaycasts:['Mesh raycasts for labels (count)'],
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
  S2:{steps:['Race steps (count)'],crossResidentFrames:['Cross-resident frames (count)','noEye'],
    falseFreshOrConsumed:['False fresh or consumed claims (count)','noEye'],worldWrites:['World writes (count)','agency']},
  S3:{steps:['Evidence steps (count)'],inventedSuccesses:['Invented successes (count)','provenance'],
    inventedIntent:['Invented intent (count)','agency'],forcedMovement:['Forced movements (count)','agency'],
    faceGaps:['Missing face samples (count)'],missingParents:['Missing event parents (count)'],
    studioOperatorLeaks:['Selection or search markers in Studio fixture settings packets (count)','privacy'],studioPackets:['Studio fixture settings packets inspected (count)'],
    leaks:['Operator markers in synthetic worker output (count)','determinism'],byteMismatches:['Different synthetic worker byte pairs (count)','determinism'],comparedPairs:['Compared byte pairs (count)']},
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
  build:r => r.build, phase:r => r.phase, duration:r => r.duration, warmup:r => r.warmup,
  renderer:r => r.page.renderer, pacing:r => r.page.frameCap, viewport:r => [r.page.width,r.page.height,r.page.dpr], processorRuntime:r => r.page.runtime,
  quality:r => r.page.quality, residents:r => r.page.agentCount, dataset:r => r.page.dataset,
  camera:r => {const {midpoint,...camera} = r.page.camera ?? {}; return r.page.camera && camera}
}
function timing(run) {
  const draws = run.samples?.draws
  if (!Array.isArray(draws) || draws.length < 21 || !Number.isFinite(run.duration) || run.duration <= 0 ||
    !Number.isInteger(run.samples.hiddenSegments) || run.samples.hiddenSegments !== 0 ||
    draws.some((draw,i) => !Array.isArray(draw) || draw.length !== 2 || !Number.isFinite(draw[0]) ||
      !Number.isInteger(draw[1]) || draw[1] !== draws[0][1] || (i && draw[0] <= draws[i-1][0]))) return null
  const span = draws.at(-1)[0]-draws[0][0]
  if (span > run.duration || span < run.duration*.9) return null
  const intervals = draws.slice(1).map(([at],i) => at-draws[i][0]).sort((a,b) => a-b)
  const percentile = q => {
    const i = q*(intervals.length-1), low = Math.floor(i)
    return intervals[low]+(intervals[Math.ceil(i)]-intervals[low])*(i-low)
  }
  const frameP50Ms = percentile(.5)
  return {labelPlacements:run.samples.labelWork?.placements,labelRaycasts:run.samples.labelWork?.raycasts,drawCount:draws.length, drawsPerSecond:1000*intervals.length/span, frameP50Ms, frameP95Ms:percentile(.95),
    longestMs:intervals.at(-1), droppedFrames:intervals.filter(n => n > 2*frameP50Ms).length, hiddenSegments:0}
}

const maxSample = values => values.reduce((max,n) => Number.isFinite(n) && (max === null || n > max) ? n : max,null)
function percentile(values, fraction) {
  const sorted = values.filter(Number.isFinite).slice().sort((a,b) => a-b)
  if (!sorted.length) return null
  const at = fraction*(sorted.length-1), lo = Math.floor(at)
  return sorted[lo]+(sorted[Math.ceil(at)]-sorted[lo])*(at-lo)
}
function speedEvidence(tasks, variant) {
  const ids = variant === 'A' ? ['d'] : ['a','b','c','d','e'], result = {}
  if (tasks.length !== ids.length || tasks.some((task,i) => task?.id?.split('.')[0] !== ids[i] ||
      !task.messages || !Object.values(task.messages).every(n => Number.isSafeInteger(n) && n >= 0))) return null
  const writes = messages => (messages['settings.apply'] ?? 0)+(messages.setting ?? 0)
  for (const [i,task] of tasks.entries()) {
    const id = ids[i], speed = ['d','e'].includes(id)
    const messages = Object.values(task.messages).reduce((sum,n) => sum+n,0)
    const changes = Array.isArray(task.result) ? task.result : []
    if (changes.some(change => !change?.messages || !Object.values(change.messages).every(n => Number.isSafeInteger(n) && n >= 0))) return null
    Object.assign(result,{[id+'TaskMs']:task.ms,[id+'Steps']:task.steps,[id+'FocusLosses']:task.focusLosses,
      [id+'Messages']:messages,[id+'Writes']:writes(task.messages),[id+'InputFailures']:Number(Boolean(task.error)),
      [id+'UnexpectedWrites']:speed ? Math.max(0,writes(task.messages)-2) : messages,
      [id+'WriteCountErrors']:speed ? Math.abs(2-changes.length)+changes.filter(change => writes(change.messages) !== 1).length : null,
      [id+'ConfirmedChanges']:speed ? changes.filter(change => Number.isFinite(change.requested) && change.readback === change.requested).length : null})
    if (id === 'd' && variant === 'B' && changes.length === 2) {
      for (const [key,field] of [['dPreviewWrites','previewWrites'],['dConfirmationPresses','confirmationPresses']]) {
        result[key] = changes.every(change => Number.isSafeInteger(change[field]) && change[field] >= 0) ?
          changes.reduce((sum,change) => sum+change[field],0) : null
      }
    }
  }
  return result
}
const measured = new WeakMap()
function measurement(run) {
  if (!run) return null
  if (!measured.has(run)) measured.set(run, readMeasurement(run))
  return measured.get(run)
}
function readMeasurement(run) {
  if (run.samples?.incomplete) return null
  if (run.variant === 'B' && ['S1','S5'].includes(run.scenario) &&
    (!Number.isSafeInteger(run.samples?.labelWork?.placements) || run.samples.labelWork.placements <= 0 ||
      !Number.isSafeInteger(run.samples?.labelWork?.raycasts) || run.samples.labelWork.raycasts < 0)) return null
  if (run.phase === 'timing' && ['S1','S5'].includes(run.scenario)) return timing(run)
  if (run.phase !== 'evidence') return null
  const {samples,scenario,variant} = run
  if (scenario === 'S1' && timing(run) && Array.isArray(samples.camera) && samples.camera.length === samples.draws.length) {
    const frames = samples.camera.filter(Boolean), result = {cameraFramesUnavailable:samples.camera.length-frames.length}
    if (!frames.length || frames.some(frame => !Array.isArray(frame.errors) || !Array.isArray(frame.fittedErrors))) return null
    for (const [prefix,field] of [['anchor','errors'],['fittedAnchor','fittedErrors']]) {
      const values = frames.flatMap(row => row[field])
      Object.assign(result,{[prefix+'MaxPx']:maxSample(values),[prefix+'P50Px']:percentile(values,.5),[prefix+'P95Px']:percentile(values,.95)})
    }
    for (const [key,field] of Object.entries({wrongLocks:'wrong',offPictureLabels:'outside',wallLabels:'blocked',unknownAnchors:'unknown',malformedLeaders:'malformed'})) {
      result[key] = variant === 'B' && frames.every(row => Number.isSafeInteger(row[field]) && row[field] >= 0) ?
        frames.reduce((sum,row) => sum+row[field],0) : null
    }
    return {...result,centralCoveredPx2:maxSample(frames.map(s => s.covered)),centralCoveredPercent:maxSample(frames.map(s => s.percent)),
      headOverlapFrames:frames.filter(s => s.at >= 10000 && s.at < 20000 && s.headsOverlap > 0).length,
      wallTestFrames:frames.filter(s => s.blockedHeads > 0).length,eyeFrames:frames.filter(s => s.eye === true).length}
  }
  if (scenario === 'S5' && Array.isArray(samples?.panelSchedule) && samples.panelSchedule.length) {
    const result = {panelScheduleErrors:samples.panelSchedule.filter(row => row?.error).length,
      observerNodes:samples.observerNodes,heapStartBytes:samples.heapStart,heapEndBytes:samples.heapEnd}
    for (const [name,values] of [['hudFrame',samples.hud?.frame],['hudDraw',samples.hud?.draw]]) if (Array.isArray(values) && samples.hud?.[name === 'hudFrame' ? 'frameTotal' : 'drawTotal'] === values.length && values.length >= 20) {
      result[name+'P50Ms'] = percentile(values,.5)
      result[name+'P95Ms'] = percentile(values,.95)
    }
    return result
  }
  if (scenario === 'S4' && Array.isArray(samples?.tasks) && samples.speedAfter?.verified &&
    samples.speedAfter.speed === samples.speedBefore?.speed) return speedEvidence(samples.tasks,variant)
  const still = samples?.readability
  if (scenario === 'S6' && ['clipped','collisions','palette','worstFive','worstFiveBoxColors'].every(key => Array.isArray(still?.[key]))) {
    return {clippedTexts:still.clipped.length,studioOverlaps:still.collisions.length,smallestFontPx:still.minFont,
      worstContrast:still.worstFive[0]?.ratio,worstBoxColorContrast:still.worstFiveBoxColors[0]?.boxRatio,
      unknownContrasts:still.palette.filter(row => row.ratio === null).length,
      maxHeadOverlapPx2:maxSample((still.headOverlap ?? []).map(row => row.area))}
  }
  return null
}

const near = (a,b,tolerance) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a-b) <= tolerance+1e-9
export function matchingState(a,b) {
  if (typeof a?.paused !== 'boolean' || a.paused !== b?.paused ||
      !near(a.speed,b.speed,0) || !near(a.hour,b.hour,.25) ||
      typeof a.weather !== 'string' || a.weather !== b.weather || a.lights == null || a.lights !== b.lights ||
      !Array.isArray(a.residents) || !Array.isArray(b.residents) || a.residents.length !== b.residents.length) return false
  return a.residents.every((person,i) => person.name === b.residents[i].name &&
    ['x','y','z'].every(axis => near(person[axis],b.residents[i][axis],.25)))
}

function comparability(a,b) {
  if (!a && !b) return 'both runs missing'
  if (!a || !b) return 'paired variant missing'
  if (!measurement(a) || !measurement(b)) return 'incomplete raw samples'
  const unequal = [], unknown = []
  for (const [key,get] of Object.entries(signatures)) {
    const x = get(a), y = get(b)
    if (x == null || y == null || (Array.isArray(x) && x.some(v => v == null)) || (Array.isArray(y) && y.some(v => v == null))) unknown.push(key)
    else if (JSON.stringify(x) !== JSON.stringify(y)) unequal.push(key)
  }
  for (const key of ['stateStart','stateMeasuredStart']) if (!matchingState(a.page[key],b.page[key])) unequal.push(key)
  if (a.page.initialSurfaces?.length !== 0 || !Array.isArray(b.page.initialSurfaces) ||
      (['S1','S5'].includes(b.scenario) && !b.page.initialSurfaces.includes('labels'))) unequal.push('HUD layers')
  if (a.phase === 'timing' && !near(measurement(a).drawCount,measurement(b).drawCount,
    Math.ceil(Math.max(measurement(a).drawCount,measurement(b).drawCount)*.25))) unequal.push('draw count')
  return unequal.length ? 'mismatched '+unequal.join(', ') : unknown.length ? 'unverified '+unknown.join(', ') : ''
}

function verdict({a,b,kind,key,relative,offline,context,problem}) {
  if (kind === 'noEye') return 'not applicable — no HUD eye-frame channel'
  if (kind === 'determinism') return 'worker determinism check'
  if (problem) return 'defer — '+problem
  if (!Number.isFinite(b)) return 'defer — missing candidate measurement'
  if (reject.has(kind) && b > 0) return 'reject — '+kind+' gate failed'
  if (kind === 'anchor' && b > 2) return 'reject — anchor tolerance exceeded'
  if (kind === 'contrast' && b < 4.5) return 'reject — text contrast below 4.5:1'
  if (kind === 'path' && b === 0) return 'defer — camera phase not demonstrated'
  if ((kind === 'one' && b !== 1) || (kind === 'two' && b !== 2) || (kind === 'presses' && b !== context.confirmationPresses)) return 'reject — input gate failed'
  if ((kind === 'p95' || kind === 'anchor' && key.includes('P95')) && relative > 10) return 'investigate — p95 regression above 10%'
  if (reject.has(kind) || ['contrast','anchor','two','one','presses','path'].includes(kind)) return 'passes this gate'
  if (!Number.isFinite(a) && !offline) return 'defer — baseline unavailable'
  return 'recorded — no adoption decision from this metric alone'
}

function reason(record,key,variant,offline) {
  if (!record) return offline ? 'offline fixture result missing' : 'run missing'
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
  const evidenceSource = source !== browser ? source : summary ? 'Matched WebGL renderer: '+summary.renderer :
    rb || ra ? 'WebGL renderer: '+((rb ?? ra).page.renderer ?? 'unavailable') : 'not measured'
  const a = summary?.a ?? (offline ? ra?.metrics : measurement(ra))?.[key]
  const b = summary?.b ?? (offline ? rb?.metrics : measurement(rb))?.[key]
  const delta = summary?.delta ?? (!problem && Number.isFinite(a) && Number.isFinite(b) ? b-a : null)
  const relative = summary?.relative ?? (delta !== null && a > 0 ? 100*delta/a : null)
  const why = variant => reason(variant === 'A' ? ra : rb,key,variant,offline)
  return row([scenario+' / '+tag,'HUD off → HUD on',label,number(a) ?? missing(why('A')),number(b) ?? missing(why('B')),
    number(delta) === null ? missing('both measurements are required') : `${number(delta)}${gate === 'percent' ? ' pp' : ''}`,
    number(relative) === null ? missing(delta === null ? 'both measurements are required' : 'baseline must be positive') : number(relative)+'%',
    gates[gate] ?? 'Record',evidenceSource+' · '+verdict({a,b,kind:gate,key,relative,offline,context:rb?.metrics,problem})])
}

function groupedRuns(runs,scenario,condition) {
  const group = new Map()
  for (const run of runs.filter(r => r.scenario === scenario && (r.condition ?? 'desktop') === condition)) {
    const id = (run.phase ?? 'unknown')+' '+String(run.pair ?? run.run), pair = group.get(id) ?? {id,A:[],B:[]}
    pair[run.variant].push(run)
    group.set(id,pair)
  }
  if (!group.size) return [{tag:'pending',problem:'both runs missing'}]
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
    'Each browser run card records the reported WebGL renderer and Studio frame pacing. Comparisons with missing or unequal input cards cannot support adoption.',
    'Load the same isolated save or replay before each run. Compare paused state, speed, weather and lights exactly, and world hour and resident coordinates within 0.25 units. Timing needs at least 20 intervals, both label scenarios need candidate placements, and draw counts must be within 25%.',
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
    const byRenderer = new Map()
    for (const pair of pairs.filter(p => !p.problem)) {
      const renderer = pair.A.page.renderer
      if (!byRenderer.has(renderer)) byRenderer.set(renderer,[])
      byRenderer.get(renderer).push(pair)
    }
    for (const [key,definition] of Object.entries(metrics[scenario])) {
      for (const pair of pairs) lines.push(resultRow({scenario,tag:label+' · '+pair.tag,
        key,definition,ra:pair.A,rb:pair.B,problem:pair.problem,kind:browser}))
      for (const [renderer,group] of byRenderer) {
        const paired = group.map(p => [measurement(p.A)[key],measurement(p.B)[key]]).filter(pair => pair.every(Number.isFinite))
        if (paired.length < 3) continue
        const a = paired.map(p => p[0]), b = paired.map(p => p[1]), delta = b.map((v,i) => v-a[i])
        const relatives = delta.flatMap((d,i) => a[i] > 0 ? 100*d/a[i] : [])
        lines.push(resultRow({scenario,tag:`${label} · median of ${paired.length} matched pairs`,key,definition,kind:browser,
          summary:{renderer,a:median(a),b:median(b),delta:median(delta),relative:relatives.length ? median(relatives) : null}}))
      }
    }
  }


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
  if (!runs.length) lines.push('- '+missing('no browser result files supplied'))
  for (const run of runs) {
    lines.push(`- **${run.scenario} ${run.variant} #${run.run}, ${run.condition ?? 'desktop'}** · ${run.page.renderer ?? missing('renderer')} · ${run.started ?? missing('start timestamp')} to ${run.ended ?? missing('end timestamp')} · ${run.name}`,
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

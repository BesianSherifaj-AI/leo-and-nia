import {msg} from '../lang.js'
import {jointLimits} from '../joints.js'
import publicSchema from '../public-schema.js'

export const ageSince = (now, at) => Number.isFinite(at) && Number.isFinite(now) && at <= now ? now - at : null
export const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
export const residentId = value => record(value) && typeof value.residentId === 'string' && value.residentId.trim() ? value.residentId : null
export const invalid = Symbol('invalid reading')
export const unmatched = Symbol('identity not matched')
const absent = value => value === null || value === undefined
const checked = (value, valid) => absent(value) ? null : valid(value) ? value : invalid
const count = value => Number.isFinite(value) && value >= 0
const flag = value => checked(value, n => typeof n === 'boolean')
const word = value => typeof value === 'string' && value.trim().length > 0
const code = value => typeof value === 'string' && /^[a-z][a-z\w-]{0,39}$/i.test(value)
const worldAt = value => checked(value, count)
const score = value => value === undefined ? null : count(value) && value <= 100 ? value : invalid
const point = v => [v?.x, v?.y, v?.z].every(Number.isFinite) ? [v.x, v.y, v.z] : null
const statuses = new Set(['waiting', 'active', 'thinking', 'doing', 'done', 'said', 'failed', 'paused', 'stopped'])
const kinds = new Set(['draw','build','site','invent','football','task','outside','music','dance','hoops','game','garden',
  'talk','highfive','computer','cook','stargaze','gallery','write','snack','nap','lights','stretch','emote','wander','rest','watch'])
const publicLabels = new Set(publicSchema.scene.minds['*'].label.slice(1).split('|'))
const outcomeEvents = {
  gallery: () => msg('Gallery updated'), world: () => msg('Build recorded'), fun: () => msg('Interaction recorded'),
  garden: () => msg('Garden work recorded'), score: () => msg('Score recorded'), game: () => msg('Round finished'),
  lights: () => msg('Lights changed'), weather: () => msg('Weather changed')
}

// A dispatch/long-thought marker is evidence of processing.
export function processing(mind) {
  if (!Object.hasOwn(mind || {}, 'thinking')) return null
  if (mind.thinking === null || mind.thinking === false) return false
  return word(mind.thinking) ? true : invalid
}

export function usableBody(body) {
  return record(body) && (body.away === undefined || body.away === false) && point(body) !== null
}

function secret(value, visited = new Set()) {
  if (value === null || typeof value !== 'object' || visited.has(value)) return false
  if (value.secret) return true
  visited.add(value)
  return Object.values(value).some(child => secret(child, visited))
}

export const publicActivityLabel = mind => publicLabels.has(mind?.label) && !secret(mind) ? mind.label : ''

function activity(value) {
  if (absent(value)) return null
  return record(value) ? checked(value.kind, kind => kinds.has(kind)) : invalid
}

function held(value) {
  if (value === undefined) return null
  if (value === null || value === false || value === '') return false
  return word(value) ? value : invalid
}

function request(tasks) {
  if (absent(tasks)) return null
  if (!Array.isArray(tasks)) return invalid
  let latest = null
  for (const row of tasks) {
    if (secret(row)) continue
    if (!record(row)) return invalid
    const status = row.state ?? row.status, listed = worldAt(row.at)
    if (!statuses.has(status) || listed === invalid || ![undefined, false, true].includes(row.must)) return invalid
    if (!latest || (listed ?? -Infinity) >= (latest.listed ?? -Infinity)) latest = {status, listed, order: row.must === true}
  }
  return latest
}

function angles(value) {
  if (absent(value)) return null
  if (!record(value)) return invalid
  const entries = Object.entries(value)
  for (const [key, angle] of entries) {
    if (!Object.hasOwn(jointLimits, key) || !Number.isFinite(angle)) return invalid
    const [min, max] = jointLimits[key]
    if (angle < min || angle > max) return invalid
  }
  return entries.length ? entries : null
}

function pose(achieved, goal) {
  const actual = point(achieved), target = point(goal)
  if (!absent(achieved) && !actual || !absent(goal) && !target) return invalid
  return actual && (target ? {actual, target} : {actual})
}

// The caller binds these inputs to one resident and one connection/session.
export function residentSignals({body, mind, owner, event, history, scope = {}} = {}) {
  const signals = []
  function add(id, label, type, source, read, matched = true, context) {
    let value, at
    try {
      if (context) ({label,source} = context())
      value = matched ? read() : unmatched
      if (id === 'doing' && typeof value === 'string') {
        at = worldAt(mind.doing.at)
        if (at === invalid) value = invalid
      }
    }
    catch { value = invalid }
    const kind = value === invalid ? 'invalid' : value === unmatched ? 'unmatched' : absent(value) ? 'not-measured' : 'observed'
    signals.push({id, label, type, source, kind, value: kind === 'observed' ? value : null, at: typeof at === 'number' ? at : null})
  }
  const b = 'room.s.people[n]', m = 'room.s.minds[n]', o = 'room.h.minds[n]'
  const bodyRow = (id, label, type, path, read) =>
    add(id,label,type,b+path,() => absent(body) ? null : record(body) ? read(body) : invalid,scope.body !== false)
  const privateRow = (id,label,type,path,read) =>
    add(id,label,type,o+path,() => absent(owner) ? null : record(owner) ? read(owner) : invalid,scope.owner !== false)

  bodyRow('state',msg('State'),'state','.{away,asleep}',p => {
    const {away,asleep} = p
    if ([away,asleep].some(v => v !== undefined && typeof v !== 'boolean')) return invalid
    return away ? 'away' : asleep ? 'asleep' : 'present'
  })
  bodyRow('face',msg('Engine face state'),'face','.{face,blink}',p => {
    if (p.face === undefined && p.blink === undefined) return null
    if (p.face !== undefined && !record(p.face) || p.blink !== undefined && typeof p.blink !== 'boolean') return invalid
    return {blink:p.blink ?? p.face?.blink ?? null, lids:record(p.face?.lids), gaze:record(p.face?.gaze)}
  })
  bodyRow('position',msg('World position'),'point','.{x,y,z}',p =>
    point(p) ?? (['x','y','z'].some(k => Object.hasOwn(p,k)) ? invalid : null))
  bodyRow('speaking',msg('Speaking flag'),'boolean','.speaking',p =>
    Object.hasOwn(p,'speaking') && p.speaking === null ? invalid : flag(p.speaking))
  add('pending',msg('Resident processing'),'boolean',m+'.thinking',() => processing(mind))
  add('doing',msg('Activity kind'),'code',m+'.doing.{kind,at}',() => secret(mind) ? null : activity(mind?.doing))
  add('recent',msg('Latest logged activity'),'code',m+'.recent[].kind',() => secret(mind) ? null :
    absent(mind?.recent) ? null : Array.isArray(mind.recent) ? activity(mind.recent.at(-1)) : invalid)

  for (const [key,label] of [['energy',msg('Energy')],['focus',msg('Focus')],['fun',msg('Fun')],
    ['social',msg('Social')],['create',msg('Creativity')]]) {
    let mood, useOwner
    add(key,label,'score',m+'.mood.'+key,() => {
      if (useOwner && scope.owner === false) return unmatched
      return mood === undefined ? null : record(mood) ? score(mood[key]) : invalid
    },true,() => {
      const observed = mind?.mood
      useOwner = observed === undefined || record(observed) && !Object.hasOwn(observed,key)
      mood = useOwner ? owner?.mood : observed
      return {label,source:(useOwner && (owner || scope.owner === false) ? o : m)+'.mood.'+key}
    })
  }
  bodyRow('rightHeld',msg('Right hand held item'),'held','.held',p => held(p.held))
  let supporting, rightHeld
  const leftHeld = msg('Left hand held item')
  add('leftHeld',leftHeld,'held',b+'.heldLeft',() => {
    if (absent(body)) return null
    if (!record(body) || !absent(body.brace) && ![false,'','left','right'].includes(body.brace) ||
        body.brace === 'left' && rightHeld === invalid) return invalid
    return supporting ? rightHeld : held(body.heldLeft)
  },scope.body !== false, () => {
    rightHeld = body?.brace === 'left' ? held(body.held) : null
    supporting = typeof rightHeld === 'string'
    return {label:supporting ? msg('Left hand supporting') : leftHeld,source:b+(supporting ? '.{brace,held}' : '.heldLeft')}
  })
  for (const [side,hand,labels] of [
    ['right','hand',[msg('Right palm'),msg('Right elbow'),msg('Right foot'),msg('Right knee')]],
    ['left','left',[msg('Left palm'),msg('Left elbow'),msg('Left foot'),msg('Left knee')]]
  ]) {
    for (const [part,label,key] of [['',labels[0],hand],['Elbow',labels[1],'elbows'],
      ['Foot',labels[2],'feet'],['Knee',labels[3],'knees']]) {
      const goal = side+part, path = part ? key+'.'+side : key
      bodyRow(goal+'Pose',label,'pose','.'+path+' + '+b+'.goals.'+goal,p => {
        if (part && !absent(p[key]) && !record(p[key]) || !absent(p.goals) && !record(p.goals)) return invalid
        return pose(part ? p[key]?.[side] : p[key],p.goals?.[goal])
      })
    }
  }
  bodyRow('joints',msg('Joint angles'),'joints','.joints',p => angles(p.joints))
  bodyRow('motion',msg('Current operation'),'code','.action.op',p =>
    absent(p.action) ? null : record(p.action) && code(p.action.op) ? p.action.op : invalid)
  privateRow('request',msg('Request'),'task','.tasks[].{state,status,must,at}',p => request(p.tasks))
  privateRow('outcome',msg('Outcome'),'outcome','.last.ok',p =>
    absent(p.last) ? null : record(p.last) && typeof p.last.ok === 'boolean' ? p.last.ok : invalid)
  // A motion target belongs only to the active operation. Never attach it
  // to a request, a world event or a previous operation's outcome.
  const motion = signals.find(row => row.id === 'motion')
  if (motion.value && !secret(body.action)) {
    const {target,hand,side} = body.action
    motion.side = ['left','right'].includes(hand ?? side) ? hand ?? side : null
    motion.object = code(target) ? target : null
    motion.source = b+'.action.{op,target,hand,side}'
  }
  for (let i=0;i<3;i++) add(i?'event'+i:'event',msg('World event'),'event','room.s.events[].{id,residentId,who,kind,at}',() => {
    const entry = i ? history?.[i] : event
    if (absent(entry) || secret(entry)) return null
    const at = worldAt(entry.at)
    if (!knownEvent(entry.kind) || at === invalid) return invalid
    return {event: entry.kind, at}
  },i > 0 || scope.event !== false)
  return signals
}

export const eventLabel = kind => Object.hasOwn(outcomeEvents,kind) ? outcomeEvents[kind]() : msg('{kind} recorded',{kind})
export const knownEvent = code

// A processing marker may be a long thought, not a request.
export function pendingRequest(owner) {
  if (owner?.secret) return false
  const task = request(owner?.tasks)
  return !!task && ['waiting','active','thinking','doing'].includes(task.status)
}

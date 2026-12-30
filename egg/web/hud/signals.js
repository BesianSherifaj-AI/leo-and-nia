/*
Studio resident inventory (n = one resident's name). "Fast" is the raw
worldSnapshot, normally 30–45 ms, 1500 ms while paused. "Slow" means the
worker's publicLife/hostView publish, normally 400 ms or on changes. A
publish may repeat older values. Only fields with their own time stamp give
the time of the event. room.view() interpolates, so this adapter uses room.s.

| Path for n | Meaning and unit | Last written / published |
| --- | --- | --- |
| s.people[n].x/y/z, yaw/pitch, crouch | World position and crouch in metres, heading/pitch in radians | Body physics, turn/pose or host edit; fast, at s.time |
| s.people[n].walk, vy, air, ground, away, asleep, seated, sitProgress, recline, flying, ride, deskPC | Gait drive, vertical m/s, flags, seat/vehicle/desk IDs and sit blend | Locomotion, seating, physics or host edit; fast |
| s.people[n].speaking; s.caption / .other | Speech flag; caption has speaker, words, clip metadata and at/until in world seconds | Speech queue/start/stop; fast. HUD uses the flag only |
| s.people[n].held/heldLeft/belt/pocket/offer/brace; sharedGrip/grip, handMode | Object IDs, offer and grip state | Hand/contact/inventory changes; fast, false/empty fields can be omitted |
| s.people[n].hand/left, elbows, feet, knees | Solved world pose points in metres (feet also carry heading/contact) | Engine hand/stride solves; fast |
| s.people[n].joints, pose, posture, seatContact, lean, fall, lower, motor, pedals | Joint angles in degrees; pose, stance, supports, lowering and detailed motor records (mixed units, e.g. palm reachGap in m) | Engine pose/physics/IK/vehicle steps; fast |
| s.people[n].goals | World-space IK targets. The schema allows them; moves.resolveGoals normally makes them non-enumerable, so personSnapshot normally omits them | Engine goal resolve; comparable only if supplied with the achieved point in the same fast snapshot |
| s.people[n].action | Current physical operation, its target/side, phase/timing and other operation-specific parameters | Engine action execution; fast. Internal queue and detailed action state are stripped |
| s.people[n].face, gaze, head, blink, expression, gesture, pointing, facing, edgeTilt, teleportEffect, lastTransfer, body, poseCut | Render inputs/cues, scalar weights, placement and movement markers; not final facial weights | Body/express/interaction updates; fast. Renderer applies its own rig, blink and lip shapes |
| s.minds[n].residentId, icon, label | Stable identity, activity glyph and game activity label | Resident creation/rename and publicLife; slow, label has no write time |
| s.minds[n].thinking, host | Request key or no request; may carry a longer-thought marker. Host listening/order flag | Worker dispatch/completion and order state; slow, no per-field time |
| s.minds[n].doing.{kind,title,ask,by,thought,progress,at,host}, recent | Activity status; at in world s, progress activity-specific. Recent six activities expose kind/label/title/ask, without time or outcome | Agenda start/progress/end; slow. Free text and thought excluded below |
| s.minds[n].mood / h.minds[n].mood.{energy,focus,fun,social,create}, feeling/feelingHost | Game scores 0–100; declared feeling and host-edited marker | Life updates and host edit; slow, no per-score write time |
| h.minds[n].tasks[] | Orders and tasks: id/given, text/from, must/secret, status/state, at (creation in world s), result, word, woke. Closed rows retained, completion timestamp omitted | Order queue and task lifecycle; slow. HUD uses state and time from non-secret tasks |
| h.minds[n].last.{ok,text}; s.minds[n].recent; s.events[] matching who | Latest engine result, recent activity log, and named world events (id/kind/at in world s, optional text/ask/lot) | Engine completion / agenda log / event raised; slow. Practice/done log timestamps and full engine results do not travel in hostView |
| h.minds[n].food/wet/warm, bag, held/heldLeft/hands/ride, movement.{mine,lessons,posture,last,draft,beat} | Food and wetness 0–100, warmth °C, inventory, grip/vehicle IDs, hand summary, saved moves and lessons, posture, last review text, draft and beat | Sense/motion/inventory or training updates; slow |
| h.minds[n].pace/guidance/initiative/vision/hearing/heat, s.cast[n].look, h.cast[n] | Hand pace multiplier or auto, configuration/flags, model heat and cast appearance/voice | Host/resident edit; minds slow, cast changes on revision |
| h.minds[n].label/thinking, book/feeling/goal/thought/past/pages/story/see, error/archiveError/memoryBackpressure; s.minds[n].thought | Host status, memory, diagnostics and restricted prose. Private text, memory and errors are excluded | Slow; per-field write time unavailable |
| h.stops[n], s.voiceCut[n] | Stop and speech cut IDs | Changed by the worker on stop/cut |
| h.hud when .n matches: at, clock/date, air/warm, energy/food/wet, hear/touch/smell/taste/body, feeling/goal/thought/see, held/bag/near | First-person panel: world s, formatted clock/date, °C, 0–100 scores, sense and private text, inventory and named hits with distance/position in m | Worker peek refreshes after 0.9 world s or a change while paused; slow |
| s.deskPhotos, s.phoneDisplays | Desk photos and phone displays; neither identifies pixels submitted to n's model | Photo or display changes. Worker context.image and its request binding are not sent to Studio |
| s.minds[n].now/next or doing.now/next | Optional published activity status for future packets | Absent in this tree; read only if explicitly supplied |
*/

export const staleMs = 3000
export const ageSince = (now, at) => Number.isFinite(at) && Number.isFinite(now) && at <= now ? now - at : null
const point = v => [v?.x, v?.y, v?.z].every(Number.isFinite) ? [v.x, v.y, v.z] : null
const word = v => typeof v === 'string' && v.trim() ? v : null
const code = v => typeof v === 'string' && /^[a-z][a-z\w-]{0,39}$/i.test(v) ? v : null
const flag = v => typeof v === 'boolean' ? v : null
const worldAt = v => Number.isFinite(v) ? v : null
const statuses = new Set(['waiting', 'active', 'thinking', 'doing', 'done', 'said', 'failed', 'paused', 'stopped'])
const outcomeEvents = {
  gallery: 'Gallery updated', world: 'Build recorded', fun: 'Interaction recorded', garden: 'Garden work recorded',
  score: 'Score recorded', game: 'Round finished', lights: 'Lights changed', weather: 'Weather changed'
}

// The worker may set this marker while it is still waiting for a lane or a picture.
export function modelPending(mind) {
  if (!Object.hasOwn(mind || {}, 'thinking')) return null
  if (mind.thinking === null || mind.thinking === false) return false
  return word(mind.thinking) && mind.thinking !== 'longer thought' ? true : null
}

function activityStatus(value) {
  if (typeof value === 'string') return word(value)
  return value && !value.secret ? word(value.label) || code(value.kind) : null
}

// Inputs are already scoped to ONE resident. at and age use viewer monotonic
// milliseconds, with at meaning first observed snapshot, not server send time.
// Original event times are carried separately as world seconds.
export function residentSignals({body, mind, owner, events} = {}, clock = {}) {
  const signals = []
  function add(id, label, value, unit, source, at, kind = 'observed') {
    signals.push({id, label, value: value ?? null, unit, source, at: value != null && Number.isFinite(at) ? at : null,
      age: value == null ? null : ageSince(clock.now, at), kind: value == null ? 'not-measured' : kind})
  }
  const b = 'room.s.people[n]', m = 'room.s.minds[n]', o = 'room.h.minds[n]'
  add('position', 'World position', point(body), 'm', b+'.{x,y,z}', clock.bodyAt)
  add('speaking', 'Speaking flag', body ? body.speaking === true : null, '', b+'.speaking', clock.bodyAt)
  add('pending', 'Model request pending', modelPending(mind), '', m+'.thinking', clock.mindAt, 'derived')
  add('activity', 'Activity', word(mind?.label), '', m+'.label', clock.mindAt, 'declared')
  if (code(mind?.doing?.kind)) add('doing', 'Activity kind', code(mind.doing.kind), '', m+'.doing.kind', clock.mindAt, 'declared')
  for (const [key, label] of [['now', 'Doing now'], ['next', 'Next']]) {
    const direct = activityStatus(mind?.[key])
    const value = direct ?? activityStatus(mind?.doing?.[key])
    if (value) add(key, label, value, '', m+(direct ? '.' : '.doing.')+key, clock.mindAt, 'declared')
  }
  for (const [key, label] of [['energy', 'Energy'], ['focus', 'Focus'], ['fun', 'Fun'], ['social', 'Social'], ['create', 'Creativity']]) {
    const publicValue = mind?.mood?.[key], fromPublic = Number.isFinite(publicValue)
    const value = fromPublic ? publicValue : owner?.mood?.[key]
    add(key, label, Number.isFinite(value) ? value : null, '0–100', (fromPublic || !owner ? m : o)+'.mood.'+key,
      fromPublic ? clock.mindAt : clock.ownerAt, 'declared')
  }
  for (const [side, mine, held, label] of [['right', 'hand', 'held', 'Right'], ['left', 'left', 'heldLeft', 'Left']]) {
    const supported = side === 'left' && body?.brace === 'left' && word(body.held)
    if (supported) add(side+'Held', 'Left hand supporting', supported, '', b+'.{brace,held}', clock.bodyAt)
    else add(side+'Held', label+' hand held item', body && (word(body[held]) ?? false), '', b+'.'+held, clock.bodyAt)
    for (const [part, partLabel, achieved, path] of [
      ['', 'palm', body?.[mine], mine], ['Elbow', 'elbow', body?.elbows?.[side], 'elbows.'+side],
      ['Foot', 'foot', body?.feet?.[side], 'feet.'+side], ['Knee', 'knee', body?.knees?.[side], 'knees.'+side]
    ]) {
      const actual = point(achieved), goal = side+part, target = point(body?.goals?.[goal])
      if (actual) add(goal+'Pose', label+' '+partLabel, target ? {actual, target} : actual, 'm',
        b+'.'+path+(target ? ' + '+b+'.goals.'+goal : ''), clock.bodyAt)
    }
  }
  const angles = Object.entries(body?.joints || {}).filter(([key, value]) => code(key) && Number.isFinite(value))
  if (angles.length) add('joints', 'Joint angles', Object.fromEntries(angles), '°', b+'.joints', clock.bodyAt)

  let task = null
  for (const row of Array.isArray(owner?.tasks) ? owner.tasks : []) {
    // life.addRow only serializes the secret flag when it is set.
    if (!row || row.secret || !statuses.has(row.state ?? row.status)) continue
    if (!task || (worldAt(row.at) ?? -Infinity) >= (worldAt(task.at) ?? -Infinity)) task = row
  }
  add('request', 'Request', task ? {status: task.state ?? task.status, worldAt: worldAt(task.at), order: task.must === true} : null,
    '', o+'.tasks[].{state,status,must,at}', clock.ownerAt, 'declared')
  const op = code(body?.action?.op)
  add('motion', 'Motion', op, '', b+'.action.op', clock.bodyAt)
  add('outcome', 'Outcome', flag(owner?.last?.ok), '', o+'.last.ok', clock.ownerAt)
  const event = Array.isArray(events) ? events.findLast(e => e && Object.hasOwn(outcomeEvents, e.kind)) : null
  if (event) add('event', 'World event', {label: outcomeEvents[event.kind], worldAt: worldAt(event.at)},
    '', 'room.s.events[].{who,kind,at}', clock.mindAt)
  const recent = Array.isArray(mind?.recent) ? mind.recent.at(-1) : null
  if (code(recent?.kind)) add('recent', 'Latest logged activity', recent.kind, '', m+'.recent[].kind', clock.mindAt, 'declared')
  return signals
}

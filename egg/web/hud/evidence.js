import {knownEvent, record, residentId} from './signals.js'

const stamped = row => Number.isSafeInteger(row?.id) && row.id > 0

export function createEvidence() {
  const bodies = new Map(), owners = new Map(), events = new Map()
  let scope, mindRef, peopleRef, ownerRef, cast, roster, watermark, speed, opening = false
  let unmatchedMind
  let withheld = {}

  function boundary(room, state, packet = false) {
    const next = [room,room?.connection,state?.session,room?.h?.session,room?.role,room?.live,room?.h]
    if (scope?.every((value,i) => value === next[i])) {
      if (packet && next[5] === false) opening = true
      return false
    }
    const attached = opening && scope?.[5] === false && next[5] === true &&
      scope.every((value,i) => i === 5 || value === next[i])
    const previous = scope
    scope = next
    opening = packet && next[5] === false
    if (attached) return false
    if (previous) {
      withheld = {
        minds: mindRef ?? withheld.minds,
        people: peopleRef ?? withheld.people,
        owner: ownerRef ?? withheld.owner
      }
    }
    bodies.clear()
    owners.clear()
    events.clear()
    mindRef = peopleRef = ownerRef = cast = roster = watermark = speed = unmatchedMind = undefined
    return true
  }

  const allowed = () => scope?.[4] === 'host' && scope[5] === true
  const minds = state => allowed() && state?.minds !== withheld.minds && state?.minds !== unmatchedMind &&
    record(state?.minds) ? state.minds : null

  function snapshot(state) {
    if (!state || scope?.[4] !== 'host') return
    const {people,minds: incoming,cast: nextCast} = state
    const newRoster = record(incoming) && incoming !== mindRef && incoming !== withheld.minds
    const canPair = record(people) && people !== withheld.people
    if (scope[5] !== true && !(newRoster && canPair)) return
    if (scope[5] !== true) opening = true
    if (cast !== nextCast) {
      if (!newRoster) unmatchedMind = incoming
      bodies.clear()
      owners.clear()
      events.clear()
      watermark = undefined
      cast = nextCast
    }
    peopleRef = people
    for (const [name, entry] of bodies) {
      const row = people?.[name], id = residentId(row)
      if (!record(row) || row.away || id && id !== entry.id) bodies.delete(name)
    }
    if (!newRoster) return
    mindRef = incoming
    const nextRoster = new Map(Object.entries(incoming).map(([name,mind]) => [name,residentId(mind)]))
    bodies.clear()
    if (canPair) for (const [name,id] of nextRoster) {
      const row = people[name]
      if (id && record(row) && !row.away && (!Object.hasOwn(row,'residentId') || residentId(row) === id)) {
        bodies.set(name,{id,row})
      }
    }
    if (Array.isArray(state.events)) {
      let latest = watermark ?? 0
      const retained = new Set()
      for (const event of state.events) {
        if (!stamped(event)) continue
        latest = Math.max(latest,event.id)
        retained.add(event.id)
        const id = nextRoster.get(event.who)
        // Name-only history can be attributed only across observed,
        // uninterrupted publications of the same cast and identity.
        if (record(cast) && watermark !== undefined && event.id > watermark && id && roster?.get(event.who) === id) {
          events.set(event.id,id)
        }
      }
      for (const key of events.keys()) if (!retained.has(key)) events.delete(key)
      watermark = latest
    } else {
      events.clear()
      watermark = undefined
    }
    roster = nextRoster
  }

  function host(state, data) {
    if (!allowed() || !record(data?.minds) || data.minds === withheld.owner) return
    const incoming = minds(state)
    const paired = incoming && incoming !== mindRef
    ownerRef = data.minds
    speed = data.worldSpeed
    owners.clear()
    for (const [name,row] of Object.entries(data.minds)) {
      if (!record(row)) continue
      const id = Object.hasOwn(row,'residentId') ? residentId(row) : paired ? residentId(incoming[name]) : null
      if (id && id === residentId(incoming?.[name])) owners.set(name,{id,row})
    }
    // The Director's private copy replaces these objects after the
    // corresponding world publication.
    mindRef = incoming ?? mindRef
    cast = state?.cast
  }

  function body(state,name,id) {
    const raw = state?.people?.[name]
    if (!allowed() || !record(raw) || raw.away || state.people === withheld.people) return null
    if (Object.hasOwn(raw,'residentId')) return residentId(raw) === id ? raw : null
    const entry = bodies.get(name)
    return entry?.id === id ? entry.row : null
  }

  function matchedOwner(room,name,id) {
    const own = owners.get(name)
    return allowed() && room?.h?.minds === ownerRef && own?.id === id ? own.row : null
  }

  function resident(state,room,name,id) {
    const mind = minds(state)?.[name]
    if (!id || residentId(mind) !== id) return null
    const ownBody = body(state,name,id), owner = matchedOwner(room,name,id)
    const available = Array.isArray(state.events) ? state.events.filter(e => e?.who === name && knownEvent(e.kind)) : []
    const history = available.filter(e => Object.hasOwn(e,'residentId') ? residentId(e) === id : events.get(e.id) === id)
      .slice(-3).reverse()
    const event = history[0]
    return {body:ownBody,mind,owner,event,history,scope:{
      body: !state.people || !!ownBody,
      owner: !room?.h?.minds || !!owner,
      event: !available.length || !!event
    }}
  }

  function suspend() {
    bodies.clear()
    owners.clear()
    events.clear()
    roster = watermark = speed = undefined
  }

  return {boundary,suspend,snapshot,host,body,minds,resident,matchedOwner,
    get speed() { return allowed() ? speed : undefined }}
}

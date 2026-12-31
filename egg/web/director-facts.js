// Retain a bounded readout of the most recent visual evidence sent for
// each resident. The current body facts use the same readers as a turn.
export function createDirectorFacts(doingText,label){
  const sight=new WeakMap(),told=new WeakMap()
  return {
    question(s,kind,c){
      const m=s.minds[c.name],a=c.attention
      if(!m||!a&&!c.image)return
      const lines=(a?.detail||[]).slice(0,4).filter(t=>/^(Gaze |In sight now |Surface |Eyes point )/.test(t))
      for(const t of (a?.fringe||[]).slice(0,3)){
        if(t==='Vision off'||kind!=='line'&&t.startsWith('Also in view'))lines.push(t)
      }
      sight.set(m,{lines,clock:c.clock,image:!!c.image})
    },
    hear(m,text){told.set(m,text)},
    read(s,n){
      const m=s.minds[n],p=s.people[n]
      return {sight:sight.get(m)||null,held:[p.held,p.heldLeft].filter(Boolean).map(id=>label(s,id)),
        doing:doingText(s,n),told:told.get(m)||''}
    }
  }
}

export const publicRequests=rows=>rows.filter(r=>r.status==='waiting'&&!r.own&&!r.secret&&!r.private)

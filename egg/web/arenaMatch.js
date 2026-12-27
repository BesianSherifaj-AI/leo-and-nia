// The timer referees only what both players expressly agreed to.
import {arenaSite} from './places.js'
export const sparring=['boxing','wrestling','fencing','duel']
export const boards=['chess','draughts']
export const games=[...sparring,...boards,'race','obstacles','basketball','football','tennis','archery','tag','hide','quiz','dance','robots','cars']
export const ok=text=>({ok:true,text}),fail=text=>({ok:false,text})
export const distance=(a,b=arenaSite)=>Math.hypot(a.x-b.x,a.z-b.z)
export const active=m=>m&&!['ended','closed'].includes(m.phase)
export const leader=p=>p[0]===p[1]?null:p[0]>p[1]?0:1
export function scores(m){
  return m.players.map((n,i)=>n+' '+m.score[i]).join(' · ')
}
export function notice(s,m,text,sound=''){
  m.note=text
  m.event=(m.event||0)+1
  if(sound)m.cue={at:s.time,sound}
  return ok(text)
}
function record(s,m){
  const a=s.arena
  a.history=[...(a.history||[]).slice(-29),{game:m.game,players:m.players,score:m.score,winner:m.winner,reason:m.reason,rounds:m.results}]
  if(!m.league)return
  const l=a.league
  for(const [i,n] of m.players.entries()){
    const row=l.rows.find(r=>r.name===n)
    row.played++
    row.points+=m.winner===i?3:m.winner==null?1:0
    row.diff+=m.score[i]-m.score[1-i]
  }
  l.rows.sort((a,b)=>b.points-a.points||b.diff-a.diff)
  l.pairs.push(m.players)
}
export function finish(s,m,reason,winner=leader(m.score)){
  if(!active(m))return fail('Already final.')
  if(m.results.length<m.round)m.results.push([...m.points])
  m.reason=reason;m.phase='ended';m.winner=winner;m.left=0;m.finalAt=s.time
  record(s,m)
  return notice(s,m,reason+'. '+scores(m)+'. '+(winner==null?'Draw.':m.players[winner]+' wins.'),'gong')
}
export function close(s,m,reason){
  if(m.started)return finish(s,m,reason)
  m.phase='closed';m.left=0;m.finalAt=s.time
  return notice(s,m,reason+'. No result.')
}
export function point(s,m,i,amount,why){
  if(m.phase!=='play')return fail('The clock is stopped.')
  m.score[i]+=amount;m.points[i]+=amount
  return notice(s,m,m.players[i]+' +'+amount+' · '+why+'. '+scores(m),'point')
}
export function nextRound(s,m){
  m.results.push([...m.points])
  if(m.round>=m.rounds)return finish(s,m,'Time')
  m.phase='break';m.left=12
  return notice(s,m,'Round '+m.round+' complete. '+scores(m)+'. Twelve seconds rest.','gong')
}
export function atCourt(s,m,i){
  const p=s.people[m.players[i]]
  if(!p||p.away||p.asleep)return false
  if(m.game==='cars')return Math.abs(Math.hypot(p.x,p.z)-47.5)<1.8&&!!p.ride&&s.things.some(t=>t.id===p.ride&&t.vehicle&&t.rider===m.players[i])
  if(m.game==='robots')return !!m.robots?.[i]
  if(p.ride||p.seated||p.ground||p.air||p.held||p.heldLeft)return false
  return distance(p)<(boards.includes(m.game)?1.75:4.15)&&Math.abs(p.y)<.12
}
function league(s,n,cmd,args){
  const a=s.arena,l=a.league
  if(cmd==='league'){
    if(!games.includes(args[0]))return fail('Name a game.')
    if(l&&!l.closed)return fail('A tournament is already open.')
    a.league={game:args[0],host:n,rows:[],pairs:[]}
    return ok('Opened a '+args[0]+' league. Everyone can join or leave.')
  }
  if(!l||l.closed)return fail('No open league.')
  const row=l.rows.find(r=>r.name===n)
  if(cmd==='join'){
    if(!row)l.rows.push({name:n,points:0,played:0,diff:0})
    else row.out=false
    return ok('Joined '+l.game+'. One match per pair, win 3, draw 1.')
  }
  if(active(a.match)&&a.match.league&&(cmd==='endleague'||a.match.players.includes(n)))return fail('Finish or quit the current match first.')
  if(cmd==='leave'&&row){row.out=true;return ok('Left the league.')}
  if(cmd==='endleague'&&l.host===n){l.closed=true;return ok('Standings final.')}
  return fail('Only the organiser may close a league. Join before leaving.')
}
export function referee(s,n,cmd,args=[]){
  const a=s.arena??={},m=a.match,i=m?.players.indexOf(n)??-1
  if(['league','join','leave','endleague'].includes(cmd))return league(s,n,cmd,args)
  if(cmd==='invite'||cmd==='fixture'){
    if(active(m))return fail('The court is reserved. Both players can cancel.')
    const other=Object.keys(s.people).find(k=>k.toLowerCase()===args[0]?.toLowerCase())
    if(!other||other===n||s.people[other].away)return fail('Choose another present player.')
    const l=cmd==='fixture'?a.league:null,game=l?.game||args[1],j=cmd==='fixture'?1:2
    if(cmd==='fixture'&&(!l||l.closed||![n,other].every(k=>l.rows.some(r=>r.name===k&&!r.out))||l.pairs.some(pair=>pair.includes(n)&&pair.includes(other))))return fail('Both must join. One fixture per pair.')
    if(!games.includes(game))return fail('Choose a listed game.')
    const rounds=Number(args[j]??(sparring.includes(game)?3:1)),seconds=Number(args[j+1]??(boards.includes(game)?1800:90))
    if(!Number.isInteger(rounds)||rounds<1||rounds>(sparring.includes(game)?5:1)||!Number.isInteger(seconds)||seconds<15||seconds>3600)return fail('Choose 15–3600 seconds. One round, or up to five in sparring.')
    const id=a.id=(a.id||0)+1
    a.match={id,players:[n,other],game,rounds,seconds,phase:'invited',ready:[false,false],round:1,results:[],left:120,score:[0,0],points:[0,0],league:!!l,started:false}
    return notice(s,a.match,n+' invites '+other+' to '+game+', '+rounds+' × '+seconds+' s. Accept, refuse or do nothing.')
  }
  if(!active(m)||i<0)return fail('No active invitation for you.')
  if(cmd==='quit'||cmd==='refuse'){
    if(cmd==='refuse'&&(i!==1||m.phase!=='invited'))return fail('Use quit to stop after accepting.')
    return m.started?finish(s,m,n+' gave up',1-i):close(s,m,n+(cmd==='refuse'?' declined':' cancelled'))
  }
  if(cmd==='accept'&&i===1&&m.phase==='invited'){
    m.phase='setup';m.left=300
    return notice(s,m,n+' accepted. Both choose ready when in place.')
  }
  if(cmd==='ready'&&m.phase==='setup'){
    if(!atCourt(s,m,i))return fail('Stand on the mat with empty hands, near the table for boards. For cars be the driver. For robots register your machine.')
    m.ready[i]=true
    if(m.ready[1-i]&&atCourt(s,m,1-i)){
      m.phase='countdown';m.left=3
      return notice(s,m,'Both ready. Three seconds to start.','entrance')
    }
    return notice(s,m,n+' ready. Waiting for the other player.')
  }
  if(cmd==='timeout'&&['play','break','countdown'].includes(m.phase)){
    m.paused={phase:m.phase,left:m.left};m.phase='timeout';m.left=120;m.resume=[false,false]
    return notice(s,m,n+' called time. Both must resume.','gong')
  }
  if(cmd==='resume'&&m.phase==='timeout'){
    if((sparring.includes(m.game)||boards.includes(m.game)||m.paused.phase==='countdown')&&!m.players.every((_,seat)=>atCourt(s,m,seat)))return fail('Both return to the court before resuming.')
    m.resume[i]=true
    if(m.resume[1-i]){Object.assign(m,m.paused);delete m.paused;return notice(s,m,'Both resumed.','gong')}
    return notice(s,m,n+' ready to resume.')
  }
  return fail('That choice is unavailable during '+m.phase+'.')
}
export function clock(s,m,dt){
  if(!active(m))return
  const absent=m.players.map(n=>!s.people[n]||!!s.people[n].away)
  if(absent.some(Boolean))return m.started&&absent[0]!==absent[1]?finish(s,m,'Player unavailable',absent[0]?1:0):close(s,m,'Player unavailable')
  if(m.phase==='countdown'&&m.players.some((n,i)=>!atCourt(s,m,i))){
    m.ready=[false,false];m.phase='setup';m.left=300
    return notice(s,m,'Start cancelled. Both must be in place.')
  }
  m.left=Math.max(0,m.left-dt)
  if(m.left>1e-7)return
  if(m.phase==='countdown'||m.phase==='break'){
    if(m.phase==='break'){m.round++;m.points=[0,0]}
    m.phase='play';m.left=m.seconds;m.started=true
    return notice(s,m,'Round '+m.round+' of '+m.rounds+'.','gong')
  }
  if(m.phase==='play')return nextRound(s,m)
  if(m.started&&m.phase==='timeout'&&m.resume[0]!==m.resume[1])return finish(s,m,'Opponent did not resume',m.resume[0]?0:1)
  return close(s,m,'Time expired without agreement')
}

import {active,clock,referee,hostMatch,atCourt,ok,fail,finish,point,notice,scores,sparring,distance,games} from './arenaMatch.js'
import {siteOf,courtLocal} from './places.js'
import {plan,fighter,stopPlan,sportTick} from './arenaSport.js'
import {flightGames,flightTick,flightCommand,clearFlight} from './arenaFlight.js'
import {gameCommand,gameTick,prepare,details} from './arenaGames.js'
import {boardGrid} from './arenaBoard.js'
export {sportPose} from './arenaSport.js'

function resetPoll(a){a.cheers=[0,0];a.ballots=[];a.votes={}}
const commands=['invite','fixture','league','join','leave','endleague','accept','refuse','ready','quit','timeout','resume']
function cleanup(s,m){
  clearFlight(s)
  for(const [i,f] of (m.fighters||[]).entries()){
    const p=s.people[m.players[i]]
    if(f.tech&&p&&!p.fall&&!p.ground&&!p.action)p.crouch=0
    stopPlan(f);delete f.drift
  }
}
const unavailable='There is no room for an arena yet. The host can place it in the world editor when space opens.'
export function arenaControl(s,cmd){
  if(s.practiceRoom||!siteOf(s))return fail(unavailable)
  const result=hostMatch(s,cmd)
  if(!result.ok)return result
  const m=s.arena.match
  if(cmd.op==='invite')resetPoll(s.arena)
  if(cmd.op==='end')cleanup(s,m)
  if(cmd.op==='pause'&&m.ball){
    // Detach the live rigid body. The normal save/restore path reattaches it on resume.
    const {ball,swing,flightInfo}=m
    clearFlight(s)
    Object.assign(m,{ball,swing,flightInfo})
  }
  return result
}
export function arenaDesk(s){
  const m=s.arena?.match
  if(!active(m)||!siteOf(s))return null
  return {id:m.id,accepted:m.accepted,ready:m.ready,resuming:m.phase==='timeout'?m.resume:undefined,
    inPlace:m.phase==='setup'?m.players.map((_,i)=>atCourt(s,m,i)):undefined}
}
export function arenaCommand(s,n,input){
  if(s.practiceRoom||!s.people[n]||s.people[n].away)return fail('Arena unavailable.')
  if(!siteOf(s))return fail(unavailable)
  const [first,...args]=String(input||'').slice(0,220).trim().split(/\s+/),cmd=first.toLowerCase()
  const m=s.arena?.match,i=m?.players.indexOf(n)??-1
  if(cmd==='status'||cmd==='help')return ok(arenaInfo(s,n)?.text||'Arena open. Invite a player or do nothing.')
  if(commands.includes(cmd)){
    if(cmd==='ready'&&m?.game==='obstacles'&&!m.route)return fail('Define the course first.')
    const r=referee(s,n,cmd,args),next=s.arena.match
    if(next!==m)resetPoll(s.arena)
    if(r.ok&&next){
      if(next.phase==='setup'&&sparring.includes(next.game))next.fighters??=[fighter(),fighter()]
      if(!active(next)||next.phase==='timeout')cleanup(s,next)
    }
    return r
  }
  if(!active(m)||i<0)return fail('No active game for you.')
  if(cmd==='course'||cmd==='robot')return prepare(s,m,i,cmd,args)
  if(cmd==='stop'&&m.fighters){stopPlan(m.fighters[i]);if(m.prep?.seat===i)delete m.prep;if(!s.people[n].fall)s.people[n].crouch=0;return ok('Stopped your plan.')}
  if(cmd==='plan'&&m.fighters&&['play','countdown','setup'].includes(m.phase))return plan(s,m,i,args)
  if(m.phase!=='play')return fail('Wait for play, or quit.')
  if(flightGames.includes(m.game))return flightCommand(s,m,i,cmd,args,true)
  return gameCommand(s,m,i,cmd,args)
}
export function arenaTick(s,dt,k){
  const m=s.arena?.match
  if(!active(m))return
  const phase=m.phase
  if(m.players.some(n=>!s.people[n]||s.people[n].away)){
    clock(s,m,dt);cleanup(s,m);return
  }
  if(phase==='play'){
    if(m.fighters){
      sportTick(s,m,dt,k)
      const out=m.players.map(n=>distance(s.people[n],siteOf(s))>4.18)
      if(out.some(Boolean)){
        if(m.game==='wrestling'&&!out.every(Boolean)){
          const i=out[0]?1:0
          point(s,m,i,1,'ring out')
          if(m.rounds===1)finish(s,m,'Ring out',i)
        }
        if(active(m)){
          referee(s,m.players[0],'timeout')
          notice(s,m,'Out of bounds. Return and both resume.','gong')
        }
      }
    }
    if(flightGames.includes(m.game))flightTick(s,m,dt)
  }
  gameTick(s,m)
  clock(s,m,dt)
  if(phase==='play'&&m.phase!=='play')cleanup(s,m)
}
export function arenaInfo(s,n){
  if(!s.practiceRoom&&!siteOf(s))return {phase:'unavailable',text:'No room for an arena yet.'}
  const a=s.arena,m=a?.match,i=m?.finalAt!=null&&s.time-m.finalAt>30?-1:m?.players.indexOf(n)??-1,l=a?.league
  if(i<0&&(!l||l.closed))return
  const rows=l?.rows.map(r=>r.name+' '+r.points+(r.out?' (out)':'')).join(', ')
  const lines=l&&!l.closed?[l.game+' league. '+(rows||'Open to join.')]:[]
  if(i>=0){
    lines.push(m.game+' '+m.phase+' '+m.round+'/'+m.rounds+', '+Math.ceil(m.left)+' s. '+scores(m)+'. '+m.note)
    if(a.cheers?.some(Boolean))lines.push('Cheers '+a.cheers.join(' : ')+'.')
    if(a.votes&&Object.keys(a.votes).length)lines.push('Next game votes '+Object.entries(a.votes).map(([game,v])=>game+' '+v).join(', ')+'.')
    if(active(m)){
      lines.push(details(s,m,i))
      if(flightGames.includes(m.game))lines.push('Shooter: '+m.players[m.flightTurn||0]+'.')
      if(m.game==='dance')lines.push('Other player: '+m.players[1-i]+'.')
      const f=m.fighters?.[i]
      if(f)lines.push('Exertion %: fatigue '+Math.round(100*f.fatigue)+', breathing '+Math.round(100*f.breath)+', muscle tension '+Math.round(100*f.tension)+'. '+(f.tech||'No active technique.'))
    }
  }
  return {game:i>=0?m.game:'',phase:i>=0?m.phase:'league',seat:i,text:lines.filter(Boolean).join(' ')}
}
// Public data excludes private tactics, answers, the replay buffer and voter IDs.
export function arenaPublic(s){
  const a=s.arena,m=a?.match
  if(!a)return null
  const league=a.league?{game:a.league.game,rows:a.league.rows,closed:a.league.closed}:null
  const view={league,votes:a.votes,cheers:a.cheers}
  if(!m)return view
  const {id,players,game,phase,left,round,rounds,score,event,note,winner,cue,ball,route,leg}=m
  view.match={id,players,game,phase,left,round,rounds,score,event,note,winner,cue,ball:ball||m.prep?.ball,route,leg,
    rebound:m.rebound&&s.time-m.rebound.at<.7?m.rebound:undefined,
    grid:m.board&&boardGrid(m.board),gear:m.fighters?.map(f=>({side:f.side,blade:f.blade,tech:f.tech}))}
  return view
}
export const cheerLimit=999
export function describeCrowd(row){
  const sums=new Map()
  for(const [,name,count] of row.lines)sums.set(name,(sums.get(name)||0)+count)
  const list=[...sums].sort((a,b)=>b[1]-a[1])
  row.idea=(row.cmd+' '+list.map(([name,count])=>list.length>1||count>1?name+' '+count:name).join(', ')).slice(0,120)
}
export function restoreHeldCheers(s){
  for(const row of s.requests||[])if(row.cmd==='!cheer'&&Array.isArray(row.lines)&&row.lines.some(line=>line[2]>cheerLimit)){
    for(const line of row.lines)line[2]=Math.min(cheerLimit,line[2])
    describeCrowd(row)
  }
}
export function crowd(s,user,message,count=1){
  const [cmd,target]=String(message||'').trim().toLowerCase().split(/\s+/)
  if(!['!cheer','!game'].includes(cmd))return false
  if(!user||!target)return true
  const a=s.arena??={}
  if(cmd==='!cheer'){
    const i=a.match?.players.findIndex(n=>n.toLowerCase()===target)??-1
    if(i>=0&&active(a.match)){a.cheers??=[0,0];a.cheers[i]+=Math.max(0,Math.min(cheerLimit,Number(count)||0))}
  }else if(games.includes(target)){
    const key=String(user).slice(0,56),rows=a.ballots??=[]
    let row=rows.find(r=>r.user===key)
    if(!row&&rows.length<256){row={user:key};rows.push(row)}
    if(row){
      row.game=target;a.votes={}
      for(const r of rows)a.votes[r.game]=(a.votes[r.game]||0)+1
    }
  }
  return true
}
// The parts of a line that crowd() could count. Anything else changes nothing.
export function crowdLine(s,message){
  const [cmd,target]=String(message||'').trim().toLowerCase().split(/\s+/)
  const known=cmd==='!cheer'?Object.keys(s.people).some(n=>n.toLowerCase()===target):cmd==='!game'&&games.includes(target)
  return known?{cmd,target}:null
}
export function arenaObstacle(s,x,z){
  const site=siteOf(s)
  if(!site||Math.abs(x-site.x)>9.6||Math.abs(z-site.z)>9.6)return false
  const r2=(x-site.x)**2+(z-site.z)**2
  if(r2<4.86**2||r2>9.6**2)return false
  const {x:dx,z:dz}=courtLocal(site,{x,z}),r=Math.sqrt(r2)
  const a=Math.abs(Math.atan2(dx,-dz))
  return r>5.68&&r<9.43&&a<2.02||r>6.52&&a>2.08&&a<2.93||
    Math.abs(dx-3.82)<.81&&Math.abs(dz-3.76)<.58||Math.abs(dx+5.34)<1&&Math.abs(dz-2.96)<1.3
}

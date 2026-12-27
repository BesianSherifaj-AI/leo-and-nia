import {clearMessage,localize,msg} from './lang.js'
import {h,text,group,note,button,row,field,sure,cap} from './ui.js'
import {active,games} from './arenaMatch.js'

const gameName=g=>({hide:msg('Hide and seek'),robots:msg('Robot contest'),cars:msg('Car race'),obstacles:msg('Obstacle course')}[g]||cap(g))
const phases={invited:msg('Invited'),setup:msg('Setup'),countdown:msg('Countdown'),play:msg('Play'),break:msg('Break'),paused:msg('Paused'),timeout:msg('Timeout'),ended:msg('Ended'),closed:msg('Closed')}
const option=g=>h('option',{value:g},gameName(g))
const timeLeft=t=>Math.floor(Math.ceil(t)/60)+':'+String(Math.ceil(t)%60).padStart(2,'0')

function replies(m,desk){
  if(!desk||desk.id!==m.id)return ''
  const [first,second]=m.players.map((name,i)=>{
    if(m.phase==='invited')return (desk.accepted?.[i]??(i===0))?msg('{name} accepted',{name}):msg('{name} · waiting',{name})
    if(m.phase==='setup')return !desk.ready[i]?msg('{name} · getting ready',{name}):desk.inPlace?.[i]?msg('{name} ready',{name}):msg('{name} · out of position',{name})
    if(m.phase==='timeout')return desk.resuming?.[i]?msg('{name} ready',{name}):msg('{name} · waiting',{name})
    return ''
  })
  return first&&second?msg('{first}  /  {second}',{first,second}):first||second||''
}

export function arenaPanel(c,app,edit){
  const {room}=app,arena=()=>room.s.arena||{}
  const game=h('select',null,games.map(option)),players=[h('select'),h('select')]
  const invite=button(msg('Invite both'),()=>room.send('arena',{op:'invite',game:game.value,players:players.map(p=>p.value)}),'main')
  const help=note(),offer=group(msg('New match'),field(msg('Game'),game),
    row(field(msg('First resident'),players[0]),field(msg('Second resident'),players[1])),invite,help)
  const score=h('strong'),phase=h('span'),choices=note(),message=note()
  let shown,roster
  const send=op=>room.send('arena',{op,id:shown})
  const start=button(msg('Start'),()=>send('start'),'main'),pause=button(msg('Pause'),()=>send('pause'))
  const resume=button(msg('Resume'),()=>send('resume'),'main')
  // Recreate the confirmation button for each match so it cannot carry over.
  const end=c.list(()=>{
    const id=arena().match?.id
    return id==null?[]:sure(msg('End'),()=>room.send('arena',{op:'end',id}),msg('End match?'))
  },()=>arena().match?.id,'div')
  const actions=row(start,pause,resume,end)
  const current=group([msg('Match'),phase],score,choices,message,actions)
  const watch=button(msg('Arena camera'),()=>app.look(app.view==='Arena'?'Orbit':'Arena'))
  const link=button(msg('Copy stream link'),()=>app.copyStream({cam:'arena'}))
  const move=button(msg('Move in world editor'),edit)
  const cheers=note(),hint=note(),votes=c.list(()=>{
    const rows=Object.entries(arena().votes||{}).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))
    return rows.length?rows.map(([g,count])=>h('li',null,h('div',null,gameName(g)),h('b',null,count))):h('li.empty',null,msg('No votes yet.'))
  },()=>JSON.stringify(arena().votes||{}))

  function validate(){
    const site=room.s.arenaSite,[a,b]=players.map(p=>p.value)
    const reason=!site?msg('Place the arena in the world editor first.'):!a||!b?msg('Two residents need to be here.'):a===b?msg('Choose two different residents.'):''
    invite.disabled=!!reason
    text(help,reason||msg('Either resident can decline. Start when both have accepted and chosen ready.'))
  }
  for(const p of players)p.onchange=validate
  c.bind(()=>{
    const a=arena(),m=a.match,desk=room.h.arenaDesk,live=!!active(m),site=room.s.arenaSite
    const names=Object.keys(room.s.minds||{}).filter(n=>n!=='You'&&room.s.people[n]&&!room.s.people[n].away)
    const key=JSON.stringify(names)
    if(key!==roster){
      roster=key
      const old=players.map(p=>p.value)
      players.forEach((p,i)=>{
        p.replaceChildren(...names.map(n=>h('option',{value:n},n)))
        p.value=names.includes(old[i])?old[i]:names.find(n=>n!==(i?players[0].value:old[1]))||''
      })
    }
    validate()
    offer.hidden=live
    current.hidden=!m
    if(m){
      shown=m.id
      const label=phases[m.phase]||cap(m.phase),time=timeLeft(m.left)
      const round=m.rounds>1&&['play','break','paused','timeout'].includes(m.phase)
      text(phase,round&&live?msg('{phase} · round {current} of {total} · {time} remaining',{phase:label,current:m.round,total:m.rounds,time}):
        live?msg('{phase} · {time} remaining',{phase:label,time}):label)
      text(score,msg('{game} · {first} {firstScore} – {secondScore} {second}',{game:gameName(m.game),first:m.players[0],firstScore:m.score[0],secondScore:m.score[1],second:m.players[1]}))
      text(choices,replies(m,desk));choices.hidden=!choices.textContent
      text(message,m.note)
      actions.hidden=!live
      start.hidden=!['invited','setup'].includes(m.phase)||!desk?.accepted
      start.disabled=desk?.id!==m.id||m.phase!=='setup'||!desk.accepted?.every(Boolean)||!desk.ready.every(Boolean)||!desk.inPlace?.every(Boolean)
      pause.hidden=m.phase==='paused'
      pause.disabled=!['play','countdown','break'].includes(m.phase)
      resume.hidden=m.phase!=='paused'
    }
    watch.disabled=link.disabled=!site
    watch.setAttribute('aria-pressed',String(app.view==='Arena'))
    text(watch,app.view==='Arena'?msg('Leave arena camera'):msg('Arena camera'))
    text(move,site?msg('Move in world editor'):msg('Place in world editor'))
    move.disabled=live
    if(live)localize(move,msg('End the match before moving the arena.'),'title')
    else{clearMessage(move,'title');move.title=''}
    cheers.hidden=!m
    if(m)text(cheers,msg('Cheers · {scores}',{scores:m.players.map((n,i)=>n+' '+(a.cheers?.[i]||0)).join('  /  ')}))
    text(hint,live?msg('Viewers can type !game chess or !cheer {name} in chat. Each viewer’s latest game vote counts.',{name:m.players[0]}):msg('Viewers can type !game chess in chat. Each viewer’s latest game vote counts.'))
  })
  return [current,offer,group(msg('View and location'),row(watch,link),move),
    group(msg('Audience'),cheers,h('strong',null,msg('Next game votes')),votes,hint)]
}

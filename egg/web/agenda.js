// What a resident is busy with. Each activity is a small reactive policy: when
// the body is idle it looks at the measured world and proposes the next moves.
// Nothing here teleports an object or marks work as done without the engine.
import {owner,kindOf} from './engine.js'
import {plot,stations,landmarks,boardSpots} from './places.js'
import {settle as settleJob,openPolicies} from './agent.js'
import {winner,inPlot,near,record,isNight} from './activities.js'
import {limits} from './own.js'

const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export const catalog={
  draw:{label:'Drawing',icon:'✎',make:'drawing',need:'create'},
  build:{label:'Building',icon:'▦',make:'blueprint',need:'create'},
  site:{label:'Building outside',icon:'▩',need:'create'},
  invent:{label:'Inventing',icon:'⚙',need:'create'},
  football:{label:'Playing football',icon:'⚽',need:'fun'},
  task:{label:'Busy',icon:'➜',need:'fun'},
  outside:{label:'Out for a walk',icon:'❧',need:'energy',light:true},
  music:{label:'At the piano',icon:'♪',make:'tune',need:'fun'},
  dance:{label:'Dancing',icon:'✦',need:'fun'},
  hoops:{label:'Shooting hoops',icon:'◍',need:'fun'},
  game:{label:'Tic-tac-toe',icon:'⌗',need:'social',duo:true},
  garden:{label:'Gardening',icon:'❀',need:'create'},
  talk:{label:'Talking',icon:'❝',need:'social',duo:true},
  highfive:{label:'High five',icon:'✋',need:'social',duo:true},
  stargaze:{label:'At the telescope',icon:'☾',need:'energy',light:true},
  gallery:{label:'In the gallery',icon:'▣',need:'create',light:true},
  write:{label:'Writing',icon:'✐',make:'note',need:'create',light:true},
  snack:{label:'Having a snack',icon:'●',need:'energy',light:true},
  nap:{label:'Napping',icon:'☁',need:'energy',light:true},
  lights:{label:'Changing the lights',icon:'☀',need:'fun'},
  weather:{label:'Calling the weather',icon:'☂',need:'fun'},
  stretch:{label:'Stretching',icon:'↕',need:'energy',light:true},
  emote:{label:'Being themselves',icon:'☺',need:'fun',light:true},
  wander:{label:'Looking around',icon:'◌',need:'energy',light:true},
  rest:{label:'Doing nothing',icon:'–',need:'energy',light:true},
  watch:{label:'Watching',icon:'◉',need:'social',light:true}
}
export const others=(s,n)=>Object.keys(s.minds).filter(k=>k!==n)
const doing=(s,n)=>s.minds[n]?.doing
const busy=(s,n,kind)=>others(s,n).filter(k=>doing(s,k)?.kind===kind)
// Somebody who could be spoken to right now. An order of the host is never interrupted for that.
export const open=(s,n)=>{const p=s.people[n],a=doing(s,n);return !!p&&!p.away&&!p.asleep&&!p.ride&&(!a||catalog[a.kind].light&&a.kind!=='nap'&&!a.under)}
export const around=(s,n)=>{const p=s.people[n];return others(s,n).sort((a,b)=>dist(p,s.people[a])-dist(p,s.people[b]))}
// The one this resident is busy with, otherwise whoever is closest and free.
export function peerOf(s,n){
  const w=doing(s,n)?.with
  if(w&&s.minds[w])return w
  const list=around(s,n);return list.find(k=>open(s,k))||list[0]
}
// How many can use one place at the same time.
const room={music:1,hoops:1,garden:2,stargaze:1,weather:1,lights:1,gallery:2,snack:2,nap:1}
export const boardFor=(s,n,a)=>{
  const taken=id=>others(s,n).filter(k=>{const d=doing(s,k);return d?.kind==='draw'&&d.owned&&!d.finished&&(d.board||'wall')===id})
  const mate=a?.mate&&doing(s,a.mate)
  if(mate?.kind==='draw'&&mate.mate===n&&mate.board)return taken(mate.board).every(k=>k===a.mate)?mate.board:null
  if(a?.wish&&!taken(a.wish).length)return a.wish
  return boardSpots.map(b=>b.id).find(id=>!taken(id).length)||null
}
export const growing=s=>s.garden.some(b=>!b||b.grown>=1||b.water<.35)

// Activities that make physical sense right now.
export function possible(s,n){
  const p=s.people[n],free=others(s,n).some(k=>open(s,k)),full=k=>busy(s,n,k).length>=room[k]
  const out=[],last=s.minds[n].recent.slice(-3).map(r=>r.kind),{energy}=s.minds[n].mood
  if(boardFor(s,n))out.push('draw')
  out.push('build')
  if(!full('music'))out.push('music')
  if(!['ball'].some(id=>{const o=owner(s,id);return o&&o!==n})&&!full('hoops'))out.push('hoops')
  if(growing(s)&&!full('garden'))out.push('garden')
  out.push('dance')
  if(free&&!busy(s,n,'game').length)out.push('game')
  if(free)out.push('talk','highfive')
  if(!full('stargaze')&&!full('weather'))out.push('stargaze','weather')
  if(s.gallery.length&&!full('gallery'))out.push('gallery')
  if(energy<45&&!full('nap')&&!Object.values(s.people).some(q=>q.seated&&q!==p))out.push('nap')
  if(['apple','orange'].some(id=>!s.items[id].hidden&&(!owner(s,id)||owner(s,id)===n)))out.push('snack')
  out.push('write','lights','stretch','wander','rest')
  if(others(s,n).some(k=>{const d=doing(s,k);return d&&!s.people[k].away&&!s.people[k].asleep&&!['watch','rest','highfive','talk'].includes(d.kind)}))out.push('watch')
  if(s.open)out.push('site','invent','football','task','outside')
  // Doing nothing is always allowed, also twice in a row.
  return out.filter(k=>['rest','task'].includes(k)||!(catalog[k].light||['lights','weather','highfive'].includes(k))||!last.includes(k))
}
export function begin(s,n,goal){
  const m=s.minds[n],{kind}=goal
  if(!catalog[kind])throw Error('Unknown activity')
  m.doing={kind,idea:String(goal.idea||'').slice(0,kind==='task'?300:120),ask:goal.ask||null,request:goal.request||null,at:s.time,fails:0,step:0,...(goal.mine?{mine:true,turn:0,looks:0}:{}),...(goal.data||{})}
  if(catalog[kind].duo&&!goal.guest){
    const wish=goal.data?.with,peer=wish&&s.minds[wish]&&wish!==n?wish:around(s,n).find(k=>open(s,k)),o=peer&&doing(s,peer)
    if(peer&&(!o||catalog[o.kind].light)&&!s.people[peer].asleep){
      // The body stops at its next idle moment. No grip or position changes here.
      s.minds[peer].doing={kind,idea:m.doing.idea,ask:goal.ask||null,at:s.time,fails:0,step:0,guest:true,with:n,...(goal.mine?{mine:true,turn:0,looks:0}:{})}
    }else return m.doing=null
    m.doing.with=peer
  }
  return m.doing
}
export function finishDoing(s,n,ok=true){
  const m=s.minds[n],a=m.doing
  if(!a)return
  m.recent.push({kind:a.kind,title:a.title||(a.secret?'':a.idea)||'',ok,at:Math.round(s.time),ask:a.ask||null});m.recent=m.recent.slice(-14)
  m.doing=null
  // A duo ends together.
  if(a.with&&doing(s,a.with)?.with===n)finishDoing(s,a.with,ok)
  // It was one step of something bigger. That goes on now, and knows how this went.
  if(a.under){
    const u=m.doing=a.under
    u.sent=undefined;u.at=s.time-Math.max(0,(u.spent||0));u.log.push('- '+catalog[a.kind].label.toLowerCase()+(a.title||a.idea?' “'+(a.title||a.idea)+'”':'')+(ok?': finished'+(a.told?'. '+a.told:''):': did not work out'+(a.why||m.lastFail?'. '+(a.why||m.lastFail):'')));if(!ok)u.jobs=[]
  }
}

const down=p=>!!(p.seated||p.sitProgress)
const outdoors=p=>Math.hypot(p.x,p.z)>6.9||p.z>6.7
function emptyHand(p,a){
  if(down(p))return [{op:'stand'}]
  if(!p.held)return null
  if(p.held==='ball'||a.fails>1)return [{op:'drop',hand:'right'}]
  // Outside things are simply put down.
  if(outdoors(p)||kindOf(p.held)==='thing'||/\d$/.test(p.held))return [{op:'drop',hand:'right'}]
  const home=['pen','eraser','spray'].includes(kindOf(p.held))?'tray':'table'
  return [{op:'approach',target:home},{op:'place',target:home}]
}
function hold(s,n,id,a){
  const p=s.people[n]
  if(p.held===id)return null
  if(down(p))return [{op:'stand'}]
  if(p.heldLeft===id)return [{op:'swap'}]
  if(p.held)return emptyHand(p,a)
  const who=owner(s,id)
  if(who===n)return [{op:'retrieve',target:p.belt===id?'belt':'pocket'}]
  if(who||s.items[id].hidden)return 'wait'
  return outdoors(s.items[id])?[{op:'go',to:id,near:.5},{op:'take',target:id,hand:'right'}]:[{op:'approach',target:id},{op:'take',target:id,hand:'right'}]
}
const atBoard=(p,id='wall')=>{const b=boardSpots.find(b=>b.id===id),c=Math.cos(b.yaw),q=Math.sin(b.yaw),x=(p.x-b.x)*c+(p.z-b.z)*q,z=-(p.x-b.x)*q+(p.z-b.z)*c;return z>0&&z<.95&&Math.abs(x)<2.3}
const sheet=(s,a)=>a.board&&a.board!=='wall'?s.boards[a.board]:s
const toBoard=a=>a.board&&a.board!=='wall'?{op:'go',to:a.board,power:a.side==='left'?25:a.side==='right'?75:50}:{op:'approach',target:'board'}
const act=actions=>({act:actions}),wait=seconds=>({wait:seconds}),done={done:true}
const okCount=(s,n,op)=>s.skills[n][op]?.ok||0
// Counts engine-confirmed results since this activity began.
function made(s,n,a,op){
  const total=okCount(s,n,op),key='from_'+op
  if(a[key]===undefined||total<a[key])a[key]=total-(a['had_'+op]||0)
  return a['had_'+op]=total-a[key]
}
const idleBeat=['think','stretch']

// Any pen nobody uses, the closest one first.
function pen(s,n,a,kind='pen'){
  const p=s.people[n],mine=['held','heldLeft'].map(k=>p[k]).find(id=>id&&kindOf(id)===kind)
  if(mine)return mine
  return Object.keys(s.items).filter(id=>kindOf(id)===kind&&!owner(s,id)&&!s.items[id].hidden).sort((x,y)=>far(s,a,x)-far(s,a,y))[0]
}
const far=(s,a,id)=>{const b=boardSpots.find(b=>b.id===(a.board||'wall'));return dist(s.items[id],b)}
// A free, clean board and a pen in the hand come before any drawing.
function prepare(s,n,a){
  const p=s.people[n]
  if(!a.owned){
    const id=boardFor(s,n,a)
    if(!id)return {fail:'Both boards are in use'}
    a.board=id;a.owned=true
  }
  const page=sheet(s,a),mate=a.mate&&doing(s,a.mate),shared=mate?.kind==='draw'&&mate.board===a.board&&mate.clean
  if(!a.clean){
    if(!page.lines.length||shared)a.clean=true
    else if(page.boardTitle)return act([...(atBoard(p,a.board)?[]:[toBoard(a)]),{op:'hang',board:a.board}])
    else{
      const e=pen(s,n,a,'eraser'),h=e?hold(s,n,e,a):'wait'
      return h==='wait'?wait(1.5):act(h||[toBoard(a),{op:'wipe',target:'board',board:a.board}])
    }
  }
}

// Somebody else who is already planning the next building.
const planner=(s,n,a)=>busy(s,n,'build').some(k=>{const m=doing(s,k);return !m.cheered&&!m.on&&(m.cells||m.at<a.at||m.at===a.at&&n>k)})
// Two helpers never carry the same building outside at once.
const builder=(s,n)=>busy(s,n,'build').some(k=>s.people[k].action?.op==='ship')?wait(.8):null
const policies={
  draw(s,n,a){
    const p=s.people[n],first=prepare(s,n,a)
    if(first)return first
    if(!a.finished){
      const ink=pen(s,n,a),h=ink?hold(s,n,ink,a):'wait'
      if(h)return h==='wait'?wait(1.5):act(h)
      if(!atBoard(p,a.board))return act([toBoard(a)])
      if(!a.strokes)return {need:'drawing'}
      const index=made(s,n,a,'draw')
      a.progress=index/a.strokes.length
      if(index<a.strokes.length)return act(a.strokes.slice(index,index+5).map(t=>({op:'draw',target:'board',board:a.board,...t})))
      a.finished=true
      const label=sheet(s,a).boardTitle={title:a.title||(a.secret?'':a.idea)||'Untitled',by:n,ask:a.ask||null}
      record(s,n,'draw','finished drawing “'+label.title+'”',{ask:a.ask||null})
      return {act:[{op:'walk',amount:-.6},{op:'emote',target:'think'}],say:'drew'}
    }
    if(sheet(s,a).boardTitle)return act([toBoard(a),{op:'hang',board:a.board}])
    if(p.held)return act(emptyHand(p,a))
    return done
  },
  build(s,n,a){
    const p=s.people[n],q=s.plot
    if(p.held){const h=emptyHand(p,a);if(h)return act(h)}
    if(down(p))return act([{op:'stand'}])
    if(q){
      if(!a.on){a.on=q.at;a.title=q.name;a.join=q.by!==n;if(a.join)return {act:[],say:'join'}}
      if(q.at!==a.on)return done
      a.progress=q.done/q.cells.length
      if(q.done<q.cells.length)return act([{op:'lay'},{op:'lay'}])
      if(q.by===n||doing(s,q.by)?.kind!=='build')return builder(s,n,q)||act([{op:'ship'}])
      return wait(.6)
    }
    if(a.on)return a.cheered?done:(a.cheered=true,{act:[{op:'emote',target:a.join?'clap':'cheer'}],say:a.join?null:'built'})
    // Whoever started first brings the plan. The other waits and then helps.
    if(!a.cells&&planner(s,n,a))return wait(.8)
    if(!a.cells){
      if(dist(p,plot)>2.6)return act([{op:'approach',target:'rug'}])
      return {need:'blueprint'}
    }
    for(const [who,b] of Object.entries(s.people))if(who!==n&&!b.away&&inPlot(b,.25))return wait(1.2)
    return act([{op:'blueprint',text:a.title,ask:a.ask,cells:a.cells}])
  },
  music(s,n,a){
    const p=s.people[n]
    if(p.held||down(p))return act(emptyHand(p,a))
    if(a.step)return done
    if(!near(p,'piano'))return act([{op:'station',target:'piano'}])
    if(!a.notes)return {need:'tune'}
    if(made(s,n,a,'perform'))return {act:[{op:'emote',target:'bow'}],after:()=>{a.step=1}}
    return act([{op:'perform',text:a.title,ask:a.ask,notes:a.notes}])
  },
  dance(s,n,a){
    const p=s.people[n]
    if(down(p))return act([{op:'stand'}])
    const count=made(s,n,a,'dance')
    if(count>=(a.rounds||2))return done
    const styles=a.style?[a.style,a.style]:a.styles||['groove','wave']
    return act([...(near(p,'stage',1.2)?[]:[{op:'station',target:'stage'}]),{op:'dance',target:styles[count%styles.length],amount:7}])
  },
  hoops(s,n,a){
    const p=s.people[n],count=made(s,n,a,'shoot'),goal=a.shots||5,stats=s.hoops[n]
    a.madeAt??=stats.made
    a.score=stats.made-a.madeAt;a.progress=count/goal
    if(count>(a.told||0)){
      a.told=count
      const hit=/Scored/.test(s.minds[n].result?.result||'')
      if(count>=goal)return {act:[{op:'emote',target:a.score>=3?'cheer':'stretch'}]}
      if(hit&&stats.run>=2)return {act:[{op:'emote',target:'cheer'}],say:'scored'}
    }
    if(count>=goal)return done
    const h=hold(s,n,'ball',a)
    if(h)return h==='wait'?wait(1.2):act(h)
    return act([...(near(p,'hoop',.12)?[]:[{op:'station',target:'hoop'}]),{op:'shoot'}])
  },
  garden(s,n,a){
    const p=s.people[n]
    if(p.held||down(p))return act(emptyHand(p,a))
    if(a.step>=(a.max||3)&&!(a.seed&&!a.planted))return done
    const beds=s.garden.map((b,i)=>({b,i:i+1}))
    const empty=beds.find(t=>!t.b),ripe=beds.find(t=>t.b?.grown>=1),dry=beds.find(t=>t.b&&t.b.grown<1&&t.b.water<.4)
    const go=near(p,'garden',.8)?[]:[{op:'station',target:'garden'}]
    a.step++
    if(a.seed&&!a.planted){
      if(empty){a.planted=true;return act([...go,{op:'plant',target:a.seed,amount:empty.i,ask:a.ask},{op:'water',amount:empty.i}])}
      // Make room for a request. The oldest bed gives way.
      const old=ripe||beds.filter(t=>t.b.grown>=1)[0]
      if(!old){a.planted=true;return {act:go,say:null}}
      return act([...go,{op:'harvest',amount:old.i}])
    }
    if(ripe)return act([...go,{op:'harvest',amount:ripe.i}])
    if(dry)return act([...go,{op:'water',amount:dry.i}])
    if(empty)return act([...go,{op:'plant',target:a.pick||'',amount:empty.i},{op:'water',amount:empty.i}])
    return done
  },
  game(s,n,a){
    const p=s.people[n],g=s.game,over=g.over?winner(g.cells):null
    if(p.held||down(p))return act(emptyHand(p,a))
    if(over&&a.played){
      if(a.step)return done
      a.step=1
      return {act:[{op:'emote',target:over.who===n?'cheer':over.who==='draw'?'think':'facepalm'}],say:over.who===n?'won':over.who==='draw'?null:'lost'}
    }
    if(over)return wait(1)
    if(!near(p,'game',.3))return act([{op:'station',target:'game'}])
    a.played=true
    if(doing(s,a.with)?.kind!=='game')return {fail:'The other player left'}
    // Whoever asked for the game begins, unless these two are in the middle of one.
    const turn=g.pair?.includes(n)&&g.pair.includes(a.with)&&g.cells.some(Boolean)?g.turn:a.guest?a.with:n
    if(turn!==n||!near(s.people[a.with],'game',.5))return wait(.5)
    if(!a.move)return {need:'move'}
    const cell=a.move;a.move=null
    return act([{op:'mark',amount:cell}])
  },
  highfive(s,n,a){
    const p=s.people[n],q=s.people[a.with]
    if(down(p))return act([{op:'stand'}])
    if(p.held)return act(emptyHand(p,a))
    if(made(s,n,a,'highfive')||a.fails>2)return done
    if(q.held||q.seated)return wait(.5)
    if(!a.guest)return act([...(dist(p,q)<1.3?[]:[{op:'go',to:a.with,near:1.05}]),{op:'highfive',target:a.with}])
    if(q.action?.op==='highfive')return act([{op:'highfive',target:a.with}])
    return wait(.2)
  },
  talk(s,n,a){
    const p=s.people[n],host=a.guest?doing(s,a.with):a
    if(!host||host.kind!=='talk')return done
    if(down(p))return act([{op:'stand'}])
    if(!a.guest&&!a.met){a.met=true;return act([{op:'go',to:a.with,near:1.05}])}
    if(a.guest&&!a.faced){if(!host.met||s.people[a.with].action)return wait(.4);a.faced=true;return act([{op:'look',target:a.with}])}
    host.lines??=[]
    if(host.lines.length>=(host.max||4))return s.time-(host.spoke||0)<2.5?wait(.5):done
    const turn=host.lines.length?(host.lines.at(-1).who===n?a.with:n):a.guest?a.with:n
    if(turn!==n||s.time-(host.spoke||0)<(host.pause||0))return wait(.35)
    return {need:'line'}
  },
  stargaze(s,n,a){
    const p=s.people[n]
    if(p.held||down(p))return act(emptyHand(p,a))
    return a.step++?done:act([{op:'station',target:'telescope'},{op:'stargaze',amount:9}])
  },
  gallery(s,n,a){
    if(!s.gallery.length)return done
    if(a.step++)return done
    const piece=s.gallery[a.piece%s.gallery.length]||s.gallery.at(-1)
    a.title=piece.title
    return {act:[...(down(s.people[n])?[{op:'stand'}]:[]),{op:'station',target:'gallery',amount:piece.slot%2?2:1},{op:'emote',target:'think'}],later:'gallery'}
  },
  write(s,n,a){
    const p=s.people[n]
    if(a.step)return down(p)?act([{op:'stand'}]):done
    if(p.held)return act(emptyHand(p,a))
    if(!down(p)&&a.fails<2)return act([{op:'sit',target:'bench'}])
    if(!a.text)return {need:'note'}
    a.step=1
    return act([{op:'write',text:a.text}])
  },
  snack(s,n,a){
    const p=s.people[n]
    if(made(s,n,a,'eat'))return done
    if(['apple','orange'].includes(p.held))return act([{op:'eat'}])
    const id=['apple','orange'].sort((x,y)=>(y===a.pick)-(x===a.pick)).find(k=>!s.items[k].hidden&&!owner(s,k))
    if(!id)return done
    const h=hold(s,n,id,a)
    return h==='wait'?wait(1):act(h||[{op:'eat'}])
  },
  rest(s,n,a){return a.step++?done:wait(9)},
  watch(){return done},
  nap(s,n,a){
    const p=s.people[n]
    if(a.step)return down(p)?act([{op:'stand'},{op:'emote',target:'stretch'}]):done
    if(p.held)return act(emptyHand(p,a))
    if(!down(p))return act([{op:'sit',target:'bench'}])
    a.step=1
    return act([{op:'nap',amount:a.seconds||24}])
  },
  lights(s,n,a){return a.step++?done:act([...(down(s.people[n])?[{op:'stand'}]:[]),{op:'station',target:'lamp'},{op:'lights',target:a.pick||'cozy'}])},
  weather(s,n,a){return a.step++?done:act([...(down(s.people[n])?[{op:'stand'}]:[]),{op:'station',target:'telescope'},{op:'weather',target:a.pick||'snow'}])},
  stretch(s,n,a){return a.step++?done:act([...(down(s.people[n])?[{op:'stand'}]:[]),{op:'emote',target:'stretch'}])},
  emote(s,n,a){return a.step++?done:act([...(down(s.people[n])?[{op:'stand'}]:[]),{op:'emote',target:a.pick||'cheer'}])},
  wander(s,n,a){
    if(a.step++)return done
    const spots=['garden','telescope','stage','gallery'].filter(k=>stations[k].length)
    return act([...(down(s.people[n])?[{op:'stand'}]:[]),{op:'station',target:a.pick||spots[Math.floor(s.time)%spots.length]},{op:'emote',target:idleBeat[Math.floor(s.time)%2]}])
  }
}
// The same activities when a mind is awake. Every step waits for a decision: which
// stroke, which block, which notes. Nothing is taken from the library, and each of
// them can end the activity whenever they like.
const stand=p=>down(p)?[{op:'stand'}]:[]
// Go somewhere, do one thing there, and really look before deciding what to say.
function visit(s,n,a,moves,where){
  if(!a.step++)return act(moves)
  if(!a.looks){a.where=where();return {need:'look'}}
  return done
}
const title=d=>d?.title?' “'+d.title+'”':d?.idea&&!d.secret?' “'+d.idea+'”':''
const outside=s=>'Outside it is '+(isNight(s)?'night':'day')+', the weather is '+s.sky.weather+(s.world.length?', and in the valley stand '+s.world.slice(-6).map(w=>w.name).join(', '):', and the valley is empty')+'.'
const own={
  draw(s,n,a){
    const p=s.people[n],first=prepare(s,n,a)
    if(first)return first
    if(!a.finished){
      const ink=pen(s,n,a),h=ink?hold(s,n,ink,a):'wait'
      if(h)return h==='wait'?wait(1.5):act(h)
      if(!atBoard(p,a.board))return act([toBoard(a)])
      a.ops??=[]
      const index=made(s,n,a,'draw')
      if(index<a.ops.length)return act(a.ops.slice(index,index+5))
      if(!a.then&&a.turn<limits.draw)return {need:'stroke'}
      a.finished=true
      if(a.then==='give up'||!a.ops.length){
        // What is on the board stays there until somebody needs the space.
        a.title='';record(s,n,'draw','left a drawing unfinished');return wait(.2)
      }
      a.title=a.secret?'Untitled':a.name||a.idea||'Untitled'
      const mate=a.mate&&doing(s,a.mate),both=mate?.kind==='draw'&&mate.board===a.board
      if(both&&!mate.finished){record(s,n,'draw','finished one half of a drawing with '+a.mate);a.half=true;(sheet(s,a).artists??=[]).push(n);return act([{op:'walk',amount:-.6}])}
      const crew=[...new Set([n,...(sheet(s,a).artists||[]),...(both?[a.mate]:[])])].sort();sheet(s,a).artists=null
      sheet(s,a).boardTitle={title:a.title,by:crew.join(' & '),ask:a.ask||null}
      record(s,n,'draw','finished drawing “'+a.title+'”',{ask:a.ask||null})
      return act([{op:'walk',amount:-.6}])
    }
    if(sheet(s,a).boardTitle)return act([toBoard(a),{op:'hang',board:a.board}])
    if(p.held)return act(emptyHand(p,a))
    return done
  },
  build(s,n,a){
    const p=s.people[n],q=s.plot
    if(p.held)return act(emptyHand(p,a))
    if(down(p))return act([{op:'stand'}])
    if(q){
      if(!a.on){
        a.on=q.at;a.join=q.by!==n
        if(a.cells&&!a.join){Object.assign(q,{log:a.log,turn:a.turn,then:a.then,lastBy:n,idea:a.idea});delete a.cells}
      }
      if(q.at!==a.on)return done
      a.title=q.name
      if(!q.open)a.progress=q.done/q.cells.length
      if(q.done<q.cells.length)return act([{op:'lay'},{op:'lay'}])
      if(q.open&&!q.then&&(q.turn||0)<limits.build){
        // Two builders take turns with ideas. Nobody waits forever for the other.
        const both=busy(s,n,'build').some(k=>doing(s,k).on===q.at)
        q.restAt??=s.time
        if(both&&q.asking&&q.asking!==n&&s.time-q.askedAt<90)return wait(.5)
        if(both&&q.lastBy===n&&q.asking!==n&&s.time-q.restAt<12)return wait(.5)
        return {need:'blocks'}
      }
      // An unfinished building stays on the rug. Either of them can go on later.
      if(q.then==='give up'){a.left=true;delete q.then;return done}
      if(q.by===n||doing(s,q.by)?.kind!=='build')return builder(s,n,q)||act([{op:'ship'}])
      return wait(.6)
    }
    if(a.on)return a.cheered?done:(a.cheered=true,{say:a.join?null:'built'})
    if(!a.cells&&planner(s,n,a))return wait(.8)
    if(dist(p,plot)>2.6)return act([{op:'approach',target:'rug'}])
    if(!a.cells?.length)return a.then==='give up'?done:{need:'blocks'}
    for(const [who,b] of Object.entries(s.people))if(who!==n&&!b.away&&inPlot(b,.25))return wait(1.2)
    return act([{op:'blueprint',text:a.name||(a.secret?'':a.idea)||'Something new',ask:a.ask,cells:a.cells,open:true}])
  },
  music(s,n,a){
    const p=s.people[n]
    if(p.held||down(p))return act(emptyHand(p,a))
    if(a.next){
      if(!near(p,'piano'))return act([{op:'station',target:'piano'}])
      const notes=a.next;a.next=null
      // A pianist thinks about the next phrase while the hands still play this one.
      return {act:[{op:'perform',text:a.title||(a.secret?'':a.idea)||'Making it up',ask:a.ask,notes,quiet:!!a.begun}],after:()=>{a.begun=true},ahead:a.then||a.turn>=limits.music?null:'phrase'}
    }
    if(a.then||a.turn>=limits.music)return done
    if(!near(p,'piano'))return act([{op:'station',target:'piano'}])
    return {need:'phrase'}
  },
  dance(s,n,a){
    const p=s.people[n]
    if(p.held||down(p))return act(emptyHand(p,a))
    if(a.next){
      const moves=a.next;a.next=null
      return {act:[...(near(p,'stage',1.6)?[]:[{op:'station',target:'stage'}]),{op:'dance',moves}],ahead:a.then||a.turn>=limits.dance?null:'moves'}
    }
    if(a.then||a.turn>=limits.dance)return done
    if(!near(p,'stage',1.6))return act([{op:'station',target:'stage'}])
    return {need:'moves'}
  },
  hoops(s,n,a){
    const p=s.people[n],count=made(s,n,a,'shoot'),stats=s.hoops[n]
    a.madeAt??=stats.made;a.score=stats.made-a.madeAt
    if(count>(a.told||0)){
      a.told=count
      const result=s.minds[n].result?.result||'',t=a.thrown
      // What they learned stays with them for the next time.
      if(t)stats.log=[...(stats.log||[]),'- power '+t.power+', arc '+t.arc+', aim '+t.aim+': '+result.replace(/ \d+ of \d+$/,'')].slice(-8)
      if(/Scored/.test(result))return {say:'scored'}
    }
    if(!a.next&&(a.then||a.turn>=limits.hoops))return done
    const h=hold(s,n,'ball',a)
    if(h)return h==='wait'?wait(1.2):act(h)
    if(!near(p,'hoop',.12))return act([{op:'station',target:'hoop'}])
    if(!a.next)return {need:'shot'}
    a.thrown=a.next;a.next=null
    return act([{op:'shoot',throw:a.thrown}])
  },
  garden(s,n,a){
    const p=s.people[n]
    if(a.seed&&!a.planted)return policies.garden(s,n,a)
    if(p.held||down(p))return act(emptyHand(p,a))
    if(!near(p,'garden',.9))return act([{op:'station',target:'garden'}])
    if(a.next){const step=a.next;a.next=null;return act([step])}
    if(a.then||a.turn>=limits.garden)return done
    a.where='You are at the garden. It has four beds.'
    a.options=[]
    s.garden.forEach((b,i)=>{
      const bed=' bed '+(i+1),name=b&&b.seed+(b.grown>=1?', ripe':b.water<.4?', thirsty':', growing')
      if(!b)for(const seed of ['sunflower','tulip','tomato','pumpkin','lavender','strawberry'])a.options.push({label:'plant '+seed+' in'+bed,act:{op:'plant',target:seed,amount:i+1}})
      else if(b.grown>=1)a.options.push({label:'harvest'+bed+' ('+name+')',act:{op:'harvest',amount:i+1}})
      else a.options.push({label:'water'+bed+' ('+name+')',act:{op:'water',amount:i+1}})
    })
    return {need:'step'}
  },
  talk(s,n,a){
    const p=s.people[n],host=a.guest?doing(s,a.with):a
    if(!host||host.kind!=='talk')return done
    // They talk until one of them has had enough.
    if(host.then||host.turn>=limits.talk)return s.time-(host.spoke||0)<2.5?wait(.5):down(p)?act([{op:'stand'}]):done
    if(host.sit){
      if(p.held&&!down(p))return act(emptyHand(p,a))
      if(!down(p)&&a.fails<2)return act([{op:'sit',target:'bench'}])
    }else{
      if(down(p))return act([{op:'stand'}])
      if(!a.guest&&!a.met){a.met=true;return act([{op:'go',to:a.with,near:1.05}])}
      if(a.guest&&!a.faced){if(!host.met||s.people[a.with].action)return wait(.4);a.faced=true;return act([{op:'look',target:a.with}])}
    }
    host.lines??=[]
    const turn=host.last?(host.last===n?a.with:n):a.guest?a.with:n
    if(turn!==n||s.time-(host.spoke||0)<(host.pause||0))return wait(.35)
    return {need:'line'}
  },
  rest(s,n,a){
    const p=s.people[n]
    if(a.sit&&!down(p)&&a.fails<2)return act(p.held?emptyHand(p,a):[{op:'sit',target:'bench'}])
    a.since??=s.time
    if(a.stay===false||s.time-a.since>300)return down(p)?act([{op:'stand'}]):done
    if(s.time-(a.lookedAt??a.since)<(a.looks?20:12))return wait(1)
    a.where='You are '+(down(p)?'sitting on the bench':'just standing there')+' and doing nothing, since '+Math.round(s.time-a.since)+' seconds.'
    return {need:'look'}
  },
  watch(s,n,a){
    const peer=a.who??=peerOf(s,n),p=s.people[n],q=s.people[peer],other=doing(s,peer)
    if(!other||q.away||a.stay===false||a.looks>=5||a.fails>2)return done
    if(down(p))return act([{op:'stand'}])
    if(dist(p,q)>3.6)return act([{op:'go',to:peer,near:2.4}])
    if(a.lookedAt&&s.time-a.lookedAt<12)return wait(1)
    if(s.time-(a.faced||-99)>6){a.faced=s.time;return act([{op:'look',target:peer}])}
    a.where='You are watching '+peer+'. What '+peer+' does right now: '+catalog[other.kind].label.toLowerCase()+title(other)+'.'
    return {need:'look'}
  },
  gallery(s,n,a){
    const piece=s.gallery.find(g=>g.title===a.piece)||s.gallery.at(-1)
    if(!piece)return done
    a.title=piece.title;a.show=piece.id
    return visit(s,n,a,[...stand(s.people[n]),{op:'station',target:'gallery',amount:piece.slot%2?2:1}],()=>'You stand in front of the drawing “'+piece.title+'” that '+(piece.by===n?'you made yourself':piece.by+' made')+'.')
  },
  stargaze(s,n,a){
    const p=s.people[n]
    if(p.held)return act(emptyHand(p,a))
    return visit(s,n,a,[...stand(p),{op:'station',target:'telescope'},{op:'stargaze',amount:9}],()=>'You just looked through the telescope. '+outside(s))
  },
  wander(s,n,a){
    return visit(s,n,a,[...stand(s.people[n]),{op:'station',target:a.pick||'stage'}],()=>'You walked over to the '+({stage:'middle of the room',telescope:'big window with the telescope'}[a.pick]||a.pick||'middle of the room')+' and look around. '+outside(s))
  }
}
Object.assign(own,openPolicies({act,wait,done,down,stand,emptyHand,doing,others,visit,outside,record}))
// A wish without details. They decide the details.
const settle=(s,n,a,label,options)=>{a.where=label;a.options=options.map(k=>({label:k,pick:k}));return {need:'step'}}
for(const [kind,label,options] of [['lights','You are at the lamp. Choose a light.',['day','cozy','party','ocean','sunset','stars']],['weather','You can call for weather.',['clear','rain','snow','fireflies','aurora']]])
  own[kind]=(s,n,a)=>a.open?settle(s,n,a,label,options):policies[kind](s,n,a)

export function next(s,n){
  const m=s.minds[n],a=m.doing
  if(a.sent!==undefined&&m.results!==a.sent){
    // A failed step changes the plan. Several failures end the activity.
    if(a.job){settleJob(a,m.result);a.sent=undefined;return {wait:m.result?.ok?.05:.4}}
    if(m.result&&!m.result.ok){a.fails++;a.why=m.result.result}
    else if(a.fails)a.fails-=.5
    a.sent=undefined
    if(a.fails>5)return {fail:a.why}
    if(m.result&&!m.result.ok)return {wait:.8}
  }
  if(a.with&&doing(s,a.with)?.with!==n)return {fail:'The other one left'}
  if(s.time-a.at>(a.endless?1e9:a.mine?1500:a.kind==='build'?900:420))return {fail:'It took too long'}
  const result=(a.mine&&own[a.kind]||policies[a.kind])(s,n,a)
  if(result.act?.length)a.sent=m.results||0
  return result
}

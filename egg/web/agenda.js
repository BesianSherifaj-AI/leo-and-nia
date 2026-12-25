// What a resident is busy with. Each activity is a small reactive policy: when
// the body is idle it looks at the measured world and proposes the next moves.
// Nothing here teleports an object or marks work as done without the engine.
import {owner} from './engine.js'
import {plot,stations} from './places.js'
import {winner,inPlot,near,record} from './activities.js'

const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export const catalog={
  draw:{label:'Drawing',icon:'✎',make:'drawing',need:'create'},
  build:{label:'Building',icon:'▦',make:'blueprint',need:'create'},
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
  wander:{label:'Looking around',icon:'◌',need:'energy',light:true}
}
export const peerOf=(s,n)=>Object.keys(s.minds).find(k=>k!==n)
const doing=(s,n)=>s.minds[n]?.doing
export const growing=s=>s.garden.some(b=>!b||b.grown>=1||b.water<.35)

// Activities that make physical sense right now.
export function possible(s,n){
  const p=s.people[n],peer=peerOf(s,n),other=doing(s,peer),q=s.people[peer]
  const free=!!q&&(!other||catalog[other.kind]?.light&&other.kind!=='nap')&&!q.asleep
  const out=[],last=s.minds[n].recent.slice(-3).map(r=>r.kind)
  if(other?.kind!=='draw')out.push('draw')
  out.push('build')
  if(other?.kind!=='music')out.push('music')
  if(!['ball'].some(id=>{const o=owner(s,id);return o&&o!==n})&&other?.kind!=='hoops')out.push('hoops')
  if(growing(s)&&other?.kind!=='garden')out.push('garden')
  out.push('dance')
  if(free)out.push('game','talk','highfive')
  if(other?.kind!=='stargaze'&&other?.kind!=='weather')out.push('stargaze','weather')
  if(s.gallery.length)out.push('gallery')
  if(s.minds[n].mood.energy<45&&!s.people[peer]?.asleep)out.push('nap')
  if(['apple','orange'].some(id=>!s.items[id].hidden&&(!owner(s,id)||owner(s,id)===n)))out.push('snack')
  out.push('write','lights','stretch','wander')
  return out.filter(k=>!(catalog[k].light||['lights','weather','highfive'].includes(k))||!last.includes(k))
}
export function begin(s,n,goal){
  const m=s.minds[n],{kind}=goal
  if(!catalog[kind])throw Error('Unknown activity')
  m.doing={kind,idea:String(goal.idea||'').slice(0,120),ask:goal.ask||null,request:goal.request||null,at:s.time,fails:0,step:0,...(goal.data||{})}
  if(catalog[kind].duo&&!goal.guest){
    const peer=peerOf(s,n),o=doing(s,peer)
    if(!o||catalog[o.kind].light){
      // The body stops at its next idle moment. No grip or position changes here.
      s.minds[peer].doing={kind,idea:m.doing.idea,ask:goal.ask||null,at:s.time,fails:0,step:0,guest:true,with:n}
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
}

const down=p=>!!(p.seated||p.sitProgress)
function emptyHand(p,a){
  if(down(p))return [{op:'stand'}]
  if(!p.held)return null
  if(p.held==='ball'||a.fails>1)return [{op:'drop',hand:'right'}]
  const home=['pen','eraser','spray'].includes(p.held)?'tray':'table'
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
  return [{op:'approach',target:id},{op:'take',target:id,hand:'right'}]
}
const atBoard=p=>p.z<-3.2&&Math.abs(p.x)<2.3
const act=actions=>({act:actions}),wait=seconds=>({wait:seconds}),done={done:true}
const okCount=(s,n,op)=>s.skills[n][op]?.ok||0
// Counts engine-confirmed results since this activity began.
function made(s,n,a,op){
  const total=okCount(s,n,op),key='from_'+op
  if(a[key]===undefined||total<a[key])a[key]=total-(a['had_'+op]||0)
  return a['had_'+op]=total-a[key]
}
const idleBeat=['think','stretch']

const policies={
  draw(s,n,a){
    const p=s.people[n],peer=peerOf(s,n)
    if(!a.owned){
      if(doing(s,peer)?.kind==='draw'&&doing(s,peer).owned)return {fail:'The board is in use'}
      a.owned=true
    }
    if(!a.clean){
      if(!s.lines.length)a.clean=true
      else if(s.boardTitle)return act([...(atBoard(p)?[]:[{op:'approach',target:'board'}]),{op:'hang'}])
      else{
        const h=hold(s,n,'eraser',a)
        return h==='wait'?wait(1.5):act(h||[{op:'approach',target:'board'},{op:'wipe',target:'board'}])
      }
    }
    if(!a.finished){
      const h=hold(s,n,'pen',a)
      if(h)return h==='wait'?wait(1.5):act(h)
      if(!atBoard(p))return act([{op:'approach',target:'board'}])
      if(!a.strokes)return {need:'drawing'}
      const index=made(s,n,a,'draw')
      a.progress=index/a.strokes.length
      if(index<a.strokes.length)return act(a.strokes.slice(index,index+5).map(t=>({op:'draw',target:'board',...t})))
      a.finished=true
      s.boardTitle={title:a.title||(a.secret?'':a.idea)||'Untitled',by:n,ask:a.ask||null}
      record(s,n,'draw','finished drawing “'+s.boardTitle.title+'”',{ask:a.ask||null})
      return {act:[{op:'walk',amount:-.6},{op:'emote',target:'think'}],say:'drew'}
    }
    if(s.boardTitle)return act([{op:'approach',target:'board'},{op:'hang'}])
    if(p.held)return act(emptyHand(p,a))
    return done
  },
  build(s,n,a){
    const p=s.people[n],q=s.plot,peer=peerOf(s,n)
    if(p.held){const h=emptyHand(p,a);if(h)return act(h)}
    if(down(p))return act([{op:'stand'}])
    if(q){
      if(!a.on){a.on=q.at;a.title=q.name;a.join=q.by!==n;if(a.join)return {act:[],say:'join'}}
      if(q.at!==a.on)return done
      a.progress=q.done/q.cells.length
      if(q.done<q.cells.length)return act([{op:'lay'},{op:'lay'}])
      if(q.by===n||doing(s,q.by)?.kind!=='build')return act([{op:'ship'}])
      return wait(.6)
    }
    if(a.on)return a.cheered?done:(a.cheered=true,{act:[{op:'emote',target:a.join?'clap':'cheer'}],say:a.join?null:'built'})
    // Whoever started first brings the plan. The other waits and then helps.
    const mate=doing(s,peer)
    if(mate?.kind==='build'&&!a.cells&&(mate.cells||mate.at<a.at||mate.at===a.at&&n!=='Leo'))return wait(.8)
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
    if(g.turn!==n||!near(s.people[a.with],'game',.5))return wait(.5)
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
    if(!a.guest)return act([...(dist(p,q)<1.3?[]:[{op:'approach',target:a.with}]),{op:'highfive',target:a.with}])
    if(q.action?.op==='highfive')return act([{op:'highfive',target:a.with}])
    return wait(.2)
  },
  talk(s,n,a){
    const p=s.people[n],host=a.guest?doing(s,a.with):a
    if(!host||host.kind!=='talk')return done
    if(down(p))return act([{op:'stand'}])
    if(!a.guest&&!a.met){a.met=true;return act([{op:'approach',target:a.with}])}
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
    const id=['apple','orange'].find(k=>!s.items[k].hidden&&!owner(s,k))
    if(!id)return done
    const h=hold(s,n,id,a)
    return h==='wait'?wait(1):act(h||[{op:'eat'}])
  },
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
export function next(s,n){
  const m=s.minds[n],a=m.doing
  if(a.sent!==undefined&&m.results!==a.sent){
    // A failed step changes the plan. Several failures end the activity.
    if(m.result&&!m.result.ok){a.fails++;a.why=m.result.result}
    else if(a.fails)a.fails-=.5
    a.sent=undefined
    if(a.fails>5)return {fail:a.why}
    if(m.result&&!m.result.ok)return {wait:.8}
  }
  if(s.time-a.at>(a.kind==='build'?900:420))return {fail:'It took too long'}
  const result=policies[a.kind](s,n,a)
  if(result.act?.length)a.sent=m.results||0
  return result
}

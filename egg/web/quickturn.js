// The short turn for a sentence that the host speaks: which sentences may take it, what the mind is told about
// its own body, and what came of the last ones. Nothing here decides what the words mean. That is the mind's part.
import {surroundings,doingText,label,candidates} from './agent.js'
import {obstacleAt} from './engine.js'
import {whereIs} from './open.js'
import {orderedWord} from './orderbook.js'
import {conditionalStop} from './spoken.js'
import {armUse,offPose} from './heldarms.js'
import {armNow,limbsNow,restNow} from './bodynow.js'
import {borne} from './resident-contact.js'

const TALK=20,CLOSE=10,HELD=60,WRITING=6,ROOM=30,LONGEST=14,TOGETHER=4,REMEMBER=90,REACH=6,FAR=6,STRAIGHT=12
// A begun order of his that has waited this long may go on once he has been quiet for a moment, even if he talks on later.
const PAUSE=25,QUIET=8,NAME=40
// These go on until he ends them. Whatever he adds happens in between.
const LASTING=new Set(['follow','circle'])
const inside=q=>Math.hypot(q.x,q.z)<5.3
const m1=v=>(Math.round(v*10)/10).toFixed(1)
const arms={up:'up',forward:'forward',side:'out to the side',bent:'bent','on hip':'on the hip','to face':'at the face','to head':'at the head','behind back':'behind the back','point ahead':'pointing ahead',wave:'raised'}
const limbs={both_arms:'both arms',right_arm:'right arm',left_arm:'left arm'}

export function createQuick(s,{now=()=>performance.now()/1000}={}){
  const heardAt=new Map(),ended=new Map(),books=new Map(),knownRows=new Map()
  const book=n=>books.get(n)||books.set(n,[]).get(n)
  const root=a=>{while(a?.under)a=a.under;return a},unfinished=r=>['active','waiting','paused'].includes(r.status)
  const since=(map,n)=>now()-(map.get(n)??-Infinity)

  // ---------- Who gets it, and when own thoughts wait ----------
  const heard=n=>void heardAt.set(n,now())
  // He holds the key and speaks, or his words are being written down. Then nobody starts a thought of their own:
  // it would take half the speed from his answer. The end stands in case the key is never let go or no words come.
  let voiceUntil=-Infinity
  const speaking=on=>void(voiceUntil=now()+(on?HELD:WRITING))
  const runs=n=>s.minds[n]?.tasks?.find(r=>r.quick&&r.status==='active')||null
  const between=n=>since(heardAt,n)<TALK||since(ended,n)<TALK
  const holds=(n,r)=>between(n)&&!(r?.must&&r.status==='paused'&&s.time-r.left>=PAUSE&&since(heardAt,n)>=QUIET&&!s.minds[n].tasks.some(q=>q.quick&&q!==r&&!lasting(n,q)&&['waiting','paused'].includes(q.status)))
  const attentive=n=>between(n)||!!runs(n)
  // Places that own thoughts of anybody leave free: all of them between two sentences, one for a while after the last.
  function spare(){
    if(now()<voiceUntil)return Infinity
    const last=Math.min(Infinity,...[...heardAt.keys()].filter(n=>s.minds[n]).map(n=>since(heardAt,n)))
    return last<CLOSE?Infinity:last<ROOM?1:0
  }
  function fits(n,item){
    const p=s.people[n]
    if(!item?.spoken||item.full||item.sharedOrder||item.wish||item.viewer||item.wordsOnly||item.stopped||item.bad||item.void||item.tries>2||!p)return false
    if(p.asleep||p.ride||p.fall||s.minds[n].doing?.with)return false
    // A short Stop ends motion now. A condition needs the full turn with the original words.
    if(conditionalStop(item.text,Object.keys(s.minds)))return false
    return item.half||item.text.trim().split(/\s+/).length<=LONGEST
  }
  // Sentences that came in while the mind was busy are heard together, in his order.
  function batch(n,item){
    const out=[]
    for(const q of s.minds[n].orders){
      if(q!==item&&(q.state!=='waiting'||q.seq<item.seq&&!q.half))continue
      if(q.channel!==item.channel||q.must!==item.must||!fits(n,q)||out.length===TOGETHER)break
      // Two complete word orders need separate replies and receipts. Leave
      // fragments, corrections and attached clauses together for the mind.
      const prev=out.at(-1)
      if(q.must&&prev&&!prev.half&&!q.half&&orderedWord(n,prev.text)&&orderedWord(n,q.text))break
      out.push(q)
    }
    return out.includes(item)?out:[item]
  }
  // Several sentences go on as one: the last keeps its place in the line.
  function join(items){
    const last=items.at(-1)
    last.text=items.map(q=>q.text).join(' ')
    if(items.some(q=>q.to?.includes('not heard clearly')))last.to=items.find(q=>q.to?.includes('not heard clearly')).to
    return last
  }
  // Words that broke off belong to what he said next. One spoken text can hold several sentences.
  function sentences(items){
    const whole=[];let begun=''
    items.forEach((q,i)=>{begun=(begun+' '+q.text).trim();if(!q.half||i===items.length-1){whole.push(begun);begun=''}})
    return whole.flatMap(t=>t.split(/(?<=[.!?])\s+/)).filter(Boolean)
  }

  // ---------- The body, measured ----------
  function armText(n,p){
    const at=side=>{
      const h=p.armsHeld?.[side],held=h&&!h.drop&&!h.wait,off=held&&offPose(s,n,p,side)
      // On its way the arm is not held yet.
      if(off)return 'is '+off.why+', asked '+(arms[h.name]||'to keep its pose')+', now '+off.at
      return held?'is held '+(arms[h.name]||'still')+', for '+Math.max(0,Math.floor(s.time-(h.at??s.time)))+' s now':armNow(p,side)&&armUse(p,side)!=='work'?'is '+armNow(p,side):
        ['work','brief'].includes(armUse(p,side))?'is busy':'hangs at rest'
    }
    const right=at('right'),left=at('left')
    return right===left?'Both arms '+(right.startsWith('is ')?'are '+right.slice(3):'hang at rest')+'.':'Left arm '+left+'. Right arm '+right+'.'
  }
  function moving(p){
    const a=p.action
    if(!a)return p.queue?.length?'about to move':''
    const words={walk:'walking',sidestep:'walking sideways',go:'walking',approach:'walking',station:'walking',express:'moving in a pose',circle:'walking around',turn:'turning',jump:'jumping'}
    const to=typeof (a.to??a.target)==='string'?a.to??a.target:''
    return (words[a.op]||a.op)+(to?(['walk','express','turn'].includes(a.op)?'':a.op==='circle'?' '+to:' to '+(to==='You'?'your host':to)):'')
  }
  function bodyText(n){
    const p=s.people[n],held=[p.held,p.heldLeft].filter(Boolean),act=moving(p)
    const rest=restNow(p,{carrier:borne(p)?.name,ride:p.ride&&label(s,p.ride)}).text
    const pose=p.seated&&!p.ride?'Sitting on the '+(p.seated==='computer'?'chair at the computer':p.seated===true?'bench':p.seated):rest[0].toUpperCase()+rest.slice(1)
    const limbs=armUse(p,'right')==='work'&&armUse(p,'left')==='work'?[]:limbsNow(p)
    return pose+'. '+armText(n,p)+' '+limbs.map(t=>t+'. ').join('')+(held.length?(p.held?'Right':'Left')+' hand holds '+label(s,held[0])+(held[1]?', left hand holds '+label(s,held[1]):'')+'.':'Hands empty.')+' '+(act?'Now '+act:'Not moving')+'.'
  }
  // Steps of ten centimetres along the ground, against the same walls that stop the body.
  function free(n,forward,right,limit=FAR){
    const p=s.people[n],dx=Math.sin(p.yaw)*forward+Math.cos(p.yaw)*right,dz=-Math.cos(p.yaw)*forward+Math.sin(p.yaw)*right
    for(let i=1;i<=limit*10;i++){
      const by=obstacleAt(s,n,p.x+dx*i/10,p.z+dz*i/10,p.y)
      if(by)return {m:(i-1)/10,by:by==='shell'?'wall':by==='You'?'your host':String(by)}
    }
    return {m:limit,by:''}
  }
  // What the mind says about its body is compared with the body. Without such a word nothing is proved.
  // Standing or sitting proves nothing here: “I stand” is true and no answer to “move”. The order book knows those orders.
  function isSo(n,so){
    const p=s.people[n]
    for(const [k,sides] of [['both_arms',['right','left']],['right_arm',['right']],['left_arm',['left']]])if(so?.[k])return sides.every(side=>{
      // An arm that is still on its way, up or down, is not there yet.
      const h=p.armsHeld?.[side]
      if(h&&!h.drop&&!h.wait)return h.name===so[k]&&!offPose(s,n,p,side)
      return so[k]==='rest'&&!armNow(p,side)
    })
    if(so?.at){const spot=whereIs(s,n,so.at);return !!spot&&Math.hypot(p.x-spot.x,p.z-spot.z)<=(s.people[so.at]?2:Math.max(2.6,spot.near+1))}
    return !!so?.holding&&[p.held,p.heldLeft].some(id=>id&&label(s,id)===so.holding)
  }
  function hindered(n,{side,metres}){
    const way={forward:[1,0],backward:[-1,0],left:[0,-1],right:[0,1]}[side]
    const row=way&&Number.isFinite(metres)&&free(n,...way,Math.min(metres,STRAIGHT))
    return !!row?.by&&row.m+.05<metres
  }
  function progress(n,r){
    const b=book(n).find(b=>b.row===r.id),did=b?.did||r.text
    return did+(r.status==='paused'?', paused, goes on by itself':b?', moved '+m1(gone(n,b))+' m so far':'')
  }
  const gone=(n,b)=>Math.hypot(s.people[n].x-b.x,s.people[n].z-b.z)
  function facts(n,items){
    const p=s.people[n],m=s.minds[n],near=surroundings(s,n),host=s.people.You,secret=items[0]?.secret
    const range=items.some(q=>/\b(?:[7-9]|1[0-2])(?:\.\d+)?\s*(?:m\b|met(?:er|re)s?\b)/i.test(q.text))?STRAIGHT:FAR
    const here=!!host&&!host.away,theirs=near.others.find(t=>t.startsWith('Your host (You)'))||''
    // Larger work of his only pauses for a short sentence and comes back by itself: nothing to decide about it.
    const residents=near.people.filter(k=>k!=='You'),open=m.tasks.filter(r=>r.must&&unfinished(r)&&(secret||!r.secret))
    // Every short order that he still waits for, so that the mind decides about each. A private one is not named in a
    // question of the room, so no answer there can end it.
    const mine=m.tasks.filter(r=>r.quick&&unfinished(r)&&(secret||!r.secret))
    knownRows.set(n,new Set(mine.map(r=>r.id)))
    return {
      body:bodyText(n),busy:!!(p.action||p.queue?.length||m.doing),fixed:!items[0]?.must&&!!root(m.doing)?.must,several:sentences(items).length>1,seated:!!p.seated,ground:!!p.ground,
      held:[p.held,p.heldLeft].filter(Boolean).map(id=>label(s,id)),handFree:!(p.held&&p.heldLeft),
      energy:Math.round(m.mood?.energy||0),focus:Math.round(m.mood?.focus||0),mood:m.feeling||'easy',
      place:inside(p)?'inside the Egg':Math.abs(p.x)<2&&p.z>0&&p.z<9.1?'on the way out of the Egg':'outside',
      ahead:free(n,1,0,range),behind:free(n,-1,0,range),left:free(n,0,-1,range),right:free(n,0,1,range),
      host:here?theirs.replace(/^Your host \(You\) is /,'')+'. When he says here or me, he means this place.':'not in the room, he watches and talks from outside.',hostHere:here,
      others:near.others.filter(t=>!t.startsWith('Your host (You)')).slice(0,9),residents,
      small:[...new Set(candidates(s,n).filter(q=>q.id.startsWith('thing:')&&!q.id.startsWith('thing:part:')&&Math.hypot(q.atPoint.x-p.x,q.atPoint.z-p.z)<=REACH&&inside(q.atPoint)===inside(p)).map(q=>q.label))]
        .filter(name=>near.small.includes(name)&&name.length<=NAME&&![p.held,p.heldLeft].some(id=>id&&label(s,id)===name)).slice(0,12),
      places:[...new Set(near.places)].slice(0,40),
      orders:open.slice(0,4).map(r=>r.text),
      running:mine.filter(r=>r.status!=='waiting').map(r=>progress(n,r)).join('; then '),
      waiting:mine.filter(r=>r.status==='waiting').map(r=>progress(n,r)).join('; then '),
      just:book(n).filter(b=>s.time-b.at<=REMEMBER&&(secret||!b.secret)).slice(-2).map(b=>({said:b.said,did:b.did,result:b.result||'still running, moved '+m1(gone(n,b))+' m so far',ago:Math.max(0,Math.floor(s.time-b.at))})),
      heard:items.map(q=>({text:q.text,ago:Math.max(0,Math.floor(s.time-q.at)),unsure:!!q.to?.includes('not heard clearly'),half:!!q.half}))
    }
  }

  // ---------- What came of it ----------
  function stepText(q){
    if(q.do==='walk')return 'walk '+(q.forward?m1(Math.abs(q.forward))+' m '+(q.forward>0?'forward':'backward'):m1(Math.abs(q.right))+' m to the '+(q.right>0?'right':'left'))
    if(q.do==='turn')return 'turn '+Math.abs(q.degrees)+' degrees '+(q.degrees<0?'left':'right')
    if(q.do==='body')return (q.poses||[]).map(pose=>Object.entries(pose).map(([k,v])=>(limbs[k]||k)+' '+v).join(', ')).join(', then ')
    const to=q.to||q.at||q.who||q.around||q.what
    return q.do+(to?' '+(to==='You'?'your host':to):'')+(q.times?' '+q.times+' times':'')
  }
  function note(n,row){const list=book(n);list.push(row);if(list.length>8)list.shift()}
  function begin(n,said,row,steps){
    const p=s.people[n],m=s.minds[n]
    row.quick=true
    note(n,{said,did:steps.map(stepText).join(', then '),row:row.id,secret:!!row.secret,at:s.time,x:p.x,z:p.z,count:m.results||0,walk:steps.some(q=>q.do==='walk'),lasting:steps.some(q=>LASTING.has(q.do))})
  }
  const lasting=(n,row)=>!!row&&!!book(n).find(b=>b.row===row.id)?.lasting
  const told=(n,said,secret,text)=>{ended.set(n,now());note(n,{said,did:'only words',result:'you said “'+text+'”',secret:!!secret,at:s.time})}
  // A row that is over gets the results that the body itself wrote down.
  function watch(n){
    const m=s.minds[n]
    for(const b of books.get(n)||[]){
      if(b.result)continue
      const row=m.tasks.find(r=>r.id===b.row)
      if(row&&['active','waiting','paused'].includes(row.status))continue
      const did=Math.max(0,(m.results||0)-b.count),rows=did?m.practice.slice(-did):[]
      const bad=rows.filter(q=>!q.ok).map(q=>'did not work: '+q.result)
      b.result=[b.walk&&'moved '+m1(gone(n,b))+' m',...(bad.length||b.walk?bad:rows.slice(-3).map(q=>q.result)),row?.status==='stopped'&&'ended early'].filter(Boolean).join(', ')||'nothing was measured'
      ended.set(n,now())
    }
  }
  // The short order in front whose last movement did not work, with the reason the body itself wrote down.
  function stuck(n){
    const m=s.minds[n],row=m?.tasks.find(r=>r.quick&&['active','paused'].includes(r.status)),b=row&&book(n).find(b=>b.row===row.id&&!b.result)
    const did=b?(m.results||0)-b.count:0,last=did>0?m.practice.slice(-did).at(-1):null
    return last&&!last.ok?{row,why:last.result}:null
  }
  function clear(n){
    for(const b of books.get(n)||[])if(!b.result)b.result=(b.walk?'moved '+m1(gone(n,b))+' m, ':'')+'then he said stop'
    ended.set(n,now())
  }
  const forget=n=>{for(const map of [heardAt,ended,books,knownRows])map.delete(n)}
  const known=n=>knownRows.get(n)||new Set()
  return {heard,speaking,between,holds,attentive,spare,fits,batch,join,sentences,facts,isSo,hindered,begin,told,watch,runs,lasting,known,stuck,clear,forget}
}

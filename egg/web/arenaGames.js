import {siteOf,courtPoint} from './places.js'
import {sightLine,eyePoint} from './senses.js'
import {cell,isSolid,B} from './grid.js'
import {isMachine} from './things.js'
import {playBoard,newBoard,boardGrid} from './arenaBoard.js'
import {distance,ok,fail,notice,finish,point,boards,atCourt} from './arenaMatch.js'

export const track=s=>[[0,-3.4],[3.4,0],[0,3.4],[-3.4,0]].map(([x,z])=>courtPoint(siteOf(s),x,z))
const robot=(s,n,id)=>s.things.find(t=>t.id===id&&t.by===n&&t.big&&isMachine(t)&&t.parts?.length&&t.done>=t.parts.length)
const clean=t=>t.trim().toLowerCase().replace(/\s+/g,' ')
function won(s,m,i,why){
  point(s,m,i,1,why)
  return finish(s,m,why,i)
}
export function prepare(s,m,i,cmd,args){
  if(m.phase!=='setup')return fail('Set up after accepting and before ready.')
  if(m.game==='robots'&&cmd==='robot'){
    const t=robot(s,m.players[i],args[0])
    if(!t||distance(t,siteOf(s))>4)return fail('Choose your own full-size workshop machine on the mat.')
    ;(m.robots??=[])[i]=t.id
    return notice(s,m,'Machine registered: '+t.id)
  }
  if(m.game==='obstacles'&&cmd==='course'){
    if(m.ready.some(Boolean))return fail('The course is locked when the first player is ready.')
    const route=args.map(a=>a.split(',').map(Number))
    if(route.length<2||route.length>12||new Set(route.map(String)).size!==route.length||route.some(v=>v.length!==3||v.some(k=>!Number.isInteger(k))||!isSolid(cell(s,...v))))return fail('List two to twelve distinct solid block cells x,y,z as checkpoints.')
    m.route=route.map(([x,y,z])=>({x:(x+.5)*B,y:(y+1)*B,z:(z+.5)*B}))
    return notice(s,m,'Course set. Stand on each block in sequence.')
  }
  return fail('No setup of that kind.')
}
export function gameCommand(s,m,i,cmd,args){
  const n=m.players[i],p=s.people[n],other=m.players[1-i],q=s.people[other]
  if(boards.includes(m.game)&&cmd==='move'){
    if(!atCourt(s,m,i))return fail('Return to the table first.')
    const r=playBoard(m.board,i,args[0]||'')
    if(!r.ok)return r
    if(r.draw)return finish(s,m,r.text,null)
    if(r.winner!=null)return won(s,m,r.winner,r.text)
    return notice(s,m,r.text)
  }
  if(m.game==='quiz'){
    if(cmd==='ask'&&!m.question){
      const [text,answer]=args.join(' ').split('|')
      if(!text?.trim()||!answer?.trim())return fail('Use ask QUESTION|ANSWER.')
      m.question={i,text:text.trim().slice(0,108),answer:clean(answer)}
      return notice(s,m,n+' asks '+m.question.text)
    }
    if(cmd==='answer'&&m.question&&m.question.i!==i){
      const correct=clean(args.join(' '))===m.question.answer
      delete m.question
      return correct?point(s,m,i,1,'correct answer'):notice(s,m,'Answer did not match.')
    }
    return fail('One asks and the other answers. One question at a time.')
  }
  if(m.game==='hide'&&cmd==='found'&&i===0){
    if(m.seconds-m.left<10)return fail('Ten seconds to hide first.')
    if(!sightLine(s,n).sees(eyePoint(s,other),other))return fail('No direct sight of the other player.')
    return won(s,m,i,'Found in view')
  }
  if(m.game==='tag'&&cmd==='tag'&&i===(m.it||0)){
    const touch=distance(p,q)<1.05&&[p.hand,p.left].some(h=>distance(h,q)<.27&&h.y>q.y+.65-q.crouch&&h.y<q.y+1.5-q.crouch)
    if(!touch||s.time<(m.safeUntil||0))return fail('Touch the torso with a palm. Two seconds safe after a tag.')
    m.it=1-i;m.safeUntil=s.time+2
    return point(s,m,i,1,'tag')
  }
  if(m.game==='dance'&&cmd==='vote'&&args[0]===other){
    if(m.votes?.includes(n)||!(m.motion?.[1-i]>.6))return fail('One vote after the other dancer moves.')
    ;(m.votes??=[]).push(n)
    return point(s,m,1-i,1,'peer vote')
  }
  return fail('No such play for this game.')
}
function progress(s,m,i){
  const n=m.players[i],p=s.people[n]
  const race=m.game==='cars',leg=m.leg??=[0,0]
  if(race){
    const car=s.things.find(t=>t.vehicle&&t.rider===n&&t.id===p.ride)
    if(!car)return
    const a=Math.atan2(car.x,car.z),radial=Math.hypot(car.x,car.z)
    const start=m.start??=[null,null]
    if(start[i]==null){if(Math.abs(radial-47.5)<1.8)start[i]=a;return}
    const target=start[i]+(leg[i]+1)*Math.PI/16
    if(Math.abs(radial-47.5)<1.8&&Math.abs(Math.atan2(Math.sin(a-target),Math.cos(a-target)))<.046)leg[i]++
    return leg[i]>=32
  }
  if(p.ride||p.air)return
  const list=m.game==='race'?(m.route??=track(s)):m.route,goal=list?.[leg[i]]
  if(goal&&distance(p,goal)<(goal.y==null?.79:.33)&&Math.abs(p.y-(goal.y||0))<.12)leg[i]++
  return !!list&&leg[i]===list.length
}
export function gameTick(s,m){
  if(boards.includes(m.game)){m.board??=newBoard(m.game);return}
  if(m.phase!=='play')return
  if(['race','obstacles','cars'].includes(m.game)){
    const done=[progress(s,m,0),progress(s,m,1)]
    if(done[0]&&done[1])return finish(s,m,'Same finish frame',null)
    if(done.some(Boolean))return won(s,m,done[0]?0:1,'Course complete')
  }
  if(m.game==='hide'&&m.left<=1/60+1e-6)return won(s,m,1,'Time up without a verified find')
  if(m.game==='robots'){
    const pair=m.players.map((n,i)=>robot(s,n,m.robots[i]))
    if(!pair.every(Boolean))return finish(s,m,'Machine withdrawn',null)
    const out=pair.map(t=>distance(t,siteOf(s))>4.18)
    if(out.every(Boolean))return finish(s,m,'Double ring out',null)
    if(out.some(Boolean))return won(s,m,out[0]?1:0,'Machine ring out')
  }
  if(m.game==='dance'){
    m.motion??=[0,0];m.lastPose??=[]
    m.players.forEach((n,i)=>{
      const p=s.people[n],a=m.lastPose[i],b=[p.hand.x,p.hand.y,p.hand.z,p.left.x,p.left.y,p.left.z,p.yaw]
      if(a&&distance(p,siteOf(s))<4.18)m.motion[i]+=Math.min(.09,Math.hypot(...b.map((x,j)=>x-a[j])))
      m.lastPose[i]=b
    })
  }
}
export function details(s,m,i){
  if(m.board)return boardGrid(m.board).join('/')+' ranks 8 to 1. Uppercase '+m.players[0]+'. Turn '+m.players[m.board.turn]+(m.board.forced?' continue '+m.board.forced:'')
  if(m.game==='cars')return 'Ring gates '+(m.leg||[0,0]).join(' : ')+' of 32.'
  if(m.leg)return 'Checkpoints '+m.leg.join(' : ')+'. '+JSON.stringify((m.route||track(s))[m.leg[i]]||'')
  if(m.game==='tag')return m.players[m.it||0]+' is it.'
  if(m.game==='hide')return m.players[0]+' seeks.'
  if(m.question)return m.question.text
  if(m.flightInfo)return m.flightInfo
  return ''
}

// The director may rewind the picture. No worker clock, speech or resident is rewound.
import {between} from './remote.js'
import {arenaSite} from './places.js'

export function replayBuffer(){
  let frames=[],playing=null,id
  return {
    take(){
      if(playing){playing=null;return}
      if(frames.length>2)playing={clip:frames.slice(),cursor:frames[0].time}
    },
    frame(s,dt){
      const m=s.arena?.match
      if(m?.id!==id){id=m?.id;frames=[];playing=null}
      if(!m)return s
      if(m.phase==='play'&&(!frames.length||s.time-frames.at(-1).time>=1/36)){
        const people=Object.fromEntries(m.players.filter(n=>s.people[n]).map(n=>[n,s.people[n]]))
        frames.push({people,time:s.time,arena:s.arena})
        while(frames.length>100||s.time-frames[0].time>3)frames.shift()
      }
      if(!playing)return s
      const {clip,cursor}=playing
      playing.cursor+=dt*.35
      const i=clip.findIndex(f=>f.time>cursor)
      if(i<1){playing=null;return s}
      const a=clip[i-1],b=clip[i],t=(cursor-a.time)/(b.time-a.time)
      const {people}=between(a,b,t)
      return {...s,people:{...s.people,...people},arena:a.arena,time:cursor,replay:true}
    }
  }
}
export function createArenaCast(ui,cam,Vector3){
  const replay=replayBuffer(),bar=document.createElement('div')
  bar.style.cssText='position:fixed;z-index:9;top:3.5%;left:50%;transform:translateX(-50%);padding:.64em 1.2em;background:#0d1a23ed;color:#f5eed9;border-radius:.5em;border-bottom:2px solid #dcac62;font:bold clamp(12px,1.25vw,24px) system-ui;font-variant-numeric:tabular-nums;text-align:center;max-width:87%;pointer-events:none;white-space:pre-line'
  bar.hidden=true;document.body.append(bar)
  addEventListener('keydown',e=>{if(e.code==='KeyR'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey)replay.take()})
  return (live,dt,setShot)=>{
    const s=replay.frame(live,dt),a=s.arena,m=a?.match
    const show=m&&m.phase!=='closed'&&(m.phase!=='ended'||s.time-(m.cue?.at??0)<10||s.replay)
    bar.hidden=ui==='none'||!show
    if(!bar.hidden){
      const time=Math.ceil(m.left),ends=m.phase==='ended'
      const label=s.replay?'REPLAY  ×0.35':ends?(m.winner==null?'DRAW':m.players[m.winner]+' WINS'):m.phase==='invited'?'INVITATION':m.phase==='play'?'R'+m.round+'/'+m.rounds:m.phase.toUpperCase()
      const votes=Object.entries(a.votes||{}).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([game,count])=>game+' '+count)
      const cheers=a.cheers?.some(Boolean)?'   Cheers '+a.cheers.join(' – '):''
      const score=m.players[0]+'   '+m.score[0]+'  –  '+m.score[1]+'   '+m.players[1]
      const text=m.game.toUpperCase()+'   ·   '+label+'    '+(ends?'':Math.floor(time/60)+':'+String(time%60).padStart(2,'0')+'    ')+score+cheers+
        (votes.length?'\nNext game votes   '+votes.join('   '):'')
      if(bar.textContent!==text)bar.textContent=text
    }
    if(cam==='arena'||s.replay){
      const close=m?.gear&&m.players.every(n=>s.people[n]&&Math.hypot(s.people[n].x-arenaSite.x,s.people[n].z-arenaSite.z)<3)
      const p=close?m.players.map(n=>s.people[n]):[]
      const x=close?(p[0].x+p[1].x)/2:arenaSite.x,z=close?(p[0].z+p[1].z)/2:arenaSite.z
      const d=close?Math.max(3.9,Math.hypot(p[1].x-p[0].x,p[1].z-p[0].z)*1.65):11.7
      setShot({pos:new Vector3(x+d*.35,close?1.65:4.7,z+d),target:new Vector3(x,close?1:1.35,z),fov:close?38:57,kind:'Live'})
      return {s,view:'Live'}
    }
    return {s}
  }
}

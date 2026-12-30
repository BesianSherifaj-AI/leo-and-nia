// The same checked editor operations run whether the worker receives one
// packet or many. The receipt lives only as long as the pending question.
import {drawTurn} from './own.js'
import {musicTurn,musicCommand} from './band.js'
import {parseABC} from './notes.js'
import {brushStroke,compile,pathsFor,saveBrush,written} from './strokes.js'

export function workStream(s,n,a,kind,boardFor){
  const marks=[]
  let copies=0,points=0
  const pointCount=op=>pathsFor(op.strokes).paths.reduce((k,path)=>k+path.length,0)
  function fits(t){
    // Streaming must share one editor budget across all packets.
    const ops=compile([brushStroke(t,s.minds[n].sketchbook?.brushes||[])],{by:n})
    const cost=ops.reduce((sum,o)=>sum+pointCount(o),0)
    return copies+ops.length<=48&&points+cost<=4500
  }
  let score,original,playing
  function music(row,voices){
    if(!['play','studio'].includes(row.action)||!row.abc)return false
    if(a.secret)row={...row,private:true}
    if(score&&(score.action!==row.action||!row.abc.startsWith(score.abc)))return false
    try{
      const part=parseABC(row.abc,{instrument:row.instrument||'piano'})
      if(!part.notes.length||row.bar>part.bars.length)return false
      // Wait for every declared voice to reach the same bar. An early
      // accompaniment must never arrive after its beat has already passed.
      if(voices&&(part.voices.length!==voices||part.voices.some(v=>v.bars.length!==part.voices[0].bars.length)))return false
    }catch{return false}
    if(!score){
      original=s.tune?.id
      musicTurn(s,n,a,row)
    }else if(a.musicJob){
      Object.assign(a.musicJob,row)
    }else{
      const t=s.tune
      if(!t||t.by!==n||t.id===original||playing!=null&&playing!==t.id||t.players?.length!==1)return false
      if(row.abc!==score.abc){
        // Keep the original beat and elapsed playback. Do not restart the
        // first bar when a longer version of the same score arrives.
        try{musicCommand(s,n,row)}catch{return false}
        s.tune.at=Math.max(t.at,s.time-t.length)
        if(s.desk?.app==='music'&&s.desk.doc)s.desk.doc.at=s.tune.at
        playing=s.tune.id
      }
    }
    score=row
    return true
  }
  return {
    get started(){return !!(marks.length||score)},
    take(packet){
      if(packet.piece!==kind)return
      if(kind==='stroke'&&packet.index===marks.length){
        // The finished answer is put into plain notation too. Compare like with like.
        const t=packet.stroke&&written(packet.stroke)
        // Keep commands and grouped page edits in their original atomic turn.
        if(!t||!/^(?:[Mm][\s\d+.-]|circle |ellipse |rect |polygon |line |text |group$)/.test(t.d))return
        try{if(!fits(t))return}catch{return}
        const before=a.ops?.length||0
        drawTurn(s,n,a,{...packet.settings,strokes:[t]},boardFor)
        if(a.ops?.length>before){
          marks.push(JSON.stringify(t))
          copies+=a.ops.length-before
          for(const o of a.ops.slice(before))points+=pointCount(o)
        }
      }else if(kind==='phrase')music(packet.score,packet.voices)
    },
    finish(row){
      if(marks.length){
        if(!marks.every((m,i)=>row.strokes?.[i]&&m===JSON.stringify(written(row.strokes[i]))))throw Error('Drawing changed after the first mark.')
        if(row.strokes.length>marks.length){
          // Enforce the full quota, resolving new brushes in reply order.
          let brushes=s.minds[n].sketchbook?.brushes||[]
          const strokes=[]
          for(const t of row.strokes){
            if(t.d==='save brush')brushes=saveBrush(brushes,t)
            else strokes.push(brushStroke(t,brushes))
          }
          compile(strokes,{by:n})
        }
        row.strokes=row.strokes.slice(marks.length)
      }
      if(score){
        if(!music(row))throw Error('Performance changed after the first bar.')
        row.streamingScore=true
      }
    }
  }
}

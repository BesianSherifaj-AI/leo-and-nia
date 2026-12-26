// Offline rendering only. No templates and no postprocessing of a model's geometry.
import {strokeOps} from '../web/own.js'
import {record} from '../web/board.js'
import {drawTurn,facts,lookBack} from '../web/sketchbook.js'
import {ink,paintPage} from '../web/ink.js'

const canvas=document.createElement('canvas')
export function start(mode){
  const s={time:0,lines:[],minds:{Nia:{}},heavy:0},a={ops:[],log:[]}
  return reply=>{
    s.time+=15
    if(mode==='before'){
      for(const t of reply.strokes||[])for(const op of strokeOps(t)){
        op.points.forEach((p,i)=>s.lines.push([...(op.points[i-1]||p),...p,op.color,op.width,op.style]))
      }
      canvas.width=600;canvas.height=400
      const g=canvas.getContext('2d');g.lineCap='round';g.fillStyle='#fff';g.fillRect(0,0,600,400)
      for(const line of s.lines)ink(g,line,u=>(u-.2675)*2400/1.86,v=>(v-.3)*800/1.24,600/1.86,'#ffffff',1.5)
      return {feedback:canvas.toDataURL('image/jpeg',.88),png:canvas.toDataURL(),facts:'',then:reply.then}
    }
    drawTurn(s,'Nia',a,reply)
    for(const op of a.ops.splice(0))s.lines.push(record({...op.strokes,id:s.lines.length+1,at:s.time}))
    const feedback=lookBack(canvas,s.lines,'',a.look)
    canvas.width=1024;canvas.height=683;paintPage(canvas,s.lines,{paper:'#fff'})
    return {feedback,png:canvas.toDataURL(),facts:facts(s.lines,s.time)+' '+a.log.slice(-2).join(' '),then:reply.then}
  }
}

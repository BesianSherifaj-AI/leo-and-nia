// Two independent interpreter instances, with and without the actual chosen key.
// These are isolated checks of the submitted source. Neither touches a resident.
import {readFileSync} from 'node:fs'
import {runComputer,stepProgram,deskInput} from '../../web/deskprogram.js'
import {createWorld} from '../../web/engine.js'

function replay(program,key){
  const s=createWorld(),pictures=[]
  const r=runComputer(s,'Leo',program)
  if(!r.ok||!s.monitor?.running)return []
  for(let j=0;j<18;j++){
    if(j===3&&key)deskInput(s,{type:'key',key,down:true,seconds:.35})
    s.time+=1/30
    stepProgram(s,1/30)
    const q=s.monitor
    if(q.error)return []
    pictures.push(q.ops.length?JSON.stringify([q.bg,q.ops]):'')
  }
  return pictures
}
export function responds(source,key){
  if(!key||!source)return false
  const a=replay(source,''),b=replay(source,key)
  return a.length===18&&b.length===18&&a.slice(0,3).every((v,i)=>v===b[i])&&
    a.some((v,i)=>i>=3&&v&&b[i]&&b[i]!==v)
}
if(process.argv[2]==='--check'){
  const entries=JSON.parse(readFileSync(0,'utf8'))
  console.log(JSON.stringify(entries.map(row=>responds(row.source,row.key))))
}

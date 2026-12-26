// Compare the same simulation with and without key input. No source rewriting.
import {readFileSync} from 'node:fs'
import {runComputer,stepProgram,deskInput} from '../web/deskprogram.js'
const src=readFileSync(0,'utf8')
const keys=[...new Set(Array.from(src.matchAll(/key\(\s*["']([^"']+)["']/g),m=>m[1]))]
function replay(controls){
  const s={time:0},result=runComputer(s,'Tester',src)
  if(!result.ok)throw Error(result.error)
  const pictures=[]
  for(let i=0;i<90;i++){
    if(controls&&i%10===0){
      deskInput(s,{type:'release'})
      deskInput(s,{type:'key',key:keys[i/10%keys.length],down:true})
    }
    s.time+=1/30;stepProgram(s,1/30)
    if(!s.monitor.running)throw Error(s.monitor.status)
    pictures.push(JSON.stringify(s.monitor.ops))
  }
  return pictures
}
let seed
const restart=()=>{seed=127;Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)}
restart();const still=replay(false)
restart();const moving=replay(true)
const changed=moving.filter((p,i)=>p!==still[i]).length
console.log(JSON.stringify({keys,frames:moving.length,changed}))
if(!keys.length||!changed||moving.every(v=>v==='[]'))process.exitCode=1

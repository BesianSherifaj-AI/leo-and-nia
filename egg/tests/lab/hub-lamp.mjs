// Exercise the same hand jobs in the resident loop and the room photo lab.
import {gear} from '../../web/workshop.js'
import {tick} from '../../web/engine.js'
import {createLife} from '../../web/life.js'
const request=(text,rev=0)=>({do:'workshop',workshop:{rev,ops:[{op:'sheet',text}]}})
export async function session(s,stop){
  const seen=[],actions=[]
  const orders=[request('new assembly tester hand; frame f .23 .015 .086 0 .092 0; frame grip .03 .146 .034 0 .012 0; mount f grip; add b battery on f top; add sw switch on f top -.085 0; add lp lamp on f top .084 0 size .054 .05 .054; power b sw lp; wire sw.out lp.in; test; save; build'),
    request('sw=1',1),request('set sw 0',1),{do:'run',program:'sw on'},request('t1.sw 0',1),{do:'leave'}]
  s.settings={auto:false,manner:'order'}
  const life=createLife(s,{brain:async(kind,c)=>{
    if(kind!=='code')return {mode:'pass'}
    seen.push(structuredClone(c))
    return {program:'',say:'',think:'',...orders[seen.length-1]}
  },ready:()=>true,demo:()=>false,eyes:()=>null,picture:()=>null,model:()=>({ready:true,room:48000,sees:false}),
    random:()=>.4,engaged:()=>false,changed(){},speak(){}})
  life.order('Leo',{text:'Test a lamp',steps:[{do:'start',activity:'computer',idea:'Test a lamp'}],fin:false})
  for(let i=0;i<6500;i++){
    tick(s,.05);life.step();await null;await null
    if(stop&&i%50===0)await new Promise(resolve=>setTimeout(resolve,0))
    const job=s.minds.Leo.doing?.job
    if(job?.control&&actions.at(-1)!==job)actions.push(job)
    if(seen.length===stop)break
    if(seen.length===orders.length&&s.minds.Leo.doing?.kind!=='computer')break
  }
  return {seen,actions}
}
export default async function setup(s,{query,report}){
  const {seen}=await session(s,+query.get('stop'))
  report.reading=seen.at(-1)?.done.at(-1)
  s.gear={t1:gear(s,'t1')}
  report.position=s.items.t1
  report.trial={turns:seen.length,error:s.minds.Leo.error,log:s.minds.Leo.doing?.log?.slice(-3),held:s.people.Leo.heldLeft}
  const label=document.createElement('output')
  label.style.cssText='position:fixed;bottom:24px;left:24px;right:24px;background:#13292bed;color:#fff;border-left:4px solid #edb952;padding:14px 20px;font:600 20px Consolas,monospace;z-index:10'
  label.textContent=report.reading
  document.body.append(label)
}

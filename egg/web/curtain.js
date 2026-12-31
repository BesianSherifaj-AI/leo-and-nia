// Nobody should watch a half-loaded world. The curtain covers the picture until its light, its
// materials and the people in view are real, then fades. It never waits longer than half a minute.
import {localize,msg} from './lang.js'

export function opened({world,names,ready,simple,first,now,start}){
  if(now-start>30000)return true
  if(!world||!names)return false
  if(simple||!names.length||names.every(ready))return true
  // Somebody outside the picture stays light on purpose. Do not wait for them.
  return first!=null&&now-first>3000
}
let waiting=Promise.resolve()
export const uncovered=()=>waiting
export function streak(fps=60){
  let good=0,last
  return (ms,complete,now)=>{
    good=complete&&ms<40?(now-last<Math.max(55,1500/fps)?good+1:1):0
    last=now
    return good>=3
  }
}
export function curtain(build,state,place,fps,signal){
  const element=name=>document.createElement(name)
  const box=element('div'),title=element('b'),bar=element('i'),fill=element('span'),line=element('small')
  box.setAttribute('role','status')
  box.style.cssText='position:absolute;inset:0;z-index:20;display:grid;place-content:center;justify-items:center;gap:14px;background:#152026;color:#f3eddf;font:600 24px/1.3 "Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;transition:opacity .12s'
  bar.style.cssText='width:180px;height:3px;border-radius:2px;background:#33464e;overflow:hidden'
  fill.style.cssText='display:block;height:100%;background:#f4b942;transform-origin:left;transform:scaleX(0);transition:transform .15s'
  line.style.cssText='font:400 14px/1.4 system-ui;color:#d7e2e4'
  localize(title,msg('AI World is waking up'));localize(line,msg('World'))
  bar.append(fill);box.append(title,bar,line);place.append(box)
  const fast=streak(fps),start=performance.now()
  let world=false,scene,finishing=false,gone=false,release,remove
  waiting=new Promise(resolve=>{release=resolve})
  const limit=setTimeout(reveal,30000)
  signal?.addEventListener('abort',dispose,{once:true})
  let lastLabel='World',lastDone,lastTotal
  function progress(value,label,done,total){
    if(label!==lastLabel||done!==lastDone||total!==lastTotal){
      lastLabel=label;lastDone=done;lastTotal=total
      localize(line,msg(label,{done,total}))
    }
    const scale='scaleX('+value+')'
    if(fill.style.transform!==scale)fill.style.transform=scale
  }
  function dispose(){
    if(gone)return false
    gone=true;clearTimeout(limit);clearTimeout(remove)
    signal?.removeEventListener('abort',dispose)
    box.remove();scene?.picture.cover(null);release()
    return true
  }
  function reveal(){
    if(!dispose())return
    scene?.prepareStage?.().then(()=>scene.picture.idle()).catch(e=>console.warn('Stage:',e.message))
  }
  function check({done,total}){
    const s=state(),simple=s?.practiceRoom||(s?.show?.bodies??s?.settings?.bodies)==='simple'
    const names=s?.people&&Object.keys(s.people).filter(n=>!s.people[n].away)
    const people=simple?[]:names?.filter(n=>!scene.bodyReady(n))
    const ready=scene.built?.()!==false&&opened({world,names,ready:scene.bodyReady,simple,start,now:performance.now()})
    const fraction=total?done/total:0
    if(!finishing){
      const value=(Number(world)+fraction+Number(!!names&&!people.length))/4
      if(total&&done<total)progress(value,'Materials {done} of {total}',done,total)
      else if(!world)progress(value,'World')
      else if(people?.length)progress(value,'People {done} of {total}',names.length-people.length,names.length)
      else progress(value,'First view')
    }
    return ready
  }
  function frame(ms,complete){
    if(finishing||!fast(ms,complete,performance.now()))return
    finishing=true;progress(1,'Ready')
    box.style.opacity=0;box.style.pointerEvents='none'
    remove=setTimeout(reveal,125)
  }
  Promise.resolve(build).then(value=>{
    scene=value
    if(gone)return
    scene.picture.cover({check,frame,dispose})
    return scene.ready.then(()=>{world=true})
  }).catch(e=>console.warn('Opening:',e.message))
  return waiting
}

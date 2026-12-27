// Nobody should watch a half-loaded world. The curtain covers the picture until its light, its
// materials and the people in view are real, then fades. It never waits longer than half a minute.
export function opened({world,names,ready,simple,first,now,start}){
  if(now-start>30000)return true
  if(!world||!names)return false
  if(simple||!names.length||names.every(ready))return true
  // Somebody outside the picture stays light on purpose. Do not wait for them.
  return first!=null&&now-first>3000
}
export function curtain(scene,state,place){
  const box=document.createElement('div'),title=document.createElement('b'),bar=document.createElement('i')
  box.setAttribute('role','status')
  box.style.cssText='position:absolute;inset:0;z-index:20;display:grid;place-content:center;justify-items:center;gap:18px;background:#152026;color:#f3eddf;font:600 24px/1.3 "Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;transition:opacity .9s'
  bar.style.cssText='width:180px;height:3px;border-radius:2px;background:linear-gradient(90deg,#f4b942 50%,#33464e 0);background-size:200% 100%;background-position:100% 0;transition:background-position .6s'
  title.textContent='The Egg is waking up';box.append(title,bar);place.append(box)
  const start=performance.now(),show=n=>bar.style.backgroundPosition=(100-n)+'% 0'
  let world=false,first=null,shown=false
  Promise.resolve(scene.ready).catch(()=>{}).then(()=>{world=true;show(60)})
  requestAnimationFrame(()=>show(25))
  const timer=setInterval(()=>{
    const s=state(),now=performance.now(),names=s?.people&&Object.keys(s.people).filter(n=>n!=='You').slice(0,4)
    const ready=n=>!!scene.bodyReady(n)
    if(first==null&&names?.some(ready))first=now
    if(shown||!opened({world,names,ready,first,now,start,simple:(s?.show?.bodies??s?.settings?.bodies)==='simple'}))return
    shown=true;show(100);clearInterval(timer)
    setTimeout(()=>{box.style.opacity=0;box.style.pointerEvents='none'},350)
    setTimeout(()=>box.remove(),1400)
  },150)
}

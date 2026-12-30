export function createPlaces({size,now,spare=()=>0}){
  let queue=[],held=new Set(),longHeld=0,serial=0,starts=new Map(),resetId=0
  const capacity=()=>Math.max(0,Number(size())||0)
  function order(a,b){
    if(a.rank===0&&b.rank===0)return (a.seq??Infinity)-(b.seq??Infinity)||a.at-b.at
    const effective=t=>t.rank===0?0:Math.max(1,t.rank-Math.floor(Math.max(0,now()-t.at)/20))
    const d=effective(a)-effective(b)
    if(d)return d
    const aFree=!Array.from(held).some(q=>q.n===a.n),bFree=!Array.from(held).some(q=>q.n===b.n)
    if(aFree!==bFree)return aFree?-1:1
    const sa=starts.get(a.n)??-Infinity,sb=starts.get(b.n)??-Infinity
    return sa-sb||a.at-b.at||a.id-b.id
  }
  function releaseTicket(t){
    if(t.epoch!==resetId||t.released)return
    t.released=true
    queue=queue.filter(q=>q!==t)
    if(t.started){held.delete(t);if(t.long)longHeld--}
    pump()
  }
  function pump(){
    queue=queue.filter(t=>!t.released&&t.alive())
    while(held.size<capacity()&&queue.length){
      queue.sort(order)
      // While the host talks some places stay free of what they think for themselves.
      const own=capacity()-spare()
      let i=queue.findIndex(t=>(t.rank<2||held.size<own)&&(!t.long||longHeld<Math.max(1,capacity()-1)))
      if(i<0)return
      const t=queue.splice(i,1)[0]
      if(!t.alive()){t.released=true;continue}
      t.started=true;held.add(t);if(t.long)longHeld++
      starts.set(t.n,now());t.resolve()
    }
  }
  function enter(entry){
    const t={...entry,id:++serial,at:now(),epoch:resetId,started:false,released:false,long:!!entry.long,resolve:null}
    let resolve
    t.ready=new Promise(r=>{resolve=r});t.resolve=resolve
    const before=queue.slice()
    queue.push(t);pump()
    if(t.started){t.ready=Promise.resolve();return {get started(){return t.started},ready:t.ready,release:()=>releaseTicket(t)}}
    return {get started(){return t.started},ready:t.ready,release:()=>releaseTicket(t)}
  }
  function reset(){resetId++;queue=[];held.clear();longHeld=0}
  return {enter,pump,reset,full:()=>held.size>=capacity()}
}

export const placesOf=model=>model?.provider==='vast'?1:model?.isolated?Math.max(1,Number(model.slots)||2):Infinity

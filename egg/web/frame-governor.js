export const tiers={
  low:{samples:2,slices:0,shadow:768,far:0,probe:false,budget:2.5},
  medium:{samples:2,slices:2,shadow:1280,far:0,probe:false,budget:5},
  high:{samples:4,slices:3,shadow:2048,far:1024,probe:true,budget:9},
  cinema:{samples:4,slices:4,shadow:3072,far:1536,probe:true,budget:16}
}
const order=Object.keys(tiers)
const clock=()=>performance.now()

export function governor(limit='high',now=clock){
  let tier,ceiling,mean=0,slow=0,fast=0,settle=0,covered=false,coveredPage=false
  let revealedAt=-Infinity,viewSlow=0,quietSince=null
  let paced=false,late=0,wait=5000,raisedAt=-Infinity
  function reset(){mean=slow=fast=0;quietSince=null}
  function set(name){
    tier=ceiling=order.includes(name)?name:'high'
    reset();settle=coveredPage?0:12;viewSlow=0
  }
  function cover(value){
    value=!!value
    if(value===covered)return
    covered=value;coveredPage=true;reset();settle=0;viewSlow=0
    if(!value)revealedAt=now()
  }
  function view(){reset();settle=0;viewSlow=3}
  // The graphics card is shared with the model, so its time per picture jumps about. Quality only
  // goes down while pictures really arrive late, and `late` is the share of those in the last second.
  function pace(ms,interval=1000/60){
    if(covered||now()<revealedAt+3000||!(ms>0)||ms>400)return
    paced=true
    late+=((ms>Math.max(25,interval*1.5)?1:0)-late)*.03
  }
  function measure(ms){
    if(covered||now()<revealedAt+3000)return
    if(!Number.isFinite(ms)||ms<=0||ms>200)return
    if(settle-->0)return
    const budget=tiers[tier].budget,slowSample=ms>budget*1.09
    if(viewSlow&&slowSample){viewSlow--;return}
    if(viewSlow&&!slowSample)viewSlow=0
    mean=mean?.89*mean+.11*ms:ms
    const i=order.indexOf(tier)
    slow=mean>budget*1.09?slow+1:0
    if(coveredPage){
      const next=tiers[order[Math.min(i+1,order.length-1)]].budget
      if(paced?late<.02&&mean<next*.6:ms<budget*.61){
        if(quietSince===null)quietSince=now()
        if(now()-quietSince>=wait&&tier!==ceiling){
          tier=order[Math.min(i+1,order.indexOf(ceiling))]
          reset();raisedAt=now()
        }
      }else quietSince=null
      if(slow>=10&&i>0&&(!paced||late>.08)){
        // A step up that did not hold is tried again later, not at once.
        wait=now()-raisedAt<20000?Math.min(wait*2,120000):5000
        tier=order[i-1];reset();late=0
      }
      return
    }
    fast=mean<budget*.61?fast+1:0
    if((slow>=10&&i>0)||(fast>=90&&tier!==ceiling)){
      tier=order[i+(slow>=10?-1:1)]
      reset();settle=25
    }
  }
  set(limit)
  return {set,cover,view,measure,pace,get tier(){return tier},get ceiling(){return ceiling}}
}

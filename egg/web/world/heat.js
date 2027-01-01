// Lumped heat with absolute-zero and finite-number bounds. Analytic local exchanges
// preserve passive temperature bounds; coupled exchanges use symmetric substeps.
export const dtMax=.1
const absoluteZeroC=-273.15
const finite=(n,name)=>{
  if(!Number.isFinite(n))throw RangeError('Invalid '+name)
  return n
}
const atLeast=(n,min,name)=>{
  if(finite(n,name)<min)throw RangeError('Invalid '+name)
  return n
}
function bathConfig(ambient){
  return ambient===null?null:{tempC:atLeast(ambient.tempC,absoluteZeroC,'ambient tempC'),
    conductanceWK:atLeast(ambient.conductanceWK,0,'ambient conductanceWK')}
}
export function create({bodies=[],links=[],sources=[],ambient=null}={}){
  const ids=new Set()
  bodies=bodies.map(({id,heatCapacityJK,tempC})=>{
    if(typeof id!=='string'||!id||ids.has(id))throw RangeError('Invalid or duplicate heat body id')
    ids.add(id)
    if(finite(heatCapacityJK,'heatCapacityJK')<=0)throw RangeError('Invalid heatCapacityJK')
    return {id,heatCapacityJK,tempC:atLeast(tempC,absoluteZeroC,'body tempC')}
  })
  links=links.map(({a,b,conductanceWK})=>{
    if(a===b||!ids.has(a)||!ids.has(b))throw RangeError('Invalid heat link endpoints')
    return {a,b,conductanceWK:atLeast(conductanceWK,0,'link conductanceWK')}
  })
  sources=sources.map(({id,powerW})=>{
    if(!ids.has(id))throw RangeError('Unknown heat source body')
    return {id,powerW:finite(powerW,'powerW')}
  })
  return {bodies,links,sources,ambient:bathConfig(ambient)}
}
export function read(state,id){
  const body=state.bodies.find(b=>b.id===id)
  return body&&{...body}
}

const blend=(a,b,f)=>f<=.5?a+(b-a)*f:b+(a-b)*(1-f)
function pair({a,b,conductanceWK:k},dt){
  const ca=a.heatCapacityJK,cb=b.heatCapacityJK
  const large=Math.max(ca,cb),small=Math.min(ca,cb)
  const mean=blend(a.tempC,b.tempC,(cb/large)/(1+small/large))
  const f=-Math.expm1(-(k/ca+k/cb)*dt)
  a.tempC=blend(a.tempC,mean,f)
  b.tempC=blend(b.tempC,mean,f)
}
function account(book,joules){
  if(joules>=0)book.inJ+=joules
  else book.outJ-=joules
}
// Integral of ambient power for one body with constant source power.
// For small x, evaluate 1 - (1 - exp(-x))/x without losing the leading term.
const sourceLoss=(x,f)=>x<.001?x*(.5-x*(1/6-x*(1/24-x/120))):1-f/x
function environment(body,powerW,ambient,dt,book){
  const c=body.heatCapacityJK,k=ambient?.conductanceWK??0,t=body.tempC
  if(!k){body.tempC=atLeast(t+powerW*dt/c,absoluteZeroC,'body tempC');return}
  const room=ambient.tempC, rate=k/c,x=rate*dt,f=-Math.expm1(-x)
  const forced=x<.001?(powerW*dt/c)*(1-sourceLoss(x,f)):(powerW/k)*f
  body.tempC=atLeast(blend(t,room,f)+forced,absoluteZeroC,'body tempC')
  const ambientJ=c*((room-t)*f)-powerW*dt*sourceLoss(x,f)
  // When a source drives the body across ambient, record each direction separately.
  if((t<room&&body.tempC>room)||(t>room&&body.tempC<room)){
    const toCross=Math.log1p((room-t)*(k/powerW))
    const crossF=-Math.expm1(-toCross)
    const before=c*((room-t)*crossF)-(powerW*(toCross/rate))*sourceLoss(toCross,crossF)
    account(book,before)
    account(book,ambientJ-before)
  }else account(book,ambientJ)
}

// A fixed view may supply {ambient: {tempC, conductanceWK}} for this step, or null
// to insulate it. The returned state is serializable; the input state and view are read-only.
export function step(state,view,dt){
  atLeast(dt,0,'dt')
  const next=create(state),ambient=bathConfig(view?.ambient===undefined?next.ambient:view.ambient)
  const book={inJ:0,outJ:0,storedJ:0}
  if(dt===0)return {state:next,...book}
  const bodies=new Map(next.bodies.map(b=>[b.id,b])),power=new Map(),rates=new Map()
  const links=next.links.filter(l=>l.conductanceWK>0).map(l=>({...l,a:bodies.get(l.a),b:bodies.get(l.b)}))
  for(const {id,powerW} of next.sources){
    power.set(id,finite((power.get(id)??0)+powerW,'total powerW'))
    account(book,finite(powerW*dt,'source joules'))
  }
  // Uncoupled baths and a single isolated pair are exact over the whole duration.
  const coupled=links.length>0&&(links.length>1||ambient?.conductanceWK>0||next.sources.length>0)
  let count=1
  if(coupled){
    for(const {a,b,conductanceWK} of links)for(const end of [a,b]){
      rates.set(end.id,(rates.get(end.id)??0)+conductanceWK/end.heatCapacityJK)
    }
    let fastest=0
    for(const {id,heatCapacityJK} of next.bodies){
      fastest=Math.max(fastest,(rates.get(id)??0)+(ambient?.conductanceWK??0)/heatCapacityJK)
    }
    count=Math.ceil(dt/Math.min(dtMax,.1/fastest))
    if(!Number.isSafeInteger(count))throw RangeError('Heat step exceeds substep range')
  }
  const h=dt/count
  for(let i=0;i<count;i++){
    for(const l of links)pair(l,coupled?h/2:h)
    for(const b of next.bodies)environment(b,power.get(b.id)??0,ambient,h,book)
    if(coupled)for(let j=links.length-1;j>=0;j--)pair(links[j],h/2)
  }
  for(const [i,b] of next.bodies.entries()){
    book.storedJ+=b.heatCapacityJK*(b.tempC-state.bodies[i].tempC)
  }
  for(const n of Object.values(book))finite(n,'energy book')
  return {state:next,...book}
}

/*
 * One 100 ms step. Hoses carry flow from outlet to inlet. A tank gives
 * gravity head. With its intake open to the room a pump compresses air.
 * Ratings bound throughputs, including the sum of all branches at a tee.
 */
const dt=.1, epsilon=1e-10
const fraction=x=>Math.max(0,Math.min(1,x))
const networks=new WeakMap()

function network(c){
  const cached=networks.get(c.parts)
  if(cached&&cached.links===c.links)return cached.nodes
  const nodes=[],sources=new Map(),destinations=new Map()
  for(const p of c.parts){
    const spec=c.specs.get(p.id)
    if(spec.ports.inlet?.type!=='fluid')continue
    const n={p,r:spec.ratings,height:spec.size[1],next:[],connected:false}
    nodes.push(n)
    if(spec.ports.outlet?.type==='fluid')sources.set(p.id+'.outlet',n)
    destinations.set(p.id+'.inlet',n)
  }
  for(const {a,b} of c.links){
    const from=sources.get(a)??sources.get(b),to=destinations.get(a)??destinations.get(b)
    if(from&&to){from.next.push(to);to.connected=true}
  }
  networks.set(c.parts,{links:c.links,nodes})
  return nodes
}

function prepare(n,c){
  const {p:{id,kind,params},r}=n,q=n.q=c.signals[id]
  q.flowLps=q.pressureKPa=0
  n.users=0
  n.remaining=r.Lps??Infinity
  n.gain=0
  if(kind==='pump'){
    const drive=q.powered?fraction(q.plus/6)*fraction(q.in??1):0
    n.gain=r.kPa*drive
    n.remaining=r.Lps*drive
  }
  if(kind==='valve'){
    const hand=c.d.controls?.[id],steady=c.inputs?.get(id+'.in')?.endsWith('.plus')
    const open=fraction(q.in===undefined?hand??params?.open??1:q.powered?q.in*(steady?hand??1:1):0)
    q.open=open
    n.remaining=(r.Lps??1)*open
  }
  if(kind==='tap'){
    q.open=fraction(c.d.controls?.[id]??params?.open??1)
    n.remaining*=q.open
  }
  if(kind==='tank'){
    const saved=c.d.litres??={}
    q.litres=Math.max(0,Math.min(r.litres,saved[id]??r.litres*(params?.fill??1)))
    n.kPaPerLitre=9.81*n.height/r.litres
    q.pressureKPa=n.kPaPerLitre*q.litres
    q.inLps=0
    n.remaining=q.litres/dt
    n.receive={remaining:(r.litres-q.litres)/dt,users:0}
  }
  if(kind==='waterPiston'||kind==='airPiston'){
    const saved=c.d.extensionM??={}
    q.extensionM=Math.max(0,Math.min(r.strokeM,saved[id]??0))
    n.remaining=(r.strokeM-q.extensionM)*r.areaM2*1000/dt
  }
  if(kind==='waterWheel')q.watts=0
}

// Find one open route per outlet. A second pass can use a longer route
// after a short one fills. A tank ends a route even in a return circuit.
function routes(source,paths){
  const air=source.p.kind==='pump'
  const queue=[{n:source,pressure:air?source.gain:source.q.pressureKPa}]
  const seen=new Set([source])
  for(const step of queue){
    const {n,pressure}=step
    n.q.pressureKPa=Math.max(n.q.pressureKPa,pressure)
    if(n.remaining<=epsilon)continue
    const kind=n.p.kind
    if(kind==='tap'||kind==='sprinkler'||kind==='waterPiston'||kind==='airPiston'){
      paths.push(step)
      continue
    }
    const head=kind==='waterWheel'?pressure/2:pressure
    for(const next of n.next){
      const type=next.p.kind
      if(type==='tank'){
        if(air||head<=next.q.pressureKPa)continue
        // Returning the same water needs no spare capacity in the tank.
        const receiver=next===source?null:next.receive
        if(receiver&&receiver.remaining<=epsilon)continue
        // Gravity alone can only drain to equal head. Otherwise tanks
        // could exchange their entire contents back and forth each step.
        let limit=Infinity
        if(!step.pumped){
          const from=source.kPaPerLitre,to=next.kPaPerLitre
          const used=dt*(from*source.q.flowLps+to*next.q.inLps)
          limit=(head-next.q.pressureKPa-used)/(dt*(from+to))
        }
        if(limit>epsilon)paths.push({...step,tank:next,receiver,limit})
        continue
      }
      if(seen.has(next))continue
      if(air?['water','waterWheel','tap','sprinkler','waterPiston'].includes(type):type==='airPiston')continue
      if(type==='pump'&&!next.gain)continue
      seen.add(next)
      queue.push({n:next,pressure:head+next.gain,previous:step,pumped:step.pumped||next.gain>0})
    }
  }
}

// Divide unused capacity equally over all routes that need it. At least
// one pipe, source or destination reaches its limit in each pass.
function distribute(paths){
  for(const path of paths){
    for(let step=path;step;step=step.previous)step.n.users++
    if(path.receiver)path.receiver.users++
  }
  for(const path of paths){
    let rate=path.receiver?path.receiver.remaining/path.receiver.users:Infinity
    for(let step=path;step;step=step.previous)rate=Math.min(rate,step.n.remaining/step.n.users)
    path.rate=Math.min(rate,path.limit??Infinity)
  }
  // Commit together so a narrow branch cannot favour its next neighbour.
  for(const path of paths){
    const rate=path.rate
    if(path.receiver){
      path.receiver.remaining-=rate
      path.receiver.users--
    }
    if(path.tank)path.tank.q.inLps+=rate
    for(let step=path;step;step=step.previous){
      const n=step.n
      n.users--
      n.remaining-=rate
      n.q.flowLps+=rate
      if(n.p.kind==='waterWheel')n.q.watts+=step.pressure/2*rate
    }
  }
}

export function flow(c){
  const nodes=network(c)
  if(!nodes.length)return
  const sources=[]
  for(const n of nodes){
    prepare(n,c)
    if(n.p.kind==='tank'||n.p.kind==='pump'&&!n.connected)sources.push(n)
  }
  while(true){
    const paths=[]
    for(const source of sources)if(source.remaining>epsilon)routes(source,paths)
    if(!paths.length)break
    distribute(paths)
  }
  for(const {p:{id,kind},q,r,gain,connected} of nodes){
    if(kind==='tank'){
      q.litres=Math.min(r.litres,q.litres+dt*(q.inLps-q.flowLps))
      if(q.litres<epsilon)q.litres=0
      c.d.litres[id]=q.litres
      if(!q.litres)c.faults.push({part:id,port:'outlet',code:'empty',text:id+' has no water left'})
    }
    if(kind==='pump'&&gain&&!q.flowLps){
      const dry=connected&&!q.pressureKPa
      c.faults.push(dry?
        {part:id,port:'inlet',code:'dry',text:id+' has no supply at its inlet'}:
        {part:id,port:'outlet',code:'blocked',text:id+' has no open outlet for '+(connected?'water':'air')})
    }
    if(kind==='waterPiston'||kind==='airPiston'){
      q.forceN=q.pressureKPa*1000*r.areaM2
      // A spring returns the piston through its relief port when pressure falls away.
      q.extensionM=q.forceN?Math.min(r.strokeM,q.extensionM+dt*q.flowLps/(1000*r.areaM2)):
        Math.max(0,q.extensionM-r.strokeM*dt*2)
      c.d.extensionM[id]=q.extensionM
    }
    if(kind==='water')q.out=q.powered===false?0:Math.max(fraction(c.sensors[id]?.wet??0),Number(q.pressureKPa>0))
  }
}

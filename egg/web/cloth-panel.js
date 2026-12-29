// One triangulated piece of fabric. Its simulation belongs to the world, never a camera.
// Positions are packed world XYZ in metres. Edge numbering is part of save version 1.
export const rail={x:3.5,y:2.06,z:-3.85,width:1.32}
export const cols=13,rows=13
const count=cols*rows,spacing=rail.width/(cols-1),step=1/120
const initial=[],edges=[],faces=[],edgeIds=new Map()
for(let i=0;i<count;i++){
  const x=i%cols,y=Math.floor(i/cols)
  initial.push(rail.x+x*spacing-rail.width/2,rail.y-y*spacing,rail.z+.016*Math.sin(x*Math.PI/2))
}
function edge(i,j){
  if(i>j)return edge(j,i)
  const key=i*count+j
  if(!edgeIds.has(key)){
    const a=3*i,b=3*j
    edgeIds.set(key,edges.length)
    // Classify once from the undeformed grid, independent of folds and camera.
    const axis=j-i===1?0:j-i===cols?1:2
    edges.push({a,b,axis,length:Math.hypot(initial[a]-initial[b],initial[a+1]-initial[b+1],initial[a+2]-initial[b+2])})
  }
  return edgeIds.get(key)
}
function triangle(i,j,k){
  faces.push({i,j,k,ab:edge(i,j),bc:edge(j,k),ca:edge(k,i)})
}
for(let y=0;y<rows-1;y++)for(let x=0;x<cols-1;x++){
  const i=y*cols+x,j=i+1,k=i+cols,l=k+1
  if((x+y)%2){triangle(i,k,l);triangle(i,l,j)}
  else{triangle(i,k,j);triangle(j,k,l)}
}

// Drop any triangle with a broken side, including its now unsupported springs.
// Draw and solve use the same surviving topology, even for disconnected scraps.
const cache=new WeakMap()
export function clothTopology(c){
  let result=cache.get(c)
  if(result?.cuts===c.broken&&result.size===c.broken.length)return result
  const torn=new Set(c.broken),live=new Set(),indices=[],used=new Set()
  for(const {i,j,k,ab,bc,ca} of faces){
    if(torn.has(ab)||torn.has(bc)||torn.has(ca))continue
    indices.push(i,j,k)
    used.add(i).add(j).add(k)
    live.add(ab).add(bc).add(ca)
  }
  result={cuts:c.broken,size:c.broken.length,indices,used,live:[...live]}
  cache.set(c,result)
  return result
}

export function newCloth(){
  return {version:1,pos:initial.slice(),prev:initial.slice(),broken:[],rev:0,
    strength:1,grip:null,carry:0,quiet:0,weave:[1.08,1.08,1.2]}
}
const packed=v=>Array.isArray(v)&&v.length===3*count&&v.every(x=>Number.isFinite(x)&&Math.abs(x)<20)
const validIndex=(i,n)=>Number.isInteger(i)&&i>=0&&i<n
// Dimensionless failure multipliers [row, column, diagonal]. The diagonal is
// a mesh proxy for bias stretch, not a measured shear modulus.
function validWeave(w){
  const valid=x=>Number.isFinite(x)&&x>=.25&&x<=4
  return Array.isArray(w)&&w.length===3&&valid(w[0])&&valid(w[1])&&valid(w[2])
}
export function setWeave(c,w){
  if(w!==null&&!validWeave(w))throw new RangeError('Invalid cloth failure multipliers')
  if(w===null)delete c.weave
  else c.weave=w.slice()
  c.quiet=0
}
export function restoreCloth(s){
  if(s.practiceRoom)return
  const c=s.clothPanel
  if(c?.version!==1||!packed(c.pos)||!packed(c.prev)||!Array.isArray(c.broken)||
    c.broken.length>edges.length||!c.broken.every(i=>validIndex(i,edges.length))){
    s.clothPanel=newCloth()
    return
  }
  // Missing weave is a legacy save: retain its exact original failure behavior.
  if('weave' in c&&!validWeave(c.weave))delete c.weave
  if(!(c.strength>=.25&&c.strength<=4&&Number.isFinite(c.strength)))c.strength=1
  if(!Number.isSafeInteger(c.rev)||c.rev<0)c.rev=0
  if(!Number.isFinite(c.carry)||c.carry<0||c.carry>=step)c.carry=0
  if(!Number.isInteger(c.quiet)||c.quiet<0)c.quiet=0
  const g=c.grip
  if(!g||!Object.hasOwn(s.people,g.name)||!validIndex(g.index,count)||g.index<cols||
      !clothTopology(c).used.has(g.index)||![g.right,g.up,g.forward].every(v=>Number.isFinite(v)&&Math.abs(v)<2))c.grip=null
  for(let a=0;a<3*cols;a++)c.pos[a]=c.prev[a]=initial[a]
}
export function clothSnapshot(c){
  return c?{rev:c.rev,pos:c.pos.slice(),broken:c.broken.slice()}:null
}
const point=(c,i)=>({x:c.pos[3*i],y:c.pos[3*i+1],z:c.pos[3*i+2]})
const gap=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)
function eligible(p){
  return p&&!p.away&&!p.held&&!p.heldLeft&&!p.ride&&!p.fall&&!p.ground&&!p.seated&&
    !p.sitProgress&&!p.offer&&!p.recline&&!p.air&&!p.lower&&!p.goals?.right
}
// Pick from the deformed, remaining fabric in the right hand's forward reach.
// Turning, stepping sideways and pitching the view select different grips.
function choose(c,p){
  const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw),slope=Math.tan(Math.max(-.95,Math.min(.95,p.pitch||0)))
  let best=.24,index=-1
  for(const i of clothTopology(c).used){
    if(i<cols)continue
    const q=point(c,i),dx=q.x-p.x,dz=q.z-p.z,y=q.y-p.y+p.crouch
    const f=sn*dx-cs*dz,r=cs*dx+sn*dz
    if(f<.09||Math.hypot(f,r-.19,y-1.39)>.59)continue
    const error=Math.hypot(r-.18,y-1.34-slope*f)
    if(error<best){best=error;index=i}
  }
  return index
}

// The host's existing empty-handed Use button doubles as a pinch within reach.
// An explicit fire(id='cloth') uses the same contact gate for any body.
export function clothAction(s,n,p,a,end){
  const c=s.clothPanel
  if(!c||s.practiceRoom)return false
  const holding=c.grip?.name===n
  if(holding&&(a.op==='drop'&&a.hand!=='left'||a.op==='fire'&&(!a.id||a.id==='cloth'))){
    c.grip=null
    end(true,'Released the hanging cloth.')
    return true
  }
  if(a.op!=='fire'||a.id!=='cloth'&&(n!=='You'||a.id||a.to||p.held||p.heldLeft||p.ride))return false
  if(a.clothPoint==null){
    const i=eligible(p)?choose(c,p):-1
    if(i<0&&!a.id)return false
    if(i<0||c.grip){
      end(false,c.grip?'Someone is holding the cloth.':'Face the cloth within arm’s reach with free hands.')
      return true
    }
    a.clothPoint=i
  }
  const i=a.clothPoint
  if(!eligible(p)||c.grip||!clothTopology(c).used.has(i)||i<cols){
    end(false,'Lost contact with the cloth.')
    return true
  }
  const q=point(c,i),u=Math.min(1,a.t/.32),t=u*u*(3-2*u)
  // Measure last tick's solved hand, before asking for the next reach.
  if(u===1&&gap(q,p.hand)<.042){
    const dx=q.x-p.x,dz=q.z-p.z,sn=Math.sin(p.yaw),cs=Math.cos(p.yaw)
    c.grip={name:n,index:i,right:cs*dx+sn*dz,up:q.y-p.y+p.crouch,forward:sn*dx-cs*dz}
    end(true,'Holding the cloth. Step back to pull or put down to release.')
  }else if(a.t>.68)end(false,'Palm could not reach the cloth.')
  else for(const k of ['x','y','z'])p.hand[k]=a.origin[k]+(q[k]-a.origin[k])*t
  return true
}

// Borrow the ordinary goal solver for the pinch. Stage goals always take priority.
export function clothGoal(s,n,p){
  const c=s.clothPanel,g=c?.grip
  if(!g||g.name!==n)return
  if(!eligible(p)||p.action&&!['walk','sidestep','turn','tilt','hold','look'].includes(p.action.op)){
    c.grip=null
    return
  }
  const sn=Math.sin(p.yaw),cs=Math.cos(p.yaw)
  return {x:p.x+cs*g.right+sn*g.forward,y:p.y+g.up-p.crouch,z:p.z+sn*g.right-cs*g.forward,
    ease:0,palm:'in',fingers:[.79,.73,.69,.63,.6]}
}

function collide(pos,a,b){
  const dx=pos[a]-b.x,dy=pos[a+1]-Math.max(b.low,Math.min(b.high,pos[a+1])),dz=pos[a+2]-b.z
  const d2=dx*dx+dy*dy+dz*dz
  if(d2>=b.r*b.r)return
  // A palm starts inside the pinched vertex on release. Resolve its soft
  // contact over several passes instead of imparting a full-radius impulse.
  if(!d2){pos[a+2]+=b.limit;return}
  const d=Math.sqrt(d2),k=Math.min(b.limit,b.r-d)/d
  pos[a]+=k*dx;pos[a+1]+=k*dy;pos[a+2]+=k*dz
}

// Fixed-step damped Verlet with iterative distance constraints. Measure local
// tensile strain under load before each relaxation. Compression cannot tear.
function integrate(c,contacts,target){
  const {pos,prev}=c,top=clothTopology(c)
  const grip=target?3*c.grip.index:-1
  for(const i of top.used){
    if(i<cols)continue
    const a=3*i
    for(let k=a;k<a+3;k++){
      const x=pos[k],v=(x-prev[k])*.975
      prev[k]=x
      pos[k]+=v-(k===a+1?9.81*step*step:0)
    }
  }
  if(target){
    const dx=target.x-prev[grip],dy=target.y-prev[grip+1],dz=target.z-prev[grip+2]
    const t=Math.min(1,.035/(Math.hypot(dx,dy,dz)||1))
    pos[grip]=prev[grip]+t*dx;pos[grip+1]=prev[grip+1]+t*dy;pos[grip+2]=prev[grip+2]+t*dz
  }
  const weave=c.weave
  let peak=.29*c.strength,tear=-1
  for(let pass=0;pass<5;pass++){
    for(const i of top.used){
      const a=3*i
      if(i<cols||a===grip)continue
      for(const b of contacts)collide(pos,a,b)
      if(pos[a+1]<.012){
        pos[a+1]=prev[a+1]=.012
        prev[a]=pos[a];prev[a+2]=pos[a+2]
      }
    }
    const live=top.live
    for(let j=0;j<live.length;j++){
      const id=live[pass%2?live.length-1-j:j],{a,b,length}=edges[id]
      const dx=pos[b]-pos[a],dy=pos[b+1]-pos[a+1],dz=pos[b+2]-pos[a+2]
      const d=Math.sqrt(dx*dx+dy*dy+dz*dz)
      if(d<1e-8)continue
      const strain=d/length-1
      // Rank positive tensile overload by material direction. Compression cannot tear.
      const load=weave&&strain>0?strain/weave[edges[id].axis]:strain
      if(load>peak){peak=load;tear=id}
      const m=a>=cols*3&&a!==grip?1:0,n=b>=cols*3&&b!==grip?1:0
      if(!m&&!n)continue
      const k=.68*(d-length)/(d*(m+n))
      if(m){pos[a]+=dx*k;pos[a+1]+=dy*k;pos[a+2]+=dz*k}
      if(n){pos[b]-=dx*k;pos[b+1]-=dy*k;pos[b+2]-=dz*k}
    }
  }
  if(tear>=0){
    c.broken.push(tear)
    if(c.grip&&!clothTopology(c).used.has(c.grip.index))c.grip=null
  }
  let still=tear<0
  for(const i of top.used){
    const a=3*i
    if(Math.abs(pos[a]-prev[a])>.0002||Math.abs(pos[a+1]-prev[a+1])>.0002||
        Math.abs(pos[a+2]-prev[a+2])>.0002){still=false;break}
  }
  c.quiet=still?c.quiet+1:0
  c.rev++
}

// A motionless hand or torso can remain against the panel. Wake on a changed
// load (including a release), without streaming unchanged geometry forever.
const resting=new WeakMap()
function loadKey(contacts,target,c){
  if(!contacts.length&&!target)return ''
  const mm=x=>Math.round(x*1000)
  const values=target?[c.grip.index,mm(target.x),mm(target.y),mm(target.z)]:[]
  for(const b of contacts)values.push(mm(b.x),mm(b.z),mm(b.low),mm(b.high))
  return values.join(',')
}
export function stepCloth(s,dt){
  const c=s.clothPanel
  if(!c||s.practiceRoom)return
  const contacts=[]
  let target=null
  if(c.grip){
    const p=s.people[c.grip.name]
    if(p&&!p.away&&p.hand&&gap(point(c,c.grip.index),p.hand)<.32&&gap(p.hand,rail)<2.5)target=p.hand
    else c.grip=null // Teleport, interrupted grip or removed body.
  }
  for(const n in s.people){
    const p=s.people[n]
    if(p.away||p.ride||p.y>rail.y||Math.abs(p.x-rail.x)>1.85||Math.abs(p.z-rail.z)>1.65)continue
    const low=p.y+.81-p.crouch,high=p.y+1.42-p.crouch
    if(Math.abs(p.z-rail.z)<.62&&Math.abs(p.x-rail.x)<1.1)
      contacts.push({x:p.x,z:p.z,low,high,r:.225,limit:.045})
    for(const q of [p.hand,p.left]){
      if(q===p.hand&&p.action?.clothPoint!=null)continue
      if(q&&q!==target&&Math.abs(q.z-rail.z)<.5&&Math.abs(q.x-rail.x)<1)
        contacts.push({x:q.x,z:q.z,low:q.y,high:q.y,r:.075,limit:.004})
    }
  }
  if(c.quiet>=45){
    if(loadKey(contacts,target,c)===resting.get(c))return
    c.quiet=0
  }
  c.carry+=dt
  while(c.carry+1e-10>=step){
    c.carry=Math.max(0,c.carry-step)
    const grip=c.grip
    integrate(c,contacts,grip?target:null)
    if(grip&&!c.grip)s.people[grip.name].touch='The cloth tore loose.'
    if(c.quiet>=45){
      resting.set(c,loadKey(contacts,c.grip?target:null,c))
      c.carry=0
      break
    }
  }
}

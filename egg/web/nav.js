// Finding a way on foot across the whole land: through the door, around things, up a step.
import {land} from './places.js'
import {floorAt} from './grid.js'

const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)
export const zone=p=>Math.abs(p.x)<1.8&&p.z>6.75&&p.z<=land.gate+.3?'deck':Math.hypot(p.x,p.z)<land.shell?'in':'out'
const doorIn={x:0,z:5.9,pass:.45},doorOut={x:0,z:12.1,pass:.6}
export const home={x:0,z:.4,near:1.3},walkPace=1.55
export function legs(from,goal){
  const a=zone(from),b=zone(goal),list=[]
  if(a!==b){
    if(a==='in')list.push(doorIn)
    if(a==='out')list.push(doorOut)
    if(b==='out'&&a!=='out')list.push(doorOut)
    if(b==='in'&&a!=='in')list.push(doorIn)
  }
  list.push(goal)
  return list
}
// Estimate from the same doorway legs as walk(). Obstacles and stops can add time.
export function tripDistance(from,goal){
  let metres=0
  for(const to of legs(from,goal)){metres+=dist(from,to);from=to}
  return metres
}
export function homeTrip(p){
  const metres=Math.max(0,tripDistance(p,home)-home.near)
  return {metres:Math.round(metres),seconds:Math.round(metres/walkPace)}
}
// Walk a straight line in thought. Heights follow the ground, so steps count as walkable.
export function straight(s,n,a,b,free,y=0){
  const d=dist(a,b),count=Math.ceil(d/.16)
  for(let i=1;i<=count;i++){
    const x=a.x+(b.x-a.x)*i/count,z=a.z+(b.z-a.z)*i/count
    if(!free(x,z,y))return false
    y=floorAt(s,x,z,y)
  }
  return true
}
// A* over half-metre squares. Bounded work: a hopeless goal costs a few milliseconds.
export function plan(s,n,p,goal,near,free,limit=5200,exact=free){
  const size=.5,span=2*Math.ceil(land.edge/size)+3,id=(i,j)=>i*span+j,ci=v=>Math.floor(v/size),mid=i=>(i+.5)*size
  // Octile distance matches the eight possible steps. A goal bias on long
  // trips avoids exhausting the search on equivalent paths. Keep the local
  // search unbiased for tight detours around the Egg and arena.
  const far=dist(p,goal)>60
  const estimate=(x,z)=>{
    const a=Math.abs(x-goal.x),b=Math.abs(z-goal.z)
    return far?1.2*(Math.max(a,b)+(Math.SQRT2-1)*Math.min(a,b)):Math.hypot(a,b)
  }
  const start={i:ci(p.x),j:ci(p.z),x:p.x,z:p.z,y:p.y,g:0},heap=[],best=new Map([[id(start.i,start.j),0]])
  const push=q=>{let i=heap.push(q)-1;while(i){const u=(i-1)>>1;if(heap[u].f<=q.f)break;heap[i]=heap[u];i=u}heap[i]=q}
  const pop=()=>{const top=heap[0],q=heap.pop();if(heap.length){let i=0;for(;;){let c=2*i+1;if(c>=heap.length)break;if(c+1<heap.length&&heap[c+1].f<heap[c].f)c++;if(heap[c].f>=q.f)break;heap[i]=heap[c];i=c}heap[i]=q}return top}
  start.f=dist(p,goal);push(start)
  let end=null,close=start,count=0,appendGoal=near<.2
  while(heap.length&&count++<limit){
    const here=pop(),d=dist(here,goal)
    if(here.g>best.get(id(here.i,here.j))+1e-9)continue
    if(far)best.set(id(here.i,here.j),-1) // Don't reopen settled cells on a long detour.
    if(d<dist(close,goal))close=here
    if(d<=Math.max(near,size*.75)){end=here;break}
    // A 20 cm approach can fall between cells beside a corner. Keep the last
    // waypoint and append the target only when the remaining step is clear.
    if(near<=.2&&d<size*1.7&&straight(s,n,here,goal,exact,here.y||0)){
      end=here;appendGoal=true;break
    }
    for(let di=-1;di<=1;di++)for(let dj=-1;dj<=1;dj++){
      if(!di&&!dj)continue
      const i=here.i+di,j=here.j+dj,x=mid(i),z=mid(j),g=here.g+Math.hypot(di,dj)*size,k=id(i,j)
      if(best.has(k)&&best.get(k)<=g+1e-9)continue
      if(!free(x,z,here.y))continue
      const y=floorAt(s,x,z,here.y)
      // The first step starts at an exact place, often right at an edge, so all of it has to be free.
      if(here===start?!straight(s,n,start,{x,z},exact,start.y||0):[.25,.5,.75].some(f=>!free(here.x+(x-here.x)*f,here.z+(z-here.z)*f,Math.max(y,here.y))))continue
      if(di&&dj&&(!free(mid(here.i+di),here.z,here.y)||!free(here.x,mid(here.j+dj),here.y)))continue
      best.set(k,g);push({i,j,x,z,y,g,f:g+estimate(x,z),up:here})
    }
  }
  if(!end)return {path:null,close}
  const chain=[];for(let q=end;q.up;q=q.up)chain.unshift(q)
  if(appendGoal)chain.push({x:goal.x,z:goal.z,y:chain.at(-1)?.y||0})
  // Cut corners where the straight way is just as free.
  const path=[];let from=start
  while(chain.length){
    let k=0
    for(let i=Math.min(chain.length-1,16);i>0;i--)if(straight(s,n,from,chain[i],free,from.y||0)){k=i;break}
    from=chain[k];path.push({x:from.x,z:from.z});chain.splice(0,k+1)
  }
  return {path,close}
}

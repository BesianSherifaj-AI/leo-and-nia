import {arenaSpace} from './arenaSite.js'
import {land,pond,trees,treeHidden,arenaClear,arenaSite} from './places.js'
const loop=(x,z,rx,rz,n,wave=0)=>Array.from({length:n+1},(_,i)=>{
  const a=i*2*Math.PI/n
  return [x+rx*Math.sin(a),z+rz*Math.cos(a)+wave*Math.sin(2*a)]
})
export const firstRoads=[{id:'ring',kind:'ring',width:3.1,points:loop(0,0,47.5,47.5,160),by:'You'},
  {id:'approach',kind:'street',width:3.1,points:[[0,27],[0,47.5]],by:'You'}]
export function roadTool(s,who,o={}){
  const {kind}=o,fail=text=>({ok:false,text})
  const roads=s.roads??=structuredClone(firstRoads)
  if(kind==='remove'){
    const i=roads.findIndex(r=>r.id===o.id)
    if(i<0)return fail('No such road.')
    if(who!=='You'&&roads[i].by!==who)return fail('Only the maker or host can remove this road.')
    roads.splice(i,1);s.roadRev=(s.roadRev||0)+1
    return {ok:true,text:'Removed '+o.id,id:o.id}
  }
  if(!['path','street','crossing','sign','lamp','parking','ring','circuit'].includes(kind))return fail('Unknown road piece.')
  if(roads.length>=96)return fail('There are already 96 road pieces.')
  let points=o.points??[]
  if(!Array.isArray(points)||points.length>192||points.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)))return fail('Use [x,z] pairs in metres.')
  if(kind==='ring')points=loop(0,0,47.5,47.5,160)
  if(kind==='circuit'){
    // Only the original arena needs the extra 15 cm. Explicit centres stay exact.
    const original=s.arenaSite?.x===arenaSite.x&&s.arenaSite?.z===arenaSite.z
    const [x,z]=points[0]||[-19,original?4.15:4]
    points=loop(x,z,6.3,4.8,76,1.3)
  }
  const line=['street','path','ring','circuit'].includes(kind)
  if(line?points.length<2:points.length!==1)return fail(line?'Give a start and end.':'Give one location.')
  const w=Math.max(.6,Math.min(6,Number.isFinite(o.width)?o.width:kind==='path'?1.2:kind==='circuit'?2.4:3.1))
  const margin=kind==='lamp'||kind==='sign'?.16:kind==='parking'?2.9:w*.5
  const apron=kind==='parking'?3.1:kind==='sign'?.65:kind==='lamp'?.35:margin
  for(let i=0;i<points.length;i++){
    const [x,z]=points[i],[u,v]=points[i+1]||points[i],d=Math.hypot(u-x,v-z)
    if(s.arenaSite){
      const dx=s.arenaSite.x-x,dz=s.arenaSite.z-z
      const t=d?Math.max(0,Math.min(1,(dx*(u-x)+dz*(v-z))/(d*d))):0
      if(Math.hypot(dx-t*(u-x),dz-t*(v-z))<=arenaClear+apron)return fail(arenaSpace(s,margin*2))
    }
    if(i+1<points.length&&d<.05)return fail('Road points are too close together.')
    if(Math.hypot(x,z)>land.edge-margin)return fail('Outside the land.')
    for(let j=0;j<=Math.ceil(d*2);j++){
      const a=j/Math.max(1,Math.ceil(d*2)),X=x+(u-x)*a,Z=z+(v-z)*a
      if(Math.hypot(X,Z)<land.shell+margin||Z>0&&Z<11+margin&&Math.abs(X)<1.8+margin||Math.hypot(X-pond.x,Z-pond.z)<pond.r+margin)return fail('This crosses the Egg, deck or pond.')
      if(trees.some((t,k)=>Math.abs(t.x-X)<margin+.12&&Math.hypot(t.x-X,t.z-Z)<margin+.12&&!treeHidden(s,k)))return fail('A tree is in the way.')
    }
  }
  const id='rd'+(s.roadRev=(s.roadRev||0)+1)
  roads.push({id,by:who,kind,width:w,points:structuredClone(points),yaw:Number.isFinite(o.yaw)?o.yaw:0})
  return {ok:true,id,text:'Placed '+kind+' '+id+'.'}
}
export function onRoad(s,x,z){
  for(const r of s.roads||firstRoads){
    if(r.kind==='ring'){if(Math.abs(Math.hypot(x,z)-47.5)<r.width/2)return true;continue}
    if(r.kind==='parking'&&Math.hypot(x-r.points[0][0],z-r.points[0][1])<2)return true
    if(r.kind==='path')continue
    for(let i=1;i<r.points.length;i++){
      const [a,b]=r.points[i-1],[c,d]=r.points[i],u=c-a,v=d-b
      const k=Math.min(1,Math.max(0,((x-a)*u+(z-b)*v)/(u*u+v*v)))
      if((x-a-u*k)**2+(z-b-v*k)**2<r.width*r.width*.25)return true
    }
  }
  return false
}

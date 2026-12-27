import {originalRoads} from '../../web/roads.js'
// Seeded toy saves only. Shared by migration tests and the six-view proof.
import {arenaShot} from '../../web/arenaStream.js'
import {Vector3} from '../../web/vendor/three.module.min.js'
import {trees,pond,pitch,arenaSite,courtPoint} from '../../web/places.js'

export function populate(s,seed){
  delete s.arenaSite
  // This is a pre-expansion save, without the new gate lane through the western pocket.
  if(seed>=8)s.roads=structuredClone(originalRoads)
  let r=341720+seed
  const random=()=>((r=(Math.imul(r,1664525)+1013904223)>>>0)/4294967296)
  const cells=s.grid.cells={},plots=s.grid.makes=[]
  function house(x,z,w,d,h){
    x=Math.round(x*2-w/2);z=Math.round(z*2-d/2)
    const id=plots.length+1
    plots.push({x,z,w,d,id,by:'Leo',name:'House '+id,done:true,log:[]})
    for(let i=0;i<w;i++)for(let j=0;j<d;j++)for(let y=0;y<h;y++){
      const roof=y===h-1,wall=!i||!j||i===w-1||j===d-1
      if(!wall&&!roof&&y)continue
      if(j===d-1&&Math.abs(i-w/2)<1&&y>0&&y<5&&!roof)continue
      const glass=wall&&y>=2&&y<=3&&(i+j)%5>=2
      const kind=roof?'stone':!y?'plank':glass?'glass':id%3?'brick':'cream'
      cells[[x+i,y,z+j]]=[kind,0,0,0]
    }
  }
  if(seed && seed<8)house(-11.5,-13,12,10,7)
  if(seed>=2&&seed<8)house(8,-18,8,7,6)
  if(seed>=8){
    // Nearly full has a single small pocket. A second version fills it as well.
    for(let i=-14;i<=14;i++)for(let j=-14;j<=14;j++){
      const x=i*9+random()-.5,z=j*9+random()-.5
      if(Math.hypot(x,z)>127||Math.hypot(x,z)<10||Math.abs(x)<3&&z<15&&z>0)continue
      if(Math.hypot(x-pond.x,z-pond.z)<6||Math.abs(x)<9&&Math.abs(z-pitch.z)<7||Math.abs(Math.hypot(x,z)-47.5)<3.1)continue
      if(seed===8&&Math.hypot(x+25,z+17)<13.2)continue
      house(x,z,3,3,4)
    }
    if(seed===8)for(let i=0;i<12;i++){
      const angle=i*Math.PI/6
      house(-25+12.8*Math.cos(angle),-17+12.8*Math.sin(angle),3,3,4)
    }
  }else{
    for(let k=0;k<350&&plots.length<6+seed*2;k++){
      const angle=random()*Math.PI*2,radius=13+random()*30
      const x=radius*Math.sin(angle),z=radius*Math.cos(angle)
      if(!seed&&Math.hypot(x-arenaSite.x,z-arenaSite.z)<17)continue
      if(Math.abs(x)<4||Math.hypot(x-pond.x,z-pond.z)<8||Math.hypot(x-pitch.x,z-pitch.z)<10)continue
      if(plots.some(p=>Math.hypot(x-(2*p.x+p.w)/4,z-(2*p.z+p.d)/4)<8))continue
      house(x,z,7+Math.floor(random()*4),7+Math.floor(random()*3),6)
    }
  }
  s.grid.felled=trees.flatMap((t,i)=>plots.some(p=>Math.abs(t.x-(2*p.x+p.w)/4)<p.w/4+.5&&Math.abs(t.z-(2*p.z+p.d)/4)<p.d/4+.5)?[i]:[])
  s.grid.makeId=plots.length
  return s
}
export default function scenario(s,{engine,query,report}){
  const seed=Number(query.get('seed'))
  engine.upgrade(populate(s,seed))
  const a=s.arenaSite
  report.site=a
  query.set('wait','2300')
  for(const [i,n] of ['Leo','Nia'].entries()){
    Object.assign(s.people[n],courtPoint(a,i?1.15:-1.15,0),{yaw:(i?-1:1)*Math.PI/2-a.yaw})
    engine.snapPose(s,n)
  }
  s.people.You.away=true
  const shot=arenaShot(s,Vector3)
  if(query.has('above')){
    const x=a.x*.55,z=a.z*.55
    shot.pos.set(x,56,z+3)
    shot.target.set(x,0,z)
    shot.fov=51
  }
  query.set('pos',shot.pos.toArray().join())
  query.set('at',shot.target.toArray().join())
  query.set('fov',shot.fov)
}

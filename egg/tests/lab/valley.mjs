// In-memory, pre-expansion fixture. All original lots, a brick house on the
// original mat and a saved null. No access to a live worker or a save file.
import {originalRoads} from '../../web/roads.js'
import {vehicleTool,vehicleGear} from '../../web/vehicle.js'
import {courtPoint} from '../../web/places.js'
export function fullValley(s){
  delete s.landVersion
  s.arenaSite=null
  s.roads=structuredClone(originalRoads)
  s.world=Array.from({length:53},(_,lot)=>{
    const cells=[],h=3+lot%4
    for(let i=1;i<9;i++)for(let j=1;j<9;j++){
      if(i===1||i===8||j===1||j===8)for(let y=0;y<h;y++){
        if(i===4&&j===1&&y<2)continue
        cells.push([i,y,j,y===1&&(i+j)%3===0?'#7ca9b1':['#d5b894','#e0d4b7','#aa7658'][lot%3]])
      }
      cells.push([i,h+Math.min(i-1,8-i),j,lot%2?'#9a5444':'#6c6c69'])
    }
    return {lot,id:++s.serial,by:'Leo',at:0,cells,name:'House '+(lot+1)}
  })
  for(let i=-29;i<-17;i++)for(let j=-32;j<-20;j++)for(let y=0;y<8;y++){
    if(y===7||i===-29||i===-18||j===-32||j===-21)s.grid.cells[[i,y,j]]=[y===7?'stone':'brick',0,0,0]
  }
  s.grid.felled=[2,13,48,98]
  s.open=true
  return s
}
export function onLoop(s,at=0){
  const points=s.roads.find(r=>r.id==='outer').points
  const [x,z]=points[at],[u,v]=points[at+1]
  const yaw=Math.atan2(u-x,z-v)
  const r=vehicleTool(s,'Leo',{kind:'electric',x,z,yaw})
  if(!r.ok)throw Error(r.text)
  const car=s.things.at(-1)
  car.rider='Leo';car.belts={[-1]:true}
  Object.assign(s.people.Leo,{x,z,yaw,ride:car.id})
  return car
}
export default async function setup(s,{query,engine,report}){
  engine.upgrade(fullValley(s))
  s.time=80
  const site=s.arenaSite
  report.site=site
  if(query.has('series')){
    const {views}=await import('./room-review.mjs')
    const {polar,belt}=await import('../../web/valley.js')
    function from(a,offset,x,z,fov=62){
      const [u,v]=polar(a,belt(a)+offset)
      return [[u,1.68,v],[x,1.38,z],fov]
    }
    Object.assign(views,{
      gate:from(-.391,.75,site.x,site.z,66),tarn:from(1.843,-1.94,69.4,-19.1,56),
      grapes:from(.237,1.54,37,90,59),wood:from(-1.17,1.3,-80,56,62),
      lavender:from(2.838,1.55,24,-96),avenue:from(-.53,.5,-34,80),
      orchard:from(.148,-1.5,26,91),east:from(1.132,-1,43,20)
    })
  }
  if(query.has('drive')){
    const t=onLoop(s,Number(query.get('index')||0))
    engine.enqueue(s,'Leo',[{op:'drive',command:'outer',kmh:32}])
    let travel=0
    for(let i=0;i<1000&&travel<Number(query.get('drive'));i++){
      const {x,z}=t
      engine.tick(s,1/60)
      travel+=Math.hypot(x-t.x,z-t.z)
    }
    report.travel=travel
    s.gear={[t.id]:vehicleGear(t)}
    const u=Math.sin(t.yaw),v=-Math.cos(t.yaw)
    query.set('pos',[t.x-u*6.3+v*1.8,2.45,t.z-v*6.3-u*1.8])
    query.set('at',[t.x+u*3,.94,t.z+v*3])
  }else if(query.has('gate')){
    for(const [i,n] of ['Leo','Nia'].entries()){
      Object.assign(s.people[n],courtPoint(site,i?-1.3:1.3,5),{yaw:site.yaw})
      engine.snapPose(s,n)
    }
    const pos=courtPoint(site,6,19),at=courtPoint(site,0,1.5)
    query.set('pos',[pos.x,4.2,pos.z]);query.set('at',[at.x,2.15,at.z])
  }
}

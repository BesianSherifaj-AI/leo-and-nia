// Run from Node with no renderer. Only the GLB transport and bitmaps are
// substituted. Both the pose controls and the portrait neck are real.
import {readFile} from 'node:fs/promises'
import {Scene,Triangle,Vector3} from '../../../web/vendor/three.module.min.js'
import {cases,fixture,pose} from './pose-set.mjs'

const request=globalThis.fetch
globalThis.self=globalThis
globalThis.ProgressEvent??=class{}
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}})
globalThis.fetch=async r=>{
  const url=new URL(r.url||r)
  if(url.protocol==='blob:')return request(r)
  if(url.protocol!=='file:')throw Error('Local assets only')
  return new Response(await readFile(url))
}

function clearance({meshes}){
  const neck=meshes.find(m=>m.name==='Near_Neck')
  const shirt=meshes.find(m=>m.name==='Near_Shirt')
  const {index,attributes}=neck.geometry
  const point=(m,i)=>m.getVertexPosition(i,new Vector3()).applyMatrix4(m.matrixWorld)
  const skin=Array.from({length:attributes.position.count},(_,i)=>point(neck,i))
  const t=new Triangle(),q=new Vector3(),rim=shirt.geometry.attributes
  let low=Infinity,high=0,count=0
  for(let i=0;i<rim.uv.count;i++){
    if(Math.abs(rim.uv.getY(i)-.995)>.00001||rim.position.getY(i)<1.30)continue
    const p=point(shirt,i)
    let best=Infinity
    for(let j=0;j<index.count;j+=3){
      t.set(skin[index.getX(j)],skin[index.getX(j+1)],skin[index.getX(j+2)])
      best=Math.min(best,t.closestPointToPoint(p,q).distanceToSquared(p))
    }
    count++
    low=Math.min(low,best)
    high=Math.max(high,best)
  }
  if(count!==51)throw Error('Missing binding or portrait')
  return [low,high].map(x=>Math.round(Math.sqrt(x)*1e5)/100)
}

for(const outfit of ['casual','sporty','evening']){
  const pair=await fixture(new Scene(),outfit,{createHair:null})
  const report={outfit,checks:0,contact:{palm:0,sole:0},issues:[],crossings:[],peaks:{},gap:{}}
  for(const entry of cases)for(const [i,resident] of pair.entries()){
    pose(resident,entry,i,report,true)
    report.checks++
    const [min,max]=clearance(resident.b)
    const range=report.gap[resident.n]??={min:Infinity,max:0}
    range.min=Math.min(range.min,min)
    if(max>range.max)Object.assign(range,{max,pose:entry[0]})
  }
  for(const [name,range] of Object.entries(report.gap)){
    if(range.max>8||range.min<=0)report.issues.push([name,'binding clearance',range])
  }
  delete report.peaks
  console.log(JSON.stringify(report))
  if(report.issues.length||report.crossings.length)process.exitCode=1
  for(const {b} of pair)b.dispose()
}

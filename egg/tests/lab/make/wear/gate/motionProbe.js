// Lab only. Measure the vertex shader's final positions, including the
// turned facings and stitches. Never upload or read back on the live page.
import * as T from '../../../../../web/vendor/three.module.min.js'
import * as engine from '../../../../../web/engine.js'
import {fixture,controller} from '../../gate2-poses.mjs'
import {motionMap} from '../../../../../web/wearMotion.js'
import {sequence,durations} from './sequence.js'

const sets=[['tee','jeans','sneakers'],['knit-top','slim-jeans','boots'],
  ['summer-dress','boots'],['hoodie','jeans','sneakers']]
const V=T.Vector3,M=T.Matrix4
const at=(b,key,inv)=>new V().setFromMatrixPosition(b.bones[key].matrixWorld).applyMatrix4(inv)
function prepare(mesh,b){
  const name=mesh.name.slice(5),geo=mesh.geometry,{position:p,trim}=geo.attributes
  const cuff=[[],[]],hem=[],used=[...new Set(geo.index.array)]
  const dress=name==='summer-dress'
  const links=[['pelvis','spine_01'],['spine_01','spine_02'],['spine_02','spine_03'],['spine_03','neck_01'],['neck_01','head']]
  for(const s of ['_l','_r']){
    links.push(['upperarm'+s,'lowerarm'+s],['lowerarm'+s,'hand'+s],['clavicle'+s,'upperarm'+s])
    links.push(['hand'+s,'middle_01'+s],['thigh'+s,'calf'+s],['calf'+s,'foot'+s],['foot'+s,'ball'+s])
  }
  const bones=links.filter(([k,j])=>b.rest[k]&&b.rest[j]).map(([k,j])=>({
    k,j,bone:b.bones[k],prev:new M(),delta:new M()
  }))
  const pt=new V(),q=new V()
  for(const i of used){
    const x=p.getX(i)
    if(trim.getY(i)===0&&trim.getX(i)>.999&&Math.abs(x+.015)>.085&&name!=='hoodie')
      cuff[x>-.015?0:1].push(i)
  }
  if(name!=='hoodie'&&!name.includes('jeans')&&cuff.some(r=>!r.length))throw Error('Missing cuff '+name)
  if(dress){
    const edges=new Map(),ids=geo.index.array
    for(let i=0;i<ids.length;i+=3)for(let j=0;j<3;j++){
      const a=ids[i+j],c=ids[i+(j+1)%3]
      if(trim.getY(a)!==2||trim.getY(c)!==2||p.getY(a)>.56||p.getY(c)>.56)continue
      const k=Math.min(a,c)*65536+Math.max(a,c)
      if(edges.has(k))edges.delete(k)
      else edges.set(k,[a,c])
    }
    // The main hem is the largest closed boundary, excluding the facing.
    const adj=new Map()
    for(const [a,c] of edges.values())for(const [u,v] of [[a,c],[c,a]]){
      if(!adj.has(u))adj.set(u,[])
      adj.get(u).push(v)
    }
    const seen=new Set()
    for(const a of adj.keys())if(!seen.has(a)){
      const group=[a];seen.add(a)
      for(const i of group)for(const j of adj.get(i))if(!seen.has(j)){seen.add(j);group.push(j)}
      if(group.length>hem.length)hem.splice(0,hem.length,...group)
    }
    if(hem.length<50)throw Error('Missing dress edge')
  }
  const carried=new Float32Array(p.count*3),which=new Int16Array(p.count)
  let last
  return {name,read(cur,inv){
    for(const r of bones){
      const m=new M().multiplyMatrices(inv,r.bone.matrixWorld)
      r.start=new V().setFromMatrixPosition(m)
      r.axis=at(b,r.j,inv).sub(r.start)
      r.invLength=1/Math.max(.000001,r.axis.lengthSq())
      r.delta.copy(m).multiply(r.prev.invert())
      r.prev.copy(m)
    }
    let peak=0,worst=0,absolute=0,nearest
    const span=new V()
    if(last)for(const i of used){
      const j=i*4
      pt.fromArray(cur,j)
      // Find the closest posed segment. Use that same bone at BOTH
      // endpoints of the interval, so a change of nearest bone cannot
      // by itself introduce a discontinuity.
      let near=Infinity,best
      for(let k=0;k<bones.length;k++){
        const r=bones[k]
        span.subVectors(pt,r.start)
        const u=Math.max(0,Math.min(1,span.dot(r.axis)*r.invLength))
        const gap=span.addScaledVector(r.axis,-u).lengthSq()
        if(gap<near){near=gap;best=r;which[i]=k}
      }
      const d=pt.distanceToSquared(q.fromArray(last,j).applyMatrix4(best.delta))
      q.toArray(carried,i*3)
      if(d>peak){worst=i;peak=d;nearest=best.k}
      absolute=Math.max(absolute,pt.distanceToSquared(q.fromArray(last,j)))
    }
    // If each endpoint stays within 12 mm of its transported point,
    // the triangle inequality also bounds the length of the shared edge.
    // Record the worst conflicting pair without excluding it from the gate.
    let spread=0,edge=null
    const idx=geo.index.array
    if(last)for(let j=0;j<idx.length;j++){
      const a=idx[j],c=idx[j%3===2?j-2:j+1]
      if(which[a]===which[c])continue
      const demand=pt.fromArray(carried,3*a).distanceTo(q.fromArray(carried,3*c))
      const was=pt.fromArray(last,4*a).distanceTo(q.fromArray(last,4*c))
      if(demand-was>spread){
        spread=demand-was
        edge=[a,c,bones[which[a]].k,bones[which[c]].k,was*1000,demand*1000,
          pt.fromArray(cur,4*a).distanceTo(q.fromArray(cur,4*c))*1000]
      }
    }
    const result={spread:spread*1000,edge,peak:Math.sqrt(peak)*1000,index:worst,bone:nearest||null,
      zone:trim.getY(worst),absolute:Math.sqrt(absolute)*1000}
    if(cuff[0].length)result.cuff=cuff.map((rim,j)=>{
      const side=j?'r':'l',a=at(b,'upperarm_'+side,inv),axis=at(b,'lowerarm_'+side,inv).sub(a).normalize()
      const center=new V()
      for(const i of rim)center.add(q.fromArray(cur,i*4))
      return center.divideScalar(rim.length).sub(a).dot(axis)*1000
    })
    if(hem.length){
      const box=new T.Box3()
      let speed=0,y=0
      for(const i of hem){
        pt.fromArray(cur,i*4);box.expandByPoint(pt);y+=pt.y
        if(last)speed=Math.max(speed,pt.distanceTo(q.fromArray(last,i*4))*60)
      }
      const span=box.getSize(q)
      result.hem=[y/hem.length*1000,span.x*1000,span.z*1000,speed,box.min.y*1000]
    }
    last=cur
    return result
  }}
}
export async function measure(sample,send,subset){
  const pair=await fixture(new T.Scene(),'casual',{createHead:null,createHair:null})
  const output=[]
  for(const [k,ids] of sets.entries()){
    if(subset[0]&&!subset[0].includes(String(k)))continue
    const person=pair[Number(k===1||k===2)],{n,b}=person
    if(!await b.wear.set(ids))throw Error(ids.join())
    const meshes=b.wear.meshes.filter(m=>!/(sneakers|boots)/.test(m.name)&&(k!==3||m.name==='Wear_hoodie'))
    for(const [action,count] of Object.entries(durations)){
      if(subset[1]&&!subset.slice(1).includes(action))continue
      const run=sequence(engine,n,action),{p,s}=run,update=controller(person)
      const advance=()=>update(p,{s,name:n,t:s.time,dt:1/60,alive:true})
      for(let j=0;j<12;j++)advance()
      const records=meshes.map(mesh=>prepare(mesh,b)),frames=[]
      let knees
      for(let j=0;j<=count;j++){
        if(j){run.step();advance()}
        const inv=b.model.matrixWorld.clone().invert()
        const next=['calf_l','calf_r'].map(key=>at(b,key,inv))
        const speed=knees?Math.max(...next.map((v,i)=>v.distanceTo(knees[i])))*60:0
        knees=next
        const row=meshes[0].geometry.attributes.seamAO.getX(0)>>8
        const off=row*motionMap.image.width*4
        const signal=Array.from(motionMap.image.data.slice(off,off+12))
        const data={j,speed,signal,knees:next.map(q=>q.toArray()),hip:at(b,'pelvis',inv).toArray(),
          gait:motionMap.image.height>64?Array.from(motionMap.image.data.slice(off+64*52,off+64*52+4)):[],progress:p.sitProgress||0,crouch:p.crouch||0,z:p.z,yaw:p.yaw}
        for(const [index,r] of records.entries())data[r.name]=r.read(sample(meshes[index]),inv)
        frames.push(data)
      }
      const key=ids[0]+'-'+action+'.json'
      await send(key,JSON.stringify(frames))
      output.push(key)
    }
  }
  for(const {b} of pair)b.dispose()
  await send('poses.json',JSON.stringify(output))
}

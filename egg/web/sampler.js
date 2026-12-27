// The index costs no decoded audio. Fetch an instrument only when requested,
// then decode individual keys into one least-recently-used cache per context.
import {samples} from './samples/bank.js'

const byName=new Map()
for(const row of samples){
  if(!byName.has(row.instrument))byName.set(row.instrument,[])
  byName.get(row.instrument).push(row)
}
const equivalents={35:36,43:41,47:45,48:45,50:45}
export function recording(name,midi,v,start=0){
  if(name==='clap')midi=74
  if(name==='drums')midi=equivalents[midi]??midi
  const list=byName.get(name)
  if(!list)return
  const kit=name==='drums'||name==='clap'
  const rr=Math.abs(Math.floor(start*1000+start*17))%2
  let best,cost=Infinity
  for(const r of list){
    const delta=Math.abs(r.midi-midi)
    if(delta>(kit?0:6))continue
    const d=delta+Math.abs(v-r.velocity)*4+(r.rr===rr?0:.001)
    if(d<cost){best=r;cost=d}
  }
  return best
}
export function sampler(ac){
  const packs=new Map(),loading=new Map(),decoded=new Map(),failed=new Map()
  // Buffer pressure on a cold multitrack load can exhaust browser sockets.
  // Use two lanes and forget failed requests after a short backoff.
  const lanes=[Promise.resolve(),Promise.resolve()]
  let bytes=0,next=0
  function get(row){
    const buffer=decoded.get(row)
    if(buffer){decoded.delete(row);decoded.set(row,buffer)}
    return buffer
  }
  async function decode(row){
    const {file,offset,size}=row
    if(!packs.has(file)){
      const i=next++%lanes.length
      const task=lanes[i].then(async()=>{
        const res=await fetch(new URL('./samples/'+file,import.meta.url))
        if(!res.ok)throw Error('HTTP '+res.status)
        return res.arrayBuffer()
      })
      packs.set(file,task)
      lanes[i]=task.then(()=>{},()=>{})
    }
    try{
      const data=await packs.get(file)
      const buffer=await ac.decodeAudioData(data.slice(offset,offset+size))
      bytes+=buffer.length*buffer.numberOfChannels*4
      decoded.set(row,buffer)
      while(bytes>64e6&&decoded.size>1){
        const key=decoded.keys().next().value,b=decoded.get(key)
        decoded.delete(key);bytes-=b.length*b.numberOfChannels*4
      }
      return buffer
    }catch(e){
      if(!failed.has(file))console.warn('Using synthesis for',file,e.message)
      failed.set(file,ac.currentTime+8);packs.delete(file)
    }finally{loading.delete(row)}
  }
  function request(row){
    if(!row)return
    const buffer=get(row)
    if(buffer)return buffer
    if(failed.get(row.file)>ac.currentTime)return
    failed.delete(row.file)
    if(!loading.has(row))loading.set(row,decode(row))
    return loading.get(row)
  }
  return {request,get,stats:()=>({bytes,packs:packs.size,keys:decoded.size,failed:[...failed.keys()]})}
}

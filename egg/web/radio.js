// Local radio only. A continuous wall costs one attenuation step regardless of
// its thickness. Phones may supply one packet or listen without creating a device.
import {isSolid,B} from './grid.js'
const air=new WeakMap()
const location=(c,id)=>c.d.pose?.[id]||c.s.items?.[c.t.id]||c.t
function gain(c){
  return c.parts.some(p=>p.kind==='antenna'&&c.connected.has(p.id+'.mount'))?1.55:1
}
export function radioSend(s,at,channel,text,rangeM=30){
  if(!Number.isInteger(channel)||channel<1||channel>99||!Number.isFinite(rangeM)||rangeM<=0||rangeM>500||
     ![at?.x,at?.z,at?.y??0].every(Number.isFinite)||typeof text!=='string'||!text.trim()||text.length>160)
    return {ok:false,text:'Use channel 1..99, a location, range up to 500 m and 1..160 characters.'}
  const a=air.get(s)||{last:[],next:[]}
  if(a.next.length>=32)return {ok:false,text:'Radio queue full this sample.'}
  a.next.push({at:{x:at.x,y:at.y??0,z:at.z},channel,rangeM,q:{text}})
  air.set(s,a)
  return {ok:true,text:'Queued for one radio sample. Delivery depends on range and walls.'}
}
// `held` are signals from phones in a hand. They follow the same range, wall and collision rules.
export function broadcasts(s,circuits,held=[]){
  const a=air.get(s)||{next:[]},packets=a.next
  packets.push(...held)
  for(const c of circuits)for(const p of c.parts)if(p.kind==='transmitter'||p.kind==='remote'){
    const q=c.signals[p.id],{channel,rangeM}=c.specs.get(p.id).ratings
    q.channel=channel
    if(!q.powered)continue
    if(p.kind==='remote'){
      const v=c.d.controls[p.id]
      q.in=v?.y??0;q.in2=v?.x??0
    }
    packets.push({q,channel,rangeM:rangeM*gain(c),at:location(c,p.id)})
  }
  air.set(s,{last:packets,next:[]})
  return packets
}
export function radioListen(s,at,channel,rangeM=30,packets=air.get(s)?.last||[]){
  let count=0,packet,strength=0,walls=0
  for(const tx of packets){
    if(tx.channel!==channel)continue
    const p=tx.at,dx=at.x-p.x,dy=(at.y??0)-(p.y??0),dz=at.z-p.z
    const d=Math.hypot(dx,dy,dz),r=Math.min(tx.rangeM,rangeM)
    if(!(d<=r))continue
    let barriers=0
    if(s.grid?.cells){
      let inside=false
      const n=Math.ceil(d*2/B)
      for(let i=1;i<n;i++){
        const t=i/n,k=Math.floor((p.x+dx*t)/B)+','+Math.floor(((p.y??0)+dy*t)/B)+','+Math.floor((p.z+dz*t)/B)
        const solid=isSolid(s.grid.cells[k])
        if(solid&&!inside)barriers++
        inside=solid
      }
    }
    const effective=r*.55**barriers
    if(d>effective)continue
    strength=1-d/effective;walls=barriers;count++;packet=tx.q
  }
  if(count!==1)return {ok:false,count,code:count?'collision':'loss',text:'Channel '+channel+' has '+count+' transmitters in range ('+rangeM+' m before walls)'}
  return {ok:true,count,walls,strength,text:packet.text??'',out:packet.in??0,out2:packet.in2??0}
}
export function receive(c,id,r,packets){
  const q=c.signals[id],a=radioListen(c.s,location(c,id),r.channel,r.rangeM*gain(c),packets)
  Object.assign(q,{channel:r.channel,out:a.out??0,out2:a.out2??0,strength:a.strength??0,walls:a.walls??0})
  if(a.ok)q.text=a.text
  else c.faults.push({part:id,port:'out',code:a.code,text:id+' '+a.text})
}

// Synthetic public snapshots only. No worker, recordings, saves or network.
import {placement,worldPoint,layouts} from '../../web/fingering.js'

export const scenes={talk:92,draw:76,music:81,computer:83,print:81,build:92,group:95}
const pi=Math.PI
const places={
  talk:[[-.87,0,pi/2],[.87,.21,-pi/2]],draw:[[.5,-3.56,0]],music:[[-4.78,.9,-pi/2]],
  computer:[[-5.22,-1.15,-pi/2]],print:[[5.06,1.04,pi/2]],build:[[-17.75,4.7,0]],
  group:[[-1,.8,1.23],[1,.8,-1.23],[-2,-.06,1.92],[2,-.06,-1.92],[-.62,-.95,2.74],[.62,-.95,-2.74]]
}
Object.assign(places,{
  guitar:[[.15,.25,2.7]],drums:[[-3.81,4.03,3.9]],cook:[[3.18,4.56,pi]],garden:[[4.06,2.68,pi]],
  workshop:[[3.33,.17,pi]],football:[[-1,19,pi/2],[1.8,20,-pi/2]],dance:[[-.52,1.24,pi],[.75,1.58,2.85]],
  walk:[[-.48,12,.17]],outside:[[-.87,12,pi/2],[.87,12.21,-pi/2]]
})
export const activities=Object.keys(places)
const who=['Leo','Nia','Iris','Milo','Ana','Sol']
const point=(x,y,z)=>({x,y,z})
export function fixture(k){
  const s={people:{},items:{},minds:{},time:0,events:[],sky:{hour:14,weather:'clear'},blocks:{},sheets:{wall:[]}}
  const names=places[k].map((v,i)=>['draw','computer','build'].includes(k)?'Nia':who[i])
  places[k].forEach(([x,z,yaw],i)=>{
    const name=names[i]
    s.people[name]={x,y:0,z,yaw,hand:point(x+.16,.88,z),left:point(x-.16,.88,z)}
    s.minds[name]={doing:{kind:k==='group'||k==='outside'?'talk':k==='build'?'site':k==='workshop'?'invent':k}}
  })
  if(k==='draw')for(let i=0;i<48;i++){
    const a=i*pi/24,b=a+pi/24,x=t=>.49+.16*Math.cos(t),y=t=>.57+.27*Math.sin(t)
    s.sheets.wall.push([x(a),y(a),x(b),y(b),'#126e82',.006])
  }
  if(k==='guitar'||k==='drums'){
    s.instruments={[k]:{by:'Leo'}}
    s.tune={at:0,bpm:96,length:82,by:'Leo',instrument:k,notes:[]}
  }
  if(k==='music')s.tune={at:0,bpm:96,length:82,by:'Leo',notes:[]}
  if(k==='computer')s.desk={by:'Nia',app:'code',title:'Sketch',doc:{},at:0}
  const job={id:1,name:'Vessel',by:'Leo',progress:0,remaining:70}
  if(k==='print')s.fabrication={queue:[job],tray:null,spools:[],reserve:0}
  const words=Array.from({length:12},(_,i)=>({start:i*.5,end:i*.5+.37}))
  function step(t){
    s.time=t
    const p=s.people[names[0]]
    if(k==='talk'||k==='group'||k==='outside'){
      const id=Math.floor(t/7.5),at=id*7.5,elapsed=t-at
      s.caption=elapsed<6.4?{who:names[id%names.length],id,at,until:at+6.4,seconds:6,elapsed,words,text:'I can see the rain on the glass from here.'}:null
      for(const n of names)s.people[n].speaking=s.caption?.who===n
    }
    if(k==='guitar'){
      // Pose both hands against the actual instrument in this snapshot.
      const pose=placement(s,k),{at,pluck}=layouts.guitar.notes[55][1]
      p.hand=worldPoint([pluck[0],pluck[1]+.047,pluck[2]+.05],pose)
      p.left=worldPoint(at,pose)
    }
    if(k==='drums'){p.crouch=.36;p.seated=true;p.hand=point(-4.27,1,4.19);p.left=point(-3.99,.94,4.52)}
    if(k==='cook'){p.hand=point(3.22,1.04,5.01);p.held='apple';s.items.apple={...p.hand}}
    if(k==='garden'){p.hand=point(4.13,.87,3.15);p.crouch=.28;p.joints={torsoPitch:-15}}
    if(k==='workshop'){p.hand=point(3.27,1.01,.72);p.held='block';s.items.block={...p.hand}}
    if(k==='football'){p.x=-1+.75*Math.sin(.38*t);s.items.football=point(p.x+.41,.11,19.05)}
    if(k==='walk'){p.z=12+2.5*Math.cos(t*.28);p.walk=1;p.hand=point(-.24,.89,p.z+.13);p.left=point(-.7,.89,p.z-.13)}
    if(k==='dance')for(const p of Object.values(s.people)){
      p.hand=point(p.x-.42,1.29+.27*Math.sin(t),p.z+.2);p.left=point(p.x+.43,1.37+.21*Math.cos(t),p.z+.21)
    }
    if(k==='draw'){p.held='pen';p.hand=point(.35+.24*Math.cos(t*.62),1.43+.24*Math.sin(t*.62),-4.09);s.items.pen={...p.hand}}
    if(k==='music'||k==='computer'){
      const z=k==='music'?.9:-1.15,x=k==='music'?-5.18:-5.7
      p.crouch=.38;p.seated=true
      p.hand=point(x,.804,z-.15+Math.sin(t)*.045);p.left=point(x,.803,z+.15)
    }
    if(k==='print'){
      job.progress=Math.min(1,t/70);job.remaining=Math.max(0,70-t)
      if(t>=70){s.fabrication.queue=[];s.fabrication.tray=job}
      p.hand=point(5.43,t>=70?.86:1.04,1.23)
    }
    if(k==='build'){
      p.x=-17.75+Math.sin(t*.24)*.58
      p.hand=point(p.x+.2,1.03+.16*Math.cos(t*.78),4.28);p.held='block';s.items.block={...p.hand};p.left=point(p.x-.21,.9,p.z)
      for(let i=0;i<Math.floor(t/3);i++)s.blocks[[-39+i%6,Math.floor(i/6),6]]=['wood']
    }
    return s
  }
  return step
}
